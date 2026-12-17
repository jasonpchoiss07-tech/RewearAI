"""API and service unit tests for the ReWear AI backend."""
from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image
import pytest

from app.constants import Category, Condition, ModelStatus
from app.dependencies import ai_service_dep
from app.main import app
from app.schemas.pickup import PickupInformation
from app.services.recommendation_service import recommend, recommend_multi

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


def test_analyze_requires_full_photo_even_when_damage_photos_provided() -> None:
    detail = _make_image_bytes("JPEG")
    res = client.post(
        "/api/analyze",
        files=[("damage_files", ("hole1.jpg", detail, "image/jpeg"))],
    )
    assert res.status_code == 422


def test_analyze_accepts_full_plus_multiple_damage_photos_honest_503() -> None:
    full_img = _make_image_bytes("JPEG")
    hole_img = _make_image_bytes("PNG")
    stain_img = _make_image_bytes("WEBP")
    res = client.post(
        "/api/analyze",
        files=[
            ("file", ("shirt_full.jpg", full_img, "image/jpeg")),
            ("damage_files", ("hole_closeup.png", hole_img, "image/png")),
            ("damage_files", ("stain_closeup.webp", stain_img, "image/webp")),
        ],
    )
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "model_unavailable"


def test_analyze_rejects_corrupted_damage_photo_with_index() -> None:
    full_img = _make_image_bytes("JPEG")
    ok_detail = _make_image_bytes("PNG")
    res = client.post(
        "/api/analyze",
        files=[
            ("file", ("shirt_full.jpg", full_img, "image/jpeg")),
            ("damage_files", ("hole1.png", ok_detail, "image/png")),
            ("damage_files", ("broken.jpg", b"not-a-valid-image", "image/jpeg")),
        ],
    )
    assert res.status_code == 422
    body = res.json()["error"]
    assert body["code"] == "invalid_image"
    assert "damage close-up photo #2" in body["message"].lower()


def test_analyze_rejects_excessive_damage_photos() -> None:
    full_img = _make_image_bytes("JPEG")
    detail = _make_image_bytes("JPEG")
    files = [("file", ("shirt_full.jpg", full_img, "image/jpeg"))]
    for i in range(11):
        files.append(("damage_files", (f"detail_{i}.jpg", detail, "image/jpeg")))

    res = client.post("/api/analyze", files=files)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "too_many_files"


def test_analyze_multi_photo_with_stubbed_model() -> None:
    class StubAIService:
        def predict_batch(self, images):
            assert len(images) == 3
            return [
                {
                    "raw_condition": Condition.GOOD,
                    "confidence": 0.88,
                    "probabilities": {
                        "GOOD": 0.88,
                        "MINOR_DAMAGE": 0.09,
                        "SEVERE_DAMAGE": 0.03,
                    },
                    "model_version": "stub-v1",
                },
                {
                    "raw_condition": Condition.MINOR_DAMAGE,
                    "confidence": 0.81,
                    "probabilities": {
                        "GOOD": 0.12,
                        "MINOR_DAMAGE": 0.81,
                        "SEVERE_DAMAGE": 0.07,
                    },
                    "model_version": "stub-v1",
                },
                {
                    "raw_condition": Condition.SEVERE_DAMAGE,
                    "confidence": 0.86,
                    "probabilities": {
                        "GOOD": 0.04,
                        "MINOR_DAMAGE": 0.10,
                        "SEVERE_DAMAGE": 0.86,
                    },
                    "model_version": "stub-v1",
                },
            ]

    app.dependency_overrides[ai_service_dep] = lambda: StubAIService()
    try:
        full_img = _make_image_bytes("JPEG")
        d1 = _make_image_bytes("PNG")
        d2 = _make_image_bytes("WEBP")
        res = client.post(
            "/api/analyze",
            files=[
                ("file", ("shirt_full.jpg", full_img, "image/jpeg")),
                ("damage_files", ("small_stain.png", d1, "image/png")),
                ("damage_files", ("big_rip.webp", d2, "image/webp")),
            ],
        )
    finally:
        app.dependency_overrides.pop(ai_service_dep, None)

    assert res.status_code == 200
    body = res.json()
    assert body["condition"] == "SEVERE_DAMAGE"
    assert body["recommendation"] == "RECYCLE"
    assert body["photos_analyzed"] == 3
    assert body["damage_photos_count"] == 2
    assert len(body["photo_assessments"]) == 3
    assert body["photo_assessments"][0]["role"] == "full"
    assert body["photo_assessments"][1]["role"] == "damage_detail"
    assert body["photo_assessments"][2]["condition"] == "SEVERE_DAMAGE"


def test_recommend_multi_severity_fusion_rules() -> None:
    good_pred = {
        "raw_condition": Condition.GOOD,
        "confidence": 0.90,
        "probabilities": {"GOOD": 0.90, "MINOR_DAMAGE": 0.07, "SEVERE_DAMAGE": 0.03},
    }
    minor_pred = {
        "raw_condition": Condition.MINOR_DAMAGE,
        "confidence": 0.78,
        "probabilities": {"GOOD": 0.12, "MINOR_DAMAGE": 0.78, "SEVERE_DAMAGE": 0.10},
    }
    split_damage_pred = {
        "raw_condition": Condition.MINOR_DAMAGE,
        "confidence": 0.48,
        "probabilities": {"GOOD": 0.10, "MINOR_DAMAGE": 0.48, "SEVERE_DAMAGE": 0.42},
    }

    # 1. Full GOOD + close-up MINOR_DAMAGE -> REPAIR
    r1 = recommend_multi(good_pred, [minor_pred], 0.55, "test-v1")
    assert r1.condition == Condition.MINOR_DAMAGE
    assert r1.recommendation == Category.REPAIR
    assert r1.photos_analyzed == 2
    assert r1.damage_photos_count == 1

    # 2. Full MINOR_DAMAGE + close-up GOOD -> stays REPAIR (damage not erased)
    r2 = recommend_multi(minor_pred, [good_pred], 0.55, "test-v1")
    assert r2.condition == Condition.MINOR_DAMAGE
    assert r2.recommendation == Category.REPAIR

    # 3. Full GOOD + close-up GOOD -> DONATE
    r3 = recommend_multi(good_pred, [good_pred], 0.55, "test-v1")
    assert r3.condition == Condition.GOOD
    assert r3.recommendation == Category.DONATE

    # 4. Full GOOD + close-up strongly damaged but split MINOR/SEVERE -> NEEDS_MANUAL_REVIEW
    r4 = recommend_multi(good_pred, [split_damage_pred], 0.55, "test-v1")
    assert r4.condition == Condition.UNCERTAIN
    assert r4.recommendation == Category.NEEDS_MANUAL_REVIEW
    assert r4.is_uncertain is True
