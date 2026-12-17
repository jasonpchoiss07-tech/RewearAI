"""Pydantic schemas for the analysis API."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.constants import Category, Condition, ModelReadinessState, ModelStatus


class Probabilities(BaseModel):
    """Per-class probabilities produced by the model (sum ~= 1.0)."""

    GOOD: float = Field(ge=0.0, le=1.0)
    MINOR_DAMAGE: float = Field(ge=0.0, le=1.0)
    SEVERE_DAMAGE: float = Field(ge=0.0, le=1.0)


class PhotoAssessment(BaseModel):
    """Per-photo model output when one full-size photo and optional damage close-ups are analyzed."""

    role: Literal["full", "damage_detail"]
    index: int = Field(ge=0)
    filename: str | None = None
    condition: Condition
    confidence: float = Field(ge=0.0, le=1.0)
    probabilities: Probabilities


class AnalysisResult(BaseModel):
    """Structured result returned by POST /api/analyze.

    `probabilities` and `confidence` are only present when the model is
    available and inference actually ran. When the model is unavailable the
    backend returns model_status="unavailable" and NO fabricated numbers.
    """

    condition: Condition
    recommendation: Category
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    probabilities: Probabilities | None = None
    model_status: ModelStatus
    model_version: str | None = None
    explanation: str
    title: str
    description: str
    acceptance_message: str = (
        "Regardless of the analysis result, ReWear AI accepts your clothing."
    )
    is_uncertain: bool = False
    photos_analyzed: int = Field(default=1, ge=1)
    damage_photos_count: int = Field(default=0, ge=0)
    photo_assessments: list[PhotoAssessment] = Field(default_factory=list)


class ModelInfo(BaseModel):
    """Health/status payload describing the AI model availability."""

    model_status: ModelStatus
    readiness_state: ModelReadinessState
    dataset_ready: bool
    model_backbone: str
    model_version: str | None = None
    model_path: str
    confidence_threshold: float
    classes: list[str]
    detail: str
