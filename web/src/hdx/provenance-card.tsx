import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { metricLabel } from "./data";
import type { AnyView as View, Artifact, Derivation, Run } from "./types";

// Per-value provenance. Every displayed value or plot names a derivation (pipeline
// build_derivations); SourceLine shows its origin in one line, and clicking it opens a
// card answering "where did this come from?" and "what would it take to reproduce it?".

/** the values a figure draws, as CSV rows (first row: header); built when asked for */
export type Csv = () => (string | number | null)[][];

interface Ctx {
  entry: View;
  open: (id: string, csv?: Csv, name?: string) => void;
}

const ProvenanceCtx = createContext<Ctx | null>(null);

export const TIER_STYLE: Record<Derivation["tier"], { label: string; color: string; hint: string }> = {
  copied: { label: "copied", color: "#1b7837", hint: "Value read verbatim from an archived file; verify by checksum and field." },
  computed: { label: "computed here", color: "#663be4", hint: "Derived by this repository from archived files; rerun the build to reproduce." },
};

/** can the value be regenerated from the archived raw instrument files? */
export const RAW_STYLE: Record<Derivation["raw"], { label: string; short: string; color: string; hint: string }> = {
  pipelines: {
    label: "rerun possible from raw data", short: "yes: rerun the processing chain on the archived raw files", color: "#1b7837",
    hint: "The raw instrument files are archived and every processing step is recorded; rerunning the chain on them reproduces the value.",
  },
  blocked: {
    label: "raw input not found", short: "no: raw input not found", color: "#b4231d",
    hint: "An input of the processing chain has no known archive location, so the value cannot be regenerated from raw data.",
  },
  deposited: {
    label: "deposited file", short: "not applicable: deposited by the authors", color: "#4b4e5a",
    hint: "The value is the authors' deposited file; regenerating it is outside this repository.",
  },
};

export function ProvenanceProvider({ entry, children }: { entry: View; children: ReactNode }) {
  const [opened, setOpened] = useState<{ id: string; csv?: Csv; name?: string } | null>(null);
  const open = useCallback((id: string, csv?: Csv, name?: string) => setOpened({ id, csv, name }), []);
  const value = useMemo(() => ({ entry, open }), [entry, open]);
  const d = opened ? entry.derivations.find((x) => x.id === opened.id) ?? null : null;
  return (
    <ProvenanceCtx.Provider value={value}>
      {children}
      <ProvenanceDialog entry={entry} d={d} csv={opened?.csv} name={opened?.name} onClose={() => setOpened(null)} />
    </ProvenanceCtx.Provider>
  );
}

function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useProvenance(): Ctx {
  const c = useContext(ProvenanceCtx);
  if (!c) throw new Error("SourceLine outside ProvenanceProvider");
  return c;
}

/** display name: metric labels for metrics, the stored label otherwise */
export function derivationLabel(d: Derivation): string {
  return d.id.startsWith("metric:") ? metricLabel(d.label).label : d.label;
}

/** "HXMS · TP, MATCH · rows APO, MTX, TMP" for the first input, "+1 more" for the rest;
 * compact drops rows and further inputs */
export function inputSummary(entry: View, d: Derivation, compact = false): string {
  const arts = new Map(entry.artifacts.map((a) => [a.id, a]));
  const first = d.inputs[0];
  if (!first) return "–";
  const a = arts.get(first.artifact);
  const rows = first.rows.filter(Boolean);
  if (compact) return `${a?.short ?? first.artifact} · ${first.fields[0]}`;
  const parts = [
    a?.short ?? first.artifact,
    first.fields.slice(0, 2).join(", ") + (first.fields.length > 2 ? ", …" : ""),
    rows.length ? `row${rows.length > 1 ? "s" : ""} ${rows.join(", ")}` : null,
  ].filter(Boolean);
  const more = d.inputs.length - 1;
  return parts.join(" · ") + (more > 0 ? ` +${more} more` : "");
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />;
}

