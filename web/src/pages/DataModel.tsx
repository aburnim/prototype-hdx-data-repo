import { useMemo, useState } from "react";

import { useJSON } from "../hdx/data";
import DataTable from "../hdx/DataTable";

// The data model for readers: a worked example, every term (definition, field, unit, how it is
// computed, code, example), what is planned and still open, and every field of schema 0.3.0.
// Rendered from public/data-model.json and public/schema-fields.json, the same files that
// produce data-model.md (scripts/data-model-md.mjs) for scripts and LLM tools.

interface Term {
  term: string; definition: string; field?: string; unit?: string; tier?: string;
  computed_as?: string; code?: string; example?: string;
}
interface Model {
  title: string; schema_version: string; updated: string; summary: string;
  how_to_read: Record<string, string>;
  records: { name: string; path: string; schema: string | null; holds: string }[];
  worked_example?: { title: string; intro: string; steps: { step: string; what: string; field: string }[] };
  sections: { id: string; title: string; intro?: string; terms: Term[] }[];
  planned?: { item: string; status: string; note: string }[];
  open_questions?: { question: string; for: string }[];
  display_fields: string;
}
interface Field {
  record: "entry" | "view"; path: string; type: string; allowed: string[] | null; required: boolean;
  description: string | null; filled: number; of: number;
}

const H2 = "text-[13px] font-semibold uppercase tracking-wide text-ink-muted";
const LINK = "text-accent underline";
const TIER_COLOR: Record<string, string> = { "computed here": "#663be4", copied: "#1b7837", curated: "#8a5a00", identifier: "#4b4e5a" };

function tierColor(t?: string) {
  if (!t) return undefined;
  return TIER_COLOR[Object.keys(TIER_COLOR).find((k) => t.startsWith(k)) ?? ""];
}

