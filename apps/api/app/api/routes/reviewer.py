"""
Reviewer workspace routes (Package 1).

Not gated on the `reviewer` role: any authenticated user with an assignment may use them.
Every lookup is scoped to `reviewer_id = caller` explicitly (editors could otherwise see
other people's assignments through their broader RLS).

Double-blind: responses never include author identity, author_id or storage paths.
Reads and reviewer-permitted writes go through the user-scoped client (RLS applies);
fields reviewers have no column grant for are written with the admin client after the
ownership checks below.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.clients.supabase_admin import (
    AdminRestClient,
    SupabaseAdminClient,
    get_admin_rest,
    get_supabase_admin,
)
from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.config import Settings, get_settings
from app.core.deps import get_current_user
from app.core.security import AuthenticatedUser
from app.schemas.reviewer import (
    AssignmentResponse,
    ConflictRequest,
    ConflictResponse,
    ExtensionRequest,
    ExtensionResponse,
    RespondRequest,
    ReviewDraftRequest,
    ReviewerAssignmentView,
    ReviewResponse,
    ReviewScores,
    ReviewSubmitRequest,
)
from app.schemas.submissions import FileDownloadResponse
from app.services.notify import notify_editors

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reviewer", tags=["reviewer"])

VISIBLE_ASSIGNMENT_STATUSES = ("invited", "accepted", "completed")

SCORE_COLUMNS = {
    "originality": "originality_score",
    "methodology": "methodology_score",
    "clarity": "clarity_score",
    "significance": "significance_score",
    "relevance": "relevance_score",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _view_from_row(row: dict[str, Any]) -> ReviewerAssignmentView:
    return ReviewerAssignmentView(
        assignment_id=str(row["assignment_id"]),
        submission_id=str(row["submission_id"]),
        round=row["round"],
        assignment_status=row["assignment_status"],
        due_at=row.get("due_at"),
        manuscript_language=row.get("manuscript_language") or "en",
        title=row.get("title") or {},
        abstract=row.get("abstract") or {},
        keywords=row.get("keywords") or {},
        blind_copy_available=bool(row.get("anonymized_path")),
    )


def _review_from_row(assignment_id: str, row: dict[str, Any] | None) -> ReviewResponse:
    if not row:
        return ReviewResponse(assignment_id=assignment_id, scores=ReviewScores())
    return ReviewResponse(
        assignment_id=assignment_id,
        scores=ReviewScores(**{k: row.get(col) for k, col in SCORE_COLUMNS.items()}),
        recommendation=row.get("recommendation"),
        comments_to_author=row.get("comments_to_author") or "",
        confidential_comments_to_editor=row.get("confidential_comments_to_editor") or "",
        submitted_at=row.get("submitted_at"),
        is_draft=row.get("submitted_at") is None,
    )


async def _own_assignment(
    user_client: SupabaseUserClient, assignment_id: str, user: AuthenticatedUser
) -> dict[str, Any]:
    rows = await user_client.select(
        "reviewer_assignments",
        {"id": f"eq.{assignment_id}", "reviewer_id": f"eq.{user.user_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    return rows[0]


async def _own_review(user_client: SupabaseUserClient, assignment_id: str) -> dict[str, Any] | None:
    rows = await user_client.select(
        "reviews", {"assignment_id": f"eq.{assignment_id}", "select": "*"}
    )
    return rows[0] if rows else None


async def _require_open_round(
    admin_client: SupabaseAdminClient, assignment: dict[str, Any]
) -> None:
    sub = await admin_client.get_submission(str(assignment["submission_id"]))
    if (
        not sub
        or sub.get("status") != "in_review"
        or sub.get("current_round") != assignment["round"]
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This review round is closed",
        )


@router.get("/assignments", response_model=list[ReviewerAssignmentView])
async def list_assignments(
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> list[ReviewerAssignmentView]:
    """The caller's own invited / accepted / completed assignments (blind view)."""
    rows = await user_client.select(
        "reviewer_submissions",
        {
            "assignment_status": f"in.({','.join(VISIBLE_ASSIGNMENT_STATUSES)})",
            "select": "*",
            "order": "due_at.asc.nullslast",
        },
    )
    return [_view_from_row(r) for r in rows]


