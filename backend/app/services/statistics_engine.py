"""Pure, UTC-consistent statistics and leaderboard calculation helpers.

Lifecycle definitions (strictly separated):
  - Scanned:   Any clothing item created/analyzed by AI.
  - Submitted: Clothing item attached to a collection/handover submission.
  - Verified:  Clothing item physically checked & accepted (status in {'verified', 'processed'}).
               ONLY verified items count as confirmed contributions & leaderboard rank.
  - Processed: Verified clothing item that has completed its intended processing.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

CONFIRMED_STATUSES = frozenset({"verified", "processed"})
PRIMARY_CATEGORIES = ("DONATE", "REPAIR", "RECYCLE")


def _parse_utc(iso_str: str | None) -> datetime | None:
    if not iso_str:
        return None
    try:
        normalized = iso_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _month_key_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m")


def _last_n_utc_months(n: int, reference_utc: datetime) -> list[str]:
    year = reference_utc.year
    month = reference_utc.month
    keys: list[str] = []
    for _ in range(n):
        keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    keys.reverse()
    return keys


def _category_percentages(counts: dict[str, int]) -> dict[str, float]:
    total = sum(counts.get(cat, 0) for cat in PRIMARY_CATEGORIES)
    if total == 0:
        return {cat: 0.0 for cat in PRIMARY_CATEGORIES}
    return {
        cat: round((counts.get(cat, 0) / total) * 100.0, 1)
        for cat in PRIMARY_CATEGORIES
    }


def compute_user_statistics(
    clothing_items: list[dict[str, Any]],
    submissions_count: int = 0,
    reference_utc: datetime | None = None,
    timeline_months: int = 6,
) -> dict[str, Any]:
    """Calculate strict lifecycle statistics and category percentages from real records."""
    now_utc = reference_utc or datetime.now(timezone.utc)

    # Deduplicate by item id to prevent double-counting
    seen_ids: set[str] = set()
    unique_items: list[dict[str, Any]] = []
    for item in clothing_items:
        item_id = str(item.get("id") or "")
        if item_id and item_id in seen_ids:
            continue
        if item_id:
            seen_ids.add(item_id)
        unique_items.append(item)

    total_scanned = len(unique_items)
    total_submitted = sum(
        1
        for i in unique_items
        if i.get("submission_id")
        or i.get("verification_status") in {"submitted", "verified", "processed"}
    )
    verified_items = [
        i for i in unique_items if i.get("verification_status") in CONFIRMED_STATUSES
    ]
    total_verified = len(verified_items)
    total_processed = sum(
        1 for i in unique_items if i.get("verification_status") == "processed"
    )
    total_pending = sum(
        1 for i in unique_items if i.get("verification_status") == "pending"
    )
    total_manual_review = sum(
        1
        for i in unique_items
        if i.get("recommended_action") == "NEEDS_MANUAL_REVIEW"
        or i.get("verification_status") == "needs_manual_review"
    )

    verified_cat_counts = {cat: 0 for cat in PRIMARY_CATEGORIES}
    for item in verified_items:
        cat = item.get("recommended_action")
        if cat in verified_cat_counts:
            verified_cat_counts[cat] += 1

    scanned_cat_counts = {cat: 0 for cat in PRIMARY_CATEGORIES}
    for item in unique_items:
        cat = item.get("recommended_action")
        if cat in scanned_cat_counts:
            scanned_cat_counts[cat] += 1

    month_keys = _last_n_utc_months(timeline_months, now_utc)
    timeline_map = {
        mk: {"month_utc": mk, "scanned": 0, "verified": 0} for mk in month_keys
    }
    for item in unique_items:
        created_dt = _parse_utc(item.get("created_at"))
        if created_dt:
            mk = _month_key_utc(created_dt)
            if mk in timeline_map:
                timeline_map[mk]["scanned"] += 1
        if item.get("verification_status") in CONFIRMED_STATUSES:
            ver_dt = _parse_utc(
                item.get("verified_at") or item.get("updated_at") or item.get("created_at")
            )
            if ver_dt:
                mk = _month_key_utc(ver_dt)
                if mk in timeline_map:
                    timeline_map[mk]["verified"] += 1

    return {
        "total_scanned": total_scanned,
        "total_submitted": total_submitted,
        "submissions_count": submissions_count,
        "total_verified": total_verified,
        "total_processed": total_processed,
        "total_pending": total_pending,
        "total_manual_review": total_manual_review,
        "verified_by_category": verified_cat_counts,
        "verified_category_percentages": _category_percentages(verified_cat_counts),
        "scanned_by_category": scanned_cat_counts,
        "scanned_category_percentages": _category_percentages(scanned_cat_counts),
        "timeline": [timeline_map[mk] for mk in month_keys],
    }


def compute_leaderboard_entries(
    clothing_items: list[dict[str, Any]],
    profiles_by_id: dict[str, dict[str, Any]],
    scope: str = "all_time",
    reference_utc: datetime | None = None,
) -> list[dict[str, Any]]:
    """Compute ranked leaderboard strictly by distinct verified clothing item count."""
    if scope not in {"monthly", "all_time"}:
        raise ValueError("scope must be 'monthly' or 'all_time'")

    now_utc = reference_utc or datetime.now(timezone.utc)
    current_month = _month_key_utc(now_utc)

    per_user_item_ids: dict[str, set[str]] = {}
    earliest_verified: dict[str, datetime] = {}

    for item in clothing_items:
        if item.get("verification_status") not in CONFIRMED_STATUSES:
            continue
        user_id = str(item.get("user_id") or "")
        item_id = str(item.get("id") or "")
        if not user_id or not item_id:
            continue

        ver_dt = _parse_utc(item.get("verified_at") or item.get("updated_at"))
        if scope == "monthly":
            if ver_dt is None or _month_key_utc(ver_dt) != current_month:
                continue

        per_user_item_ids.setdefault(user_id, set()).add(item_id)
        if ver_dt is not None:
            prev = earliest_verified.get(user_id)
            if prev is None or ver_dt < prev:
                earliest_verified[user_id] = ver_dt

    rows: list[dict[str, Any]] = []
    for user_id, item_ids in per_user_item_ids.items():
        if not item_ids:
            continue
        profile = profiles_by_id.get(user_id)
        if not profile:
            continue
        rows.append(
            {
                "user_id": user_id,
                "username": profile.get("username", "unknown"),
                "avatar_url": profile.get("avatar_url"),
                "country": profile.get("country", "Indonesia"),
                "verified_count": len(item_ids),
                "_sort_dt": earliest_verified.get(
                    user_id, datetime.max.replace(tzinfo=timezone.utc)
                ),
            }
        )

    rows.sort(key=lambda r: (-r["verified_count"], r["_sort_dt"], r["username"].lower()))

    entries: list[dict[str, Any]] = []
    for idx, row in enumerate(rows, start=1):
        entries.append(
            {
                "rank": idx,
                "user_id": row["user_id"],
                "username": row["username"],
                "avatar_url": row["avatar_url"],
                "country": row["country"],
                "verified_count": row["verified_count"],
                "period_month_utc": current_month if scope == "monthly" else None,
            }
        )
    return entries
