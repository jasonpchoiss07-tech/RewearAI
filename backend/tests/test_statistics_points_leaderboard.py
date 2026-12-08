"""Unit & integration tests for Statistics, Point Rules, and Global Leaderboard."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services.statistics_engine import (
    compute_leaderboard_entries,
    compute_user_statistics,
)

client = TestClient(app)
REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_statistics_separates_scanned_submitted_verified_and_processed() -> None:
    ref = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)
    items = [
        # 1. Scanned only (pending, no submission)
        {
            "id": "i1",
            "submission_id": None,
            "recommended_action": "DONATE",
            "verification_status": "pending",
            "verified_at": None,
            "created_at": "2026-12-01T10:00:00Z",
        },
        # 2. Submitted, still pending verification
        {
            "id": "i2",
            "submission_id": "sub-1",
            "recommended_action": "REPAIR",
            "verification_status": "pending",
            "verified_at": None,
            "created_at": "2026-12-02T10:00:00Z",
        },
        # 3. Verified DONATE
        {
            "id": "i3",
            "submission_id": "sub-1",
            "recommended_action": "DONATE",
            "verification_status": "verified",
            "verified_at": "2026-12-03T10:00:00Z",
            "created_at": "2026-12-02T11:00:00Z",
        },
        # 4. Processed RECYCLE (also counts as confirmed verified!)
        {
            "id": "i4",
            "submission_id": "sub-1",
            "recommended_action": "RECYCLE",
            "verification_status": "processed",
            "verified_at": "2026-12-04T10:00:00Z",
            "created_at": "2026-12-03T11:00:00Z",
        },
        # 5. Verified REPAIR
        {
            "id": "i5",
            "submission_id": "sub-2",
            "recommended_action": "REPAIR",
            "verification_status": "verified",
            "verified_at": "2026-11-15T10:00:00Z",
            "created_at": "2026-11-14T11:00:00Z",
        },
        # 6. Duplicate id of i3 (must NOT be double-counted!)
        {
            "id": "i3",
            "submission_id": "sub-1",
            "recommended_action": "DONATE",
            "verification_status": "verified",
            "verified_at": "2026-12-03T10:00:00Z",
            "created_at": "2026-12-02T11:00:00Z",
        },
        # 7. Needs manual review (pending)
        {
            "id": "i6",
            "submission_id": None,
            "recommended_action": "NEEDS_MANUAL_REVIEW",
            "verification_status": "pending",
            "verified_at": None,
            "created_at": "2026-12-05T10:00:00Z",
        },
    ]

    stats = compute_user_statistics(items, submissions_count=2, reference_utc=ref)
    assert stats["total_scanned"] == 6
    assert stats["total_submitted"] == 4
    assert stats["total_verified"] == 3  # i3, i4, i5 ONLY (unverified i1, i2, i6 excluded)
    assert stats["total_processed"] == 1  # i4 ONLY
    assert stats["total_pending"] == 3
    assert stats["total_manual_review"] == 1

    # Verified breakdown: 1 DONATE, 1 REPAIR, 1 RECYCLE -> 33.3% each
    assert stats["verified_by_category"] == {"DONATE": 1, "REPAIR": 1, "RECYCLE": 1}
    assert stats["verified_category_percentages"] == {
        "DONATE": 33.3,
        "REPAIR": 33.3,
        "RECYCLE": 33.3,
    }

    # Scanned breakdown: 2 DONATE, 2 REPAIR, 1 RECYCLE -> 40%, 40%, 20%
    assert stats["scanned_by_category"] == {"DONATE": 2, "REPAIR": 2, "RECYCLE": 1}
    assert stats["scanned_category_percentages"] == {
        "DONATE": 40.0,
        "REPAIR": 40.0,
        "RECYCLE": 20.0,
    }

    # Timeline has 6 UTC months ending in 2026-12
    assert len(stats["timeline"]) == 6
    dec = stats["timeline"][-1]
    nov = stats["timeline"][-2]
    assert dec["month_utc"] == "2026-12"
    assert dec["verified"] == 2  # i3, i4
    assert dec["scanned"] == 5   # i1, i2, i3, i4, i6
    assert nov["month_utc"] == "2026-11"
    assert nov["verified"] == 1  # i5


def test_monthly_and_all_time_leaderboard_rank_by_verified_items_only() -> None:
    ref = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)
    profiles = {
        "u1": {"username": "alice", "avatar_url": None, "country": "Indonesia", "total_points": 500},
        "u2": {"username": "bob", "avatar_url": None, "country": "Singapore", "total_points": 20},
        "u3": {"username": "charlie", "avatar_url": None, "country": "Japan", "total_points": 9999},
    }
    items = [
        # Alice: 3 verified in November, 1 verified in December (all-time=4, monthly=1)
        {"id": "a1", "user_id": "u1", "verification_status": "verified", "verified_at": "2026-11-05T10:00:00Z"},
        {"id": "a2", "user_id": "u1", "verification_status": "verified", "verified_at": "2026-11-10T10:00:00Z"},
        {"id": "a3", "user_id": "u1", "verification_status": "processed", "verified_at": "2026-11-20T10:00:00Z"},
        {"id": "a4", "user_id": "u1", "verification_status": "verified", "verified_at": "2026-12-01T10:00:00Z"},
        # Duplicate of a4 (must NOT double count!)
        {"id": "a4", "user_id": "u1", "verification_status": "verified", "verified_at": "2026-12-01T10:00:00Z"},
        # Bob: 2 verified in December (all-time=2, monthly=2) -> #1 in monthly, #2 in all-time!
        {"id": "b1", "user_id": "u2", "verification_status": "verified", "verified_at": "2026-12-02T10:00:00Z"},
        {"id": "b2", "user_id": "u2", "verification_status": "verified", "verified_at": "2026-12-03T10:00:00Z"},
        # Charlie: 10 pending scans + 1 rejected (0 verified -> MUST NOT appear despite 9999 points!)
        {"id": "c1", "user_id": "u3", "verification_status": "pending", "verified_at": None},
        {"id": "c2", "user_id": "u3", "verification_status": "rejected", "verified_at": None},
    ]

    monthly = compute_leaderboard_entries(items, profiles, scope="monthly", reference_utc=ref)
    assert [e["username"] for e in monthly] == ["bob", "alice"]
    assert monthly[0]["rank"] == 1 and monthly[0]["verified_count"] == 2
    assert monthly[1]["rank"] == 2 and monthly[1]["verified_count"] == 1
    assert monthly[0]["period_month_utc"] == "2026-12"

    all_time = compute_leaderboard_entries(items, profiles, scope="all_time", reference_utc=ref)
    assert [e["username"] for e in all_time] == ["alice", "bob"]
    assert all_time[0]["rank"] == 1 and all_time[0]["verified_count"] == 4
    assert all_time[1]["rank"] == 2 and all_time[1]["verified_count"] == 2
    assert all_time[0]["period_month_utc"] is None

    # Now simulate verifying 3 new items for Charlie in December -> Charlie jumps to #1 Monthly!
    items.extend(
        [
            {"id": "c3", "user_id": "u3", "verification_status": "verified", "verified_at": "2026-12-06T10:00:00Z"},
            {"id": "c4", "user_id": "u3", "verification_status": "verified", "verified_at": "2026-12-06T11:00:00Z"},
            {"id": "c5", "user_id": "u3", "verification_status": "verified", "verified_at": "2026-12-06T12:00:00Z"},
        ]
    )
    monthly_after = compute_leaderboard_entries(items, profiles, scope="monthly", reference_utc=ref)
    assert [e["username"] for e in monthly_after] == ["charlie", "bob", "alice"]
    assert monthly_after[0]["verified_count"] == 3


def test_statistics_and_points_endpoints_require_auth() -> None:
    assert client.get("/api/statistics/me").status_code == 401
    assert client.get("/api/points/me").status_code == 401


def test_migration_004_enforces_point_rules_uniqueness_and_leaderboard_rpcs() -> None:
    sql = (
        REPO_ROOT / "supabase" / "migrations" / "004_statistics_points_leaderboard.sql"
    ).read_text(encoding="utf-8")

    assert "CREATE TABLE IF NOT EXISTS public.point_rules" in sql
    assert "'verified_clothing_item'" in sql
    assert "uq_point_transactions_one_reward_per_item" in sql
    assert "CREATE OR REPLACE FUNCTION public.award_points_for_verified_item" in sql
    assert "REVOKE ALL ON FUNCTION public.award_points_for_verified_item" in sql
    assert "CREATE OR REPLACE FUNCTION public.get_global_leaderboard" in sql
    assert "CREATE OR REPLACE FUNCTION public.get_my_leaderboard_rank" in sql
    assert "AT TIME ZONE 'UTC'" in sql
