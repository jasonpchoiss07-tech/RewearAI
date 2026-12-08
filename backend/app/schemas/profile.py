"""Pydantic schemas for Supabase-backed user profiles and account endpoints."""
from __future__ import annotations

import re

from pydantic import BaseModel, EmailStr, Field, field_validator

_USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,30}$")


class ProfileResponse(BaseModel):
    id: str
    username: str
    email: str
    avatar_url: str | None = None
    country: str = "Indonesia"
    total_points: int = 0
    created_at: str
    updated_at: str | None = None


class ProfileUpdateRequest(BaseModel):
    username: str | None = None
    country: str | None = None
    avatar_url: str | None = None

    @field_validator("username")
    @classmethod
    def _validate_username(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not _USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-30 characters using letters, numbers, underscores, dots, or hyphens."
            )
        return cleaned

    @field_validator("country")
    @classmethod
    def _validate_country(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 100:
            raise ValueError("Country must be between 2 and 100 characters.")
        return cleaned


class ProfileStats(BaseModel):
    total_points: int = 0
    total_contributions: int = 0
    verified_items: int = 0
    pending_items: int = 0
    donate_count: int = 0
    repair_count: int = 0
    recycle_count: int = 0


class PointTransactionItem(BaseModel):
    id: str
    points: int
    reason: str
    category: str | None = None
    created_at: str


class ClothingHistoryItem(BaseModel):
    id: str
    image_path: str
    image_url: str | None = None
    predicted_condition: str | None = None
    recommended_action: str | None = None
    confidence: float | None = None
    verification_status: str = "pending"
    created_at: str


class ProfileSummaryResponse(BaseModel):
    profile: ProfileResponse
    stats: ProfileStats
    point_history: list[PointTransactionItem] = Field(default_factory=list)
    clothing_history: list[ClothingHistoryItem] = Field(default_factory=list)


class SupabaseStatusResponse(BaseModel):
    configured: bool
    admin_configured: bool
    reachable: bool
    detail: str


class RegisterRequest(BaseModel):
    username: str
    email: EmailStr
    password: str
    country: str = "Indonesia"

    @field_validator("username")
    @classmethod
    def _validate_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not _USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-30 characters using letters, numbers, underscores, dots, or hyphens."
            )
        return cleaned

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters long.")
        if len(v) > 128:
            raise ValueError("Password is too long.")
        return v

    @field_validator("country")
    @classmethod
    def _validate_country(cls, v: str) -> str:
        cleaned = v.strip() or "Indonesia"
        if len(cleaned) < 2 or len(cleaned) > 100:
            raise ValueError("Country must be between 2 and 100 characters.")
        return cleaned


class RegisterResponse(BaseModel):
    id: str
    email: str
    username: str
    email_confirmed: bool = True
