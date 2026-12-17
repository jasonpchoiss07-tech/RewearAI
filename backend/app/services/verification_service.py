"""Server-side Donation Submission & Authorized Staff Verification service."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import Settings
from app.services.supabase_service import AuthenticatedUser, SupabaseService
from app.utils.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ReWearError,
)


class VerificationService:
    def __init__(self, settings: Settings, supabase: SupabaseService) -> None:
        self._settings = settings
        self._supabase = supabase

    async def resolve_user_role(self, user: AuthenticatedUser) -> tuple[bool, str]:
        """Determine whether the signed-in user has authorized staff permissions."""
        if user.email.strip().lower() in self._settings.staff_emails_list:
            return True, "staff"

        if not self._supabase.configured:
            return False, "user"

        headers = (
            self._supabase._admin_headers()
            if self._supabase.admin_configured
            else self._supabase._user_headers(user.access_token)
        )
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/profiles",
                    headers=headers,
                    params={"id": f"eq.{user.id}", "select": "role"},
                )
            if res.status_code == 200 and res.json():
                role = str(res.json()[0].get("role") or "user").lower()
                return role in {"staff", "admin"}, role
        except httpx.HTTPError:
            pass
        return False, "user"

    @staticmethod
    def _extract_damage_paths(item: dict[str, Any]) -> list[str]:
        raw = item.get("damage_image_paths")
        if not isinstance(raw, list):
            return []
        return [str(p) for p in raw if isinstance(p, str) and p.strip()]

    @classmethod
    def _collect_all_image_paths(cls, items: list[dict[str, Any]]) -> list[str]:
        paths: list[str] = []
        for item in items:
            if item.get("image_path"):
                paths.append(item["image_path"])
            paths.extend(cls._extract_damage_paths(item))
        return paths

    @classmethod
    def _attach_signed_urls(
        cls, items: list[dict[str, Any]], signed: dict[str, str]
    ) -> None:
        for item in items:
            item["signed_url"] = signed.get(item.get("image_path", ""))
            d_paths = cls._extract_damage_paths(item)
            item["damage_image_paths"] = d_paths
            item["damage_signed_urls"] = [signed[p] for p in d_paths if p in signed]

    async def _sign_storage_paths(
        self, paths: list[str], headers: dict[str, str]
    ) -> dict[str, str]:
        unique_paths = [p for p in dict.fromkeys(paths) if p]
        if not unique_paths:
            return {}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(
                    f"{self._supabase.base_url}/storage/v1/object/sign/clothing-images",
                    headers=headers,
                    json={"expiresIn": 3600, "paths": unique_paths},
                )
            if res.status_code != 200:
                return {}
            url_map: dict[str, str] = {}
            for entry in res.json() or []:
                path = entry.get("path")
                signed = entry.get("signedURL") or entry.get("signedUrl")
                if path and signed:
                    if signed.startswith("http"):
                        url_map[path] = signed
                    else:
                        prefix = (
                            ""
                            if signed.startswith("/storage/v1")
                            else "/storage/v1"
                        )
                        url_map[path] = f"{self._supabase.base_url}{prefix}{signed}"
            return url_map
        except httpx.HTTPError:
            return {}

    async def create_submission(
        self,
        user: AuthenticatedUser,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Create a submission for the user's selected scanned clothing items (RLS-enforced)."""
        self._supabase._require_configured()
        headers = {
            **self._supabase._user_headers(user.access_token),
            "Prefer": "return=representation",
        }
        item_ids: list[str] = payload["item_ids"]
        in_clause = f"({','.join(item_ids)})"

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                # 1. Verify all selected items exist, belong to user, and are eligible for submission
                items_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/clothing_items",
                    headers=self._supabase._user_headers(user.access_token),
                    params={
                        "user_id": f"eq.{user.id}",
                        "id": f"in.{in_clause}",
                        "select": "*",
                    },
                )
                if items_res.status_code != 200:
                    raise ReWearError("Could not validate selected clothing items.")

                found_items = items_res.json() or []
                if len(found_items) != len(item_ids):
                    raise NotFoundError(
                        "One or more selected clothing items were not found in your account."
                    )

                for item in found_items:
                    if item.get("submission_id") is not None or item.get(
                        "verification_status"
                    ) not in {"pending", "scanned"}:
                        raise ConflictError(
                            "One or more selected items have already been submitted or verified."
                        )

                # 2. Insert submission record with status='submitted'
                sub_res = await client.post(
                    f"{self._supabase.base_url}/rest/v1/submissions",
                    headers=headers,
                    json={
                        "user_id": user.id,
                        "scan_session_id": payload.get("scan_session_id"),
                        "pickup_full_name": payload["pickup_full_name"],
                        "pickup_email": payload["pickup_email"],
                        "pickup_whatsapp": payload["pickup_whatsapp"],
                        "pickup_address": payload["pickup_address"],
                        "status": "submitted",
                        "notes": payload.get("notes"),
                    },
                )
                if sub_res.status_code not in (200, 201) or not sub_res.json():
                    raise ReWearError("Could not create clothing submission record.")
                submission = sub_res.json()[0]
                submission_id = submission["id"]

                # 3. Attach selected items & transition to verification_status='submitted'
                now_iso = datetime.now(timezone.utc).isoformat()
                upd_res = await client.patch(
                    f"{self._supabase.base_url}/rest/v1/clothing_items",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "id": f"in.{in_clause}",
                    },
                    json={
                        "submission_id": submission_id,
                        "verification_status": "submitted",
                        "submitted_at": now_iso,
                    },
                )
                if upd_res.status_code >= 400:
                    # Fallback if migration 005 hasn't been applied yet (keep status='pending' with submission_id)
                    fallback_res = await client.patch(
                        f"{self._supabase.base_url}/rest/v1/clothing_items",
                        headers=headers,
                        params={
                            "user_id": f"eq.{user.id}",
                            "id": f"in.{in_clause}",
                        },
                        json={"submission_id": submission_id},
                    )
                    if fallback_res.status_code >= 400:
                        raise ReWearError(
                            "Created submission, but could not attach selected clothing items."
                        )
                    updated_items = fallback_res.json() or []
                else:
                    updated_items = upd_res.json() or []

                # 4. Mark scan session completed if provided
                if payload.get("scan_session_id"):
                    await client.patch(
                        f"{self._supabase.base_url}/rest/v1/scan_sessions",
                        headers=headers,
                        params={
                            "id": f"eq.{payload['scan_session_id']}",
                            "user_id": f"eq.{user.id}",
                        },
                        json={"status": "completed"},
                    )
        except (ReWearError, NotFoundError, ConflictError):
            raise
        except httpx.HTTPError as exc:
            raise ReWearError("Could not reach Supabase to submit clothing items.") from exc

        signed = await self._sign_storage_paths(
            self._collect_all_image_paths(updated_items),
            self._supabase._user_headers(user.access_token),
        )
        self._attach_signed_urls(updated_items, signed)
        for item in updated_items:
            item["audit_records"] = []

        submission["items"] = updated_items
        return submission

    async def list_user_submissions(
        self, user: AuthenticatedUser
    ) -> list[dict[str, Any]]:
        """Return all submissions owned by the authenticated user with nested items."""
        self._supabase._require_configured()
        headers = self._supabase._user_headers(user.access_token)

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                subs_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/submissions",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "select": "*",
                        "order": "created_at.desc",
                        "limit": "50",
                    },
                )
                items_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/clothing_items",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "submission_id": "not.is.null",
                        "select": "*",
                        "order": "created_at.asc",
                    },
                )
                audits_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/verification_records",
                    headers=headers,
                    params={
                        "user_id": f"eq.{user.id}",
                        "select": "id,clothing_item_id,previous_status,new_status,verified_condition,verified_action,notes,created_at",
                        "order": "created_at.desc",
                    },
                )
        except httpx.HTTPError as exc:
            raise ReWearError("Could not load your submissions.") from exc

        if subs_res.status_code != 200:
            raise ReWearError("Failed to retrieve submissions from Supabase.")

        submissions = subs_res.json() or []
        items = items_res.json() if items_res.status_code == 200 else []
        audits = audits_res.json() if audits_res.status_code == 200 else []

        audits_by_item: dict[str, list[dict[str, Any]]] = {}
        for rec in audits:
            audits_by_item.setdefault(rec["clothing_item_id"], []).append(rec)

        signed = await self._sign_storage_paths(
            self._collect_all_image_paths(items), headers
        )
        self._attach_signed_urls(items, signed)
        items_by_sub: dict[str, list[dict[str, Any]]] = {}
        for item in items:
            item["audit_records"] = audits_by_item.get(item["id"], [])
            sub_id = item.get("submission_id")
            if sub_id:
                items_by_sub.setdefault(sub_id, []).append(item)

        for sub in submissions:
            sub["items"] = items_by_sub.get(sub["id"], [])
        return submissions

    async def list_staff_submissions(
        self,
        status_filter: str | None = None,
    ) -> list[dict[str, Any]]:
        """List submitted clothing batches for authorized staff review (server-side service_role)."""
        admin_headers = self._supabase._admin_headers()

        sub_params: dict[str, str] = {
            "select": "*",
            "order": "created_at.desc",
            "limit": "50",
        }
        if status_filter and status_filter != "all":
            sub_params["status"] = f"eq.{status_filter}"

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                subs_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/submissions",
                    headers=admin_headers,
                    params=sub_params,
                )
                if subs_res.status_code != 200:
                    raise ReWearError("Could not load staff submissions queue.")
                submissions = subs_res.json() or []
                if not submissions:
                    return []

                sub_ids = [s["id"] for s in submissions]
                user_ids = list(dict.fromkeys(s["user_id"] for s in submissions))

                items_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/clothing_items",
                    headers=admin_headers,
                    params={
                        "submission_id": f"in.({','.join(sub_ids)})",
                        "select": "*",
                        "order": "created_at.asc",
                    },
                )
                profiles_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/profiles",
                    headers=admin_headers,
                    params={
                        "id": f"in.({','.join(user_ids)})",
                        "select": "id,username,country",
                    },
                )
                audits_res = await client.get(
                    f"{self._supabase.base_url}/rest/v1/verification_records",
                    headers=admin_headers,
                    params={
                        "submission_id": f"in.({','.join(sub_ids)})",
                        "select": "id,clothing_item_id,previous_status,new_status,verified_condition,verified_action,notes,created_at",
                        "order": "created_at.desc",
                    },
                )
        except ReWearError:
            raise
        except httpx.HTTPError as exc:
            raise ReWearError("Could not reach Supabase for staff submissions.") from exc

        items = items_res.json() if items_res.status_code == 200 else []
        profiles = {
            p["id"]: p for p in (profiles_res.json() if profiles_res.status_code == 200 else [])
        }
        audits = audits_res.json() if audits_res.status_code == 200 else []

        audits_by_item: dict[str, list[dict[str, Any]]] = {}
        for rec in audits:
            audits_by_item.setdefault(rec["clothing_item_id"], []).append(rec)

        signed = await self._sign_storage_paths(
            self._collect_all_image_paths(items), admin_headers
        )
        self._attach_signed_urls(items, signed)
        items_by_sub: dict[str, list[dict[str, Any]]] = {}
        for item in items:
            item["audit_records"] = audits_by_item.get(item["id"], [])
            sub_id = item.get("submission_id")
            if sub_id:
                items_by_sub.setdefault(sub_id, []).append(item)

        for sub in submissions:
            prof = profiles.get(sub["user_id"], {})
            sub["contributor_username"] = prof.get("username")
            sub["contributor_country"] = prof.get("country")
            sub["items"] = items_by_sub.get(sub["id"], [])

        return submissions

    async def verify_item(
        self,
        *,
        item_id: str,
        reviewer: AuthenticatedUser,
        decision: str,
        verified_condition: str | None = None,
        verified_action: str | None = None,
        notes: str | None = None,
    ) -> dict[str, Any]:
        """Atomically verify, reject, mark processed, or reverse a clothing item via server-only RPC."""
        admin_headers = self._supabase._admin_headers()

        rpc_payload = {
            "p_clothing_item_id": item_id,
            "p_reviewer_id": reviewer.id,
            "p_decision": decision,
            "p_verified_condition": verified_condition,
            "p_verified_action": verified_action,
            "p_notes": notes,
            "p_points_override": self._settings.points_per_verified_item,
        }

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                res = await client.post(
                    f"{self._supabase.base_url}/rest/v1/rpc/staff_verify_clothing_item",
                    headers=admin_headers,
                    json=rpc_payload,
                )
        except httpx.HTTPError as exc:
            raise ReWearError("Could not reach Supabase to execute verification.") from exc

        if res.status_code >= 400:
            body_text = res.text.lower()
            err_msg = "Verification action could not be completed."
            try:
                err_data = res.json()
                err_msg = err_data.get("message") or err_data.get("hint") or err_msg
            except Exception:
                pass
            if "cannot verify or modify their own" in body_text:
                raise ForbiddenError(err_msg)
            if "not found" in body_text:
                if "staff_verify_clothing_item" in body_text:
                    raise ReWearError(
                        "Verification RPC is not installed yet. Run supabase/migrations/005_submission_and_verification_workflow.sql in Supabase SQL Editor."
                    )
                raise NotFoundError(err_msg)
            raise ConflictError(err_msg)

        return res.json()
