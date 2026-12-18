"""Schemas for administration and the user's own profile (Package 4)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

RoleName = Literal["author", "reviewer", "editor", "admin"]
EMAIL_PATTERN = r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$"


class AdminStats(BaseModel):
    total_users: int
    total_submissions: int
    total_articles: int
    total_issues: int
    users_this_month: int
    submissions_this_month: int


class AdminUser(BaseModel):
    id: str
    full_name: str
    email: str | None = None
    role: str | None = None
    preferred_locale: str = "en"
    affiliation: str | None = None
    orcid: str | None = None
    status: Literal["active", "deactivated"] = "active"
    last_active_at: datetime | str | None = None
    email_confirmed: bool = False
    created_at: datetime | str | None = None


class SetRoleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: RoleName


class InviteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(max_length=320, pattern=EMAIL_PATTERN)
    full_name: str = Field(min_length=1, max_length=200)
    role: RoleName = "author"


class StatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    active: bool


class UserActivityOut(BaseModel):
    user_id: str
    submissions: int
    reviews: int
    last_seen: datetime | str | None = None


class SettingsOut(BaseModel):
    journal_name: str = ""
    issn_print: str = ""
    issn_online: str = ""
    publisher_name: str = ""
    contact_email: str = ""
    allow_open_submissions: bool = True
    default_round_duration_days: int = 21
    required_reviews_per_round: int = 2
    doi_prefix: str = ""


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    journal_name: str | None = Field(default=None, max_length=300)
    issn_print: str | None = Field(default=None, max_length=20)
    issn_online: str | None = Field(default=None, max_length=20)
    publisher_name: str | None = Field(default=None, max_length=300)
    contact_email: str | None = Field(default=None, max_length=320, pattern=r"^$|" + EMAIL_PATTERN)
    allow_open_submissions: bool | None = None
    default_round_duration_days: int | None = Field(default=None, ge=1, le=365)
    required_reviews_per_round: int | None = Field(default=None, ge=1, le=10)
    doi_prefix: str | None = Field(default=None, max_length=50)


class EmailTemplateOut(BaseModel):
    key: str
    subject: str
    body: str
    merge_fields: list[str] = Field(default_factory=list)
    updated_at: datetime | str | None = None


class EmailTemplateUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: str | None = Field(default=None, min_length=1, max_length=300)
    body: str | None = Field(default=None, min_length=1, max_length=20000)


class AuditEntryOut(BaseModel):
    id: str
    at: datetime | str
    actor_id: str | None = None
    actor_name: str = ""
    action: str
    target_type: str | None = None
    target_id: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    affiliation: str | None = Field(default=None, max_length=500)
    orcid: str | None = Field(default=None, pattern=r"^(\d{4}-\d{4}-\d{4}-\d{3}[\dX])?$")
    preferred_locale: Literal["en", "fr", "ar"] | None = None
    notification_preferences: dict[str, bool] | None = None
