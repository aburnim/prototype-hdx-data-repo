"""Build entry records, cross-entry views and the entry list from the pinned sources.

Entries follow the Dynamic PDB schema v0.2.0 where it applies (one experimental context
per entry; polymer entities for constructs; models, runs and artifacts), with HDX
extensions listed in each record's `extensions`. Entries are built by build_registered.py
from datasets registered by archive link (pipeline/intake.py, pipeline/datasets/). Each
entry has one view per protein (the Explore tab).

Reads data/raw/ (see fetch.py) and writes, under web/public/:
  index.json                     proteins by UniProt accession, each with its HDX entries (front page)
  entries/<id>.json              entry records (schema/hdx_entry.v0.3.json)
  views/<view>.json              cross-entry views (schema/hdx_view.v0.3.json)
  tables/<id>/*.csv              canonical workflow tables referenced by the records (workflow_v03.py)
  structures/<pdb>.cif           reference coordinates (copies of the pinned RCSB files)

    python pipeline/build_entries.py
"""

from __future__ import annotations

import hashlib
import json
import math
import shutil
from difflib import SequenceMatcher
from pathlib import Path

import gemmi

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "web" / "public"
LEDGER = ROOT / "pipeline" / "ids.json"
LOCK = {f["id"]: f for f in json.loads((ROOT / "sources.lock.json").read_text())["files"]}
REPOS = json.loads((ROOT / "sources.lock.json").read_text())["repos"]
COMMIT = {r["repo"].rsplit("/", 1)[1]: r["commit"] for r in REPOS}
VERSION = "0.3.0"
# placeholder; pipeline/revisions.py sets the real revision from pipeline/revisions.json
REVISION = {"revision_number": 1, "parent_revision_id": None, "state": "active", "published_at": None,
            "change_summary": "Initial import from the published archives"}


def opaque_id(key: str, prefix: str = "hdx") -> str:
    """prefix_ + 8 base-36 characters, derived from a stable key so rebuilds keep ids."""
    n = int(hashlib.sha256(key.encode()).hexdigest(), 16)
    chars = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    for _ in range(8):
        n, r = divmod(n, 36)
        out += chars[r]
    return f"{prefix}_{out}"


_ledger: dict | None = None


def mint_id(key: str, prefix: str = "hdx") -> str:
    """The permanent ID for a stable key. Minted once (from opaque_id, so earlier IDs are kept)
    and stored in pipeline/ids.json; later builds read it from the ledger and never re-derive it.
    A new key never receives an ID already in use."""
    global _ledger
    if _ledger is None:
        _ledger = json.loads(LEDGER.read_text()) if LEDGER.exists() else {"note": "", "ids": {}}
    ids = _ledger["ids"]
    if key not in ids:
        new, salt = opaque_id(key, prefix), 0
        while new in ids.values():
            salt += 1
            new = opaque_id(f"{key}#{salt}", prefix)
        ids[key] = new
    return ids[key]


def save_ledger() -> None:
    if _ledger is None:
        return
    _ledger["note"] = ("Permanent entry and view IDs, minted once at registration (pipeline/build_entries.py: mint_id). "
                       "Never edit an existing line: an ID does not change when an entry is revised. Remove nothing.")
    _ledger["ids"] = dict(sorted(_ledger["ids"].items()))
    LEDGER.write_text(json.dumps(_ledger, indent=2, ensure_ascii=False) + "\n")


def num(x):
    """Finite float or None: absent stays absent, never zero."""
    if x is None:
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


def rounded(xs, nd=4):
    return [None if num(v) is None else round(float(v), nd) for v in xs]


def lock_uri(key: str) -> str:
    return LOCK[key]["url"].replace("?download=1", "")


# --- sources ---------------------------------------------------------------------------


def structure_entities(block) -> list[dict]:
    """Polymer entities of a structure: id, description, UniProt accession (_struct_ref, UNP)
    and author chain IDs in file order."""
    desc = {r[0]: gemmi.cif.as_string(r[1]) for r in block.find("_entity.", ["id", "pdbx_description"])}
    unp = {r[0]: gemmi.cif.as_string(r[2]) for r in block.find("_struct_ref.", ["entity_id", "db_name", "pdbx_db_accession"])
           if gemmi.cif.as_string(r[1]) == "UNP"}
    seq = {r[0]: gemmi.cif.as_string(r[1]).replace("\n", "") for r in block.find("_entity_poly.", ["entity_id", "pdbx_seq_one_letter_code_can"])}
    chains: dict[str, list[str]] = {}
    for r in block.find("_pdbx_poly_seq_scheme.", ["entity_id", "pdb_strand_id"]):
        if r[1] not in chains.setdefault(r[0], []):
            chains[r[0]].append(r[1])
    return [{"id": e, "description": desc.get(e), "uniprot": unp.get(e), "sequence": seq.get(e, ""), "chains": c} for e, c in chains.items()]


