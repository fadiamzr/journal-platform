"""Package 4: administration, settings, templates, audit, own profile."""

from __future__ import annotations

from fastapi import HTTPException

ADMIN = "a0000000-0000-0000-0000-0000000000aa"
USER = "a0000000-0000-0000-0000-000000000001"
ED = "a0000000-0000-0000-0000-000000000002"


def set_role_rpc(db, uid, params):
    if db.role_of(uid) != "admin":
        raise HTTPException(status_code=403, detail="forbidden: insufficient permissions")
    p = db.get("user_profiles", params["target_id"])
    if not p:
        raise HTTPException(status_code=404, detail="not found")
    p["role"] = params["new_role"]


def seed(db):
    db.rpc_handlers["admin_set_user_role"] = set_role_rpc
    db.add("user_profiles", id=ADMIN, full_name="Ada Admin", role="admin", email="ad@x.test",
           created_at="2026-01-01T00:00:00+00:00")
    db.add("user_profiles", id=USER, full_name="Uma User", role="author", email="u@x.test")
    db.add("user_profiles", id=ED, full_name="Ed", role="editor", email="e@x.test")
    db.add("submissions", id="s0000000-0000-0000-0000-000000000001", author_id=USER,
           status="published", manuscript_language="en")
    db.add("submissions", id="s0000000-0000-0000-0000-000000000002", author_id=USER,
           status="draft", manuscript_language="en")
    db.add("issues", volume=1, number=1, year=2026, status="published")


async def test_admin_only(wired):
    client, db, _, auth = wired
    seed(db)
    for path in ("/admin/stats", "/admin/users", "/admin/settings", "/admin/audit-log",
                 "/admin/email-templates"):
        assert (await client.get(path, headers=auth(ED))).status_code == 403


async def test_stats_and_users(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/admin/stats", headers=auth(ADMIN))
    s = r.json()
    assert s["total_users"] == 3 and s["total_submissions"] == 1
    assert s["total_articles"] == 1 and s["total_issues"] == 1
    r = await client.get("/admin/users", headers=auth(ADMIN))
    users = {u["id"]: u for u in r.json()}
    assert users[USER]["email"] == "u@x.test" and users[USER]["status"] == "active"


async def test_role_change_audited_and_not_self(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.put(f"/admin/users/{ADMIN}/role", json={"role": "author"},
                         headers=auth(ADMIN))
    assert r.status_code == 409
    r = await client.put(f"/admin/users/{USER}/role", json={"role": "superuser"},
                         headers=auth(ADMIN))
    assert r.status_code == 422
    r = await client.put(f"/admin/users/{USER}/role", json={"role": "editor"},
                         headers=auth(ADMIN))
    assert r.status_code == 200 and r.json()["role"] == "editor"
    assert db.tables["audit_log"][0]["action"] == "user.role_changed"
    assert db.tables["notifications"][0]["event"] == "role_changed"
    r = await client.get("/admin/audit-log?action=user.role_changed", headers=auth(ADMIN))
    assert r.json()[0]["actor_name"] == "Ada Admin"


async def test_invite_and_deactivate(wired):
    client, db, admin, auth = wired
    seed(db)
    r = await client.post("/admin/users/invite",
                          json={"email": "New@X.test", "full_name": "Nia New", "role": "editor"},
                          headers=auth(ADMIN))
    assert r.status_code == 201, r.text
    assert admin.invites[0]["email"] == "new@x.test"
    assert db.get("user_profiles", r.json()["id"])["role"] == "editor"
    r = await client.post("/admin/users/invite", json={"email": "bad", "full_name": "x"},
                          headers=auth(ADMIN))
    assert r.status_code == 422

    r = await client.put(f"/admin/users/{ADMIN}/status", json={"active": False},
                         headers=auth(ADMIN))
    assert r.status_code == 409
    r = await client.put(f"/admin/users/{USER}/status", json={"active": False},
                         headers=auth(ADMIN))
    assert r.status_code == 204
    assert admin.bans[USER] is True and db.get("user_profiles", USER)["is_active"] is False
    r = await client.get("/admin/users", headers=auth(ADMIN))
    assert {u["id"]: u["status"] for u in r.json()}[USER] == "deactivated"
    r = await client.get(f"/admin/users/{USER}/activity", headers=auth(ADMIN))
    assert r.json()["submissions"] == 1


async def test_settings_roundtrip(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/admin/settings", headers=auth(ADMIN))
    assert r.json()["required_reviews_per_round"] == 2
    r = await client.put("/admin/settings",
                         json={"journal_name": " Journal X ", "required_reviews_per_round": 3},
                         headers=auth(ADMIN))
    assert r.json()["journal_name"] == "Journal X" and r.json()["required_reviews_per_round"] == 3
    r = await client.put("/admin/settings", json={"required_reviews_per_round": 3},
                         headers=auth(ADMIN))
    assert len(db.tables["journal_settings"]) == 2  # updated, not duplicated
    r = await client.put("/admin/settings", json={"bogus": 1}, headers=auth(ADMIN))
    assert r.status_code == 422


async def test_email_templates(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/admin/email-templates", headers=auth(ADMIN))
    keys = [t["key"] for t in r.json()]
    assert "reviewer_invited" in keys
    r = await client.put("/admin/email-templates/reviewer_invited",
                         json={"subject": "Please review"}, headers=auth(ADMIN))
    assert r.json()["subject"] == "Please review" and "{due_date}" in r.json()["body"]
    r = await client.put("/admin/email-templates/nope", json={"subject": "x"},
                         headers=auth(ADMIN))
    assert r.status_code == 404


async def test_own_profile_update(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.patch("/me/profile",
                           json={"affiliation": "Uni Oran", "orcid": "0000-0002-1825-0097",
                                 "notification_preferences": {"reviews": False}},
                           headers=auth(USER))
    assert r.status_code == 200
    p = db.get("user_profiles", USER)
    assert p["affiliation"] == "Uni Oran" and p["notification_preferences"] == {"reviews": False}
    r = await client.patch("/me/profile", json={"orcid": "123"}, headers=auth(USER))
    assert r.status_code == 422
    r = await client.patch("/me/profile", json={"role": "admin"}, headers=auth(USER))
    assert r.status_code == 422
