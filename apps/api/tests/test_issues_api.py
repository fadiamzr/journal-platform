"""Package 3: issue builder, publishing, public catalog."""

from __future__ import annotations

import json

AUTHOR = "a1000000-0000-0000-0000-000000000001"
ED = "a2000000-0000-0000-0000-000000000001"
ED2 = "a2000000-0000-0000-0000-000000000002"
S1 = "b1000000-0000-0000-0000-000000000001"
S2 = "b1000000-0000-0000-0000-000000000002"
S_OWN = "b1000000-0000-0000-0000-000000000003"  # accepted, authored by ED2
S_REV = "b1000000-0000-0000-0000-000000000004"  # in_review


def seed(db):
    db.add("user_profiles", id=AUTHOR, full_name="Ann Author", role="author")
    db.add("user_profiles", id=ED, full_name="Ed", role="editor")
    db.add("user_profiles", id=ED2, full_name="Ed Two", role="editor")
    for sid, author, st, title in (
        (S1, AUTHOR, "accepted", "Desert hydrology"),
        (S2, AUTHOR, "accepted", "Médiévale économie"),
        (S_OWN, ED2, "accepted", "Editor paper"),
        (S_REV, AUTHOR, "in_review", "Not yet"),
    ):
        db.add("submissions", id=sid, author_id=author, status=st, manuscript_language="en",
               title={"en": title}, abstract={"en": "abs"}, keywords={"en": ["water"]},
               current_round=1, issue_id=None, article_order=None, doi=None,
               published_pdf_path=None)
        db.add("submission_versions", submission_id=sid, round=1,
               manuscript_path=f"{author}/{sid}/v1.pdf")
        db.storage[("manuscripts", f"{author}/{sid}/v1.pdf")] = b"%PDF-1.7"
        db.add("submission_authors", submission_id=sid, position=1, full_name="Ann Author",
               email="ann@x.test", affiliation="Uni")


async def _create(client, h, number=1):
    r = await client.post("/editor/issues", json={"volume": 3, "number": number, "year": 2026,
                                                  "title": {"en": "Water"}}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_builder_flow_and_publish(wired):
    client, db, admin, auth = wired
    seed(db)
    h = auth(ED)
    iid = await _create(client, h)
    r = await client.post("/editor/issues", json={"volume": 3, "number": 1, "year": 2026},
                          headers=h)
    assert r.status_code == 409  # duplicate volume/number

    for sid in (S1, S2):
        r = await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": sid},
                              headers=h)
        assert r.status_code == 204
    r = await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": S_REV},
                          headers=h)
    assert r.status_code == 409
    r = await client.put(f"/editor/issues/{iid}/toc/reorder",
                         json={"submission_ids": [S2]}, headers=h)
    assert r.status_code == 422
    r = await client.put(f"/editor/issues/{iid}/toc/reorder",
                         json={"submission_ids": [S2, S1]}, headers=h)
    assert r.status_code == 204
    assert db.get("submissions", S2)["article_order"] == 1
    r = await client.patch(f"/editor/issues/{iid}/articles/{S1}", json={"doi": "bad"},
                           headers=h)
    assert r.status_code == 422
    r = await client.patch(f"/editor/issues/{iid}/articles/{S1}",
                           json={"doi": "10.5555/abc.1"}, headers=h)
    assert r.status_code == 204

    r = await client.get(f"/editor/issues/{iid}/checklist", headers=h)
    checks = {c["id"]: c["status"] for c in r.json()}
    assert checks["has_articles"] == "ok" and checks["dois"] == "warning"
    assert checks["all_accepted"] == "ok" and checks["no_conflict"] == "ok"

    # nothing public before publication
    assert (await client.get("/public/issues")).json() == []

    r = await client.post(f"/editor/issues/{iid}/publish", headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "published" and [a["id"] for a in body["articles"]] == [S2, S1]
    assert db.get("submissions", S1)["published_pdf_path"] == f"{S1}/v1.pdf"
    assert ("published", f"{S1}/v1.pdf") in db.storage
    assert {n["event"] for n in db.tables["notifications"]} == {"article_published"}

    r = await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": S_OWN},
                          headers=h)
    assert r.status_code == 409  # published issue is frozen

    # public catalog
    r = await client.get("/public/issues")
    assert [i["article_count"] for i in r.json()] == [2]
    r = await client.get(f"/public/issues/{iid}")
    arts = r.json()["articles"]
    assert arts[1]["doi"] == "10.5555/abc.1"
    assert arts[0]["pdf_url"].endswith(f"/storage/v1/object/public/published/{S2}/v1.pdf")
    assert "ann@x.test" not in json.dumps(r.json())
    r = await client.get("/public/articles?q=medievale")
    assert [a["id"] for a in r.json()] == [S2]  # accent-insensitive
    r = await client.get("/public/articles?q=water%20desert")
    assert [a["id"] for a in r.json()] == [S1]
    r = await client.get(f"/public/articles/{S_REV}")
    assert r.status_code == 404


async def test_coi_on_builder_and_publish(wired):
    client, db, _, auth = wired
    seed(db)
    iid = await _create(client, auth(ED))
    r = await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": S_OWN},
                          headers=auth(ED2))
    assert r.status_code == 403
    r = await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": S_OWN},
                          headers=auth(ED))
    assert r.status_code == 204
    r = await client.post(f"/editor/issues/{iid}/publish", headers=auth(ED2))
    assert r.status_code == 403
    assert db.get("issues", iid)["status"] == "draft"


async def test_empty_issue_not_publishable_and_remove_renumbers(wired):
    client, db, _, auth = wired
    seed(db)
    h = auth(ED)
    iid = await _create(client, h)
    r = await client.post(f"/editor/issues/{iid}/publish", headers=h)
    assert r.status_code == 409
    for sid in (S1, S2):
        await client.post(f"/editor/issues/{iid}/articles", json={"submission_id": sid},
                          headers=h)
    r = await client.delete(f"/editor/issues/{iid}/articles/{S1}", headers=h)
    assert r.status_code == 204
    assert db.get("submissions", S1)["issue_id"] is None
    assert db.get("submissions", S2)["article_order"] == 1
    r = await client.get("/editor/issues", headers=h)
    assert r.json()[0]["article_count"] == 1
    r = await client.get("/editor/issues", headers=auth(AUTHOR))
    assert r.status_code == 403
