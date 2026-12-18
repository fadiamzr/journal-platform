"""Package 2: editor pipeline, decisions, assignments, notes, author feedback."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

AUTHOR = "a1000000-0000-0000-0000-000000000001"
ED = "a2000000-0000-0000-0000-000000000001"
ED2 = "a2000000-0000-0000-0000-000000000002"  # editor who also authors S_OWN
REV = "a3000000-0000-0000-0000-000000000001"
REV2 = "a3000000-0000-0000-0000-000000000002"
COAUTH = "a3000000-0000-0000-0000-000000000003"
S_SUB = "b1000000-0000-0000-0000-000000000001"  # submitted, blind copy unverified
S_REV = "b1000000-0000-0000-0000-000000000002"  # in_review
S_DRAFT = "b1000000-0000-0000-0000-000000000003"
S_OWN = "b1000000-0000-0000-0000-000000000004"  # in_review, authored by ED2
A_DONE = "c1000000-0000-0000-0000-000000000001"
A_OPEN = "c1000000-0000-0000-0000-000000000002"

OLD = "2026-11-01T00:00:00+00:00"


def future(days=10):
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def seed(db):
    for uid, name, role, email in (
        (AUTHOR, "Hidden Author", "author", "author@x.test"),
        (ED, "Editor One", "editor", "ed@x.test"),
        (ED2, "Editor Two", "editor", "ed2@x.test"),
        (REV, "Rev One", "reviewer", "rev@x.test"),
        (REV2, "Rev Two", "author", "rev2@x.test"),
        (COAUTH, "Co Author", "author", "co@x.test"),
    ):
        db.add("user_profiles", id=uid, full_name=name, role=role, email=email,
               preferred_locale="en")
    for sid, author, st in ((S_SUB, AUTHOR, "submitted"), (S_REV, AUTHOR, "in_review"),
                            (S_DRAFT, AUTHOR, "draft"), (S_OWN, ED2, "in_review")):
        db.add("submissions", id=sid, author_id=author, status=st, manuscript_language="en",
               title={"en": f"Paper {sid[:3]}"}, abstract={}, keywords={}, current_round=1,
               created_at=OLD, updated_at=OLD, submitted_at=OLD, decision_note=None,
               issue_id=None, extraction_status="succeeded")
        db.add("submission_authors", submission_id=sid, position=1, full_name="Hidden Author",
               email="author@x.test", affiliation="Uni A; Lab B")
    db.add("submission_authors", submission_id=S_REV, position=2, full_name="Co Author",
           email="co@x.test")
    db.add("submission_versions", submission_id=S_SUB, round=1, manuscript_path="m",
           anonymized_path="a", anonymized_verified_at=None)
    db.add("submission_versions", submission_id=S_REV, round=1, manuscript_path="m",
           anonymized_path="a", anonymized_verified_at=OLD)
    db.add("reviewer_assignments", id=A_DONE, submission_id=S_REV, round=1, reviewer_id=REV,
           status="completed", invited_by=ED, invited_at=OLD, due_at=OLD)
    db.add("reviewer_assignments", id=A_OPEN, submission_id=S_REV, round=1, reviewer_id=REV2,
           status="accepted", invited_by=ED, invited_at=OLD,
           due_at="2026-11-20T00:00:00+00:00")
    db.add("reviews", assignment_id=A_DONE, originality_score=4, methodology_score=4,
           clarity_score=4, significance_score=4, relevance_score=4, recommendation="accept",
           comments_to_author="Nice", confidential_comments_to_editor="CONFIDENTIAL-X",
           submitted_at=OLD)
    db.add("submission_status_history", submission_id=S_REV, from_status="submitted",
           to_status="in_review", changed_by=ED, changed_at=OLD)


async def test_pipeline_list_excludes_drafts_and_flags_own(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/editor/submissions", headers=auth(ED2))
    assert r.status_code == 200
    items = {i["id"]: i for i in r.json()}
    assert S_DRAFT not in items
    assert items[S_OWN]["is_own_submission"] is True
    rev = items[S_REV]
    assert rev["completed_review_count"] == 1 and rev["pending_review_count"] == 1
    assert rev["is_overdue"] is True and rev["authors"][0]["affiliations"] == ["Uni A", "Lab B"]
    r = await client.get("/editor/submissions?search=co%20author", headers=auth(ED))
    assert [i["id"] for i in r.json()] == [S_REV]
    r = await client.get("/editor/submissions", headers=auth(AUTHOR))
    assert r.status_code == 403


async def test_stats_and_attention(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get("/editor/dashboard/stats", headers=auth(ED2))
    s = r.json()
    assert s["total_submissions"] == 3 and s["awaiting_blind_copy"] == 1
    assert s["in_review"] == 2 and s["by_status"]["draft"] == 0
    r = await client.get("/editor/dashboard/attention", headers=auth(ED2))
    reasons = {(i["submission_id"], i["reason"]) for i in r.json()}
    assert (S_SUB, "blind_copy_unverified") in reasons
    assert (S_REV, "review_overdue") in reasons
    assert not any(sid == S_OWN for sid, _ in reasons)  # own paper skipped (COI)


async def test_activity_skips_own(wired):
    client, db, _, auth = wired
    seed(db)
    db.add("submission_status_history", submission_id=S_OWN, from_status="submitted",
           to_status="in_review", changed_by=ED, changed_at=OLD)
    r = await client.get("/editor/activity", headers=auth(ED2))
    assert [e["submission_id"] for e in r.json()] == [S_REV]
    assert r.json()[0]["event"] == "status_in_review" and r.json()[0]["actor"] == "Editor One"


async def test_desk_reject(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.post(f"/submissions/{S_REV}/desk-reject", json={"reason": "x"},
                          headers=auth(ED))
    assert r.status_code == 409
    r = await client.post(f"/submissions/{S_SUB}/desk-reject", json={"reason": "Out of scope"},
                          headers=auth(ED))
    assert r.status_code == 200
    sub = db.get("submissions", S_SUB)
    assert sub["status"] == "rejected" and sub["decision_note"] == "Out of scope"
    assert [n["user_id"] for n in db.tables["notifications"]] == [AUTHOR]


async def test_decide_coi_and_closes_open_assignments(wired):
    client, db, _, auth = wired
    seed(db)
    body = {"decision": "revisions_requested", "decision_note": "Please revise"}
    r = await client.post(f"/submissions/{S_OWN}/decide", json=body, headers=auth(ED2))
    assert r.status_code == 403
    r = await client.post(f"/submissions/{S_REV}/decide", json={**body, "decision": "x"},
                          headers=auth(ED))
    assert r.status_code == 422
    r = await client.post(f"/submissions/{S_REV}/decide", json=body, headers=auth(ED))
    assert r.status_code == 200
    assert db.get("submissions", S_REV)["status"] == "revisions_requested"
    assert db.get("reviewer_assignments", A_OPEN)["status"] == "declined"
    assert db.get("reviewer_assignments", A_DONE)["status"] == "completed"


async def test_assign_reviewer_rules(wired):
    client, db, _, auth = wired
    seed(db)
    h = auth(ED)
    r = await client.post(f"/submissions/{S_SUB}/assignments", json={"reviewer_id": REV},
                          headers=h)
    assert r.status_code == 409  # not in review
    r = await client.post(f"/submissions/{S_REV}/assignments", json={"reviewer_id": AUTHOR},
                          headers=h)
    assert r.status_code == 409  # author
    r = await client.post(f"/submissions/{S_REV}/assignments", json={"reviewer_id": COAUTH},
                          headers=h)
    assert r.status_code == 409  # declared co-author
    r = await client.post(f"/submissions/{S_REV}/assignments", json={"reviewer_id": REV},
                          headers=h)
    assert r.status_code == 409  # already assigned this round
    r = await client.post(f"/submissions/{S_REV}/assignments", json={"reviewer_id": ED2},
                          headers=h)
    assert r.status_code == 201
    a = r.json()
    assert a["status"] == "invited" and a["round"] == 1
    due = datetime.fromisoformat(a["due_at"])
    assert timedelta(days=20) < due - datetime.now(timezone.utc) <= timedelta(days=21)
    assert db.tables["notifications"][-1]["event"] == "review_invited"
    assert db.tables["notifications"][-1]["user_id"] == ED2


async def test_reminder_due_date_and_remove(wired):
    client, db, _, auth = wired
    seed(db)
    h = auth(ED)
    db.add("assignment_extension_requests", assignment_id=A_OPEN, requested_by=REV2,
           proposed_due_at=future(30), reason="travel", status="pending")
    r = await client.post(f"/assignments/{A_OPEN}/remind", headers=h)
    assert r.status_code == 204
    r = await client.post(f"/assignments/{A_OPEN}/remind", headers=h)
    assert r.status_code == 409
    r = await client.post(f"/assignments/{A_DONE}/remind", headers=h)
    assert r.status_code == 409
    r = await client.put(f"/assignments/{A_OPEN}/due-date", json={"due_at": future(30)},
                         headers=h)
    assert r.status_code == 200
    assert db.tables["assignment_extension_requests"][0]["status"] == "approved"
    r = await client.delete(f"/assignments/{A_DONE}", headers=h)
    assert r.status_code == 409
    r = await client.delete(f"/assignments/{A_OPEN}", headers=h)
    assert r.status_code == 204 and db.get("reviewer_assignments", A_OPEN) is None


async def test_editor_reviews_view(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get(f"/submissions/{S_REV}/reviews", headers=auth(ED))
    assert r.status_code == 200
    rows = {x["assignment_id"]: x for x in r.json()}
    assert rows[A_DONE]["confidential_comments_to_editor"] == "CONFIDENTIAL-X"
    assert rows[A_DONE]["reviewer_name"] == "Rev One" and rows[A_DONE]["is_draft"] is False
    assert rows[A_OPEN]["is_draft"] is True
    r = await client.get(f"/submissions/{S_OWN}/reviews", headers=auth(ED2))
    assert r.status_code == 403


async def test_notes(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.post(f"/submissions/{S_REV}/notes", json={"content": "Looks solid"},
                          headers=auth(ED))
    assert r.status_code == 201 and r.json()["author_name"] == "Editor One"
    note_id = r.json()["id"]
    r = await client.get(f"/submissions/{S_REV}/notes", headers=auth(ED2))
    assert [n["content"] for n in r.json()] == ["Looks solid"]
    r = await client.get(f"/submissions/{S_OWN}/notes", headers=auth(ED2))
    assert r.status_code == 403
    r = await client.get(f"/submissions/{S_REV}/notes", headers=auth(AUTHOR))
    assert r.status_code == 403
    r = await client.delete(f"/editor/notes/{note_id}", headers=auth(ED2))
    assert r.status_code == 404  # only the writer or an admin
    r = await client.delete(f"/editor/notes/{note_id}", headers=auth(ED))
    assert r.status_code == 204


async def test_author_feedback_is_blind(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get(f"/submissions/{S_REV}/feedback", headers=auth(AUTHOR))
    assert r.status_code == 200 and r.json()["reviews"] == []  # no decision yet
    await client.post(f"/submissions/{S_REV}/decide",
                      json={"decision": "accepted", "decision_note": "Congrats"},
                      headers=auth(ED))
    r = await client.get(f"/submissions/{S_REV}/feedback", headers=auth(AUTHOR))
    body = r.json()
    assert body["decision_note"] == "Congrats"
    assert body["reviews"][0]["reviewer_label"] == "Reviewer 1"
    text = json.dumps(body)
    for leak in ("CONFIDENTIAL-X", "Rev One", REV, A_DONE):
        assert leak not in text
    r = await client.get(f"/submissions/{S_REV}/feedback", headers=auth(ED))
    assert r.status_code == 404


async def test_delete_draft(wired):
    client, db, admin, auth = wired
    seed(db)
    db.add("submission_versions", submission_id=S_DRAFT, round=1,
           manuscript_path=f"{AUTHOR}/{S_DRAFT}/v1.pdf", anonymized_path=None)
    db.storage[("manuscripts", f"{AUTHOR}/{S_DRAFT}/v1.pdf")] = b"%PDF"
    r = await client.delete(f"/submissions/{S_SUB}", headers=auth(AUTHOR))
    assert r.status_code == 409
    r = await client.delete(f"/submissions/{S_DRAFT}", headers=auth(ED))
    assert r.status_code == 404
    r = await client.delete(f"/submissions/{S_DRAFT}", headers=auth(AUTHOR))
    assert r.status_code == 204
    assert db.get("submissions", S_DRAFT) is None and not db.storage


async def test_candidates_flag_conflicts(wired):
    client, db, _, auth = wired
    seed(db)
    r = await client.get(f"/editor/reviewers/candidates?submission_id={S_REV}",
                         headers=auth(ED))
    c = {x["id"]: x for x in r.json()}
    assert c[AUTHOR]["conflict_reason"] == "is_author"
    assert c[COAUTH]["conflict_reason"] == "co_author"
    assert c[REV]["conflict_reason"] == "already_invited"
    assert c[ED2]["has_conflict"] is False
    assert c[REV]["completed_reviews"] == 1
