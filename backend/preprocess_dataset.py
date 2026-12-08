"""ReWear AI — Reusable Dataset Preprocessing & Validation CLI.

Supports TWO user dataset workflows:
  1. `--mode raw` (default):
     Reads user-provided images from `datasets/raw/<CLASS>/`, validates formats
     and image integrity, detects exact & near-duplicates, resizes to clean RGB,
     splits ~70/15/15 without splitting multi-photo garments across splits, and
     writes to `datasets/processed/{train,validation,test}/<CLASS>/`.
  2. `--mode organized`:
     Validates an already-organized dataset in
     `datasets/processed/{train,validation,test}/<CLASS>/`, detects missing
     classes, corrupted images, intra-split duplicates, and cross-split leakage,
     and optionally standardizes/resizes images in place (`--resize-in-place`).

Invalid images are NEVER silently discarded: every invalid or duplicate file is
recorded in `datasets/metadata/preprocessing_report.md` and `.json`.

Usage (from backend/):
    python preprocess_dataset.py --mode raw
    python preprocess_dataset.py --mode organized
"""
from __future__ import annotations

import argparse
import csv
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any

from PIL import Image, ImageOps

# Ensure `backend/` is importable when running `python preprocess_dataset.py`
BACKEND_ROOT = Path(__file__).resolve().parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.constants import IMAGE_SIZE
from training.dataset_utils import (
    EXPECTED_CLASSES,
    SPLIT_NAMES,
    DuplicateRecord,
    InvalidFileRecord,
    ValidatedImage,
    group_stratified_split,
    hamming_distance,
    is_ignored_file,
    resolve_validation_dir,
    validate_image_file,
)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Validate, deduplicate, resize, and split a ReWear AI clothing dataset."
    )
    p.add_argument(
        "--mode",
        choices=["raw", "organized"],
        default="raw",
        help="'raw' splits datasets/raw/<CLASS> into train/validation/test; "
        "'organized' validates pre-split datasets/processed/{train,validation,test}/<CLASS>.",
    )
    p.add_argument("--raw-dir", default="datasets/raw", help="Raw dataset root directory.")
    p.add_argument(
        "--processed-dir",
        default="datasets/processed",
        help="Processed dataset root containing train/validation/test.",
    )
    p.add_argument(
        "--metadata-dir",
        default="datasets/metadata",
        help="Output directory for preprocessing reports and dataset_labels.csv.",
    )
    p.add_argument(
        "--image-size",
        type=int,
        default=IMAGE_SIZE,
        help="Target square RGB size (default: 224 to match MobileNetV2).",
    )
    p.add_argument("--train-ratio", type=float, default=0.70)
    p.add_argument("--val-ratio", type=float, default=0.15)
    p.add_argument("--test-ratio", type=float, default=0.15)
    p.add_argument(
        "--near-dup-threshold",
        type=int,
        default=4,
        help="Max dHash Hamming distance (0..64) to flag near-duplicates. Set -1 to disable.",
    )
    p.add_argument("--seed", type=int, default=42)
    p.add_argument(
        "--clean-processed",
        action="store_true",
        help="In raw mode, clear existing images in processed/ before writing fresh splits.",
    )
    p.add_argument(
        "--resize-in-place",
        action="store_true",
        help="In organized mode, overwrite valid images with standardized resized RGB images.",
    )
    return p.parse_args(argv)


