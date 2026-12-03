import { useEffect, useMemo, useState } from "react";
import type Plotly from "plotly.js";

import { fetchJSON, labeling, useJSON } from "../hdx/data";
import DataTable from "../hdx/DataTable";
import { CLASSES, compute, project } from "../hdx/diff";
import { CLASS_HEX as CLASSES_HEX, NOT_TESTED_FILL } from "../hdx/colors";
import { Info } from "../hdx/info";
import Plot from "../hdx/Plot";
import type { AnyView, DiffClass, EntryListRow, PeptideView, ProteinIndex } from "../hdx/types";

// One protein (UniProt accession): its identity, its HDX-MS experiments, and where each
// experiment found differences, aligned on UniProt numbering.

// shared class palette (hdx/colors.ts); a heatmap cannot hatch, so "not tested" is a light fill here
const CLASS_HEX: Record<DiffClass, string> = { ...CLASSES_HEX, "not tested": NOT_TESTED_FILL };

export default function Protein({ accession }: { accession: string }) {
  const { data, error } = useJSON<ProteinIndex>("index.json");
  const name = data?.proteins.find((x) => x.uniprot === accession)?.name;
  useEffect(() => {
    if (name) document.title = `${name} (${accession}) | Prism HDX-MS registry`;
  }, [name, accession]);
  if (error) return <p className="text-danger">Could not load the protein list: {error}</p>;
  if (!data) return <p className="text-ink-muted">Loading protein…</p>;
  const p = data.proteins.find((x) => x.uniprot === accession);
  if (!p) return <p className="text-danger">No protein {accession}. <a className="underline" href="#/">Back to all proteins</a>.</p>;

  return (
    <div className="flex flex-col gap-5">
      <nav className="text-[13px] text-ink-muted">
        <a className="hover:text-accent" href="#/">All proteins</a> / <span className="text-ink-secondary">{p.uniprot}</span>
      </nav>
      <header className="flex flex-col gap-2 border-b border-line pb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[24px] font-semibold tracking-tight text-ink">{p.name}</h1>
          <span className="font-mono text-[13px] text-ink-muted">{p.uniprot}</span>
        </div>
        <p className="inline-flex flex-wrap items-center gap-1 text-[14px] text-ink-secondary">
          {p.gene && <><i>{p.gene}</i> · </>}<i>{p.organism}</i> · {p.length} residues
          <Info>
            From UniProtKB {p.uniprot} ({p.uniprot_id}), {p.reviewed ? "reviewed (Swiss-Prot)" : "unreviewed (TrEMBL)"}, entry version {p.entry_version}, {p.source.license}.
            The pinned record's SHA-256 ({p.source.sha256.slice(0, 12)}…) is in the source lock.
          </Info>
          <a className="ml-1 text-[13px] text-accent underline" href={`https://www.uniprot.org/uniprotkb/${p.uniprot}/entry`} target="_blank" rel="noreferrer">UniProt</a>
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">
          HDX-MS experiments ({p.entries.length})
          <Info>Each row is one labeling experiment: the states it compares were measured together. Click a row to open it.</Info>
        </h2>
        <DataTable<EntryListRow>
          rows={p.entries} rowKey={(e) => e.id} minWidth={860} noun="experiments" tableClass="text-[13.5px]" cellClass="px-3 py-2.5"
          onRowClick={(e) => (window.location.hash = `#/entry/${e.id}/explore/${p.uniprot}`)}
          cols={[
            { label: "Experiment", sort: (e) => e.name, text: (e) => `${e.name} ${e.id} ${e.method}`, cell: (e) => (
              <>
                <a className="font-medium text-accent underline" href={`#/entry/${e.id}/explore/${p.uniprot}`} onClick={(ev) => ev.stopPropagation()}>{e.name}</a>
                <span className="block font-mono text-[12px] text-ink-muted">{e.id} · {e.method}</span>
              </>
            ) },
            { label: "States compared", sort: (e) => e.constructs.join(" vs "), className: "text-ink-secondary", cell: (e) => e.constructs.join(" vs ") },
            { label: "Also in the sample", className: "text-ink-secondary",
              text: (e) => [...(e.conditions?.partners ?? []), ...e.structures.map((s) => s.pdb)].join(" "),
              cell: (e) => (e.conditions?.partners.length ? e.conditions.partners.join(", ") : e.structures.length ? `PDB ${e.structures.map((s) => s.pdb).join(", ")}` : "–") },
            { label: "Labeling", className: "text-ink-secondary", cell: (e) => (e.conditions ? labeling(e) : "see entry") },
            { label: "Peptides", sort: (e) => e.summary?.n_peptides, className: "tabular-nums text-ink-secondary",
              cell: (e) => (e.summary ? `${e.summary.n_peptides} · ${Math.round(e.summary.coverage * 100)}% coverage` : "–") },
            { label: "Archive", sort: (e) => e.raw, facet: { label: "Archive", value: (e) => e.raw?.split(" ")[0] ?? "none" }, className: "font-mono text-[12.5px]",
              cell: (e) => <span style={{ color: e.raw ? undefined : "#b4231d" }}>{e.raw ?? "raw input not found"}</span> },
          ]}
        />
      </section>

      <Compare rows={p.entries} length={p.length} uniprot={p.uniprot} />
    </div>
  );
}

