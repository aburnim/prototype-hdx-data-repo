"""Register an HDX-MS dataset from its archive link (PRIDE, MassIVE or Zenodo).

    python pipeline/intake.py https://www.ebi.ac.uk/pride/archive/projects/PXD066213
    python pipeline/intake.py https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=MSV000094133
    python pipeline/intake.py https://zenodo.org/records/14983481   (or doi:10.5281/zenodo.14983481)

Zenodo holds up to 50 GB per record by default (more on request), so it suits processed
files; raw instrument data usually go to PRIDE or MassIVE. A Zenodo record's DOI is a
dataset DOI and is recorded as such.

Steps, all recorded in data/raw/<accession>/intake.json:
  1. resolve the link to an archive and accession
  2. read the archive's metadata and full file list (nothing is uploaded by the submitter)
  3. classify every file by role (raw, identification, uptake table, sequence, ...)
  4. download processed files up to MAX_BYTES; raw files stay in the archive, cited by URL
  5. detect file formats by content and report what was found and what is missing

If pipeline/datasets/<accession>.json does not exist, a template is written with the
experiments, proteins and states detected in the files. A curator (or the submitter)
completes it; build_entries.py then builds the entries from it.
"""

from __future__ import annotations

import datetime as dt
import ftplib
import hashlib
import io
import json
import re
import ssl
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import requests

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
DATASETS = ROOT / "pipeline" / "datasets"
MAX_BYTES = 50_000_000  # processed files larger than this are cited, not downloaded
UA = {"User-Agent": "hdx-data-repo intake (research prototype)"}

PRIDE_API = "https://www.ebi.ac.uk/pride/ws/archive/v3/projects"
MASSIVE_PROXI = "https://massive.ucsd.edu/ProteoSAFe/proxi/v0.1/datasets"
MASSIVE_FTP = "massive-ftp.ucsd.edu"
ZENODO_API = "https://zenodo.org/api/records"


# --- 1. resolve ---------------------------------------------------------------------------


def resolve(link: str) -> tuple[str, str]:
    """(archive, accession) from a URL or a bare accession."""
    m = re.search(r"\b(PXD\d{6})\b", link)
    if m:
        return "PRIDE", m.group(1)
    m = re.search(r"zenodo\.org/(?:records?|deposit)/(\d+)|10\.5281/zenodo\.(\d+)", link)
    if m:
        return "Zenodo", f"zenodo.{m.group(1) or m.group(2)}"
    q = parse_qs(urlparse(link).query)
    acc = (q.get("accession") or q.get("task") or [None])[0]
    m = re.search(r"\b(MSV\d{9})\b", acc or link)
    if m:
        return "MassIVE", m.group(1)
    raise SystemExit(f"Not a PRIDE (PXD...), MassIVE (MSV...) or Zenodo (zenodo.org/records/...) link: {link}")


# --- 2. metadata and file lists -----------------------------------------------------------


def pride(acc: str) -> tuple[dict, list[dict]]:
    p = requests.get(f"{PRIDE_API}/{acc}", headers=UA, timeout=60).json()
    files = requests.get(f"{PRIDE_API}/{acc}/files/all", headers=UA, timeout=120).json()
    meta = {
        "title": p.get("title"),
        "description": p.get("projectDescription"),
        "license": p.get("license"),
        "submission_date": p.get("submissionDate"),
        "publication_date": p.get("publicationDate"),
        "organisms": [o.get("name") for o in p.get("organisms", [])],
        "instruments": [i.get("name") for i in p.get("instruments", [])],
        "keywords": p.get("keywords", []),
        "references": [{"pubmed": r.get("pubmedID") or r.get("pubmedId"), "doi": r.get("doi"), "text": r.get("referenceLine")}
                       for r in p.get("references", [])],
        "sample_protocol": p.get("sampleProcessingProtocol"),
        "data_protocol": p.get("dataProcessingProtocol"),
        "submitters": [s.get("name") for s in p.get("submitters", [])],
    }
    out = []
    for f in files:
        ftp = next((x["value"] for x in f.get("publicFileLocations", []) if "FTP" in x.get("name", "")), None)
        out.append({"name": f["fileName"], "folder": "", "size": int(f.get("fileSizeBytes") or 0),
                    "url": ftp.replace("ftp://ftp.pride.ebi.ac.uk", "https://ftp.pride.ebi.ac.uk") if ftp else None,
                    "archive_category": (f.get("fileCategory") or {}).get("value"),
                    "archive_checksum": f.get("checksum") or None})
    return meta, out


