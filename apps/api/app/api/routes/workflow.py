"""
Editorial workflow routes (Package 2): desk reject, decisions, reviewer assignments,
reminders, due dates, editor-side reviews, confidential notes, author feedback,
and draft deletion.

Every editor action checks conflict of interest (editors/admins cannot act on a
submission they authored); the database enforces the same rule as a backstop.
Status transitions go through the user-scoped client so DB triggers validate them.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.clients.supabase_admin import (
    AdminRestClient,
    SupabaseAdminClient,
    get_admin_rest,
    get_supabase_admin,
)
from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.deps import Role, get_current_user, require_roles
from app.core.security import AuthenticatedUser
from app.schemas.editor import (
    AssignmentOut,
    AssignReviewerRequest,
    DecideRequest,
    DeskRejectRequest,
    DueDateRequest,
    EditorReviewItem,
    FeedbackOut,
    FeedbackReview,
    NoteOut,
    NoteRequest,
)
from app.services.audit import record
from app.services.journal_settings import load_settings
from app.services.notify import notify_users
from app.services.pipeline import parse_ts

logger = logging.getLogger(__name__)

router = APIRouter(tags=["workflow"])
editor_only = require_roles(Role.EDITOR, Role.ADMIN)

SCORES = {
    "originality": "originality_score",
    "methodology": "methodology_score",
    "clarity": "clarity_score",
    "significance": "significance_score",
    "relevance": "relevance_score",
}
REMINDER_COOLDOWN = timedelta(hours=24)


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def editable_submission(
    admin_client: SupabaseAdminClient, submission_id: str, user: AuthenticatedUser
) -> dict[str, Any]:
    sub = await admin_client.get_submission(submission_id)
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")
    if str(sub["author_id"]) == user.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="conflict of interest: editor cannot act on their own submission",
        )
    return sub


async def editable_assignment(
    admin_rest: AdminRestClient,
    admin_client: SupabaseAdminClient,
    assignment_id: str,
    user: AuthenticatedUser,
) -> tuple[dict[str, Any], dict[str, Any]]:
    rows = await admin_rest.select(
        "reviewer_assignments", {"id": f"eq.{assignment_id}", "select": "*"}
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    sub = await editable_submission(admin_client, str(rows[0]["submission_id"]), user)
    return rows[0], sub


# ── Decisions ────────────────────────────────────────────────────────────────


async def _transition(
    user_client: SupabaseUserClient, sub_id: str, expected: str, data: dict[str, Any]
) -> None:
    rows = await user_client.update(
        "submissions", data, params={"id": f"eq.{sub_id}", "status": f"eq.{expected}"}
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Submission is no longer '{expected}'",
        )


@router.post("/submissions/{submission_id}/desk-reject")
async def desk_reject(
    submission_id: uuid.UUID,
    body: DeskRejectRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> dict[str, Any]:
    sid = str(submission_id)
    sub = await editable_submission(admin_client, sid, user)
    if sub["status"] != "submitted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Desk rejection needs status 'submitted', not '{sub['status']}'",
        )
    await _transition(
        user_client, sid, "submitted", {"status": "rejected", "decision_note": body.reason.strip()}
    )
    await notify_users(admin_rest, [sub["author_id"]], "decision_made", link=f"/author/{sid}")
    await record(admin_rest, user.user_id, "submission.desk_rejected", "submission", sid)
    logger.info("Submission %s desk-rejected by %s", sid, user.user_id)
    return {"id": sid, "status": "rejected"}


@router.post("/submissions/{submission_id}/decide")
async def decide(
    submission_id: uuid.UUID,
    body: DecideRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> dict[str, Any]:
    sid = str(submission_id)
    sub = await editable_submission(admin_client, sid, user)
    if sub["status"] != "in_review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A decision needs status 'in_review', not '{sub['status']}'",
        )
    await _transition(
        user_client,
        sid,
        "in_review",
        {"status": body.decision, "decision_note": body.decision_note.strip()},
    )
    # Unfinished assignments of this round are closed so reviewers stop seeing them
    await admin_rest.update(
        "reviewer_assignments",
        {"status": "declined", "decline_reason": "round_closed"},
        params={
            "submission_id": f"eq.{sid}",
            "round": f"eq.{sub['current_round']}",
            "status": "in.(invited,accepted)",
        },
        return_representation=False,
    )
    await notify_users(admin_rest, [sub["author_id"]], "decision_made", link=f"/author/{sid}")
    await record(admin_rest, user.user_id, "submission.decision", "submission", sid,
                 {"decision": body.decision, "round": sub["current_round"]})
    logger.info("Decision %s on %s by %s", body.decision, sid, user.user_id)
    return {"id": sid, "status": body.decision}


# ── Assignments ──────────────────────────────────────────────────────────────


def _assignment_out(row: dict[str, Any]) -> AssignmentOut:
    return AssignmentOut(
        id=str(row["id"]),
        submission_id=str(row["submission_id"]),
        round=row["round"],
        reviewer_id=str(row["reviewer_id"]),
        status=row["status"],
        due_at=row.get("due_at"),
        invited_at=row.get("invited_at") or row.get("created_at"),
    )


@router.post(
    "/submissions/{submission_id}/assignments",
    response_model=AssignmentOut,
    status_code=status.HTTP_201_CREATED,
)
async def assign_reviewer(
    submission_id: uuid.UUID,
    body: AssignReviewerRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> AssignmentOut:
    sid = str(submission_id)
    sub = await editable_submission(admin_client, sid, user)
    if sub["status"] != "in_review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reviewers can only be assigned while the submission is in review",
        )
    reviewer_id = body.reviewer_id
    try:
        uuid.UUID(reviewer_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid reviewer id") from exc
    profile = await admin_client.get_profile(reviewer_id)
    if not profile or profile.get("is_active") is False:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reviewer not found")
    if reviewer_id == str(sub["author_id"]):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The submission's author cannot review it",
        )
    email = await admin_client.get_auth_user_email(reviewer_id)
    if email:
        declared = await admin_rest.select(
            "submission_authors", {"submission_id": f"eq.{sid}", "select": "email"}
        )
        if any((a.get("email") or "").strip().lower() == email.strip().lower() for a in declared):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A declared co-author cannot review this submission",
            )

    due = body.due_at
    if due is None:
        days = int((await load_settings(admin_rest))["default_round_duration_days"])
        due = _now() + timedelta(days=days)
    elif due.tzinfo is None:
        due = due.replace(tzinfo=timezone.utc)
    if due <= _now():
        raise HTTPException(status_code=422, detail="Due date must be in the future")

    rows = await user_client.insert(
        "reviewer_assignments",
        {
            "submission_id": sid,
            "round": sub["current_round"],
            "reviewer_id": reviewer_id,
            "invited_by": user.user_id,
            "status": "invited",
            "due_at": due.isoformat(),
        },
    )
    row = rows[0]
    await record(admin_rest, user.user_id, "assignment.invited", "submission", sid,
                 {"assignment_id": str(row["id"])})
    await notify_users(
        admin_rest, [reviewer_id], "review_invited", link=f"/reviewer/{row['id']}"
    )
    return _assignment_out(row)


@router.post("/assignments/{assignment_id}/remind", status_code=status.HTTP_204_NO_CONTENT)
async def send_reminder(
    assignment_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> None:
    aid = str(assignment_id)
    a, _ = await editable_assignment(admin_rest, admin_client, aid, user)
    if a["status"] not in ("invited", "accepted"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reminders can only be sent for open assignments",
        )
    last = await admin_rest.select(
        "reminders_log",
        {"assignment_id": f"eq.{aid}", "select": "sent_at", "order": "sent_at.desc",
         "limit": "1"},
    )
    if last and (ts := parse_ts(last[0].get("sent_at"))) and _now() - ts < REMINDER_COOLDOWN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A reminder was already sent in the last 24 hours",
        )
    await admin_rest.insert(
        "reminders_log",
        {"assignment_id": aid, "sent_by": user.user_id, "sent_at": _now().isoformat()},
        return_representation=False,
    )
    await notify_users(admin_rest, [a["reviewer_id"]], "review_reminder", link=f"/reviewer/{aid}")


@router.put("/assignments/{assignment_id}/due-date", response_model=AssignmentOut)
async def set_due_date(
    assignment_id: uuid.UUID,
    body: DueDateRequest,
    user: AuthenticatedUser = Depends(editor_only),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> AssignmentOut:
    """Change the due date (full-column update needs the service role); approves pending
    extension requests for this assignment."""
    aid = str(assignment_id)
    a, _ = await editable_assignment(admin_rest, admin_client, aid, user)
    if a["status"] not in ("invited", "accepted"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only open assignments can get a new due date",
        )
    due = body.due_at if body.due_at.tzinfo else body.due_at.replace(tzinfo=timezone.utc)
    if due <= _now():
        raise HTTPException(status_code=422, detail="Due date must be in the future")
    rows = await admin_rest.update(
        "reviewer_assignments", {"due_at": due.isoformat()}, params={"id": f"eq.{aid}"}
    )
    await admin_rest.update(
        "assignment_extension_requests",
        {"status": "approved", "resolved_at": _now().isoformat(), "resolved_by": user.user_id},
        params={"assignment_id": f"eq.{aid}", "status": "eq.pending"},
        return_representation=False,
    )
    await notify_users(admin_rest, [a["reviewer_id"]], "due_date_changed", link=f"/reviewer/{aid}")
    return _assignment_out(rows[0] if rows else {**a, "due_at": due.isoformat()})


@router.delete("/assignments/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_assignment(
    assignment_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> None:
    aid = str(assignment_id)
    a, _ = await editable_assignment(admin_rest, admin_client, aid, user)
    if a["status"] == "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A completed review cannot be removed",
        )
    await user_client.delete("reviewer_assignments", params={"id": f"eq.{aid}"})
    if a["status"] in ("invited", "accepted"):
        await notify_users(admin_rest, [a["reviewer_id"]], "assignment_removed")


# ── Editor view of reviews ───────────────────────────────────────────────────


@router.get("/submissions/{submission_id}/reviews", response_model=list[EditorReviewItem])
async def list_editor_reviews(
    submission_id: uuid.UUID,
    round_num: int | None = Query(default=None, alias="round", ge=1),
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[EditorReviewItem]:
    """All assignments of the submission (optionally one round) with their reviews."""
    sid = str(submission_id)
    await editable_submission(admin_client, sid, user)
    params: dict[str, Any] = {"submission_id": f"eq.{sid}", "select": "*",
                              "order": "round.asc,invited_at.asc"}
    if round_num:
        params["round"] = f"eq.{round_num}"
    assignments = await user_client.select("reviewer_assignments", params)
    if not assignments:
        return []
    ids = ",".join(str(a["id"]) for a in assignments)
    reviews = {
        str(r["assignment_id"]): r
        for r in await user_client.select(
            "reviews", {"assignment_id": f"in.({ids})", "select": "*"}
        )
    }
    reviewer_ids = ",".join(sorted({str(a["reviewer_id"]) for a in assignments}))
    profiles = {
        str(p["id"]): p
        for p in await admin_rest.select(
            "user_profiles",
            {"id": f"in.({reviewer_ids})", "select": "id,full_name,affiliation"},
        )
    }
    pending = {
        str(e["assignment_id"]): e
        for e in await user_client.select(
            "assignment_extension_requests",
            {"assignment_id": f"in.({ids})", "status": "eq.pending", "select": "*"},
        )
    }
    conflicts = {
        str(c["assignment_id"])
        for c in await user_client.select(
            "assignment_conflict_reports", {"assignment_id": f"in.({ids})", "select": "*"}
        )
    }
    reminders: dict[str, Any] = {}
    for r in await user_client.select(
        "reminders_log",
        {"assignment_id": f"in.({ids})", "select": "*", "order": "sent_at.desc"},
    ):
        reminders.setdefault(str(r["assignment_id"]), r.get("sent_at"))

    out = []
    for a in assignments:
        aid = str(a["id"])
        r = reviews.get(aid) or {}
        p = profiles.get(str(a["reviewer_id"])) or {}
        ext = pending.get(aid)
        out.append(
            EditorReviewItem(
                assignment_id=aid,
                reviewer_id=str(a["reviewer_id"]),
                reviewer_name=p.get("full_name") or "",
                reviewer_affiliation=p.get("affiliation"),
                assignment_status=a["status"],
                round=a["round"],
                due_at=a.get("due_at"),
                invited_at=a.get("invited_at") or a.get("created_at"),
                decline_reason=a.get("decline_reason"),
                scores={k: r.get(col) for k, col in SCORES.items()},
                recommendation=r.get("recommendation"),
                comments_to_author=r.get("comments_to_author") or "",
                confidential_comments_to_editor=r.get("confidential_comments_to_editor") or "",
                submitted_at=r.get("submitted_at"),
                is_draft=r.get("submitted_at") is None,
                pending_extension=(
                    {"proposed_date": ext["proposed_due_at"], "reason": ext["reason"],
                     "requested_at": ext.get("created_at")}
                    if ext else None
                ),
                conflict_reported=aid in conflicts,
                last_reminder_at=reminders.get(aid),
            )
        )
    return out


# ── Confidential editor notes ────────────────────────────────────────────────


@router.get("/submissions/{submission_id}/notes", response_model=list[NoteOut])
async def list_notes(
    submission_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> list[NoteOut]:
    sid = str(submission_id)
    await editable_submission(admin_client, sid, user)
    rows = await user_client.select(
        "editor_notes",
        {"submission_id": f"eq.{sid}", "select": "*", "order": "created_at.asc"},
    )
    return await _notes_out(admin_rest, rows)


async def _notes_out(admin_rest: AdminRestClient, rows: list[dict[str, Any]]) -> list[NoteOut]:
    ids = sorted({str(r["author_id"]) for r in rows})
    names: dict[str, str] = {}
    if ids:
        for p in await admin_rest.select(
            "user_profiles", {"id": f"in.({','.join(ids)})", "select": "id,full_name"}
        ):
            names[str(p["id"])] = p.get("full_name") or ""
    return [
        NoteOut(
            id=str(r["id"]),
            submission_id=str(r["submission_id"]),
            author_id=str(r["author_id"]),
            author_name=names.get(str(r["author_id"]), ""),
            content=r["body"],
            created_at=r["created_at"],
        )
        for r in rows
    ]


@router.post(
    "/submissions/{submission_id}/notes",
    response_model=NoteOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_note(
    submission_id: uuid.UUID,
    body: NoteRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> NoteOut:
    sid = str(submission_id)
    await editable_submission(admin_client, sid, user)
    rows = await user_client.insert(
        "editor_notes",
        {"submission_id": sid, "author_id": user.user_id, "body": body.content.strip()},
    )
    return (await _notes_out(admin_rest, rows))[0]


@router.delete("/editor/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    note_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    rows = await user_client.delete(
        "editor_notes", params={"id": f"eq.{note_id}"}, return_representation=True
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")


# ── Author side ──────────────────────────────────────────────────────────────


@router.get("/submissions/{submission_id}/feedback", response_model=FeedbackOut)
async def get_feedback(
    submission_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> FeedbackOut:
    """Anonymous reviews (author_review_feedback view) and the decision letter. Owner only."""
    sid = str(submission_id)
    rows = await user_client.select(
        "submissions", {"id": f"eq.{sid}", "author_id": f"eq.{user.user_id}", "select": "*"}
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")
    sub = rows[0]
    feedback = await user_client.select(
        "author_review_feedback",
        {"submission_id": f"eq.{sid}", "select": "*", "order": "round.asc,reviewer_label.asc"},
    )
    decided = sub["status"] in ("revisions_requested", "accepted", "rejected", "published")
    return FeedbackOut(
        submission_id=sid,
        current_round=sub.get("current_round", 1),
        status=sub["status"],
        decision_note=sub.get("decision_note") if decided else None,
        reviews=[
            FeedbackReview(
                round=f["round"],
                reviewer_label=f["reviewer_label"],
                recommendation=f.get("recommendation"),
                scores={k: f.get(col) for k, col in SCORES.items()},
                comments_to_author=f.get("comments_to_author") or "",
            )
            for f in feedback
        ],
    )


@router.delete("/submissions/{submission_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft(
    submission_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
) -> None:
    """Owner deletes an unsubmitted draft and its stored files."""
    sid = str(submission_id)
    rows = await user_client.select(
        "submissions", {"id": f"eq.{sid}", "author_id": f"eq.{user.user_id}", "select": "*"}
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")
    if rows[0]["status"] != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Only drafts can be deleted"
        )
    versions = await user_client.select(
        "submission_versions", {"submission_id": f"eq.{sid}", "select": "*"}
    )
    deleted = await user_client.delete(
        "submissions",
        params={"id": f"eq.{sid}", "status": "eq.draft"},
        return_representation=True,
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Draft could not be deleted"
        )
    for v in versions:
        if v.get("manuscript_path"):
            await admin_client.delete_object("manuscripts", v["manuscript_path"])
        if v.get("anonymized_path"):
            await admin_client.delete_object("manuscripts-anonymized", v["anonymized_path"])
