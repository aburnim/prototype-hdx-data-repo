"""Field reference for schema 0.3.0: every field of the entry and view schemas, with its type,
allowed values, description, and how many current records fill it.

Writes web/public/schema-fields.json, read by the site's Data model page and appended to
data-model.md. A field is "filled" in a record when it holds a non-null, non-empty value, or,
for a row field of a canonical table, when the table is referenced as a CSV that has that column.

    python pipeline/schema_fields.py      (also run by build_entries.py)
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public"


def _type(node: dict) -> str:
    if "const" in node:
        return f"constant {json.dumps(node['const'], ensure_ascii=False)}"
    t = node.get("type")
    if isinstance(t, list):
        return " or ".join(t)
    if t:
        return t
    if "enum" in node:
        return "one of"
    for k in ("anyOf", "oneOf"):
        if k in node:
            return " or ".join(sorted({_type(x) for x in node[k] if isinstance(x, dict)} - {""})) or k
    return ""


def walk(schema: dict, record: str) -> list[dict]:
    defs = schema.get("$defs", {})
    out: list[dict] = []
    seen: set[str] = set()

    def resolve(node: dict) -> tuple[dict, str | None]:
        ref = node.get("$ref")
        if ref and ref.startswith("#/$defs/"):
            name = ref.split("/")[-1]
            return defs[name], name
        if ref and "#/$defs/" in ref:  # the view schema points into the entry schema
            return {}, ref.split("/")[-1]
        return node, None

    def visit(node: dict, path: str, required: bool, desc: str | None, depth: int) -> None:
        node, name = resolve(node)
        if depth > 12 or (name and f"{name}@{path}" in seen):
            return
        if name:
            seen.add(f"{name}@{path}")
        variants = [resolve(x)[0] for x in node.get("anyOf", []) + node.get("oneOf", []) if isinstance(x, dict)]
        props = dict(node.get("properties", {}))
        req = set(node.get("required", []))
        for v in variants:
            props.update(v.get("properties", {}))
        addl = node.get("additionalProperties")
        if isinstance(addl, dict):
            for k in req - set(props):  # required keys whose shape is given by additionalProperties
                props[k] = addl
        if path:
            allowed = node.get("enum") or next((v.get("enum") for v in variants if v.get("enum")), None)
            typ = _type(node)
            if variants and (not typ or typ == "null" or "anyOf" in node or "oneOf" in node):
                kinds = [_type(v) or ("object" if v.get("properties") else "") for v in variants]
                typ = " or ".join(dict.fromkeys(k for k in kinds if k)) or typ
            out.append({"record": record, "path": path, "type": typ or ("object" if props else ""),
                        "allowed": allowed, "required": required,
                        "description": node.get("description") or desc or (defs.get(name, {}).get("description") if name else None)})
        for k, child in props.items():
            if k == "columns" and path.endswith(("map", "measurements", "summary", "decisions", "results", "mappings", "envelopes")):
                continue  # the column mapping repeats the row fields
            visit(child, f"{path}.{k}" if path else k, k in req, child.get("description"), depth + 1)
        items = node.get("items")
        if isinstance(items, dict):
            visit(items, f"{path}[]", False, None, depth + 1)

    visit(schema, "", True, None, 0)
    return out


def filled(rec: object, parts: list[str], csv_cols: dict) -> bool:
    """Does rec hold a non-empty value at the dotted path? Table rows count when the table is a
    referenced CSV with that column."""
    if not parts:
        return rec not in (None, "", [], {})
    key, rest = parts[0], parts[1:]
    if key.endswith("[]"):
        key = key[:-2]
        if isinstance(rec, dict) and key == "records" and "source" in rec and "columns" in rec:
            return not rest or rest[0] in rec["columns"]
        arr = rec.get(key) if isinstance(rec, dict) else None
        return isinstance(arr, list) and any(filled(x, rest, csv_cols) for x in arr)
    if not isinstance(rec, dict):
        return False
    if key == "records" and "source" in rec and "columns" in rec:
        return True
    return key in rec and filled(rec[key], rest, csv_cols)


def main() -> None:
    entries = [json.loads(p.read_text()) for p in sorted((OUT / "entries").glob("*.json"))]
    views = [json.loads(p.read_text()) for p in sorted((OUT / "views").glob("*.json"))]
    fields = []
    for record, recs in (("entry", entries), ("view", views)):
        schema = json.loads((ROOT / "schema" / f"hdx_{record}.v0.3.json").read_text())
        for f in walk(schema, record):
            keys = f["path"].split(".")
            f["filled"] = sum(1 for r in recs if filled(r, keys, {}))
            f["of"] = len(recs)
            fields.append(f)
    (OUT / "schema-fields.json").write_text(json.dumps({
        "schema_version": "0.3.0",
        "note": "Generated by pipeline/schema_fields.py from schema/hdx_entry.v0.3.json, schema/hdx_view.v0.3.json and the current records. "
                "'filled' counts records with a value; for canonical table rows, records that reference the table as CSV.",
        "fields": fields,
    }, indent=1, ensure_ascii=False) + "\n")
    n = len(fields)
    print(f"schema-fields.json: {n} fields, {sum(1 for f in fields if f['filled'])} filled in at least one record")


if __name__ == "__main__":
    main()
