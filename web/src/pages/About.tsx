import { useEffect, useState } from "react";

import { fetchJSON, useJSON } from "../hdx/data";
import { RAW_STYLE, TIER_STYLE } from "../hdx/provenance-card";
import type { EntryRecord, ProteinIndex } from "../hdx/types";

// Site-wide information that used to repeat on every page: data sources and licenses,
// the metadata schema and its HDX additions, provenance terms, and credits.

const H2 = "text-[13px] font-semibold uppercase tracking-wide text-ink-muted";
const CARD = "flex flex-col gap-2 [&_li]:max-w-[80ch] [&_p]:max-w-[80ch] rounded-lg border border-line bg-white p-4 text-[14px] leading-relaxed text-ink-secondary";
const ARCHIVE_URL: Record<string, (a: string) => string> = {
  pride: (a) => `https://www.ebi.ac.uk/pride/archive/projects/${a}`,
  massive: (a) => `https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=${a}`,
};

export default function About() {
  const { data: index } = useJSON<ProteinIndex>("index.json");
  const [entries, setEntries] = useState<EntryRecord[] | null>(null);
  useEffect(() => {
    if (!index) return;
    const ids = [...new Set(index.proteins.flatMap((p) => p.entries.map((e) => e.id)))];
    let live = true;
    Promise.all(ids.map((id) => fetchJSON<EntryRecord>(`entries/${id}.json`))).then((all) => live && setEntries(all));
    return () => {
      live = false;
    };
  }, [index]);

  // one row per archive dataset: accession, license, citation, entries
  const sources = new Map<string, { archive: string; accession: string; license: string; citation: string; entries: string[] }>();
  for (const e of entries ?? []) {
    for (const archive of ["pride", "massive"] as const) {
      const acc = e.external_refs[archive];
      if (!acc) continue;
      const s = sources.get(acc) ?? { archive, accession: acc, license: e.artifacts[0]?.license ?? "not recorded", citation: e.citation, entries: [] };
      s.entries.push(e.id);
      sources.set(acc, s);
    }
  }
  const extensions = [...new Set((entries ?? []).flatMap((e) => e.extensions))];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 border-b border-line pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight text-ink">About this registry</h1>
        <p className="max-w-[80ch] text-[15px] text-ink-secondary">
          A prototype registry of hydrogen-deuterium exchange mass spectrometry (HDX-MS) data, developed by the Prism project (Astera Institute).
          Raw data stay in their source archives and are cited by link; every displayed value is traced to an archived file.
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Data sources and licenses</h2>
        <div className={CARD}>
          {!entries ? <p>Loading…</p> : (
            <ul className="flex flex-col gap-3">
              {[...sources.values()].map((s) => (
                <li key={s.accession}>
                  <a className="font-mono text-accent underline" href={ARCHIVE_URL[s.archive](s.accession)} target="_blank" rel="noreferrer">
                    {s.archive === "pride" ? "PRIDE" : "MassIVE"} {s.accession}
                  </a>{" "}
                  · {s.license} · entries {s.entries.map((id, i) => <span key={id}>{i > 0 && ", "}<a className="font-mono text-accent underline" href={`#/entry/${id}`}>{id}</a></span>)}
                  <span className="block text-ink-muted">{s.citation}</span>
                </li>
              ))}
            </ul>
          )}
          <p>
            <span className="font-medium text-ink">Registry records and values computed here: CC0-1.0</span> (public domain dedication; no permission needed,
            citation appreciated). Deposited files keep their archive's license, shown per file on each entry's Files tab.
          </p>
          <p>
            Proteins are identified by <a className="text-accent underline" href="https://www.uniprot.org/" target="_blank" rel="noreferrer">UniProtKB</a> (CC-BY-4.0).
            Each pinned input (URL, SHA-256, license) is listed in the <a className="text-accent underline" href="sources.lock.json">source lock</a>.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Metadata schema</h2>
        <div className={CARD}>
          <p>
            Records use schema 0.3.0: Dynamic PDB v0.2.0 field names where an equivalent exists, with HDX-MS additions. JSON Schemas:{" "}
            <a className="text-accent underline" href="schema/hdx_entry.v0.3.json">entry records</a> and{" "}
            <a className="text-accent underline" href="schema/hdx_view.v0.3.json">data views</a> (draft 0.3.0). Each record lists its additions in its{" "}
            <code className="font-mono text-[13px]">extensions</code> field; all current records use the same set:
          </p>
          <ul className="list-disc pl-5">{extensions.map((x) => <li key={x}>{x}</li>)}</ul>
          <p>
            Every term, field and calculation is defined on the <a className="text-accent underline" href="#/schema">Data model</a> page. See{" "}
            <a className="text-accent underline" href="#/api">API and example queries</a> for how to read the records from scripts.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Provenance terms</h2>
        <div className={CARD}>
          <dl className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-3 gap-y-2">
            {Object.values(TIER_STYLE).map((t) => (
              <div key={t.label} className="contents">
                <dt className="font-medium" style={{ color: t.color }}>Source: {t.label}</dt>
                <dd>{t.hint}</dd>
              </div>
            ))}
            {Object.entries(RAW_STYLE).map(([k, r]) => (
              <div key={k} className="contents">
                <dt className="font-medium" style={{ color: r.color }}>{r.label}</dt>
                <dd>{r.hint}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Credits</h2>
        <div className={CARD}>
          <p>
            Viewer components adapted from hetstar (rtviii), with permission. Structure display uses Mol*; plots use Plotly.
            A Prism prototype, Astera Institute.
          </p>
        </div>
      </section>
    </div>
  );
}
