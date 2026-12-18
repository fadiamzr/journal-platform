"""
Editor pipeline routes (Package 2): enriched submission list, dashboard stats,
attention queue, activity feed and reviewer candidates.

Reads go through the user-scoped client (editor RLS). Drafts are never part of the
editorial pipeline. Submissions the caller authored are flagged `is_own_submission`
and left out of the attention queue and activity feed (conflict of interest).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.clients.supabase_admin import (
    AdminRestClient,
    SupabaseAdminClient,
    get_admin_rest,
    get_supabase_admin,
)
from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.deps import Role, require_roles
from app.core.security import AuthenticatedUser
from app.schemas.editor import (
    ActivityItem,
    AttentionItem,
    DashboardStats,
    EditorSubmissionItem,
    ReviewerCandidate,
)
from app.schemas.submissions import AuthorResponse
from app.services.journal_settings import load_settings
from app.services.pipeline import attention_items, dashboard_stats, enrich, group_by

router = APIRouter(prefix="/editor", tags=["editor"])

PIPELINE_LIMIT = "2000"
editor_only = require_roles(Role.EDITOR, Role.ADMIN)


def author_responses(rows: list[dict[str, Any]]) -> list[AuthorResponse]:
    out = []
    for a in sorted(rows, key=lambda r: r.get("position", 0)):
        raw = a.get("affiliation") or ""
        out.append(
            AuthorResponse(
                position=a.get("position", 0),
                full_name=a["full_name"],
                affiliations=[x.strip() for x in raw.split(";") if x.strip()],
                email=a.get("email"),
                orcid=a.get("orcid"),
                is_corresponding=a.get("is_corresponding", False),
            )
        )
    return out


async def load_pipeline(
    user_client: SupabaseUserClient, user: AuthenticatedUser
) -> list[tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]]]]:
    """(submission, facts, authors) for every non-draft submission."""
    subs = await user_client.select(
        "submissions",
        {"status": "neq.draft", "select": "*", "order": "updated_at.desc",
         "limit": PIPELINE_LIMIT},
    )
    if not subs:
        return []
    versions = group_by(
        await user_client.select("submission_versions", {"select": "*", "limit": "10000"}),
        "submission_id",
    )
    assignments = group_by(
        await user_client.select("reviewer_assignments", {"select": "*", "limit": "10000"}),
        "submission_id",
    )
    history = group_by(
        await user_client.select(
            "submission_status_history", {"select": "*", "limit": "20000"}
        ),
        "submission_id",
    )
    authors = group_by(
        await user_client.select("submission_authors", {"select": "*", "limit": "20000"}),
        "submission_id",
    )
    now = datetime.now(timezone.utc)
    out = []
    for s in subs:
        sid = str(s["id"])
        facts = enrich(
            s, versions.get(sid, []), assignments.get(sid, []), history.get(sid, []),
            user.user_id, now,
        )
        out.append((s, facts, authors.get(sid, [])))
    return out


def to_item(s: dict[str, Any], facts: dict[str, Any], authors: list[dict[str, Any]]):
    return EditorSubmissionItem(
        id=str(s["id"]),
        author_id=str(s["author_id"]),
        status=s["status"],
        manuscript_language=s["manuscript_language"],
        title=s.get("title") or {},
        abstract=s.get("abstract") or {},
        keywords=s.get("keywords") or {},
        current_round=s.get("current_round", 1),
        extraction_status=s.get("extraction_status", "not_started"),
        authors=author_responses(authors),
        decision_note=s.get("decision_note"),
        submitted_at=s.get("submitted_at"),
        decided_at=s.get("decided_at"),
        published_at=s.get("published_at"),
        issue_id=str(s["issue_id"]) if s.get("issue_id") else None,
        article_order=s.get("article_order"),
        doi=s.get("doi"),
        created_at=s["created_at"],
        updated_at=s.get("updated_at") or s["created_at"],
        **facts,
    )


def _matches(s: dict[str, Any], authors: list[dict[str, Any]], q: str) -> bool:
    hay = [str(s["id"]), s.get("doi") or ""]
    hay += [v for v in (s.get("title") or {}).values() if isinstance(v, str)]
    hay += [a.get("full_name") or "" for a in authors]
    return any(q in h.lower() for h in hay)


@router.get("/submissions", response_model=list[EditorSubmissionItem])
async def list_editor_submissions(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> list[EditorSubmissionItem]:
    rows = await load_pipeline(user_client, user)
    q = (search or "").strip().lower()
    return [
        to_item(s, f, a)
        for s, f, a in rows
        if (not status_filter or s["status"] == status_filter) and (not q or _matches(s, a, q))
    ]


@router.get("/dashboard/stats", response_model=DashboardStats)
async def get_dashboard_stats(
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> DashboardStats:
    rows = await load_pipeline(user_client, user)
    required = int((await load_settings(admin_rest))["required_reviews_per_round"])
    return DashboardStats(**dashboard_stats([(s, f) for s, f, _ in rows], required))


@router.get("/dashboard/attention", response_model=list[AttentionItem])
async def get_attention(
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[AttentionItem]:
    rows = await load_pipeline(user_client, user)
    required = int((await load_settings(admin_rest))["required_reviews_per_round"])
    assignment_sub = {
        str(a["id"]): str(a["submission_id"])
        for a in await user_client.select(
            "reviewer_assignments", {"select": "id,submission_id", "limit": "10000"}
        )
    }
    pending_ext: dict[str, int] = {}
    for e in await user_client.select(
        "assignment_extension_requests", {"status": "eq.pending", "select": "*"}
    ):
        sid = assignment_sub.get(str(e["assignment_id"]))
        if sid:
            pending_ext[sid] = pending_ext.get(sid, 0) + 1
    recusals: dict[str, int] = {}
    for c in await user_client.select("assignment_conflict_reports", {"select": "*"}):
        sid = assignment_sub.get(str(c["assignment_id"]))
        if sid:
            recusals[sid] = recusals.get(sid, 0) + 1
    items = attention_items([(s, f) for s, f, _ in rows], required, pending_ext, recusals)
    return [AttentionItem(**i) for i in items]


@router.get("/activity", response_model=list[ActivityItem])
async def get_activity(
    limit: int = Query(default=20, ge=1, le=100),
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[ActivityItem]:
    """Recent status changes, skipping the caller's own submissions (COI)."""
    subs = {
        str(s["id"]): s
        for s in await user_client.select(
            "submissions", {"select": "id,author_id,title", "limit": PIPELINE_LIMIT}
        )
    }
    events = await user_client.select(
        "submission_status_history",
        {"select": "*", "order": "changed_at.desc", "limit": str(limit * 3)},
    )
    events = [
        e for e in events
        if str(e["submission_id"]) in subs
        and str(subs[str(e["submission_id"])].get("author_id")) != user.user_id
    ][:limit]
    actor_ids = sorted({str(e["changed_by"]) for e in events if e.get("changed_by")})
    names: dict[str, str] = {}
    if actor_ids:
        for p in await admin_rest.select(
            "user_profiles", {"id": f"in.({','.join(actor_ids)})", "select": "id,full_name"}
        ):
            names[str(p["id"])] = p.get("full_name") or ""
    return [
        ActivityItem(
            id=str(e["id"]),
            at=e["changed_at"],
            submission_id=str(e["submission_id"]),
            submission_title=subs[str(e["submission_id"])].get("title") or {},
            event=f"status_{e['to_status']}",
            actor=names.get(str(e.get("changed_by"))) if e.get("changed_by") else None,
        )
        for e in events
    ]


