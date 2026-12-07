import { lazy, type ReactNode, type Ref, Suspense, useMemo, useState } from "react";

import { labeling, useJSON } from "../hdx/data";
import DataTable from "../hdx/DataTable";
import { Info } from "../hdx/info";
import { TIER_STYLE } from "../hdx/provenance-card";
import type { EntryListRow, ProteinIndex, ProteinRow } from "../hdx/types";

// The front page: what the registry holds, protein search, two representative entries,
// how the data are organized, and links. Every count is computed from index.json.

// The class lane lives with the protein page; loading it lazily keeps Plotly off first paint.
const ClassLane = lazy(() => import("./Protein").then((m) => ({ default: m.Compare })));

const REPO = "https://github.com/aburnim/prototype-hdx-data-repo";
const README = `${REPO}/blob/main/README.md`;
const PRISM = "https://prismscience.org/";

/** representative entries: which entry and which protein view to draw */
const EXAMPLES: { entry: string; uniprot: string; kind: string; note: ReactNode }[] = [
  {
    entry: "hdx_c9bd7qb4",
    uniprot: "Q86TV6",
    kind: "Differential, authors' criteria",
    note: (
      <>
        The default significance criteria are the authors' criteria, as stated in the archive. The classes are computed here with
        those criteria.
      </>
    ),
  },
  {
    entry: "hdx_02vo199i",
    uniprot: "Q92918",
    kind: "Differential, seconds to hours",
    note: (
      <>
        The authors compared states by differential HDX; their values are copied into a lane on the Explore tab. The classes shown
        here use this registry's hybrid test (computed here).
      </>
    ),
  },
];

// shared styles: a visible focus ring on every interactive element, underlined links
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LINK = `rounded-sm text-accent underline decoration-accent/40 underline-offset-[3px] hover:decoration-accent ${FOCUS}`;
const PROSE = "max-w-[68ch]";
const CARD = "rounded-xl border border-line-strong bg-white";

const PRIDE = /^PRIDE (\S+)$/;
const MASSIVE = /^MassIVE (\S+)$/;

/** link to the archive record, for "PRIDE PXD…" and "MassIVE MSV…" */
function archiveHref(raw: string): string | null {
  const p = raw.match(PRIDE);
  if (p) return `https://www.ebi.ac.uk/pride/archive/projects/${p[1]}`;
  const m = raw.match(MASSIVE);
  if (m) return `https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=${m[1]}`;
  return null;
}

