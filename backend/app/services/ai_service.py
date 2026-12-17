"""AI inference service.

Design goals:
  - Separate AI classification from recommendation logic.
  - NEVER fabricate predictions. If no trained checkpoint exists, report
    model_status="unavailable" with an exact readiness_state distinguishing:
      * dataset_not_ready   (dataset folder is empty or missing classes)
      * model_not_trained   (dataset is ready, but training has not produced a model yet)
      * model_file_missing  (model metadata exists, but the .pth checkpoint file is missing)
      * model_load_error    (checkpoint file exists, but failed to load)
      * ready               (real trained model loaded and ready for inference)
  - Make it effortless to drop in the trained checkpoint (`backend/models/rewear_model.pth`)
    and restart; nothing else changes.

torch is imported lazily so the rest of the app can run cleanly before PyTorch
is installed or before a model checkpoint exists.
"""
from __future__ import annotations

import threading
from pathlib import Path

from PIL import Image

from app.config import Settings
from app.constants import (
    CLASS_ORDER,
    ModelReadinessState,
    ModelStatus,
)
from app.utils.errors import ModelUnavailableError
from training.dataset_utils import inspect_processed_dataset


class AIService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._model = None
        self._device = None
        self._model_version: str | None = None
        self._lock = threading.Lock()
        self._load_attempted = False
        self._load_error: str | None = None

    # ---- status & readiness inspection --------------------------------------
    @property
    def model_path(self) -> Path:
        return self._settings.resolved_model_path

    @property
    def dataset_dir(self) -> Path:
        return self._settings.resolved_dataset_dir

    def checkpoint_exists(self) -> bool:
        return self.model_path.is_file()

    def dataset_ready(self) -> bool:
        return inspect_processed_dataset(self.dataset_dir).is_ready_for_training

    def _has_companion_model_metadata(self) -> bool:
        parent = self.model_path.parent
        return (parent / "model_config.json").is_file() or (
            parent / "training_history.json"
        ).is_file()

    def readiness_state(self) -> ModelReadinessState:
        """Return the exact readiness state without importing torch when no file exists."""
        if self.checkpoint_exists():
            try:
                self._ensure_loaded()
                return ModelReadinessState.READY
            except Exception:  # noqa: BLE001 - surfaced via status_detail
                return ModelReadinessState.MODEL_LOAD_ERROR

        if self._has_companion_model_metadata():
            return ModelReadinessState.MODEL_FILE_MISSING
        if not self.dataset_ready():
            return ModelReadinessState.DATASET_NOT_READY
        return ModelReadinessState.MODEL_NOT_TRAINED

    def status(self) -> ModelStatus:
        """Report coarse availability (available vs unavailable)."""
        return (
            ModelStatus.AVAILABLE
            if self.readiness_state() == ModelReadinessState.READY
            else ModelStatus.UNAVAILABLE
        )

    def status_detail(self) -> str:
        state = self.readiness_state()
        if state == ModelReadinessState.READY:
            return "Trained model checkpoint loaded and ready for inference."
        if state == ModelReadinessState.DATASET_NOT_READY:
            return (
                "Dataset is not ready and no trained model exists yet. "
                f"Expected checkpoint at '{self.model_path}' and processed dataset splits "
                f"under '{self.dataset_dir}'. Add your labeled clothing images to "
                "backend/datasets/raw/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE}/, run "
                "`python preprocess_dataset.py --mode raw`, then run `python train.py`."
            )
        if state == ModelReadinessState.MODEL_NOT_TRAINED:
            return (
                "Processed dataset is ready, but the AI model has not been trained yet. "
                f"No checkpoint found at '{self.model_path}'. Run `python train.py` "
                "from backend/ to train and save the model."
            )
        if state == ModelReadinessState.MODEL_FILE_MISSING:
            return (
                f"Model metadata exists in '{self.model_path.parent}', but the trained "
                f"checkpoint file '{self.model_path}' is missing. Restore the .pth file "
                "or re-run `python train.py`."
            )
        return f"Model file exists at '{self.model_path}' but failed to load: {self._load_error}"

    @property
    def model_version(self) -> str | None:
        return self._model_version

    # ---- loading ------------------------------------------------------------
    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            self._load_attempted = True
            if not self.checkpoint_exists():
                state = self.readiness_state()
                raise ModelUnavailableError(
                    self.status_detail(),
                    details={
                        "readiness_state": state.value,
                        "dataset_ready": self.dataset_ready(),
                        "model_path": str(self.model_path),
                    },
                )

            try:
                import torch  # lazy import

                from app.services.model_factory import build_model

                self._device = torch.device("cpu")
                checkpoint = torch.load(
                    self.model_path, map_location=self._device, weights_only=False
                )

                expected_classes = [c.value for c in CLASS_ORDER]

                # Checkpoints may be a dict wrapper (from backend/train.py) or raw state_dict.
                if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
                    saved_classes = checkpoint.get("classes")
                    if saved_classes is not None and list(saved_classes) != expected_classes:
                        raise ValueError(
                            f"Checkpoint classes {saved_classes} do not match expected "
                            f"classes {expected_classes}."
                        )
                    state_dict = checkpoint["state_dict"]
                    backbone = checkpoint.get(
                        "backbone", self._settings.model_backbone
                    )
                    self._model_version = checkpoint.get("version")
                else:
                    state_dict = checkpoint
                    backbone = self._settings.model_backbone
                    self._model_version = None

                model = build_model(
                    backbone=backbone,
                    num_classes=len(CLASS_ORDER),
                    pretrained=False,
                )
                model.load_state_dict(state_dict)
                model.eval()
                model.to(self._device)
                self._model = model
                self._load_error = None
            except ModelUnavailableError:
                raise
            except Exception as exc:  # noqa: BLE001
                self._load_error = str(exc)
                self._model = None
                raise ModelUnavailableError(
                    "The trained model file exists but could not be loaded. "
                    "Verify the checkpoint file and PyTorch installation.",
                    details={
                        "readiness_state": ModelReadinessState.MODEL_LOAD_ERROR.value,
                        "dataset_ready": self.dataset_ready(),
                        "model_path": str(self.model_path),
                    },
                ) from exc

    # ---- inference ----------------------------------------------------------
    def predict(self, image: Image.Image) -> dict:
        """Run real inference on a single image. Returns raw condition + probabilities.

        Raises ModelUnavailableError if no usable checkpoint exists.
        The recommendation mapping and uncertainty decision happen in the
        recommendation service, keeping classification and recommendation
        separate.
        """
        return self.predict_batch([image])[0]

    def predict_batch(self, images: list[Image.Image]) -> list[dict]:
        """Run real batched inference on one or more PIL RGB images.

        Raises ModelUnavailableError if no usable checkpoint exists.
        """
        if not images:
            return []

        self._ensure_loaded()

        import torch

        from app.services.image_service import preprocess

        batch = torch.cat([preprocess(img) for img in images], dim=0).to(self._device)
        with torch.no_grad():
            logits = self._model(batch)
            probs_batch = torch.softmax(logits, dim=1)

        results: list[dict] = []
        for row in probs_batch:
            prob_values = row.tolist()
            probabilities = {
                cls.value: float(prob_values[i]) for i, cls in enumerate(CLASS_ORDER)
            }
            top_index = int(torch.argmax(row).item())
            predicted = CLASS_ORDER[top_index]
            confidence = float(prob_values[top_index])
            results.append(
                {
                    "raw_condition": predicted,
                    "confidence": confidence,
                    "probabilities": probabilities,
                    "model_version": self._model_version,
                }
            )
        return results


_service: AIService | None = None


def get_ai_service(settings: Settings) -> AIService:
    global _service
    if _service is None:
        _service = AIService(settings)
    return _service