/** The same line under every figure and value: "Access this data (source: computed here)".
 * Click for the provenance card; with csv, the card also offers the plotted values. */
export function SourceLine({ id, compact = false, csv, name, label = "Access this data" }: { id: string; compact?: boolean; csv?: Csv; name?: string; label?: string }) {
  const { entry, open } = useProvenance();
  const d = entry.derivations.find((x) => x.id === id);
  if (!d) return null;
  const tier = TIER_STYLE[d.tier];
  return (
    <button
      type="button"
      onClick={() => open(id, csv, name)}
      title={`${inputSummary(entry, d)}. Open for files, processing steps${csv ? ", a CSV of the plotted values" : ""} and how to reproduce it.`}
      className="group inline-flex min-w-0 max-w-full items-center gap-1.5 self-start rounded text-left text-[13px] text-ink-secondary hover:text-accent"
    >
      <span className="underline decoration-dotted underline-offset-2">{compact ? "Access" : label}</span>
      <span className="whitespace-nowrap">
        (source: <span className="font-medium" style={{ color: tier.color }}>{tier.label}</span>)
      </span>
    </button>
  );
}

function short(sha: string | null): string {
  return sha ? `${sha.slice(0, 12)}…` : "–";
}

function runLink(r: Run): ReactNode {
  const commit = r.version && /^[0-9a-f]{40}$/.test(r.version) ? r.version : null;
  const label = `${r.software}${r.version ? ` @ ${r.version.slice(0, 7)}` : ""}`;
  return commit ? (
    <a className="text-accent underline" href={r.software.startsWith("hdx-data-repo") ? `https://github.com/aburnim/prototype-hdx-data-repo/tree/${commit}` : `https://github.com/Rocklin-Lab/${r.software}/tree/${commit}`} target="_blank" rel="noreferrer">
      {label}
    </a>
  ) : (
    label
  );
}

