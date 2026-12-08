"""Analysis router: image upload -> inference -> recommendation."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile

from app.config import Settings
from app.constants import CLASS_ORDER
from app.dependencies import ai_service_dep, settings_dep
from app.schemas.analysis import AnalysisResult, ModelInfo
from app.services.ai_service import AIService
from app.services.recommendation_service import recommend
from app.utils.validation import validate_upload

router = APIRouter(prefix="/api", tags=["analysis"])


@router.get("/model-info", response_model=ModelInfo)
def model_info(
    ai: AIService = Depends(ai_service_dep),
    settings: Settings = Depends(settings_dep),
) -> ModelInfo:
    """Report whether a real trained model is available. No fabrication."""
    status = ai.status()
    readiness = ai.readiness_state()
    return ModelInfo(
        model_status=status,
        readiness_state=readiness,
        dataset_ready=ai.dataset_ready(),
        model_backbone=settings.model_backbone,
        model_version=ai.model_version,
        model_path=str(ai.model_path),
        confidence_threshold=settings.confidence_threshold,
        classes=[c.value for c in CLASS_ORDER],
        detail=ai.status_detail(),
    )


@router.post("/analyze", response_model=AnalysisResult)
async def analyze(
    file: UploadFile = File(...),
    ai: AIService = Depends(ai_service_dep),
    settings: Settings = Depends(settings_dep),
) -> AnalysisResult:
    """Validate an uploaded clothing image and run real model inference.

    Raises ModelUnavailableError (503) when no trained checkpoint exists —
    the backend never fabricates a prediction.
    """
    raw = await file.read()

    # Decode + validate (raises ReWearError subclasses -> handled globally).
    image = validate_upload(raw, file.content_type, settings.max_upload_size)

    # Real inference only. ModelUnavailableError bubbles up if not ready.
    prediction = ai.predict(image)

    return recommend(
        raw_condition=prediction["raw_condition"],
        confidence=prediction["confidence"],
        probabilities=prediction["probabilities"],
        confidence_threshold=settings.confidence_threshold,
        model_version=prediction["model_version"],
    )
