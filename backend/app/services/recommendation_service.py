"""Deterministic recommendation engine.

Kept strictly separate from the AI model. It takes the model's raw condition +
confidence and decides:
  1. whether the prediction is confident enough (uncertainty handling), and
  2. which ReWear AI management category applies.

All user-facing copy for each outcome lives here so it stays consistent.
"""
from __future__ import annotations

from app.constants import (
    CLASS_ORDER,
    CONDITION_TO_CATEGORY,
    Category,
    Condition,
    ModelStatus,
)
from app.schemas.analysis import AnalysisResult, PhotoAssessment, Probabilities

_SEVERITY_RANK: dict[Condition, int] = {
    Condition.GOOD: 0,
    Condition.MINOR_DAMAGE: 1,
    Condition.SEVERE_DAMAGE: 2,
}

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
    condition: Condition,
    confidence: float | None,
    uncertain: bool,
    *,
    damage_photos_count: int = 0,
    ambiguous_damage_detail: bool = False,
) -> str:
    """Explanation built ONLY from the actual predicted class + confidence.

    No hallucinated damage locations or visual details.
    """
    total_photos = 1 + damage_photos_count
    photo_prefix = ""
    if damage_photos_count > 0:
        detail_word = "photo" if damage_photos_count == 1 else "photos"
        photo_prefix = (
            f"Analyzed {total_photos} photos (1 full-size garment photo and "
            f"{damage_photos_count} damage close-up {detail_word}). "
        )

    if uncertain or condition == Condition.UNCERTAIN:
        pct = f"{confidence * 100:.0f}%" if confidence is not None else "low"
        if ambiguous_damage_detail:
            return (
                f"{photo_prefix}A submitted damage close-up photo indicated likely "
                f"damage, but individual severity confidence did not reach the "
                f"minimum threshold (top confidence was about {pct}). The item is "
                "flagged for manual review rather than assigned a definitive category."
            )
        return (
            f"{photo_prefix}The model's highest-confidence prediction did not reach the "
            f"minimum confidence threshold (top confidence was about {pct}). "
            "The item is flagged for manual review rather than assigned a "
            "definitive category."
        )
    label = _CONDITION_LABEL[condition]
    pct = f"{confidence * 100:.0f}%" if confidence is not None else "N/A"
    if damage_photos_count > 0:
        return (
            f"{photo_prefix}Based on the most severe visible condition detected "
            f"across the submitted views, the model classified the clothing condition "
            f"as '{label}' with about {pct} confidence."
        )
    return (
        f"The model classified the clothing condition as '{label}' with about "
        f"{pct} confidence. This classification is based on the overall visible "
        "condition in the image and does not localize specific damage."
    )


def _mean_probabilities(preds: list[dict]) -> dict[str, float]:
    n = len(preds)
    return {
        cls.value: sum(float(p["probabilities"][cls.value]) for p in preds) / n
        for cls in CLASS_ORDER
    }


def _to_photo_assessment(
    pred: dict,
    *,
    role: str,
    index: int,
    filename: str | None,
    confidence_threshold: float,
) -> PhotoAssessment:
    conf = float(pred["confidence"])
    cond = pred["raw_condition"] if conf >= confidence_threshold else Condition.UNCERTAIN
    return PhotoAssessment(
        role=role,  # type: ignore[arg-type]
        index=index,
        filename=filename,
        condition=cond,
        confidence=conf,
        probabilities=Probabilities(**pred["probabilities"]),
    )


def recommend(
    raw_condition: Condition,
    confidence: float,
    probabilities: dict[str, float],
    confidence_threshold: float,
    model_version: str | None,
) -> AnalysisResult:
    """Map a confident single-image model prediction to a final AnalysisResult."""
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


