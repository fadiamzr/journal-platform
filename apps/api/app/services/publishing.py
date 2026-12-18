"""Shared helpers for issue/article payloads (editor builder and public catalog)."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.clients.supabase_user import SupabaseUserClient
from app.core.config import Settings
from app.schemas.issues import ArticleOut
from app.schemas.submissions import AuthorResponse


def public_pdf_url(settings: Settings, path: str | None) -> str | None:
    if not path:
        return None
    return f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/public/published/{path}"


def author_list(rows: list[dict[str, Any]], include_email: bool) -> list[AuthorResponse]:
    out = []
    for a in sorted(rows, key=lambda r: r.get("position", 0)):
        raw = a.get("affiliation") or ""
        out.append(
            AuthorResponse(
                position=a.get("position", 0),
                full_name=a.get("full_name") or "",
                affiliations=[x.strip() for x in raw.split(";") if x.strip()],
                email=a.get("email") if include_email else None,
                orcid=a.get("orcid"),
                is_corresponding=a.get("is_corresponding", False),
            )
        )
    return out


async def authors_by_submission(
    rest: SupabaseUserClient, submission_ids: list[str], table: str = "submission_authors"
) -> dict[str, list[dict[str, Any]]]:
    if not submission_ids:
        return {}
    rows = await rest.select(
        table, {"submission_id": f"in.({','.join(submission_ids)})", "select": "*"}
    )
    out: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        out[str(r["submission_id"])].append(r)
    return out


def article_out(
    a: dict[str, Any],
    issue: dict[str, Any] | None,
    authors: list[dict[str, Any]],
    settings: Settings,
    include_status: bool = False,
) -> ArticleOut:
    pdf_path = a.get("pdf_path") or a.get("published_pdf_path")
    return ArticleOut(
        id=str(a["id"]),
        issue_id=str(a["issue_id"]) if a.get("issue_id") else None,
        status=a.get("status") if include_status else None,
        doi=a.get("doi"),
        title=a.get("title") or {},
        abstract=a.get("abstract") or {},
        keywords=a.get("keywords") or {},
        manuscript_language=a.get("manuscript_language") or "en",
        authors=author_list(authors, include_email=include_status),
        published_at=a.get("published_at"),
        volume=a.get("volume") or (issue or {}).get("volume"),
        number=a.get("number") or (issue or {}).get("number"),
        year=a.get("year") or (issue or {}).get("year"),
        order=a.get("article_order"),
        pdf_url=public_pdf_url(settings, pdf_path),
    )
