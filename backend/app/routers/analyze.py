"""Analysis router: full-size + optional damage close-up image upload -> inference -> recommendation."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile

from app.config import Settings
from app.constants import CLASS_ORDER
from app.dependencies import ai_service_dep, settings_dep
from app.schemas.analysis import AnalysisResult, ModelInfo
from app.services.ai_service import AIService
from app.services.recommendation_service import recommend_multi
from app.utils.errors import ReWearError, TooManyFilesError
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
    file: UploadFile = File(
        ...,
        description="Required full-size photo of the clothing item.",
    ),
    damage_files: list[UploadFile] | None = File(
        default=None,
        description="Optional repeatable close-up photos of damage (holes, tears, stains, scuffs).",
    ),
    ai: AIService = Depends(ai_service_dep),
    settings: Settings = Depends(settings_dep),
) -> AnalysisResult:
    """Validate uploaded clothing image(s) and run real model inference.

    Always requires 1 full-size garment photo (`file`) and optionally accepts
    0..N damage close-up photos (`damage_files`) for more detailed accuracy.
    Raises ModelUnavailableError (503) when no trained checkpoint exists —
    the backend never fabricates a prediction.
    """
    raw_full = await file.read()

    # Decode + validate required full-size garment photo.
    full_image = validate_upload(raw_full, file.content_type, settings.max_upload_size)

    # Decode + validate optional damage close-up photos if provided.
    damage_uploads = damage_files or []
    if len(damage_uploads) > settings.max_damage_photos:
        raise TooManyFilesError(
            f"You can upload at most {settings.max_damage_photos} damage close-up photos per clothing item."
        )

    damage_images = []
    damage_filenames: list[str | None] = []
    for idx, detail_file in enumerate(damage_uploads, start=1):
        raw_detail = await detail_file.read()
        try:
            decoded = validate_upload(
                raw_detail, detail_file.content_type, settings.max_upload_size
            )
        except ReWearError as exc:
            raise type(exc)(
                f"Damage close-up photo #{idx}: {exc.message}",
                details=exc.details,
            ) from exc
        damage_images.append(decoded)
        damage_filenames.append(detail_file.filename)

    # Real inference only. ModelUnavailableError bubbles up if not ready.
    if damage_images:
        predictions = ai.predict_batch([full_image, *damage_images])
        full_pred = predictions[0]
        damage_preds = predictions[1:]
    else:
        full_pred = ai.predict(full_image)
        damage_preds = []

    return recommend_multi(
        full_prediction=full_pred,
        damage_predictions=damage_preds,
        confidence_threshold=settings.confidence_threshold,
        model_version=full_pred["model_version"],
        full_filename=file.filename,
        damage_filenames=damage_filenames,
    )
