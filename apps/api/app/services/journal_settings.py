"""
Journal settings (public.journal_settings key/value rows) with safe defaults.
"""

from __future__ import annotations

import logging
from typing import Any

from app.clients.supabase_user import SupabaseUserClient

logger = logging.getLogger(__name__)

DEFAULTS: dict[str, Any] = {
    "journal_name": "",
    "issn_print": "",
    "issn_online": "",
    "publisher_name": "",
    "contact_email": "",
    "allow_open_submissions": True,
    "default_round_duration_days": 21,
    "required_reviews_per_round": 2,
    "doi_prefix": "",
}


async def load_settings(rest: SupabaseUserClient) -> dict[str, Any]:
    """Stored values merged over DEFAULTS; unknown keys ignored; errors fall back to defaults."""
    values = dict(DEFAULTS)
    try:
        rows = await rest.select("journal_settings", {"select": "key,value"})
    except Exception as exc:
        logger.warning("journal settings unavailable, using defaults: %s", type(exc).__name__)
        return values
    for r in rows:
        if r.get("key") in DEFAULTS and r.get("value") is not None:
            values[r["key"]] = r["value"]
    return values
