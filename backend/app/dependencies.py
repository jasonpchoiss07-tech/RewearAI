"""FastAPI dependency providers."""
from __future__ import annotations

from fastapi import Depends, Header

from app.config import Settings, get_settings
from app.services.ai_service import AIService, get_ai_service
from app.services.supabase_service import (
    AuthenticatedUser,
    SupabaseService,
    get_supabase_service,
)
from app.services.verification_service import VerificationService
from app.utils.errors import ForbiddenError, UnauthorizedError


def settings_dep() -> Settings:
    return get_settings()


def ai_service_dep() -> AIService:
    return get_ai_service(get_settings())


def supabase_service_dep(
    settings: Settings = Depends(settings_dep),
) -> SupabaseService:
    return get_supabase_service(settings)


def verification_service_dep(
    settings: Settings = Depends(settings_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> VerificationService:
    return VerificationService(settings, supabase)


def _extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


async def current_user_dep(
    authorization: str | None = Header(default=None),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> AuthenticatedUser:
    """Require a valid Supabase Bearer JWT."""
    token = _extract_bearer_token(authorization)
    if not token:
        raise UnauthorizedError("Authentication required. Please log in.")
    return await supabase.verify_access_token(token)


async def optional_user_dep(
    authorization: str | None = Header(default=None),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> AuthenticatedUser | None:
    """Return the authenticated user if a Bearer token is supplied, otherwise None."""
    token = _extract_bearer_token(authorization)
    if not token or not supabase.configured:
        return None
    return await supabase.verify_access_token(token)


async def staff_user_dep(
    user: AuthenticatedUser = Depends(current_user_dep),
    verification: VerificationService = Depends(verification_service_dep),
) -> AuthenticatedUser:
    """Require an authenticated user with authorized staff or admin permissions."""
    is_staff, _role = await verification.resolve_user_role(user)
    if not is_staff:
        raise ForbiddenError(
            "Authorized staff permission is required for verification operations."
        )
    return user
