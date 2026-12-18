"""
Generic in-memory PostgREST fake for route tests (Packages 1-4). No network.

FakeDB holds tables as lists of dicts. FakeRest implements the SupabaseUserClient
interface (select/insert/update/delete/rpc) with the PostgREST filter syntax the
routes use (eq, neq, in, is.null, not.is.null, gt/gte/lt/lte, ilike, order, limit,
offset). With user_id=None it acts as the admin client (no RLS); otherwise a small
RLS model mirroring the SQL policies is applied, plus security views.
"""

from __future__ import annotations

import copy
import fnmatch
import uuid
from collections import defaultdict
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException

from app.clients.supabase_user import SupabaseUserClient

EDITORS = ("editor", "admin")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _fmt(v: Any) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)


def _match(row: dict[str, Any], key: str, expr: str) -> bool:
    val = row.get(key)
    if expr.startswith("eq."):
        return _fmt(val) == expr[3:]
    if expr.startswith("neq."):
        return _fmt(val) != expr[4:]
    if expr.startswith("in.("):
        return _fmt(val) in expr[4:-1].split(",")
    if expr == "is.null":
        return val is None
    if expr == "not.is.null":
        return val is not None
    for op, fn in (
        ("gte.", lambda a, b: a >= b),
        ("lte.", lambda a, b: a <= b),
        ("gt.", lambda a, b: a > b),
        ("lt.", lambda a, b: a < b),
    ):
        if expr.startswith(op):
            if val is None:
                return False
            if isinstance(val, int | float) and not isinstance(val, bool):
                return fn(float(val), float(expr[len(op):]))
            return fn(_fmt(val), expr[len(op):])
    if expr.startswith("ilike."):
        return fnmatch.fnmatch(_fmt(val).lower(), expr[6:].replace("%", "*").lower())
    raise AssertionError(f"FakeRest: unsupported filter {key}={expr}")


RESERVED = {"select", "order", "limit", "offset", "on_conflict"}


