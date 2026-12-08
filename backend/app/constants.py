"""Shared domain constants for ReWear AI.

These values are the single source of truth for the condition classes,
the recommendation categories, and the mapping between them.
"""
from __future__ import annotations

from enum import Enum

# --- Image preprocessing (must match training exactly) ---
IMAGE_SIZE = 224
# ImageNet normalization statistics (used by all supported backbones).
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)

# Allowed upload content types (validated against real decoded content too).
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP", "HEIF", "HEIC"}


class Condition(str, Enum):
    """Physical clothing condition predicted by the AI model."""

    GOOD = "GOOD"
    MINOR_DAMAGE = "MINOR_DAMAGE"
    SEVERE_DAMAGE = "SEVERE_DAMAGE"
    UNCERTAIN = "UNCERTAIN"


class Category(str, Enum):
    """ReWear AI management category assigned by the recommendation engine."""

    DONATE = "DONATE"
    REPAIR = "REPAIR"
    RECYCLE = "RECYCLE"
    NEEDS_MANUAL_REVIEW = "NEEDS_MANUAL_REVIEW"


class ModelStatus(str, Enum):
    AVAILABLE = "available"
    UNAVAILABLE = "unavailable"


class ModelReadinessState(str, Enum):
    """Distinguishes exact model & dataset readiness states honestly."""

    READY = "ready"
    DATASET_NOT_READY = "dataset_not_ready"
    MODEL_NOT_TRAINED = "model_not_trained"
    MODEL_FILE_MISSING = "model_file_missing"
    MODEL_LOAD_ERROR = "model_load_error"


# The three condition classes the model is trained on, in a FIXED order.
# This order defines the index of each logit/probability produced by the model.
CLASS_ORDER: list[Condition] = [
    Condition.GOOD,
    Condition.MINOR_DAMAGE,
    Condition.SEVERE_DAMAGE,
]

# Deterministic mapping from AI condition -> ReWear AI category.
CONDITION_TO_CATEGORY: dict[Condition, Category] = {
    Condition.GOOD: Category.DONATE,
    Condition.MINOR_DAMAGE: Category.REPAIR,
    Condition.SEVERE_DAMAGE: Category.RECYCLE,
    Condition.UNCERTAIN: Category.NEEDS_MANUAL_REVIEW,
}