def read_structure(pdb: str, uniprot: str | None = None) -> dict:
    """The chain of a structure that represents one protein: the first author chain of the
    entity mapped to `uniprot` in _struct_ref (or the first chain when no accession is given).
    Other chains of that entity are recorded as copies."""
    path = RAW / f"{pdb}.cif"
    block = gemmi.cif.read(str(path)).sole_block()
    entities = structure_entities(block)
    if uniprot is None:
        entity = entities[0]
    else:
        entity = next((e for e in entities if e["uniprot"] == uniprot), None)
        if entity is None:
            raise SystemExit(f"{pdb}: no polymer entity maps to UniProt {uniprot} (_struct_ref)")
    chain_id = entity["chains"][0]
    scheme = block.find("_pdbx_poly_seq_scheme.", ["asym_id", "seq_id", "mon_id", "pdb_seq_num", "pdb_strand_id", "auth_seq_num"])
    positions = [
        {"pos": int(r[1]), "compId": r[2], "letter": gemmi.find_tabulated_residue(r[2]).one_letter_code.upper(),
         "seq": int(r[3]), "label_asym_id": r[0], "modeled": r[5] != "?"}
        for r in scheme
        if r[4] == chain_id
    ]
    pos_of = {p["seq"]: p["pos"] for p in positions}
    secondary = [
        {"start": pos_of[int(r[1])], "end": pos_of[int(r[2])], "kind": kind}
        for cat, kind in (("_struct_conf.", "helix"), ("_struct_sheet_range.", "strand"))
        for r in block.find(cat, ["beg_auth_asym_id", "beg_auth_seq_id", "end_auth_seq_id"])
        if r[0] == chain_id and int(r[1]) in pos_of and int(r[2]) in pos_of
    ]
    secondary.sort(key=lambda s: s["start"])
    st = gemmi.read_structure(str(path))
    first = st[0]
    heavy = sum(1 for ch in first for res in ch for at in res if at.element.name not in ("H", "D"))
    return {
        "chain": {
            "id": chain_id,
            "entity_description": entity["description"],
            "positions": [{k: p[k] for k in ("pos", "compId", "letter", "seq")} for p in positions],
            "secondary": secondary,
        },
        "entity": entity["id"],
        "copies": entity["chains"],
        "entities": entities,
        "unique_protein_chains": sum(len(e["chains"]) for e in entities),
        "label_asym_id": positions[0]["label_asym_id"],
        "title": gemmi.cif.as_string(block.find_value("_struct.title")),
        "method": gemmi.cif.as_string(block.find_value("_exptl.method")),
        "n_models": len(st),
        "atom_count": heavy,
        "modeled_residues": sum(len(ch) for ch in first),
        "sequence": "".join(p["letter"] for p in positions),
        "positions": positions,
        "ligands": sorted({gemmi.cif.as_string(r[0]) for r in block.find("_pdbx_nonpoly_scheme.", ["mon_id"])} - {"HOH"}),
        "uniprot": sorted({gemmi.cif.as_string(r[1]) for r in block.find("_struct_ref.", ["db_name", "pdbx_db_accession"])
                           if gemmi.cif.as_string(r[0]) == "UNP"}),
        "resolution": structure_resolution(block),
    }


def structure_resolution(block) -> float | None:
    """Resolution in Å: _refine.ls_d_res_high (X-ray) or _em_3d_reconstruction.resolution (EM)."""
    for tag in ("_refine.ls_d_res_high", "_em_3d_reconstruction.resolution"):
        v = block.find_value(tag)
        if v and gemmi.cif.as_string(v) not in ("?", "."):
            return num(gemmi.cif.as_string(v))
    return None