export function CopyBlock({ lines, wrap = false }: { lines: string[]; wrap?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = lines.join("\n");
  return (
    <div className="relative rounded border border-line bg-surface-muted">
      <pre className={`overflow-x-auto p-2 pr-16 text-[13px] leading-relaxed text-ink ${wrap ? "whitespace-pre-wrap font-sans" : "whitespace-pre font-mono"}`}>{text}</pre>
      <button
        type="button"
        className="absolute right-1.5 top-1.5 rounded border border-line-strong bg-white px-1.5 py-0.5 text-[12px] text-ink-secondary hover:bg-accent-soft"
        onClick={() => {
          navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? "copied" : "copy"}
      </button>
    </div>
  );
}

function Section({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-t border-line py-2.5 sm:grid-cols-[92px_minmax(0,1fr)] sm:gap-3">
      <div className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">{k}</div>
      <div className="min-w-0 text-[13.5px] text-ink">{children}</div>
    </div>
  );
}

function ProvenanceDialog({ entry, d, csv, name, onClose }: { entry: View; d: Derivation | null; csv?: Csv; name?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (d && !el.open) el.showModal();
    if (!d && el.open) el.close();
  }, [d]);

  const arts = useMemo(() => new Map<string, Artifact>(entry.artifacts.map((a) => [a.id, a])), [entry]);
  const runs = useMemo(() => new Map<string, Run>(entry.runs.map((r) => [r.id, r])), [entry]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="w-[min(640px,calc(100vw-32px))] rounded-lg border border-line-strong p-0 shadow-xl backdrop:bg-ink/30"
    >
      {d && (
        <div className="flex flex-col p-4">
          <header className="flex items-start justify-between gap-3 pb-2">
            <div>
              <div className="text-[15px] font-semibold text-ink">
                {derivationLabel(d)}
                {d.value != null && (
                  <span className="ml-2 font-mono text-[14px]">
                    = {d.value}
                    {d.unit ? ` ${d.unit}` : ""}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[12.5px]">
                <span className="flex items-center gap-1" title={TIER_STYLE[d.tier].hint}>
                  <Dot color={TIER_STYLE[d.tier].color} />
                  <span style={{ color: TIER_STYLE[d.tier].color }}>{TIER_STYLE[d.tier].label}</span>
                </span>
                <span style={{ color: RAW_STYLE[d.raw].color }} title={RAW_STYLE[d.raw].hint}>{RAW_STYLE[d.raw].label}</span>
              </div>
            </div>
            <button type="button" onClick={onClose} className="rounded border border-line-strong px-2 py-0.5 text-[13px] text-ink-secondary hover:bg-surface-muted" aria-label="close">
              ✕
            </button>
          </header>

          {csv && (
            <Section k="Data">
              <button
                type="button"
                onClick={() => download(`${entry.id}_${(name ?? d.id).replace(/[^A-Za-z0-9]+/g, "_").toLowerCase()}.csv`, toCsv(csv()))}
                className="rounded border border-accent bg-accent-soft px-2.5 py-1 text-[13px] font-medium text-accent hover:bg-white"
              >
                Download plotted values (CSV)
              </button>
              <p className="mt-1 text-[12.5px] text-ink-muted">The values drawn in this figure with the current settings (comparison, time, test and thresholds).</p>
            </Section>
          )}

          <Section k="From">
            <ul className="flex flex-col gap-2">
              {d.inputs.map((i, n) => {
                const a = arts.get(i.artifact);
                const rows = i.rows.filter(Boolean);
                return (
                  <li key={n} className="flex flex-col gap-0.5">
                    <span>
                      {a?.uri ? <a className="text-accent underline" href={a.uri} target="_blank" rel="noreferrer">{a.title}</a> : a?.title}
                    </span>
                    <span className="font-mono text-[12.5px] text-ink-muted">
                      {i.fields.join(", ")}
                      {rows.length ? ` · row${rows.length > 1 ? "s" : ""} ${rows.join(", ")}` : ""} · sha256 {short(a?.sha256 ?? null)} · {a?.license}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section k="Made by">
            <ol className="flex flex-col gap-0.5">
              {d.runs.map((rid) => {
                const r = runs.get(rid);
                return r ? (
                  <li key={rid}>
                    {runLink(r)} <span className="text-ink-muted">: {r.description}</span>
                  </li>
                ) : null;
              })}
              {d.raw === "deposited" && <li className="text-ink-muted">Deposited by the authors; not regenerated here.</li>}
              {d.tier === "computed" && (
                <li>
                  this repository: <span className="font-mono text-[12.5px]">{d.code}</span>
                </li>
              )}
            </ol>
          </Section>

          {d.operation && (
            <Section k="Operation">
              <span className="text-ink-secondary">{d.operation}</span>
            </Section>
          )}

          <Section k="Reproduce">
            <div className="flex flex-col gap-2">
              <CopyBlock
                lines={[
                  "conda env create -f environment.yml && conda activate hdx-data-repo",
                  "python pipeline/fetch.py",
                  ...(d.tier === "computed" ? ["python pipeline/build_entries.py"] : []),
                  ...(d.check ? [d.check] : []),
                ]}
              />
              <p className="text-[12.5px] text-ink-muted">
                {d.raw === "pipelines" && <>From raw data: rerun the processing chain listed under "Made by" on the archived raw files, at the listed versions.</>}
                {d.raw === "blocked" && (
                  <>
                    From raw data: raw input not found:{" "}
                    {d.runs
                      .flatMap((rid) => runs.get(rid)?.inputs ?? [])
                      .filter((aid) => arts.get(aid)?.uri == null)
                      .map((aid) => arts.get(aid)?.title)
                      .join("; ")}
                    .
                  </>
                )}
                {d.raw === "deposited" && <>The file is the deposited archive copy; regeneration is outside this repository.</>}
              </p>
            </div>
          </Section>
        </div>
      )}
    </dialog>
  );
}
