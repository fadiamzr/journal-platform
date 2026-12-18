"""Package 1: reviewer workspace routes (blindness, state rules, RLS use)."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

AUTHOR = "a0000000-0000-0000-0000-000000000001"
REV = "b0000000-0000-0000-0000-000000000001"
REV2 = "b0000000-0000-0000-0000-000000000002"
EDITOR = "c0000000-0000-0000-0000-000000000001"
SUB = "d0000000-0000-0000-0000-000000000001"
A1 = "e0000000-0000-0000-0000-000000000001"
A2 = "e0000000-0000-0000-0000-000000000002"


def seed(db, a1_status="invited", verified=True, sub_status="in_review"):
    db.add("user_profiles", id=AUTHOR, full_name="Secret Author Name", role="author")
    db.add("user_profiles", id=REV, full_name="Rev One", role="author")  # any role may review
    db.add("user_profiles", id=REV2, full_name="Rev Two", role="reviewer")
    db.add("user_profiles", id=EDITOR, full_name="Ed", role="editor")
    db.add("submissions", id=SUB, author_id=AUTHOR, status=sub_status, manuscript_language="en",
           title={"en": "Blind Paper"}, abstract={"en": "Abs"}, keywords={"en": ["k"]},
           current_round=1)
    db.add("submission_authors", submission_id=SUB, position=1,
           full_name="Secret Author Name", email="secret@author.test")
    db.add("submission_versions", submission_id=SUB, round=1,
           manuscript_path=f"{AUTHOR}/{SUB}/v1.pdf", anonymized_path=f"{SUB}/v1.pdf",
           anonymized_verified_at="2026-12-01T00:00:00Z" if verified else None)
    db.add("reviewer_assignments", id=A1, submission_id=SUB, round=1, reviewer_id=REV,
           status=a1_status, invited_by=EDITOR, due_at="2027-01-10T00:00:00Z")
    db.add("reviewer_assignments", id=A2, submission_id=SUB, round=1, reviewer_id=REV2,
           status="accepted", invited_by=EDITOR, due_at="2027-01-10T00:00:00Z")


FULL = {
    "scores": {"originality": 4, "methodology": 3, "clarity": 5, "significance": 4,
               "relevance": 4},
    "recommendation": "minor_revisions",
    "comments_to_author": "Good work.",
    "confidential_comments_to_editor": "Fine.",
}


async def test_list_is_blind_and_scoped(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/reviewer/assignments", headers=auth(REV))
    assert r.status_code == 200
    body = r.json()
    assert [a["assignment_id"] for a in body] == [A1]
    text = json.dumps(body)
    for leak in ("Secret Author Name", "secret@author.test", AUTHOR, "v1.pdf", "author_id"):
        assert leak not in text
    # invited => no blind copy yet
    assert body[0]["blind_copy_available"] is False


async def test_editor_cannot_read_others_assignment_via_reviewer_routes(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.post(f"/reviewer/assignments/{A1}/respond", json={"accept": True},
                          headers=auth(EDITOR))
    assert r.status_code == 404
    r = await client.get(f"/reviewer/assignments/{A1}", headers=auth(EDITOR))
    assert r.status_code == 404


async def test_accept_then_file_then_review_flow(wired):
    client, db, _, auth = wired
    seed(db)
    h = auth(REV)
    # cannot draft before accepting
    r = await client.put(f"/reviewer/assignments/{A1}/review/draft", json={}, headers=h)
    assert r.status_code == 409
    r = await client.get(f"/reviewer/assignments/{A1}/file", headers=h)
    assert r.status_code == 404

    r = await client.post(f"/reviewer/assignments/{A1}/respond", json={"accept": True}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    assert db.get("reviewer_assignments", A1)["responded_at"]
    r = await client.post(f"/reviewer/assignments/{A1}/respond", json={"accept": False},
                          headers=h)
    assert r.status_code == 409

    r = await client.get(f"/reviewer/assignments/{A1}/file", headers=h)
    assert r.status_code == 200
    assert "v1.pdf" not in r.json()["url"] and r.json()["expires_in"] == 300

    r = await client.put(f"/reviewer/assignments/{A1}/review/draft",
                         json={"scores": {"clarity": 2}, "comments_to_author": "draft"},
                         headers=h)
    assert r.status_code == 200
    assert r.json()["is_draft"] is True and r.json()["scores"]["clarity"] == 2

    r = await client.post(f"/reviewer/assignments/{A1}/review", json=FULL, headers=h)
    assert r.status_code == 200
    assert r.json()["is_draft"] is False and r.json()["scores"]["clarity"] == 5
    a = db.get("reviewer_assignments", A1)
    assert a["status"] == "completed" and a["completed_at"]
    # editors were notified with an event key only
    notes = db.tables["notifications"]
    assert notes and all(n["user_id"] == EDITOR for n in notes)
    assert {n["event"] for n in notes} == {"invitation_accepted", "review_submitted"}

    # locked after submission
    r = await client.put(f"/reviewer/assignments/{A1}/review/draft",
                         json={"comments_to_author": "x"}, headers=h)
    assert r.status_code == 409
    r = await client.get(f"/reviewer/assignments/{A1}/review", headers=h)
    assert r.json()["comments_to_author"] == "Good work."


async def test_submit_requires_complete_review(wired):
    client, db, _, auth = wired
    seed(db, a1_status="accepted")
    bad = {**FULL, "scores": {"originality": 4}}
    r = await client.post(f"/reviewer/assignments/{A1}/review", json=bad, headers=auth(REV))
    assert r.status_code == 422
    bad = {**FULL, "scores": {**FULL["scores"], "clarity": 6}}
    r = await client.post(f"/reviewer/assignments/{A1}/review", json=bad, headers=auth(REV))
    assert r.status_code == 422


async def test_submit_blocked_when_round_closed(wired):
    client, db, _, auth = wired
    seed(db, a1_status="accepted", sub_status="accepted")
    r = await client.post(f"/reviewer/assignments/{A1}/review", json=FULL, headers=auth(REV))
    assert r.status_code == 409


async def test_unverified_blind_copy_never_served(wired):
    client, db, _, auth = wired
    seed(db, a1_status="accepted", verified=False)
    r = await client.get(f"/reviewer/assignments/{A1}/file", headers=auth(REV))
    assert r.status_code == 404


async def test_decline_with_reason(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.post(f"/reviewer/assignments/{A1}/respond",
                          json={"accept": False, "decline_reason": "Too busy"},
                          headers=auth(REV))
    assert r.status_code == 200 and r.json()["status"] == "declined"
    assert db.get("reviewer_assignments", A1)["decline_reason"] == "Too busy"
    r = await client.get("/reviewer/assignments", headers=auth(REV))
    assert r.json() == []


async def test_extension_request(wired):
    client, db, _, auth = wired
    seed(db, a1_status="accepted")
    future = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
    r = await client.post(f"/reviewer/assignments/{A1}/extend-request",
                          json={"proposed_date": future, "reason": "Travel"},
                          headers=auth(REV))
    assert r.status_code == 201 and r.json()["status"] == "pending"
    r = await client.post(f"/reviewer/assignments/{A1}/extend-request",
                          json={"proposed_date": future, "reason": "Again"},
                          headers=auth(REV))
    assert r.status_code == 409
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    r = await client.post(f"/reviewer/assignments/{A2}/extend-request",
                          json={"proposed_date": past, "reason": "x"}, headers=auth(REV2))
    assert r.status_code == 422


async def test_report_conflict_declines_never_cancelled(wired):
    client, db, _, auth = wired
    seed(db, a1_status="accepted")
    r = await client.post(f"/reviewer/assignments/{A1}/report-conflict",
                          json={"reason": "I know the author"}, headers=auth(REV))
    assert r.status_code == 201
    assert db.get("reviewer_assignments", A1)["status"] == "declined"
    assert len(db.tables["assignment_conflict_reports"]) == 1
    r = await client.post(f"/reviewer/assignments/{A1}/report-conflict",
                          json={"reason": "again"}, headers=auth(REV))
    assert r.status_code == 409


@pytest.mark.parametrize("path", ["/reviewer/assignments", "/me/notifications"])
async def test_requires_auth(wired, path):
    client, *_ = wired
    assert (await client.get(path)).status_code == 401


async def test_notifications_own_only_and_mark_read(wired):
    client, db, _, auth = wired
    seed(db)
    n1 = db.add("notifications", user_id=EDITOR, kind="review", event="review_submitted",
                link="/editor/x", read_at=None)
    db.add("notifications", user_id=REV, kind="review", event="review_invited",
           link=None, read_at=None)
    r = await client.get("/me/notifications", headers=auth(EDITOR))
    assert [n["id"] for n in r.json()] == [n1["id"]]
    assert r.json()[0]["read"] is False
    r = await client.post(f"/me/notifications/{n1['id']}/read", headers=auth(REV))
    assert r.status_code == 404
    r = await client.post(f"/me/notifications/{n1['id']}/read", headers=auth(EDITOR))
    assert r.status_code == 204
    r = await client.post("/me/notifications/read-all", headers=auth(REV))
    assert r.status_code == 204
    assert all(n["read_at"] for n in db.tables["notifications"])