@router.get("/reviewers/candidates", response_model=list[ReviewerCandidate])
async def list_reviewer_candidates(
    submission_id: uuid.UUID | None = Query(default=None),
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[ReviewerCandidate]:
    """
    Every active user may review (roles are single-valued). With submission_id, each
    candidate carries a conflict flag: author, declared co-author (email match), or
    already invited this round.
    """
    profiles = await admin_rest.select("user_profiles", {"select": "*", "limit": "10000"})
    emails = {str(u["id"]): u.get("email") for u in await admin_client.list_auth_users()}
    assignments = await user_client.select(
        "reviewer_assignments", {"select": "*", "limit": "10000"}
    )
    active: dict[str, int] = {}
    completed: dict[str, int] = {}
    for a in assignments:
        rid = str(a["reviewer_id"])
        if a["status"] in ("invited", "accepted"):
            active[rid] = active.get(rid, 0) + 1
        elif a["status"] == "completed":
            completed[rid] = completed.get(rid, 0) + 1

    conflicts: dict[str, str] = {}
    if submission_id:
        sub = await admin_client.get_submission(str(submission_id))
        if sub:
            conflicts[str(sub["author_id"])] = "is_author"
            declared = {
                (a.get("email") or "").strip().lower()
                for a in await admin_rest.select(
                    "submission_authors",
                    {"submission_id": f"eq.{submission_id}", "select": "email"},
                )
                if a.get("email")
            }
            for uid, email in emails.items():
                if email and email.strip().lower() in declared:
                    conflicts.setdefault(uid, "co_author")
            for a in assignments:
                if str(a["submission_id"]) == str(submission_id) and a["round"] == sub.get(
                    "current_round"
                ):
                    conflicts.setdefault(str(a["reviewer_id"]), "already_invited")

    out = []
    for p in profiles:
        pid = str(p["id"])
        if p.get("is_active") is False or p.get("role") is None:
            continue
        out.append(
            ReviewerCandidate(
                id=pid,
                full_name=p.get("full_name") or "",
                email=emails.get(pid),
                role=p.get("role"),
                affiliation=p.get("affiliation"),
                orcid=p.get("orcid"),
                preferred_locale=p.get("preferred_locale") or "en",
                active_assignments=active.get(pid, 0),
                completed_reviews=completed.get(pid, 0),
                has_conflict=pid in conflicts,
                conflict_reason=conflicts.get(pid),
            )
        )
    out.sort(key=lambda c: (c.has_conflict, c.active_assignments, c.full_name.lower()))
    return out
