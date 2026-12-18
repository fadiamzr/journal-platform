"""
Issue builder & publishing (Package 3). Editors/admins only.

Reads and writes go through the user-scoped client (editor RLS, editorial-column guard,
COI guard). Publication is the atomic SQL function public.publish_issue(), called with
the editor's JWT; final PDFs are copied to the public bucket only AFTER publication so
an unpublished manuscript is never public.
"""

from __future__ import annotations

import logging
import re
import uuid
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
from app.core.deps import Role, require_roles
from app.core.security import AuthenticatedUser
from app.schemas.issues import (
    AddArticleRequest,
    ArticleMetadataRequest,
    ChecklistItemOut,
    CreateIssueRequest,
    IssueOut,
    ReorderRequest,
)
from app.services.audit import record
from app.services.metadata import ALLOWED_LOCALES
from app.services.notify import notify_users
from app.services.publishing import article_out, authors_by_submission

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/editor/issues", tags=["issues"])
editor_only = require_roles(Role.EDITOR, Role.ADMIN)

DOI_RE = re.compile(r"^10\.\d{4,9}/\S{1,180}$")


def _clean_title(title: dict[str, str] | None) -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in (title or {}).items():
        if k not in ALLOWED_LOCALES:
            raise HTTPException(status_code=422, detail=f"Unsupported title language '{k}'")
        if isinstance(v, str) and v.strip():
            out[k] = v.strip()[:500]
    return out


async def _issue(user_client: SupabaseUserClient, issue_id: str) -> dict[str, Any]:
    rows = await user_client.select("issues", {"id": f"eq.{issue_id}", "select": "*"})
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue not found")
    return rows[0]


def _require_draft(issue: dict[str, Any]) -> None:
    if issue["status"] != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="A published issue cannot be changed"
        )


async def _articles(user_client: SupabaseUserClient, issue_id: str) -> list[dict[str, Any]]:
    return await user_client.select(
        "submissions",
        {"issue_id": f"eq.{issue_id}", "select": "*", "order": "article_order.asc.nullslast"},
    )


def _coi(articles: list[dict[str, Any]], user: AuthenticatedUser) -> bool:
    return any(str(a["author_id"]) == user.user_id for a in articles)


async def _issue_out(
    user_client: SupabaseUserClient,
    admin_rest: AdminRestClient,
    settings: Settings,
    issue: dict[str, Any],
    articles: list[dict[str, Any]],
) -> IssueOut:
    authors = await authors_by_submission(admin_rest, [str(a["id"]) for a in articles])
    return IssueOut(
        id=str(issue["id"]),
        volume=issue["volume"],
        number=issue["number"],
        year=issue["year"],
        title=issue.get("title") or {},
        status=issue["status"],
        published_at=issue.get("published_at"),
        article_count=len(articles),
        articles=[
            article_out(a, issue, authors.get(str(a["id"]), []), settings, include_status=True)
            for a in articles
        ],
    )


@router.get("", response_model=list[IssueOut])
async def list_issues(
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
    settings: Settings = Depends(get_settings),
) -> list[IssueOut]:
    issues = await user_client.select(
        "issues", {"select": "*", "order": "year.desc,volume.desc,number.desc"}
    )
    subs = await user_client.select(
        "submissions",
        {"issue_id": "not.is.null", "select": "*", "order": "article_order.asc.nullslast"},
    )
    authors = await authors_by_submission(admin_rest, [str(s["id"]) for s in subs])
    out = []
    for i in issues:
        arts = [s for s in subs if str(s.get("issue_id")) == str(i["id"])]
        out.append(
            IssueOut(
                id=str(i["id"]),
                volume=i["volume"],
                number=i["number"],
                year=i["year"],
                title=i.get("title") or {},
                status=i["status"],
                published_at=i.get("published_at"),
                article_count=len(arts),
                articles=[
                    article_out(a, i, authors.get(str(a["id"]), []), settings,
                                include_status=True)
                    for a in arts
                ],
            )
        )
    return out


