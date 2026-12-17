"""Custom exceptions for safe, user-facing error handling.

These carry an HTTP status and a short, safe message. Stack traces and
internal details are never exposed to clients.
"""
from __future__ import annotations


class ReWearError(Exception):
    """Base class for expected, user-facing errors."""

    status_code: int = 400
    code: str = "error"

    def __init__(self, message: str, details: dict | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details


class InvalidImageError(ReWearError):
    status_code = 422
    code = "invalid_image"


class FileTooLargeError(ReWearError):
    status_code = 413
    code = "file_too_large"


class UnsupportedFormatError(ReWearError):
    status_code = 415
    code = "unsupported_format"


class EmptyUploadError(ReWearError):
    status_code = 400
    code = "empty_upload"


class TooManyFilesError(ReWearError):
    status_code = 400
    code = "too_many_files"


class ModelUnavailableError(ReWearError):
    status_code = 503
    code = "model_unavailable"


class UnauthorizedError(ReWearError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(ReWearError):
    status_code = 403
    code = "forbidden"


class NotFoundError(ReWearError):
    status_code = 404
    code = "not_found"


class ConflictError(ReWearError):
    status_code = 409
    code = "conflict"


class ServiceNotConfiguredError(ReWearError):
    status_code = 503
    code = "service_not_configured"
