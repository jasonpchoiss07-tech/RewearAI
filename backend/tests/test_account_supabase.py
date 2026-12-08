"""Tests for Supabase integration, auth protection, profile endpoints, and SQL RLS migrations."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import Settings
from app.dependencies import current_user_dep, settings_dep, supabase_service_dep
from app.main import app
from app.services.supabase_service import AuthenticatedUser

client = TestClient(app)
REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_supabase_status_reports_unconfigured_cleanly() -> None:
    app.dependency_overrides[settings_dep] = lambda: Settings(
        _env_file=None, supabase_url="", supabase_anon_key="", supabase_service_role_key=""
    )
    try:
        res = client.get("/api/supabase/status")
        assert res.status_code == 200
        body = res.json()
        assert body["configured"] is False
        assert body["admin_configured"] is False
        assert body["reachable"] is False
        assert "service_role" not in str(body).lower()
    finally:
        app.dependency_overrides.clear()


def test_profile_endpoints_require_authentication() -> None:
    res_get = client.get("/api/profile/me")
    assert res_get.status_code == 401
    assert res_get.json()["error"]["code"] == "unauthorized"

    res_patch = client.patch("/api/profile/me", json={"username": "new_user"})
    assert res_patch.status_code == 401
    assert res_patch.json()["error"]["code"] == "unauthorized"


def test_profile_me_and_update_with_mocked_supabase() -> None:
    fake_user = AuthenticatedUser(
        id="11111111-1111-1111-1111-111111111111",
        email="nadia@example.com",
        access_token="fake-jwt",
    )
    captured_updates: dict[str, Any] = {}

    class StubSupabaseService:
        configured = True
        admin_configured = False

        async def get_profile_summary(self, user: AuthenticatedUser) -> dict[str, Any]:
            assert user.id == fake_user.id
            return {
                "profile": {
                    "id": user.id,
                    "username": "nadia_rewear",
                    "email": user.email,
                    "avatar_url": None,
                    "country": "Indonesia",
                    "total_points": 25,
                    "created_at": "2026-12-01T10:00:00Z",
                    "updated_at": "2026-12-01T10:00:00Z",
                },
                "stats": {
                    "total_points": 25,
                    "total_contributions": 2,
                    "verified_items": 1,
                    "pending_items": 1,
                    "donate_count": 1,
                    "repair_count": 1,
                    "recycle_count": 0,
                },
                "point_history": [
                    {
                        "id": "tx-1",
                        "points": 25,
                        "reason": "Verified DONATE clothing item",
                        "category": "DONATE",
                        "created_at": "2026-12-02T10:00:00Z",
                    }
                ],
                "clothing_history": [
                    {
                        "id": "item-1",
                        "image_path": f"{user.id}/shirt.jpg",
                        "image_url": None,
                        "predicted_condition": "GOOD",
                        "recommended_action": "DONATE",
                        "confidence": 0.91,
                        "verification_status": "verified",
                        "created_at": "2026-12-02T09:00:00Z",
                    }
                ],
            }

        async def update_profile(
            self, user: AuthenticatedUser, updates: dict[str, Any]
        ) -> dict[str, Any]:
            captured_updates.update(updates)
            return {
                "id": user.id,
                "username": updates.get("username", "nadia_rewear"),
                "email": user.email,
                "avatar_url": updates.get("avatar_url"),
                "country": updates.get("country", "Indonesia"),
                "total_points": 25,
                "created_at": "2026-12-01T10:00:00Z",
                "updated_at": "2026-12-06T12:00:00Z",
            }

    app.dependency_overrides[current_user_dep] = lambda: fake_user
    app.dependency_overrides[supabase_service_dep] = lambda: StubSupabaseService()
    try:
        res_get = client.get("/api/profile/me")
        assert res_get.status_code == 200
        body = res_get.json()
        assert body["profile"]["username"] == "nadia_rewear"
        assert body["stats"]["total_points"] == 25
        assert len(body["point_history"]) == 1
        assert len(body["clothing_history"]) == 1

        # Extra disallowed fields like total_points must never reach update payload
        res_patch = client.patch(
            "/api/profile/me",
            json={
                "username": "nadia_updated",
                "country": "Singapore",
                "total_points": 999999,
            },
        )
        assert res_patch.status_code == 200
        assert res_patch.json()["username"] == "nadia_updated"
        assert res_patch.json()["country"] == "Singapore"
        assert res_patch.json()["total_points"] == 25
        assert "total_points" not in captured_updates

        # Invalid username format is rejected by Pydantic
        res_bad = client.patch("/api/profile/me", json={"username": "a b!"})
        assert res_bad.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_register_endpoint_creates_confirmed_user_and_validates() -> None:
    class StubRegisterSupabase:
        async def register_user_instant(self, **kwargs: Any) -> dict[str, Any]:
            return {
                "id": "22222222-2222-2222-2222-222222222222",
                "email": kwargs["email"],
                "username": kwargs["username"],
                "email_confirmed": True,
            }

    app.dependency_overrides[supabase_service_dep] = lambda: StubRegisterSupabase()
    try:
        res = client.post(
            "/api/auth/register",
            json={
                "username": "Jason1",
                "email": "jason@example.com",
                "password": "password123",
                "country": "Indonesia",
            },
        )
        assert res.status_code == 201
        assert res.json()["email_confirmed"] is True
        assert res.json()["username"] == "Jason1"

        bad = client.post(
            "/api/auth/register",
            json={
                "username": "Jason1",
                "email": "jason@example.com",
                "password": "123",
                "country": "Indonesia",
            },
        )
        assert bad.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_sql_migrations_define_required_tables_rls_and_storage() -> None:
    mig_dir = REPO_ROOT / "supabase" / "migrations"
    schema_sql = (mig_dir / "001_initial_schema.sql").read_text(encoding="utf-8")
    rls_sql = (mig_dir / "002_rls_policies.sql").read_text(encoding="utf-8")
    storage_sql = (mig_dir / "003_storage_buckets.sql").read_text(encoding="utf-8")

    required_tables = [
        "public.profiles",
        "public.scan_sessions",
        "public.submissions",
        "public.clothing_items",
        "public.verification_records",
        "public.point_transactions",
    ]
    for tbl in required_tables:
        assert f"CREATE TABLE IF NOT EXISTS {tbl}" in schema_sql
        assert f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY" in rls_sql

    # Anti-tampering protections
    assert "protect_profile_sensitive_columns" in schema_sql
    assert "protect_clothing_item_verification" in schema_sql
    assert "sync_profile_total_points" in schema_sql
    assert "REVOKE INSERT, UPDATE, DELETE ON public.point_transactions" in rls_sql
    assert "REVOKE INSERT, UPDATE, DELETE ON public.verification_records" in rls_sql

    # Storage buckets & per-user folder policies
    assert "'avatars'" in storage_sql
    assert "'clothing-images'" in storage_sql
    assert "(storage.foldername(name))[1] = auth.uid()::text" in storage_sql


def test_frontend_never_references_service_role_key() -> None:
    frontend_src = REPO_ROOT / "frontend" / "src"
    for path in frontend_src.rglob("*"):
        if path.is_file():
            text = path.read_text(encoding="utf-8", errors="ignore")
            assert "SERVICE_ROLE" not in text, f"Forbidden service role reference in {path}"
