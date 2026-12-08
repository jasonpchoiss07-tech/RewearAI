"""Tests for clothing submission, staff authorization, verification, and Migration 005 security."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.dependencies import (
    current_user_dep,
    staff_user_dep,
    verification_service_dep,
)
from app.main import app
from app.services.supabase_service import AuthenticatedUser
from app.utils.errors import ForbiddenError

client = TestClient(app)
REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_submission_and_staff_endpoints_require_authentication() -> None:
    assert client.get("/api/submissions/me").status_code == 401
    assert client.post("/api/submissions", json={}).status_code == 401
    assert client.get("/api/staff/status").status_code == 401
    assert client.get("/api/staff/submissions").status_code == 401
    assert (
        client.post(
            "/api/staff/items/11111111-1111-1111-1111-111111111111/verify",
            json={"decision": "verified"},
        ).status_code
        == 401
    )


def test_normal_user_receives_403_on_staff_endpoints() -> None:
    normal_user = AuthenticatedUser(
        id="11111111-1111-1111-1111-111111111111",
        email="member@example.com",
        access_token="jwt",
    )

    class NormalRoleService:
        async def resolve_user_role(self, _user: AuthenticatedUser) -> tuple[bool, str]:
            return False, "user"

    app.dependency_overrides[current_user_dep] = lambda: normal_user
    app.dependency_overrides[verification_service_dep] = lambda: NormalRoleService()
    try:
        st = client.get("/api/staff/status")
        assert st.status_code == 200
        assert st.json() == {"is_staff": False, "role": "user"}

        q = client.get("/api/staff/submissions")
        assert q.status_code == 403
        assert q.json()["error"]["code"] == "forbidden"

        v = client.post(
            "/api/staff/items/22222222-2222-2222-2222-222222222222/verify",
            json={"decision": "verified"},
        )
        assert v.status_code == 403
        assert v.json()["error"]["code"] == "forbidden"
    finally:
        app.dependency_overrides.clear()


def test_submission_validation_rejects_incomplete_requests() -> None:
    user = AuthenticatedUser(
        id="11111111-1111-1111-1111-111111111111",
        email="member@example.com",
        access_token="jwt",
    )
    app.dependency_overrides[current_user_dep] = lambda: user
    try:
        # Empty item list -> 422
        r1 = client.post(
            "/api/submissions",
            json={
                "item_ids": [],
                "pickup_full_name": "Nadia",
                "pickup_email": "nadia@example.com",
                "pickup_whatsapp": "081234567890",
                "pickup_address": "Jl. Kebon Jeruk Raya No 27, Jakarta",
            },
        )
        assert r1.status_code == 422

        # Invalid WhatsApp & short address -> 422
        r2 = client.post(
            "/api/submissions",
            json={
                "item_ids": ["item-1"],
                "pickup_full_name": "Nadia",
                "pickup_email": "nadia@example.com",
                "pickup_whatsapp": "1234",
                "pickup_address": "short",
            },
        )
        assert r2.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_authorized_staff_verification_and_self_verify_block() -> None:
    staff = AuthenticatedUser(
        id="99999999-9999-9999-9999-999999999999",
        email="staff@rewear.ai",
        access_token="staff-jwt",
    )
    rewarded_items: set[str] = set()

    class StubVerificationService:
        async def verify_item(self, **kwargs: Any) -> dict[str, Any]:
            item_id = kwargs["item_id"]
            decision = kwargs["decision"]
            if item_id == "own-item-id":
                raise ForbiddenError(
                    "Staff members cannot verify or modify their own clothing submissions"
                )
            if decision == "verified":
                already = item_id in rewarded_items
                rewarded_items.add(item_id)
                return {
                    "item_id": item_id,
                    "previous_status": "submitted",
                    "new_status": "verified",
                    "verified_at": "2026-12-08T00:00:00Z",
                    "processed_at": None,
                    "verification_record_id": "ver-rec-1",
                    "points_delta": 0 if already else 10,
                    "already_rewarded": already,
                }
            if decision == "processed":
                return {
                    "item_id": item_id,
                    "previous_status": "verified",
                    "new_status": "processed",
                    "verified_at": "2026-12-08T00:00:00Z",
                    "processed_at": "2026-12-08T01:00:00Z",
                    "verification_record_id": "ver-rec-2",
                    "points_delta": 0,
                    "already_rewarded": False,
                }
            return {
                "item_id": item_id,
                "previous_status": "verified",
                "new_status": "rejected",
                "verified_at": None,
                "processed_at": None,
                "verification_record_id": "ver-rec-3",
                "points_delta": -10,
                "already_rewarded": False,
            }

    app.dependency_overrides[staff_user_dep] = lambda: staff
    app.dependency_overrides[verification_service_dep] = lambda: StubVerificationService()
    try:
        # 1. Verify item -> awards 10 points
        r1 = client.post(
            "/api/staff/items/item-abc/verify",
            json={"decision": "verified", "notes": "Clean shirt accepted"},
        )
        assert r1.status_code == 200
        assert r1.json()["new_status"] == "verified"
        assert r1.json()["points_delta"] == 10
        assert r1.json()["already_rewarded"] is False

        # 2. Duplicate verify attempt -> zero extra points
        r2 = client.post(
            "/api/staff/items/item-abc/verify",
            json={"decision": "verified"},
        )
        assert r2.status_code == 200
        assert r2.json()["points_delta"] == 0
        assert r2.json()["already_rewarded"] is True

        # 3. Mark processed
        r3 = client.post(
            "/api/staff/items/item-abc/verify",
            json={"decision": "processed", "notes": "Handed to donation partner"},
        )
        assert r3.status_code == 200
        assert r3.json()["new_status"] == "processed"

        # 4. Reverse verification -> negative point adjustment
        r4 = client.post(
            "/api/staff/items/item-abc/verify",
            json={"decision": "reversed", "notes": "Mistaken entry"},
        )
        assert r4.status_code == 200
        assert r4.json()["points_delta"] == -10

        # 5. Self-verification blocked -> 403
        r5 = client.post(
            "/api/staff/items/own-item-id/verify",
            json={"decision": "verified"},
        )
        assert r5.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_migration_005_enforces_staff_role_and_atomic_verification() -> None:
    sql = (
        REPO_ROOT
        / "supabase"
        / "migrations"
        / "005_submission_and_verification_workflow.sql"
    ).read_text(encoding="utf-8")

    assert "ADD COLUMN IF NOT EXISTS role text" in sql
    assert "User role can only be modified by an administrator" in sql
    assert "CREATE OR REPLACE FUNCTION public.staff_verify_clothing_item" in sql
    assert "v_item.user_id = p_reviewer_id" in sql
    assert "award_points_for_verified_item" in sql
    assert "Verification reversed" in sql
    assert "REVOKE ALL ON FUNCTION public.staff_verify_clothing_item" in sql
