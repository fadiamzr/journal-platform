"""
Current user profile endpoint.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.clients.supabase_admin import SupabaseAdminClient, get_supabase_admin
from app.clients.supabase_user import SupabaseUserClient, get_user_client
from app.core.deps import get_current_user
from app.core.security import AuthenticatedUser
from app.schemas.admin import ProfileUpdate

router = APIRouter(tags=["me"])


@router.get("/me", summary="Current user details")
async def me(
    user: AuthenticatedUser = Depends(get_current_user),
    admin: SupabaseAdminClient = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """
    Returns authenticated user information decoded from the verified JWT,
    combined with database user profile data if available.
    """
    profile = await admin.get_profile(user.user_id)

    return {
        "user_id": user.user_id,
        "email": user.email,
        "user_role": user.user_role.value if user.user_role else None,
        "profile": profile,
    }


@router.patch("/me/profile", summary="Update own profile")
async def update_my_profile(
    body: ProfileUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    user_client: SupabaseUserClient = Depends(get_user_client),
    admin: SupabaseAdminClient = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Own row only (RLS + column grants: name, affiliation, ORCID, locale, preferences)."""
    data = body.model_dump(exclude_none=True)
    for key in ("full_name", "affiliation", "orcid"):
        if key in data:
            data[key] = data[key].strip() or None
    if data.get("full_name") is None and "full_name" in data:
        raise HTTPException(status_code=422, detail="Name cannot be empty")
    if data:
        rows = await user_client.update(
            "user_profiles", data, params={"id": f"eq.{user.user_id}"}
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Profile not found")
    return {
        "user_id": user.user_id,
        "email": user.email,
        "user_role": user.user_role.value if user.user_role else None,
        "profile": await admin.get_profile(user.user_id),
    }
