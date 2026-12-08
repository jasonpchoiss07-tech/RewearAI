"""Server-side Supabase Auth & PostgREST integration service.

Security principles:
  - User-facing reads/writes forward the user's Supabase JWT so PostgreSQL RLS
    enforces row ownership at the database layer.
  - SUPABASE_SERVICE_ROLE_KEY is strictly server-side and NEVER returned to clients.
  - Sensitive fields (total_points, verification_status) are never accepted from
    user profile update payloads.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings
from app.utils.errors import (
    ConflictError,
    ReWearError,
    ServiceNotConfiguredError,
    UnauthorizedError,
)


@dataclass
class AuthenticatedUser:
    id: str
    email: str
    access_token: str


class SupabaseService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    @property
    def base_url(self) -> str:
        url = self._settings.supabase_url.strip().rstrip("/")
        if url.lower().endswith("/rest/v1"):
            url = url[:-8].rstrip("/")
        return url

    @property
    def configured(self) -> bool:
        return self._settings.supabase_configured

    @property
    def admin_configured(self) -> bool:
        return self._settings.supabase_admin_configured

    def _require_configured(self) -> None:
        if not self.configured:
            raise ServiceNotConfiguredError(
                "Supabase is not configured on the backend. Set SUPABASE_URL and SUPABASE_ANON_KEY."
            )

    def _user_headers(self, access_token: str) -> dict[str, str]:
        return {
            "apikey": self._settings.supabase_anon_key.strip(),
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }

    def _admin_headers(self) -> dict[str, str]:
        if not self.admin_configured:
            raise ServiceNotConfiguredError(
                "Supabase service role key is not configured on the backend."
            )
        key = self._settings.supabase_service_role_key.strip()
        headers = {
            "apikey": key,
            "Content-Type": "application/json",
        }
        # Legacy service_role keys are JWTs and require Authorization: Bearer;
        # new sb_secret_* keys authenticate via the apikey header directly.
        if not key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {key}"
        return headers

    async def health_check(self) -> tuple[bool, str]:
        if not self.configured:
            return (
                False,
                "Supabase environment variables (SUPABASE_URL, SUPABASE_ANON_KEY) are not set yet.",
            )
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.get(
                    f"{self.base_url}/auth/v1/health",
                    headers={"apikey": self._settings.supabase_anon_key.strip()},
                )
            if res.status_code < 400:
                return True, "Supabase Auth service is reachable."
            return False, f"Supabase returned HTTP {res.status_code}."
        except httpx.HTTPError:
            return False, "Could not reach Supabase Auth endpoint."

    async def verify_access_token(self, access_token: str) -> AuthenticatedUser:
        """Validate a user's Supabase JWT against Supabase Auth."""
        self._require_configured()
        if not access_token:
            raise UnauthorizedError("Missing authentication token.")

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(
                    f"{self.base_url}/auth/v1/user",
                    headers=self._user_headers(access_token),
                )
        except httpx.HTTPError as exc:
            raise ReWearError(
                "Could not verify session with Supabase Auth."
            ) from exc

        if res.status_code != 200:
            raise UnauthorizedError("Invalid or expired authentication session.")

        data = res.json()
        user_id = data.get("id")
        if not user_id:
            raise UnauthorizedError("Invalid authentication token payload.")
        return AuthenticatedUser(
            id=str(user_id),
            email=str(data.get("email") or ""),
            access_token=access_token,
        )

    async def get_profile_summary(self, user: AuthenticatedUser) -> dict[str, Any]:
        """Fetch the authenticated user's profile, stats, points, and clothing history (RLS-enforced)."""
        self._require_configured()
        headers = self._user_headers(user.access_token)

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                profile_res = await client.get(
                    f"{self.base_url}/rest/v1/profiles",
                    headers=headers,
                    params={"id": f"eq.{user.id}", "select": "*"},
                )
                items_res = await client.get(
                    f"{self.base_url}/rest/v1/clothing_items",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "select": "id,image_path,image_url,predicted_condition,recommended_action,confidence,verification_status,created_at",
                        "order": "created_at.desc",
                        "limit": "50",
                    },
                )
                points_res = await client.get(
                    f"{self.base_url}/rest/v1/point_transactions",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "select": "id,points,reason,category,created_at",
                        "order": "created_at.desc",
                        "limit": "50",
                    },
                )
        except httpx.HTTPError as exc:
            raise ReWearError("Could not load profile data from Supabase.") from exc

        if profile_res.status_code != 200:
            raise ReWearError("Failed to retrieve user profile from database.")

        profiles = profile_res.json()
        if not profiles:
            raise ReWearError("User profile record was not found.")
        profile = profiles[0]

        clothing_items = items_res.json() if items_res.status_code == 200 else []
        point_txs = points_res.json() if points_res.status_code == 200 else []

        stats = {
            "total_points": int(profile.get("total_points") or 0),
            "total_contributions": len(clothing_items),
            "verified_items": sum(
                1 for i in clothing_items if i.get("verification_status") == "verified"
            ),
            "pending_items": sum(
                1 for i in clothing_items if i.get("verification_status") == "pending"
            ),
            "donate_count": sum(
                1 for i in clothing_items if i.get("recommended_action") == "DONATE"
            ),
            "repair_count": sum(
                1 for i in clothing_items if i.get("recommended_action") == "REPAIR"
            ),
            "recycle_count": sum(
                1 for i in clothing_items if i.get("recommended_action") == "RECYCLE"
            ),
        }

        return {
            "profile": profile,
            "stats": stats,
            "point_history": point_txs,
            "clothing_history": clothing_items,
        }

    async def update_profile(
        self, user: AuthenticatedUser, updates: dict[str, Any]
    ) -> dict[str, Any]:
        """Update ONLY allowed profile fields (username, country, avatar_url) under RLS."""
        self._require_configured()
        allowed_keys = {"username", "country", "avatar_url"}
        safe_payload = {
            k: v for k, v in updates.items() if k in allowed_keys and v is not None
        }
        if not safe_payload:
            summary = await self.get_profile_summary(user)
            return summary["profile"]

        headers = {
            **self._user_headers(user.access_token),
            "Prefer": "return=representation",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.patch(
                    f"{self.base_url}/rest/v1/profiles",
                    headers=headers,
                    params={"id": f"eq.{user.id}"},
                    json=safe_payload,
                )
        except httpx.HTTPError as exc:
            raise ReWearError("Could not update user profile.") from exc

        if res.status_code == 409:
            raise ConflictError("That username is already taken. Please choose another.")
        if res.status_code >= 400:
            body_text = res.text.lower()
            if "23505" in body_text or "unique" in body_text or "duplicate" in body_text:
                raise ConflictError("That username is already taken. Please choose another.")
            raise ReWearError("Failed to update user profile.")

        rows = res.json()
        if not rows:
            raise ReWearError("User profile record was not found.")
        return rows[0]

    async def register_user_instant(
        self,
        *,
        email: str,
        password: str,
        username: str,
        country: str,
    ) -> dict[str, Any]:
        """Create a Supabase Auth user with email pre-confirmed (password-only MVP flow)."""
        self._require_configured()
        admin_headers = self._admin_headers()

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                # 1. Check unique username before creating auth user
                rpc_res = await client.post(
                    f"{self.base_url}/rest/v1/rpc/is_username_available",
                    headers={
                        "apikey": self._settings.supabase_anon_key.strip(),
                        "Content-Type": "application/json",
                    },
                    json={"candidate": username},
                )
                if rpc_res.status_code == 200 and rpc_res.json() is False:
                    raise ConflictError(
                        "That username is already taken. Please choose another."
                    )

                # 2. Create user via Admin API with email_confirm=True
                res = await client.post(
                    f"{self.base_url}/auth/v1/admin/users",
                    headers=admin_headers,
                    json={
                        "email": email,
                        "password": password,
                        "email_confirm": True,
                        "user_metadata": {
                            "username": username,
                            "country": country,
                        },
                    },
                )
        except ConflictError:
            raise
        except httpx.HTTPError as exc:
            raise ReWearError("Could not reach Supabase Auth to create account.") from exc

        if res.status_code >= 400:
            body_text = res.text.lower()
            if "already" in body_text or "exists" in body_text or "registered" in body_text:
                raise ConflictError(
                    "An account with this email already exists. Try logging in instead."
                )
            msg = "Could not create account."
            try:
                err_data = res.json()
                msg = err_data.get("msg") or err_data.get("message") or msg
            except Exception:
                pass
            raise ReWearError(msg)

        data = res.json()
        return {
            "id": str(data.get("id", "")),
            "email": str(data.get("email", email)),
            "username": username,
            "email_confirmed": True,
        }


def get_supabase_service(settings: Settings) -> SupabaseService:
    return SupabaseService(settings)
