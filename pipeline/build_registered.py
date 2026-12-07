"""Peptide-level HDX-MS entries registered by link (pipeline/intake.py).

For each pipeline/datasets/<accession>.json (completed by a curator from the intake
template), this module reads the processed files intake downloaded (data/raw/<accession>/),
parses them into one record shape, and builds:

  - one entry per experiment (states compared within one labeling experiment)
  - one view per protein of the experiment (the Explore tab; UniProt numbering)

Parsers: HDExaminer state data exports (xlsx, "Raw Data" sheet) and ExMS2 final tables
(xls, one per run). Values read from the files are "copied"; charge merging, replicate
statistics, the significance test and the residue projection are "computed here", with
the parameters stored in the view.

Called from build_entries.main().
"""

from __future__ import annotations

import glob
import json
import math
import re
import statistics
from collections import defaultdict
from pathlib import Path

from scipy import stats

import build_entries as be

DATASETS = be.ROOT / "pipeline" / "datasets"
N_FAST = 2  # N-terminal residues assumed to back-exchange completely (not measurable)

CLASSES = ["protected", "deprotected", "mixed", "no significant difference", "not tested"]
CONTACT_CUTOFF = 4.0  # Å, heavy atoms; contacts with ligands and other chains in a reference structure

# Reference structures met while building, for their own entries (build_entries.main):
# pdb -> {"entry": id, "struct": read_structure(), "linked": [linked entry rows], "view": first view id, "citation": str}
STRUCTURES: dict[str, dict] = {}


def three(letter: str) -> str:
    import gemmi
    return gemmi.expand_one_letter(letter, gemmi.ResidueKind.AA) or "UNK"


def n_exchangeable(seq: str) -> int:
    return max(0, len(seq) - N_FAST - seq[N_FAST:].count("P"))


def fmt_time(s: float) -> str:
    if s < 90:
        return f"{s:g} s"
    if s < 5400:
        return f"{s / 60:g} min"
    return f"{s / 3600:.3g} h"


# --- parsers: every record is one peptide, charge, state, replicate and time --------------


