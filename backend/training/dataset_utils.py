"""Shared dataset inspection, validation, hashing, and leak-free splitting utilities.

Kept free of PyTorch imports so both the preprocessing CLI and the FastAPI
service can inspect dataset readiness without requiring torch at import time.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
from pathlib import Path
import random
import re
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError

from app.constants import ALLOWED_PIL_FORMATS, CLASS_ORDER

EXPECTED_CLASSES: tuple[str, ...] = tuple(cls.value for cls in CLASS_ORDER)
SUPPORTED_EXTENSIONS: frozenset[str] = frozenset({".jpg", ".jpeg", ".png", ".webp"})
SPLIT_NAMES: tuple[str, ...] = ("train", "validation", "test")

# Recognizes common multi-angle / multi-shot naming suffixes for the same physical garment,
# e.g. "shirt001_front.jpg", "shirt001_back.jpg", "jeans-12-01.png", "coat_05_closeup.webp".
_VIEW_SUFFIX_RE = re.compile(
    r"^(?P<group>.+?)[-_](?:front|back|side|left|right|top|bottom|inside|outside|"
    r"closeup|close|detail|zoom|damage|hole|tear|stain|tag|label|view\d*|img\d*|photo\d*|\d{1,3})$",
    re.IGNORECASE,
)


def is_ignored_file(path: Path) -> bool:
    """Ignore hidden placeholder files such as .gitkeep or .DS_Store."""
    return path.name.startswith(".") or path.name.lower() in {"thumbs.db", "desktop.ini"}


def infer_garment_group(filename: str) -> str:
    """Infer a garment group key from a filename to keep multi-photo garments together."""
    stem = Path(filename).stem.strip()
    match = _VIEW_SUFFIX_RE.match(stem)
    if match:
        group = match.group("group").strip("_- ")
        if group:
            return group.lower()
    return stem.lower()


def compute_sha256(path: Path) -> str:
    """Return the SHA-256 hex digest of a file."""
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def compute_dhash(image: Image.Image, hash_size: int = 8) -> int:
    """Compute a 64-bit perceptual difference hash (dHash) using Pillow only."""
    gray = image.convert("L").resize(
        (hash_size + 1, hash_size), Image.Resampling.LANCZOS
    )
    pixels = list(gray.getdata())
    bits = 0
    for row in range(hash_size):
        row_offset = row * (hash_size + 1)
        for col in range(hash_size):
            left = pixels[row_offset + col]
            right = pixels[row_offset + col + 1]
            bits = (bits << 1) | (1 if left > right else 0)
    return bits


def hamming_distance(a: int, b: int) -> int:
    """Bitwise Hamming distance between two integer hashes."""
    return (a ^ b).bit_count()


@dataclass
class ValidatedImage:
    path: Path
    class_label: str
    sha256: str
    dhash: int
    width: int
    height: int
    detected_format: str
    garment_group: str
    source_split: str | None = None


@dataclass
class InvalidFileRecord:
    path: Path
    class_label: str
    reason: str
    source_split: str | None = None


@dataclass
class DuplicateRecord:
    path: Path
    duplicate_of: Path
    class_label: str
    duplicate_type: str  # "exact_sha256" | "near_dhash"
    hamming_distance: int | None = None
    source_split: str | None = None


def validate_image_file(
    path: Path,
    class_label: str,
    source_split: str | None = None,
) -> tuple[ValidatedImage | None, InvalidFileRecord | None]:
    """Validate extension, file size, integrity, and Pillow format of an image file.

    Returns (ValidatedImage, None) on success or (None, InvalidFileRecord) on failure.
    Invalid images are NEVER silently dropped.
    """
    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return None, InvalidFileRecord(
            path=path,
            class_label=class_label,
            reason=f"Unsupported file extension '{ext or '(none)'}'. Supported: JPG, JPEG, PNG, WEBP.",
            source_split=source_split,
        )

    try:
        if path.stat().st_size == 0:
            return None, InvalidFileRecord(
                path=path,
                class_label=class_label,
                reason="File is empty (0 bytes).",
                source_split=source_split,
            )
    except OSError as exc:
        return None, InvalidFileRecord(
            path=path,
            class_label=class_label,
            reason=f"Could not read file metadata: {exc}",
            source_split=source_split,
        )

    # First pass: verify integrity
    try:
        with Image.open(path) as probe:
            probe.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return None, InvalidFileRecord(
            path=path,
            class_label=class_label,
            reason=f"Corrupted or unreadable image: {exc}",
            source_split=source_split,
        )

    # Second pass: decode pixels, check real format, compute perceptual hash
    try:
        with Image.open(path) as opened:
            detected_format = (opened.format or "").upper()
            if detected_format not in ALLOWED_PIL_FORMATS:
                return None, InvalidFileRecord(
                    path=path,
                    class_label=class_label,
                    reason=(
                        f"Unsupported actual image format '{detected_format or 'UNKNOWN'}'. "
                        f"Expected one of {sorted(ALLOWED_PIL_FORMATS)}."
                    ),
                    source_split=source_split,
                )
            rgb = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = rgb.size
            if width < 16 or height < 16:
                return None, InvalidFileRecord(
                    path=path,
                    class_label=class_label,
                    reason=f"Image dimensions ({width}x{height}) are too small.",
                    source_split=source_split,
                )
            dhash = compute_dhash(rgb)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return None, InvalidFileRecord(
            path=path,
            class_label=class_label,
            reason=f"Failed decoding image pixels: {exc}",
            source_split=source_split,
        )

    return (
        ValidatedImage(
            path=path,
            class_label=class_label,
            sha256=compute_sha256(path),
            dhash=dhash,
            width=width,
            height=height,
            detected_format=detected_format,
            garment_group=infer_garment_group(path.name),
            source_split=source_split,
        ),
        None,
    )


def resolve_validation_dir(data_dir: Path) -> Path:
    """Support canonical `validation/` directory with legacy `val/` fallback."""
    canonical = data_dir / "validation"
    legacy = data_dir / "val"
    if canonical.is_dir():
        return canonical
    if legacy.is_dir():
        return legacy
    return canonical


@dataclass
class DatasetStatus:
    data_dir: Path
    exists: bool
    split_counts: dict[str, dict[str, int]] = field(default_factory=dict)
    missing_splits: list[str] = field(default_factory=list)
    missing_classes_by_split: dict[str, list[str]] = field(default_factory=dict)
    empty_classes_by_split: dict[str, list[str]] = field(default_factory=dict)
    total_images: int = 0

    @property
    def is_ready_for_training(self) -> bool:
        """True when both train and validation splits have >= 1 image in every class."""
        for split in ("train", "validation"):
            if split in self.missing_splits:
                return False
            counts = self.split_counts.get(split, {})
            if any(counts.get(cls, 0) == 0 for cls in EXPECTED_CLASSES):
                return False
        return True

    @property
    def is_ready_for_evaluation(self) -> bool:
        """True when test split has >= 1 image in every class."""
        if "test" in self.missing_splits:
            return False
        counts = self.split_counts.get("test", {})
        return all(counts.get(cls, 0) > 0 for cls in EXPECTED_CLASSES)

    def summary_issues(self) -> list[str]:
        issues: list[str] = []
        if not self.exists:
            issues.append(f"Dataset directory does not exist: {self.data_dir}")
            return issues
        if self.total_images == 0:
            issues.append(
                f"No supported image files found in {self.data_dir}. "
                "Add your clothing images to backend/datasets/raw/<CLASS>/ and run "
                "`python preprocess_dataset.py --mode raw`, or place pre-split images "
                "directly in backend/datasets/processed/{train,validation,test}/<CLASS>/."
            )
            return issues
        for split in SPLIT_NAMES:
            if split in self.missing_splits:
                issues.append(f"Missing split directory: {self.data_dir / split}")
                continue
            missing_cls = self.missing_classes_by_split.get(split, [])
            if missing_cls:
                issues.append(
                    f"Split '{split}' is missing class folder(s): {', '.join(missing_cls)}"
                )
            empty_cls = self.empty_classes_by_split.get(split, [])
            if empty_cls:
                issues.append(
                    f"Split '{split}' has 0 images for class(es): {', '.join(empty_cls)}"
                )
        return issues

    def to_dict(self) -> dict[str, Any]:
        return {
            "data_dir": str(self.data_dir),
            "exists": self.exists,
            "total_images": self.total_images,
            "split_counts": self.split_counts,
            "missing_splits": self.missing_splits,
            "missing_classes_by_split": self.missing_classes_by_split,
            "empty_classes_by_split": self.empty_classes_by_split,
            "is_ready_for_training": self.is_ready_for_training,
            "is_ready_for_evaluation": self.is_ready_for_evaluation,
            "issues": self.summary_issues(),
        }


def inspect_processed_dataset(data_dir: str | Path) -> DatasetStatus:
    """Inspect a processed dataset directory (train / validation / test)."""
    root = Path(data_dir)
    status = DatasetStatus(data_dir=root, exists=root.is_dir())
    if not root.is_dir():
        status.missing_splits = list(SPLIT_NAMES)
        return status

    for split in SPLIT_NAMES:
        split_dir = resolve_validation_dir(root) if split == "validation" else (root / split)
        if not split_dir.is_dir():
            status.missing_splits.append(split)
            status.split_counts[split] = {cls: 0 for cls in EXPECTED_CLASSES}
            status.missing_classes_by_split[split] = list(EXPECTED_CLASSES)
            status.empty_classes_by_split[split] = list(EXPECTED_CLASSES)
            continue

        counts: dict[str, int] = {}
        missing_cls: list[str] = []
        empty_cls: list[str] = []

        for cls in EXPECTED_CLASSES:
            cls_dir = split_dir / cls
            if not cls_dir.is_dir():
                missing_cls.append(cls)
                empty_cls.append(cls)
                counts[cls] = 0
                continue
            image_count = sum(
                1
                for p in cls_dir.iterdir()
                if p.is_file()
                and not is_ignored_file(p)
                and p.suffix.lower() in SUPPORTED_EXTENSIONS
            )
            counts[cls] = image_count
            status.total_images += image_count
            if image_count == 0:
                empty_cls.append(cls)

        status.split_counts[split] = counts
        status.missing_classes_by_split[split] = missing_cls
        status.empty_classes_by_split[split] = empty_cls

    return status


def group_stratified_split(
    records: list[ValidatedImage],
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> tuple[dict[str, list[ValidatedImage]], list[str]]:
    """Split validated images per class into train/validation/test by garment group.

    Guarantees that images sharing the same (class_label, garment_group) never
    cross split boundaries, preventing data leakage from multi-angle photos.
    """
    if abs((train_ratio + val_ratio + test_ratio) - 1.0) > 1e-6:
        raise ValueError("train_ratio + val_ratio + test_ratio must equal 1.0.")

    rng = random.Random(seed)
    splits: dict[str, list[ValidatedImage]] = {
        "train": [],
        "validation": [],
        "test": [],
    }
    warnings: list[str] = []

    by_class: dict[str, list[ValidatedImage]] = {cls: [] for cls in EXPECTED_CLASSES}
    for rec in records:
        by_class.setdefault(rec.class_label, []).append(rec)

    for cls in EXPECTED_CLASSES:
        cls_records = by_class.get(cls, [])
        if not cls_records:
            continue

        # Bundle photos by garment_group so same physical garment stays together
        grouped: dict[str, list[ValidatedImage]] = {}
        for rec in cls_records:
            grouped.setdefault(rec.garment_group, []).append(rec)

        group_keys = sorted(grouped.keys())
        rng.shuffle(group_keys)
        n_groups = len(group_keys)

        if n_groups == 1:
            warnings.append(
                f"Class '{cls}' only has 1 garment group ({len(cls_records)} image(s)); "
                "all assigned to 'train' to avoid leakage. Add more distinct garments "
                "to populate validation and test splits."
            )
            splits["train"].extend(grouped[group_keys[0]])
            continue

        if n_groups == 2:
            warnings.append(
                f"Class '{cls}' only has 2 garment groups; assigned 1 to 'train' and "
                "1 to 'validation' ('test' has 0). Add at least 3 distinct garments per class."
            )
            splits["train"].extend(grouped[group_keys[0]])
            splits["validation"].extend(grouped[group_keys[1]])
            continue

        n_test = max(1, round(n_groups * test_ratio))
        n_val = max(1, round(n_groups * val_ratio))
        n_train = n_groups - n_val - n_test
        if n_train < 1:
            n_train = 1
            remaining = n_groups - 1
            n_val = max(1, remaining // 2)
            n_test = max(1, remaining - n_val)

        train_keys = group_keys[:n_train]
        val_keys = group_keys[n_train : n_train + n_val]
        test_keys = group_keys[n_train + n_val :]

        for k in train_keys:
            splits["train"].extend(grouped[k])
        for k in val_keys:
            splits["validation"].extend(grouped[k])
        for k in test_keys:
            splits["test"].extend(grouped[k])

    return splits, warnings
