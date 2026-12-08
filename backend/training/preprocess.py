"""Training / evaluation image transforms.

The validation & test transforms MUST match app/services/image_service.py so
that offline evaluation matches production inference.
"""
from __future__ import annotations

from app.constants import IMAGE_SIZE, IMAGENET_MEAN, IMAGENET_STD


def train_transforms():
    """Augmentation for the training split.

    Only label-preserving augmentations are used. We avoid vertical flips or
    heavy distortions that could change the apparent damage of a garment.
    """
    from torchvision import transforms

    return transforms.Compose(
        [
            transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.RandomRotation(degrees=10),
            transforms.ColorJitter(brightness=0.15, contrast=0.15),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )


def eval_transforms():
    """Deterministic transforms for validation and test (no augmentation)."""
    from torchvision import transforms

    return transforms.Compose(
        [
            transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )
