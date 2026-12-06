"""Schema 0.3.0: the structured peptide workflow of an entry, and its canonical tables.

Each of the ten workflow stages gets a reporting status. A stage is "recorded" only when its
required details can be filled from the deposited files and this repository's own steps;
otherwise it is "not recorded" or "not applicable" with the reason. Large tables are written
as CSV files (web/public/tables/<entry id>/) and referenced from the record with a column
mapping, so the entry stays small. CSV conventions: arrays are joined with ";", booleans are
true/false, null is an empty cell.

Called by build_entries.py after build_registered.py has built the 0.2.0-shaped records.
"""

from __future__ import annotations

import csv
import hashlib
import io
from pathlib import Path

N_FAST = 2  # first residues of a peptide assumed to back-exchange completely (build_registered.N_FAST)

COLS = {
    "peptides": ["id", "polymer_entity", "start", "end", "sequence", "evidence", "flags", "decision", "reason"],
    "uptake": ["id", "peptide", "sample", "state", "replicate", "time_s", "time_bin", "charges", "envelope_ids", "uptake_da", "value_status", "reason"],
    "reproducibility": ["peptide", "sample", "state", "time_s", "replicate_ids", "n", "mean", "sd", "unit", "input_observations"],
    "differential": ["peptide", "state_a", "state_b", "time_s", "time_bin", "delta", "unit", "n_a", "n_b", "p_value", "significant", "class", "input_observations", "reason"],
    "projection": ["polymer_entity", "construct_position", "class", "value", "unit", "peptides", "time_scope"],
    "mapping": ["polymer_entity", "construct_position", "reference_entry", "reference_model", "label_asym_id", "label_seq_id",
                "auth_asym_id", "auth_seq_id", "insertion_code", "status", "reason"],
}
TITLES = {
    "peptides": "Peptide map (canonical table)", "uptake": "Merged uptake by state, time and replicate (canonical table)",
    "reproducibility": "Replicate mean and SD per peptide, state and time (canonical table)",
    "differential": "Differential test results per peptide and time (canonical table)", "projection": "Residue projection (canonical table)",
    "mapping": "Construct residues mapped to reference structures (canonical table)",
}
LEVEL = {"peptides": "L1", "uptake": "L1", "reproducibility": "L1", "differential": "L2", "projection": "L2", "mapping": "L3"}


def _cell(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (list, tuple)):
        return ";".join(str(x) for x in v)
    return str(v)