@router.get("/{issue_id}", response_model=IssueOut)
async def get_issue(
    issue_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
    settings: Settings = Depends(get_settings),
) -> IssueOut:
    issue = await _issue(user_client, str(issue_id))
    return await _issue_out(
        user_client, admin_rest, settings, issue, await _articles(user_client, str(issue_id))
    )


@router.post("", response_model=IssueOut, status_code=status.HTTP_201_CREATED)
async def create_issue(
    body: CreateIssueRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> IssueOut:
    rows = await user_client.insert(
        "issues",
        {
            "volume": body.volume,
            "number": body.number,
            "year": body.year,
            "title": _clean_title(body.title) or None,
            "status": "draft",
        },
    )
    i = rows[0]
    return IssueOut(
        id=str(i["id"]), volume=i["volume"], number=i["number"], year=i["year"],
        title=i.get("title") or {}, status=i["status"], published_at=i.get("published_at"),
    )


@router.post("/{issue_id}/articles", status_code=status.HTTP_204_NO_CONTENT)
async def add_article(
    issue_id: uuid.UUID,
    body: AddArticleRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
) -> None:
    iid = str(issue_id)
    _require_draft(await _issue(user_client, iid))
    sub = await admin_client.get_submission(body.submission_id)
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")
    if str(sub["author_id"]) == user.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="conflict of interest: editor cannot schedule their own submission",
        )
    if sub["status"] != "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Only accepted submissions can be added"
        )
    if sub.get("issue_id") and str(sub["issue_id"]) != iid:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Submission is already in another issue"
        )
    current = await _articles(user_client, iid)
    next_order = max((a.get("article_order") or 0 for a in current), default=0) + 1
    await user_client.update(
        "submissions",
        {"issue_id": iid, "article_order": next_order},
        params={"id": f"eq.{body.submission_id}", "status": "eq.accepted"},
    )