def contacts(pdb: str, chain_id: str, label_to_pos: dict[int, int], role_of, cutoff: float) -> list[dict]:
    """Residues of one chain within `cutoff` Å (heavy atoms, same model, no symmetry mates) of
    each other component of the structure: every non-polymer component (by CCD code) and every
    other polymer chain, grouped by entity. Contacts are returned in construct positions via
    `label_to_pos` (label_seq_id -> construct position). `role_of(kind, key, entity)` labels each
    partner relative to the HDX sample. A contact marks proximity in the deposited model; it is
    not an HDX observation."""
    path = RAW / f"{pdb}.cif"
    block = gemmi.cif.read(str(path)).sole_block()
    names = dict(zip(block.find_values("_chem_comp.id"), block.find_values("_chem_comp.name")))
    entities = {e["id"]: e for e in structure_entities(block)}
    entity_of_chain = {c: e["id"] for e in entities.values() for c in e["chains"]}
    st = gemmi.read_structure(str(path))
    st.setup_entities()
    model = st[0]
    ns = gemmi.NeighborSearch(model, st.cell, 6).populate()
    own = entity_of_chain[chain_id]
    found: dict[tuple, dict] = {}
    for ch in model:
        for res in ch:
            if res.entity_type == gemmi.EntityType.NonPolymer:
                key = ("ligand", res.name)
            elif res.entity_type == gemmi.EntityType.Polymer and ch.name != chain_id:
                ent = entity_of_chain.get(ch.name)
                key = ("copy", ent) if ent == own else ("polymer", ent)
            else:
                continue
            hit = set()
            for atom in res:
                if atom.is_hydrogen():
                    continue
                for mark in ns.find_atoms(atom.pos, "\0", radius=cutoff):
                    cra = mark.to_cra(model)
                    if (cra.chain.name != chain_id or cra.residue.entity_type != gemmi.EntityType.Polymer
                            or cra.atom.is_hydrogen() or cra.atom.pos.dist(atom.pos) > cutoff):
                        continue
                    hit.add(cra.residue.label_seq)
            if hit:
                f = found.setdefault(key, {"label_seq": set(), "instances": set()})
                f["label_seq"] |= hit
                f["instances"].add(ch.name if key[0] != "ligand" else (ch.name, res.seqid.num))
    out = []
    for (kind, k), f in sorted(found.items(), key=lambda kv: (kv[0][0] != "polymer", str(kv[0][1]))):
        if kind == "ligand":
            name, label, ent = gemmi.cif.as_string(names.get(k, "")).lower() or None, k, None
        else:
            ent = entities[k]
            name = ent["description"] + (" (other copy in the structure)" if kind == "copy" else "")
            label = ent["description"] if kind == "polymer" else f"{ent['description']} (copy)"
        out.append({"ccd": k if kind == "ligand" else f"entity_{k}", "label": label, "kind": "ligand" if kind == "ligand" else "polymer",
                    "name": name, "role": role_of(kind, k, ent), "chains": sorted(c for c in f["instances"] if isinstance(c, str)),
                    "instances": len(f["instances"]),
                    "contacts": sorted(label_to_pos[s] for s in f["label_seq"] if s in label_to_pos),
                    "unmapped_label_seq_ids": sorted(s for s in f["label_seq"] if s not in label_to_pos)})
    return out


# --- sequences: alignment and UniProt --------------------------------------------------


def align(construct: str, seq: str) -> tuple[dict[int, int], list[dict]]:
    """construct position (1-based) -> structure label_seq_id, plus mismatches inside the
    aligned region (single-residue gaps between matching blocks)."""
    sm = SequenceMatcher(None, construct, seq, autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size > 5]
    mapping, mism = {}, []
    for b in blocks:
        for i in range(b.size):
            mapping[b.a + i + 1] = b.b + i + 1
    for b1, b2 in zip(blocks, blocks[1:]):
        ga, gb = b2.a - (b1.a + b1.size), b2.b - (b1.b + b1.size)
        if ga == gb:
            for i in range(ga):
                a, s = b1.a + b1.size + i, b1.b + b1.size + i
                mapping[a + 1] = s + 1
                # a gap between matching blocks can hold identical residues (runs shorter
                # than the block cutoff); only true substitutions are mismatches
                if construct[a] == seq[s]:
                    continue
                mism.append({"construct_pos": a + 1, "label_seq_id": s + 1, "construct": construct[a], "structure": seq[s]})
    return mapping, mism


