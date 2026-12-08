"""ReWear AI — Model Evaluation Script & Report Generator.

Evaluates a real trained PyTorch checkpoint on the held-out `test/` split and
writes `backend/models/evaluation_report.md` with:
  - Dataset size & per-class counts
  - Training configuration
  - Validation results (from training_history.json if present)
  - Test results: accuracy, per-class & macro/weighted precision/recall/F1, confusion matrix
  - Uncertainty / NEEDS_MANUAL_REVIEW rate at the configured confidence threshold
  - Honest model limitations & known weaknesses

NEVER fabricates evaluation metrics. If no trained model or test dataset exists,
reports clearly that evaluation has not been performed yet and writes an honest
pending-status report.

Usage (from backend/):
    python evaluate.py --data-dir datasets/processed --model models/rewear_model.pth
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.constants import CLASS_ORDER
from training.dataset_utils import EXPECTED_CLASSES, inspect_processed_dataset


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Evaluate the trained ReWear AI model on the held-out test set."
    )
    p.add_argument("--data-dir", default="datasets/processed")
    p.add_argument("--model", default="models/rewear_model.pth")
    p.add_argument("--report-out", default="models/evaluation_report.md")
    p.add_argument(
        "--backbone",
        default="mobilenet_v2",
        choices=["mobilenet_v2", "resnet18", "efficientnet_b0"],
        help="Fallback backbone if checkpoint does not include backbone metadata.",
    )
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--confidence-threshold", type=float, default=0.55)
    p.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    return p.parse_args(argv)


def _write_not_performed_report(
    report_path: Path,
    model_path: Path,
    dataset_status: dict[str, Any],
    reasons: list[str],
) -> None:
    """Write an honest evaluation report when model or test dataset is not ready."""
    report_path.parent.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    lines = [
        "# ReWear AI — Model Evaluation Report",
        "",
        "> **Status: Evaluation Not Performed Yet**",
        f"> Generated (UTC): {now}",
        "",
        "No evaluation metrics are reported because the prerequisites for real evaluation are not yet satisfied:",
        "",
    ]
    for r in reasons:
        lines.append(f"- {r}")

    lines.extend(
        [
            "",
            "## Current Dataset Status",
            "",
            f"- **Dataset Directory:** `{dataset_status['data_dir']}`",
            f"- **Total Supported Images Found:** {dataset_status['total_images']}",
            "",
            "| Split | GOOD | MINOR_DAMAGE | SEVERE_DAMAGE |",
            "| --- | ---: | ---: | ---: |",
        ]
    )
    for split in ("train", "validation", "test"):
        sc = dataset_status.get("split_counts", {}).get(split, {})
        lines.append(
            f"| `{split}` | {sc.get('GOOD', 0)} | {sc.get('MINOR_DAMAGE', 0)} | {sc.get('SEVERE_DAMAGE', 0)} |"
        )

    lines.extend(
        [
            "",
            "## Expected Trained Model Path",
            "",
            f"- `{model_path}` (currently **missing**)"
            if not model_path.is_file()
            else f"- `{model_path}` (file present)",
            "",
            "## How to Generate Real Evaluation Results",
            "",
            "1. Add your labeled clothing images to `backend/datasets/raw/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE}/` (or directly into `backend/datasets/processed/{train,validation,test}/`).",
            "2. Run `python preprocess_dataset.py --mode raw` (or `--mode organized`).",
            "3. Train the model: `python train.py --data-dir datasets/processed --out-dir models`.",
            "4. Run evaluation: `python evaluate.py --data-dir datasets/processed --model models/rewear_model.pth`.",
            "",
        ]
    )
    report_path.write_text("\n".join(lines), encoding="utf-8")


def _compute_metrics(
    y_true: list[int],
    y_pred: list[int],
    confidences: list[float],
    confidence_threshold: float,
) -> dict[str, Any]:
    """Compute real accuracy, per-class precision/recall/F1, macro/weighted F1, and confusion matrix."""
    n = len(y_true)
    num_classes = len(CLASS_ORDER)
    matrix = [[0 for _ in range(num_classes)] for _ in range(num_classes)]
    for t, p in zip(y_true, y_pred):
        matrix[t][p] += 1

    correct = sum(matrix[i][i] for i in range(num_classes))
    accuracy = correct / n if n > 0 else 0.0

    per_class: dict[str, dict[str, Any]] = {}
    macro_p = 0.0
    macro_r = 0.0
    macro_f1 = 0.0
    weighted_f1 = 0.0

    for i, cls in enumerate(CLASS_ORDER):
        tp = matrix[i][i]
        fp = sum(matrix[r][i] for r in range(num_classes) if r != i)
        fn = sum(matrix[i][c] for c in range(num_classes) if c != i)
        support = sum(matrix[i])

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (
            (2 * precision * recall) / (precision + recall)
            if (precision + recall) > 0
            else 0.0
        )

        per_class[cls.value] = {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "support": support,
        }
        macro_p += precision
        macro_r += recall
        macro_f1 += f1
        weighted_f1 += f1 * support

    uncertain_count = sum(1 for c in confidences if c < confidence_threshold)

    return {
        "test_samples": n,
        "accuracy": round(accuracy, 4),
        "macro_precision": round(macro_p / num_classes, 4),
        "macro_recall": round(macro_r / num_classes, 4),
        "macro_f1": round(macro_f1 / num_classes, 4),
        "weighted_f1": round(weighted_f1 / n, 4) if n > 0 else 0.0,
        "per_class": per_class,
        "confusion_matrix": matrix,
        "confidence_threshold": confidence_threshold,
        "uncertain_count": uncertain_count,
        "uncertain_rate": round(uncertain_count / n, 4) if n > 0 else 0.0,
    }


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    data_dir = Path(args.data_dir)
    model_path = Path(args.model)
    report_path = Path(args.report_out)

    dataset_status = inspect_processed_dataset(data_dir)
    reasons: list[str] = []
    if not model_path.is_file():
        reasons.append(f"Trained model file not found at `{model_path}`.")
    if not dataset_status.is_ready_for_evaluation:
        reasons.append(
            f"Held-out test dataset is not ready in `{data_dir / 'test'}` "
            f"(issues: {'; '.join(dataset_status.summary_issues()) or 'missing test images'})."
        )

    if reasons:
        _write_not_performed_report(
            report_path=report_path,
            model_path=model_path,
            dataset_status=dataset_status.to_dict(),
            reasons=reasons,
        )
        print("\n[ReWear AI — Evaluation Not Performed]")
        for r in reasons:
            print(f"  - {r}")
        print(f"Wrote honest status report to: {report_path}")
        return 1

    try:
        import torch
        from torch.utils.data import DataLoader
    except ImportError as exc:
        print(
            "[ReWear AI — Evaluation Aborted] PyTorch is not installed in this environment. "
            f"Install backend/requirements.txt first (error: {exc})."
        )
        return 1

    from app.services.model_factory import build_model
    from training.dataset import build_dataset

    if args.device == "cuda":
        device = torch.device("cuda")
    elif args.device == "cpu":
        device = torch.device("cpu")
    else:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    test_ds = build_dataset(data_dir / "test", train=False)
    test_loader = DataLoader(test_ds, batch_size=args.batch_size, shuffle=False)

    checkpoint = torch.load(model_path, map_location=device, weights_only=False)
    if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
        backbone = checkpoint.get("backbone", args.backbone)
        version = checkpoint.get("version")
        training_config = checkpoint.get("training_config", {})
        threshold = checkpoint.get("confidence_threshold", args.confidence_threshold)
    else:
        state_dict = checkpoint
        backbone = args.backbone
        version = None
        training_config = {}
        threshold = args.confidence_threshold

    model = build_model(backbone=backbone, num_classes=len(CLASS_ORDER), pretrained=False)
    model.load_state_dict(state_dict)
    model.eval()
    model.to(device)

    y_true: list[int] = []
    y_pred: list[int] = []
    confidences: list[float] = []

    with torch.no_grad():
        for images, targets in test_loader:
            images = images.to(device)
            probs = torch.softmax(model(images), dim=1).cpu()
            top_conf, preds = probs.max(dim=1)
            y_true.extend(targets.tolist())
            y_pred.extend(preds.tolist())
            confidences.extend(top_conf.tolist())

    metrics = _compute_metrics(y_true, y_pred, confidences, confidence_threshold=threshold)

    # Load optional training history saved alongside model
    history_path = model_path.parent / "training_history.json"
    val_summary: dict[str, Any] = {}
    if history_path.is_file():
        try:
            val_summary = json.loads(history_path.read_text(encoding="utf-8"))
        except Exception:
            val_summary = {}

    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    status_dict = dataset_status.to_dict()

    lines = [
        "# ReWear AI — Model Evaluation Report",
        "",
        f"- **Evaluated (UTC):** {now}",
        f"- **Model File:** `{model_path}`",
        f"- **Model Version:** `{version or 'unknown'}`",
        f"- **Backbone:** `{backbone}`",
        f"- **Confidence Threshold (`NEEDS_MANUAL_REVIEW`):** `{threshold}`",
        "",
        "## Dataset Size & Per-Class Counts",
        "",
        f"- **Total Images (train + validation + test):** {status_dict['total_images']}",
        "",
        "| Split | GOOD | MINOR_DAMAGE | SEVERE_DAMAGE | Total |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for split in ("train", "validation", "test"):
        sc = status_dict["split_counts"].get(split, {})
        g, m, s = sc.get("GOOD", 0), sc.get("MINOR_DAMAGE", 0), sc.get("SEVERE_DAMAGE", 0)
        lines.append(f"| `{split}` | {g} | {m} | {s} | {g + m + s} |")

    lines.extend(["", "## Training Configuration", ""])
    if training_config:
        for k, v in training_config.items():
            if k != "dataset_split_counts":
                lines.append(f"- **{k}:** `{v}`")
    else:
        lines.append("- Training configuration metadata was not embedded in this checkpoint.")

    lines.extend(["", "## Validation Results", ""])
    if val_summary:
        lines.append(f"- **Best Epoch:** {val_summary.get('best_epoch')}")
        lines.append(f"- **Best Validation Accuracy:** {val_summary.get('best_val_acc')}")
        lines.append(f"- **Best Validation Macro-F1:** {val_summary.get('best_val_macro_f1')}")
        lines.append(f"- **Best Validation Loss:** {val_summary.get('best_val_loss')}")
    else:
        lines.append("- No `training_history.json` found alongside the checkpoint.")

    lines.extend(
        [
            "",
            "## Held-Out Test Results",
            "",
            f"- **Test Samples:** {metrics['test_samples']}",
            f"- **Accuracy:** {metrics['accuracy']:.4f}",
            f"- **Macro Precision:** {metrics['macro_precision']:.4f}",
            f"- **Macro Recall:** {metrics['macro_recall']:.4f}",
            f"- **Macro F1-Score:** {metrics['macro_f1']:.4f}",
            f"- **Weighted F1-Score:** {metrics['weighted_f1']:.4f}",
            f"- **Uncertain (`NEEDS_MANUAL_REVIEW`, confidence < {threshold}):** "
            f"{metrics['uncertain_count']} / {metrics['test_samples']} ({metrics['uncertain_rate'] * 100:.1f}%)",
            "",
            "### Per-Class Metrics",
            "",
            "| Class | Precision | Recall | F1-Score | Support |",
            "| --- | ---: | ---: | ---: | ---: |",
        ]
    )
    for cls in EXPECTED_CLASSES:
        pc = metrics["per_class"][cls]
        lines.append(
            f"| `{cls}` | {pc['precision']:.4f} | {pc['recall']:.4f} | {pc['f1']:.4f} | {pc['support']} |"
        )

    lines.extend(
        [
            "",
            "### Confusion Matrix (Rows = True Class, Columns = Predicted Class)",
            "",
            "| True \\ Pred | GOOD | MINOR_DAMAGE | SEVERE_DAMAGE |",
            "| --- | ---: | ---: | ---: |",
        ]
    )
    for i, cls in enumerate(EXPECTED_CLASSES):
        row = metrics["confusion_matrix"][i]
        lines.append(f"| `{cls}` | {row[0]} | {row[1]} | {row[2]} |")

    lines.extend(
        [
            "",
            "## Model Limitations & Known Weaknesses",
            "",
            "- **Single-image visual assessment only:** The classifier evaluates visible condition from a single 224x224 RGB image and cannot inspect hidden sides, fabric odors, chemical contamination, or exact fiber composition.",
            "- **No damage localization:** Outputs image-level class probabilities without bounding boxes or segmentation masks.",
            "- **Sensitivity to photo quality:** Dim lighting, cluttered backgrounds, folded garments, or distant shots can lower confidence and trigger `NEEDS_MANUAL_REVIEW`.",
            "- **No out-of-distribution rejection:** Non-clothing images may still produce logits; low-confidence thresholding mitigates some cases but is not a dedicated garment detector.",
            "- **Recyclability caveat:** `SEVERE_DAMAGE -> RECYCLE` indicates visual suitability for recycling assessment only; actual recyclability depends on fabric blend, contamination, and local textile recycling facilities.",
            "",
        ]
    )

    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines), encoding="utf-8")

    print("\n=== ReWear AI — Test Set Evaluation Complete ===")
    print(f"Test samples: {metrics['test_samples']}")
    print(f"Accuracy:     {metrics['accuracy']:.4f}")
    print(f"Macro F1:     {metrics['macro_f1']:.4f}")
    print(f"Report saved: {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
