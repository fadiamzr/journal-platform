"""
Administration (Package 4): stats, users, roles, invitations, deactivation, journal
settings, e-mail templates and the audit log. Admins only.

Role changes go through admin_set_user_role() with the admin's JWT (the function checks
is_admin itself). Deactivation sets user_profiles.is_active (backend write) AND bans the
auth user so sign-in and token refresh stop. Changes apply at next sign-in.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.clients.supabase_admin import (
    AdminRestClient,
    SupabaseAdminClient,
    get_admin_rest,
    get_supabase_admin,
)
from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.config import Settings, get_settings
from app.core.deps import Role, require_roles
from app.core.security import AuthenticatedUser
from app.schemas.admin import (
    AdminStats,
    AdminUser,
    AuditEntryOut,
    EmailTemplateOut,
    EmailTemplateUpdate,
    InviteRequest,
    SetRoleRequest,
    SettingsOut,
    SettingsUpdate,
    StatusRequest,
    UserActivityOut,
)
from app.services.audit import record
from app.services.journal_settings import load_settings
from app.services.notify import notify_users
from app.services.pipeline import parse_ts

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])
admin_only = require_roles(Role.ADMIN)

# Templates the platform knows about, with their merge fields and default text.
TEMPLATES: dict[str, dict[str, Any]] = {
    "submission_received": {
        "fields": ["author_name", "manuscript_title", "submission_id"],
        "subject": "Submission received: {manuscript_title}",
        "body": "Dear {author_name},\n\nWe have received your manuscript "
        "\"{manuscript_title}\" ({submission_id}).",
    },
    "reviewer_invited": {
        "fields": ["reviewer_name", "manuscript_title", "due_date"],
        "subject": "Invitation to review: {manuscript_title}",
        "body": "Dear {reviewer_name},\n\nYou are invited to review \"{manuscript_title}\". "
        "The review is due on {due_date}.",
    },
    "review_reminder": {
        "fields": ["reviewer_name", "manuscript_title", "due_date"],
        "subject": "Reminder: review due {due_date}",
        "body": "Dear {reviewer_name},\n\nThis is a reminder that your review of "
        "\"{manuscript_title}\" is due on {due_date}.",
    },
    "decision_made": {
        "fields": ["author_name", "manuscript_title", "decision"],
        "subject": "Decision on your manuscript: {manuscript_title}",
        "body": "Dear {author_name},\n\nA decision has been made on \"{manuscript_title}\": "
        "{decision}.",
    },
    "article_published": {
        "fields": ["author_name", "manuscript_title", "issue"],
        "subject": "Your article has been published",
        "body": "Dear {author_name},\n\n\"{manuscript_title}\" is now published in {issue}.",
    },
}


def _month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


@router.get("/stats", response_model=AdminStats)
async def admin_stats(
    user: AuthenticatedUser = Depends(admin_only),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> AdminStats:
    month = _month_start(datetime.now(timezone.utc))
    profiles = await admin_rest.select("user_profiles", {"select": "id,created_at"})
    subs = await admin_rest.select("submissions", {"select": "id,status,created_at"})
    issues = await admin_rest.select("issues", {"status": "eq.published", "select": "id"})

    def this_month(r: dict[str, Any]) -> bool:
        ts = parse_ts(r.get("created_at"))
        return bool(ts and ts >= month)

    non_draft = [s for s in subs if s["status"] != "draft"]
    return AdminStats(
        total_users=len(profiles),
        total_submissions=len(non_draft),
        total_articles=sum(1 for s in subs if s["status"] == "published"),
        total_issues=len(issues),
        users_this_month=sum(1 for p in profiles if this_month(p)),
        submissions_this_month=sum(1 for s in non_draft if this_month(s)),
    )


def _admin_user(p: dict[str, Any], auth: dict[str, Any] | None) -> AdminUser:
    auth = auth or {}
    banned = parse_ts(auth.get("banned_until"))
    inactive = p.get("is_active") is False or bool(banned and banned > datetime.now(timezone.utc))
    return AdminUser(
        id=str(p["id"]),
        full_name=p.get("full_name") or "",
        email=auth.get("email"),
        role=p.get("role"),
        preferred_locale=p.get("preferred_locale") or "en",
        affiliation=p.get("affiliation"),
        orcid=p.get("orcid"),
        status="deactivated" if inactive else "active",
        last_active_at=auth.get("last_sign_in_at"),
        email_confirmed=bool(auth.get("email_confirmed_at")),
        created_at=p.get("created_at"),
    )


@router.get("/users", response_model=list[AdminUser])
async def list_users(
    user: AuthenticatedUser = Depends(admin_only),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[AdminUser]:
    profiles = await admin_rest.select(
        "user_profiles", {"select": "*", "order": "created_at.desc", "limit": "10000"}
    )
    auth = {str(u["id"]): u for u in await admin_client.list_auth_users()}
    return [_admin_user(p, auth.get(str(p["id"]))) for p in profiles]


async def _target(admin_client: SupabaseAdminClient, user_id: str) -> dict[str, Any]:
    profile = await admin_client.get_profile(user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return profile


@router.put("/users/{user_id}/role", response_model=AdminUser)
async def set_role(
    user_id: uuid.UUID,
    body: SetRoleRequest,
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> AdminUser:
    uid = str(user_id)
    if uid == user.user_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Admins cannot change their own role",
        )
    before = await _target(admin_client, uid)
    await user_client.rpc("admin_set_user_role", {"target_id": uid, "new_role": body.role})
    await record(admin_rest, user.user_id, "user.role_changed", "user", uid,
                 {"from": before.get("role"), "to": body.role})
    await notify_users(admin_rest, [uid], "role_changed")
    after = await _target(admin_client, uid)
    email = await admin_client.get_auth_user_email(uid)
    return _admin_user(after, {"email": email})


@router.post("/users/invite", response_model=AdminUser, status_code=status.HTTP_201_CREATED)
async def invite_user(
    body: InviteRequest,
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
    settings: Settings = Depends(get_settings),
) -> AdminUser:
    """Supabase sends the invite e-mail; the signup trigger creates the profile as author,
    then the requested role is applied."""
    redirect = f"{settings.web_app_url}/auth/callback" if settings.web_app_url else None
    created = await admin_client.invite_user(
        body.email.strip().lower(), {"full_name": body.full_name.strip()}, redirect_to=redirect
    )
    uid = str(created["id"])
    if body.role != "author":
        await user_client.rpc("admin_set_user_role", {"target_id": uid, "new_role": body.role})
    await record(admin_rest, user.user_id, "user.invited", "user", uid, {"role": body.role})
    profile = await admin_client.get_profile(uid) or {
        "id": uid, "full_name": body.full_name, "role": body.role,
    }
    return _admin_user(profile, {"email": created.get("email")})


@router.put("/users/{user_id}/status", status_code=status.HTTP_204_NO_CONTENT)
async def set_status(
    user_id: uuid.UUID,
    body: StatusRequest,
    user: AuthenticatedUser = Depends(admin_only),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> None:
    uid = str(user_id)
    if uid == user.user_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Admins cannot deactivate themselves"
        )
    await _target(admin_client, uid)
    if not await admin_client.set_user_ban(uid, banned=not body.active):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="bad gateway: could not update sign-in access",
        )
    await admin_rest.update(
        "user_profiles", {"is_active": body.active}, params={"id": f"eq.{uid}"},
        return_representation=False,
    )
    await record(admin_rest, user.user_id,
                 "user.reactivated" if body.active else "user.deactivated", "user", uid)


@router.get("/users/{user_id}/activity", response_model=UserActivityOut)
async def user_activity(
    user_id: uuid.UUID,
    user: AuthenticatedUser = Depends(admin_only),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> UserActivityOut:
    uid = str(user_id)
    await _target(admin_client, uid)
    subs = await admin_rest.select(
        "submissions", {"author_id": f"eq.{uid}", "status": "neq.draft", "select": "id"}
    )
    reviews = await admin_rest.select(
        "reviewer_assignments", {"reviewer_id": f"eq.{uid}", "status": "eq.completed",
                                 "select": "id"}
    )
    last_seen = next(
        (u.get("last_sign_in_at") for u in await admin_client.list_auth_users()
         if str(u["id"]) == uid),
        None,
    )
    return UserActivityOut(
        user_id=uid, submissions=len(subs), reviews=len(reviews), last_seen=last_seen
    )


@router.get("/settings", response_model=SettingsOut)
async def get_journal_settings(
    user: AuthenticatedUser = Depends(admin_only),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> SettingsOut:
    return SettingsOut(**await load_settings(admin_rest))


@router.put("/settings", response_model=SettingsOut)
async def update_journal_settings(
    body: SettingsUpdate,
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> SettingsOut:
    changes = body.model_dump(exclude_none=True)
    existing = {
        r["key"] for r in await user_client.select("journal_settings", {"select": "key"})
    }
    now = datetime.now(timezone.utc).isoformat()
    for key, value in changes.items():
        if isinstance(value, str):
            value = value.strip()
        row = {"value": value, "updated_at": now, "updated_by": user.user_id}
        if key in existing:
            await user_client.update(
                "journal_settings", row, params={"key": f"eq.{key}"},
                return_representation=False,
            )
        else:
            await user_client.insert(
                "journal_settings", {"key": key, **row}, return_representation=False
            )
    if changes:
        await record(admin_rest, user.user_id, "settings.updated", "settings", None,
                     {"keys": sorted(changes)})
    return SettingsOut(**await load_settings(admin_rest))


def _template_out(key: str, row: dict[str, Any] | None) -> EmailTemplateOut:
    spec = TEMPLATES[key]
    return EmailTemplateOut(
        key=key,
        subject=(row or {}).get("subject") or spec["subject"],
        body=(row or {}).get("body") or spec["body"],
        merge_fields=spec["fields"],
        updated_at=(row or {}).get("updated_at"),
    )


@router.get("/email-templates", response_model=list[EmailTemplateOut])
async def list_templates(
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> list[EmailTemplateOut]:
    rows = {r["key"]: r for r in await user_client.select("email_templates", {"select": "*"})}
    return [_template_out(k, rows.get(k)) for k in TEMPLATES]


@router.put("/email-templates/{key}", response_model=EmailTemplateOut)
async def update_template(
    key: str,
    body: EmailTemplateUpdate,
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> EmailTemplateOut:
    if key not in TEMPLATES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown template")
    rows = await user_client.select("email_templates", {"key": f"eq.{key}", "select": "*"})
    current = _template_out(key, rows[0] if rows else None)
    data = {
        "subject": body.subject if body.subject is not None else current.subject,
        "body": body.body if body.body is not None else current.body,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": user.user_id,
    }
    if rows:
        saved = await user_client.update("email_templates", data, params={"key": f"eq.{key}"})
    else:
        saved = await user_client.insert("email_templates", {"key": key, **data})
    await record(admin_rest, user.user_id, "template.updated", "email_template", None,
                 {"key": key})
    return _template_out(key, saved[0] if saved else data)


@router.get("/audit-log", response_model=list[AuditEntryOut])
async def audit_log(
    action: str | None = Query(default=None, max_length=64),
    actor_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    user: AuthenticatedUser = Depends(admin_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[AuditEntryOut]:
    """Audit rows merged with submission status changes (as action 'submission.<status>')."""
    params: dict[str, Any] = {"select": "*", "order": "created_at.desc", "limit": str(limit)}
    if actor_id:
        params["actor_id"] = f"eq.{actor_id}"
    entries = [
        {
            "id": str(r["id"]), "at": r["created_at"], "actor_id": r.get("actor_id"),
            "action": r["action"], "target_type": r.get("target_type"),
            "target_id": r.get("target_id"), "details": r.get("details") or {},
        }
        for r in await user_client.select("audit_log", params)
    ]
    hparams: dict[str, Any] = {"select": "*", "order": "changed_at.desc", "limit": str(limit)}
    if actor_id:
        hparams["changed_by"] = f"eq.{actor_id}"
    for h in await admin_rest.select("submission_status_history", hparams):
        entries.append({
            "id": str(h["id"]), "at": h["changed_at"], "actor_id": h.get("changed_by"),
            "action": f"submission.{h['to_status']}", "target_type": "submission",
            "target_id": str(h["submission_id"]),
            "details": {"from": h.get("from_status"), "to": h["to_status"]},
        })
    if action:
        entries = [e for e in entries if e["action"] == action]
    entries.sort(
        key=lambda e: parse_ts(e["at"]) or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    entries = entries[:limit]
    actor_ids = sorted({str(e["actor_id"]) for e in entries if e.get("actor_id")})
    names: dict[str, str] = {}
    if actor_ids:
        for p in await admin_rest.select(
            "user_profiles", {"id": f"in.({','.join(actor_ids)})", "select": "id,full_name"}
        ):
            names[str(p["id"])] = p.get("full_name") or ""
    return [
        AuditEntryOut(
            **{**e, "actor_id": str(e["actor_id"]) if e.get("actor_id") else None},
            actor_name=names.get(str(e.get("actor_id")), ""),
        )
        for e in entries
    ]
