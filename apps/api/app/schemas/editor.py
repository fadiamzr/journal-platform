"""Schemas for the editor pipeline, decisions, assignments and notes (Package 2)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.submissions import AuthorResponse


class EditorSubmissionItem(BaseModel):
    id: str
    author_id: str | None = None
    status: str
    manuscript_language: str
    title: dict[str, str] = Field(default_factory=dict)
    abstract: dict[str, str] = Field(default_factory=dict)
    keywords: dict[str, list[str]] = Field(default_factory=dict)
    current_round: int
    extraction_status: str = "not_started"
    authors: list[AuthorResponse] = Field(default_factory=list)
    decision_note: str | None = None
    submitted_at: datetime | str | None = None
    decided_at: datetime | str | None = None
    published_at: datetime | str | None = None
    issue_id: str | None = None
    article_order: int | None = None
    doi: str | None = None
    created_at: datetime | str
    updated_at: datetime | str
    has_blind_copy: bool = False
    blind_copy_verified: bool = False
    assignment_count: int = 0
    completed_review_count: int = 0
    pending_review_count: int = 0
    days_in_current_status: int = 0
    is_overdue: bool = False
    is_own_submission: bool = False


class DashboardStats(BaseModel):
    total_submissions: int
    awaiting_blind_copy: int
    ready_to_start_review: int
    in_review: int
    awaiting_decision: int
    accepted: int
    revisions_requested: int
    median_days_to_decision: float
    by_status: dict[str, int]


class AttentionItem(BaseModel):
    submission_id: str
    title: dict[str, str] = Field(default_factory=dict)
    status: str
    days_waiting: int
    reason: str
    urgency: Literal["high", "medium", "low"]


class ActivityItem(BaseModel):
    id: str
    at: datetime | str
    submission_id: str
    submission_title: dict[str, str] = Field(default_factory=dict)
    event: str
    actor: str | None = None


class ReviewerCandidate(BaseModel):
    id: str
    full_name: str
    email: str | None = None
    role: str | None = None
    affiliation: str | None = None
    orcid: str | None = None
    preferred_locale: str = "en"
    active_assignments: int = 0
    completed_reviews: int = 0
    has_conflict: bool = False
    conflict_reason: str | None = None


class DeskRejectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1, max_length=20000)


class DecideRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["accepted", "revisions_requested", "rejected"]
    decision_note: str = Field(min_length=1, max_length=20000)


class AssignReviewerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reviewer_id: str = Field(min_length=36, max_length=36)
    due_at: datetime | None = None


class AssignmentOut(BaseModel):
    id: str
    submission_id: str
    round: int
    reviewer_id: str
    status: str
    due_at: datetime | str | None = None
    invited_at: datetime | str | None = None


class DueDateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    due_at: datetime


class EditorReviewItem(BaseModel):
    """One row per assignment (any status), with its review if one exists."""

    assignment_id: str
    reviewer_id: str
    reviewer_name: str
    reviewer_affiliation: str | None = None
    assignment_status: str
    round: int
    due_at: datetime | str | None = None
    invited_at: datetime | str | None = None
    decline_reason: str | None = None
    scores: dict[str, int | None] = Field(default_factory=dict)
    recommendation: str | None = None
    comments_to_author: str = ""
    confidential_comments_to_editor: str = ""
    submitted_at: datetime | str | None = None
    is_draft: bool = True
    pending_extension: dict | None = None
    conflict_reported: bool = False
    last_reminder_at: datetime | str | None = None


class NoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=10000)


class NoteOut(BaseModel):
    id: str
    submission_id: str
    author_id: str
    author_name: str
    content: str
    created_at: datetime | str


class FeedbackReview(BaseModel):
    round: int
    reviewer_label: str
    recommendation: str | None = None
    scores: dict[str, int | None] = Field(default_factory=dict)
    comments_to_author: str = ""


class FeedbackOut(BaseModel):
    submission_id: str
    current_round: int
    status: str
    decision_note: str | None = None
    reviews: list[FeedbackReview] = Field(default_factory=list)
