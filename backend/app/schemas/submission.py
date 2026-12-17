"""Pydantic schemas for donation submissions and authorized staff verification."""
from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

_PHONE_RE = re.compile(r"^(?:\+?62|0)8[1-9][0-9]{6,11}$")


class CreateSubmissionRequest(BaseModel):
    scan_session_id: str | None = None
    item_ids: list[str] = Field(min_length=1)
    pickup_full_name: str
    pickup_email: EmailStr
    pickup_whatsapp: str
    pickup_address: str
    notes: str | None = None

    @field_validator("pickup_full_name")
    @classmethod
    def _validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Full name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("pickup_whatsapp")
    @classmethod
    def _validate_phone(cls, v: str) -> str:
        cleaned = re.sub(r"[\s\-()]", "", v.strip())
        if not _PHONE_RE.match(cleaned):
            raise ValueError("Please enter a valid Indonesian WhatsApp number.")
        return cleaned

    @field_validator("pickup_address")
    @classmethod
    def _validate_address(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 10 or len(cleaned) > 500:
            raise ValueError("Home address must be between 10 and 500 characters.")
        return cleaned

    @field_validator("item_ids")
    @classmethod
    def _dedupe_items(cls, v: list[str]) -> list[str]:
        unique = list(dict.fromkeys(i.strip() for i in v if i and i.strip()))
        if not unique:
            raise ValueError("Select at least one clothing item to submit.")
        return unique


class VerificationAuditRecord(BaseModel):
    id: str
    clothing_item_id: str
    previous_status: str
    new_status: str
    verified_condition: str | None = None
    verified_action: str | None = None
    notes: str | None = None
    created_at: str


class SubmissionClothingItemResponse(BaseModel):
    id: str
    user_id: str
    scan_session_id: str | None = None
    submission_id: str | None = None
    image_path: str
    signed_url: str | None = None
    damage_image_paths: list[str] = Field(default_factory=list)
    damage_signed_urls: list[str] = Field(default_factory=list)
    predicted_condition: str | None = None
    recommended_action: str | None = None
    confidence: float | None = None
    explanation: str | None = None
    verification_status: str
    submitted_at: str | None = None
    verified_at: str | None = None
    processed_at: str | None = None
    processing_notes: str | None = None
    created_at: str
    audit_records: list[VerificationAuditRecord] = Field(default_factory=list)


class SubmissionDetailResponse(BaseModel):
    id: str
    user_id: str
    scan_session_id: str | None = None
    pickup_full_name: str
    pickup_email: str
    pickup_whatsapp: str
    pickup_address: str
    status: str
    notes: str | None = None
    created_at: str
    updated_at: str
    contributor_username: str | None = None
    contributor_country: str | None = None
    items: list[SubmissionClothingItemResponse] = Field(default_factory=list)


class StaffStatusResponse(BaseModel):
    is_staff: bool
    role: str


class StaffVerifyItemRequest(BaseModel):
    decision: Literal["verified", "rejected", "processed", "reversed"]
    verified_condition: Literal[
        "GOOD", "MINOR_DAMAGE", "SEVERE_DAMAGE", "UNCERTAIN"
    ] | None = None
    verified_action: Literal[
        "DONATE", "REPAIR", "RECYCLE", "NEEDS_MANUAL_REVIEW"
    ] | None = None
    notes: str | None = Field(default=None, max_length=500)


class StaffVerifyItemResponse(BaseModel):
    item_id: str
    previous_status: str
    new_status: str
    verified_at: str | None = None
    processed_at: str | None = None
    verification_record_id: str
    points_delta: int = 0
    already_rewarded: bool = False