function External({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a className={`${LINK} ${className}`} href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon d={ICONS.external} className="ml-0.5 inline h-3 w-3 align-baseline" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Archive({ raw }: { raw: string | null }) {
  if (!raw) return <span className="text-danger">raw input not found</span>;
  const href = archiveHref(raw);
  return href ? <External href={href}>{raw}</External> : <>{raw}</>;
}

const entryHref = (e: EntryListRow, uniprot: string) => `#/entry/${e.id}/explore/${uniprot}`;

function haystack(p: ProteinRow): string {
  return [p.name, p.gene, p.uniprot, p.uniprot_id, p.organism, ...p.entries.flatMap((e) => [e.id, e.name, e.title, e.raw])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

const SECTIONS = [
  ["proteins", "Proteins"],
  ["explore", "Explore HDX-MS data"],
  ["examples", "Representative entries"],
  ["levels", "How the data are organized"],
  ["links", "Documentation and contributing"],
] as const;

/** in-page jump without touching the hash (the hash is the router) */
function jump(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
}

export default function Browse() {
  const { data, error } = useJSON<ProteinIndex>("index.json");
  const [query, setQuery] = useState("");

  const proteins = useMemo(() => [...(data?.proteins ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [data]);
  const shown = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return terms.length ? proteins.filter((p) => { const h = haystack(p); return terms.every((t) => h.includes(t)); }) : proteins;
  }, [proteins, query]);

  // counts over unique entries; an entry with several proteins appears once per protein in the index
  const stats = useMemo(() => {
    const entries = new Map<string, EntryListRow>();
    for (const p of proteins) for (const e of p.entries) entries.set(e.id, e);
    const all = [...entries.values()];
    return {
      proteins: proteins.length,
      organisms: new Set(proteins.map((p) => p.organism)).size,
      entries: all.length,
      peptide: all.filter((e) => /peptide/i.test(e.method)).length,
      intact: all.filter((e) => /intact/i.test(e.method)).length,
      structures: all.filter((e) => e.structures.length > 0).length,
      archives: new Set(all.map((e) => e.raw).filter(Boolean)).size,
      peptides: proteins.reduce((n, p) => n + p.entries.reduce((m, e) => m + (e.summary?.n_peptides ?? 0), 0), 0),
    };
  }, [proteins]);

  if (error) return <p className="text-danger">Could not load the protein list: {error}</p>;
  if (!data) return <p className="text-ink-muted">Loading…</p>;

  const q = query.trim();

  return (
    <article className="flex flex-col gap-14 pb-6 text-[16px] leading-[1.7] text-ink">
      {/* 1-2. name, description and search */}
      <header className={`${CARD} flex flex-col gap-6 px-6 py-8 sm:px-10 sm:py-10`}>
        <div className={`flex flex-col gap-4 ${PROSE}`}>
          <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-accent">Prism · HDX-MS data</p>
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[38px]">Prism HDX-MS registry</h1>
          <p className="text-[18px] leading-[1.65] text-ink-secondary">
            Hydrogen-deuterium exchange mass spectrometry (HDX-MS) measures the exchange of backbone amide hydrogens with deuterated
            buffer. Exchange depends on hydrogen bonding and solvent accessibility, so changes in deuterium uptake can reflect
            conformational change, ligand binding and allosteric effects.
          </p>
          <p className="text-ink-secondary">
            This registry organizes HDX-MS measurements, experimental metadata and computational analyses by protein (UniProt accession).
            Raw data stay in their source archives (currently PRIDE and MassIVE) and are cited by link.
          </p>
        </div>

        <form
          role="search"
          aria-labelledby="search-h"
          className="flex flex-col gap-2 border-t border-line pt-6"
          onSubmit={(ev) => {
            ev.preventDefault();
            jump("proteins");
          }}
        >
          <h2 id="search-h" className="text-[20px] font-semibold">Search proteins and experiments</h2>
          <label htmlFor="q" className="text-ink-secondary">
            Protein name, gene, UniProt accession, entry ID or archive accession.
          </label>
          <div className="flex max-w-2xl flex-wrap gap-2">
            <div className="relative min-w-[16rem] flex-1">
              <Icon d={ICONS.search} className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
              <input
                id="q"
                type="search"
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
                autoComplete="off"
                aria-describedby="search-status"
                className="h-12 w-full rounded-lg border-2 border-line-strong bg-white pl-11 pr-3 text-[16px] placeholder:text-ink-muted focus:border-accent focus:shadow-ring-accent focus:outline-none"
                placeholder="e.g. TTC7B, Q92918, MSV000094133"
              />
            </div>
            <button type="submit" className={`h-12 rounded-lg bg-accent px-5 font-medium text-white hover:bg-accent-hover ${FOCUS}`}>
              Show results
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[14px] text-ink-secondary">
            <span>Examples:</span>
            {["TTC7B", "Q92918", "PXD066213"].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setQuery(t)}
                className={`rounded-full border border-line-strong bg-surface-muted px-3 py-0.5 font-mono text-[13px] text-ink hover:border-accent hover:text-accent ${FOCUS}`}
              >
                {t}
              </button>
            ))}
          </div>
          <p id="search-status" role="status" className="min-h-[1.7em] text-[15px] text-ink-secondary">
            {q && (
              <>
                {shown.length} of {proteins.length} proteins match “{q}”.{" "}
                <button type="button" className={LINK} onClick={() => jump("proteins")}>Go to results</button>
              </>
            )}
          </p>
        </form>
      </header>

      {/* 3. statistics, and an index of the page */}
      <section aria-labelledby="stats-h" className="flex flex-col gap-3">
        <h2 id="stats-h" className="sr-only">Registry contents</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat n={stats.proteins} label="proteins" sub={`${stats.organisms} ${stats.organisms === 1 ? "organism" : "organisms"}`} />
          <Stat n={stats.entries} label="entries" sub={`${stats.peptide} peptide-level, ${stats.intact} intact-protein`} />
          <Stat n={stats.archives} label="archive datasets" sub="cited, not copied" />
          <Stat n={stats.peptides} label="peptides" sub="summed over proteins and entries" />
        </dl>
        <p className="text-[14px] text-ink-muted">Computed from the registry index (index.json, schema {data.schema_version}).</p>
        <nav aria-label="On this page" className="mt-2">
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <button type="button" className={LINK} onClick={() => jump(id)}>{label}</button>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      {/* 4. protein table */}
      <Section id="proteins" title="Proteins">
        {!shown.length ? (
          <p className={`${CARD} px-5 py-5 text-ink-secondary`}>
            No protein or experiment matches “{q}”.{" "}
            <button type="button" className={LINK} onClick={() => setQuery("")}>Clear the search</button>
          </p>
        ) : (
          <DataTable<ProteinRow>
            rows={shown} rowKey={(p) => p.uniprot} minWidth={820} search={false} noun="proteins"
            tableClass="text-[15px]" headClass="bg-surface-muted text-[13px] text-ink-secondary" cellClass="px-5 py-4" rowClass="even:bg-surface-muted/40"
            caption={(
              <caption className="border-b border-line px-5 py-3 text-left text-[14px] text-ink-secondary">
                {q ? `${shown.length} of ${proteins.length} proteins match “${q}”.` : `${proteins.length} proteins.`}{" "}
                One row per UniProt accession. An experiment on a complex is listed under each protein it covers. Click a column header to sort.
              </caption>
            )}
            cols={[
              { label: "Protein", sort: (p) => p.name, cell: (p) => <a className={`${LINK} font-medium`} href={`#/protein/${p.uniprot}`}>{p.name}</a> },
              { label: "Gene", sort: (p) => p.gene, className: "italic text-ink-secondary", cell: (p) => p.gene ?? "–" },
              { label: "Organism", sort: (p) => p.organism, facet: { label: "Organism", value: (p) => p.organism }, className: "italic text-ink-secondary", cell: (p) => p.organism },
              { label: "Experiments", sort: (p) => p.entries.length, cell: (p) => (
                <ul className="flex flex-col gap-2">
                  {p.entries.map((e) => (
                    <li key={e.id} className="flex flex-col leading-snug">
                      <a className={LINK} href={entryHref(e, p.uniprot)}>{e.name}</a>
                      <span className="font-mono text-[13.5px] text-ink-muted">{e.id}</span>
                    </li>
                  ))}
                </ul>
              ) },
              { label: "Experiment type", sort: (p) => p.entries[0]?.experiment_type ?? "",
                facet: { label: "Experiment type", value: (p) => [...new Set(p.entries.map((e) => e.experiment_type ?? "not recorded"))].join(", ") },
                className: "text-ink-secondary", cell: (p) => (
                <ul className="flex flex-col gap-2">
                  {[...new Set(p.entries.map((e) => e.experiment_type ?? "not recorded"))].map((t) => <li key={t}>{t}</li>)}
                </ul>
              ) },
              { label: "Archive", sort: (p) => p.entries[0]?.raw, className: "font-mono text-[13.5px]", cell: (p) => (
                <ul className="flex flex-col gap-2">
                  {[...new Set(p.entries.map((e) => e.raw))].map((r) => <li key={r ?? "none"}><Archive raw={r} /></li>)}
                </ul>
              ) },
              { label: "UniProt", sort: (p) => p.uniprot, className: "font-mono text-[13.5px]",
                cell: (p) => <External href={`https://www.uniprot.org/uniprotkb/${p.uniprot}/entry`}>{p.uniprot}</External> },
            ]}
          />
        )}
      </Section>

      {/* 5a. experiment types */}
      <Section id="explore" title="Explore HDX-MS data">
        <p className={PROSE}>
          HDX-MS measures deuterium uptake of proteins at the intact or (more often) at the peptide-level. What an experiment can answer
          depends on its design.{" "}
          {stats.intact === 0
            ? `All ${stats.entries} current entries are peptide-level differential HDX experiments; intact-protein HDX and other experiment modalities are not exemplified in this version.`
            : `${stats.peptide} entries are peptide-level and ${stats.intact} intact-protein.`}
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <TypeCard
            title="Differential HDX"
            available={["Deuterium uptake and peptide coverage", "The differential test, with adjustable criteria", "Projection of classes to residues",
              `Mapping to reference structures (${stats.structures} of ${stats.entries} entries)`]}
            planned={["Reference structures for the remaining entries"]}
          >
            A differential experiment compares deuterium uptake of one or more proteins in two states, for example with and without a binding
            partner. Each peptide is classed as <b>protected</b> (lower uptake in the second state), <b>deprotected</b> (higher uptake) or{" "}
            <b>no significant difference</b>, under declared statistical criteria.
          </TypeCard>
          <TypeCard
            title="Thermodynamics experiments"
            available={["Uptake curves for every entry", "Authors' protection factor values for one entry (HPK1), copied from their table"]}
            notDone="This registry does not compute exchange rates, protection factors or ΔG."
          >
            With labeling times that span the necessary exchange time range and a back-exchange correction, exchange rates can be fitted
            to uptake curves. Protection factors and ΔG values need further assumptions, such as the exchange regime and intrinsic rates.
            Peptide-level data limits residue resolution.
          </TypeCard>
        </div>
      </Section>

      {/* 5b. representative entries */}
      <Section id="examples" title="Representative entries">
        <p className={PROSE}>
          Two entries that show what an entry page contains. Each figure shows residue classes on UniProt numbering, computed here with
          the entry's default criteria at each peptide's time of largest |ΔD|.
        </p>
        <div className="flex flex-col gap-5">
          {EXAMPLES.map((x) => <Example key={x.entry} spec={x} proteins={proteins} />)}
        </div>
      </Section>

      {/* 6. data organization */}
      <Section id="levels" title="How the data are organized">
        <p className={PROSE}>
          Each entry links displayed values to their source files, the processing that produced them, and any analysis computed here. Not
          every entry has every level.
        </p>
        <ol className={`${CARD} divide-y divide-line`}>
          <Level k="L0" name="Raw data">Citations of the mass spectrometry files in their source archive. Files are not copied.</Level>
          <Level k="L1" name="Processed measurements">
            Peptide identification; deuterium uptake per state, time, replicate and peptide; fully deuterated controls or the method used
            instead; corrected values as separate runs; technical reproducibility.
          </Level>
          <Level k="L2" name="Analysis">Validity filters, statistical tests, differential classes and projection to residues.</Level>
          <Level k="L3" name="Mapping to structural models">
            Values projected onto a reference structure with a recorded residue mapping.{" "}
            <span className="text-ink-secondary">Currently {stats.structures} of {stats.entries} entries have a reference structure.</span>
          </Level>
        </ol>
        <div className={`${PROSE} flex flex-col gap-2`}>
          <p>Each value on an entry page carries one of two labels:</p>
          <dl className="flex flex-col gap-1.5 pl-1">
            <Tier tier="copied">read verbatim from an archived file.</Tier>
            <Tier tier="computed">produced by this registry's code, with its parameters and code location.</Tier>
          </dl>
          <p>Corrected values never replace uncorrected ones. An entry's Overview tab lists the source of each value.</p>
        </div>

        <h3 className="mt-4 text-[20px] font-semibold leading-snug">Comparing measurements across experiments, instruments and laboratories</h3>
        <div className={`flex flex-col gap-4 ${PROSE}`}>
          <p>
            A differential experiment interpreted within one laboratory needs replicates, appropriate statistics and complete reporting.
            Deriving rates or ΔG, and comparing or pooling data across experiments, instruments or laboratories, also needs back-exchange
            controls and shared standards. Values in this registry are not standardized across laboratories.
          </p>
          <p>
            Each entry records its experimental conditions with their source, the processing software, and a reporting checklist after
            Masson et al. (2019). Recording correction methods and isotopic distributions is planned, so that differences due to
            processing software can be separated from differences between experiments.
          </p>
        </div>
      </Section>

      {/* 7. links */}
      <Section id="links" title="Documentation, standards and contributing">
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <LinkCard title="Documentation">
            The <External href={README}>README</External> describes the data, the analysis steps and how the site is built.
          </LinkCard>
          <LinkCard title="Metadata standard (draft)">
            JSON Schemas for <a className={LINK} href="schema/hdx_entry.v0.3.json">entry records</a> and{" "}
            <a className={LINK} href="schema/hdx_view.v0.3.json">views</a>, version {data.schema_version}. Field names follow the Dynamic
            PDB schema; HDX additions are listed on the <a className={LINK} href="#/about">About</a> page.
          </LinkCard>
          <LinkCard title="Structured data">
            The <a className={LINK} href="index.json">registry index</a> (JSON) and <a className={LINK} href="#/api">example queries</a>.
            Each entry's records and archive files, with SHA-256 checksums, are on its Files tab.
          </LinkCard>
          <LinkCard title="Contributing">
            <a className={LINK} href="#/submit">Register a dataset</a> from its PRIDE or MassIVE link, or with the{" "}
            <External href={`${README}#how-to-use-it`}>command-line intake</External>.
          </LinkCard>
          <LinkCard title="Project">
            Developed by the <External href={PRISM}>Prism project</External>.{" "}
            <External href={REPO}>Source code</External> on GitHub.
          </LinkCard>
          <LinkCard title="Planned">
            Benchmark datasets; intake from Zenodo; structured data for independent reanalysis, method development and, where appropriate,
            machine learning.
          </LinkCard>
        </ul>
      </Section>
    </article>
  );
}

// --- pieces -----------------------------------------------------------------------------

function Section({ id, title, children, sectionRef }: { id: string; title: string; children: ReactNode; sectionRef?: Ref<HTMLElement> }) {
  return (
    <section ref={sectionRef} aria-labelledby={`${id}-h`} className="flex flex-col gap-5">
      <h2 id={`${id}-h`} className="border-b border-line-strong pb-2 text-[26px] font-semibold tracking-tight">
        {/* jump target: focusable so keyboard and screen-reader users land here */}
        <span id={id} tabIndex={-1} className="scroll-mt-6 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-accent">{title}</span>
      </h2>
      {children}
    </section>
  );
}

function Stat({ n, label, sub }: { n: number; label: string; sub: string }) {
  return (
    <div className={`${CARD} flex flex-col px-5 py-4`}>
      <dt className="order-2 text-[15px] font-medium text-ink">
        {label}
        <span className="block text-[13.5px] font-normal leading-snug text-ink-secondary">{sub}</span>
      </dt>
      <dd className="order-1 font-mono text-[32px] font-medium leading-tight tabular-nums text-ink">{n.toLocaleString("en-US")}</dd>
    </div>
  );
}

function TypeCard({ title, children, available, planned, notDone }: { title: string; children: ReactNode; available: string[]; planned?: string[]; notDone?: string }) {
  return (
    <div className={`${CARD} flex flex-col gap-4 p-6`}>
      <h3 className="text-[20px] font-semibold leading-snug">{title}</h3>
      <p>{children}</p>
      <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4 text-[15px]">
        <StatusList label="Available now" icon="check" items={available} />
        {planned && <StatusList label="Planned" icon="clock" items={planned} />}
        {notDone && (
          <p className="flex gap-2 text-ink-secondary">
            <Icon d={ICONS.minus} className="mt-1 h-4 w-4 shrink-0" />
            {notDone}
          </p>
        )}
      </div>
    </div>
  );
}

function StatusList({ label, icon, items }: { label: string; icon: "check" | "clock"; items: string[] }) {
  return (
    <div>
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">{label}</p>
      <ul className="mt-1 flex flex-col gap-1">
        {items.map((it) => (
          <li key={it} className="flex gap-2">
            <Icon d={ICONS[icon]} className={`mt-1 h-4 w-4 shrink-0 ${icon === "check" ? "text-accent" : "text-ink-muted"}`} />
            <span className={icon === "clock" ? "text-ink-secondary" : ""}>{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Level({ k, name, children }: { k: string; name: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 px-5 py-4 sm:gap-6 sm:px-6">
      <span className="mt-0.5 flex h-9 w-12 shrink-0 items-center justify-center rounded-md bg-accent-soft font-mono text-[15px] font-semibold text-accent">{k}</span>
      <div className={PROSE}>
        <p className="font-semibold">{name}</p>
        <p>{children}</p>
      </div>
    </li>
  );
}

/** the tier marker used on entry pages (dot and colored label), as a legend */
function Tier({ tier, children }: { tier: keyof typeof TIER_STYLE; children: ReactNode }) {
  const t = TIER_STYLE[tier];
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="inline-flex items-center gap-1.5 font-semibold" style={{ color: t.color }}>
        <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />
        {t.label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function LinkCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className={`${CARD} flex flex-col gap-1.5 p-5`}>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="text-[15px] leading-[1.65]">{children}</p>
    </li>
  );
}

function Example({ spec, proteins }: { spec: (typeof EXAMPLES)[number]; proteins: ProteinRow[] }) {
  const p = proteins.find((x) => x.uniprot === spec.uniprot);
  const e = p?.entries.find((x) => x.id === spec.entry);
  // one stable array, so the lane fetches its view once
  const rows = useMemo(() => (e ? [e] : []), [e]);
  if (!p || !e) return null;
  const facts: [string, ReactNode][] = [
    ["Method", e.method],
    ["States compared", e.constructs.join(" vs ")],
    ["Labeling", e.conditions ? labeling(e) : "see the entry page"],
    ...(e.summary ? [[`Peptides (${p.gene ?? p.name})`, `${e.summary.n_peptides} peptides, ${Math.round(e.summary.coverage * 100)}% coverage`] as [string, ReactNode]] : []),
    ["Archive", <Archive raw={e.raw} />],
  ];
  return (
    <figure className={`${CARD} flex flex-col gap-4 p-6`}>
      <div className="flex flex-col gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-accent">{spec.kind}</p>
        <h3 className="text-[20px] font-semibold leading-snug">
          <a className={LINK} href={entryHref(e, p.uniprot)}>{e.title}</a>
        </h3>
        <p className="font-mono text-[13px] text-ink-muted">{e.id}</p>
        <p className={PROSE}>{spec.note}</p>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[max-content_1fr]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-medium text-ink-secondary">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <Suspense fallback={<p className="text-[14px] text-ink-muted">Loading figure…</p>}>
        <ClassLane rows={rows} length={p.length} uniprot={p.uniprot} figureOnly />
      </Suspense>
      <figcaption className={`${PROSE} inline-flex flex-wrap items-center gap-1 text-[14px] text-ink-secondary`}>
        Residue classes for {p.gene ?? p.name}, computed here. Select the lane or the title to open the entry.
        <Info wide>
          Classes are projected from peptides to residues by a weighted average. They depend on the declared criteria, which can be changed
          on the entry's Explore tab. Protected and deprotected mean lower and higher uptake in the second state.
        </Info>
      </figcaption>
    </figure>
  );
}

// inline icons (Lucide-style strokes), hidden from assistive technology
const ICONS = {
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  external: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  check: "M20 6 9 17l-5-5",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
  minus: "M5 12h14",
};

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={d} />
    </svg>
  );
}