class FakeDB:
    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.storage: dict[tuple[str, str], bytes] = {}
        self.rpc_handlers: dict[str, Callable[..., Any]] = {}
        self.unique: dict[str, list[tuple[str, ...]]] = {
            "reviewer_assignments": [("submission_id", "round", "reviewer_id")],
            "reviews": [("assignment_id",)],
            "issues": [("volume", "number")],
        }
        self.calls: list[tuple[str, str, str | None]] = []  # (op, table, user_id)
        # Column defaults the real tables declare
        self.defaults: dict[str, dict[str, Any]] = {
            "assignment_extension_requests": {"status": "pending", "resolved_at": None},
            "reviewer_assignments": {"status": "invited", "due_at": None},
            "notifications": {"read_at": None, "kind": "system"},
            "issues": {"status": "draft", "published_at": None, "title": None},
            "reviews": {"submitted_at": None},
        }

    # -- seeding helpers ----------------------------------------------------
    def add(self, table: str, **row: Any) -> dict[str, Any]:
        row.setdefault("id", str(uuid.uuid4()))
        row.setdefault("created_at", _now())
        self.tables[table].append(row)
        return row

    def get(self, table: str, row_id: str) -> dict[str, Any] | None:
        return next((r for r in self.tables[table] if str(r.get("id")) == str(row_id)), None)

    def role_of(self, user_id: str | None) -> str | None:
        p = self.get("user_profiles", user_id) if user_id else None
        return p.get("role") if p else None

    # -- views ----------------------------------------------------------------
    def view(self, name: str, uid: str | None) -> list[dict[str, Any]] | None:
        if name == "reviewer_submissions":
            out = []
            for a in self.tables["reviewer_assignments"]:
                if a["reviewer_id"] != uid:
                    continue
                s = self.get("submissions", a["submission_id"]) or {}
                v = next(
                    (
                        v
                        for v in self.tables["submission_versions"]
                        if v["submission_id"] == a["submission_id"] and v["round"] == a["round"]
                    ),
                    {},
                )
                path = (
                    v.get("anonymized_path")
                    if a["status"] in ("accepted", "completed") and v.get("anonymized_verified_at")
                    else None
                )
                out.append(
                    {
                        "submission_id": a["submission_id"],
                        "round": a["round"],
                        "assignment_id": a["id"],
                        "assignment_status": a["status"],
                        "due_at": a.get("due_at"),
                        "manuscript_language": s.get("manuscript_language", "en"),
                        "title": s.get("title") or {},
                        "abstract": s.get("abstract") or {},
                        "keywords": s.get("keywords") or {},
                        "anonymized_path": path,
                    }
                )
            return out
        if name == "author_review_feedback":
            out = []
            for s in self.tables["submissions"]:
                if s["author_id"] != uid or s["status"] not in (
                    "revisions_requested", "accepted", "rejected", "published"
                ):
                    continue
                assigns = sorted(
                    (a for a in self.tables["reviewer_assignments"]
                     if a["submission_id"] == s["id"]),
                    key=lambda a: (a["round"], str(a["id"])),
                )
                counters: dict[int, int] = defaultdict(int)
                for a in assigns:
                    r = next(
                        (r for r in self.tables["reviews"] if r["assignment_id"] == a["id"]), None
                    )
                    if not r or not r.get("submitted_at"):
                        continue
                    counters[a["round"]] += 1
                    out.append({
                        "submission_id": s["id"],
                        "round": a["round"],
                        **{k: r.get(k) for k in (
                            "originality_score", "methodology_score", "clarity_score",
                            "significance_score", "relevance_score", "recommendation",
                            "comments_to_author",
                        )},
                        "reviewer_label": f"Reviewer {counters[a['round']]}",
                    })
            return out
        if name in ("published_issues", "published_articles", "published_article_authors"):
            issues = {i["id"]: i for i in self.tables["issues"] if i["status"] == "published"}
            if name == "published_issues":
                return [copy.deepcopy(i) for i in issues.values()]
            subs = [
                s for s in self.tables["submissions"]
                if s["status"] == "published" and s.get("issue_id") in issues
            ]
            if name == "published_articles":
                return [
                    {
                        **{k: s.get(k) for k in (
                            "id", "manuscript_language", "title", "abstract", "keywords", "doi",
                            "published_at", "issue_id", "article_order",
                        )},
                        "volume": issues[s["issue_id"]]["volume"],
                        "number": issues[s["issue_id"]]["number"],
                        "year": issues[s["issue_id"]]["year"],
                        "pdf_path": s.get("published_pdf_path"),
                    }
                    for s in subs
                ]
            ids = {s["id"] for s in subs}
            return [copy.deepcopy(a) for a in self.tables["submission_authors"]
                    if a["submission_id"] in ids]
        return None

    # -- RLS model ------------------------------------------------------------
    def can(self, table: str, op: str, row: dict[str, Any], uid: str,
            new: dict[str, Any] | None = None) -> bool:
        role = self.role_of(uid)
        ed = role in EDITORS
        if table == "submissions":
            if op == "select":
                return ed or row["author_id"] == uid
            if op == "update":
                return ed or (row["author_id"] == uid
                              and row["status"] in ("draft", "revisions_requested"))
            if op == "delete":
                return role == "admin" or (row["author_id"] == uid and row["status"] == "draft")
            return ed
        if table == "reviewer_assignments":
            if op == "select":
                return ed or row["reviewer_id"] == uid
            if op == "update":
                if ed:
                    return True
                return (row["reviewer_id"] == uid and row["status"] == "invited"
                        and (new or {}).get("status") in ("accepted", "declined")
                        and set(new or {}) <= {"status"})
            return ed
        if table == "reviews":
            a = self.get("reviewer_assignments", row["assignment_id"]) or {}
            own = a.get("reviewer_id") == uid
            if op == "select":
                return ed or own
            if op == "insert":
                return own and a.get("status") == "accepted"
            if op == "update":
                return own and row.get("submitted_at") is None
            return role == "admin"
        if table == "notifications":
            if op in ("select", "update"):
                return row["user_id"] == uid and (op == "select" or set(new or {}) <= {"read_at"})
            return False
        if table in ("submission_versions", "submission_authors", "submission_status_history"):
            if op == "select":
                s = self.get("submissions", row["submission_id"]) or {}
                return ed or s.get("author_id") == uid
            return ed
        if table == "user_profiles":
            if op == "select":
                return ed or row["id"] == uid
            if op == "update":
                return row["id"] == uid or role == "admin"
            return False
        if table in ("assignment_extension_requests", "assignment_conflict_reports"):
            owner = row.get("requested_by") or row.get("reported_by")
            return op == "select" and (ed or owner == uid)
        if table in ("editor_notes", "issues", "reminders_log"):
            if table == "issues" and op == "select" and row.get("status") == "published":
                return True
            if table == "editor_notes" and op == "delete":
                return ed and (row.get("author_id") == uid or role == "admin")
            return ed
        if table in ("journal_settings", "email_templates", "audit_log"):
            return role == "admin" or (op == "select" and table == "journal_settings")
        raise AssertionError(f"FakeDB: no RLS model for {table}")


