"""Schemas for issues, the issue builder, publishing and the public catalog (Package 3)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.submissions import AuthorResponse


class ArticleOut(BaseModel):
    id: str
    issue_id: str | None = None
    status: str | None = None
    doi: str | None = None
    title: dict[str, str] = Field(default_factory=dict)
    abstract: dict[str, str] = Field(default_factory=dict)
    keywords: dict[str, list[str]] = Field(default_factory=dict)
    manuscript_language: str = "en"
    authors: list[AuthorResponse] = Field(default_factory=list)
    published_at: datetime | str | None = None
    volume: int | None = None
    number: int | None = None
    year: int | None = None
    order: int | None = None
    pdf_url: str | None = None


class IssueOut(BaseModel):
    id: str
    volume: int
    number: int
    year: int
    title: dict[str, str] = Field(default_factory=dict)
    status: Literal["draft", "published"]
    published_at: datetime | str | None = None
    article_count: int = 0
    articles: list[ArticleOut] = Field(default_factory=list)


class CreateIssueRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    volume: int = Field(ge=1, le=10000)
    number: int = Field(ge=1, le=1000)
    year: int = Field(ge=1900, le=2200)
    title: dict[str, str] | None = None


class AddArticleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    submission_id: str = Field(min_length=36, max_length=36)


class ReorderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    submission_ids: list[str] = Field(max_length=500)


class ArticleMetadataRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    doi: str | None = Field(default=None, max_length=200)


class ChecklistItemOut(BaseModel):
    id: str
    status: Literal["ok", "warning", "error"]
    detail: str | None = None
