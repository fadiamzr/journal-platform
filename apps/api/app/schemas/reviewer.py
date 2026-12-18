"""
Pydantic schemas for the reviewer workspace (Package 1).
Double-blind: no schema here may carry author identity, author_id or storage paths.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Recommendation = Literal["accept", "minor_revisions", "major_revisions", "reject"]


class ReviewerAssignmentView(BaseModel):
    """Blind view of one assignment. Never carries author data or raw paths."""

    assignment_id: str
    submission_id: str
    round: int
    assignment_status: str
    due_at: datetime | str | None = None
    manuscript_language: str
    title: dict[str, str] = Field(default_factory=dict)
    abstract: dict[str, str] = Field(default_factory=dict)
    keywords: dict[str, list[str]] = Field(default_factory=dict)
    blind_copy_available: bool = False


class RespondRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    accept: bool
    decline_reason: str | None = Field(default=None, max_length=2000)


class AssignmentResponse(BaseModel):
    id: str
    submission_id: str
    round: int
    status: str
    due_at: datetime | str | None = None
    invited_at: datetime | str | None = None


class ReviewScores(BaseModel):
    model_config = ConfigDict(extra="forbid")

    originality: int | None = Field(default=None, ge=1, le=5)
    methodology: int | None = Field(default=None, ge=1, le=5)
    clarity: int | None = Field(default=None, ge=1, le=5)
    significance: int | None = Field(default=None, ge=1, le=5)
    relevance: int | None = Field(default=None, ge=1, le=5)


class ReviewDraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scores: ReviewScores = Field(default_factory=ReviewScores)
    recommendation: Recommendation | None = None
    comments_to_author: str | None = Field(default=None, max_length=50000)
    confidential_comments_to_editor: str | None = Field(default=None, max_length=50000)


class CompleteScores(BaseModel):
    model_config = ConfigDict(extra="forbid")

    originality: int = Field(ge=1, le=5)
    methodology: int = Field(ge=1, le=5)
    clarity: int = Field(ge=1, le=5)
    significance: int = Field(ge=1, le=5)
    relevance: int = Field(ge=1, le=5)


class ReviewSubmitRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scores: CompleteScores
    recommendation: Recommendation
    comments_to_author: str = Field(min_length=1, max_length=50000)
    confidential_comments_to_editor: str = Field(default="", max_length=50000)


class ReviewResponse(BaseModel):
    assignment_id: str
    scores: ReviewScores
    recommendation: Recommendation | None = None
    comments_to_author: str = ""
    confidential_comments_to_editor: str = ""
    submitted_at: datetime | str | None = None
    is_draft: bool = True


class ExtensionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    proposed_date: datetime
    reason: str = Field(min_length=1, max_length=2000)


class ExtensionResponse(BaseModel):
    id: str
    assignment_id: str
    proposed_date: datetime | str
    reason: str
    status: str
    requested_at: datetime | str


class ConflictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1, max_length=2000)


class ConflictResponse(BaseModel):
    assignment_id: str
    reason: str
    reported_at: datetime | str
