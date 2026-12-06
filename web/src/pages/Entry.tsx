import "molstar/lib/mol-plugin-ui/skin/light.scss";

import { Fragment, type ReactNode, useEffect, useState } from "react";

import { fmt, metricLabel, useJSON } from "../hdx/data";
import DataTable from "../hdx/DataTable";
import { Info } from "../hdx/info";
import { entryUrl } from "../hdx/site";
import PeptideExplorer from "../hdx/PeptideExplorer";
import Provenance from "../hdx/Provenance";
import { CopyBlock, derivationLabel, inputSummary, ProvenanceProvider, RAW_STYLE, SourceLine, TIER_STYLE } from "../hdx/provenance-card";
import type { AnyView as View, ChecklistItem, Derivation, EntryRecord, Metric, PolymerEntity, ProteinIndex, Sample } from "../hdx/types";

// One entry: an HDX-MS experiment (states compared within one labeling experiment) or a
// reference structure. Explore shows the data; Overview describes the experiment and how
// completely it is reported; Files lists the records and archive files.

const TABS = [
  { id: "explore", label: "Explore" },
  { id: "overview", label: "Overview" },
  { id: "files", label: "Files" },
] as const;

const ARCHIVES: { key: string; name: string; url: (acc: string) => string }[] = [
  { key: "pride", name: "PRIDE", url: (a) => `https://www.ebi.ac.uk/pride/archive/projects/${a}` },
  { key: "massive", name: "MassIVE", url: (a) => `https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=${a}` },
  { key: "zenodo", name: "Zenodo", url: (a) => `https://zenodo.org/records/${a}` },
];

const LINK = "text-accent underline";

export default function Entry({ id, tab, sub }: { id: string; tab: string; sub?: string }) {
  const { data: rec, error } = useJSON<EntryRecord>(`entries/${id}.json`);
  // entries with several proteins have one view per protein; the 4th route part picks one
  const viewId = rec ? rec.views?.find((v) => v.uniprot === sub)?.view ?? rec.view : null;
  const { data: view, error: viewError } = useJSON<View>(viewId ? `views/${viewId}.json` : null);
  useEffect(() => {
    if (tab === "provenance" && rec && view) document.getElementById("provenance")?.scrollIntoView();
  }, [tab, rec, view]);
  useEffect(() => {
    if (rec) document.title = `${rec.title} (${rec.id}) | Prism HDX-MS registry`;
  }, [rec]);
  if (error) return <p className="text-danger">No entry {id}. <a className="underline" href="#/">Back to all proteins</a>.</p>;
  if (viewError) return <p className="text-danger">Could not load the data view: {viewError}</p>;
  if (!rec || !view) return <p className="text-ink-muted">Loading entry…</p>;
  const active = tab === "provenance" || tab === "models" ? "overview" : tab === "downloads" ? "files" : TABS.some((t) => t.id === tab) ? tab : "explore";
  const uniprot = view.protein.uniprot;

  return (
    <div className="flex flex-col gap-4">
      <nav className="text-[13px] text-ink-muted">
        <a className="hover:text-accent" href="#/">All proteins</a>
        {uniprot && <> / <a className="hover:text-accent" href={`#/protein/${uniprot}`}>{view.protein.name} ({uniprot})</a></>}
        {" / "}<span className="text-ink-secondary">{rec.id}</span>
      </nav>
      <header className="flex flex-col gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[24px] font-semibold tracking-tight text-ink">{rec.kind === "hdx" && rec.views ? rec.title : view.name}</h1>
          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[13px] font-semibold text-accent">{rec.method}</span>
        </div>
        {!(rec.kind === "hdx" && rec.views) && <p className="text-[14px] text-ink-secondary">{rec.title}</p>}
        <Identifiers rec={rec} />
        <ReferenceLinks rec={rec} view={view} tab={active} />
      </header>

      <div className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <a key={t.id} href={`#/entry/${rec.id}/${t.id}${sub ? `/${sub}` : ""}`}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-[14px] font-medium ${active === t.id ? "border-accent text-accent" : "border-transparent text-ink-secondary hover:text-ink"}`}>
            {t.label}
          </a>
        ))}
      </div>

      <ProvenanceProvider entry={view}>
        {active === "explore" && (
          <>
            {rec.views && rec.views.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="inline-flex items-center gap-1 text-ink-muted">Protein <Info>This experiment measured several proteins of a complex. Each protein is shown separately, in its own UniProt numbering.</Info></span>
                {rec.views.map((v) => (
                  <a key={v.view} href={`#/entry/${rec.id}/explore/${v.uniprot}`}
                    className={`rounded border px-2 py-0.5 ${v.view === view.id ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-secondary hover:bg-surface-muted"}`}>
                    {v.protein} <span className="font-mono text-[12px] opacity-70">{v.uniprot}</span>
                  </a>
                ))}
              </div>
            )}
            {view.kind === "peptide" && <EntrySummary rec={rec} view={view} />}
            {view.kind === "peptide" && <ConditionsStrip rec={rec} view={view} />}
            {view.kind === "peptide" ? <PeptideExplorer key={view.id} view={view} /> : <p className="text-[13px] text-ink-muted">This view type is not shown in v0.3.</p>}
          </>
        )}
        {active === "overview" && <Overview rec={rec} view={view} />}
        {active === "files" && <Files rec={rec} view={view} />}
      </ProvenanceProvider>
    </div>
  );
}

/** the same four identifier rows on every entry */
function Identifiers({ rec }: { rec: EntryRecord }) {
  const refs = rec.external_refs;
  const archives = ARCHIVES.filter((a) => refs[a.key]);
  const muted = <span className="text-ink-muted">not recorded</span>;
  const rows: [string, ReactNode, string?][] = [
    ["Entry", <span className="font-mono">{rec.id}</span>, "This registry's identifier for the experiment (hdx_ prefix)."],
    ["External repository", archives.length ? archives.map((a, i) => (
      <Fragment key={a.key}>{i > 0 && " · "}{a.name} <a className={`font-mono ${LINK}`} href={a.url(refs[a.key])} target="_blank" rel="noreferrer">{refs[a.key]}</a></Fragment>
    )) : rec.kind === "structure" && refs.pdb ? <>PDB <a className={`font-mono ${LINK}`} href={`https://www.rcsb.org/structure/${refs.pdb}`} target="_blank" rel="noreferrer">{refs.pdb}</a></> : muted,
    "Archive that holds the deposited files; raw data stay there and are cited by link."],
    ["Data DOI", refs.data_doi ? <a className={`font-mono ${LINK}`} href={`https://doi.org/${refs.data_doi}`} target="_blank" rel="noreferrer">{refs.data_doi}</a> : (
      <>{muted}{archives.length > 0 && <span className="text-ink-muted"> · dataset record: {archives.map((a, i) => (
        <Fragment key={a.key}>{i > 0 && ", "}<a className={`font-mono ${LINK}`} href={a.url(refs[a.key])} target="_blank" rel="noreferrer">{a.name} {refs[a.key]}</a></Fragment>
      ))}</span>}</>
    ), "A DOI minted for the dataset itself. The archive record has none, so the accession is the persistent identifier."],
    ["Associated literature", refs.doi || refs.pmid ? (
      <>
        {refs.pmid && <>PubMed <a className={`font-mono ${LINK}`} href={`https://pubmed.ncbi.nlm.nih.gov/${refs.pmid}/`} target="_blank" rel="noreferrer">{refs.pmid}</a></>}
        {refs.pmid && refs.doi && " · "}
        {refs.doi && <>DOI <a className={`font-mono ${LINK}`} href={`https://doi.org/${refs.doi}`} target="_blank" rel="noreferrer">{refs.doi}</a></>}
      </>
    ) : muted, "The paper that describes the experiment."],
  ];
  return (
    <dl className="max-w-3xl overflow-hidden rounded-lg border border-line bg-white text-[13.5px]">
      {rows.map(([k, v, hint]) => (
        <div key={k} className="grid grid-cols-[180px_minmax(0,1fr)] gap-2 border-b border-line px-3 py-1.5 last:border-0">
          <dt className="inline-flex items-center gap-1 text-ink-muted">{k}{hint && <Info>{hint}</Info>}</dt>
          <dd className="min-w-0 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** HDX entry: its reference structures. Structure entry: the HDX entry it is the reference for. */
function ReferenceLinks({ rec, view, tab }: { rec: EntryRecord; view: View; tab: string }) {
  if (view.kind !== "peptide" || !view.structures.length) return null;
  const chip = "rounded border border-line-strong px-2 py-0.5 text-ink-secondary hover:bg-surface-muted";
  const stateLabel = (id: string) => view.states.find((s) => s.id === id)?.label ?? id;
  if (rec.kind === "hdx") {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
        <span className="inline-flex items-center gap-1 text-ink-muted">Reference structures <Info>Deposited models used for residue numbering and comparison, one per state. They are not treated as the true structure.</Info></span>
        {view.structures.map((s) => (
          <a key={s.entry} href={`#/entry/${s.entry}/${tab}`} className={chip}>{s.pdb} <span className="opacity-70">{stateLabel(s.state)}</span></a>
        ))}
      </div>
    );
  }
  // a structure can be the reference for several HDX entries (linked_entries)
  const linked = rec.linked_entries?.length ? rec.linked_entries : view.members.filter((m) => m.kind === "hdx").map((m) => ({ entry: m.id, basis: m.title }));
  if (!linked.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
      <span className="text-ink-muted">Reference structure for</span>
      {linked.map((l) => <a key={l.entry} href={`#/entry/${l.entry}/${tab}`} className={chip}>{l.basis.replace(/^reference structure for /, "")}</a>)}
    </div>
  );
}

/** Explore: the labeling conditions and correction status, in view while reading the plots.
 * A missing condition shows as "not reported", with the reason and the question to the authors. */
function ConditionsStrip({ rec, view }: { rec: EntryRecord; view: Extract<View, { kind: "peptide" }> }) {
  const c = rec.experiment_conditions ?? {};
  const hasFd = view.states.some((s) => Object.keys(view.fd[s.id] ?? {}).length > 0);
  const show = (v: unknown, unit = "") => (Array.isArray(v) ? v.join(", ") : `${v}${unit}`);
  const items: { k: string; v: ReactNode; missing?: string }[] = [
    { k: "D₂O", v: c.d2o_percent?.value != null ? show(c.d2o_percent.value, "%") : null, missing: c.d2o_percent?.reason ?? c.d2o_percent?.note },
    { k: c.pH?.kind?.startsWith("pD") ? "pD" : "pH", v: c.pH?.value != null ? <>{show(c.pH.value)}{c.pH.kind && <span className="text-ink-muted"> ({c.pH.kind})</span>}</> : null, missing: c.pH?.reason },
    { k: "Temperature", v: c.temperature_C?.value != null ? show(c.temperature_C.value, " °C") : null, missing: c.temperature_C?.reason },
    { k: "Quench", v: c.quench?.value != null ? show(c.quench.value) : null, missing: c.quench?.reason },
    { k: "Replicates", v: c.replicates?.value != null ? show(c.replicates.value) : null, missing: c.replicates?.reason },
    { k: "Back-exchange", v: hasFd ? "fully deuterated control deposited" : <span className="font-medium text-[#8a5a00]">not corrected: no fully deuterated control</span> },
  ];
  return (
    <section aria-label="Labeling conditions" className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 rounded-lg border border-line bg-white px-3 py-2 text-[13.5px]">
      <span className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">Conditions</span>
      {items.map((x) => (
        <span key={x.k} className="inline-flex items-baseline gap-1.5">
          <span className="text-ink-muted">{x.k}</span>
          {x.v != null ? <span className="text-ink">{x.v}</span> : (
            <span className="inline-flex items-center gap-1">
              <span className="rounded bg-[#eeeff2] px-1.5 py-0.5 text-[12.5px] font-medium text-ink-secondary">not reported</span>
              {x.missing && <Info label={`Why ${x.k} is not reported`}>{x.missing}</Info>}
            </span>
          )}
        </span>
      ))}
    </section>
  );
}

/** Explore: what this entry holds, as the same fixed fields on every entry */
function EntrySummary({ rec, view }: { rec: EntryRecord; view: Extract<View, { kind: "peptide" }> }) {
  const lab = (id: string) => view.states.find((s) => s.id === id)?.label ?? id;
  const times = view.time_bins.filter((t) => t.t_s != null);
  const reps = [...new Set(view.states.map((s) => s.replicates.length))];
  const rows: [string, ReactNode, string?][] = [
    ["Protein", <>{view.protein.name}{view.protein.uniprot && <span className="font-mono text-ink-muted"> · UniProt {view.protein.uniprot}</span>}</>],
    ["States", <>{view.states.length}: {view.states.map((s) => s.label).join("; ")}</>, "Samples measured in the same labeling experiment that differ in one respect (construct, ligand or partner)."],
    ["Labeling times", times.length ? <>{times.length}: {times[0].label} to {times[times.length - 1].label}</> : "not reported", "How long the protein was exposed to D₂O before quenching."],
    ["Replicates", reps.length === 1 ? `${reps[0]} per state and time` : `${reps.join(" or ")} per state and time`, "Repeated measurements of the same state and labeling time."],
    ["Peptides", view.summary ? <>{view.summary.n_peptides} peptides covering {Math.round(view.summary.coverage * 100)}% of the measured sequence</> : "not computed", "Peptides identified after digestion; each one reports deuterium uptake for its stretch of sequence."],
    ["Comparisons", <>{view.comparisons.length}: {view.comparisons.map((c) => `${lab(c.a)} vs ${lab(c.b)}`).join("; ")}</>, "Pairs of states whose uptake can be compared; choose one under Comparison below."],
    ["Reading the classes", <>Protected: lower deuterium uptake in the second state. Deprotected: higher uptake. Classes depend on the significance test chosen below.</>],
  ];
  return (
    <section className="rounded-lg border border-line bg-white" aria-labelledby="summary-h">
      <h2 id="summary-h" className="border-b border-line px-3 py-2 text-[13px] font-semibold uppercase tracking-wide text-ink-muted">What's in this entry</h2>
      <dl className="grid text-[13.5px] md:grid-cols-2">
        {rows.map(([k, v, hint]) => (
          <div key={k} className="grid grid-cols-[150px_minmax(0,1fr)] gap-2 border-b border-line px-3 py-1.5 md:[&:nth-last-child(-n+1)]:border-0">
            <dt className="inline-flex items-center gap-1 text-ink-muted">{k}{hint && <Info>{hint}</Info>}</dt>
            <dd className="min-w-0 text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="px-3 py-2 text-[12.5px] text-ink-muted">Record: {rec.id} · method {rec.method}.</p>
    </section>
  );
}

function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="rounded-lg border border-line bg-white text-[13.5px]">
      {rows.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[170px_minmax(0,1fr)] gap-2 border-b border-line px-3 py-2 last:border-0">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="min-w-0 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function H2({ children, info, id }: { children: ReactNode; info?: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="inline-flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink-muted">
      {children}
      {info && <Info wide>{info}</Info>}
    </h2>
  );
}

function MetricTile({ m }: { m: Metric }) {
  const meta = metricLabel(m.key);
  const digits = m.unit === "peptides" || (Number.isInteger(m.value) && Math.abs(m.value) >= 10) ? 0 : 2;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2">
      <div className="inline-flex items-center gap-1 text-[12.5px] text-ink-muted">{meta.label}{meta.hint && <Info>{meta.hint}</Info>}</div>
      <div className="text-[18px] font-semibold tabular-nums text-ink">
        {fmt(m.value, digits)} <span className="text-[12.5px] font-normal text-ink-muted">{m.unit ?? ""}</span>
      </div>
      <SourceLine id={`metric:${m.key}`} />
    </div>
  );
}

export const STATUS_STYLE: Record<ChecklistItem["status"], { color: string; bg: string; hint: string }> = {
  reported: { color: "#1b7837", bg: "#e8f4ea", hint: "Stated in the archive record or the paper (copied, with its source)." },
  "computed here": { color: "#663be4", bg: "#efeafd", hint: "Calculated by this repository from the deposited files." },
  inferred: { color: "#8a5a00", bg: "#fbf1dc", hint: "Not stated by the authors; inferred by the curator. Needs confirmation." },
  conflict: { color: "#b4231d", bg: "#fbe9e8", hint: "Sources disagree (for example the archive record and the paper). Both are shown." },
  "not reported": { color: "#4b4e5a", bg: "#eeeff2", hint: "Not stated in the archive record or the paper." },
};

export function StatusChip({ s }: { s: ChecklistItem["status"] }) {
  const st = STATUS_STYLE[s];
  return <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-[12.5px] font-medium" style={{ color: st.color, background: st.bg }} title={st.hint}>{s}</span>;
}

/** where each checklist item is stored: entry record fields, or "view:" for the per-protein data view */
const CHECKLIST_FIELD: Record<string, string> = {
  identity: "polymer_entities[].uniprot_mappings[].accession",
  construct: "polymer_entities[].construct, .sequence",
  states: "hdx.samples[]; view: states[]",
  d2o: "experiment_conditions.d2o_percent",
  ph: "experiment_conditions.pH",
  temperature: "experiment_conditions.temperature_C",
  buffer: "experiment_conditions.buffer",
  times: "experiment_conditions.times_s",
  replicates: "experiment_conditions.replicates",
  quench: "experiment_conditions.quench",
  digestion: "experiment_conditions.digestion",
  lc: "experiment_conditions.lc",
  ms: "experiment_conditions.ms",
  identification: "runs[] (identification run)",
  processing: "runs[] (uptake run)",
  back_exchange: "view: fd",
  coverage: "view: summary",
  repeatability: "view: reproducibility",
  significance: "view: comparisons[].criteria",
  raw: "artifacts[] (level L0)",
  license: "artifacts[].license",
  publication: "external_refs.doi",
};

function Overview({ rec, view }: { rec: EntryRecord; view: View }) {
  const metrics = view.metrics.filter((m) => m.entry === rec.id);
  const samples = rec.hdx?.samples ?? [];
  const pe = new Map(rec.polymer_entities.map((p) => [p.id, p]));
  const registered = !!rec.checklist;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Facts rows={[
          ["Method", rec.method],
          ...(view.kind === "peptide" && rec.kind === "hdx"
            ? [["States compared", view.states.map((s) => s.label).join(" vs ")] as [ReactNode, ReactNode]] : []),
          ...(rec.registration ? [[<span className="inline-flex items-center gap-1">Registered from <Info>The submitter gave only this archive link. Metadata and files were read from the archive by pipeline/intake.py; a curator completed what the archive does not state.</Info></span>,
            <><a className="break-all text-accent underline" href={rec.registration.link} target="_blank" rel="noreferrer">{rec.registration.archive} {rec.registration.accession}</a> <span className="text-ink-muted">· read {rec.registration.retrieved.slice(0, 10)}</span></>] as [ReactNode, ReactNode]] : []),
          [<span className="inline-flex items-center gap-1">Revision history <Info>A new revision is made when any stored value, condition, file or analysis parameter changes. Each revision is kept as a fixed file that is never rewritten; the newest is shown. The entry ID never changes.</Info></span>, (
            <span className="flex flex-col gap-0.5">
              {[...(rec.revisions ?? [{ revision_number: rec.revision.revision_number, state: rec.revision.state, published_at: rec.revision.published_at ?? "", change_summary: rec.revision.change_summary, file: `entries/${rec.id}.json` }])].reverse().map((r) => (
                <span key={r.revision_number}>
                  <a className="text-accent underline" href={r.file} download>Revision {r.revision_number}</a>{" "}
                  <span className={`rounded px-1.5 py-0.5 text-[12.5px] font-medium ${r.state === "active" ? "bg-[#e8f4ea] text-[#1b7837]" : "bg-[#eeeff2] text-ink-secondary"}`}>{r.state === "active" ? "active" : "superseded"}</span>
                  <span className="text-ink-muted"> · {r.published_at || "date not recorded"}{r.change_summary ? ` · ${r.change_summary}` : ""}</span>
                </span>
              ))}
              {rec.revision.code_commit && (
                <span className="text-ink-muted">Built from code commit <a className="font-mono text-accent underline" href={`https://github.com/aburnim/prototype-hdx-data-repo/tree/${rec.revision.code_commit}`} target="_blank" rel="noreferrer">{rec.revision.code_commit.slice(0, 7)}</a></span>
              )}
            </span>
          )],
          ...(rec.kind === "hdx" && view.kind === "peptide" && !view.structures.length
            ? [[<span className="inline-flex items-center gap-1">Reference structure <Info>Reference structures are optional and kept as separate entries, so they can be added or updated without changing this entry.</Info></span>,
              <span className="text-ink-secondary">None linked; values are drawn on the sequence ({view.numbering.label} numbering).</span>] as [ReactNode, ReactNode]]
            : []),
        ]} />
        <div className="flex flex-col gap-3">
          {metrics.length > 0 && (
            <>
              <H2>Summary values</H2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{metrics.map((m) => <MetricTile key={m.key} m={m} />)}</div>
            </>
          )}
          {registered && view.kind === "peptide" && view.comparisons[0]?.authors_agreement && (
            <p className="rounded-lg border border-line bg-white p-3 text-[13.5px] text-ink-secondary">
              With the authors' criteria, this repository's test reproduces the authors' own significance calls in{" "}
              <b className="text-ink">{view.comparisons[0].authors_agreement.agree} of {view.comparisons[0].authors_agreement.total}</b> peptide-time cells for {view.protein.name}.
            </p>
          )}
        </div>
      </div>

      <Citations rec={rec} />

      <ProteinTable rec={rec} />

      {registered && (
        <section className="flex flex-col gap-2">
          <H2 info="Items an HDX-MS dataset should report, after the summary table recommended by Masson et al. 2019 (Nat. Methods 16, 595), plus identity and provenance. Each value shows where it came from, and the record field that stores it.">Reporting checklist</H2>
          <DataTable<ChecklistItem>
            rows={rec.checklist!} rowKey={(c) => c.key} minWidth={860} noun="items"
            cols={[
              { label: "Item", sort: (c) => c.label, text: (c) => `${c.label} ${CHECKLIST_FIELD[c.key] ?? ""}`, cell: (c) => (
                <>
                  <span className="inline-flex items-center gap-1 font-medium text-ink">{c.label}<Info>{c.hint}</Info></span>
                  {CHECKLIST_FIELD[c.key] && <code className="mt-0.5 block font-mono text-[12px] text-ink-muted" title="Field in the entry record (or, after 'view:', in the data view) that stores this value">{CHECKLIST_FIELD[c.key]}</code>}
                </>
              ) },
              { label: "Status", sort: (c) => c.status, facet: { label: "Status", value: (c) => c.status }, cell: (c) => <StatusChip s={c.status} /> },
              { label: "Value", sort: (c) => c.value, text: (c) => `${c.value ?? ""} ${c.note ?? ""}`, className: "text-ink-secondary", cell: (c) => (
                <>{c.value ?? "–"}{c.note && <span className="block text-[12.5px] text-ink-muted">{c.note}</span>}</>
              ) },
              { label: "Source", sort: (c) => c.source, facet: { label: "Source", value: (c) => c.source ?? "none" }, className: "text-ink-muted", cell: (c) => c.source ?? "–" },
            ]}
          />
        </section>
      )}

      {!registered && samples.length > 0 && (
        <section className="flex flex-col gap-2">
          <H2>Samples</H2>
          <DataTable<Sample>
            rows={samples} rowKey={(s) => s.id} minWidth={760} noun="samples"
            cols={[
              { label: "Sample", sort: (s) => s.id, className: "font-mono", cell: (s) => s.id },
              { label: "Construct", cell: (s) => pe.get(s.polymer_entity)?.construct ?? s.polymer_entity },
              { label: samples.some((s) => s.ligand !== undefined) ? "Ligand · replicates" : "Library",
                cell: (s) => (s.ligand !== undefined ? `${s.ligand ?? "none"} · ${(s.replicates ?? []).join(", ")}` : (s.library ?? "–")) },
              { label: "pH", sort: (s) => s.pH, cell: (s) => (s.pH != null ? `${s.pH.toFixed(1)}${s.pH_kind === "pH(read)" ? " (read)" : ""}` : s.pH_labels?.length ? s.pH_labels.join(" + ") + (s.merged_pH_series ? " (merged)" : "") : "not reported") },
              { label: "Temperature", sort: (s) => s.temperature_kelvin, cell: (s) => (s.temperature_kelvin != null ? `${s.temperature_kelvin} K` : "not reported") },
              { label: "Buffer", cell: (s) => s.buffer ?? "not reported" },
              { label: "Labeling times", cell: (s) => (s.labeling_times_s ? `${s.labeling_times_s.length}` : "–") },
            ]}
          />
        </section>
      )}

      <section className="flex flex-col gap-2" id="sequences">
        <H2 info="The measured sequence of each protein, aligned to its UniProt sequence. Substitutions are highlighted; residues outside the UniProt range (tags) are shown against gaps.">Sequences and alignment to UniProt</H2>
        {rec.polymer_entities.map((p) => <Alignment key={p.id} p={p} />)}
      </section>

      <details className="rounded-lg border border-line bg-white" open={false}>
        <summary className="cursor-pointer px-3 py-2 text-[13.5px] font-medium text-ink-secondary">Analyses stored with this entry ({rec.models.length})</summary>
        <div className="border-t border-line p-3"><Models rec={rec} /></div>
      </details>

      <details id="provenance" className="scroll-mt-4 rounded-lg border border-line bg-white">
        <summary className="cursor-pointer px-3 py-2 text-[13.5px] font-medium text-ink-secondary">Data provenance: input files, processing chain and raw-data status</summary>
        <div className="flex flex-col gap-6 border-t border-line p-3">
          <Provenance entry={view} highlight={rec.id} />
          <SourcesTable view={view} rec={rec} />
          <p className="text-[12.5px] text-ink-muted">Schema and provenance terms: see <a className={LINK} href="#/about">About</a>.</p>
        </div>
      </details>
    </div>
  );
}

/** "Cite the dataset" (archive record) and "Cite the paper", each copyable */
function Citations({ rec }: { rec: EntryRecord }) {
  const reg = rec.registration;
  const year = reg?.publication_date?.slice(0, 4);
  const dataset = reg
    ? [
      [reg.submitters?.length ? reg.submitters.join(", ") : null, year ? `(${year})` : null].filter(Boolean).join(" "),
      `${reg.title ?? "Untitled dataset"} [Dataset].`,
      `${reg.archive} ${reg.accession}. ${reg.link}`,
    ].filter(Boolean).join(". ").replace(/\.\./g, ".")
    : null;
  const paper = rec.citation ? `${rec.citation}${rec.external_refs.doi ? ` https://doi.org/${rec.external_refs.doi}` : ""}` : null;
  if (!dataset && !paper) return null;
  return (
    <section className="flex flex-col gap-2">
      <H2 info="Cite this registry entry when you use its curated conditions or values computed here (classes, projections, tables); cite the dataset when you reuse the deposited files; cite the paper for the study. The dataset citation is built from the archive record as deposited (submitters, title, accession).">Cite</H2>
      <EntryCitation rec={rec} />
      <div className="grid gap-3 lg:grid-cols-2">
        {dataset && (
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-ink">Cite the dataset (raw data source)</span>
            <CopyBlock wrap lines={[dataset]} />
          </div>
        )}
        {paper && (
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-ink">Cite the paper</span>
            <CopyBlock wrap lines={[paper]} />
          </div>
        )}
      </div>
    </section>
  );
}

/** "Cite this registry entry": entry ID, revision, date and persistent page URL, as text, BibTeX or RIS */
function EntryCitation({ rec }: { rec: EntryRecord }) {
  const [fmtSel, setFmtSel] = useState<"text" | "bibtex" | "ris">("text");
  const n = rec.revision.revision_number;
  const date = rec.revision.published_at ?? "";
  const year = date.slice(0, 4) || "n.d.";
  const url = entryUrl(rec.id);
  const publisher = rec.publisher?.name ?? "Prism project, Astera Institute";
  const archive = rec.registration ? `${rec.registration.archive} ${rec.registration.accession}` : null;
  const lines = {
    text: [`${publisher} (${year}). ${rec.title}. Prism HDX-MS registry, entry ${rec.id}, revision ${n}${date ? ` (${date})` : ""}. ${url}`],
    bibtex: [
      `@misc{prism_${rec.id}_r${n},`,
      `  title        = {${rec.title}},`,
      `  author       = {{${publisher}}},`,
      `  year         = {${year}},`,
      `  howpublished = {Prism HDX-MS registry, entry ${rec.id}, revision ${n}},`,
      `  url          = {${url}},`,
      `  note         = {${[archive && `Data: ${archive}`, rec.license && `License: ${rec.license}`].filter(Boolean).join("; ")}}`,
      "}",
    ],
    ris: [
      "TY  - DATA", `TI  - ${rec.title}`, `AU  - ${publisher}`, `PY  - ${year}`, ...(date ? [`DA  - ${date.replace(/-/g, "/")}`] : []),
      `ID  - ${rec.id}`, `ET  - revision ${n}`, `PB  - Prism HDX-MS registry`, `UR  - ${url}`, ...(archive ? [`N1  - Data: ${archive}`] : []), "ER  - ",
    ],
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium text-ink">Cite this registry entry</span>
        <span className="inline-flex overflow-hidden rounded border border-line-strong text-[12.5px]" role="group" aria-label="Citation format">
          {(["text", "bibtex", "ris"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={fmtSel === f} onClick={() => setFmtSel(f)}
              className={`px-1.5 py-0.5 ${fmtSel === f ? "bg-accent-soft text-accent" : "text-ink-secondary hover:bg-surface-muted"}`}>
              {f === "text" ? "Text" : f === "bibtex" ? "BibTeX" : "RIS"}
            </button>
          ))}
        </span>
        <span className="text-[12.5px] text-ink-muted">Contributor ORCID iDs and the publisher's ROR iD are not yet recorded.</span>
      </div>
      <CopyBlock wrap={fmtSel === "text"} lines={lines[fmtSel]} />
    </div>
  );
}

/** Proteins and constructs: the same rows for every entry, one column per protein */
function ProteinTable({ rec }: { rec: EntryRecord }) {
  const { data: index } = useJSON<ProteinIndex>("index.json");
  const prot = new Map((index?.proteins ?? []).map((p) => [p.uniprot, p]));
  const cols = rec.polymer_entities.map((p) => {
    const m = p.uniprot_mappings[0];
    const u = m ? prot.get(m.accession) : undefined;
    const before = m?.construct_begin && m.construct_begin > 1 ? p.sequence.slice(0, m.construct_begin - 1) : "";
    const after = m?.construct_end && m.construct_end < p.sequence.length ? p.sequence.slice(m.construct_end) : "";
    return { p, m, u, before, after };
  });
  const none = <span className="text-ink-muted">none</span>;
  const rows: [string, (c: (typeof cols)[number]) => ReactNode, string?][] = [
    ["Protein", (c) => (c.m ? <a className={LINK} href={`#/protein/${c.m.accession}`}>{c.u?.name ?? c.p.description}</a> : c.p.description)],
    ["UniProt", (c) => (c.m ? <a className={`font-mono ${LINK}`} href={`https://www.uniprot.org/uniprotkb/${c.m.accession}/entry`} target="_blank" rel="noreferrer">{c.m.accession}</a> : none), "UniProtKB accession, checked by aligning the measured sequence."],
    ["Gene", (c) => (c.u?.gene ? <i>{c.u.gene}</i> : "–")],
    ["Organism", (c) => (c.u ? <i>{c.u.organism}</i> : "–")],
    ["Measured sequence", (c) => <a className={LINK} href="#sequences" onClick={(e) => { e.preventDefault(); document.getElementById("sequences")?.scrollIntoView({ behavior: "smooth" }); }}>{c.p.sequence.length} residues</a>, "The sequence of the protein as measured (construct), from the deposited FASTA or the paper."],
    ["UniProt range covered", (c) => (c.m?.unp_begin != null ? <>{c.m.unp_begin}–{c.m.unp_end} <span className="text-ink-muted">(construct {c.m.construct_begin}–{c.m.construct_end})</span></> : none)],
    ["Residues outside UniProt", (c) => (c.before || c.after ? <span className="font-mono">{[c.before && `N-term ${c.before}`, c.after && `C-term ${c.after}`].filter(Boolean).join("; ")}</span> : none), "Construct residues with no UniProt counterpart, such as tags or cloning scars."],
    ["Substitutions vs UniProt", (c) => (c.m?.mismatches?.length ? <span className="font-mono">{c.m.mismatches.map((x) => `${x.uniprot}${x.unp_pos}${x.construct}`).join(", ")}</span> : none), "Positions where the measured residue differs from UniProt, in UniProt numbering (UniProt residue, position, measured residue)."],
    ["Construct notes", (c) => <span className="text-ink-secondary">{c.p.construct ?? "–"}</span>, "Curator's description of the construct(s), with where each part was read from."],
  ];
  return (
    <section className="flex flex-col gap-2">
      <H2 info="Identity and construct of each measured protein, in the same fields for every entry.">Proteins and constructs</H2>
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full text-left text-[13.5px]" style={{ minWidth: 360 + 260 * cols.length }}>
          <tbody>
            {rows.map(([k, f, hint]) => (
              <tr key={k} className="border-t border-line align-top first:border-0">
                <th scope="row" className="w-[200px] px-3 py-2 font-normal text-ink-muted"><span className="inline-flex items-center gap-1">{k}{hint && <Info>{hint}</Info>}</span></th>
                {cols.map((c) => <td key={c.p.id} className="px-3 py-2 text-ink">{f(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** construct over UniProt, 60 columns per line; substitutions highlighted, tags against gaps.
 * The UniProt line is rebuilt from the recorded gapless mapping and its substitutions. */
function Alignment({ p }: { p: PolymerEntity }) {
  const m = p.uniprot_mappings[0];
  const head = <div className="text-[13.5px] font-medium text-ink">{p.description} <span className="font-mono text-[12.5px] text-ink-muted">{p.sequence.length} residues{m ? ` · UniProt ${m.accession}` : ""}</span></div>;
  const gapless = m && m.construct_begin != null && m.construct_end != null && m.unp_begin != null && m.unp_end != null
    && m.construct_end - m.construct_begin === m.unp_end - m.unp_begin;
  if (!m || !gapless) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border border-line bg-white p-3">
        {head}
        {m && <p className="text-[12.5px] text-ink-muted">The mapping to UniProt contains gaps; the alignment is not drawn. Mapped range {m.unp_begin}–{m.unp_end}.</p>}
        <p className="break-all font-mono text-[12.5px] text-ink">{p.sequence}</p>
      </div>
    );
  }
  const sub = new Map((m.mismatches ?? []).map((x) => [x.construct_pos, x]));
  const cb = m.construct_begin!, ce = m.construct_end!, shift = m.unp_begin! - cb;
  // one column per construct residue
  const columns = Array.from(p.sequence, (aa, i) => {
    const pos = i + 1;
    const inside = pos >= cb && pos <= ce;
    const x = sub.get(pos);
    return { aa, unp: inside ? (x ? x.uniprot : aa) : "-", unpPos: inside ? pos + shift : null, kind: !inside ? "tag" : x ? "sub" : "same" };
  });
  const W = 60;
  const lines = Array.from({ length: Math.ceil(columns.length / W) }, (_, k) => columns.slice(k * W, (k + 1) * W).map((c, j) => ({ ...c, pos: k * W + j + 1 })));
  const cls = (k: string) => (k === "sub" ? "bg-danger-soft font-semibold text-danger" : k === "tag" ? "text-ink-muted" : "");
  const firstUnp = (l: (typeof lines)[number]) => l.find((c) => c.unpPos != null)?.unpPos ?? "";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-white p-3">
      {head}
      <div className="overflow-x-auto">
        <pre className="font-mono text-[12.5px] leading-[1.45] text-ink">
          {lines.map((l, k) => (
            <Fragment key={k}>
              <span className="text-ink-muted">{"construct".padEnd(10)}{String(l[0].pos).padStart(5)}  </span>{l.map((c) => <span key={c.pos} className={cls(c.kind)}>{c.aa}</span>)}{"\n"}
              {" ".repeat(17)}{l.map((c) => <span key={c.pos} className={c.kind === "sub" ? "text-danger" : "text-ink-muted"}>{c.kind === "same" ? "|" : c.kind === "sub" ? "*" : " "}</span>)}{"\n"}
              <span className="text-ink-muted">{"UniProt".padEnd(10)}{String(firstUnp(l)).padStart(5)}  </span>{l.map((c) => <span key={c.pos} className={cls(c.kind)}>{c.unp}</span>)}{"\n"}
              {k < lines.length - 1 && "\n"}
            </Fragment>
          ))}
        </pre>
      </div>
      <p className="text-[12.5px] text-ink-muted">
        | identical · <span className="font-semibold text-danger">*</span> substitution
        {m.mismatches?.length ? ` (${m.mismatches.map((x) => `${x.uniprot}${x.unp_pos}${x.construct}`).join(", ")})` : " (none)"} · - no UniProt counterpart.
        UniProt line rebuilt from the recorded mapping ({m.source ?? "alignment"}).
      </p>
    </div>
  );
}

/** the run chain as software names, consecutive repeats and this repository's steps collapsed */
function producedBy(d: Derivation, runs: Map<string, { software: string }>): string {
  const names = d.runs.map((r) => {
    const sw = runs.get(r)?.software ?? r;
    return sw.startsWith("hdx-data-repo") ? "this repository" : sw;
  });
  if (d.tier === "computed") names.push("this repository");
  return names.filter((n, i) => n !== names[i - 1]).join(" → ") || "deposited";
}

function SourcesTable({ view, rec }: { view: View; rec: EntryRecord }) {
  const runs = new Map(view.runs.map((r) => [r.id, r]));
  const rows = view.derivations.filter((d) => d.entry === rec.id || d.entry === null);
  return (
    <section className="flex flex-col gap-2">
      <H2 info={<>
        Each output shown on this entry, the archived files it was read from, the software chain that produced it, and whether it can be regenerated from the raw instrument files.
        {Object.values(TIER_STYLE).map((t) => <span key={t.label} className="mt-1 block"><b style={{ color: t.color }}>{t.label}</b>: {t.hint}</span>)}
      </>}>Data provenance by output</H2>
      {rows.length ? (
        <DataTable<Derivation>
          rows={rows} rowKey={(d) => d.id} minWidth={860} noun="outputs"
          cols={[
            { label: "Output", sort: (d) => derivationLabel(d), cell: (d) => (
              <>{derivationLabel(d)}{d.value != null && <span className="ml-1.5 font-mono text-ink-secondary">{fmt(d.value, d.unit === "peptides" || Math.abs(d.value) >= 10 ? 0 : 2)}{d.unit ? ` ${d.unit}` : ""}</span>}</>
            ) },
            { label: "Input files", text: (d) => inputSummary(view, d), cell: (d) => (
              <div className="flex max-w-[320px] flex-col gap-0.5">
                <span className="font-mono text-[12.5px] text-ink-secondary">{inputSummary(view, d)}</span>
                <SourceLine id={d.id} />
              </div>
            ) },
            { label: "Source", sort: (d) => TIER_STYLE[d.tier].label, facet: { label: "Source", value: (d) => TIER_STYLE[d.tier].label },
              cell: (d) => <span className="font-medium" style={{ color: TIER_STYLE[d.tier].color }}>{TIER_STYLE[d.tier].label}</span> },
            { label: "Processing chain", text: (d) => producedBy(d, runs), className: "text-ink-secondary", cell: (d) => producedBy(d, runs) },
            { label: "Rerun possible from raw data", sort: (d) => d.raw, facet: { label: "Raw data", value: (d) => RAW_STYLE[d.raw].label },
              cell: (d) => <span style={{ color: RAW_STYLE[d.raw].color }} title={RAW_STYLE[d.raw].hint}>{RAW_STYLE[d.raw].short}</span> },
          ]}
        />
      ) : <p className="text-[13px] text-ink-muted">No values displayed for this entry alone.</p>}
    </section>
  );
}

function Models({ rec }: { rec: EntryRecord }) {
  const runs = new Map(rec.runs.map((r) => [r.id, r]));
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {rec.models.map((m) => {
        const run = m.run ? runs.get(m.run) : undefined;
        return (
          <article key={m.id} className="flex flex-col gap-1 rounded-lg border border-line p-3 text-[13px]">
            <h3 className="text-[14px] font-semibold text-ink">{m.title}</h3>
            <p className="text-ink-secondary">{m.model_type} · {run ? `${run.software_name}${run.software_version ? ` ${run.software_version.slice(0, 7)}` : ""}` : "deposited model"}</p>
            <p className="font-mono text-[12px] text-ink-muted">{m.id}</p>
          </article>
        );
      })}
    </div>
  );
}

function size(n?: number) {
  return n == null ? "–" : n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} kB` : `${n} bytes`;
}

type Art = EntryRecord["artifacts"][number];

function FileTable({ rows, noun }: { rows: Art[]; noun: string }) {
  return (
    <DataTable<Art>
      rows={rows} rowKey={(a) => a.id} minWidth={720} noun={noun}
      cols={[
        { label: "File", sort: (a) => a.name, cell: (a) => <a className="break-all text-accent underline" href={a.uri.replace(/^ftps:\/\//, "ftp://")} target="_blank" rel="noreferrer">{a.name}</a> },
        { label: "Role", sort: (a) => (a as { role?: string }).role ?? a.format, facet: { label: "Role", value: (a) => (a as { role?: string }).role ?? a.format },
          cell: (a) => (a as { role?: string }).role ?? a.format },
        { label: "Size", sort: (a) => a.size_bytes, className: "whitespace-nowrap tabular-nums", cell: (a) => size(a.size_bytes) },
        { label: "License", sort: (a) => a.license, facet: { label: "License", value: (a) => a.license ?? "not recorded" }, className: "whitespace-nowrap",
          cell: (a) => (a.license ? <a className="text-accent underline" href={`https://spdx.org/licenses/${a.license}.html`} target="_blank" rel="noreferrer">{a.license}</a> : "not recorded") },
        { label: "SHA-256", text: (a) => a.sha256 ?? "", cell: (a) => <span className="font-mono text-[12.5px]" title={a.sha256 ?? undefined}>{a.sha256 ? `${a.sha256.slice(0, 12)}…` : "not computed"}</span> },
      ]}
    />
  );
}

function Files({ rec, view }: { rec: EntryRecord; view: View }) {
  const records = [
    { href: `entries/${rec.id}.json`, label: "Entry record (JSON)", note: "the experiment: proteins, states, conditions with sources, checklist, files" },
    ...(rec.views ?? [{ view: view.id, protein: view.name, uniprot: "" }]).map((v) => ({
      href: `views/${v.view}.json`, label: `Data view${rec.views ? `, ${v.protein}` : ""} (JSON)`, note: "every value drawn on the Explore tab, with its source" })),
    ...(rec.kind === "structure" ? [{ href: `structures/${rec.external_refs.pdb}.cif`, label: `Structure ${rec.external_refs.pdb} (mmCIF)`, note: "copy of the RCSB file" }] : []),
    { href: "index.json", label: "Protein index (JSON)", note: "all proteins and their entries" },
    { href: "sources.lock.json", label: "Source lock (JSON)", note: "URL, SHA-256 and license of every pinned input" },
    { href: "schema/hdx_entry.v0.3.json", label: "Entry schema (JSON Schema)", note: "draft 0.3.0" },
    { href: "schema/hdx_view.v0.3.json", label: "View schema (JSON Schema)", note: "draft 0.3.0" },
  ];
  const isTable = (a: EntryRecord["artifacts"][number]) => (a as { role?: string }).role === "canonical table";
  const tables = rec.artifacts.filter(isTable);
  const raw = rec.artifacts.filter((a) => a.level === "L0");
  const other = rec.artifacts.filter((a) => a.level !== "L0" && !isTable(a));
  const archive = rec.registration ? `${rec.registration.archive} ${rec.registration.accession}` : "the source archive";
  const rawHashed = raw.filter((a) => a.sha256).length;
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <H2 info="The JSON files this site reads for this entry. Scripts can read the same files; see the API page for example queries.">Records (JSON)</H2>
          <a className="text-[13.5px] font-medium text-accent underline" href={`#/api/${rec.id}`}>Example queries for this entry</a>
        </div>
        <ul className="divide-y divide-line rounded-lg border border-line bg-white">
          {records.map((f) => (
            <li key={f.href} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2.5 text-[14px]">
              <span className="flex flex-wrap items-baseline gap-2">
                <a className="font-medium text-accent underline" href={f.href} download>{f.label}</a>
                <code className="font-mono text-[12.5px] text-ink-muted">{f.href}</code>
              </span>
              <span className="text-[13px] text-ink-muted">{f.note}</span>
            </li>
          ))}
        </ul>
      </section>
      {tables.length > 0 && (
        <section className="flex flex-col gap-2">
          <H2 info="Flat CSV tables written by this registry for the schema 0.3.0 peptide workflow, one column per field of the stage's row definition. Arrays are joined with ';', booleans are true/false, null is an empty cell. See the Data model page.">Canonical tables (CSV)</H2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-white">
            {tables.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2.5 text-[14px]">
                <span className="flex flex-wrap items-baseline gap-2">
                  <a className="font-medium text-accent underline" href={a.uri} download>{(a as { title?: string }).title ?? a.name}</a>
                  <code className="font-mono text-[12.5px] text-ink-muted">{a.uri}</code>
                </span>
                <span className="text-[13px] text-ink-muted">{a.level} · {size(a.size_bytes)} · {a.license ?? "license not recorded"} · SHA-256 {a.sha256?.slice(0, 12)}…</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <H2 info="Processed files read by this repository. They stay in the archive; links point there. SHA-256 is computed on download.">Processed files in the archive</H2>
        <FileTable rows={other} noun="files" />
      </section>
      {raw.length > 0 && (
        <details className="rounded-lg border border-line bg-white">
          <summary className="cursor-pointer px-3 py-2 text-[13.5px] text-ink-secondary">
            <span className="font-medium text-ink">Federated raw data:</span> {raw.length} instrument files ({size(raw.reduce((a, b) => a + (b.size_bytes ?? 0), 0))}) held at {archive},
            referenced by archive URL and size{rawHashed ? "" : "; SHA-256 not computed"}. Not mirrored in Prism.
          </summary>
          <div className="flex flex-col gap-2 border-t border-line p-3">
            <p className="text-[13px] text-ink-muted">
              Prism stores a pointer to each raw file (archive URL, size, license), not the file itself. Downloads come from the archive; the archive's own record
              is the authority for the file. {rawHashed ? `${rawHashed} of ${raw.length} files have a SHA-256 recorded here.` : "No checksums are recorded here because the files were not downloaded."}
            </p>
            <FileTable rows={raw} noun="raw files" />
          </div>
        </details>
      )}
    </div>
  );
}
