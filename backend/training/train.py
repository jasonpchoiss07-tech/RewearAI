"""Training script for the clothing-condition classifier.

Part 2 of the project runs this once a real dataset exists. Running it now
without a dataset will fail fast with a clear message (it does NOT fabricate
data or results).

Usage (from backend/):
    python -m training.train --data-dir data --backbone mobilenet_v2 \
        --epochs 15 --batch-size 32 --lr 1e-3 --out checkpoints/rewear_mobilenetv2.pt
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Train ReWear AI condition classifier")
    p.add_argument("--data-dir", default="data", help="Root with train/ val/ test/")
    p.add_argument(
        "--backbone",
        default="mobilenet_v2",
        choices=["mobilenet_v2", "resnet18", "efficientnet_b0"],
    )
    p.add_argument("--epochs", type=int, default=15)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--lr", type=float, default=1e-3)
    p.add_argument("--fine-tune", action="store_true", help="Unfreeze backbone")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--out", default="checkpoints/rewear_mobilenetv2.pt")
    return p.parse_args()


def main() -> None:
    args = parse_args()

    import torch
    from torch import nn, optim
    from torch.utils.data import DataLoader

    from app.constants import CLASS_ORDER
    from app.services.model_factory import (
        build_model,
        count_trainable_params,
        freeze_backbone,
    )
    from training.dataset import build_dataset

    torch.manual_seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[train] device={device} backbone={args.backbone}")

    data_dir = Path(args.data_dir)
    train_ds = build_dataset(data_dir / "train", train=True)
    val_ds = build_dataset(data_dir / "val", train=False)
    print(f"[train] train={len(train_ds)} val={len(val_ds)} images")

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False)

    model = build_model(args.backbone, num_classes=len(CLASS_ORDER), pretrained=True)
    if not args.fine_tune:
        freeze_backbone(model, args.backbone)
    model.to(device)
    print(f"[train] trainable params: {count_trainable_params(model):,}")

    criterion = nn.CrossEntropyLoss()
    params = [p for p in model.parameters() if p.requires_grad]
    optimizer = optim.Adam(params, lr=args.lr)

    best_val_acc = 0.0
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    for epoch in range(1, args.epochs + 1):
        model.train()
        t0 = time.time()
        running = 0.0
        for images, targets in train_loader:
            images, targets = images.to(device), targets.to(device)
            optimizer.zero_grad()
            loss = criterion(model(images), targets)
            loss.backward()
            optimizer.step()
            running += loss.item() * images.size(0)
        train_loss = running / len(train_ds)

        # Validation
        model.eval()
        correct = 0
        with torch.no_grad():
            for images, targets in val_loader:
                images, targets = images.to(device), targets.to(device)
                preds = model(images).argmax(dim=1)
                correct += (preds == targets).sum().item()
        val_acc = correct / len(val_ds)
        dt = time.time() - t0
        print(
            f"[train] epoch {epoch}/{args.epochs} "
            f"loss={train_loss:.4f} val_acc={val_acc:.4f} ({dt:.1f}s)"
        )

        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            torch.save(
                {
                    "state_dict": model.state_dict(),
                    "backbone": args.backbone,
                    "classes": [c.value for c in CLASS_ORDER],
                    "version": time.strftime("%Y%m%d-%H%M%S"),
                    "val_acc": val_acc,
                },
                out_path,
            )
            print(f"[train] saved best checkpoint -> {out_path} (val_acc={val_acc:.4f})")

    print(f"[train] done. best val_acc={best_val_acc:.4f}")
    print("[train] Evaluate on the held-out test set with: python -m training.evaluate")


if __name__ == "__main__":
    main()
