"""
Editorial pipeline computations (pure functions, no I/O).

Input rows come straight from PostgREST (submissions, submission_versions,
reviewer_assignments, submission_status_history, extension requests, conflict reports).
"""

from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

ACTIVE_ASSIGNMENT = ("invited", "accepted")
ALL_STATUSES = (
    "draft",
    "submitted",
    "in_review",
    "revisions_requested",
    "accepted",
    "rejected",
    "published",
)


def parse_ts(value: Any) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def days_since(value: Any, now: datetime) -> int:
    dt = parse_ts(value)
    return max(0, (now - dt).days) if dt else 0


def group_by(rows: list[dict[str, Any]], key: str) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        out[str(r[key])].append(r)
    return out


def enrich(
    sub: dict[str, Any],
    versions: list[dict[str, Any]],
    assignments: list[dict[str, Any]],
    history: list[dict[str, Any]],
    caller_id: str,
    now: datetime,
) -> dict[str, Any]:
    """Per-submission pipeline facts for the current round."""
    rnd = sub.get("current_round", 1)
    current_v = next((v for v in versions if v.get("round") == rnd), None) or {}
    current_a = [a for a in assignments if a.get("round") == rnd]
    active = [a for a in current_a if a["status"] in ACTIVE_ASSIGNMENT]
    completed = [a for a in current_a if a["status"] == "completed"]
    last_change = max(
        (h.get("changed_at") for h in history if h.get("changed_at")),
        default=sub.get("updated_at") or sub.get("created_at"),
        key=lambda v: parse_ts(v) or datetime.min.replace(tzinfo=timezone.utc),
    )
    overdue = any(
        (due := parse_ts(a.get("due_at"))) is not None and due < now for a in active
    )
    return {
        "has_blind_copy": bool(current_v.get("anonymized_path")),
        "blind_copy_verified": bool(current_v.get("anonymized_verified_at")),
        "assignment_count": len(active) + len(completed),
        "completed_review_count": len(completed),
        "pending_review_count": len(active),
        "days_in_current_status": days_since(last_change, now),
        "is_overdue": overdue,
        "is_own_submission": str(sub.get("author_id")) == caller_id,
    }


def awaiting_decision(sub: dict[str, Any], facts: dict[str, Any], required: int) -> bool:
    if sub["status"] != "in_review":
        return False
    done = facts["completed_review_count"]
    return done >= required or (done > 0 and facts["pending_review_count"] == 0)


def dashboard_stats(
    items: list[tuple[dict[str, Any], dict[str, Any]]], required: int
) -> dict[str, Any]:
    by_status = {s: 0 for s in ALL_STATUSES}
    for sub, _ in items:
        by_status[sub["status"]] = by_status.get(sub["status"], 0) + 1
    durations = []
    for sub, _ in items:
        start, end = parse_ts(sub.get("submitted_at") or sub.get("created_at")), parse_ts(
            sub.get("decided_at")
        )
        if start and end and sub["status"] in (
            "accepted", "rejected", "revisions_requested", "published"
        ):
            durations.append(max(0.0, (end - start).total_seconds() / 86400))
    return {
        "total_submissions": len(items),
        "awaiting_blind_copy": sum(
            1 for s, f in items if s["status"] == "submitted" and not f["blind_copy_verified"]
        ),
        "ready_to_start_review": sum(
            1 for s, f in items if s["status"] == "submitted" and f["blind_copy_verified"]
        ),
        "in_review": by_status["in_review"],
        "awaiting_decision": sum(1 for s, f in items if awaiting_decision(s, f, required)),
        "accepted": by_status["accepted"],
        "revisions_requested": by_status["revisions_requested"],
        "median_days_to_decision": round(statistics.median(durations), 1) if durations else 0,
        "by_status": by_status,
    }


def _urgency(days: int, high: int, medium: int) -> str:
    return "high" if days >= high else "medium" if days >= medium else "low"


def attention_items(
    items: list[tuple[dict[str, Any], dict[str, Any]]],
    required: int,
    pending_extensions: dict[str, int],
    recusals: dict[str, int],
) -> list[dict[str, Any]]:
    """
    Actionable items for editors. `reason` is a stable key the web app translates.
    Submissions authored by the caller are skipped (conflict of interest).
    """
    out: list[dict[str, Any]] = []

    def add(sub: dict[str, Any], reason: str, days: int, urgency: str) -> None:
        out.append(
            {
                "submission_id": str(sub["id"]),
                "title": sub.get("title") or {},
                "status": sub["status"],
                "days_waiting": days,
                "reason": reason,
                "urgency": urgency,
            }
        )

    for sub, f in items:
        if f["is_own_submission"]:
            continue
        days = f["days_in_current_status"]
        sid = str(sub["id"])
        if sub["status"] == "submitted":
            if f["has_blind_copy"] and not f["blind_copy_verified"]:
                add(sub, "blind_copy_unverified", days, _urgency(days, 7, 3))
            elif f["blind_copy_verified"]:
                add(sub, "ready_to_start_review", days, _urgency(days, 7, 3))
        elif sub["status"] == "in_review":
            if f["assignment_count"] == 0:
                add(sub, "no_reviewers", days, "high" if days >= 3 else "medium")
            if f["is_overdue"]:
                add(sub, "review_overdue", days, "high")
            if awaiting_decision(sub, f, required):
                add(sub, "decision_pending", days, _urgency(days, 7, 0))
            if pending_extensions.get(sid):
                add(sub, "extension_requested", days, "medium")
            if recusals.get(sid) and f["pending_review_count"] + f[
                "completed_review_count"
            ] < required:
                add(sub, "reviewer_recused", days, "medium")
        elif sub["status"] == "accepted" and not sub.get("issue_id"):
            add(sub, "accepted_unscheduled", days, "low")

    rank = {"high": 0, "medium": 1, "low": 2}
    out.sort(key=lambda i: (rank[i["urgency"]], -i["days_waiting"]))
    return out
