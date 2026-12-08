"""Server-side point awarding service (strictly service_role only).

Rule:
  - Default 1 verified clothing item = 10 points (configurable via POINTS_PER_VERIFIED_ITEM).
  - Points are NEVER awarded for uploading photos, scanning, creating sessions,
    submitting requests, or unverified clothing.
  - Duplicate awards for the same clothing_item_id are prevented both in code and
    at the PostgreSQL unique-index level (`uq_point_transactions_one_reward_per_item`).
"""
from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.services.supabase_service import SupabaseService
from app.utils.errors import ReWearError


class PointsService:
    def __init__(self, settings: Settings, supabase: SupabaseService) -> None:
        self._settings = settings
        self._supabase = supabase

    @property
    def points_per_verified_item(self) -> int:
        return max(1, int(self._settings.points_per_verified_item))

    async def award_points_for_verified_item(
        self,
        clothing_item_id: str,
        verification_record_id: str | None = None,
        points_override: int | None = None,
    ) -> dict[str, Any]:
        """Award points once for a physically verified clothing item via server-only RPC."""
        headers = self._supabase._admin_headers()
        points_value = (
            points_override
            if (points_override is not None and points_override > 0)
            else self.points_per_verified_item
        )

        payload: dict[str, Any] = {
            "p_clothing_item_id": clothing_item_id,
            "p_verification_record_id": verification_record_id,
            "p_points_override": points_value,
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(
                    f"{self._supabase.base_url}/rest/v1/rpc/award_points_for_verified_item",
                    headers=headers,
                    json=payload,
                )
        except httpx.HTTPError as exc:
            raise ReWearError("Could not reach Supabase to award verification points.") from exc

        if res.status_code >= 400:
            raise ReWearError(
                f"Failed to award verification points (HTTP {res.status_code})."
            )
        return res.json()