def parse_hdexaminer(path: Path) -> tuple[list[dict], dict]:
    """Records from an HDExaminer state data export, plus the authors' calls (copied):
    {(protein, start, end): {time_s: (p, significant)}} from the '# D vs % D' sheet."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = list(wb["Raw Data"].iter_rows(values_only=True))
    times, head = rows[0], rows[1]
    blocks = [i for i, h in enumerate(head) if h == "Start RT"]
    rep_of, seen = {}, defaultdict(int)
    for i in blocks:
        t = float(str(times[i]).rstrip("s"))
        seen[t] += 1
        rep_of[i] = (t, seen[t])
    out = []
    for r in rows[2:]:
        if not r or r[0] is None:
            continue
        for i in blocks:
            d = r[i + 2]
            if d is None:
                continue
            t, rep = rep_of[i]
            out.append({"protein": r[1], "state": str(r[0]), "start": int(r[2]), "end": int(r[3]), "seq": r[4],
                        "rt": be.num(r[5]), "z": int(r[6]), "max_d": be.num(r[7]), "time": t, "rep": rep,
                        "uptake": float(d), "weight": 1.0, "score": be.num(r[i + 6])})
    calls: dict = {}
    if "# D vs % D" in wb.sheetnames:
        rr = list(wb["# D vs % D"].iter_rows(values_only=True))
        groups, hdr = rr[1], rr[2]
        p_at = groups.index("T-Test") if "T-Test" in groups else None
        s_at = groups.index("Significant changes") if "Significant changes" in groups else None
        if p_at is not None and s_at is not None:
            n = s_at - p_at
            for r in rr[3:]:
                if not r or r[0] is None or r[2] is None:
                    continue
                key = (r[1], int(r[2]), int(r[3]))
                calls[key] = {float(hdr[p_at + j]): (be.num(r[p_at + j]), r[s_at + j] == "Y") for j in range(n)
                              if hdr[p_at + j] is not None and r[s_at + j] in ("Y", "N")}
    return out, calls


def parse_exms2(paths: list[Path], pattern: str) -> list[dict]:
    """Records from ExMS2 final tables (one per run); state, time and replicate come from
    the file name. The tables are the program's unfiltered output. Each charge state is
    weighted by its summed isotope envelope amplitudes when charges are merged."""
    import xlrd
    rx = re.compile(pattern)
    out = []
    for p in paths:
        m = rx.search(p.name)
        if not m:
            continue  # e.g. undeuterated pool files
        t = float(m["time"]) * (60 if m["unit"] == "min" else 1)
        sh = xlrd.open_workbook(p).sheet_by_index(0)
        head = [str(sh.cell_value(0, j)) for j in range(sh.ncols)]
        c = {h: head.index(h) for h in ("Sequence", "START", "END", "Charge", "maxD", "Delta Mass")}
        amp0 = next(j for j, h in enumerate(head) if h.startswith("Isotopic Envelope Amplitudes"))
        for i in range(1, sh.nrows):
            seq = sh.cell_value(i, c["Sequence"])
            st, en = int(sh.cell_value(i, c["START"])), int(sh.cell_value(i, c["END"]))
            d = be.num(sh.cell_value(i, c["Delta Mass"]))
            if d is None:
                continue
            amps = [be.num(sh.cell_value(i, j)) for j in range(amp0, sh.ncols)]
            out.append({"protein": None, "state": m["state"], "start": st, "end": en, "seq": seq, "rt": None,
                        "z": int(sh.cell_value(i, c["Charge"])), "max_d": be.num(sh.cell_value(i, c["maxD"])),
                        "time": t, "rep": int(m["rep"]), "uptake": d, "weight": sum(a for a in amps if a) or 0.0, "score": None})
    return out


def exms2_pf(path: Path) -> dict[int, tuple[float, float]]:
    """Copied residue log10(PF) values with uncertainty (deposited FASTA numbering) from the
    protection factor sheet. Its peptide ranges are overlap fragments, not measured peptides."""
    import openpyxl
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)["Protection factors (Kin->FL)"]
    return {int(r[0]): (float(r[5]), float(r[6])) for r in ws.iter_rows(min_row=2, values_only=True) if r[0] is not None}


# --- analysis -------------------------------------------------------------------------------


def merge(records: list[dict]) -> dict[tuple, dict]:
    """(state, start, end, rep, time) -> uptake with charge states merged (weighted mean;
    plain mean when no weights)."""
    g = defaultdict(list)
    for r in records:
        g[(r["state"], r["start"], r["end"], r["rep"], r["time"])].append(r)
    out = {}
    for k, rs in g.items():
        w = [max(r["weight"], 0.0) for r in rs]
        tot = sum(w)
        u = sum(r["uptake"] * x for r, x in zip(rs, w)) / tot if tot > 0 else statistics.fmean(r["uptake"] for r in rs)
        out[k] = {"uptake": u, "charges": sorted({r["z"] for r in rs})}
    return out


def test_cell(a: list[float], b: list[float], n_ex: int, crit: dict, limit: float | None) -> tuple[float, float | None, bool]:
    """(dD = mean b - mean a, p, significant) under the declared criteria."""
    d = statistics.fmean(b) - statistics.fmean(a)
    var = statistics.variance(a) + statistics.variance(b)
    if var == 0:
        return d, None, False  # identical replicate values: the t-test is undefined, so not significant
    p = float(stats.ttest_ind(b, a, equal_var=crit["test"] == "student").pvalue)
    ok = p < crit["alpha"]
    if crit["test"] == "hybrid":
        ok = ok and limit is not None and abs(d) > limit
    if crit.get("min_abs_da") is not None:
        ok = ok and abs(d) >= crit["min_abs_da"]
    if crit.get("min_abs_pct") is not None:
        ok = ok and n_ex > 0 and abs(d) / n_ex * 100 >= crit["min_abs_pct"]
    return d, p, bool(ok)


def classify(rs: list[list]) -> str:
    if not rs:
        return "not tested"
    neg = any(x[3] and x[1] < 0 for x in rs)
    pos = any(x[3] and x[1] > 0 for x in rs)
    return "mixed" if neg and pos else "protected" if neg else "deprotected" if pos else "no significant difference"


def project(peptides: list[dict], classes: dict, results: dict, length: int, bin_id: str | None = None) -> dict:
    """Residue projection (default method): a residue takes the classes of the tested
    peptides whose exchangeable span covers it; its value is the 1/length-weighted mean of
    ΔD / N_ex of those peptides (at bin_id, or at each peptide's time of largest |ΔD|)."""
    out = {}
    for pos in range(1, length + 1):
        cov = [p for p in peptides if p["start"] + N_FAST <= pos <= p["end"] and results.get(p["id"])]
        if not cov:
            continue
        cls_set, num, den = set(), 0.0, 0.0
        for p in cov:
            rs = results[p["id"]]
            if bin_id is None:
                c = classes[p["id"]]
                pick = max(rs, key=lambda x: abs(x[1]))
            else:
                pick = next((x for x in rs if x[0] == bin_id), None)
                if pick is None:
                    continue
                c = ("protected" if pick[1] < 0 else "deprotected") if pick[3] else "no significant difference"
            cls_set.add(c)
            if p["n_ex"] > 0:
                w = 1 / len(p["seq"])
                num += w * pick[1] / p["n_ex"]
                den += w
        if not cls_set:
            continue
        sig = cls_set - {"no significant difference", "not tested"}
        cls = "no significant difference" if not sig else sig.pop() if len(sig) == 1 and "mixed" not in sig else "mixed"
        out[str(pos)] = {"class": cls, "value": round(num / den, 4) if den else None, "n_peptides": len(cov)}
    return out


# --- build ----------------------------------------------------------------------------------


def build_all(revision: dict) -> list[tuple[list[dict], dict, list[tuple[dict, dict]]]]:
    """[(views, entry, [(protein summary, index row)])] for every completed dataset."""
    out = []
    for cfg_path in sorted(DATASETS.glob("*.json")):
        if cfg_path.name.endswith(".template.json"):
            continue
        cfg = json.loads(cfg_path.read_text())
        intake = json.loads((be.RAW / cfg["accession"] / "intake.json").read_text())
        for exp in cfg["experiments"]:
            out.append(build_experiment(cfg, exp, intake, revision))
    return out


def fasta(acc: str, rel: str) -> dict[str, str]:
    out, key = {}, None
    for line in (be.RAW / acc / rel).read_text().splitlines():
        line = line.strip()
        if line.startswith(">"):
            key = line[1:].split()[0]
            out[key] = ""
        elif key:
            out[key] += line
    return out


# Registry metadata and values computed here are CC0-1.0 (SPDX ID). Deposited files keep their
# archive's license; UniProt-derived fields keep UniProt's CC-BY-4.0.
REGISTRY_LICENSE = "CC0-1.0"


def license_note(archive: str, acc: str, cfg: dict) -> str:
    return (f"Registry metadata and values computed here: CC0-1.0. Deposited files: {archive} {acc}, {cfg['license']}. "
            "UniProt-derived fields (protein names, genes, organisms, UniProt mappings): CC-BY-4.0, UniProt Consortium.")


CORE_CONDITIONS = ("d2o_percent", "pH", "temperature_C", "times_s", "replicates", "quench")


def check_core(cfg: dict, exp: dict) -> None:
    """Registration rule (schema 0.3.0): each core condition holds a value, or null with a reason
    and an author query; every protein has a construct description; significance criteria are
    declared. No silent nulls."""
    problems = []
    cond = exp.get("conditions", {})
    for k in CORE_CONDITIONS:
        c = cond.get(k)
        if c is None or c.get("value") == "NOT REPORTED":
            problems.append(f"condition {k} is missing")
        elif c.get("value") in (None, "", []) and not (c.get("reason") and c.get("author_query")):
            problems.append(f"condition {k} is null without a reason and an author query")
    for name, p in exp.get("proteins", {}).items():
        if not p.get("construct"):
            problems.append(f"protein {name} has no construct description")
    if not cfg.get("criteria", {}).get("test"):
        problems.append("significance criteria are not declared")
    if problems:
        raise SystemExit(f"{exp['key']}: registration incomplete:\n  " + "\n  ".join(problems))


def ranges(xs: list[int]) -> list[list[int]]:
    out: list[list[int]] = []
    for x in sorted(xs):
        if out and x == out[-1][1] + 1:
            out[-1][1] = x
        else:
            out.append([x, x])
    return out


def reference_structure(ref: dict, exp: dict, prot: dict, construct: str, unp_off: int) -> dict:
    """One reference structure mapped to one protein of an experiment (L3: mapping to
    structural models). The construct is aligned to the chain of the entity that maps to the
    protein's UniProt accession; contacts with every other component are computed here."""
    pdb = ref["pdb"]
    st = be.read_structure(pdb, prot["uniprot"])
    mapping, mism = be.align(construct, st["sequence"])
    by_label = {p["pos"]: p for p in st["positions"]}
    modeled = {c for c, s in mapping.items() if by_label.get(s, {}).get("modeled")}
    in_sample = {p["uniprot"] for p in exp["proteins"].values()}
    state_ligands = {s["ligand"] for s in exp["states"].values() if s.get("ligand")}
    partners = ref.get("partners", {})  # structure entity id -> state ligand it represents

    def role_of(kind: str, key: str, ent: dict | None) -> str:
        if kind == "copy":
            return "other copy in the structure"
        if kind == "ligand":
            return "HDX state ligand" if key in state_ligands else "not in the HDX sample"
        if ent and ent["uniprot"] in in_sample:
            return "in both HDX states"
        return "HDX state ligand" if partners.get(key) in state_ligands else "not in the HDX sample"

    names = {p["uniprot"]: p["name"] for p in exp["proteins"].values()}

    def short(e: dict) -> str:
        """protein name as the experiment uses it, the state ligand it represents, the UniProt gene name, or the PDB description"""
        if e["uniprot"] in names:
            return names[e["uniprot"]]
        if e["id"] in partners:
            return partners[e["id"]]
        if e["uniprot"] and f"uniprot_{e['uniprot'].lower()}" in be.LOCK:
            gene = json.loads((be.RAW / be.LOCK[f"uniprot_{e['uniprot'].lower()}"]["file"]).read_text()).get("genes", [{}])[0]
            if "geneName" in gene:
                return gene["geneName"]["value"]
        return e["description"] or f"entity {e['id']}"

    ents = {e["id"]: e for e in st["entities"]}
    found = be.contacts(pdb, st["chain"]["id"], {s: c for c, s in mapping.items()}, role_of, CONTACT_CUTOFF)
    for c in found:
        if c["kind"] == "polymer":
            e = ents[c["ccd"].removeprefix("entity_")]
            copy = c["role"] == "other copy in the structure"
            c["label"] = f"{short(e)} (other copy)" if copy else short(e)
            c["name"] = f"{e['description']} (other copy in the structure)" if copy else e["description"]
    chains = [{"id": c, "entity": e["id"], "description": e["description"], "name": short(e),
               "role": "mapped" if e["id"] == st["entity"] else role_of("polymer", e["id"], e)}
              for e in st["entities"] for c in e["chains"]]
    absent = [e for e in st["entities"] if e["id"] != st["entity"] and role_of("polymer", e["id"], e) == "not in the HDX sample"]
    span = lambda a, b: f"{a}" if a == b else f"{a} to {b}" if a < 0 else f"{a}–{b}"
    gaps = [span(a - unp_off, b - unp_off) for a, b in ranges([c for c in mapping if c not in modeled])]
    notes = [f"sequence differs from the HDX construct at UniProt position {m['construct_pos'] - unp_off}: "
             f"{m['construct']} (construct) vs {m['structure']} (structure)" for m in mism]
    notes.append(f"{len(modeled)} of {len(construct)} construct residues are modeled in chain {st['chain']['id']}"
                 + (f"; residues {', '.join(gaps[:6])}{' and others' if len(gaps) > 6 else ''} are not modeled and have no 3D color" if gaps else ""))
    if len(st["copies"]) > 1:
        notes.append(f"the structure holds {len(st['copies'])} copies of {prot['name']} (chains {', '.join(st['copies'])}); "
                     f"all are colored, and the lanes and contacts use chain {st['chain']['id']}")
    notes += [f"contains {short(e)} (chains {', '.join(e['chains'])}), which is not in this HDX sample" for e in absent]
    return {
        "pdb": pdb, "entry": be.mint_id(f"{pdb}|structure"), "state": ref["state"], "title": st["title"], "method": st["method"],
        "resolution": st["resolution"], "ligands": st["ligands"], "chain": st["chain"], "copies": st["copies"], "chains": chains,
        "label_asym_id": st["label_asym_id"],
        "label_of": {str(k): v for k, v in mapping.items()},
        "auth_of": {str(k): by_label[v]["seq"] for k, v in mapping.items() if v in by_label},
        "unmodeled_ranges": ranges([c for c in mapping if c not in modeled]),
        "mismatches": mism, "ligand_contacts": found, "notes": notes, "source": ref["source"],
        "_struct": st,
    }


def build_experiment(cfg: dict, exp: dict, intake: dict, revision: dict):
    check_core(cfg, exp)
    acc, archive = cfg["accession"], cfg["archive"]
    base = be.RAW / acc
    files = {(f["folder"] + "/" if f["folder"] else "") + f["name"]: f for f in intake["files"]}
    entry_id = be.mint_id(f"{exp['key']}|HDX-MS peptide")
    crit = cfg["criteria"]

    # --- parse
    calls: dict = {}
    if cfg["format"] == "hdexaminer":
        records = []
        for fn in exp["files"]:
            rs, cs = parse_hdexaminer(base / fn)
            records += rs
            calls |= cs
        uptake_files = exp["files"]
    else:
        pf = exms2_pf(base / exp["protection_factors"])
        paths = sorted(Path(p) for p in glob.glob(str(base / "search" / "*ExMS2_FinalTable.xls")))
        records = parse_exms2(paths, exp["file_pattern"])
        only = next(iter(exp["proteins"]))
        for r in records:
            r["protein"] = only
        uptake_files = [f"search/{p.name}" for p in paths if re.search(exp["file_pattern"], p.name)]

    state_ids = list(exp["states"])
    a_state = exp["reference_state"]
    b_state = next(s for s in state_ids if s != a_state)
    views, index_rows, entities = [], [], []
    all_structs: dict[str, dict] = {}  # pdb -> first mapped structure record, for the entry
    checks = []

    for label, prot in exp["proteins"].items():
        construct = fasta(acc, prot["fasta"])[prot["fasta_key"]]
        protein, unp_map = be.uniprot_record(prot["uniprot"], construct)
        # data numbering -> construct position. HDExaminer exports use UniProt numbering
        # (tag residues <= 0); ExMS2 tables use the deposited FASTA numbering.
        unp_off = unp_map["construct_begin"] - unp_map["unp_begin"]  # construct pos = UniProt pos + unp_off
        data_off = unp_off if cfg["format"] == "hdexaminer" else 0
        recs = [dict(r, start=r["start"] + data_off, end=r["end"] + data_off) for r in records if r["protein"] == label]
        bad = [r for r in recs if construct[r["start"] - 1:r["end"]] != r["seq"]]
        if len(bad) > 0.02 * len(recs):
            raise SystemExit(f"{exp['key']} {label}: {len(bad)} of {len(recs)} records do not match the construct sequence")
        recs = [r for r in recs if r not in bad]
        checks.append(f"{label}: {len(recs)} records match the deposited sequence; {len(bad)} excluded")

        merged = merge(recs)
        times = sorted({k[4] for k in merged})
        bins = [{"id": f"t{i + 1}", "label": fmt_time(t), "t_s": t, "n_times": 1} for i, t in enumerate(times)]
        bin_of = {t: b["id"] for t, b in zip(times, bins)}

        # peptides (identification summary as observed in the uptake tables)
        keys = sorted({(k[1], k[2]) for k in merged})
        info = {}
        for r in recs:
            i = info.setdefault((r["start"], r["end"]), {"rt": [], "max_d": set(), "score": []})
            if r["rt"] is not None:
                i["rt"].append(r["rt"])
            if r["max_d"] is not None:
                i["max_d"].add(r["max_d"])
            if r["score"] is not None:
                i["score"].append(r["score"])
        peptides = []
        for n, (st, en) in enumerate(keys):
            seq = construct[st - 1:en]
            i = info[(st, en)]
            peptides.append({
                "id": f"p{n + 1:03d}", "start": st, "end": en, "seq": seq, "n_ex": n_exchangeable(seq),
                "n_pro": seq[N_FAST:].count("P"), "n_term_excluded": N_FAST,
                "max_reported": max(i["max_d"]) if i["max_d"] else None,
                "conf": round(max(i["score"]), 3) if i["score"] else None,
                "rt_min": round(statistics.fmean(i["rt"]), 2) if i["rt"] else None,
                "charges": sorted({z for k, v in merged.items() if (k[1], k[2]) == (st, en) for z in v["charges"]}),
                "states": [s for s in state_ids if any(k[0] == s and (k[1], k[2]) == (st, en) for k in merged)],
            })
        pid = {(p["start"], p["end"]): p["id"] for p in peptides}
        nex = {p["id"]: p["n_ex"] for p in peptides}

        uptake = {s: defaultdict(list) for s in state_ids}
        for (s, st, en, rep, t), v in merged.items():
            uptake[s][pid[(st, en)]].append([bin_of[t], rep, t, round(v["uptake"], 4), None])
        for s in uptake:
            for p in uptake[s]:
                uptake[s][p].sort(key=lambda x: (x[2], x[1]))

        def vals(s, p, b):
            return [x[3] for x in uptake[s].get(p, []) if x[0] == b]

        repro = {}
        for s in state_ids:
            sds = sorted(statistics.stdev(v) for p in uptake[s] for b in bins if len(v := vals(s, p, b["id"])) >= 2)
            reps = sorted({x[1] for p in uptake[s] for x in uptake[s][p]})
            repro[s] = {"n_points": len(sds), "median_sd_da": round(statistics.median(sds), 4) if sds else None,
                        "p95_sd_da": round(sds[int(0.95 * (len(sds) - 1))], 4) if sds else None,
                        "pooled_sd_da": round(math.sqrt(statistics.fmean([x * x for x in sds])), 4) if sds else None,
                        "replicates": reps}

        # significance test under the declared criteria (authors' where available)
        cells, sq = [], []
        for p in pid.values():
            for b in bins:
                a, c = vals(a_state, p, b["id"]), vals(b_state, p, b["id"])
                if len(a) >= 2 and len(c) >= 2:
                    cells.append((p, b["id"], a, c))
                    sq += [statistics.variance(a), statistics.variance(c)]
        n = min(len(repro[a_state]["replicates"]), len(repro[b_state]["replicates"]))
        s_pooled = math.sqrt(statistics.fmean(sq)) if sq else None
        df = 2 * n - 2
        limit = (stats.t.ppf(1 - crit["alpha"] / 2, df) * s_pooled * math.sqrt(2 / n)) if (s_pooled and n >= 2) else None
        results = defaultdict(list)
        for p, b, a, c in cells:
            d, pv, sig = test_cell(a, c, nex[p], crit, limit)
            results[p].append([b, round(d, 4), float(f"{pv:.3e}") if pv is not None else None, sig])
        classes = {p: classify(results.get(p, [])) for p in pid.values()}
        residue = project(peptides, classes, results, len(construct))

        # the authors' own calls (copied), and agreement with the test run here
        authors, agree, total = {}, 0, 0
        for p in peptides:
            key = (label, p["start"] - data_off, p["end"] - data_off)
            if key not in calls:
                continue
            authors[p["id"]] = [[bin_of[t], v[1]] for t, v in sorted(calls[key].items()) if t in bin_of]
            mine = {x[0]: x[3] for x in results.get(p["id"], [])}
            for b, s in authors[p["id"]]:
                if b in mine:
                    total += 1
                    agree += mine[b] == s

        author_lane = None
        if cfg["format"] == "exms2":
            # copied residue log10(PF) ratios (FASTA numbering = construct numbering here)
            author_lane = {"id": "authors_pf", "label": "Authors' log10 PF", "unit": "log10",
                           "source": f"{exp['protection_factors']}, sheet 'Protection factors (Kin->FL)'",
                           "values": {str(k): v[0] for k, v in pf.items()}, "uncertainty": {str(k): v[1] for k, v in pf.items()}}

        comp_id = f"{a_state}_vs_{b_state}"
        comparison = {
            "id": comp_id, "a": a_state, "b": b_state, "replicates": repro[b_state]["replicates"], "n": n,
            "s_pooled_da": round(s_pooled, 4) if s_pooled else None, "df": df, "limit_da": round(limit, 4) if limit else None,
            "alpha": crit["alpha"], "criteria": crit, "results": dict(results), "classes": classes,
            "counts": {c: sum(1 for v in classes.values() if v == c) for c in CLASSES},
            "residue": residue,
            "authors": authors or None,
            "authors_agreement": {"agree": agree, "total": total} if total else None,
        }
        view_id = be.mint_id(f"{exp['key']}|{prot['uniprot']}|view", prefix="view")
        structures = [reference_structure(r, exp, prot, construct, unp_off) for r in exp.get("structures", [])]
        for x in structures:
            reg = STRUCTURES.setdefault(x["pdb"], {"entry": x["entry"], "struct": x["_struct"], "linked": [], "view": view_id,
                                                   "citation": cfg["citation"]})
            if not any(l["entry"] == entry_id for l in reg["linked"]):
                reg["linked"].append({"entry": entry_id, "method": "HDX-MS (peptide level)",
                                      "basis": f"reference structure for {exp['title']}"})
            all_structs.setdefault(x["pdb"], x)
        cond = exp["conditions"]
        chain = {"id": "A", "entity_description": protein["name"],
                 "positions": [{"pos": i + 1, "compId": three(ch), "letter": ch, "seq": i + 1 - unp_off} for i, ch in enumerate(construct)],
                 "secondary": []}
        covered = {i for p in peptides for i in range(p["start"], p["end"] + 1)}
        lengths = [len(p["seq"]) for p in peptides]
        summary = {"n_peptides": len(peptides), "coverage": round(len(covered) / len(construct), 3),
                   "mean_length": round(statistics.fmean(lengths), 1) if lengths else None,
                   "redundancy": round(sum(lengths) / len(covered), 2) if covered else None}
        artifacts = [
            {"id": "a_archive", "kind": "artifact", "entry": entry_id, "short": f"{archive} {acc}", "level": "L0",
             "title": f"Raw files in {archive} {acc} (cited, not copied)", "format": "archive", "uri": intake["link"],
             "sha256": None, "license": cfg["license"], "held": False},
            *[{"id": f"a_up_{i + 1:03d}", "kind": "artifact", "entry": entry_id,
               "short": Path(fn).name[:40] if len(uptake_files) <= 3 else f"{len(uptake_files)} ExMS2 tables", "level": "L1",
               "title": f"Uptake table (copied): {Path(fn).name}", "format": files[fn].get("format", "-"),
               "uri": files[fn]["url"], "sha256": files[fn].get("sha256"), "license": cfg["license"], "held": False}
              for i, fn in enumerate(uptake_files)],
            {"id": "a_view", "kind": "artifact", "entry": None, "short": "view record", "level": "L2",
             "title": "Merged uptake, replicate statistics, significance test and residue projection (computed here)",
             "format": "json", "uri": f"views/{view_id}.json", "sha256": None, "license": REGISTRY_LICENSE, "held": True},
            *[{"id": f"a_pdb_{x['pdb'].lower()}", "kind": "artifact", "entry": x["entry"], "short": f"PDB {x['pdb']}", "level": "L2",
               "title": f"PDB {x['pdb']}: {x['method'].lower()}, {x['resolution']} Å (reference structure, copied from RCSB)",
               "format": "mmcif", "uri": be.lock_uri(f"pdb_{x['pdb'].lower()}"), "sha256": be.LOCK[f"pdb_{x['pdb'].lower()}"]["sha256"],
               "license": "CC0-1.0", "held": True} for x in structures],
        ]
        runs = [
            {"id": "r_process", "software": cfg["processing"]["software"]["value"], "version": None,
             "description": cfg["processing"]["uptake"]["value"], "inputs": ["a_archive"],
             "outputs": [a["id"] for a in artifacts if a["id"].startswith("a_up_")], "parsed_from": cfg["processing"]["software"]["source"]},
            {"id": "r_build", "software": "hdx-data-repo pipeline/build_registered.py", "version": be.VERSION,
             "description": "merge charge states; replicate SD; significance test; residue projection",
             "inputs": [a["id"] for a in artifacts if a["id"].startswith("a_up_")], "outputs": ["a_view"], "parsed_from": "this repository"},
            *([{"id": "r_map", "software": "hdx-data-repo pipeline/build_registered.py", "version": be.VERSION,
                "description": f"Map residue values onto reference structures by sequence alignment; contacts within {CONTACT_CUTOFF:g} Å",
                "inputs": [f"a_pdb_{x['pdb'].lower()}" for x in structures], "outputs": ["a_view"], "parsed_from": "this repository"}]
              if structures else []),
        ]
        params = {
            "merge": {"method": "weighted mean of uptake across charge states" + (
                "; weight = summed isotope envelope amplitudes (ExMS2)" if cfg["format"] == "exms2" else "; equal weights (no intensities in the export)")},
            "differential": {"test": crit["test"], "alpha": crit["alpha"], "min_abs_da": crit.get("min_abs_da"),
                             "min_abs_pct": crit.get("min_abs_pct"), "source": crit["source"], "text": crit["text"],
                             "pct_basis": "percent of N_ex = length - 2 - prolines after position 2"},
            "projection": {"method": "a residue takes the classes of the tested peptides whose exchangeable span covers it (first 2 residues excluded)",
                           "value": "1/length-weighted mean of ΔD / N_ex of the covering peptides"},
            "max_uptake": {"n_term_excluded": N_FAST, "theoretical": "N_ex = length - 2 - prolines after position 2",
                           "fully_deuterated": "not available (no control deposited)"},
            "ligand_contacts": {"cutoff_angstrom": CONTACT_CUTOFF, "excluded_components": [],
                                **({"method": "residues of the mapped chain with a heavy atom within the cutoff of a heavy atom of a ligand or of another chain (same model, no symmetry mates)",
                                    "status": "a contact marks proximity in a deposited model; it is not an HDX observation"} if structures else {})},
            **({"mapping": {"method": "construct aligned to the chain of the entity mapped to the protein's UniProt accession (_struct_ref); difflib, blocks > 5 residues",
                            "coloring": "every copy of that entity is colored; other chains are drawn in light gray"}} if structures else {}),
            "time_bins": {"relative_tolerance": 0},
        }
        d = lambda id_, label_, tier, inputs, op=None: {
            "id": id_, "label": label_, "tier": tier, "entry": entry_id, "value": None, "unit": None, "inputs": inputs,
            "runs": ["r_process"] + (["r_build"] if tier == "computed" else []), "raw": "pipelines", "operation": op,
            "code": "pipeline/build_registered.py" if tier == "computed" else None, "check": f"jq '.peptides | length' web/public/views/{view_id}.json"}
        up_in = [{"artifact": a["id"], "fields": ["uptake"], "rows": []} for a in artifacts if a["id"].startswith("a_up_")][:1]
        derivations = [
            d("plot:peptide_map", "Peptide map", "copied", up_in, "Peptides with at least one uptake value in either state."),
            d("plot:uptake", "Uptake curves", "computed", up_in, params["merge"]["method"]),
            d("plot:repro", "Replicate spread", "computed", up_in, "Standard deviation over replicates per peptide and time."),
            d("plot:woods", "Woods plot", "computed", up_in, crit["text"]),
            d("plot:volcano", "Volcano plot", "computed", up_in, crit["text"]),
            d("plot:chiclet", "ΔD per peptide and time", "computed", up_in, crit["text"]),
            d("color:class", "Residue classes", "computed", up_in, params["projection"]["method"]),
            d("color:value", "ΔD per amide", "computed", up_in, params["projection"]["value"]),
            d("color:coverage", "Coverage", "computed", up_in, "Peptides with data covering each residue."),
        ]
        if structures:
            for x in derivations:
                if x["id"].startswith("color:"):
                    x["runs"] = x["runs"] + ["r_map"]
        for x in structures:
            pin = f"a_pdb_{x['pdb'].lower()}"
            derivations.append({**d(f"structure:coords:{x['pdb']}", f"Structure coordinates ({x['pdb']})", "copied",
                                    [{"artifact": pin, "fields": ["whole file"], "rows": []}], f"Copied from RCSB ({x['source']})."),
                                "entry": x["entry"], "runs": [], "raw": "deposited", "check": f"shasum -a 256 web/public/structures/{x['pdb']}.cif"})
            for c in x["ligand_contacts"]:
                derivations.append({**d(f"lane:contacts:{x['pdb']}:{c['ccd']}", f"{c['label']} contacts in {x['pdb']} (L3)", "computed",
                                        [{"artifact": pin, "fields": ["_atom_site"], "rows": c["chains"] or [c["ccd"]]}],
                                        params["ligand_contacts"]["method"] + f"; cutoff {CONTACT_CUTOFF:g} Å"),
                                    "runs": ["r_map"],
                                    "check": f"jq '.structures[] | select(.pdb==\"{x['pdb']}\") | .ligand_contacts[] | select(.ccd==\"{c['ccd']}\")' web/public/views/{view_id}.json"})
        if author_lane:
            derivations.append(d("lane:authors_pf", author_lane["label"], "copied",
                                 [{"artifact": "a_archive", "fields": ["Significant log10(PF)"], "rows": []}], author_lane["source"]))
        view = {
            "schema_version": be.VERSION, "id": view_id, "kind": "peptide", "name": f"{prot['name']} · {exp['name']}",
            "title": exp["title"], "grouping": f"{prot['name']} in experiment {exp['name']} ({archive} {acc}).",
            "members": [{"id": entry_id, "kind": "hdx", "method": "HDX-MS (peptide)", "title": exp["title"]}],
            "protein": {"name": prot["name"], "origin": "natural protein", "topology": None, "uniprot": prot["uniprot"], "organism": protein["organism"]},
            "construct": {"sequence": construct, "note": prot["construct"]},
            "numbering": {"label": f"UniProt {prot['uniprot']}", "offset": unp_off},
            "labeling_conditions": {"temperature_K": (cond["temperature_C"]["value"] + 273.15) if cond["temperature_C"]["value"] is not None else None,
                                    "pH_read": cond["pH"]["value"], "d2o_saturation": (cond["d2o_percent"]["value"] / 100) if cond["d2o_percent"]["value"] else None},
            "experiment_conditions": cond,
            "states": [{"id": s, "label": exp["states"][s]["label"], "ligand": exp["states"][s].get("ligand"),
                        "replicates": repro[s]["replicates"], "n_peptides": len(uptake[s]),
                        "pdb": next((x["pdb"] for x in structures if x["state"] == s), None),
                        "inferred": exp["states"][s].get("inferred")} for s in state_ids],
            "chain": chain, "structures": [{k: v for k, v in x.items() if k != "_struct"} for x in structures], "time_bins": bins, "peptides": peptides,
            "uptake": {s: dict(uptake[s]) for s in state_ids},
            "uptake_columns": ["time_bin", "replicate", "time_s", "uptake_da_uncorrected", "uptake_corrected"],
            "fd": {s: {} for s in state_ids}, "reproducibility": repro, "comparisons": [comparison],
            "author_lanes": [author_lane] if author_lane else [],
            "summary": summary, "parameters": params,
            "identification_protocol": f"{cfg['identification']['software']['value']}: {cfg['identification']['criteria']['value']}.",
            "external_refs": {k: v for k, v in {
            **({"zenodo": acc.split(".", 1)[1]} if archive == "Zenodo" else {archive.lower(): acc}),
            "data_doi": intake["metadata"].get("dataset_doi"), "doi": cfg["doi"], "pmid": cfg["pmid"]}.items() if v},
            "artifacts": artifacts, "runs": runs, "metrics": [], "derivations": derivations,
            "license": REGISTRY_LICENSE, "license_note": license_note(archive, acc, cfg), "citation": cfg["citation"],
        }
        views.append(view)
        entities.append({"id": f"pe_{len(entities) + 1}", "description": protein["name"], "construct": prot["construct"],
                         "sequence": construct, "source_organisms": [{"scientific_name": protein["organism"], "ncbi_taxonomy_id": protein["taxon_id"]}],
                         "mutations": [f"{m['uniprot']}{m['unp_pos']}{m['construct']}" for m in unp_map["mismatches"]], "uniprot_mappings": [unp_map], "view": view_id, "summary": summary,
                         "authors_agreement": comparison["authors_agreement"]})
        index_rows.append((protein, {
            "id": entry_id, "name": exp["name"], "title": exp["title"], "method": "HDX-MS (peptide)",
            "experiment_type": exp.get("experiment_type"),
            "samples": len(state_ids), "constructs": [exp["states"][s]["label"] for s in state_ids],
            "structures": [{"pdb": x["pdb"], "entry": x["entry"], "state": x["state"]} for x in structures], "raw": f"{archive} {acc}", "view": view_id,
            "conditions": {"d2o_percent": cond["d2o_percent"]["value"], "pH": cond["pH"]["value"], "pH_kind": cond["pH"].get("kind"),
                           "temperature_C": cond["temperature_C"]["value"], "times_s": cond["times_s"]["value"],
                           "replicates": n, "partners": [p["name"] for k, p in exp["proteins"].items() if k != label]},
            "summary": summary,
        }))

    entry = {
        "schema_version": be.VERSION, "id": entry_id, "kind": "hdx", "state": "active", "revision": revision,
        "title": exp["title"], "method": "HDX-MS (peptide level)", "method_source": "archive record", "license": REGISTRY_LICENSE, "license_note": license_note(archive, acc, cfg),
        "polymer_entities": entities,
        # people and organizations; ORCID and ROR iDs are not in the archive records and stay empty until supplied
        "contributors": [{"name": n, "role": "archive submitter", "orcid": None} for n in dict.fromkeys(intake["metadata"].get("submitters") or [])],
        "publisher": {"name": "Prism project, Astera Institute", "ror": None},
        "ligands_by_sample": {s: exp["states"][s].get("ligand") for s in state_ids},
        "hdx": {"samples": [{
            "id": s, "polymer_entity": ",".join(e["id"] for e in entities), "state": exp["states"][s]["label"],
            "ligand": exp["states"][s].get("ligand"), "replicates": views[0]["reproducibility"][s]["replicates"],
            "pH": exp["conditions"]["pH"]["value"], "pH_kind": exp["conditions"]["pH"].get("kind"),
            "temperature_kelvin": views[0]["labeling_conditions"]["temperature_K"],
            "d2o_saturation": views[0]["labeling_conditions"]["d2o_saturation"],
            "buffer": exp["conditions"]["buffer"]["value"], "labeling_times_s": exp["conditions"]["times_s"]["value"],
            "source": {"artifact": "a_archive", "rows": [s]}} for s in state_ids]},
        "artifacts": artifact_records(intake, cfg) + [
            {"id": f"a_pdb_{p.lower()}", "name": f"{p}.cif", "level": "L2", "type": "model", "format": "mmcif",
             "uri": be.lock_uri(f"pdb_{p.lower()}"), "size_bytes": be.LOCK[f"pdb_{p.lower()}"]["bytes"],
             "sha256": be.LOCK[f"pdb_{p.lower()}"]["sha256"], "license": "CC0-1.0", "stored": True, "role": "reference structure"}
            for p in all_structs],
        "runs": [
            {"id": "r_id", "software_name": cfg["identification"]["software"]["value"], "software_version": None, "command": None,
             "parameters": {"criteria": cfg["identification"]["criteria"]["value"]}, "inputs": [], "outputs": []},
            {"id": "r_process", "software_name": cfg["processing"]["software"]["value"], "software_version": None, "command": None,
             "parameters": {"uptake": cfg["processing"]["uptake"]["value"], "review": cfg["processing"]["review"]["value"]}, "inputs": [], "outputs": []},
            {"id": "r_build", "software_name": "hdx-data-repo pipeline/build_registered.py", "software_version": be.VERSION,
             "command": "python pipeline/build_entries.py", "parameters": views[0]["parameters"]["differential"], "inputs": [],
             "outputs": [{"model": f"{entry_id}_m_001"}]},
            *([{"id": "r_map", "software_name": "hdx-data-repo pipeline/build_registered.py", "software_version": be.VERSION,
                "command": "python pipeline/build_entries.py", "parameters": {k: views[0]["parameters"][k] for k in ("mapping", "ligand_contacts")},
                "inputs": [], "outputs": []}] if all_structs else []),
        ],
        "models": [{
            "id": f"{entry_id}_m_001", "revision_number": 1, "title": f"Differential classes, {exp['states'][a_state]['label']} vs {exp['states'][b_state]['label']}",
            "model_type": "HDX differential set", "purpose": "Model Building", "model_source": "ext", "authors": ["this repository"],
            "run": "r_build", "source": {"artifact": "a_archive"}, "residue_data": None, "metrics": []}],
        "external_refs": {k: v for k, v in {
            **({"zenodo": acc.split(".", 1)[1]} if archive == "Zenodo" else {archive.lower(): acc}),
            "data_doi": intake["metadata"].get("dataset_doi"), "doi": cfg["doi"], "pmid": cfg["pmid"]}.items() if v},
        "view": views[0]["id"], "views": [{"view": v["id"], "protein": v["protein"]["name"], "uniprot": v["protein"]["uniprot"]} for v in views],
        "linked_entries": [{"entry": x["entry"], "method": x["method"], "basis": f"reference structure PDB {p} ({x['source']})"}
                           for p, x in all_structs.items()],
        "registration": {"link": intake["link"], "archive": archive, "accession": acc, "retrieved": intake["retrieved"],
                         # archive record metadata, for the dataset citation (as deposited; not curated)
                         "title": intake["metadata"].get("title"),
                         "submitters": list(dict.fromkeys(intake["metadata"].get("submitters") or [])),
                         "publication_date": intake["metadata"].get("publication_date"),
                         "dataset_file": f"pipeline/datasets/{acc}.json", "template_file": f"pipeline/datasets/{acc}.template.json",
                         "sequence_checks": checks},
        "experiment_conditions": exp["conditions"], "open_questions": exp["open_questions"],
        "checklist": checklist(cfg, exp, views, intake),
        "extensions": [
            "registered from an archive link (registration); every condition carries its source (archive, paper, inferred)",
            "one view per protein (views); residue numbering is UniProt",
            "checklist: reporting items after Masson et al. 2019 with their status",
            "differential classes: protected / deprotected / no significant difference",
            *(["reference structures (views[].structures): mapping to structural models by sequence alignment, with contacts computed here"]
              if all_structs else []),
        ],
        "citation": cfg["citation"],
    }
    return views, entry, index_rows


def artifact_records(intake: dict, cfg: dict) -> list[dict]:
    out = []
    for i, f in enumerate(intake["files"]):
        level = "L0" if f["role"] in ("raw", "hdexaminer project (proprietary)") else "L1"
        name = (f["folder"] + "/" if f["folder"] else "") + f["name"]
        out.append({"id": f"a_{i + 1:03d}", "name": name, "level": level, "type": "other", "format": f.get("format") or f["role"],
                    "uri": f["url"], "size_bytes": f["size"], "sha256": f.get("sha256"), "license": cfg["license"],
                    "stored": False, "role": f["role"]})
    return out


def checklist(cfg: dict, exp: dict, views: list[dict], intake: dict) -> list[dict]:
    """Reporting items, after the HDX-MS summary table of Masson et al. 2019 (Nat Methods 16,
    595) plus identity and provenance items. status: reported | computed here | inferred |
    conflict | not reported."""
    c = exp["conditions"]

    def item(key, label, hint, v):
        if v is None or v.get("value") in (None, "", []):
            return {"key": key, "label": label, "hint": hint, "status": "not reported", "value": (v or {}).get("note"), "source": None}
        status = ("conflict" if v.get("conflict") else "inferred" if v.get("inferred")
                  else "computed here" if v.get("source") == "computed here" else "reported")
        val = v["value"]
        if isinstance(val, list):
            val = ", ".join(fmt_time(x) for x in val)
        elif key == "temperature":
            val = f"{val:g} °C"
        elif key == "d2o":
            val = f"{val:g}%"
        return {"key": key, "label": label, "hint": hint, "status": status, "value": str(val), "source": v.get("source"),
                "note": v.get("conflict") or v.get("inferred") or v.get("kind") or v.get("note")}

    states = "; ".join(f"{k}: {s['label']}" for k, s in exp["states"].items())
    inferred = next((s["inferred"] for s in exp["states"].values() if s.get("inferred")), None)
    summ = "; ".join(f"{v['protein']['name']}: {v['summary']['n_peptides']} peptides, {v['summary']['coverage'] * 100:.0f}% coverage, "
                     f"redundancy {v['summary']['redundancy']}, mean length {v['summary']['mean_length']}" for v in views)
    rep = "; ".join(f"{v['protein']['name']}: median replicate SD {v['reproducibility'][v['comparisons'][0]['a']]['median_sd_da']} Da" for v in views)
    refs = intake["metadata"].get("references") or []
    return [
        item("identity", "Protein identity", "UniProt accession of each protein, checked by sequence alignment.",
             {"value": ", ".join(f"{p['name']} {p['uniprot']}" for p in exp["proteins"].values()), "source": "computed here"}),
        item("construct", "Construct sequence", "The sequence that was measured, including tags.",
             {"value": "; ".join(f"{p['name']}: {p['construct']}" for p in exp["proteins"].values()), "source": "archive"}),
        item("states", "States compared", "What differs between the samples (ligand, partner, mutation).",
             {"value": states, "source": "curator", "inferred": inferred}),
        item("d2o", "D₂O percentage", "Final D₂O fraction during labeling.", c.get("d2o_percent")),
        item("ph", "Labeling pH", "pH or pD of the labeling reaction, and how it was measured.", c.get("pH")),
        item("temperature", "Labeling temperature", "Temperature during the exchange reaction.", c.get("temperature_C")),
        item("buffer", "Labeling buffer", "Buffer composition during labeling.", c.get("buffer")),
        item("times", "Labeling times", "Exchange times measured.", c.get("times_s")),
        item("replicates", "Replicates", "Number of repeated measurements per state and time, and what kind.", c.get("replicates")),
        item("quench", "Quench", "Quench buffer, pH and temperature.", c.get("quench")),
        item("digestion", "Digestion", "Protease, column and temperature.", c.get("digestion")),
        item("lc", "Chromatography", "Trap, column, gradient and temperature.", c.get("lc")),
        item("ms", "Mass spectrometer", "Instrument used for the deuterated samples.", c.get("ms")),
        item("identification", "Peptide identification", "Software, search settings and acceptance criteria.",
             {"value": f"{cfg['identification']['software']['value']}; {cfg['identification']['criteria']['value']}", "source": cfg["identification"]["software"]["source"]}),
        item("processing", "Uptake processing", "Software that measured deuterium uptake, and how results were reviewed.",
             {"value": f"{cfg['processing']['software']['value']}; {cfg['processing']['review']['value']}", "source": cfg["processing"]["software"]["source"]}),
        item("back_exchange", "Back-exchange and controls", "Fully deuterated controls or how maximum uptake was estimated.", cfg.get("back_exchange")),
        item("coverage", "Peptides and coverage", "Number of peptides, sequence coverage, redundancy and mean length.",
             {"value": summ, "source": "computed here"}),
        item("repeatability", "Repeatability", "Spread between replicates.", {"value": rep, "source": "computed here"}),
        item("significance", "Significance criteria", "How differences between states were judged significant.",
             {"value": cfg["criteria"]["text"], "source": cfg["criteria"]["source"]}),
        item("raw", "Raw data location", "Where the instrument files are archived.", {"value": intake["link"], "source": "archive"}),
        item("license", "License", "Reuse terms of the deposited files.", {"value": cfg["license"], "source": "archive"}),
        item("publication", "Publication", "Paper that describes the experiment.",
             {"value": f"doi:{cfg['doi']}" if cfg.get("doi") else None, "source": "archive" if refs else "curator"}),
    ]