def _massive_ftp() -> ftplib.FTP_TLS:
    ctx = ssl.create_default_context()
    ftp = ftplib.FTP_TLS(MASSIVE_FTP, context=ctx, timeout=120)
    ftp.login()
    ftp.prot_p()
    return ftp


def _list(ftp: ftplib.FTP_TLS, path: str) -> list[tuple[str, bool, int]]:
    """(name, is_dir, size) of one folder, from LIST (MLSD is not always offered)."""
    lines: list[str] = []
    ftp.retrlines(f"LIST {path}", lines.append)
    out = []
    for ln in lines:
        parts = ln.split(None, 8)
        if len(parts) < 9:
            continue
        out.append((parts[8], parts[0].startswith("d"), int(parts[4])))
    return out


def massive(acc: str) -> tuple[dict, list[dict]]:
    p = requests.get(f"{MASSIVE_PROXI}/{acc}", headers=UA, timeout=60).json()

    def cv(items, name):
        return [x.get("value") for group in items for x in (group if isinstance(group, list) else [group]) if x.get("name") == name]

    meta = {
        "title": p.get("title"),
        "description": p.get("summary"),
        "license": None,
        "organisms": cv(p.get("species", []), "taxonomy: scientific name"),
        "instruments": [i.get("name") for i in p.get("instruments", [])],
        "keywords": [k.get("value") for k in p.get("keywords", [])],
        "references": [{"text": x.get("name")} for x in p.get("publications", [])],
        "submitters": cv(p.get("contacts", []), "contact name"),
    }
    ftp = _massive_ftp()
    root = next((d["value"] for d in p.get("datasetLink", []) if d.get("name") == "Dataset FTP location"), "")
    base = urlparse(root).path or f"/{acc}"
    out = []
    for name, is_dir, _ in _list(ftp, base):
        if not is_dir:
            continue
        for fname, sub_dir, size in _list(ftp, f"{base}/{name}"):
            if not sub_dir:
                out.append({"name": fname, "folder": name, "size": size, "url": f"ftps://{MASSIVE_FTP}{base}/{name}/{fname}",
                            "archive_category": name, "archive_checksum": None})
    ftp.quit()
    return meta, out


SPDX = {"cc-by-4.0": "CC-BY-4.0", "cc0-1.0": "CC0-1.0", "cc-zero": "CC0-1.0", "cc-by-sa-4.0": "CC-BY-SA-4.0", "mit": "MIT", "apache-2.0": "Apache-2.0"}


def spdx(lic: str | None) -> str | None:
    """Zenodo license IDs are lowercase; records use SPDX IDs."""
    return SPDX.get((lic or "").lower(), lic) if lic else None


def zenodo(acc: str) -> tuple[dict, list[dict]]:
    """Record metadata and file list from the Zenodo REST API. Zenodo lists an MD5 per file."""
    rid = acc.split(".", 1)[1]
    p = requests.get(f"{ZENODO_API}/{rid}", headers=UA, timeout=60)
    p.raise_for_status()
    p = p.json()
    m = p.get("metadata", {})
    lic = m.get("license")
    meta = {
        "title": m.get("title"),
        "description": m.get("description"),
        "license": spdx(lic.get("id") if isinstance(lic, dict) else lic),
        "publication_date": m.get("publication_date"),
        "organisms": [],
        "instruments": [],
        "keywords": m.get("keywords", []),
        "references": [{"doi": r.get("identifier"), "text": r.get("relation")} for r in m.get("related_identifiers", [])
                       if r.get("scheme") == "doi" and r.get("relation") in ("isSupplementTo", "isDocumentedBy", "isCitedBy", "isReferencedBy")],
        "submitters": [c.get("name") for c in m.get("creators", [])],
        "dataset_doi": p.get("doi"),
    }
    out = [{"name": f["key"], "folder": "", "size": int(f.get("size") or 0), "url": (f.get("links") or {}).get("self"),
            "archive_category": None, "archive_checksum": f.get("checksum")} for f in p.get("files", [])]
    return meta, out


# --- 3. classify --------------------------------------------------------------------------

RAW_EXT = (".raw", ".mzxml", ".mzml", ".wiff", ".wiff2", ".d.zip", ".mgf")


