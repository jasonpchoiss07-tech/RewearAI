"""Evaluation script: reports real metrics on the held-out test split.

Produces accuracy, per-class precision/recall/F1, and a confusion matrix.
Never prints fabricated numbers — it requires a real checkpoint and a real
test split, and fails clearly if either is missing.

Usage (from backend/):
    python -m training.evaluate --data-dir data \
        --checkpoint checkpoints/rewear_mobilenetv2.pt --backbone mobilenet_v2
"""
from __future__ import annotations

import argparse
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Evaluate ReWear AI classifier")
    p.add_argument("--data-dir", default="data")
    p.add_argument("--checkpoint", default="checkpoints/rewear_mobilenetv2.pt")
    p.add_argument(
        "--backbone",
        default="mobilenet_v2",
        choices=["mobilenet_v2", "resnet18", "efficientnet_b0"],
    )
    p.add_argument("--batch-size", type=int, default=32)
    return p.parse_args()


def main() -> None:
    args = parse_args()

    import torch
    from sklearn.metrics import (
        classification_report,
        confusion_matrix,
    )
    from torch.utils.data import DataLoader

    from app.constants import CLASS_ORDER
    from app.services.model_factory import build_model
    from training.dataset import build_dataset

    ckpt_path = Path(args.checkpoint)
    if not ckpt_path.is_file():
        raise FileNotFoundError(
            f"Checkpoint not found: {ckpt_path}. Train a model first."
        )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    test_ds = build_dataset(Path(args.data_dir) / "test", train=False)
    test_loader = DataLoader(test_ds, batch_size=args.batch_size, shuffle=False)

    checkpoint = torch.load(ckpt_path, map_location=device, weights_only=False)
    backbone = checkpoint.get("backbone", args.backbone) if isinstance(checkpoint, dict) else args.backbone
    state_dict = checkpoint.get("state_dict", checkpoint) if isinstance(checkpoint, dict) else checkpoint

    model = build_model(backbone, num_classes=len(CLASS_ORDER), pretrained=False)
    model.load_state_dict(state_dict)
    model.eval()
    model.to(device)

    y_true: list[int] = []
    y_pred: list[int] = []
    with torch.no_grad():
        for images, targets in test_loader:
            images = images.to(device)
            preds = model(images).argmax(dim=1).cpu()
            y_pred.extend(preds.tolist())
            y_true.extend(targets.tolist())

    class_names = [c.value for c in CLASS_ORDER]
    print("\n=== ReWear AI — Test Set Evaluation ===")
    print(f"Checkpoint: {ckpt_path}")
    print(f"Test images: {len(test_ds)}\n")
    print(classification_report(y_true, y_pred, target_names=class_names, digits=4))
    print("Confusion matrix (rows=true, cols=pred):")
    print("labels:", class_names)
    print(confusion_matrix(y_true, y_pred))


if __name__ == "__main__":
    main()