class FakeRest(SupabaseUserClient):
    """In-memory PostgREST client. user_id=None => admin (RLS bypassed)."""

    def __init__(self, db: FakeDB, user_id: str | None = None, token: str = "") -> None:
        self.db = db
        self.user_id = user_id
        self.access_token = token

    def _rows(self, table: str, op: str) -> list[dict[str, Any]]:
        self.db.calls.append((op, table, self.user_id))
        view = self.db.view(table, self.user_id)
        if view is not None:
            return view
        rows = self.db.tables[table]
        if self.user_id is None or op == "insert":
            return rows
        return [r for r in rows if self.db.can(table, "select", r, self.user_id)]

    @staticmethod
    def _filter(rows: list[dict[str, Any]], params: dict[str, Any] | None) -> list[dict[str, Any]]:
        params = params or {}
        out = [r for r in rows
               if all(_match(r, k, v) for k, v in params.items() if k not in RESERVED)]
        order = params.get("order")
        if order:
            for part in reversed(order.split(",")):
                bits = part.split(".")
                col, desc = bits[0], "desc" in bits[1:]
                present = [r for r in out if r.get(col) is not None]
                missing = [r for r in out if r.get(col) is None]
                present.sort(key=lambda r: r[col], reverse=desc)
                out = present + missing
        off = int(params.get("offset", 0))
        lim = params.get("limit")
        out = out[off:]
        if lim is not None:
            out = out[: int(lim)]
        return out

    def _check_unique(self, table: str, row: dict[str, Any], ignore: dict | None = None) -> None:
        for cols in self.db.unique.get(table, []):
            for other in self.db.tables[table]:
                if other is ignore:
                    continue
                if all(_fmt(other.get(c)) == _fmt(row.get(c)) for c in cols):
                    raise HTTPException(status_code=409, detail=f"{table} conflict")

    async def select(self, table, params=None, headers=None):
        return [copy.deepcopy(r) for r in self._filter(self._rows(table, "select"), params)]

    async def insert(self, table, data, return_representation=True):
        self._rows(table, "insert")
        items = data if isinstance(data, list) else [data]
        out = []
        for item in items:
            row = {**self.db.defaults.get(table, {}), **item}
            row.setdefault("id", str(uuid.uuid4()))
            row.setdefault("created_at", _now())
            if self.user_id is not None and not self.db.can(table, "insert", row, self.user_id):
                raise HTTPException(status_code=403, detail="forbidden: insufficient permissions")
            self._check_unique(table, row)
            self.db.tables[table].append(row)
            out.append(copy.deepcopy(row))
        return out if return_representation else []

    async def update(self, table, data, params=None, return_representation=True):
        rows = self._filter(self._rows(table, "update"), params)
        out = []
        for r in rows:
            if self.user_id is not None and not self.db.can(table, "update", r, self.user_id, data):
                continue
            merged = {**r, **data}
            self._check_unique(table, merged, ignore=r)
            r.update(data)
            r["updated_at"] = _now()
            out.append(copy.deepcopy(r))
        return out if return_representation else []

    async def delete(self, table, params=None, return_representation=False):
        rows = self._filter(self._rows(table, "delete"), params)
        out = []
        for r in rows:
            if self.user_id is not None and not self.db.can(table, "delete", r, self.user_id):
                continue
            self.db.tables[table].remove(r)
            out.append(copy.deepcopy(r))
        return out if return_representation else []

    async def rpc(self, fn, params=None):
        self.db.calls.append(("rpc", fn, self.user_id))
        handler = self.db.rpc_handlers.get(fn)
        if handler is None:
            raise AssertionError(f"FakeRest: no rpc handler for {fn}")
        return handler(self.db, self.user_id, params or {})


