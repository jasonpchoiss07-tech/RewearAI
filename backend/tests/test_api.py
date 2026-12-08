"""API and service unit tests for the ReWear AI backend."""
from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image
import pytest

from app.constants import Category, Condition, ModelStatus
from app.main import app
from app.schemas.pickup import PickupInformation
from app.services.recommendation_service import recommend

client = TestClient(app)


def _make_image_bytes(fmt: str = "JPEG", size: tuple[int, int] = (256, 256)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=(36, 75, 60))
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_health_endpoints() -> None:
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["status"] == "ok"

    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json() == {"status": "ok"}


def test_model_info_reports_unavailable_honestly() -> None:
    res = client.get("/api/model-info")
    assert res.status_code == 200
    body = res.json()
    assert body["model_status"] == "unavailable"
    assert body["readiness_state"] == "dataset_not_ready"
    assert body["dataset_ready"] is False
    assert body["model_backbone"] == "mobilenet_v2"
    assert body["classes"] == ["GOOD", "MINOR_DAMAGE", "SEVERE_DAMAGE"]
    assert body["model_version"] is None
    assert "not ready" in body["detail"].lower()


def test_analyze_rejects_empty_file() -> None:
    res = client.post(
        "/api/analyze",
        files={"file": ("empty.jpg", b"", "image/jpeg")},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "empty_upload"


def test_analyze_rejects_unsupported_content_type() -> None:
    res = client.post(
        "/api/analyze",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert res.status_code == 415
    assert res.json()["error"]["code"] == "unsupported_format"


def test_analyze_rejects_corrupted_image_bytes() -> None:
    res = client.post(
        "/api/analyze",
        files={"file": ("corrupt.jpg", b"not-real-jpeg-bytes", "image/jpeg")},
    )
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "invalid_image"


def test_analyze_rejects_disguised_gif() -> None:
    gif_bytes = _make_image_bytes("GIF")
    res = client.post(
        "/api/analyze",
        files={"file": ("fake.png", gif_bytes, "image/png")},
    )
    assert res.status_code == 415
    assert res.json()["error"]["code"] == "unsupported_format"


def test_analyze_rejects_oversized_upload() -> None:
    oversized = b"\x00" * (5 * 1024 * 1024 + 1)
    res = client.post(
        "/api/analyze",
        files={"file": ("huge.jpg", oversized, "image/jpeg")},
    )
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "file_too_large"


@pytest.mark.parametrize(
    ("fmt", "filename", "mime"),
    [
        ("JPEG", "shirt.jpg", "image/jpeg"),
        ("PNG", "jacket.png", "image/png"),
        ("WEBP", "jeans.webp", "image/webp"),
    ],
)
def test_analyze_valid_images_return_honest_model_unavailable(
    fmt: str, filename: str, mime: str
) -> None:
    img_bytes = _make_image_bytes(fmt)
    res = client.post(
        "/api/analyze",
        files={"file": (filename, img_bytes, mime)},
    )
    assert res.status_code == 503
    body = res.json()
    assert body["error"]["code"] == "model_unavailable"


@pytest.mark.parametrize(
    ("raw_condition", "expected_category"),
    [
        (Condition.GOOD, Category.DONATE),
        (Condition.MINOR_DAMAGE, Category.REPAIR),
        (Condition.SEVERE_DAMAGE, Category.RECYCLE),
    ],
)
def test_recommendation_mapping_confident(
    raw_condition: Condition, expected_category: Category
) -> None:
    probs = {
        "GOOD": 0.1,
        "MINOR_DAMAGE": 0.1,
        "SEVERE_DAMAGE": 0.1,
    }
    probs[raw_condition.value] = 0.8

    result = recommend(
        raw_condition=raw_condition,
        confidence=0.8,
        probabilities=probs,
        confidence_threshold=0.55,
        model_version="test-v1",
    )
    assert result.condition == raw_condition
    assert result.recommendation == expected_category
    assert result.is_uncertain is False
    assert result.model_status == ModelStatus.AVAILABLE
    assert "accepts your clothing" in result.acceptance_message.lower()
    if expected_category == Category.RECYCLE:
        assert "material" in result.description.lower()
        assert "contamination" in result.description.lower()
        assert "recycling facilities" in result.description.lower()


def test_recommendation_marks_low_confidence_for_manual_review() -> None:
    result = recommend(
        raw_condition=Condition.GOOD,
        confidence=0.42,
        probabilities={"GOOD": 0.42, "MINOR_DAMAGE": 0.35, "SEVERE_DAMAGE": 0.23},
        confidence_threshold=0.55,
        model_version="test-v1",
    )
    assert result.condition == Condition.UNCERTAIN
    assert result.recommendation == Category.NEEDS_MANUAL_REVIEW
    assert result.is_uncertain is True


def test_pickup_information_schema_validation() -> None:
    valid = PickupInformation(
        full_name="Nadia Pratama",
        email="nadia@example.com",
        whatsapp="+62 812-3456-7890",
        address="Jl. Kebon Jeruk Raya No. 27, Jakarta Barat",
    )
    assert valid.full_name == "Nadia Pratama"
    assert valid.whatsapp == "+6281234567890"
