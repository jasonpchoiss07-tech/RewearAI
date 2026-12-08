"""Image preprocessing for inference.

The transforms here MUST stay identical to the validation/test transforms used
during training (see backend/training/preprocess.py), otherwise inference
results will be inconsistent with evaluation.
"""
from __future__ import annotations

from PIL import Image

from app.constants import IMAGE_SIZE, IMAGENET_MEAN, IMAGENET_STD


def build_inference_transform():
    """Return a torchvision transform pipeline for a single image.

    Imported lazily so the module can be inspected without torch installed.
    """
    from torchvision import transforms

    return transforms.Compose(
        [
            transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )


def preprocess(image: Image.Image):
    """Convert a PIL RGB image into a normalized (1, 3, H, W) tensor batch."""
    transform = build_inference_transform()
    tensor = transform(image)
    return tensor.unsqueeze(0)  # add batch dimension
