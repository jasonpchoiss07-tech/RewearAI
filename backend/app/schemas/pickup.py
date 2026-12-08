"""Pydantic schema for pickup/contact information.

NOTE: In this MVP the backend does NOT persist pickup information and does NOT
forward it to any ReWear AI staff. This schema exists so the data model is
explicit and validation is available if a submission endpoint is added later.
The frontend keeps pickup info in session-scoped state only.
"""
from __future__ import annotations

import re

from pydantic import BaseModel, EmailStr, field_validator

# Accepts common Indonesian formats: 08xxxxxxxxxx or +628xxxxxxxxxx.
# Kept permissive on length to avoid rejecting valid numbers.
_PHONE_RE = re.compile(r"^(?:\+?62|0)8[1-9][0-9]{6,11}$")


class PickupInformation(BaseModel):
    full_name: str
    email: EmailStr
    whatsapp: str
    address: str

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Full name is too short.")
        if len(v) > 120:
            raise ValueError("Full name is too long.")
        return v

    @field_validator("whatsapp")
    @classmethod
    def _phone(cls, v: str) -> str:
        cleaned = re.sub(r"[\s\-()]", "", v.strip())
        if not _PHONE_RE.match(cleaned):
            raise ValueError("Please enter a valid Indonesian WhatsApp number.")
        return cleaned

    @field_validator("address")
    @classmethod
    def _address(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 10:
            raise ValueError("Address is too short. Please include full details.")
        if len(v) > 500:
            raise ValueError("Address is too long.")
        return v