/** where each experiment found differences, on UniProt numbering (default criteria, largest |ΔD| over time) */
export function Compare({ rows, length, uniprot, figureOnly = false }: { rows: EntryListRow[]; length: number; uniprot: string; figureOnly?: boolean }) {
  const [views, setViews] = useState<{ row: EntryListRow; view: PeptideView }[] | null>(null);
  useEffect(() => {
    let live = true;
    const peptideRows = rows.filter((r) => r.view);
    Promise.all(peptideRows.map((r) => fetchJSON<AnyView>(`views/${r.view}.json`).then((v) => ({ row: r, view: v }))))
      .then((all) => live && setViews(all.filter((x): x is { row: EntryListRow; view: PeptideView } => x.view.kind === "peptide")));
    return () => {
      live = false;
    };
  }, [rows]);

  const lanes = useMemo(() => (views ?? []).flatMap(({ row, view }) => view.comparisons.map((comp) => {
    const res = project(view, compute(view, comp, comp.criteria), "max", "weighted");
    const lab = (id: string) => view.states.find((s) => s.id === id)?.label ?? id;
    const byUnp = new Map<number, { cls: DiffClass; n: number }>();
    for (const [pos, r] of res) {
      const u = pos - view.numbering.offset;
      if (u >= 1 && u <= length) byUnp.set(u, { cls: r.class, n: r.n });
    }
    return { name: view.comparisons.length > 1 ? `${row.name}: ${lab(comp.a)} vs ${lab(comp.b)}` : row.name, entry: row.id, byUnp };
  })), [views, length]);

  if (!views) return <p className="text-[13px] text-ink-muted">Loading experiments…</p>;
  if (!lanes.length) return null;
  const x = Array.from({ length }, (_, i) => i + 1);
  const code = new Map(CLASSES.map((c, i) => [c, i]));
  const n = CLASSES.length;
  const colorscale = CLASSES.flatMap((c, i) => [[i / n, CLASS_HEX[c]], [(i + 1) / n, CLASS_HEX[c]]]) as [number, string][];
  const data: Partial<Plotly.Data>[] = [{
    type: "heatmap", x, y: lanes.map((l) => l.name),
    z: lanes.map((l) => x.map((u) => { const r = l.byUnp.get(u); return r ? code.get(r.cls)! + 0.5 : null; })),
    text: lanes.map((l) => x.map((u) => { const r = l.byUnp.get(u); return r ? `${r.cls} (${r.n} peptides)` : "not covered"; })) as unknown as string[],
    zmin: 0, zmax: n, colorscale, showscale: false, xgap: 0, ygap: 3,
    hovertemplate: "residue %{x}<br>%{text}<extra>%{y}</extra>",
  }];
  const layout: Partial<Plotly.Layout> = {
    xaxis: { title: { text: `residue (UniProt ${uniprot})` }, range: [0.5, length + 0.5] },
    yaxis: { automargin: true, autorange: "reversed" },
    margin: { l: 12, r: 12, t: 8, b: 52 },
  };
  const figure = (
    <div className="rounded-lg border border-line bg-white p-3">
      <Plot data={data} layout={layout} height={90 + 34 * lanes.length} onClick={(e) => {
        const y = e.points[0]?.y;
        const lane = lanes.find((l) => l.name === y);
        if (lane) window.location.hash = `#/entry/${lane.entry}/explore/${uniprot}`;
      }} />
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-ink-muted">
        {CLASSES.map((c) => (
          <span key={c} className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-line-strong" style={{ background: CLASS_HEX[c] }} />{c}
          </span>
        ))}
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm border border-line-strong bg-white" />not covered</span>
      </div>
    </div>
  );
  if (figureOnly) return figure;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">
        Where each experiment found differences
        <Info wide>
          Each row is one comparison within one experiment, drawn on UniProt numbering: the residue classes at each peptide's time of largest |ΔD|, with each
          experiment's default significance criteria. White: not covered. Experiments differ in D₂O level, pH, temperature, partners and criteria, so compare where
          effects occur, not their size. Uptake values from different experiments are not directly comparable.
        </Info>
      </h2>
      {figure}
    </section>
  );
}