def role_by_name(f: dict) -> str:
    n = f["name"].lower()
    if f["folder"] in ("peak", "raw") or n.endswith(RAW_EXT) or (n.endswith(".zip") and f["size"] > 1e9):
        return "raw"
    if n.endswith(".hdx"):
        return "hdexaminer project (proprietary)"
    if n.endswith(".hxms"):
        return "uptake"
    if n.endswith(".pdf"):
        return "figure"
    if n == "params.xml":
        return "archive record"
    if n.endswith((".fasta", ".fa")) or f["folder"] == "sequence":
        return "sequence"
    if n.endswith(("_peptides.csv", ".mzid", ".pep.xml")):
        return "identification"
    return "processed"  # refined by content after download


# --- 4. download --------------------------------------------------------------------------


def download(f: dict, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size == f["size"]:
        return  # already present with the listed size; the hash below is recomputed
    if f["url"].startswith("ftps://"):
        u = urlparse(f["url"])
        ftp = _massive_ftp()
        with open(dest, "wb") as fh:
            ftp.retrbinary(f"RETR {u.path}", fh.write)
        ftp.quit()
    else:
        with requests.get(f["url"], headers=UA, stream=True, timeout=300) as r:
            r.raise_for_status()
            with open(dest, "wb") as fh:
                for chunk in r.iter_content(1 << 20):
                    fh.write(chunk)


# --- 5. detect formats --------------------------------------------------------------------


def detect(path: Path) -> tuple[str, str, dict]:
    """(role, format, details) from a downloaded file's content."""
    n = path.name.lower()
    head = path.read_bytes()[:4096]
    if head.startswith(b">"):
        seqs = read_fasta(path)
        return "sequence", "fasta", {"sequences": {k: len(v) for k, v in seqs.items()}}
    if n.endswith(".xlsx"):
        import openpyxl
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        sheets = wb.sheetnames
        if "Raw Data" in sheets:
            rows = list(wb["Raw Data"].iter_rows(max_row=2, values_only=True))
            if rows and "#D" in (rows[1] or ()):
                states, proteins = set(), set()
                for r in wb["Raw Data"].iter_rows(min_row=3, values_only=True):
                    if r[0]:
                        states.add(r[0])
                        proteins.add(r[1])
                times = sorted({str(t) for t in rows[0] if t is not None}, key=lambda s: float(s.rstrip("s")))
                return "uptake", "HDExaminer state data export (xlsx)", {
                    "states": sorted(states), "proteins": sorted(proteins), "times": times, "sheets": sheets}
        if any("Protection factors" in s for s in sheets):
            return "result", "protection factor table (xlsx)", {"sheets": sheets}
        return "processed", "spreadsheet (xlsx)", {"sheets": sheets}
    if n.endswith(".xls"):
        import xlrd
        sh = xlrd.open_workbook(path).sheet_by_index(0)
        header = [str(sh.cell_value(0, j)) for j in range(sh.ncols)]
        if "Delta Mass" in header and "maxD" in header:
            return "uptake", "ExMS2 final table (xls)", {"rows": sh.nrows - 1}
        return "processed", "spreadsheet (xls)", {}
    if n.endswith(".csv") and head.startswith(b"Spectrum,Spectrum File,Peptide"):
        return "identification", "FragPipe peptide table (csv)", {}
    if head.startswith(b'Row#\t"MS'):
        return "identification", "Byonic peptide report (tab-delimited)", {}
    if n == "params.xml":
        txt = path.read_text(errors="replace")
        lic = re.search(r'<parameter name="default.license">([^<]*)<', txt)
        return "archive record", "MassIVE submission parameters (xml)", {
            "standard_license_checked": bool(lic and lic.group(1).strip() == "on")}
    if head[:4] == b"%PDF":
        return "figure", "pdf", {}
    return "processed", "unknown", {}


def read_fasta(path: Path) -> dict[str, str]:
    out, key = {}, None
    for line in path.read_text(errors="replace").splitlines():
        line = line.strip()
        if line.startswith(">"):
            key = line[1:].split()[0]
            out[key] = ""
        elif key:
            out[key] += line
    return out


# --- report -------------------------------------------------------------------------------


def main(link: str) -> dict:
    archive, acc = resolve(link)
    meta, files = {"PRIDE": pride, "MassIVE": massive, "Zenodo": zenodo}[archive](acc)
    dest = RAW / acc
    for f in files:
        f["role"] = role_by_name(f)
        f["downloaded"] = False
        if f["role"] not in ("raw", "hdexaminer project (proprietary)") and f["size"] <= MAX_BYTES and f["url"]:
            local = dest / f["folder"] / f["name"]
            download(f, local)
            f["local"] = str(local.relative_to(ROOT))
            data = local.read_bytes()
            f["sha256"] = hashlib.sha256(data).hexdigest()
            ck = f.get("archive_checksum") or ""
            if ck.startswith("md5:") and hashlib.md5(data).hexdigest() != ck[4:]:
                raise SystemExit(f"{f['name']}: MD5 differs from the archive's listed checksum")
            f["downloaded"] = True
            f["role"], f["format"], f["details"] = detect(local)
    if archive == "MassIVE":
        rec = next((f for f in files if f["name"] == "params.xml"), None)
        if rec and rec.get("details", {}).get("standard_license_checked"):
            # MassIVE's "Standard License" box submits the dataset under CC0 1.0 Universal
            meta["license"] = "CC0-1.0 (MassIVE standard license; params.xml default.license = on)"
    record = {
        "accession": acc, "archive": archive, "link": link,
        "retrieved": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "metadata": meta, "files": files,
    }
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "intake.json").write_text(json.dumps(record, indent=1) + "\n")
    report(record)
    # the template records what intake detected; the completed copy (<acc>.json) adds what a
    # curator or the submitter supplied, so the two can be compared
    DATASETS.mkdir(parents=True, exist_ok=True)
    template = DATASETS / f"{acc}.template.json"
    template.write_text(json.dumps(draft_config(record), indent=1) + "\n")
    done = DATASETS / f"{acc}.json"
    print(f"\nTemplate: {template.relative_to(ROOT)}" + ("" if done.exists() else f"; complete it as {done.relative_to(ROOT)}"))
    return record