@router.get("/assignments/{assignment_id}", response_model=ReviewerAssignmentView)
async def get_assignment(
    assignment_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> ReviewerAssignmentView:
    rows = await user_client.select(
        "reviewer_submissions", {"assignment_id": f"eq.{assignment_id}", "select": "*"}
    )
    if not rows or rows[0].get("assignment_status") not in VISIBLE_ASSIGNMENT_STATUSES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    return _view_from_row(rows[0])


@router.post("/assignments/{assignment_id}/respond", response_model=AssignmentResponse)
async def respond_to_invitation(
    assignment_id: uuid.UUID,
    body: RespondRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> AssignmentResponse:
    """invited -> accepted | declined."""
    a_id = str(assignment_id)
    assignment = await _own_assignment(user_client, a_id, user)
    if assignment["status"] != "invited":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invitation already answered (status '{assignment['status']}')",
        )

    new_status = "accepted" if body.accept else "declined"
    updated = await user_client.update(
        "reviewer_assignments",
        {"status": new_status},
        params={
            "id": f"eq.{a_id}",
            "reviewer_id": f"eq.{user.user_id}",
            "status": "eq.invited",
        },
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Invitation already answered"
        )

    extra: dict[str, Any] = {"responded_at": _now_iso()}
    if not body.accept and body.decline_reason:
        extra["decline_reason"] = body.decline_reason.strip()
    await admin_rest.update(
        "reviewer_assignments", extra, params={"id": f"eq.{a_id}"}, return_representation=False
    )

    await notify_editors(
        admin_rest,
        event="invitation_accepted" if body.accept else "invitation_declined",
        link=f"/editor/{assignment['submission_id']}",
        exclude_user_id=user.user_id,
    )
    row = {**assignment, **updated[0], "status": new_status}
    return AssignmentResponse(
        id=a_id,
        submission_id=str(row["submission_id"]),
        round=row["round"],
        status=new_status,
        due_at=row.get("due_at"),
        invited_at=row.get("invited_at"),
    )


@router.get("/assignments/{assignment_id}/file", response_model=FileDownloadResponse)
async def get_blind_copy_url(
    assignment_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    settings: Settings = Depends(get_settings),
) -> FileDownloadResponse:
    """
    Signed URL for the verified blind copy. The reviewer_submissions view only returns
    a path once the assignment is accepted/completed AND the blind copy is verified.
    """
    rows = await user_client.select(
        "reviewer_submissions", {"assignment_id": f"eq.{assignment_id}", "select": "*"}
    )
    path = rows[0].get("anonymized_path") if rows else None
    if not path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Blind copy not available for this assignment",
        )
    url = await admin_client.create_signed_url(
        "manuscripts-anonymized", path, expires_in=settings.SIGNED_URL_SECONDS
    )
    return FileDownloadResponse(url=url, expires_in=settings.SIGNED_URL_SECONDS)


