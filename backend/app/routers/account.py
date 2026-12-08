"""Supabase status and authenticated user profile endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.dependencies import current_user_dep, supabase_service_dep
from app.schemas.profile import (
    ProfileResponse,
    ProfileSummaryResponse,
    ProfileUpdateRequest,
    RegisterRequest,
    RegisterResponse,
    SupabaseStatusResponse,
)
from app.services.supabase_service import AuthenticatedUser, SupabaseService

router = APIRouter(prefix="/api", tags=["account"])


@router.get("/supabase/status", response_model=SupabaseStatusResponse)
async def supabase_status(
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> SupabaseStatusResponse:
    """Report Supabase configuration and reachability without exposing any secrets."""
    reachable, detail = await supabase.health_check()
    return SupabaseStatusResponse(
        configured=supabase.configured,
        admin_configured=supabase.admin_configured,
        reachable=reachable,
        detail=detail,
    )


@router.post("/auth/register", response_model=RegisterResponse, status_code=201)
async def register_account(
    body: RegisterRequest,
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> RegisterResponse:
    """Create a user account with password-only sign-in (no email verification step)."""
    created = await supabase.register_user_instant(
        email=str(body.email),
        password=body.password,
        username=body.username,
        country=body.country,
    )
    return RegisterResponse(**created)


@router.get("/profile/me", response_model=ProfileSummaryResponse)
async def get_my_profile(
    user: AuthenticatedUser = Depends(current_user_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> ProfileSummaryResponse:
    """Return the signed-in user's profile, statistics, points, and contribution history."""
    summary = await supabase.get_profile_summary(user)
    return ProfileSummaryResponse(**summary)


@router.patch("/profile/me", response_model=ProfileResponse)
async def update_my_profile(
    body: ProfileUpdateRequest,
    user: AuthenticatedUser = Depends(current_user_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> ProfileResponse:
    """Update the signed-in user's username, country, or avatar URL (RLS-enforced)."""
    updated = await supabase.update_profile(user, body.model_dump(exclude_none=True))
    return ProfileResponse(**updated)
