"""Tests for ReWear AI dataset preprocessing, training/evaluation templates, and model readiness.

All image fixtures are generated inside pytest's isolated `tmp_path` directory
and NEVER touch or fabricate production data in `backend/datasets/` or `backend/models/`.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw
import pytest

from app.config import Settings
from app.constants import ModelReadinessState, ModelStatus
from app.services.ai_service import AIService
import evaluate as evaluate_script
import preprocess_dataset
import train as train_script
from training.dataset_utils import (
    EXPECTED_CLASSES,
    infer_garment_group,
    inspect_processed_dataset,
)


def _save_distinct_image(
    path: Path,
    seed_index: int,
    fmt: str = "JPEG",
    size: tuple[int, int] = (260, 260),
) -> None:
    """Create a visually distinct synthetic test fixture inside tmp_path."""
    path.parent.mkdir(parents=True, exist_ok=True)
    bg = ((seed_index * 53) % 200 + 25, (seed_index * 97) % 200 + 25, (seed_index * 131) % 200 + 25)
    img = Image.new("RGB", size, color=bg)
    draw = ImageDraw.Draw(img)
    # Draw distinct geometric bars so each fixture has a unique perceptual dHash
    for i in range(4):
        x0 = ((seed_index * 37 + i * 59) % 180) + 10
        y0 = ((seed_index * 61 + i * 43) % 180) + 10
        x1 = min(size[0] - 5, x0 + 45 + ((seed_index + i) % 30))
        y1 = min(size[1] - 5, y0 + 35 + ((seed_index * 3 + i) % 40))
        fg = ((seed_index * 29 + i * 71) % 255, (seed_index * 83 + i * 19) % 255, (seed_index * 17 + i * 101) % 255)
        draw.rectangle([x0, y0, x1, y1], fill=fg)
    img.save(path, format=fmt)


def test_real_dataset_folder_is_present_and_honestly_empty() -> None:
    backend_root = Path(__file__).resolve().parent.parent
    processed = backend_root / "datasets" / "processed"
    status = inspect_processed_dataset(processed)
    assert status.exists is True
    assert status.total_images == 0
    assert status.is_ready_for_training is False
    assert status.is_ready_for_evaluation is False
    assert len(status.summary_issues()) > 0


def test_garment_group_inference() -> None:
    assert infer_garment_group("shirt001_front.jpg") == "shirt001"
    assert infer_garment_group("shirt001_back.jpg") == "shirt001"
    assert infer_garment_group("jeans-12-01.png") == "jeans-12"
    assert infer_garment_group("jeans-12-02.png") == "jeans-12"
    assert infer_garment_group("standalone_sweater.webp") == "standalone_sweater"


def test_missing_class_detection_in_raw_preprocessing(tmp_path: Path) -> None:
    raw = tmp_path / "raw"
    processed = tmp_path / "processed"
    metadata = tmp_path / "metadata"

    # Only populate GOOD; leave MINOR_DAMAGE and SEVERE_DAMAGE missing
    for i in range(4):
        _save_distinct_image(raw / "GOOD" / f"item{i:02d}.jpg", seed_index=i + 1)

    report = preprocess_dataset.run_preprocessing(
        mode="raw",
        raw_dir=raw,
        processed_dir=processed,
        metadata_dir=metadata,
    )
    assert report["missing_classes"] == ["MINOR_DAMAGE", "SEVERE_DAMAGE"]
    assert report["images_per_class"]["GOOD"] == 4
    assert (metadata / "preprocessing_report.md").is_file()
    assert (metadata / "preprocessing_report.json").is_file()


def test_raw_preprocessing_validates_deduplicates_and_prevents_garment_leakage(
    tmp_path: Path,
) -> None:
    raw = tmp_path / "raw"
    processed = tmp_path / "processed"
    metadata = tmp_path / "metadata"

    formats = [(".jpg", "JPEG"), (".jpeg", "JPEG"), (".png", "PNG"), (".webp", "WEBP")]
    seed = 1
    for cls in EXPECTED_CLASSES:
        for i in range(10):
            ext, fmt = formats[i % len(formats)]
            _save_distinct_image(raw / cls / f"{cls.lower()}_garment{i:02d}{ext}", seed_index=seed, fmt=fmt)
            seed += 1

    # Add multi-view photos of the SAME garment in GOOD (distinct views, same prefix)
    _save_distinct_image(raw / "GOOD" / "coat99_front.jpg", seed_index=501, fmt="JPEG")
    _save_distinct_image(raw / "GOOD" / "coat99_back.jpg", seed_index=502, fmt="JPEG")
    _save_distinct_image(raw / "GOOD" / "coat99_closeup.png", seed_index=503, fmt="PNG")

    # Add an exact duplicate
    dup_src = raw / "GOOD" / "good_garment00.jpg"
    (raw / "GOOD" / "good_garment00_copy.jpg").write_bytes(dup_src.read_bytes())

    # Add invalid / corrupted files (must be reported, NEVER silently discarded)
    (raw / "MINOR_DAMAGE" / "corrupted.jpg").write_bytes(b"not-a-real-jpeg")
    (raw / "SEVERE_DAMAGE" / "empty.png").write_bytes(b"")
    (raw / "SEVERE_DAMAGE" / "notes.txt").write_text("unsupported", encoding="utf-8")

    report = preprocess_dataset.run_preprocessing(
        mode="raw",
        raw_dir=raw,
        processed_dir=processed,
        metadata_dir=metadata,
        image_size=224,
        clean_processed=True,
    )

    assert report["missing_classes"] == []
    assert report["invalid_images_count"] == 3
    assert report["duplicate_images_count"] >= 1
    assert len(report["invalid_files"]) == 3

    # Verify all processed images were resized to 224x224 RGB
    status = inspect_processed_dataset(processed)
    assert status.is_ready_for_training is True
    assert status.is_ready_for_evaluation is True

    # Verify coat99_front, coat99_back, coat99_closeup all landed in the SAME split
    coat_splits: set[str] = set()
    for split in ("train", "validation", "test"):
        for p in (processed / split / "GOOD").iterdir():
            if p.name.startswith("coat99_"):
                coat_splits.add(split)
                with Image.open(p) as im:
                    assert im.size == (224, 224)
                    assert im.mode == "RGB"
    assert len(coat_splits) == 1, f"Garment leaked across splits: {coat_splits}"


def test_organized_mode_detects_cross_split_leakage(tmp_path: Path) -> None:
    processed = tmp_path / "processed"
    metadata = tmp_path / "metadata"

    seed = 100
    for split in ("train", "validation", "test"):
        for cls in EXPECTED_CLASSES:
            _save_distinct_image(processed / split / cls / f"{split}_{cls}.jpg", seed_index=seed)
            seed += 1

    # Inject identical image across train and test (leakage)
    leaked_bytes = (processed / "train" / "GOOD" / "train_GOOD.jpg").read_bytes()
    (processed / "test" / "GOOD" / "leaked_copy.jpg").write_bytes(leaked_bytes)

    report = preprocess_dataset.run_preprocessing(
        mode="organized",
        processed_dir=processed,
        metadata_dir=metadata,
    )
    assert report["duplicate_images_count"] >= 1
    assert any("leakage" in w.lower() for w in report["warnings"])


def test_train_script_fails_cleanly_on_empty_dataset(tmp_path: Path) -> None:
    empty_data = tmp_path / "empty_processed"
    out_dir = tmp_path / "models"
    exit_code = train_script.main(
        ["--data-dir", str(empty_data), "--out-dir", str(out_dir)]
    )
    assert exit_code == 1
    # Must NEVER create a fake model checkpoint when dataset is missing
    assert not (out_dir / "rewear_model.pth").exists()


def test_evaluate_script_writes_honest_pending_report_when_missing(tmp_path: Path) -> None:
    empty_data = tmp_path / "empty_processed"
    missing_model = tmp_path / "models" / "rewear_model.pth"
    report_out = tmp_path / "models" / "evaluation_report.md"

    exit_code = evaluate_script.main(
        [
            "--data-dir",
            str(empty_data),
            "--model",
            str(missing_model),
            "--report-out",
            str(report_out),
        ]
    )
    assert exit_code == 1
    assert report_out.is_file()
    content = report_out.read_text(encoding="utf-8")
    assert "Evaluation Not Performed Yet" in content
    assert "Trained model file not found" in content


def test_ai_service_distinguishes_all_unavailable_readiness_states(tmp_path: Path) -> None:
    data_dir = tmp_path / "datasets" / "processed"
    model_path = tmp_path / "models" / "rewear_model.pth"

    # 1. Dataset not ready & no model
    svc = AIService(Settings(model_path=str(model_path), dataset_dir=str(data_dir)))
    assert svc.status() == ModelStatus.UNAVAILABLE
    assert svc.readiness_state() == ModelReadinessState.DATASET_NOT_READY
    assert svc.dataset_ready() is False

    # 2. Dataset ready, model not trained yet
    seed = 200
    for split in ("train", "validation"):
        for cls in EXPECTED_CLASSES:
            _save_distinct_image(data_dir / split / cls / f"img_{seed}.jpg", seed_index=seed)
            seed += 1
    svc_not_trained = AIService(Settings(model_path=str(model_path), dataset_dir=str(data_dir)))
    assert svc_not_trained.dataset_ready() is True
    assert svc_not_trained.readiness_state() == ModelReadinessState.MODEL_NOT_TRAINED

    # 3. Companion model metadata exists, but .pth file is missing
    model_path.parent.mkdir(parents=True, exist_ok=True)
    (model_path.parent / "model_config.json").write_text(json.dumps({"backbone": "mobilenet_v2"}), encoding="utf-8")
    svc_missing = AIService(Settings(model_path=str(model_path), dataset_dir=str(data_dir)))
    assert svc_missing.readiness_state() == ModelReadinessState.MODEL_FILE_MISSING

    # 4. Corrupt model file exists -> MODEL_LOAD_ERROR
    model_path.write_bytes(b"corrupt-not-a-pytorch-checkpoint")
    svc_corrupt = AIService(Settings(model_path=str(model_path), dataset_dir=str(data_dir)))
    assert svc_corrupt.readiness_state() == ModelReadinessState.MODEL_LOAD_ERROR
    assert svc_corrupt.status() == ModelStatus.UNAVAILABLE
