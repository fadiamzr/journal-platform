"""Append-only audit trail (public.audit_log). Best-effort: never fails the request."""

from __future__ import annotations

import logging
from typing import Any

from app.clients.supabase_user import SupabaseUserClient

logger = logging.getLogger(__name__)


async def record(
    rest: SupabaseUserClient,
    actor_id: str | None,
    action: str,
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    try:
        await rest.insert(
            "audit_log",
            {
                "actor_id": actor_id,
                "action": action,
                "target_type": target_type,
                "target_id": target_id,
                "details": details or {},
            },
            return_representation=False,
        )
    except Exception as exc:
        logger.warning("audit '%s' not written: %s", action, type(exc).__name__)