def uniprot_record(accession: str, construct: str) -> tuple[dict, dict]:
    """(protein summary for the index, polymer-entity mapping) from the pinned UniProt file."""
    key = f"uniprot_{accession.lower()}"
    d = json.loads((RAW / LOCK[key]["file"]).read_text())
    seq = d["sequence"]["value"]
    pos, mism = align(construct, seq)
    mapped = sorted(pos)
    mapping = {
        "accession": accession, "unp_entry_version": d["entryAudit"]["entryVersion"],
        "construct_begin": mapped[0], "construct_end": mapped[-1],
        "unp_begin": pos[mapped[0]], "unp_end": pos[mapped[-1]],
        "mismatches": [{"construct_pos": m["construct_pos"], "unp_pos": m["label_seq_id"],
                        "construct": m["construct"], "uniprot": m["structure"]} for m in mism],
        "source": "alignment of the construct to the UniProt sequence (difflib, blocks > 5 residues)",
    }
    # a construct residue just before the first matching block that stands in for UniProt
    # residue 1 (e.g. S16 replacing the initiator M1) is a substitution, not a gap, so align()
    # does not report it. Other leading residues (tags) stay outside the mapping.
    first, unp_first = mapped[0], pos[mapped[0]]
    if unp_first == 2 and first >= 2 and construct[first - 2] != seq[0]:
        mapping["mismatches"].insert(0, {"construct_pos": first - 1, "unp_pos": 1, "construct": construct[first - 2], "uniprot": seq[0]})
        mapping["construct_begin"], mapping["unp_begin"] = first - 1, 1
    protein = {
        "uniprot": accession, "uniprot_id": d["uniProtkbId"], "reviewed": d["entryType"].endswith("(Swiss-Prot)"),
        "name": d["proteinDescription"]["recommendedName"]["fullName"]["value"],
        "gene": next((g["geneName"]["value"] for g in d.get("genes", []) if "geneName" in g), None),
        "organism": d["organism"]["scientificName"], "taxon_id": d["organism"]["taxonId"],
        "length": d["sequence"]["length"], "entry_version": d["entryAudit"]["entryVersion"],
        "source": {"url": LOCK[key]["url"], "sha256": LOCK[key]["sha256"], "license": LOCK[key]["license"]},
    }
    return protein, mapping


# --- reference structures --------------------------------------------------------------


def structure_record(pdb: str, struct: dict, entry_id: str, view_id: str, linked: list[dict], citation: str,
                     revision: dict, notes: list[str] | None = None) -> dict:
    """A reference-structure entry: the deposited model as a v0.2.0 'Deposited' model with
    purpose 'Reference'. Used for comparison and residue numbering, not as ground truth."""
    pdb_key = f"pdb_{pdb.lower()}"
    ensemble = struct["n_models"] > 1
    return {
        "schema_version": VERSION, "id": entry_id, "kind": "structure", "state": "active", "revision": revision,
        "title": struct["title"],
        "method": struct["method"],
        "method_source": "PDB", "license": "CC0-1.0",
        "polymer_entities": [{"id": f"pe_{e['id']}", "description": e["description"] or "deposited construct",
                              "construct": f"PDB {pdb} entity {e['id']}, chains {', '.join(e['chains'])}", "sequence": e["sequence"],
                              "source_organisms": [], "mutations": [],
                              "uniprot_mappings": [{"accession": e["uniprot"], "source": "mmCIF _struct_ref"}] if e["uniprot"] else []}
                             for e in struct["entities"]],
        "ligands": struct["ligands"],
        "resolution": struct["resolution"],
        "artifacts": [
            {"id": "a_pdb", "name": f"{pdb}.cif", "level": "L2", "type": "model", "format": "mmcif",
             "uri": lock_uri(pdb_key), "size_bytes": LOCK[pdb_key]["bytes"], "sha256": LOCK[pdb_key]["sha256"],
             "license": "CC0-1.0", "stored": True},
        ],
        "runs": [],
        "models": [{
            "id": f"{entry_id}_m_001", "revision_number": 1, "title": f"Deposited model (PDB {pdb})",
            "model_type": "Deposited", "purpose": "Reference", "model_source": "pdb", "authors": [],
            "primary_artifact": "a_pdb", "ensemble_members": struct["n_models"],
            "atom_count": struct["atom_count"], "modeled_residues": struct["modeled_residues"], "unique_protein_chains": struct["unique_protein_chains"],
            "metrics": [],
        }],
        "external_refs": {"pdb": pdb},
        "view": view_id, "linked_entries": linked,
        "extensions": (["atom_count and modeled_residues are counted on the first of the ensemble's conformers"] if ensemble else [])
                      + (notes or []),
        "citation": citation,
    }


# --- provenance ------------------------------------------------------------------------


