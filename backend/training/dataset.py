"""Dataset loading for the three-class clothing-condition classifier.

Expected directory layout (ImageFolder-style)::

    backend/datasets/processed/
      train/
        GOOD/ *.jpg|*.jpeg|*.png|*.webp
        MINOR_DAMAGE/ ...
        SEVERE_DAMAGE/ ...
      validation/          (also falls back to val/ if present)
        GOOD/ ...
        MINOR_DAMAGE/ ...
        SEVERE_DAMAGE/ ...
      test/
        GOOD/ ...
        MINOR_DAMAGE/ ...
        SEVERE_DAMAGE/ ...

The class-to-index ordering is pinned to app.constants.CLASS_ORDER so training
indices match inference indices exactly.
"""
from __future__ import annotations

from pathlib import Path

from app.constants import CLASS_ORDER
from training.dataset_utils import SUPPORTED_EXTENSIONS, resolve_validation_dir

CLASS_TO_IDX = {cls.value: i for i, cls in enumerate(CLASS_ORDER)}


def _is_supported_image(path: str) -> bool:
    return Path(path).suffix.lower() in SUPPORTED_EXTENSIONS


def resolve_split_dir(data_dir: str | Path, split: str) -> Path:
    """Resolve `train`, `validation` (or legacy `val`), or `test` under data_dir."""
    root = Path(data_dir)
    if split in {"validation", "val"}:
        return resolve_validation_dir(root)
    return root / split


def build_dataset(split_dir: str | Path, train: bool):
    """Return a torchvision ImageFolder with a pinned class ordering."""
    from torchvision.datasets import ImageFolder

    from training.preprocess import eval_transforms, train_transforms

    split_dir = Path(split_dir)
    if not split_dir.is_dir():
        raise FileNotFoundError(
            f"Dataset split directory not found: {split_dir}. "
            "See backend/datasets/README.md for the expected folder structure."
        )

    transform = train_transforms() if train else eval_transforms()
    dataset = ImageFolder(
        root=str(split_dir),
        transform=transform,
        is_valid_file=_is_supported_image,
    )

    # Enforce canonical class ordering regardless of alphabetical default.
    found = set(dataset.class_to_idx)
    expected = set(CLASS_TO_IDX)
    if found != expected:
        missing = sorted(expected - found)
        extra = sorted(found - expected)
        raise ValueError(
            f"Dataset classes in '{split_dir}' do not match required classes "
            f"{sorted(expected)}. Missing: {missing or 'none'}. Extra: {extra or 'none'}."
        )

    original_idx_to_name = {v: k for k, v in dataset.class_to_idx.items()}
    dataset.class_to_idx = dict(CLASS_TO_IDX)
    dataset.classes = [cls.value for cls in CLASS_ORDER]
    dataset.samples = [
        (path, CLASS_TO_IDX[original_idx_to_name[old_idx]])
        for path, old_idx in dataset.samples
    ]
    dataset.imgs = dataset.samples
    dataset.targets = [t for _, t in dataset.samples]

    # Verify every class actually has at least one image.
    counts = {cls.value: 0 for cls in CLASS_ORDER}
    for target in dataset.targets:
        counts[CLASS_ORDER[target].value] += 1
    empty = [name for name, count in counts.items() if count == 0]
    if empty:
        raise ValueError(
            f"Split '{split_dir}' has 0 images for class(es): {', '.join(empty)}. "
            "Add images for all three classes before training or evaluation."
        )

    return dataset
