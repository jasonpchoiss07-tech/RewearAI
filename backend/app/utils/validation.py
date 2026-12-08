"""Upload validation helpers.

Validation never trusts the file extension or the declared content-type alone;
the bytes are decoded and verified as a real image.
"""
from __future__ import annotations

import io

from PIL import Image, ImageOps, UnidentifiedImageError

try:  # Optional HEIC/HEIF decoder when pillow-heif is installed
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:
    pass

from app.constants import ALLOWED_CONTENT_TYPES, ALLOWED_PIL_FORMATS
from app.utils.errors import (
    EmptyUploadError,
    FileTooLargeError,
    InvalidImageError,
    UnsupportedFormatError,
)


def validate_upload(
    raw: bytes,
    content_type: str | None,
    max_size: int,
) -> Image.Image:
    """Validate raw upload bytes and return a decoded RGB PIL image.

    Raises a ReWearError subclass with a safe message on any problem.
    """
    if not raw:
        raise EmptyUploadError("No image was uploaded. Please select a file.")

    if len(raw) > max_size:
        mb = max_size / (1024 * 1024)
        raise FileTooLargeError(f"Image is too large. Maximum size is {mb:.0f} MB.")

    # Declared content-type is a cheap first check (not authoritative).
    if content_type and content_type.lower() not in ALLOWED_CONTENT_TYPES:
        raise UnsupportedFormatError(
            "Unsupported file type. Please upload a JPG, PNG, or WEBP image."
        )

    # Authoritative check: actually decode the bytes.
    try:
        # verify() detects truncated/corrupted files.
        with Image.open(io.BytesIO(raw)) as probe:
            probe.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise InvalidImageError(
            "The uploaded file is not a valid or readable image."
        ) from exc

    # Re-open after verify() (verify leaves the image unusable).
    try:
        image = Image.open(io.BytesIO(raw))
        detected_format = (image.format or "").upper()
        if detected_format not in ALLOWED_PIL_FORMATS:
            raise UnsupportedFormatError(
                "Unsupported image format. Please upload a JPG, PNG, WEBP, HEIC, or HEIF image."
            )
        return ImageOps.exif_transpose(image).convert("RGB")
    except UnsupportedFormatError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise InvalidImageError(
            "The uploaded image could not be processed."
        ) from exc


def quick_quality_flags(image) -> dict[str, bool]:
    """Lightweight, best-effort input-quality signals.

    These are heuristics ONLY and are documented as such. They do not claim
    out-of-distribution / non-clothing detection, which is not implemented.
    """
    width, height = image.size
    too_small = width < 128 or height < 128
    return {"too_small": too_small}
