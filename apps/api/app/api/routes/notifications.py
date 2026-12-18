"""
In-app notification routes for the signed-in user (user-scoped client, RLS applies).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.deps import get_current_user
from app.core.security import AuthenticatedUser

router = APIRouter(prefix="/me/notifications", tags=["notifications"])


class NotificationResponse(BaseModel):
    id: str
    kind: str
    event: str
    link: str | None = None
    read: bool
    created_at: datetime | str


def _row(r: dict) -> NotificationResponse:
    return NotificationResponse(
        id=str(r["id"]),
        kind=r.get("kind") or "system",
        event=r["event"],
        link=r.get("link"),
        read=r.get("read_at") is not None,
        created_at=r["created_at"],
    )


@router.get("", response_model=list[NotificationResponse])
async def list_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> list[NotificationResponse]:
    rows = await user_client.select(
        "notifications",
        {
            "user_id": f"eq.{user.user_id}",
            "select": "*",
            "order": "created_at.desc",
            "limit": str(limit),
        },
    )
    return [_row(r) for r in rows]


@router.post("/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    notification_id: uuid.UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    rows = await user_client.update(
        "notifications",
        {"read_at": datetime.now(timezone.utc).isoformat()},
        params={"id": f"eq.{notification_id}", "user_id": f"eq.{user.user_id}"},
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def mark_all_read(
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
) -> None:
    await user_client.update(
        "notifications",
        {"read_at": datetime.now(timezone.utc).isoformat()},
        params={"user_id": f"eq.{user.user_id}", "read_at": "is.null"},
        return_representation=False,
    )
