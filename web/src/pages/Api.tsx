import { useJSON } from "../hdx/data";
import { CopyBlock } from "../hdx/provenance-card";
import type { EntryRecord, ProteinIndex } from "../hdx/types";

// How to read the registry from scripts. The "API" is the set of static JSON files every
// page reads; there is no query server, so filtering happens on the client (jq, Python).
// Opened from an entry (#/api/<entry id>), the examples use that entry's IDs.

const H2 = "text-[13px] font-semibold uppercase tracking-wide text-ink-muted";
const CARD = "flex flex-col gap-3 [&_li]:max-w-[80ch] [&_p]:max-w-[80ch] rounded-lg border border-line bg-white p-4 text-[14px] leading-relaxed text-ink-secondary";

function base(): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname.replace(/index\.html$/, "")}`.replace(/\/$/, "");
}

export default function Api({ entryId }: { entryId?: string }) {
  const { data: index } = useJSON<ProteinIndex>("index.json");
  const fallback = index?.proteins[0]?.entries[0]?.id ?? null;
  const id = entryId ?? fallback;
  const { data: rec } = useJSON<EntryRecord>(id ? `entries/${id}.json` : null);
  const B = base();
  const E = id ?? "<entry id>";
  const V = rec ? rec.views?.[0]?.view ?? rec.view ?? "<view id>" : "<view id>";
  const U = rec?.views?.[0]?.uniprot ?? rec?.polymer_entities[0]?.uniprot_mappings[0]?.accession ?? "<UniProt accession>";

  const endpoints: [string, string][] = [
    ["index.json", "All proteins (UniProt accession) and their entries, with summary counts."],
    ["entries/<entry id>.json", "One experiment: proteins and constructs, states, conditions with their sources, reporting checklist, files, runs."],
    ["views/<view id>.json", "Every value drawn on an entry's Explore tab for one protein: peptides, uptake, comparisons, derivations (provenance)."],
    ["sources.lock.json", "URL, SHA-256, size and license of every pinned input."],
    ["tables/<entry id>/<table>.csv", "Canonical workflow tables of an entry: peptides, uptake, reproducibility, differential, projection."],
    ["data-model.json", "Definitions of every term, with units, calculations, code locations and examples (also data-model.md)."],
    ["schema-fields.json", "Every field of schema 0.3.0 with type, allowed values, description and how many current records fill it."],
    ["llms.txt", "Plain-text index of these files for language-model tools."],
    ["schema/hdx_entry.v0.3.json", "JSON Schema for entry records (draft 0.3.0)."],
    ["schema/hdx_view.v0.3.json", "JSON Schema for data views (draft 0.3.0)."],
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 border-b border-line pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight text-ink">API and example queries</h1>
        <p className="max-w-[80ch] text-[15px] text-ink-secondary">
          Every page of this site reads static JSON files, and scripts can read the same files. There is no query server: download a file, then
          filter it locally (for example with <code className="font-mono text-[13px]">jq</code> or Python). The records validate against the JSON Schemas below.
        </p>
        {entryId && rec && (
          <p className="text-[14px] text-ink-secondary">
            Examples are filled in for entry <a className="font-mono text-accent underline" href={`#/entry/${entryId}`}>{entryId}</a> ({rec.title}).
          </p>
        )}
      </header>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Files</h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="w-full min-w-[560px] text-left text-[13.5px]">
            <thead className="bg-surface-muted text-[12px] uppercase tracking-wide text-ink-muted">
              <tr><th className="px-3 py-2 font-semibold">Path (relative to the site)</th><th className="px-3 py-2 font-semibold">Contents</th></tr>
            </thead>
            <tbody>
              {endpoints.map(([p, d]) => (
                <tr key={p} className="border-t border-line align-top">
                  <td className="px-3 py-2 font-mono text-[13px]">{p.includes("<") ? p : <a className="text-accent underline" href={p}>{p}</a>}</td>
                  <td className="px-3 py-2 text-ink-secondary">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Examples: command line (curl and jq)</h2>
        <div className={CARD}>
          <p>List every protein and its entry IDs:</p>
          <CopyBlock lines={[`curl -s ${B}/index.json | jq '.proteins[] | {uniprot, name, entries: [.entries[].id]}'`]} />
          <p>Identifiers and literature for one entry:</p>
          <CopyBlock lines={[`curl -s ${B}/entries/${E}.json | jq '{id, title, method, external_refs}'`]} />
          <p>Labeling conditions, each with its source (archive, paper or curator):</p>
          <CopyBlock lines={[`curl -s ${B}/entries/${E}.json | jq '.experiment_conditions'`]} />
          <p>Reporting-checklist items the deposit and paper do not state:</p>
          <CopyBlock lines={[`curl -s ${B}/entries/${E}.json | jq -r '.checklist[] | select(.status == "not reported") | .label'`]} />
          <p>Peptides measured for one protein ({U}), as tab-separated start, end and sequence:</p>
          <CopyBlock lines={[`curl -s ${B}/views/${V}.json | jq -r '.peptides[] | [.start, .end, .seq] | @tsv'`]} />
          <p>Where each plotted value comes from (copied or computed here, and whether it can be regenerated from raw data):</p>
          <CopyBlock lines={[`curl -s ${B}/views/${V}.json | jq '.derivations[] | {label, tier, raw}'`]} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Example: Python</h2>
        <div className={CARD}>
          <p>Load the index, then every entry, and print each entry's archive and labeling pH:</p>
          <CopyBlock lines={[
            "import json, urllib.request",
            "",
            `BASE = "${B}"`,
            "get = lambda path: json.load(urllib.request.urlopen(f\"{BASE}/{path}\"))",
            "",
            "index = get(\"index.json\")",
            "ids = sorted({e[\"id\"] for p in index[\"proteins\"] for e in p[\"entries\"]})",
            "for entry_id in ids:",
            "    rec = get(f\"entries/{entry_id}.json\")",
            "    ph = rec[\"experiment_conditions\"][\"pH\"]",
            "    print(entry_id, rec[\"external_refs\"], ph[\"value\"], ph.get(\"kind\"), ph[\"source\"])",
          ]} />
        </div>
      </section>
    </div>
  );
}
