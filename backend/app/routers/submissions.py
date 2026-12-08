"""Clothing submission and authorized staff verification router."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.dependencies import (
    current_user_dep,
    staff_user_dep,
    verification_service_dep,
)
from app.schemas.submission import (
    CreateSubmissionRequest,
    StaffStatusResponse,
    StaffVerifyItemRequest,
    StaffVerifyItemResponse,
    SubmissionDetailResponse,
)
from app.services.supabase_service import AuthenticatedUser
from app.services.verification_service import VerificationService

router = APIRouter(prefix="/api", tags=["submissions-and-verification"])


@router.post("/submissions", response_model=SubmissionDetailResponse, status_code=201)
async def create_submission(
    body: CreateSubmissionRequest,
    user: AuthenticatedUser = Depends(current_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> SubmissionDetailResponse:
    """Submit selected scanned clothing items for physical handover."""
    created = await verification.create_submission(user, body.model_dump())
    return SubmissionDetailResponse(**created)


@router.get("/submissions/me", response_model=list[SubmissionDetailResponse])
async def list_my_submissions(
    user: AuthenticatedUser = Depends(current_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> list[SubmissionDetailResponse]:
    """List the signed-in user's clothing submissions and item lifecycle statuses."""
    rows = await verification.list_user_submissions(user)
    return [SubmissionDetailResponse(**r) for r in rows]


@router.get("/staff/status", response_model=StaffStatusResponse)
async def get_staff_status(
    user: AuthenticatedUser = Depends(current_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> StaffStatusResponse:
    """Check whether the signed-in user has authorized staff verification permissions."""
    is_staff, role = await verification.resolve_user_role(user)
    return StaffStatusResponse(is_staff=is_staff, role=role)


@router.get("/staff/submissions", response_model=list[SubmissionDetailResponse])
async def list_staff_submissions(
    status: Literal["all", "submitted", "in_review", "verified", "collected", "cancelled"] = Query(
        default="all"
    ),
    _staff: AuthenticatedUser = Depends(staff_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> list[SubmissionDetailResponse]:
    """Authorized staff endpoint: list submitted clothing batches for physical inspection."""
    rows = await verification.list_staff_submissions(status_filter=status)
    return [SubmissionDetailResponse(**r) for r in rows]


@router.post(
    "/staff/items/{item_id}/verify",
    response_model=StaffVerifyItemResponse,
)
async def staff_verify_item(
    item_id: str,
    body: StaffVerifyItemRequest,
    staff: AuthenticatedUser = Depends(staff_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> StaffVerifyItemResponse:
    """Authorized staff endpoint: atomically verify, reject, mark processed, or reverse an item."""
    result = await verification.verify_item(
        item_id=item_id,
        reviewer=staff,
        decision=body.decision,
        verified_condition=body.verified_condition,
        verified_action=body.verified_action,
        notes=body.notes,
    )
    return StaffVerifyItemResponse(**result)