class FakeAdmin:
    """Subset of SupabaseAdminClient backed by FakeDB."""

    def __init__(self, db: FakeDB) -> None:
        self.db = db
        self.invites: list[dict[str, Any]] = []
        self.bans: dict[str, bool] = {}
        self.copied: list[tuple[str, str, str, str]] = []

    async def get_submission(self, submission_id):
        r = self.db.get("submissions", submission_id)
        return copy.deepcopy(r) if r else None

    async def update_submission(self, submission_id, data):
        r = self.db.get("submissions", submission_id)
        if r:
            r.update(data)
        return r is not None

    async def get_version_row(self, submission_id, round_num):
        return next((copy.deepcopy(v) for v in self.db.tables["submission_versions"]
                     if v["submission_id"] == submission_id and v["round"] == round_num), None)

    async def get_profile(self, user_id):
        r = self.db.get("user_profiles", user_id)
        return copy.deepcopy(r) if r else None

    async def create_signed_url(self, bucket, path, expires_in=300):
        return f"https://signed.example/{bucket}?token=t{len(path)}"

    async def upload_object(self, bucket, path, data, content_type="application/pdf", upsert=True):
        self.db.storage[(bucket, path)] = data
        return {"path": path}

    async def delete_object(self, bucket, path):
        return self.db.storage.pop((bucket, path), None) is not None

    async def download_object(self, bucket, path):
        if (bucket, path) not in self.db.storage:
            raise RuntimeError("missing")
        return self.db.storage[(bucket, path)]

    async def copy_object(self, src_bucket, src_path, dst_bucket, dst_path):
        self.copied.append((src_bucket, src_path, dst_bucket, dst_path))
        self.db.storage[(dst_bucket, dst_path)] = self.db.storage.get((src_bucket, src_path), b"")
        return True

    async def public_object_url(self, bucket, path):
        return f"https://public.example/{bucket}/{path}"

    async def list_auth_users(self):
        return [
            {"id": p["id"], "email": p.get("email", f"{p['id'][:4]}@x.test"),
             "last_sign_in_at": None, "email_confirmed_at": "2026-01-01T00:00:00Z",
             "banned_until": "2999-01-01T00:00:00Z" if self.bans.get(p["id"]) else None}
            for p in self.db.tables["user_profiles"]
        ]

    async def invite_user(self, email, data, redirect_to=None):
        uid = str(uuid.uuid4())
        self.invites.append({"email": email, "data": data, "id": uid})
        self.db.add("user_profiles", id=uid, full_name=data.get("full_name"), role="author",
                    preferred_locale="en", email=email)
        return {"id": uid, "email": email}

    async def set_user_ban(self, user_id, banned):
        self.bans[user_id] = banned
        return True

    async def get_auth_user_email(self, user_id):
        p = self.db.get("user_profiles", user_id)
        return p.get("email") if p else None


def publish_issue_rpc(db: FakeDB, uid: str | None, params: dict[str, Any]) -> dict[str, Any]:
    """Mirror of public.publish_issue(): editor-only, COI, all-or-nothing."""
    if uid is not None and db.role_of(uid) not in EDITORS:
        raise HTTPException(status_code=403, detail="forbidden: insufficient permissions")
    issue = db.get("issues", params["p_issue_id"])
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")
    subs = [s for s in db.tables["submissions"] if s.get("issue_id") == issue["id"]]
    if issue["status"] != "draft" or not subs or any(s["status"] != "accepted" for s in subs):
        raise HTTPException(status_code=409, detail="invalid status transition")
    if any(s["author_id"] == uid for s in subs):
        raise HTTPException(status_code=403, detail="forbidden: insufficient permissions")
    now = _now()
    for s in subs:
        s.update(status="published", published_at=now)
    issue.update(status="published", published_at=now)
    return copy.deepcopy(issue)
