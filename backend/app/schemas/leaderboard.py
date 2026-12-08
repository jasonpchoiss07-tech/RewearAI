"""Pydantic schemas for Statistics, Point History, and Global Leaderboard endpoints."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class CategoryCounts(BaseModel):
    DONATE: int = 0
    REPAIR: int = 0
    RECYCLE: int = 0


class CategoryPercentages(BaseModel):
    DONATE: float = 0.0
    REPAIR: float = 0.0
    RECYCLE: float = 0.0


class TimelineMonthPoint(BaseModel):
    month_utc: str
    scanned: int = 0
    verified: int = 0


class UserStatisticsResponse(BaseModel):
    total_scanned: int = 0
    total_submitted: int = 0
    submissions_count: int = 0
    total_verified: int = 0
    total_processed: int = 0
    total_pending: int = 0
    total_manual_review: int = 0
    verified_by_category: CategoryCounts
    verified_category_percentages: CategoryPercentages
    scanned_by_category: CategoryCounts
    scanned_category_percentages: CategoryPercentages
    timeline: list[TimelineMonthPoint] = Field(default_factory=list)


class PointHistoryEntryResponse(BaseModel):
    id: str
    points: int
    reason: str
    category: str | None = None
    transaction_type: str = "VERIFICATION_REWARD"
    clothing_item_id: str | None = None
    created_at: str


class PointSummaryResponse(BaseModel):
    total_points: int = 0
    points_per_verified_item: int = 10
    transactions: list[PointHistoryEntryResponse] = Field(default_factory=list)


class LeaderboardEntryResponse(BaseModel):
    rank: int
    user_id: str
    username: str
    avatar_url: str | None = None
    country: str = "Indonesia"
    verified_count: int
    period_month_utc: str | None = None


class MyLeaderboardStandingResponse(BaseModel):
    rank: int | None = None
    user_id: str
    username: str
    avatar_url: str | None = None
    country: str = "Indonesia"
    verified_count: int = 0
    total_entries: int = 0
    period_month_utc: str | None = None


class GlobalLeaderboardResponse(BaseModel):
    scope: Literal["monthly", "all_time"]
    period_month_utc: str | None = None
    limit: int
    offset: int
    total_entries: int
    entries: list[LeaderboardEntryResponse] = Field(default_factory=list)
    current_user: MyLeaderboardStandingResponse | None = None