def report(rec: dict) -> None:
    m, files = rec["metadata"], rec["files"]
    gb = lambda n: f"{n / 1e9:.1f} GB" if n > 1e9 else f"{n / 1e6:.1f} MB"
    print(f"{rec['archive']} {rec['accession']}: {m.get('title')}")
    print(f"  license: {m.get('license') or 'not stated'} | organisms: {', '.join(m.get('organisms') or []) or 'not stated'}"
          f" | instruments: {', '.join(m.get('instruments') or []) or 'not stated'}")
    refs = [r for r in m.get("references") or [] if r.get("pubmed") or r.get("doi")]
    print(f"  publication: {refs or 'not linked in the archive record'}")
    by_role: dict[str, list[dict]] = {}
    for f in files:
        by_role.setdefault(f["role"], []).append(f)
    print("  files by role:")
    for role, fs in sorted(by_role.items()):
        fmts = sorted({f.get("format", "-") for f in fs})
        print(f"    {role:34s} {len(fs):3d} files, {gb(sum(f['size'] for f in fs)):>8s}  {', '.join(fmts)}")
    for f in files:
        if f.get("format", "").startswith(("HDExaminer", "ExMS2")) and f.get("details", {}).get("states"):
            d = f["details"]
            print(f"    {f['name']}: states {d['states']}, proteins {d['proteins']}, times {d['times']}")


def draft_config(rec: dict) -> dict:
    """A starting point for pipeline/datasets/<acc>.json; every unknown is marked."""
    seqs = {}
    for f in rec["files"]:
        if f.get("format") == "fasta":
            seqs.update(read_fasta(ROOT / f["local"]))
    ref = next((r for r in rec["metadata"].get("references") or [] if r.get("pubmed") or r.get("doi")), {})
    return {
        "accession": rec["accession"], "archive": rec["archive"],
        "status": "template written by intake.py; complete the fields marked NOT REPORTED",
        "license": rec["metadata"].get("license") or "NOT REPORTED",
        "citation": ref.get("text") or "NOT REPORTED",
        "pmid": str(ref["pubmed"]) if ref.get("pubmed") else None, "doi": ref.get("doi"),
        "sequences": {k: {"uniprot": "NOT REPORTED"} for k in seqs},
        "experiments": [
            {"key": f"{rec['accession']}|{f['name']}", "files": [f["name"]], "format": f["format"],
             "states": {s: {"label": "NOT REPORTED"} for s in f["details"].get("states", [])},
             # core conditions are required at registration: a value, or null with a reason and an author query
             "conditions": {k: {"value": "NOT REPORTED", "source": "NOT REPORTED", "reason": None, "author_query": None}
                            for k in ("d2o_percent", "pH", "temperature_C", "times_s", "replicates", "quench")}}
            for f in rec["files"] if f.get("role") == "uptake" and f.get("details", {}).get("states")
        ],
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
