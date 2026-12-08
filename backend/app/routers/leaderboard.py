"""Statistics, Point History, and Global Leaderboard API router."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query
import httpx

from app.config import Settings
from app.dependencies import (
    current_user_dep,
    optional_user_dep,
    settings_dep,
    supabase_service_dep,
)
from app.schemas.leaderboard import (
    GlobalLeaderboardResponse,
    LeaderboardEntryResponse,
    MyLeaderboardStandingResponse,
    PointHistoryEntryResponse,
    PointSummaryResponse,
    UserStatisticsResponse,
)
from app.services.statistics_engine import compute_user_statistics
from app.services.supabase_service import AuthenticatedUser, SupabaseService
from app.utils.errors import ReWearError

router = APIRouter(prefix="/api", tags=["statistics-and-leaderboard"])


@router.get("/statistics/me", response_model=UserStatisticsResponse)
async def get_my_statistics(
    user: AuthenticatedUser = Depends(current_user_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> UserStatisticsResponse:
    """Calculate the authenticated user's statistics from real Supabase records."""
    supabase._require_configured()
    headers = supabase._user_headers(user.access_token)

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            items_res = await client.get(
                f"{supabase.base_url}/rest/v1/clothing_items",
                headers=headers,
                params={
                    "user_id": f"eq.{user.id}",
                    "select": "id,submission_id,recommended_action,verification_status,verified_at,created_at,updated_at",
                },
            )
            subs_res = await client.get(
                f"{supabase.base_url}/rest/v1/submissions",
                headers=headers,
                params={"user_id": f"eq.{user.id}", "select": "id"},
            )
    except httpx.HTTPError as exc:
        raise ReWearError("Could not load user statistics from Supabase.") from exc

    if items_res.status_code != 200:
        raise ReWearError("Failed to retrieve clothing statistics.")

    items = items_res.json()
    subs_count = len(subs_res.json()) if subs_res.status_code == 200 else 0
    computed = compute_user_statistics(items, submissions_count=subs_count)
    return UserStatisticsResponse(**computed)


@router.get("/points/me", response_model=PointSummaryResponse)
async def get_my_points(
    user: AuthenticatedUser = Depends(current_user_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
    settings: Settings = Depends(settings_dep),
) -> PointSummaryResponse:
    """Return total points, configurable point rule, and point transaction history."""
    supabase._require_configured()
    headers = supabase._user_headers(user.access_token)

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            profile_res = await client.get(
                f"{supabase.base_url}/rest/v1/profiles",
                headers=headers,
                params={"id": f"eq.{user.id}", "select": "total_points"},
            )
            tx_res = await client.get(
                f"{supabase.base_url}/rest/v1/point_transactions",
                headers=headers,
                params={
                    "user_id": f"eq.{user.id}",
                    "select": "id,points,reason,category,transaction_type,clothing_item_id,created_at",
                    "order": "created_at.desc",
                    "limit": "100",
                },
            )
    except httpx.HTTPError as exc:
        raise ReWearError("Could not load point history from Supabase.") from exc

    total_points = 0
    if profile_res.status_code == 200 and profile_res.json():
        total_points = int(profile_res.json()[0].get("total_points") or 0)

    tx_rows = tx_res.json() if tx_res.status_code == 200 else []
    transactions = [
        PointHistoryEntryResponse(
            id=str(row["id"]),
            points=int(row["points"]),
            reason=str(row["reason"]),
            category=row.get("category"),
            transaction_type=str(row.get("transaction_type") or "VERIFICATION_REWARD"),
            clothing_item_id=row.get("clothing_item_id"),
            created_at=str(row["created_at"]),
        )
        for row in tx_rows
    ]

    return PointSummaryResponse(
        total_points=total_points,
        points_per_verified_item=settings.points_per_verified_item,
        transactions=transactions,
    )


@router.get("/leaderboard", response_model=GlobalLeaderboardResponse)
async def get_global_leaderboard(
    scope: Literal["monthly", "all_time"] = Query(default="all_time"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser | None = Depends(optional_user_dep),
    supabase: SupabaseService = Depends(supabase_service_dep),
) -> GlobalLeaderboardResponse:
    """Return global monthly (UTC) or all-time leaderboard ranked by verified item count."""
    supabase._require_configured()
    anon_headers = {
        "apikey": supabase._settings.supabase_anon_key.strip(),
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            lb_res = await client.post(
                f"{supabase.base_url}/rest/v1/rpc/get_global_leaderboard",
                headers=anon_headers,
                json={"p_scope": scope, "p_limit": limit, "p_offset": offset},
            )
            my_standing: MyLeaderboardStandingResponse | None = None
            if user is not None:
                me_res = await client.post(
                    f"{supabase.base_url}/rest/v1/rpc/get_my_leaderboard_rank",
                    headers=supabase._user_headers(user.access_token),
                    json={"p_scope": scope},
                )
                if me_res.status_code == 200 and me_res.json():
                    row = me_res.json()[0]
                    my_standing = MyLeaderboardStandingResponse(
                        rank=int(row["rank"]) if row.get("rank") is not None else None,
                        user_id=str(row["user_id"]),
                        username=str(row["username"]),
                        avatar_url=row.get("avatar_url"),
                        country=str(row.get("country") or "Indonesia"),
                        verified_count=int(row.get("verified_count") or 0),
                        total_entries=int(row.get("total_entries") or 0),
                        period_month_utc=row.get("period_month_utc"),
                    )
    except httpx.HTTPError as exc:
        raise ReWearError("Could not reach Supabase for leaderboard data.") from exc

    if lb_res.status_code >= 400:
        raise ReWearError(
            "Leaderboard RPC is not available yet. Run supabase/migrations/004_statistics_points_leaderboard.sql in Supabase SQL Editor."
        )

    raw_rows = lb_res.json() or []
    total_entries = int(raw_rows[0]["total_entries"]) if raw_rows else (
        my_standing.total_entries if my_standing else 0
    )
    period_month = (
        raw_rows[0].get("period_month_utc")
        if raw_rows
        else (
            datetime.now(timezone.utc).strftime("%Y-%m")
            if scope == "monthly"
            else None
        )
    )

    entries = [
        LeaderboardEntryResponse(
            rank=int(r["rank"]),
            user_id=str(r["user_id"]),
            username=str(r["username"]),
            avatar_url=r.get("avatar_url"),
            country=str(r.get("country") or "Indonesia"),
            verified_count=int(r["verified_count"]),
            period_month_utc=r.get("period_month_utc"),
        )
        for r in raw_rows
    ]

    return GlobalLeaderboardResponse(
        scope=scope,
        period_month_utc=period_month,
        limit=limit,
        offset=offset,
        total_entries=total_entries,
        entries=entries,
        current_user=my_standing,
    )
