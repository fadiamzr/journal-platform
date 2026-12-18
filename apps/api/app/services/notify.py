"""
In-app notification helpers. Writes rows to public.notifications with the admin client.

Notifications are best-effort: a failure is logged and never fails the request.
Rows carry an event key (translated by the web app), never free text, so no
identities or confidential content can leak through them.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable
from typing import Literal

from app.clients.supabase_user import SupabaseUserClient

logger = logging.getLogger(__name__)

Kind = Literal["submission", "review", "system"]

EVENT_KINDS: dict[str, Kind] = {
    "invitation_accepted": "review",
    "invitation_declined": "review",
    "review_submitted": "review",
    "extension_requested": "review",
    "reviewer_conflict": "review",
    "review_invited": "review",
    "review_reminder": "review",
    "due_date_changed": "review",
    "assignment_removed": "review",
    "submission_received": "submission",
    "review_started": "submission",
    "decision_made": "submission",
    "blind_copy_returned": "submission",
    "article_published": "submission",
    "role_changed": "system",
}


async def notify_users(
    rest: SupabaseUserClient,
    user_ids: Iterable[str],
    event: str,
    link: str | None = None,
    exclude_user_id: str | None = None,
) -> int:
    """Insert one notification per distinct user. Returns rows written (0 on failure)."""
    ids = sorted({str(u) for u in user_ids if u and str(u) != exclude_user_id})
    if not ids:
        return 0
    kind = EVENT_KINDS.get(event, "system")
    rows = [{"user_id": uid, "kind": kind, "event": event, "link": link} for uid in ids]
    try:
        await rest.insert("notifications", rows, return_representation=False)
        return len(rows)
    except Exception as exc:  # best-effort
        logger.warning("notification '%s' not written: %s", event, type(exc).__name__)
        return 0


async def notify_editors(
    rest: SupabaseUserClient,
    event: str,
    link: str | None = None,
    exclude_user_id: str | None = None,
) -> int:
    """Notify every editor and admin."""
    try:
        rows = await rest.select(
            "user_profiles", {"role": "in.(editor,admin)", "select": "id"}
        )
    except Exception as exc:
        logger.warning("editor lookup for notification failed: %s", type(exc).__name__)
        return 0
    return await notify_users(
        rest, [r["id"] for r in rows], event, link=link, exclude_user_id=exclude_user_id
    )