def recommend_multi(
    full_prediction: dict,
    damage_predictions: list[dict],
    confidence_threshold: float,
    model_version: str | None,
    *,
    full_filename: str | None = None,
    damage_filenames: list[str | None] | None = None,
) -> AnalysisResult:
    """Combine 1 required full-size photo prediction with 0..N optional damage close-ups.

    Severity-aware rule:
      - If no damage close-ups are provided, behaves identically to `recommend()`.
      - When damage close-ups are present, the most severe confident condition
        detected across any view governs the garment's final classification so
        a real hole/tear/stain shown in a close-up is not diluted by a distant
        full-size shot.
      - If a damage close-up has strong combined damage probability
        (MINOR_DAMAGE + SEVERE_DAMAGE >= threshold) while split below threshold,
        the garment is safely flagged as UNCERTAIN / NEEDS_MANUAL_REVIEW rather
        than marked GOOD.
    """
    assessments: list[PhotoAssessment] = [
        _to_photo_assessment(
            full_prediction,
            role="full",
            index=0,
            filename=full_filename,
            confidence_threshold=confidence_threshold,
        )
    ]
    for i, dpred in enumerate(damage_predictions):
        fname = (
            damage_filenames[i]
            if damage_filenames is not None and i < len(damage_filenames)
            else None
        )
        assessments.append(
            _to_photo_assessment(
                dpred,
                role="damage_detail",
                index=i + 1,
                filename=fname,
                confidence_threshold=confidence_threshold,
            )
        )

    if not damage_predictions:
        single = recommend(
            raw_condition=full_prediction["raw_condition"],
            confidence=full_prediction["confidence"],
            probabilities=full_prediction["probabilities"],
            confidence_threshold=confidence_threshold,
            model_version=model_version,
        )
        return single.model_copy(
            update={
                "photos_analyzed": 1,
                "damage_photos_count": 0,
                "photo_assessments": assessments,
            }
        )

    all_preds = [full_prediction, *damage_predictions]
    confident = [p for p in all_preds if float(p["confidence"]) >= confidence_threshold]

    # Check if any damage close-up indicates strong overall damage despite split severity
    ambiguous_damage_preds = [
        p
        for p in damage_predictions
        if float(p["confidence"]) < confidence_threshold
        and (
            float(p["probabilities"]["MINOR_DAMAGE"])
            + float(p["probabilities"]["SEVERE_DAMAGE"])
        )
        >= confidence_threshold
    ]

    ambiguous_damage_detail = False
    if confident:
        max_sev = max(_SEVERITY_RANK[p["raw_condition"]] for p in confident)
        if max_sev >= _SEVERITY_RANK[Condition.MINOR_DAMAGE]:
            governing = [
                p for p in confident if _SEVERITY_RANK[p["raw_condition"]] == max_sev
            ]
            agg_probs = _mean_probabilities(governing)
            raw_condition = governing[0]["raw_condition"]
            confidence = float(agg_probs[raw_condition.value])
            uncertain = confidence < confidence_threshold
        elif ambiguous_damage_preds:
            # Close-up strongly points to damage, split between minor & severe
            worst_ambig = max(
                ambiguous_damage_preds,
                key=lambda p: float(p["probabilities"]["MINOR_DAMAGE"])
                + float(p["probabilities"]["SEVERE_DAMAGE"]),
            )
            agg_probs = dict(worst_ambig["probabilities"])
            raw_condition = worst_ambig["raw_condition"]
            confidence = float(worst_ambig["confidence"])
            uncertain = True
            ambiguous_damage_detail = True
        else:
            # Only GOOD predictions were confident and no close-up strongly indicates damage
            agg_probs = _mean_probabilities(all_preds)
            raw_condition = max(CLASS_ORDER, key=lambda c: agg_probs[c.value])
            confidence = float(agg_probs[raw_condition.value])
            uncertain = confidence < confidence_threshold
    else:
        agg_probs = _mean_probabilities(all_preds)
        raw_condition = max(CLASS_ORDER, key=lambda c: agg_probs[c.value])
        confidence = float(agg_probs[raw_condition.value])
        uncertain = confidence < confidence_threshold
        ambiguous_damage_detail = bool(ambiguous_damage_preds)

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
        probabilities=Probabilities(**agg_probs),
        model_status=ModelStatus.AVAILABLE,
        model_version=model_version,
        explanation=_build_explanation(
            condition,
            confidence,
            uncertain,
            damage_photos_count=len(damage_predictions),
            ambiguous_damage_detail=ambiguous_damage_detail,
        ),
        title=copy["title"],
        description=copy["description"],
        acceptance_message=ACCEPTANCE_MESSAGE,
        is_uncertain=uncertain,
        photos_analyzed=len(all_preds),
        damage_photos_count=len(damage_predictions),
        photo_assessments=assessments,
    )