def _save_resized_rgb(src: Path, dst: Path, image_size: int) -> tuple[int, int]:
    """Open image, apply EXIF orientation, convert to RGB, resize, and save."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as opened:
        rgb = ImageOps.exif_transpose(opened).convert("RGB")
        resized = rgb.resize((image_size, image_size), Image.Resampling.LANCZOS)
        # Preserve original extension where Pillow supports RGB cleanly
        fmt = "JPEG" if dst.suffix.lower() in {".jpg", ".jpeg"} else (
            "PNG" if dst.suffix.lower() == ".png" else "WEBP"
        )
        save_kwargs: dict[str, Any] = {"quality": 92} if fmt in {"JPEG", "WEBP"} else {}
        resized.save(dst, format=fmt, **save_kwargs)
        return resized.size


def _deduplicate(
    candidates: list[ValidatedImage],
    near_dup_threshold: int,
) -> tuple[list[ValidatedImage], list[DuplicateRecord]]:
    """Identify exact (SHA-256) and near-duplicate (dHash) images."""
    unique: list[ValidatedImage] = []
    duplicates: list[DuplicateRecord] = []
    seen_sha: dict[str, ValidatedImage] = {}

    for rec in candidates:
        if rec.sha256 in seen_sha:
            duplicates.append(
                DuplicateRecord(
                    path=rec.path,
                    duplicate_of=seen_sha[rec.sha256].path,
                    class_label=rec.class_label,
                    duplicate_type="exact_sha256",
                    hamming_distance=0,
                    source_split=rec.source_split,
                )
            )
            continue

        near_match: tuple[ValidatedImage, int] | None = None
        if near_dup_threshold >= 0:
            for existing in unique:
                dist = hamming_distance(rec.dhash, existing.dhash)
                if dist <= near_dup_threshold:
                    near_match = (existing, dist)
                    break

        if near_match is not None:
            existing, dist = near_match
            duplicates.append(
                DuplicateRecord(
                    path=rec.path,
                    duplicate_of=existing.path,
                    class_label=rec.class_label,
                    duplicate_type="near_dhash",
                    hamming_distance=dist,
                    source_split=rec.source_split,
                )
            )
            continue

        seen_sha[rec.sha256] = rec
        unique.append(rec)

    return unique, duplicates


def _ensure_processed_dirs(processed_dir: Path, clean: bool) -> None:
    for split in SPLIT_NAMES:
        for cls in EXPECTED_CLASSES:
            target = processed_dir / split / cls
            target.mkdir(parents=True, exist_ok=True)
            if clean:
                for item in target.iterdir():
                    if item.is_file() and not is_ignored_file(item):
                        item.unlink()


def _write_labels_csv(
    csv_path: Path,
    rows: list[dict[str, Any]],
) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "split",
        "class_label",
        "filename",
        "relative_path",
        "source_path",
        "garment_group",
        "sha256",
        "width",
        "height",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def _write_reports(
    metadata_dir: Path,
    report: dict[str, Any],
) -> tuple[Path, Path]:
    metadata_dir.mkdir(parents=True, exist_ok=True)
    json_path = metadata_dir / "preprocessing_report.json"
    md_path = metadata_dir / "preprocessing_report.md"

    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    lines = [
        "# ReWear AI — Dataset Preprocessing Report",
        "",
        f"- **Generated (UTC):** {report['generated_at_utc']}",
        f"- **Mode:** `{report['mode']}`",
        f"- **Target Image Size:** {report['image_size']}x{report['image_size']} RGB",
        f"- **Total Files Found:** {report['total_images_found']}",
        f"- **Valid Images:** {report['valid_images']}",
        f"- **Invalid / Corrupted Images:** {report['invalid_images_count']}",
        f"- **Duplicate Images Detected:** {report['duplicate_images_count']}",
        f"- **Missing Classes:** {', '.join(report['missing_classes']) if report['missing_classes'] else 'None'}",
        "",
        "## Images per Class (Unique Valid)",
        "",
        "| Class | Valid Unique Count |",
        "| --- | ---: |",
    ]
    for cls in EXPECTED_CLASSES:
        lines.append(f"| `{cls}` | {report['images_per_class'].get(cls, 0)} |")

    lines.extend(
        [
            "",
            "## Final Split Counts",
            "",
            "| Split | GOOD | MINOR_DAMAGE | SEVERE_DAMAGE | Total |",
            "| --- | ---: | ---: | ---: | ---: |",
        ]
    )
    for split in SPLIT_NAMES:
        sc = report["final_split_counts"].get(split, {})
        g = sc.get("GOOD", 0)
        m = sc.get("MINOR_DAMAGE", 0)
        s = sc.get("SEVERE_DAMAGE", 0)
        lines.append(f"| `{split}` | {g} | {m} | {s} | {g + m + s} |")

    if report["warnings"]:
        lines.extend(["", "## Warnings & Leakage Checks", ""])
        for w in report["warnings"]:
            lines.append(f"- {w}")

    if report["invalid_files"]:
        lines.extend(["", "## Invalid / Corrupted Images (Not Silently Discarded)", ""])
        for item in report["invalid_files"]:
            lines.append(
                f"- `{item['path']}` (class `{item['class_label']}`): {item['reason']}"
            )

    if report["duplicate_files"]:
        lines.extend(["", "## Duplicate Images", ""])
        for item in report["duplicate_files"]:
            lines.append(
                f"- `{item['path']}` duplicates `{item['duplicate_of']}` "
                f"(`{item['duplicate_type']}`, class `{item['class_label']}`)"
            )

    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return md_path, json_path


def run_preprocessing(
    mode: str = "raw",
    raw_dir: str | Path = "datasets/raw",
    processed_dir: str | Path = "datasets/processed",
    metadata_dir: str | Path = "datasets/metadata",
    image_size: int = IMAGE_SIZE,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    near_dup_threshold: int = 4,
    seed: int = 42,
    clean_processed: bool = False,
    resize_in_place: bool = False,
) -> dict[str, Any]:
    raw_path = Path(raw_dir)
    processed_path = Path(processed_dir)
    metadata_path = Path(metadata_dir)

    total_found = 0
    valid_records: list[ValidatedImage] = []
    invalid_records: list[InvalidFileRecord] = []
    warnings: list[str] = []
    missing_classes: list[str] = []
    label_rows: list[dict[str, Any]] = []
    final_split_counts: dict[str, dict[str, int]] = {
        s: {c: 0 for c in EXPECTED_CLASSES} for s in SPLIT_NAMES
    }

    if mode == "raw":
        if not raw_path.is_dir():
            warnings.append(
                f"Raw dataset directory does not exist: {raw_path}. "
                "Create folders raw/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE} and add your images."
            )
            missing_classes = list(EXPECTED_CLASSES)
        else:
            # Flag any unexpected class directories
            extra_dirs = sorted(
                p.name
                for p in raw_path.iterdir()
                if p.is_dir() and p.name not in EXPECTED_CLASSES
            )
            if extra_dirs:
                warnings.append(
                    f"Ignored unexpected subfolder(s) in {raw_path}: {', '.join(extra_dirs)}. "
                    f"Expected only: {', '.join(EXPECTED_CLASSES)}."
                )

            for cls in EXPECTED_CLASSES:
                cls_dir = raw_path / cls
                if not cls_dir.is_dir():
                    missing_classes.append(cls)
                    continue
                files = sorted(
                    p for p in cls_dir.rglob("*") if p.is_file() and not is_ignored_file(p)
                )
                if not files:
                    missing_classes.append(cls)
                    continue
                for file_path in files:
                    total_found += 1
                    valid, invalid = validate_image_file(file_path, cls)
                    if invalid is not None:
                        invalid_records.append(invalid)
                    elif valid is not None:
                        valid_records.append(valid)

        unique_records, duplicate_records = _deduplicate(
            valid_records, near_dup_threshold=near_dup_threshold
        )

        # Check if any class ended up with 0 valid images after validation/dedup
        images_per_class = {cls: 0 for cls in EXPECTED_CLASSES}
        for rec in unique_records:
            images_per_class[rec.class_label] += 1
        for cls in EXPECTED_CLASSES:
            if images_per_class[cls] == 0 and cls not in missing_classes:
                missing_classes.append(cls)

        splits, split_warnings = group_stratified_split(
            unique_records,
            train_ratio=train_ratio,
            val_ratio=val_ratio,
            test_ratio=test_ratio,
            seed=seed,
        )
        warnings.extend(split_warnings)

        _ensure_processed_dirs(processed_path, clean=clean_processed)

        for split_name in SPLIT_NAMES:
            for idx, rec in enumerate(splits[split_name], start=1):
                # Ensure unique filename inside destination class folder
                out_name = f"{rec.path.stem}_{idx:04d}{rec.path.suffix.lower()}"
                out_path = processed_path / split_name / rec.class_label / out_name
                out_w, out_h = _save_resized_rgb(rec.path, out_path, image_size)
                final_split_counts[split_name][rec.class_label] += 1
                label_rows.append(
                    {
                        "split": split_name,
                        "class_label": rec.class_label,
                        "filename": out_name,
                        "relative_path": str(out_path.relative_to(processed_path)),
                        "source_path": str(rec.path),
                        "garment_group": rec.garment_group,
                        "sha256": rec.sha256,
                        "width": out_w,
                        "height": out_h,
                    }
                )

    else:  # mode == "organized"
        for split_name in SPLIT_NAMES:
            split_dir = (
                resolve_validation_dir(processed_path)
                if split_name == "validation"
                else (processed_path / split_name)
            )
            if not split_dir.is_dir():
                warnings.append(f"Missing organized split directory: {split_dir}")
                continue
            for cls in EXPECTED_CLASSES:
                cls_dir = split_dir / cls
                if not cls_dir.is_dir():
                    warnings.append(f"Missing class folder: {cls_dir}")
                    continue
                files = sorted(
                    p for p in cls_dir.iterdir() if p.is_file() and not is_ignored_file(p)
                )
                for file_path in files:
                    total_found += 1
                    valid, invalid = validate_image_file(
                        file_path, cls, source_split=split_name
                    )
                    if invalid is not None:
                        invalid_records.append(invalid)
                    elif valid is not None:
                        valid_records.append(valid)

        # Check duplicates across ALL splits (detects cross-split leakage too!)
        unique_records, duplicate_records = _deduplicate(
            valid_records, near_dup_threshold=near_dup_threshold
        )

        # Check cross-split duplicate & garment-group leakage
        sha_splits: dict[str, set[str]] = {}
        group_splits: dict[tuple[str, str], set[str]] = {}
        for rec in valid_records:
            if rec.source_split:
                sha_splits.setdefault(rec.sha256, set()).add(rec.source_split)
                group_splits.setdefault(
                    (rec.class_label, rec.garment_group), set()
                ).add(rec.source_split)

        for sha, seen in sha_splits.items():
            if len(seen) > 1:
                warnings.append(
                    f"Potential data leakage: identical image (sha256={sha[:12]}...) "
                    f"appears across multiple splits: {sorted(seen)}."
                )
        for (cls, grp), seen in group_splits.items():
            if len(seen) > 1:
                warnings.append(
                    f"Potential garment leakage: garment group '{grp}' (class '{cls}') "
                    f"appears across multiple splits: {sorted(seen)}."
                )

        images_per_class = {cls: 0 for cls in EXPECTED_CLASSES}
        for rec in unique_records:
            images_per_class[rec.class_label] += 1
            split_name = rec.source_split or "train"
            final_split_counts[split_name][rec.class_label] += 1
            out_w, out_h = rec.width, rec.height
            if resize_in_place:
                out_w, out_h = _save_resized_rgb(rec.path, rec.path, image_size)
            label_rows.append(
                {
                    "split": split_name,
                    "class_label": rec.class_label,
                    "filename": rec.path.name,
                    "relative_path": str(rec.path.relative_to(processed_path)),
                    "source_path": str(rec.path),
                    "garment_group": rec.garment_group,
                    "sha256": rec.sha256,
                    "width": out_w,
                    "height": out_h,
                }
            )

        for cls in EXPECTED_CLASSES:
            if images_per_class[cls] == 0:
                missing_classes.append(cls)

    if total_found == 0:
        warnings.append(
            "Dataset is currently empty (0 images found). Add your own clothing images "
            "following backend/datasets/README.md and re-run preprocessing."
        )

    report: dict[str, Any] = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "mode": mode,
        "image_size": image_size,
        "total_images_found": total_found,
        "valid_images": len(valid_records),
        "unique_valid_images": len(unique_records),
        "invalid_images_count": len(invalid_records),
        "duplicate_images_count": len(duplicate_records),
        "images_per_class": images_per_class,
        "missing_classes": missing_classes,
        "final_split_counts": final_split_counts,
        "warnings": warnings,
        "invalid_files": [
            {
                "path": str(r.path),
                "class_label": r.class_label,
                "reason": r.reason,
                "source_split": r.source_split,
            }
            for r in invalid_records
        ],
        "duplicate_files": [
            {
                "path": str(r.path),
                "duplicate_of": str(r.duplicate_of),
                "class_label": r.class_label,
                "duplicate_type": r.duplicate_type,
                "hamming_distance": r.hamming_distance,
                "source_split": r.source_split,
            }
            for r in duplicate_records
        ],
    }

    _write_labels_csv(metadata_path / "dataset_labels.csv", label_rows)
    md_path, json_path = _write_reports(metadata_path, report)
    report["report_markdown_path"] = str(md_path)
    report["report_json_path"] = str(json_path)
    report["labels_csv_path"] = str(metadata_path / "dataset_labels.csv")
    return report


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    report = run_preprocessing(
        mode=args.mode,
        raw_dir=args.raw_dir,
        processed_dir=args.processed_dir,
        metadata_dir=args.metadata_dir,
        image_size=args.image_size,
        train_ratio=args.train_ratio,
        val_ratio=args.val_ratio,
        test_ratio=args.test_ratio,
        near_dup_threshold=args.near_dup_threshold,
        seed=args.seed,
        clean_processed=args.clean_processed,
        resize_in_place=args.resize_in_place,
    )

    print("\n=== ReWear AI — Dataset Preprocessing Summary ===")
    print(f"Mode:             {report['mode']}")
    print(f"Total found:      {report['total_images_found']}")
    print(f"Valid images:     {report['valid_images']}")
    print(f"Invalid images:   {report['invalid_images_count']}")
    print(f"Duplicates:       {report['duplicate_images_count']}")
    print(f"Per class:        {report['images_per_class']}")
    print(f"Missing classes:  {report['missing_classes'] or 'None'}")
    print(f"Split counts:     {report['final_split_counts']}")
    print(f"Report written:   {report['report_markdown_path']}")

    if report["warnings"]:
        print("\nWarnings:")
        for w in report["warnings"]:
            print(f"  - {w}")

    # Return non-zero if dataset is empty or missing required classes so CI/scripts notice.
    if report["total_images_found"] == 0 or report["missing_classes"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
