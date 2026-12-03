"""Entry revisions: a fixed file per revision, and a new revision for any data change.

The ledger pipeline/revisions.json lists every revision of every entry: number, publication
date, change summary, the content hash, and the code commit that built it. On each build:

- the entry and its views are hashed without their revision fields and without the build
  commit (so a rebuild of unchanged data is not a new revision);
- an entry not in the ledger gets revision 1;
- unchanged content keeps its current revision;
- changed content stops the build unless a change summary is given, then gets revision N+1:

      HDX_REVISION_NOTE="Corrected D2O percentage from the authors" python pipeline/build_entries.py

Each revision is written once to entries/<id>/r<N>.json and views/<view>/r<N>.json and never
rewritten; entries/<id>.json and views/<view>.json are the latest revision. Never edit or
remove a ledger line.
"""

from __future__ import annotations

import copy
import datetime as dt
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEDGER = ROOT / "pipeline" / "revisions.json"
REPO = "https://github.com/aburnim/prototype-hdx-data-repo"

_ledger: dict | None = None


def _load() -> dict:
    global _ledger
    if _ledger is None:
        _ledger = json.loads(LEDGER.read_text()) if LEDGER.exists() else {"note": "", "entries": {}}
    return _ledger


def save() -> None:
    if _ledger is None:
        return
    _ledger["note"] = ("Every revision of every entry, written by pipeline/revisions.py. Never edit or remove a line; "
                       "a data change makes a new revision (HDX_REVISION_NOTE).")
    LEDGER.write_text(json.dumps(_ledger, indent=2, ensure_ascii=False) + "\n")


def code_commit() -> tuple[str | None, str]:
    """(HEAD commit, 'clean' or 'uncommitted changes') of this repository's code."""
    try:
        head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "--", "pipeline", "schema", "web/src"], cwd=ROOT,
                               capture_output=True, text=True, check=True).stdout.strip()
        return head, "uncommitted changes" if dirty else "clean"
    except (OSError, subprocess.CalledProcessError):
        return None, "not recorded"


def _content_hash(entry: dict, views: list[dict]) -> str:
    def strip(rec: dict) -> dict:
        r = copy.deepcopy(rec)
        r.pop("revision", None)
        r.pop("revisions", None)
        for run in r.get("runs", []):
            if run.get("id") == "r_build":
                run.pop("software_version", None)
                run.pop("version", None)
        return r
    blob = json.dumps([strip(entry), *[strip(v) for v in views]], sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode()).hexdigest()


def assign(entry: dict, views: list[dict], out: Path) -> dict:
    """Set the entry's revision and history, pin the build commit, and write the revision files."""
    led = _load()["entries"]
    eid = entry["id"]
    revs = led.setdefault(eid, [])
    h = _content_hash(entry, views)
    if not revs or revs[-1]["content_sha256"] != h:
        if revs and not os.environ.get("HDX_REVISION_NOTE"):
            raise SystemExit(
                f"{eid}: the data changed since revision {revs[-1]['revision_number']}. A data change makes a new revision: rerun with "
                'HDX_REVISION_NOTE="<what changed>" python pipeline/build_entries.py')
        commit, state = code_commit()
        revs.append({
            "revision_number": len(revs) + 1,
            "published_at": dt.date.today().isoformat(),
            "change_summary": os.environ.get("HDX_REVISION_NOTE") if revs else "Initial import from the published archives",
            "content_sha256": h,
            "code_commit": commit, "code_state": state,
        })
    cur = revs[-1]
    n = cur["revision_number"]
    entry["revision"] = {
        "revision_number": n, "parent_revision_id": f"{eid}/r{n - 1}" if n > 1 else None, "state": "active",
        "published_at": cur["published_at"], "change_summary": cur["change_summary"],
        "code_commit": cur["code_commit"], "code_state": cur["code_state"],
    }
    entry["revisions"] = [{
        "revision_number": r["revision_number"], "state": "active" if r is cur else "archived", "published_at": r["published_at"],
        "change_summary": r["change_summary"], "file": f"entries/{eid}/r{r['revision_number']}.json",
    } for r in revs]
    # the build step records the code commit that produced this revision, not the schema version
    for rec in (entry, *views):
        for run in rec.get("runs", []):
            if run.get("id") == "r_build":
                key = "software_version" if "software_version" in run else "version"
                run[key] = cur["code_commit"]
    for rec, folder in ((entry, "entries"), *((v, "views") for v in views)):
        path = out / folder / rec["id"] / f"r{n}.json"
        data = json.dumps(rec, separators=(",", ":"))
        if path.exists() and path.read_text() != data:
            raise SystemExit(f"{path}: a published revision file would change; make a new revision instead (HDX_REVISION_NOTE).")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data)
    return entry["revision"]