def upstream(view: dict, node_id: str) -> dict:
    """Walk runs backwards from a node to raw data. Returns the run chain (raw first) and
    whether regeneration from raw data is possible ("pipelines"), blocked by an input with
    no known location ("blocked"), or not applicable to a deposited file ("deposited")."""
    by_output = {o: r for r in view["runs"] for o in r["outputs"]}
    nodes = {a["id"]: a for a in view["artifacts"]}
    chain, status, frontier, seen = [], "pipelines", [node_id], set()
    while frontier:
        aid = frontier.pop()
        run = by_output.get(aid)
        if run is None or run["id"] in seen:
            continue
        seen.add(run["id"])
        chain.insert(0, run["id"])
        for i in run["inputs"]:
            if nodes[i]["uri"] is None:
                status = "blocked"
            frontier.append(i)
    if not chain:
        status = "deposited"
    return {"runs": chain, "status": status}


# --- build -----------------------------------------------------------------------------


def main() -> None:
    for sub in ("entries", "views", "structures", "schema", "tables"):
        (OUT / sub).mkdir(parents=True, exist_ok=True)
    for sub in ("entries", "views", "structures", "tables"):
        for old in list((OUT / sub).glob("*")):
            if old.is_dir() and sub in ("entries", "views"):
                continue  # published revision files (entries/<id>/r<N>.json) are kept forever
            shutil.rmtree(old) if old.is_dir() else old.unlink()  # drop records of entries that are no longer built
    shutil.copyfile(ROOT / "sources.lock.json", OUT / "sources.lock.json")
    proteins: dict[str, dict] = {}
    # peptide-level HDX-MS registered by archive link (pipeline/intake.py, pipeline/datasets/)
    import build_registered
    import revisions
    import validate_hdx_v03
    import workflow_v03
    for views, entry, rows in build_registered.build_all(REVISION):
        workflow_v03.build(entry, views, OUT)
        revisions.assign(entry, views, OUT)  # revision number, history, build commit; writes r<N> files
        for rec in (entry, *views):
            errors = validate_hdx_v03.validate_record(rec)
            if errors:
                raise SystemExit(f"{rec['id']}: schema 0.3.0 validation failed:\n  " + "\n  ".join(errors[:20]))
        (OUT / "entries" / f"{entry['id']}.json").write_text(json.dumps(entry, separators=(",", ":")))
        for v in views:
            (OUT / "views" / f"{v['id']}.json").write_text(json.dumps(v, separators=(",", ":")))
        for protein, row in rows:
            proteins.setdefault(protein["uniprot"], protein | {"entries": []})["entries"].append(row)
        agree = [f"{e['description']}: {e['authors_agreement']['agree']}/{e['authors_agreement']['total']}"
                 for e in entry["polymer_entities"] if e.get("authors_agreement")]
        print(f"{entry['id']} {entry['title'][:60]:60s} views={len(views)} peptides={[v['summary']['n_peptides'] for v in views]}"
              + (f" authors' calls reproduced {agree}" if agree else ""))
    # reference structures: one entry per PDB ID, linked from every HDX entry that maps to it
    for pdb, reg in build_registered.STRUCTURES.items():
        rec = structure_record(pdb, reg["struct"], reg["entry"], reg["view"], reg["linked"], reg["citation"], REVISION)
        revisions.assign(rec, [], OUT)
        errors = validate_hdx_v03.validate_record(rec)
        if errors:
            raise SystemExit(f"{rec['id']}: schema 0.3.0 validation failed:\n  " + "\n  ".join(errors[:20]))
        (OUT / "entries" / f"{rec['id']}.json").write_text(json.dumps(rec, separators=(",", ":")))
        shutil.copyfile(RAW / f"{pdb}.cif", OUT / "structures" / f"{pdb}.cif")
        print(f"{rec['id']} PDB {pdb}: {rec['title'][:60]} linked={[l['entry'] for l in reg['linked']]}")
    build_registered.be.save_ledger()  # build_registered minted the IDs in its own import of this module
    revisions.save()
    for f in ("hdx_entry.v0.2.json", "hdx_view.v0.2.json", "hdx_entry.v0.3.json", "hdx_view.v0.3.json"):
        shutil.copyfile(ROOT / "schema" / f, OUT / "schema" / f)
    listed = sorted(proteins.values(), key=lambda p: p["uniprot"])
    (OUT / "index.json").write_text(json.dumps({"schema_version": VERSION, "proteins": listed}, indent=2) + "\n")
    import schema_fields
    schema_fields.main()  # field reference for the Data model page (web/public/schema-fields.json)
    print(f"index: {len(listed)} proteins, {sum(len(p['entries']) for p in listed)} HDX entries")


if __name__ == "__main__":
    main()
