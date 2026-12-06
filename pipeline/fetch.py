"""Download every source file the entries are built from, and pin it.

Writes data/raw/<file> and sources.lock.json (url, sha256, bytes, license, retrieved).
Registered datasets are fetched by pipeline/intake.py, not here.
Files already on disk are not downloaded again; their hashes are recomputed so the
lock always describes the bytes the build actually read.

    python pipeline/fetch.py
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
LOCK = ROOT / "sources.lock.json"

# One row per reference file the build reads directly. Archive files of registered datasets
# (PRIDE, MassIVE) are pinned by pipeline/intake.py in data/raw/<accession>/intake.json.
SOURCES = [
    # UniProt records of the proteins: name, gene, organism and reference sequence. Each
    # accession is checked in the build by aligning the deposited construct to it.
    {
        "id": f"uniprot_{acc.lower()}",
        "file": f"uniprot_{acc}.json",
        "url": f"https://rest.uniprot.org/uniprotkb/{acc}.json",
        "license": "CC-BY-4.0",
        "level": "reference",
        "title": f"UniProtKB {acc} ({entry}), {desc}",
    }
    for acc, entry, desc in [
        ("P42356", "PI4KA_HUMAN", "phosphatidylinositol 4-kinase alpha, human"),
        ("Q86TV6", "TTC7B_HUMAN", "tetratricopeptide repeat protein 7B, human"),
        ("Q9BYI3", "HYCCI_HUMAN", "hyccin (FAM126A), human"),
        ("Q92918", "M4K1_HUMAN", "mitogen-activated protein kinase kinase kinase kinase 1 (HPK1), human"),
    ]
] + [
    # Reference structures (L3: mapping to structural models). wwPDB coordinates are CC0.
    {
        "id": f"pdb_{pdb.lower()}",
        "file": f"{pdb}.cif",
        "url": f"https://files.rcsb.org/download/{pdb}.cif",
        "license": "CC0-1.0",
        "level": "reference",
        "title": f"PDB {pdb}, {desc}",
    }
    for pdb, desc in [
        ("9OT6", "cryo-EM structure of the PI4KA complex (PI4KA, TTC7B, FAM126A) bound to the F3IN nanobody"),
    ]
]

# Code is pinned by commit, not downloaded: the lock records what was current when fetched.
REPOS: list[str] = []
# code copied into this repository at a fixed commit (not fetched; recorded for provenance)
PINNED_REPOS = [{"repo": "https://github.com/rtviii/hetstar", "commit": "fc08cdb",
                 "role": "viewer components copied into web/src/vendor/hetstar (with credit)"}]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def download(src: dict) -> dict:
    path = RAW / src["file"]
    if not path.exists():
        print(f"downloading {src['file']}", file=sys.stderr)
        tmp = path.with_suffix(path.suffix + ".part")
        with requests.get(src["url"], stream=True, timeout=120) as r:
            r.raise_for_status()
            with tmp.open("wb") as f:
                for block in r.iter_content(1 << 20):
                    f.write(block)
        tmp.rename(path)
    return {**src, "sha256": sha256(path), "bytes": path.stat().st_size}


def head_commit(repo: str) -> dict:
    r = requests.get(f"https://api.github.com/repos/{repo}/commits/HEAD", timeout=30)
    r.raise_for_status()
    return {"repo": f"https://github.com/{repo}", "commit": r.json()["sha"]}


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    previous = json.loads(LOCK.read_text()) if LOCK.exists() else {}
    # Two at a time: the archives rate-limit, and production crawls at 8 have caused 503s.
    with ThreadPoolExecutor(max_workers=2) as pool:
        files = list(pool.map(download, SOURCES))
    # Keep pinned commits once recorded, so a re-run reproduces the same lock.
    pinned = {r["repo"]: r for r in previous.get("repos", [])}
    repos = [pinned.get(f"https://github.com/{r}") or head_commit(r) for r in REPOS]
    repos = [*PINNED_REPOS, *repos]
    lock = {
        "retrieved": previous.get("retrieved") or dt.date.today().isoformat(),
        "files": files,
        "repos": repos,
    }
    LOCK.write_text(json.dumps(lock, indent=2) + "\n")
    for f in files:
        print(f"{f['sha256'][:12]}  {f['bytes']:>11,}  {f['file']}")


if __name__ == "__main__":
    main()