export default function DataModel() {
  const { data: m, error } = useJSON<Model>("data-model.json");
  const { data: fieldFile } = useJSON<{ fields: Field[] }>("schema-fields.json");
  const [q, setQ] = useState("");
  const sections = useMemo(() => {
    if (!m) return [];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return m.sections;
    return m.sections
      .map((s) => ({ ...s, terms: s.terms.filter((t) => { const h = JSON.stringify(t).toLowerCase(); return terms.every((w) => h.includes(w)); }) }))
      .filter((s) => s.terms.length);
  }, [m, q]);
  if (error) return <p className="text-danger">Could not load the data model: {error}</p>;
  if (!m) return <p className="text-ink-muted">Loading…</p>;
  const total = m.sections.reduce((n, s) => n + s.terms.length, 0);
  const shown = sections.reduce((n, s) => n + s.terms.length, 0);
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const fields = fieldFile?.fields ?? [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 border-b border-line pb-4">
        <h1 className="text-[24px] font-semibold tracking-tight text-ink">Data model</h1>
        <p className="max-w-[80ch] text-[15px] text-ink-secondary">{m.summary}</p>
        <p className="text-[13.5px] text-ink-muted">
          Schema version {m.schema_version} · updated {m.updated} · machine-readable:{" "}
          <a className={`font-mono ${LINK}`} href="data-model.json">data-model.json</a>,{" "}
          <a className={`font-mono ${LINK}`} href="schema-fields.json">schema-fields.json</a>,{" "}
          <a className={`font-mono ${LINK}`} href="data-model.md">data-model.md</a>,{" "}
          <a className={`font-mono ${LINK}`} href="llms.txt">llms.txt</a> · <a className={LINK} href="#/api">API and example queries</a>
        </p>
      </header>

      {m.worked_example && (
        <section className="flex flex-col gap-2" aria-labelledby="dm-example">
          <h2 id="dm-example" className={H2}>{m.worked_example.title}</h2>
          <p className="text-[14px] text-ink-secondary">{m.worked_example.intro}</p>
          <ol className="flex flex-col divide-y divide-line rounded-lg border border-line bg-white text-[14px]">
            {m.worked_example.steps.map((s, i) => (
              <li key={s.step} className="grid gap-1 px-3 py-2 md:grid-cols-[28px_190px_minmax(0,1fr)_minmax(0,0.8fr)] md:gap-3">
                <span className="font-mono text-ink-muted">{i + 1}</span>
                <span className="font-semibold text-ink">{s.step}</span>
                <span className="text-ink-secondary">{s.what}</span>
                <code className="break-words font-mono text-[12.5px] text-ink-muted">{s.field}</code>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h2 className={H2}>How to read this page</h2>
          <dl className="rounded-lg border border-line bg-white text-[13.5px]">
            {Object.entries(m.how_to_read).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 border-b border-line px-3 py-2 last:border-0">
                <dt className="font-medium text-ink">{k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</dt>
                <dd className="text-ink-secondary">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className={H2}>Records</h2>
          <dl className="rounded-lg border border-line bg-white text-[13.5px]">
            {m.records.map((r) => (
              <div key={r.path} className="grid grid-cols-[150px_minmax(0,1fr)] gap-2 border-b border-line px-3 py-2 last:border-0">
                <dt className="font-medium text-ink">{r.name}</dt>
                <dd className="text-ink-secondary">
                  <code className="font-mono text-[12.5px]">{r.path}</code>
                  {r.schema && <> · schema <a className={`font-mono text-[12.5px] ${LINK}`} href={r.schema}>{r.schema.split("/").pop()}</a></>}
                  <span className="block">{r.holds}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-[#f8f9fc]/95 px-4 py-2 backdrop-blur">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a term, field or formula…" aria-label="Find a term"
          className="h-9 w-80 rounded border border-line-strong bg-white px-2 text-[14px] placeholder:text-ink-muted focus:border-accent focus:outline-none" />
        <nav aria-label="Sections" className="flex flex-wrap gap-x-3 gap-y-1 text-[13.5px]">
          {m.sections.map((s) => <button key={s.id} type="button" className="text-accent hover:underline" onClick={() => jump(`dm-${s.id}`)}>{s.title}</button>)}
          <button type="button" className="text-accent hover:underline" onClick={() => jump("dm-planned")}>Planned and open</button>
          <button type="button" className="text-accent hover:underline" onClick={() => jump("dm-fields")}>All fields</button>
        </nav>
        {q && <span className="text-[13px] text-ink-muted">{shown} of {total} terms</span>}
      </div>

      {sections.map((s) => (
        <section key={s.id} id={`dm-${s.id}`} className="flex scroll-mt-16 flex-col gap-2">
          <h2 className={H2}>{s.title}</h2>
          {s.intro && <p className="text-[13.5px] text-ink-secondary">{s.intro}</p>}
          <div className="overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full min-w-[900px] text-left text-[13.5px]">
              <thead className="bg-surface-muted text-[12px] uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="w-[17%] px-3 py-2 font-semibold">Term</th>
                  <th className="w-[38%] px-3 py-2 font-semibold">Definition and calculation</th>
                  <th className="w-[25%] px-3 py-2 font-semibold">Field and code</th>
                  <th className="w-[20%] px-3 py-2 font-semibold">Example</th>
                </tr>
              </thead>
              <tbody>
                {s.terms.map((t) => (
                  <tr key={t.term} className="border-t border-line align-top">
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-ink">{t.term}</span>
                      {t.unit && <span className="block text-[12.5px] text-ink-muted">unit: {t.unit}</span>}
                      {t.tier && <span className="block text-[12.5px] font-medium" style={{ color: tierColor(t.tier) }}>{t.tier}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-ink-secondary">
                      {t.definition}
                      {t.computed_as && (
                        <span className="mt-1.5 block rounded border border-line bg-surface-muted px-2 py-1 text-[13px] text-ink">
                          <span className="font-semibold">Computed as: </span>{t.computed_as}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {t.field && <code className="block break-words font-mono text-[12.5px] text-ink">{t.field}</code>}
                      {t.code && <code className="mt-1 block break-words font-mono text-[12px] text-ink-muted">{t.code}</code>}
                    </td>
                    <td className="px-3 py-2.5 text-ink-secondary">{t.example ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {!sections.length && <p className="text-[14px] text-ink-muted">No term matches “{q}”.</p>}

      <section id="dm-planned" className="grid scroll-mt-16 gap-4 lg:grid-cols-2">
        {m.planned && (
          <div className="flex flex-col gap-2">
            <h2 className={H2}>Planned</h2>
            <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-white text-[13.5px]">
              {m.planned.map((p) => (
                <li key={p.item} className="px-3 py-2">
                  <span className="font-medium text-ink">{p.item}</span>
                  <span className="ml-1.5 rounded bg-surface-muted px-1.5 py-0.5 text-[12px] text-ink-muted">{p.status}</span>
                  <span className="block text-ink-secondary">{p.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {m.open_questions && (
          <div className="flex flex-col gap-2">
            <h2 className={H2}>Open questions</h2>
            <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-white text-[13.5px]">
              {m.open_questions.map((o) => (
                <li key={o.question} className="px-3 py-2 text-ink-secondary">
                  {o.question} <span className="text-ink-muted">For: {o.for}.</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section id="dm-fields" className="flex scroll-mt-16 flex-col gap-2">
        <h2 className={H2}>All fields of schema {m.schema_version} ({fields.length})</h2>
        <p className="text-[13.5px] text-ink-secondary">
          Generated from the JSON Schemas and the current records. Filled: how many current records hold a value (for canonical table rows, how many
          reference the table as CSV). A field filled in no record is defined but not yet used.
        </p>
        {fields.length > 0 && (
          <DataTable<Field>
            rows={fields} rowKey={(f) => `${f.record}:${f.path}`} minWidth={980} noun="fields" search
            cols={[
              { label: "Field", sort: (f) => f.path, text: (f) => `${f.path} ${f.description ?? ""}`,
                cell: (f) => <code className="break-words font-mono text-[12.5px] text-ink">{f.path}</code> },
              { label: "Record", sort: (f) => f.record, facet: { label: "Record", value: (f) => f.record }, cell: (f) => f.record },
              { label: "Type and allowed values", sort: (f) => f.type, className: "text-ink-secondary",
                cell: (f) => <>{f.type || "–"}{f.allowed && <span className="block font-mono text-[12px] text-ink-muted">{f.allowed.join(" | ")}</span>}</> },
              { label: "Required", sort: (f) => (f.required ? 1 : 0), facet: { label: "Required", value: (f) => (f.required ? "required" : "optional") },
                cell: (f) => (f.required ? "yes" : "") },
              { label: "Filled", sort: (f) => f.filled, facet: { label: "Filled", value: (f) => (f.filled ? "filled" : "not yet filled") },
                className: "tabular-nums", cell: (f) => <span style={{ color: f.filled ? "#1b7837" : "#4b4e5a" }}>{f.filled}/{f.of}</span> },
              { label: "Description", className: "text-ink-secondary", cell: (f) => f.description ?? "–" },
            ]}
          />
        )}
      </section>

      <p className="text-[13px] text-ink-muted"><span className="font-medium text-ink-secondary">Display fields: </span>{m.display_fields}</p>
    </div>
  );
}