def _csv(cols: list[str], rows: list[dict]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(cols)
    for r in rows:
        w.writerow([_cell(r[c]) for c in cols])
    return buf.getvalue().encode()


def _std(xs: list[float]) -> float | None:
    if len(xs) < 2:
        return None
    m = sum(xs) / len(xs)
    return (sum((x - m) ** 2 for x in xs) / (len(xs) - 1)) ** 0.5


def build(entry: dict, views: list[dict], out: Path) -> None:
    """Add hdx.peptide_workflow, table artifacts and run links to entry (in place); mirror the
    workflow into each view; write the CSV tables under out/tables/<entry id>/."""
    eid = entry["id"]
    license_ = next((a.get("license") for a in entry["artifacts"] if a.get("license")), "not recorded")
    arts = entry["artifacts"]
    role = lambda r: [a["id"] for a in arts if a.get("role") == r]
    raw = [a["id"] for a in arts if a["level"] == "L0"]
    ident, seqs, uptake_files = role("identification"), role("sequence"), role("uptake")
    pe_of_view = {p["view"]: p["id"] for p in entry["polymer_entities"]}

    rows = {k: [] for k in COLS}
    for v in views:
        pe = pe_of_view[v["id"]]
        q = lambda pid: f"{pe}:{pid}"  # peptide IDs are per view; qualify them per entry
        tbin = {b["id"]: b for b in v["time_bins"]}
        for p in v["peptides"]:
            rows["peptides"].append({"id": q(p["id"]), "polymer_entity": pe, "start": p["start"], "end": p["end"], "sequence": p["seq"],
                                     "evidence": [], "flags": [], "decision": "not recorded",
                                     "reason": "the deposited peptide list is used as is; no curation decisions are deposited"})
        obs: dict[tuple, list[str]] = {}
        for state, peps in v["uptake"].items():
            for pid, rs in peps.items():
                charges = next((p["charges"] for p in v["peptides"] if p["id"] == pid), []) or [1]
                for b, rep, t, u, _corr in rs:
                    if b in ("t0", "fd"):
                        continue
                    rid = f"{q(pid)}|{state}|{b}|r{rep}"
                    rows["uptake"].append({"id": rid, "peptide": q(pid), "sample": state, "state": state, "replicate": str(rep), "time_s": t,
                                           "time_bin": tbin[b]["label"] if b in tbin else b, "charges": charges, "envelope_ids": [],
                                           "uptake_da": u, "value_status": "reported" if u is not None else "no value reported",
                                           "reason": None if u is not None else "no value in the deposited table"})
                    obs.setdefault((pid, state, b), []).append((rid, u, t, rep))
        for (pid, state, b), xs in obs.items():
            vals = [u for _, u, _, _ in xs if u is not None]
            if len(vals) < 2:
                continue
            rows["reproducibility"].append({"peptide": q(pid), "sample": state, "state": state, "time_s": xs[0][2],
                                            "replicate_ids": [str(r) for *_, r in xs], "n": len(vals), "mean": round(sum(vals) / len(vals), 4),
                                            "sd": round(_std(vals), 4), "unit": "Da", "input_observations": [r for r, *_ in xs]})
        peps = {p["id"]: p for p in v["peptides"]}
        for c in v["comparisons"]:
            for pid, cells in c["results"].items():
                for b, d, pv, sig in cells:
                    na = len([1 for _ in obs.get((pid, c["a"], b), [])])
                    nb = len([1 for _ in obs.get((pid, c["b"], b), [])])
                    cls = ("protected" if d < 0 else "deprotected") if sig else "no significant difference"
                    rows["differential"].append({"peptide": q(pid), "state_a": c["a"], "state_b": c["b"], "time_s": tbin[b]["t_s"] if b in tbin else None,
                                                 "time_bin": tbin[b]["label"] if b in tbin else b, "delta": d, "unit": "Da", "n_a": na, "n_b": nb,
                                                 "p_value": pv, "significant": sig, "class": cls,
                                                 "input_observations": [r for r, *_ in obs.get((pid, c["a"], b), []) + obs.get((pid, c["b"], b), [])],
                                                 "reason": None if pv is not None else "identical replicate values: the t-test is undefined"})
            for pid in peps:
                if pid not in c["results"]:
                    rows["differential"].append({"peptide": q(pid), "state_a": c["a"], "state_b": c["b"], "time_s": None, "time_bin": None, "delta": None,
                                                 "unit": "Da", "n_a": None, "n_b": None, "p_value": None, "significant": None, "class": "not tested",
                                                 "input_observations": [], "reason": "fewer than 2 replicates in a state at every time"})
            tested = [p for p in v["peptides"] if c["results"].get(p["id"])]
            for pos, r in sorted(c["residue"].items(), key=lambda kv: int(kv[0])):
                pos = int(pos)
                cover = [q(p["id"]) for p in tested if p["start"] + N_FAST <= pos <= p["end"]]
                if not cover:
                    continue
                rows["projection"].append({"polymer_entity": pe, "construct_position": pos, "class": r["class"], "value": r["value"],
                                           "unit": "Da per exchangeable amide", "peptides": cover,
                                           "time_scope": f"{c['a']} vs {c['b']}: time of largest |ΔD| per peptide"})

    # L3: construct residues mapped to each reference structure (every construct position)
    for v in views:
        pe = pe_of_view[v["id"]]
        for x in v.get("structures", []):
            unmodeled = {c for a, b in x["unmodeled_ranges"] for c in range(a, b + 1)}
            for pos in range(1, len(v["construct"]["sequence"]) + 1):
                lab = x["label_of"].get(str(pos))
                base = {"polymer_entity": pe, "construct_position": pos, "reference_entry": x["entry"], "reference_model": f"{x['entry']}_m_001",
                        "label_asym_id": x["label_asym_id"], "auth_asym_id": x["chain"]["id"], "insertion_code": None}
                if lab is None:
                    rows["mapping"].append({**base, "label_seq_id": None, "auth_seq_id": None, "status": "not mapped",
                                            "reason": "construct residue outside the aligned region (e.g. a tag)"})
                else:
                    rows["mapping"].append({**base, "label_seq_id": lab, "auth_seq_id": x["auth_of"].get(str(pos)),
                                            "status": "not modeled" if pos in unmodeled else "mapped",
                                            "reason": "residue in the deposited sequence without coordinates" if pos in unmodeled else None})

    # tables -> files and registry artifacts
    tdir = out / "tables" / eid
    tdir.mkdir(parents=True, exist_ok=True)
    tid = {}
    for k, cols in COLS.items():
        if k == "mapping" and not rows[k]:
            continue  # no reference structure: no mapping table
        data = _csv(cols, rows[k])
        (tdir / f"{k}.csv").write_bytes(data)
        tid[k] = f"a_tbl_{k}"
        arts.append({"id": tid[k], "name": f"tables/{eid}/{k}.csv", "level": LEVEL[k], "type": "other", "format": "csv",
                     "uri": f"tables/{eid}/{k}.csv", "size_bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                     "license": license_, "stored": True, "role": "canonical table", "title": TITLES[k]})
    ref = lambda k: {"artifact": tid[k]}
    table = lambda k: {"source": ref(k), "columns": {c: c for c in COLS[k]}}

    runs = {r["id"]: r for r in entry["runs"]}
    out_ref = lambda ids: [{"artifact": a} for a in ids]
    if "r_id" in runs:
        runs["r_id"]["inputs"], runs["r_id"]["outputs"] = out_ref(raw), out_ref(ident or seqs)
    if "r_process" in runs:
        runs["r_process"]["inputs"], runs["r_process"]["outputs"] = out_ref(raw), out_ref(uptake_files)
    if "r_map" in runs and "mapping" in tid:
        runs["r_map"]["inputs"] = out_ref([a["id"] for a in arts if a.get("role") == "reference structure"] + [tid["projection"]])
        runs["r_map"]["outputs"] = out_ref([tid["mapping"]])
    if "r_build" in runs:
        runs["r_build"]["inputs"] = out_ref(uptake_files + ident + seqs)
        runs["r_build"]["outputs"] = [*runs["r_build"].get("outputs", []), *out_ref(tid.values())]

    rid = runs.get("r_id", {})
    crit_text = (rid.get("parameters") or {}).get("criteria")
    v0 = views[0]
    c0 = v0["comparisons"][0]
    crit = c0["criteria"]
    thresholds = [x for x in [f"|ΔD| ≥ {crit['min_abs_da']} Da" if crit.get("min_abs_da") is not None else None,
                              f"|ΔD| / N_ex ≥ {crit['min_abs_pct']}%" if crit.get("min_abs_pct") is not None else None,
                              f"|ΔD| > pooled-SD limit ({c0['limit_da']} Da)" if crit["test"] == "hybrid" and c0.get("limit_da") else None] if x]
    no = lambda status, reason, sources=(): {"status": status, "reason": reason, "runs": [], "sources": [{"artifact": a} for a in sources], "details": None}
    manual_none = {"status": "not recorded", "method": None, "reviewer": None, "reviewed_at": None, "record": None}

    wf = {
        "identification": {
            "status": "recorded", "reason": None, "runs": ["r_id"], "sources": [{"artifact": a} for a in (ident or seqs)],
            "details": {
                "input_labeling": "not recorded",
                "software": [{"name": rid.get("software_name", "not recorded"), "version": rid.get("software_version"), "role": "peptide identification"}],
                "strategy": None,
                "sequence_database": {"name": next((a["name"] for a in arts if a["id"] in seqs), None), "version": None,
                                      "source": {"artifact": seqs[0]} if seqs else None},
                "search_parameters": {"as_stated": crit_text} if crit_text else {},
                "acceptance_criteria": [{"name": "identification criteria as stated", "operator": "custom", "value": crit_text, "unit": None,
                                         "scope": "peptide", "method": None, "source": {"artifact": (ident or seqs)[0]}}] if crit_text else [],
                "acceptance_criteria_status": "recorded" if crit_text else "not recorded",
                "curation": manual_none,
                "peptide_map": table("peptides"),
                "notes": "Peptide IDs are qualified by polymer entity (pe_1:p001).",
            },
        },
        "envelope_processing": no("not recorded", "Per-charge envelope evidence is in the deposited tables but is not normalized into envelope rows in this release; "
                                  "uptake is the deposited centroid value. EX1-like (bimodal) envelopes are not flagged.", uptake_files),
        "uptake": {
            "status": "recorded", "reason": None, "runs": ["r_build"], "sources": [{"artifact": a} for a in uptake_files],
            "details": {
                "identification_runs": ["r_id"], "envelope_processing_runs": ["r_process"],
                "charge_merge_method": (v0.get("parameters", {}).get("merge") or {}).get("method"),
                "time_grouping_method": "none: nominal labeling times from the deposited files are used as stated",
                "parameters": {}, "measurements": table("uptake"),
            },
        },
        "controls": no("not recorded", "No fully deuterated control was deposited. Percent values use the theoretical maximum (N_ex = length − 2 − prolines after position 2)."),
        "calibration": no("not recorded", "No back-exchange or other correction is applied in this registry; uptake values are uncorrected. "
                          "Corrections by the authors, if any, are not stated."),
        "reproducibility": {
            "status": "recorded", "reason": None, "runs": ["r_build"], "sources": [ref("uptake")],
            "details": {"level": "L1", "replicate_type": "not recorded", "experimental_unit": "peptide, state and labeling time",
                        "grouping": "replicate IDs from the deposited file names or exports",
                        "method": "sample SD over replicates (n ≥ 2) of merged uptake", "input_measurements": ref("uptake"),
                        "summary": table("reproducibility")},
        },
        "validity": no("not recorded", "No per-observation validity decisions are deposited; all deposited peptides and measurements are used."),
        "differential": {
            "status": "recorded", "reason": None, "runs": ["r_build"], "sources": [ref("uptake")],
            "details": {
                "analysis_status": "exploratory",
                "test": {"student": "two-sided Student's t-test (equal variance)", "welch": "two-sided Welch's t-test",
                         "hybrid": "hybrid: two-sided Welch's t-test plus a pooled-SD limit on |ΔD|"}[crit["test"]],
                "alpha": crit["alpha"], "effect_threshold": "; ".join(thresholds) or None,
                "replicate_selection": "all replicates of each state at each labeling time", "pairing": "unpaired",
                "multiple_testing": "none", "sign_convention": "ΔD = mean uptake(B) − mean uptake(A); negative ΔD: lower uptake in B (protected)",
                "classification_rule": "per peptide over tested times: protected if some significant ΔD < 0 and none > 0; deprotected if some > 0 and none < 0; "
                                       "mixed if both; otherwise no significant difference; not tested if no time has ≥ 2 replicates in both states",
                "validity_runs": [], "input_measurements": ref("uptake"), "results": table("differential"),
                "limitations": "Exploratory: computed by this repository, not validated. Criteria source: " + (crit.get("source") or "not recorded") + ".",
            },
        },
        "projection": {
            "status": "recorded", "reason": None, "runs": ["r_build"], "sources": [ref("differential")],
            "details": {
                "analysis_status": "exploratory", "method": "average of overlapping peptides",
                "exchangeable_span": "residue 3 to the end of each peptide (first 2 residues excluded)",
                "overlap_rule": "class: the single significant class among covering peptides, mixed if they disagree, otherwise no significant difference",
                "weighting": "1 / peptide length", "time_aggregation": "time of largest |ΔD| per peptide", "differential_runs": ["r_build"],
                "results": table("projection"), "limitations": "Exploratory. Residue values are averages of peptide values, not measured per residue.",
            },
        },
        "structural_mapping": {
            "status": "recorded", "reason": None, "runs": ["r_map"],
            "sources": [*[{"artifact": a["id"]} for a in arts if a.get("role") == "reference structure"], ref("projection")],
            "details": {
                "level": "L3", "purpose": "mapping to structural models",
                "method": "construct aligned to the chain of the entity mapped to each protein's UniProt accession (_struct_ref); difflib, blocks > 5 residues",
                "projection_runs": ["r_build"], "mappings": table("mapping"),
                "limitations": "Exploratory. A reference structure is used for comparison and numbering, not as ground truth. "
                               "Residues without coordinates have no 3D color. Contacts are computed here and are not HDX observations.",
            },
        } if "mapping" in tid else no("not applicable", "No reference structure is linked to this entry; values are drawn on the sequence in UniProt numbering."),
    }
    entry.setdefault("hdx", {})["peptide_workflow"] = wf
    for v in views:
        v["peptide_workflow"] = wf
