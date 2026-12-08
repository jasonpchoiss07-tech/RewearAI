"""ReWear AI — Reproducible PyTorch Training Pipeline (MobileNetV2 Transfer Learning).

Trains a three-class clothing condition classifier:
  0: GOOD          -> DONATE
  1: MINOR_DAMAGE  -> REPAIR
  2: SEVERE_DAMAGE -> RECYCLE

Features:
  - Validates dataset readiness BEFORE training (fails cleanly if empty or missing classes).
  - Never creates fake model files or fabricated training metrics.
  - Transfer learning with MobileNetV2 baseline (also supports resnet18, efficientnet_b0).
  - Optional two-stage training: frozen-backbone warmup + unfrozen fine-tuning.
  - Inverse-frequency class weighting for imbalanced datasets.
  - Validation loop, ReduceLROnPlateau scheduler, early stopping, and best checkpointing.
  - Google Colab compatible (--device auto|cuda|cpu, --data-dir, --out-dir, --num-workers).

Artifacts saved upon REAL training completion:
  - <out-dir>/rewear_model.pth       (best model checkpoint + metadata)
  - <out-dir>/class_mapping.json     (index <-> class name + category mapping)
  - <out-dir>/model_config.json      (backbone, input size, normalization, threshold)
  - <out-dir>/training_config.json   (exact hyperparameters & dataset split counts)
  - <out-dir>/training_history.json  (per-epoch train/val loss, accuracy, macro-F1)

Usage (from backend/):
    python train.py --data-dir datasets/processed --out-dir models --epochs 20
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import random
import sys
import time
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.constants import (
    CLASS_ORDER,
    CONDITION_TO_CATEGORY,
    IMAGE_SIZE,
    IMAGENET_MEAN,
    IMAGENET_STD,
)
from training.dataset_utils import EXPECTED_CLASSES, inspect_processed_dataset


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Train the ReWear AI PyTorch clothing-condition classifier."
    )
    p.add_argument(
        "--data-dir",
        default="datasets/processed",
        help="Processed dataset root with train/, validation/, and test/ folders.",
    )
    p.add_argument(
        "--out-dir",
        default="models",
        help="Directory to write rewear_model.pth and config/history JSON files.",
    )
    p.add_argument(
        "--model-filename",
        default="rewear_model.pth",
        help="Filename for the saved best PyTorch checkpoint.",
    )
    p.add_argument(
        "--backbone",
        default="mobilenet_v2",
        choices=["mobilenet_v2", "resnet18", "efficientnet_b0"],
        help="Transfer-learning backbone (default: mobilenet_v2).",
    )
    p.add_argument("--epochs", type=int, default=20, help="Total max training epochs.")
    p.add_argument(
        "--warmup-epochs",
        type=int,
        default=5,
        help="Initial epochs with frozen feature extractor before fine-tuning (if --fine-tune).",
    )
    p.add_argument(
        "--fine-tune",
        action="store_true",
        help="Unfreeze backbone after --warmup-epochs with a lower learning rate.",
    )
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--lr", type=float, default=1e-3, help="Head / stage-1 learning rate.")
    p.add_argument(
        "--fine-tune-lr",
        type=float,
        default=1e-4,
        help="Stage-2 fine-tuning learning rate when --fine-tune is enabled.",
    )
    p.add_argument("--weight-decay", type=float, default=1e-4)
    p.add_argument(
        "--patience",
        type=int,
        default=5,
        help="Early stopping patience in epochs without validation macro-F1 improvement.",
    )
    p.add_argument(
        "--confidence-threshold",
        type=float,
        default=0.55,
        help="Default confidence threshold stored in model_config.json.",
    )
    p.add_argument("--num-workers", type=int, default=0)
    p.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument(
        "--no-pretrained",
        action="store_true",
        help="Disable ImageNet pretrained weights (not recommended except offline smoke tests).",
    )
    return p.parse_args(argv)


def _compute_macro_f1(y_true: list[int], y_pred: list[int], num_classes: int) -> float:
    """Compute macro F1 without requiring sklearn during the training loop."""
    f1s: list[float] = []
    for cls_idx in range(num_classes):
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == cls_idx and p == cls_idx)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != cls_idx and p == cls_idx)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == cls_idx and p != cls_idx)
        denom = (2 * tp) + fp + fn
        f1s.append((2 * tp) / denom if denom > 0 else 0.0)
    return sum(f1s) / max(len(f1s), 1)


def _seed_everything(seed: int) -> None:
    random.seed(seed)
    import torch

    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def _select_device(requested: str):
    import torch

    if requested == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError("--device cuda requested, but CUDA is not available.")
        return torch.device("cuda")
    if requested == "cpu":
        return torch.device("cpu")
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def check_dataset_ready(data_dir: str | Path) -> tuple[bool, dict[str, Any]]:
    """Inspect processed dataset readiness before importing PyTorch."""
    status = inspect_processed_dataset(data_dir)
    return status.is_ready_for_training, status.to_dict()


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    data_dir = Path(args.data_dir)
    out_dir = Path(args.out_dir)

    ready, status_dict = check_dataset_ready(data_dir)
    if not ready:
        print("\n[ReWear AI — Training Aborted: Dataset Not Ready]")
        print(f"Inspected dataset directory: {data_dir.resolve()}")
        print(f"Split counts: {json.dumps(status_dict['split_counts'], indent=2)}")
        print("\nIssues detected:")
        for issue in status_dict["issues"]:
            print(f"  - {issue}")
        print(
            "\nNo model file was created. Place your labeled clothing images into "
            "backend/datasets/raw/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE}/, run "
            "`python preprocess_dataset.py --mode raw`, and re-run `python train.py`."
        )
        return 1

    # Import PyTorch only after dataset readiness is confirmed.
    try:
        import torch
        from torch import nn, optim
        from torch.utils.data import DataLoader
    except ImportError as exc:
        print(
            "[ReWear AI — Training Aborted] PyTorch is not installed in this environment. "
            f"Install backend/requirements.txt first (error: {exc})."
        )
        return 1

    from app.services.model_factory import (
        build_model,
        count_trainable_params,
        freeze_backbone,
    )
    from training.dataset import CLASS_TO_IDX, build_dataset, resolve_split_dir

    _seed_everything(args.seed)
    device = _select_device(args.device)

    train_dir = resolve_split_dir(data_dir, "train")
    val_dir = resolve_split_dir(data_dir, "validation")

    train_ds = build_dataset(train_dir, train=True)
    val_ds = build_dataset(val_dir, train=False)

    num_classes = len(CLASS_ORDER)
    train_loader = DataLoader(
        train_ds,
        batch_size=args.batch_size,
        shuffle=True,
        num_workers=args.num_workers,
        pin_memory=(device.type == "cuda"),
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=(device.type == "cuda"),
    )

    # Inverse-frequency class weights to handle potential class imbalance fairly.
    class_counts = [0] * num_classes
    for target in train_ds.targets:
        class_counts[target] += 1
    total_train = sum(class_counts)
    weights = [total_train / (num_classes * max(c, 1)) for c in class_counts]
    class_weights = torch.tensor(weights, dtype=torch.float32, device=device)

    model = build_model(
        backbone=args.backbone,
        num_classes=num_classes,
        pretrained=(not args.no_pretrained),
    )
    freeze_backbone(model, args.backbone)
    model.to(device)

    criterion = nn.CrossEntropyLoss(weight=class_weights)
    optimizer = optim.AdamW(
        [p for p in model.parameters() if p.requires_grad],
        lr=args.lr,
        weight_decay=args.weight_decay,
    )
    scheduler = optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode="max", factor=0.5, patience=2
    )

    version = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / args.model_filename

    training_config: dict[str, Any] = {
        "version": version,
        "started_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "backbone": args.backbone,
        "pretrained": not args.no_pretrained,
        "epochs": args.epochs,
        "warmup_epochs": args.warmup_epochs,
        "fine_tune": args.fine_tune,
        "batch_size": args.batch_size,
        "lr": args.lr,
        "fine_tune_lr": args.fine_tune_lr,
        "weight_decay": args.weight_decay,
        "patience": args.patience,
        "confidence_threshold": args.confidence_threshold,
        "seed": args.seed,
        "device": str(device),
        "data_dir": str(data_dir),
        "dataset_split_counts": status_dict["split_counts"],
        "class_weights": {
            EXPECTED_CLASSES[i]: round(weights[i], 4) for i in range(num_classes)
        },
    }

    print("\n=== ReWear AI — Starting Real Model Training ===")
    print(f"Device:           {device}")
    print(f"Backbone:         {args.backbone} (pretrained={not args.no_pretrained})")
    print(f"Train images:     {len(train_ds)} {status_dict['split_counts'].get('train')}")
    print(f"Val images:       {len(val_ds)} {status_dict['split_counts'].get('validation')}")
    print(f"Trainable params: {count_trainable_params(model):,}")

    history: list[dict[str, Any]] = []
    best_val_macro_f1 = -1.0
    best_val_acc = 0.0
    best_val_loss = float("inf")
    best_epoch = 0
    epochs_without_improvement = 0
    unfrozen = False

    for epoch in range(1, args.epochs + 1):
        # Optional Stage-2 fine-tuning after warmup epochs
        if args.fine_tune and not unfrozen and epoch == args.warmup_epochs + 1:
            for param in model.parameters():
                param.requires_grad = True
            optimizer = optim.AdamW(
                model.parameters(),
                lr=args.fine_tune_lr,
                weight_decay=args.weight_decay,
            )
            scheduler = optim.lr_scheduler.ReduceLROnPlateau(
                optimizer, mode="max", factor=0.5, patience=2
            )
            unfrozen = True
            print(
                f"[train] Epoch {epoch}: unfroze backbone for fine-tuning "
                f"(trainable params: {count_trainable_params(model):,}, lr={args.fine_tune_lr})"
            )

        t0 = time.time()
        model.train()
        train_loss_sum = 0.0
        train_correct = 0

        for images, targets in train_loader:
            images = images.to(device, non_blocking=True)
            targets = targets.to(device, non_blocking=True)
            optimizer.zero_grad()
            logits = model(images)
            loss = criterion(logits, targets)
            loss.backward()
            optimizer.step()
            train_loss_sum += loss.item() * images.size(0)
            train_correct += (logits.argmax(dim=1) == targets).sum().item()

        train_loss = train_loss_sum / len(train_ds)
        train_acc = train_correct / len(train_ds)

        # Validation loop
        model.eval()
        val_loss_sum = 0.0
        val_true: list[int] = []
        val_pred: list[int] = []

        with torch.no_grad():
            for images, targets in val_loader:
                images = images.to(device, non_blocking=True)
                targets = targets.to(device, non_blocking=True)
                logits = model(images)
                loss = criterion(logits, targets)
                val_loss_sum += loss.item() * images.size(0)
                preds = logits.argmax(dim=1)
                val_true.extend(targets.cpu().tolist())
                val_pred.extend(preds.cpu().tolist())

        val_loss = val_loss_sum / len(val_ds)
        val_acc = sum(1 for t, p in zip(val_true, val_pred) if t == p) / len(val_ds)
        val_macro_f1 = _compute_macro_f1(val_true, val_pred, num_classes)
        elapsed = time.time() - t0
        current_lr = optimizer.param_groups[0]["lr"]

        scheduler.step(val_macro_f1)

        epoch_record = {
            "epoch": epoch,
            "stage": "fine_tune" if unfrozen else "head_warmup",
            "lr": current_lr,
            "train_loss": round(train_loss, 4),
            "train_acc": round(train_acc, 4),
            "val_loss": round(val_loss, 4),
            "val_acc": round(val_acc, 4),
            "val_macro_f1": round(val_macro_f1, 4),
            "seconds": round(elapsed, 2),
        }
        history.append(epoch_record)

        print(
            f"[epoch {epoch:02d}/{args.epochs:02d}] "
            f"train_loss={train_loss:.4f} train_acc={train_acc:.4f} | "
            f"val_loss={val_loss:.4f} val_acc={val_acc:.4f} val_f1={val_macro_f1:.4f} "
            f"({elapsed:.1f}s)"
        )

        improved = (val_macro_f1 > best_val_macro_f1 + 1e-4) or (
            abs(val_macro_f1 - best_val_macro_f1) <= 1e-4 and val_loss < best_val_loss
        )

        if improved:
            best_val_macro_f1 = val_macro_f1
            best_val_acc = val_acc
            best_val_loss = val_loss
            best_epoch = epoch
            epochs_without_improvement = 0

            torch.save(
                {
                    "state_dict": model.state_dict(),
                    "backbone": args.backbone,
                    "classes": list(EXPECTED_CLASSES),
                    "class_to_idx": dict(CLASS_TO_IDX),
                    "version": version,
                    "image_size": IMAGE_SIZE,
                    "imagenet_mean": list(IMAGENET_MEAN),
                    "imagenet_std": list(IMAGENET_STD),
                    "confidence_threshold": args.confidence_threshold,
                    "best_epoch": best_epoch,
                    "best_val_acc": round(best_val_acc, 4),
                    "best_val_loss": round(best_val_loss, 4),
                    "best_val_macro_f1": round(best_val_macro_f1, 4),
                    "training_config": training_config,
                },
                model_path,
            )
            print(f"  -> Saved new best checkpoint to {model_path} (val_f1={val_macro_f1:.4f})")
        else:
            epochs_without_improvement += 1
            if epochs_without_improvement >= args.patience:
                print(
                    f"[train] Early stopping triggered after {args.patience} epochs "
                    f"without validation macro-F1 improvement."
                )
                break

    # Save companion metadata files cleanly alongside the trained checkpoint
    class_mapping = {
        "class_to_idx": dict(CLASS_TO_IDX),
        "idx_to_class": {str(i): c.value for i, c in enumerate(CLASS_ORDER)},
        "condition_to_recommendation": {
            c.value: CONDITION_TO_CATEGORY[c].value for c in CLASS_ORDER
        },
        "uncertain_review_status": "NEEDS_MANUAL_REVIEW",
    }
    model_config = {
        "model_file": str(model_path.name),
        "version": version,
        "backbone": args.backbone,
        "num_classes": num_classes,
        "classes": list(EXPECTED_CLASSES),
        "image_size": IMAGE_SIZE,
        "imagenet_mean": list(IMAGENET_MEAN),
        "imagenet_std": list(IMAGENET_STD),
        "confidence_threshold": args.confidence_threshold,
        "best_epoch": best_epoch,
        "best_val_acc": round(best_val_acc, 4),
        "best_val_loss": round(best_val_loss, 4),
        "best_val_macro_f1": round(best_val_macro_f1, 4),
    }

    (out_dir / "class_mapping.json").write_text(
        json.dumps(class_mapping, indent=2), encoding="utf-8"
    )
    (out_dir / "model_config.json").write_text(
        json.dumps(model_config, indent=2), encoding="utf-8"
    )
    (out_dir / "training_config.json").write_text(
        json.dumps(training_config, indent=2), encoding="utf-8"
    )
    (out_dir / "training_history.json").write_text(
        json.dumps(
            {
                "version": version,
                "best_epoch": best_epoch,
                "best_val_acc": round(best_val_acc, 4),
                "best_val_loss": round(best_val_loss, 4),
                "best_val_macro_f1": round(best_val_macro_f1, 4),
                "epochs": history,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    print("\n=== Training Complete ===")
    print(f"Best epoch:       {best_epoch}")
    print(f"Best val acc:     {best_val_acc:.4f}")
    print(f"Best val macroF1: {best_val_macro_f1:.4f}")
    print(f"Saved model:      {model_path}")
    print("Next step:        python evaluate.py --data-dir datasets/processed --model models/rewear_model.pth")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