@router.get("/assignments/{assignment_id}/review", response_model=ReviewResponse)
async def get_review(
    assignment_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> ReviewResponse:
    a_id = str(assignment_id)
    await _own_assignment(user_client, a_id, user)
    return _review_from_row(a_id, await _own_review(user_client, a_id))


async def _write_review(
    user_client: SupabaseUserClient, a_id: str, data: dict[str, Any]
) -> dict[str, Any]:
    existing = await _own_review(user_client, a_id)
    if existing and existing.get("submitted_at"):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Review already submitted")
    if existing:
        rows = await user_client.update(
            "reviews",
            data,
            params={"assignment_id": f"eq.{a_id}", "submitted_at": "is.null"},
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Review already submitted"
            )
        return rows[0]
    rows = await user_client.insert("reviews", {"assignment_id": a_id, **data})
    if not rows:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Failed to save review")
    return rows[0]


@router.put("/assignments/{assignment_id}/review/draft", response_model=ReviewResponse)
async def save_review_draft(
    assignment_id: uuid.UUID,
    body: ReviewDraftRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> ReviewResponse:
    a_id = str(assignment_id)
    assignment = await _own_assignment(user_client, a_id, user)
    if assignment["status"] != "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Accept the invitation before writing a review",
        )
    data: dict[str, Any] = {}
    for key, col in SCORE_COLUMNS.items():
        value = getattr(body.scores, key)
        if value is not None:
            data[col] = value
    if body.recommendation is not None:
        data["recommendation"] = body.recommendation
    if body.comments_to_author is not None:
        data["comments_to_author"] = body.comments_to_author
    if body.confidential_comments_to_editor is not None:
        data["confidential_comments_to_editor"] = body.confidential_comments_to_editor
    row = await _write_review(user_client, a_id, data)
    return _review_from_row(a_id, row)


@router.post("/assignments/{assignment_id}/review", response_model=ReviewResponse)
async def submit_review(
    assignment_id: uuid.UUID,
    body: ReviewSubmitRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> ReviewResponse:
    """Finalize the review and mark the assignment completed."""
    a_id = str(assignment_id)
    assignment = await _own_assignment(user_client, a_id, user)
    if assignment["status"] != "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot submit a review for an assignment in status '{assignment['status']}'",
        )
    await _require_open_round(admin_client, assignment)

    now = _now_iso()
    data: dict[str, Any] = {
        col: getattr(body.scores, key) for key, col in SCORE_COLUMNS.items()
    }
    data.update(
        {
            "recommendation": body.recommendation,
            "comments_to_author": body.comments_to_author.strip(),
            "confidential_comments_to_editor": body.confidential_comments_to_editor.strip(),
            "submitted_at": now,
        }
    )
    row = await _write_review(user_client, a_id, data)

    # Reviewers may only move invited -> accepted|declined under RLS; completion is a
    # privileged write after the ownership and status checks above.
    await admin_rest.update(
        "reviewer_assignments",
        {"status": "completed", "completed_at": now},
        params={"id": f"eq.{a_id}", "status": "eq.accepted"},
        return_representation=False,
    )
    await notify_editors(
        admin_rest,
        event="review_submitted",
        link=f"/editor/{assignment['submission_id']}",
        exclude_user_id=user.user_id,
    )
    logger.info("Review submitted for assignment %s", a_id)
    return _review_from_row(a_id, row)


@router.post(
    "/assignments/{assignment_id}/extend-request",
    response_model=ExtensionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def request_extension(
    assignment_id: uuid.UUID,
    body: ExtensionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> ExtensionResponse:
    a_id = str(assignment_id)
    assignment = await _own_assignment(user_client, a_id, user)
    if assignment["status"] != "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Extensions can only be requested on accepted assignments",
        )
    proposed = body.proposed_date
    if proposed.tzinfo is None:
        proposed = proposed.replace(tzinfo=timezone.utc)
    if proposed <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Proposed date must be in the future",
        )
    pending = await admin_rest.select(
        "assignment_extension_requests",
        {"assignment_id": f"eq.{a_id}", "status": "eq.pending", "select": "id"},
    )
    if pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An extension request is already pending",
        )
    rows = await admin_rest.insert(
        "assignment_extension_requests",
        {
            "assignment_id": a_id,
            "requested_by": user.user_id,
            "proposed_due_at": proposed.isoformat(),
            "reason": body.reason.strip(),
        },
    )
    row = rows[0]
    await notify_editors(
        admin_rest,
        event="extension_requested",
        link=f"/editor/{assignment['submission_id']}",
        exclude_user_id=user.user_id,
    )
    return ExtensionResponse(
        id=str(row["id"]),
        assignment_id=a_id,
        proposed_date=row["proposed_due_at"],
        reason=row["reason"],
        status=row.get("status", "pending"),
        requested_at=row.get("created_at") or _now_iso(),
    )


@router.post(
    "/assignments/{assignment_id}/report-conflict",
    response_model=ConflictResponse,
    status_code=status.HTTP_201_CREATED,
)
async def report_conflict(
    assignment_id: uuid.UUID,
    body: ConflictRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
) -> ConflictResponse:
    """Recuse: record the report and set the assignment to declined (never 'cancelled')."""
    a_id = str(assignment_id)
    assignment = await _own_assignment(user_client, a_id, user)
    if assignment["status"] not in ("invited", "accepted"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot recuse from an assignment in status '{assignment['status']}'",
        )
    reason = body.reason.strip()
    rows = await admin_rest.insert(
        "assignment_conflict_reports",
        {"assignment_id": a_id, "reported_by": user.user_id, "reason": reason},
    )
    await admin_rest.update(
        "reviewer_assignments",
        {"status": "declined", "decline_reason": reason, "responded_at": _now_iso()},
        params={"id": f"eq.{a_id}"},
        return_representation=False,
    )
    await notify_editors(
        admin_rest,
        event="reviewer_conflict",
        link=f"/editor/{assignment['submission_id']}",
        exclude_user_id=user.user_id,
    )
    return ConflictResponse(
        assignment_id=a_id,
        reason=reason,
        reported_at=rows[0].get("created_at") if rows else _now_iso(),
    )