@router.delete("/{issue_id}/articles/{submission_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_article(
    issue_id: uuid.UUID,
    submission_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    iid = str(issue_id)
    _require_draft(await _issue(user_client, iid))
    articles = await _articles(user_client, iid)
    if str(submission_id) not in {str(a["id"]) for a in articles}:
        raise HTTPException(status_code=404, detail="Article is not in this issue")
    await user_client.update(
        "submissions",
        {"issue_id": None, "article_order": None},
        params={"id": f"eq.{submission_id}", "issue_id": f"eq.{iid}"},
    )
    remaining = [a for a in articles if str(a["id"]) != str(submission_id)]
    for pos, a in enumerate(remaining, start=1):
        if a.get("article_order") != pos:
            await user_client.update(
                "submissions", {"article_order": pos}, params={"id": f"eq.{a['id']}"},
                return_representation=False,
            )


@router.put("/{issue_id}/toc/reorder", status_code=status.HTTP_204_NO_CONTENT)
async def reorder(
    issue_id: uuid.UUID,
    body: ReorderRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    iid = str(issue_id)
    _require_draft(await _issue(user_client, iid))
    articles = await _articles(user_client, iid)
    if sorted(body.submission_ids) != sorted(str(a["id"]) for a in articles) or len(
        set(body.submission_ids)
    ) != len(body.submission_ids):
        raise HTTPException(
            status_code=422, detail="The new order must list every article of the issue once"
        )
    for pos, sid in enumerate(body.submission_ids, start=1):
        await user_client.update(
            "submissions", {"article_order": pos}, params={"id": f"eq.{sid}"},
            return_representation=False,
        )


@router.patch("/{issue_id}/articles/{submission_id}", status_code=status.HTTP_204_NO_CONTENT)
async def update_article_metadata(
    issue_id: uuid.UUID,
    submission_id: uuid.UUID,
    body: ArticleMetadataRequest,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    """DOI is a plain field typed by editors (no minting)."""
    iid = str(issue_id)
    _require_draft(await _issue(user_client, iid))
    doi = (body.doi or "").strip() or None
    if doi and not DOI_RE.match(doi):
        raise HTTPException(status_code=422, detail="DOI must look like 10.1234/suffix")
    rows = await user_client.update(
        "submissions",
        {"doi": doi},
        params={"id": f"eq.{submission_id}", "issue_id": f"eq.{iid}"},
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Article is not in this issue")


async def _checklist(
    user_client: SupabaseUserClient,
    admin_client: SupabaseAdminClient,
    issue: dict[str, Any],
    articles: list[dict[str, Any]],
    user: AuthenticatedUser,
) -> list[ChecklistItemOut]:
    items: list[ChecklistItemOut] = []
    items.append(ChecklistItemOut(id="has_articles", status="ok" if articles else "error"))
    not_accepted = [a for a in articles if a["status"] not in ("accepted", "published")]
    items.append(ChecklistItemOut(
        id="all_accepted", status="error" if not_accepted else "ok",
        detail=str(len(not_accepted)) if not_accepted else None,
    ))
    missing_pdf = 0
    for a in articles:
        v = await admin_client.get_version_row(str(a["id"]), a.get("current_round", 1))
        if not v or not v.get("manuscript_path"):
            missing_pdf += 1
    items.append(ChecklistItemOut(
        id="manuscripts_present", status="error" if missing_pdf else "ok",
        detail=str(missing_pdf) if missing_pdf else None,
    ))
    items.append(ChecklistItemOut(id="no_conflict", status="error" if _coi(articles, user)
                                  else "ok"))
    items.append(ChecklistItemOut(id="issue_title",
                                  status="ok" if issue.get("title") else "warning"))
    no_doi = [a for a in articles if not a.get("doi")]
    items.append(ChecklistItemOut(
        id="dois", status="warning" if no_doi else "ok",
        detail=str(len(no_doi)) if no_doi else None,
    ))
    return items


@router.get("/{issue_id}/checklist", response_model=list[ChecklistItemOut])
async def get_checklist(
    issue_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
) -> list[ChecklistItemOut]:
    issue = await _issue(user_client, str(issue_id))
    return await _checklist(
        user_client, admin_client, issue, await _articles(user_client, str(issue_id)), user
    )


@router.post("/{issue_id}/publish", response_model=IssueOut)
async def publish_issue(
    issue_id: uuid.UUID,
    user: AuthenticatedUser = Depends(editor_only),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin_client: SupabaseAdminClient = Depends(get_supabase_admin),
    admin_rest: AdminRestClient = Depends(get_admin_rest),
    settings: Settings = Depends(get_settings),
) -> IssueOut:
    """
    Publish atomically, then copy each final manuscript to the public bucket.
    Calling it again on a published issue repairs missing public PDFs.
    """
    iid = str(issue_id)
    issue = await _issue(user_client, iid)
    articles = await _articles(user_client, iid)
    if _coi(articles, user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="conflict of interest: the issue contains your own article",
        )
    if issue["status"] == "draft":
        errors = [
            c.id for c in await _checklist(user_client, admin_client, issue, articles, user)
            if c.status == "error"
        ]
        if errors:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Issue is not ready to publish: {', '.join(errors)}",
            )
        await user_client.rpc("publish_issue", {"p_issue_id": iid})
        newly_published = [str(a["author_id"]) for a in articles]
    else:
        newly_published = []

    for a in await _articles(user_client, iid):
        if a.get("published_pdf_path") or a["status"] != "published":
            continue
        rnd = a.get("current_round", 1)
        v = await admin_client.get_version_row(str(a["id"]), rnd)
        if not v or not v.get("manuscript_path"):
            logger.warning("No manuscript to publish for %s", a["id"])
            continue
        dst = f"{a['id']}/v{rnd}.pdf"
        try:
            await admin_client.copy_object("manuscripts", v["manuscript_path"], "published", dst)
        except Exception as exc:
            logger.warning("Copy to published bucket failed for %s: %s", a["id"], exc)
            continue
        await admin_rest.update(
            "submissions", {"published_pdf_path": dst}, params={"id": f"eq.{a['id']}"},
            return_representation=False,
        )

    if newly_published:
        await record(admin_rest, user.user_id, "issue.published", "issue", iid,
                     {"articles": len(newly_published)})
        await notify_users(admin_rest, newly_published, "article_published")
    logger.info("Issue %s published by %s", iid, user.user_id)
    return await _issue_out(
        user_client, admin_rest, settings, await _issue(user_client, iid),
        await _articles(user_client, iid),
    )

