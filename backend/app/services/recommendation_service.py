"""Deterministic recommendation engine.

Kept strictly separate from the AI model. It takes the model's raw condition +
confidence and decides:
  1. whether the prediction is confident enough (uncertainty handling), and
  2. which ReWear AI management category applies.

All user-facing copy for each outcome lives here so it stays consistent.
"""
from __future__ import annotations

from app.constants import (
    CONDITION_TO_CATEGORY,
    Category,
    Condition,
)
from app.schemas.analysis import AnalysisResult, Probabilities
from app.constants import ModelStatus

ACCEPTANCE_MESSAGE = (
    "Regardless of the analysis result, ReWear AI accepts your clothing."
)

# Static copy per final category.
_COPY: dict[Category, dict[str, str]] = {
    Category.DONATE: {
        "title": "Your Clothing Is Ready for a Second Life!",
        "description": (
            "Your clothing appears to be in good condition and suitable for "
            "donation. ReWear AI accepts your clothing and categorizes it for "
            "donation."
        ),
    },
    Category.REPAIR: {
        "title": "Your Clothing Deserves Another Chance!",
        "description": (
            "Your clothing has minor visible damage but may still be useful "
            "after repair. ReWear AI accepts your clothing and categorizes it "
            "for repair."
        ),
    },
    Category.RECYCLE: {
        "title": "Give This Clothing a New Purpose!",
        "description": (
            "Your clothing appears to have severe visible damage and may be "
            "unsuitable for normal wear or practical repair. ReWear AI accepts "
            "your clothing and categorizes it for recycling assessment. Actual "
            "recyclability depends on fabric material, contamination, and "
            "available recycling facilities."
        ),
    },
    Category.NEEDS_MANUAL_REVIEW: {
        "title": "Further Assessment Is Needed.",
        "description": (
            "The AI cannot confidently determine the condition of your "
            "clothing. Please upload a clearer image or have the item assessed "
            "further."
        ),
    },
}

_CONDITION_LABEL = {
    Condition.GOOD: "Good",
    Condition.MINOR_DAMAGE: "Minor Damage",
    Condition.SEVERE_DAMAGE: "Severe Damage",
    Condition.UNCERTAIN: "Uncertain",
}


def _build_explanation(
    condition: Condition, confidence: float | None, uncertain: bool
) -> str:
    """Explanation built ONLY from the actual predicted class + confidence.

    No hallucinated damage locations or visual details.
    """
    if uncertain or condition == Condition.UNCERTAIN:
        pct = f"{confidence * 100:.0f}%" if confidence is not None else "low"
        return (
            "The model's highest-confidence prediction did not reach the "
            f"minimum confidence threshold (top confidence was about {pct}). "
            "The item is flagged for manual review rather than assigned a "
            "definitive category."
        )
    label = _CONDITION_LABEL[condition]
    pct = f"{confidence * 100:.0f}%" if confidence is not None else "N/A"
    return (
        f"The model classified the clothing condition as '{label}' with about "
        f"{pct} confidence. This classification is based on the overall visible "
        "condition in the image and does not localize specific damage."
    )


def recommend(
    raw_condition: Condition,
    confidence: float,
    probabilities: dict[str, float],
    confidence_threshold: float,
    model_version: str | None,
) -> AnalysisResult:
    """Map a confident model prediction to a final AnalysisResult."""
    uncertain = confidence < confidence_threshold

    if uncertain:
        condition = Condition.UNCERTAIN
        category = Category.NEEDS_MANUAL_REVIEW
    else:
        condition = raw_condition
        category = CONDITION_TO_CATEGORY[raw_condition]

    copy = _COPY[category]
    return AnalysisResult(
        condition=condition,
        recommendation=category,
        confidence=confidence,
        probabilities=Probabilities(**probabilities),
        model_status=ModelStatus.AVAILABLE,
        model_version=model_version,
        explanation=_build_explanation(condition, confidence, uncertain),
        title=copy["title"],
        description=copy["description"],
        acceptance_message=ACCEPTANCE_MESSAGE,
        is_uncertain=uncertain,
    )
