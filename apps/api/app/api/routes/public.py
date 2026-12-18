"""
Public catalog (Package 3): published issues and articles, search. No authentication.
Reads only the published_* security views through the anonymous client.
Author emails are never returned publicly.
"""

from __future__ import annotations

import unicodedata
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.clients.supabase_user import AnonRestClient, get_anon_client
from app.core.config import Settings, get_settings
from app.schemas.issues import ArticleOut, IssueOut
from app.services.publishing import article_out, authors_by_submission

router = APIRouter(prefix="/public", tags=["public"])


def _fold(text: str) -> str:
    """Case- and accent-insensitive form (Arabic letters are kept)."""
    norm = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in norm if not unicodedata.combining(c))


async def _articles(
    anon: AnonRestClient, settings: Settings, params: dict[str, Any]
) -> list[ArticleOut]:
    rows = await anon.select("published_articles", {"select": "*", **params})
    authors = await authors_by_submission(
        anon, [str(r["id"]) for r in rows], table="published_article_authors"
    )
    return [article_out(r, None, authors.get(str(r["id"]), []), settings) for r in rows]


@router.get("/issues", response_model=list[IssueOut])
async def list_published_issues(
    anon: AnonRestClient = Depends(get_anon_client),
) -> list[IssueOut]:
    issues = await anon.select(
        "published_issues", {"select": "*", "order": "year.desc,volume.desc,number.desc"}
    )
    counts: dict[str, int] = {}
    for a in await anon.select("published_articles", {"select": "issue_id"}):
        counts[str(a["issue_id"])] = counts.get(str(a["issue_id"]), 0) + 1
    return [
        IssueOut(
            id=str(i["id"]), volume=i["volume"], number=i["number"], year=i["year"],
            title=i.get("title") or {}, status="published", published_at=i.get("published_at"),
            article_count=counts.get(str(i["id"]), 0),
        )
        for i in issues
    ]


@router.get("/issues/{issue_id}", response_model=IssueOut)
async def get_published_issue(
    issue_id: uuid.UUID,
    anon: AnonRestClient = Depends(get_anon_client),
    settings: Settings = Depends(get_settings),
) -> IssueOut:
    rows = await anon.select("published_issues", {"id": f"eq.{issue_id}", "select": "*"})
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
    i = rows[0]
    arts = await _articles(
        anon, settings, {"issue_id": f"eq.{issue_id}", "order": "article_order.asc.nullslast"}
    )
    return IssueOut(
        id=str(i["id"]), volume=i["volume"], number=i["number"], year=i["year"],
        title=i.get("title") or {}, status="published", published_at=i.get("published_at"),
        article_count=len(arts), articles=arts,
    )


@router.get("/articles", response_model=list[ArticleOut])
async def list_published_articles(
    issue_id: uuid.UUID | None = Query(default=None),
    year: int | None = Query(default=None, ge=1900, le=2200),
    language: str | None = Query(default=None, pattern="^(en|fr|ar)$"),
    q: str | None = Query(default=None, max_length=200),
    anon: AnonRestClient = Depends(get_anon_client),
    settings: Settings = Depends(get_settings),
) -> list[ArticleOut]:
    params: dict[str, Any] = {"order": "published_at.desc"}
    if issue_id:
        params["issue_id"] = f"eq.{issue_id}"
    if year:
        params["year"] = f"eq.{year}"
    if language:
        params["manuscript_language"] = f"eq.{language}"
    arts = await _articles(anon, settings, params)
    needle = _fold((q or "").strip())
    if not needle:
        return arts

    def hay(a: ArticleOut) -> str:
        parts = [*a.title.values(), *a.abstract.values(), a.doi or ""]
        parts += [k for kws in a.keywords.values() for k in kws]
        parts += [au.full_name for au in a.authors]
        return _fold(" ".join(parts))

    terms = needle.split()
    return [a for a in arts if all(t in hay(a) for t in terms)]


@router.get("/articles/{article_id}", response_model=ArticleOut)
async def get_published_article(
    article_id: uuid.UUID,
    anon: AnonRestClient = Depends(get_anon_client),
    settings: Settings = Depends(get_settings),
) -> ArticleOut:
    arts = await _articles(anon, settings, {"id": f"eq.{article_id}"})
    if not arts:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article not found")
    return arts[0]
