import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type Plotly from "plotly.js";

import MolstarViewer from "../vendor/hetstar/MolstarViewer";
import type { ResidueRef } from "../vendor/hetstar/keys";
import { makeMetricLane } from "../vendor/hetstar/lanes/PlotLanes";
import SequenceLanes, { type ResidueRange } from "../vendor/hetstar/lanes/SequenceLanes";
import type { LaneMetric, LaneModule, LaneProps } from "../vendor/hetstar/lanes/types";
import { residueLoci } from "../vendor/hetstar/molstar/queries";
import type { StructureView } from "../vendor/hetstar/molstar/style";
import type { MolstarViewer as Viewer } from "../vendor/hetstar/molstar/viewer";
import { type ChainJSON, sequenceModelFromJSON } from "../vendor/hetstar/sequence";
import { makeTrack } from "../vendor/hetstar/tracks";
import { rampColor } from "../vendor/hetstar/color";
import { Card, CsvSettings } from "./card";
import { CLASS_HEX, DEUTERATION_RAMP, MISSING_COLOR, NOT_TESTED_CSS, PF_RAMP, rampGradient, STABILITY_RAMP } from "./colors";
import { fmt, fmtTime, useText } from "./data";
import { type Cell, CLASSES, compute, type Computed, coverageAt, pick, project, type Projection, PROJECTIONS, sameCriteria } from "./diff";
import { Info } from "./info";
import Plot, { plotCsv } from "./Plot";
import { SourceLine } from "./provenance-card";
import { downloadText, pymolScript } from "./pymol";
import { SITE_URL } from "./site";
import type { Comparison, Criteria, DiffClass, LigandContact, Peptide, PeptideView } from "./types";
import { setResidueColors } from "./value-theme";

// Peptide-level HDX-MS explorer. Data keep construct positions; everything shown uses the
// view's numbering (UniProt): displayed number = construct position - numbering.offset.
// The structure panel appears only when the entry has reference structures.

export const CLASS_COLOR: Record<DiffClass, number> = Object.fromEntries(
  Object.entries(CLASS_HEX).map(([k, v]) => [k, parseInt(v.slice(1), 16)]),
) as Record<DiffClass, number>;
/** CSS background of a class swatch or lane cell: "not tested" is hatched, never a flat fill */
const classBg = (c: DiffClass) => (c === "not tested" ? NOT_TESTED_CSS : CLASS_HEX[c]);
export const CLASS_HINT: Record<DiffClass, string> = {
  protected: "Significantly lower uptake in the second state at one or more times, never higher.",
  deprotected: "Significantly higher uptake in the second state at one or more times, never lower.",
  mixed: "Significantly lower at some times and higher at others.",
  "no significant difference": "Tested; no time passed the criteria.",
  "not tested": "Fewer than 2 replicates in a state at every time.",
};
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const PALETTE = ["#3d414f", "#e08214", "#1b7837", "#2166ac"];
type ColorMode = "class" | "value" | "pct" | "coverage";
type Units = "da" | "pct";
/** Woods and volcano series: significant marks colored by the sign of ΔD (class colors) */
const SIGN_GROUPS = [
  { name: "protected (significant, ΔD < 0)", sig: true, color: CLASS_HEX.protected, test: (s: boolean, d: number) => s && d < 0 },
  { name: "deprotected (significant, ΔD > 0)", sig: true, color: CLASS_HEX.deprotected, test: (s: boolean, d: number) => s && d > 0 },
  { name: "not significant", sig: false, color: CLASS_HEX["no significant difference"], test: (s: boolean) => !s },
];
const TEST_LABEL: Record<Criteria["test"], string> = { student: "Student's t-test", welch: "Welch's t-test", hybrid: "Hybrid (Welch + global limit)" };

function toInt([r, g, b]: [number, number, number]) {
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** greedy row packing for the peptide map */
function packRows(peps: Peptide[]): Map<string, number> {
  const rows: number[] = [];
  const out = new Map<string, number>();
  for (const p of [...peps].sort((a, b) => a.start - b.start || b.end - a.end)) {
    let r = rows.findIndex((end) => end < p.start - 1);
    if (r < 0) {
      rows.push(p.end);
      r = rows.length - 1;
    } else rows[r] = p.end;
    out.set(p.id, r);
  }
  return out;
}

/** what the lanes and the 3D colors are drawn on: a reference structure, or the sequence alone */
interface Frame {
  chain: ChainJSON;
  /** construct position -> residue number of the frame */
  auth_of: Record<string, number>;
}

export default function PeptideExplorer({ view }: { view: PeptideView }) {
  const initial = useRef(readSettings()).current;
  const [compId, setCompId] = useState(view.comparisons.some((c) => c.id === initial.comp) ? initial.comp! : view.comparisons[view.comparisons.length - 1].id);
  const stored = view.comparisons.find((c) => c.id === compId)!;
  // reference state: ΔD = other state minus reference; the stored comparison's first state by default
  const [ref, setRef] = useState<string | undefined>(initial.ref);
  const refId = ref === stored.a || ref === stored.b ? ref : stored.a;
  const comp = useMemo(() => orient(stored, refId), [stored, refId]);
  const stateColor = useMemo(() => new Map(view.states.map((s, i) => [s.id, PALETTE[i % PALETTE.length]])), [view]);
  const label = useCallback((id: string) => view.states.find((s) => s.id === id)?.label ?? id, [view]);
  const offset = view.numbering.offset;
  const resNo = useCallback((pos: number) => pos - offset, [offset]);

  // --- settings shared by the structure, lanes and plots ---
  const [crit, setCrit] = useState<Criteria>(() => ({ ...comp.criteria, ...initial.crit }));
  // a new comparison brings its own default criteria; the first one keeps those restored from the link
  const lastComp = useRef(comp.id);
  useEffect(() => {
    if (lastComp.current === comp.id) return;
    lastComp.current = comp.id;
    setCrit(comp.criteria);
  }, [comp]);
  const [method, setMethod] = useState<Projection>(PROJECTIONS.some((p) => p.id === initial.proj) ? (initial.proj as Projection) : "weighted");
  const [bin, setBin] = useState(initial.t && view.time_bins.some((b) => b.id === initial.t) ? initial.t : "max");
  const [mode, setMode] = useState<ColorMode>((["class", "value", "pct", "coverage"] as const).find((m) => m === initial.color) ?? "class");
  const [units, setUnits] = useState<Units>(initial.units === "pct" ? "pct" : "da");
  const [selected, setSelected] = useState<string | null>(null);
  const [isolate, setIsolate] = useState(initial.chains === "only");
  // classes hidden by the legend filter: peptide panels drop peptides of these classes, and residue
  // displays draw residues of these classes in FILTERED_COLOR
  const [hidden, setHidden] = useState<Set<DiffClass>>(() => new Set((initial.hide ?? "").split(",").filter((x): x is DiffClass => (CLASSES as string[]).includes(x))));
  const toggleClass = useCallback((k: DiffClass) => setHidden((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    return next;
  }), []);
  const hideKey = CLASSES.filter((k) => hidden.has(k)).join(",");
  const isDefault = sameCriteria(crit, comp.criteria);
  // keep the settings in the link, so a shared link opens the same view
  useEffect(() => writeSettings({ comp: compId, ref: refId, t: bin, test: crit.test, p: crit.alpha, da: crit.min_abs_da, pct: crit.min_abs_pct, proj: method, color: mode, units, chains: isolate ? "only" : "all", hide: hideKey }),
    [compId, refId, bin, crit, method, mode, units, isolate, hideKey]);
  const computed = useMemo(() => compute(view, comp, crit), [view, comp, crit]);
  /** peptides shown in the peptide panels; null when no class is hidden */
  const vis = useMemo(() => (hidden.size ? new Set(view.peptides.filter((p) => !hidden.has(computed.classes[p.id] ?? "not tested")).map((p) => p.id)) : null), [hidden, view, computed]);
  // open with a peptide selected (lowest p of this comparison), so the uptake plot shows data;
  // p values do not depend on the reference state, so the stored comparison is read
  useEffect(() => {
    let best: string | null = null;
    let bestP = Infinity;
    for (const [pid, rs] of Object.entries(stored.results)) for (const r of rs) if (r[2] != null && r[2] < bestP) [best, bestP] = [pid, r[2]];
    setSelected(best ?? view.peptides[0]?.id ?? null);
  }, [view, stored]);
  const residues = useMemo(() => project(view, computed, bin, method), [view, computed, bin, method]);
  const coverage = useMemo(() => coverageAt(view, comp, bin), [view, comp, bin]);
  const maxCov = Math.max(1, ...coverage.values());
  const maxVal = useMemo(() => Math.max(0.05, ...[...residues.values()].map((r) => Math.abs(r.value ?? 0))), [residues]);
  // only times measured in both states; each label is the actual time
  const bins = useMemo(() => view.time_bins.filter((b) => b.id !== "t0" && b.id !== "fd"
    && [comp.a, comp.b].every((s) => Object.values(view.uptake[s] ?? {}).some((rows) => rows.some((r) => r[0] === b.id)))), [view, comp]);
  const binLabel = bin === "max" ? "the time of largest |ΔD|" : bins.find((b) => b.id === bin)?.label ?? bin;

  // --- structure (optional) ---
  const firstPdb = view.states.find((s) => s.id === stored.b)?.pdb ?? view.structures[0]?.pdb ?? null;
  const [pdb, setPdb] = useState<string | null>(firstPdb);
  useEffect(() => setPdb(firstPdb), [firstPdb]);
  const structure = view.structures.find((s) => s.pdb === pdb) ?? null;
  const frame = useMemo<Frame>(() => structure
    ? { chain: structure.chain, auth_of: structure.auth_of }
    : { chain: view.chain, auth_of: Object.fromEntries(view.chain.positions.map((p) => [String(p.pos), p.seq])) }, [structure, view]);
  const chainId = frame.chain.id;
  const [hover, setHover] = useState<{ ref: ResidueRef | null; from: "3d" | "ui" }>({ ref: null, from: "ui" });
  const [selection, setSelection] = useState<ResidueRange[]>([]);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [loaded, setLoaded] = useState(0);
  const cif = useText(pdb ? `structures/${pdb}.cif` : null);
  const pepById = useMemo(() => new Map(view.peptides.map((p) => [p.id, p])), [view]);

  // every copy of the mapped protein is colored (copies share the author numbering)
  const copies = useMemo(() => structure?.copies ?? [chainId], [structure, chainId]);
  const colors = useMemo(() => {
    const t = new Map<string, number>();
    for (let pos = 1; pos <= view.construct.sequence.length; pos++) {
      const a = frame.auth_of[String(pos)];
      if (a == null) continue;
      let c: number | undefined;
      if (mode === "coverage") {
        const n = coverage.get(pos);
        if (n) c = toInt(rampColor(STABILITY_RAMP, n / maxCov));
      } else {
        const r = residues.get(pos);
        if (r && hidden.has(r.class)) c = FILTERED_COLOR;
        else if (r && mode === "class") c = CLASS_COLOR[r.class];
        else if (r?.value != null) c = toInt(rampColor(DEUTERATION_RAMP, 0.5 + r.value / (2 * maxVal)));
      }
      if (c != null) for (const ch of copies) t.set(`${ch}|${a}|`, c);
    }
    return t;
  }, [view, residues, mode, coverage, maxCov, maxVal, frame, copies, hidden]);
  // other chains of a complex: light colors of their own, distinct from "no value"
  const chainColors = useMemo(() => new Map((structure?.chains ?? [])
    .filter((c) => c.role !== "mapped")
    .map((c) => [c.id, c.role === "HDX state ligand" ? PARTNER_LIGAND_COLOR : OTHER_CHAIN_COLOR] as [string, number])), [structure]);

  // a complex can be drawn as the mapped protein's chains only (the contact lanes still use the complex)
  const canIsolate = !!structure?.chains && structure.chains.length > copies.length;
  const shownKey = canIsolate && isolate ? copies.join(",") : "";
  const structView = useMemo<StructureView>(() => ({ representation: "cartoon", colorTheme: "hdx-value", ...(shownKey ? { chains: shownKey.split(",") } : {}) }), [shownKey]);
  const resetView = useCallback(() => {
    setSelection([]);
    viewer?.resetCamera();
  }, [viewer]);
  const downloadPymol = useCallback(() => {
    if (!structure || !pdb) return;
    const timeText = bin === "max" ? "largest |ΔD| per peptide" : binLabel;
    const values = new Map<string, number>();
    for (const [pos, r] of residues) {
      const a = frame.auth_of[String(pos)];
      if (a != null && r.value != null) for (const ch of copies) values.set(`${ch}|${a}|`, r.value);
    }
    const header = [
      `HDX-MS registry, Explore tab: ${view.protein.name}${view.protein.uniprot ? ` (UniProt ${view.protein.uniprot})` : ""} mapped onto PDB ${pdb}`,
      `Entry: ${view.members.filter((m) => m.kind === "hdx").map((m) => m.id).join(", ")} (view ${view.id})`,
      `Comparison: ${label(comp.b)} vs reference state ${label(comp.a)} (ΔD = ${label(comp.b)} minus ${label(comp.a)})`,
      `Labeling time: ${timeText}`,
      `Test: ${TEST_LABEL[crit.test]}, p < ${crit.alpha}, |ΔD| ≥ ${crit.min_abs_da ?? "not applied"} Da, |Δ%D| ≥ ${crit.min_abs_pct ?? "not applied"}`,
      `Peptides to residues: ${PROJECTIONS.find((p) => p.id === method)?.label}`,
      `Colored by: ${{ class: "differential class", value: "ΔD per amide", pct: "Δ%D", coverage: "coverage (peptides)" }[mode]}; uptake not corrected for back-exchange`,
      `Hidden classes: ${hideKey ? `${hideKey.replace(/,/g, ", ")} (residues colored white${mode === "coverage" ? "; not applied to coverage" : ""})` : "none"}`,
      "Classes and residue values are computed here and are exploratory, not validated.",
      `View with these settings: ${window.location.href}`,
      `Generated: ${new Date().toISOString()}`,
    ];
    const text = pymolScript({
      pdb, cifUrl: `${SITE_URL}structures/${pdb}.cif`, sha256: view.artifacts.find((a) => a.id === `a_pdb_${pdb.toLowerCase()}`)?.sha256 ?? null, header,
      colors, chainColors, missingColor: MISSING_COLOR, values, shownChains: shownKey ? shownKey.split(",") : null,
    });
    const tag = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-");
    downloadText(`${view.id}_${pdb}_${tag(comp.b)}-vs-${tag(comp.a)}_${tag(bin)}.pml`, text);
  }, [structure, pdb, bin, binLabel, residues, frame, copies, view, label, comp, crit, method, mode, colors, chainColors, shownKey, hideKey]);
  useEffect(() => {
    setResidueColors(colors, chainColors);
    if (viewer && loaded) viewer.recolor();
  }, [colors, chainColors, viewer, loaded]);
  const onLoaded = useCallback(() => setLoaded((n) => n + 1), []);

  useEffect(() => {
    if (!viewer) return;
    const offH = viewer.subscribeToHover((info) =>
      setHover({ ref: info ? { chain: info.chainId, seq: info.authSeqId, ins: info.insCode } : null, from: "3d" }));
    const offC = viewer.subscribeToClick((info) => setSelection(info ? [{ chain: info.chainId, from: info.authSeqId, to: info.authSeqId }] : []));
    return () => {
      offH();
      offC();
    };
  }, [viewer]);
  useEffect(() => {
    if (!viewer || hover.from === "3d") return;
    const s = viewer.getCurrentStructure();
    if (s) viewer.highlightLoci(hover.ref ? residueLoci(s, hover.ref.chain, hover.ref.seq) : null);
  }, [viewer, hover, loaded]);
  useEffect(() => {
    if (!viewer) return;
    const s = viewer.getCurrentStructure();
    const last = selection[selection.length - 1];
    if (!s || !last) return void viewer.clearSelection();
    const loci = residueLoci(s, last.chain, last.from, last.to);
    if (loci) {
      viewer.setSelection(loci);
      viewer.focusLoci(loci);
    }
  }, [viewer, selection, loaded]);

  const selectPeptide = useCallback((id: string | null) => {
    setSelected(id);
    const p = id ? pepById.get(id) : null;
    if (!p) return;
    const a = frame.auth_of[String(p.start)] ?? frame.auth_of[String(p.start + 1)];
    const b = frame.auth_of[String(p.end)];
    if (a != null && b != null) setSelection([{ chain: chainId, from: a, to: b }]);
  }, [pepById, frame, chainId]);

  // --- lanes ---
  const seqModel = useMemo(() => sequenceModelFromJSON(frame.chain), [frame]);
  const laneMetrics = useMemo(() => {
    const keys: ResidueRef[] = [];
    const positions: number[] = [];
    for (let pos = 1; pos <= view.construct.sequence.length; pos++) {
      const a = frame.auth_of[String(pos)];
      if (a == null) continue;
      keys.push({ chain: chainId, seq: a, ins: "" });
      positions.push(pos);
    }
    const vCov = positions.map((pos) => coverage.get(pos) ?? NaN);
    // residues of hidden classes carry no ΔD in the lane
    const vVal = positions.map((pos) => {
      const r = residues.get(pos);
      return r && !hidden.has(r.class) ? r.value ?? NaN : NaN;
    });
    const m = new Map<string, LaneMetric | string>();
    m.set("coverage", { id: "coverage", name: "Coverage", unit: "peptides", colors: STABILITY_RAMP, domain: [0, maxCov], track: makeTrack("coverage", "residue", keys, Float32Array.from(vCov), { domainHint: [0, maxCov] }) });
    m.set("dd", { id: "dd", name: "ΔD/amide", unit: "Da", colors: DEUTERATION_RAMP, domain: [-maxVal, maxVal], track: makeTrack("dd", "residue", keys, Float32Array.from(vVal), { domainHint: [-maxVal, maxVal] }) });
    for (const lane of view.author_lanes ?? []) {
      const v = positions.map((pos) => lane.values[String(pos)] ?? NaN);
      const lim = Math.max(0.1, ...Object.values(lane.values).map(Math.abs));
      m.set(lane.id, { id: lane.id, name: lane.label, unit: lane.unit, colors: PF_RAMP, domain: [-lim, lim], track: makeTrack(lane.id, "residue", keys, Float32Array.from(v), { domainHint: [-lim, lim] }) });
    }
    return m;
  }, [view, frame, chainId, coverage, residues, maxCov, maxVal, hidden]);
  const metricLanes = useMemo(() => [
    makeMetricLane("coverage", "Coverage", `peptides with data in both states at ${binLabel}`, true),
    makeMetricLane("dd", "ΔD per amide", `ΔD / exchangeable amides, ${label(comp.b)} minus ${label(comp.a)}, at ${binLabel}`, true),
    ...(view.author_lanes ?? []).map((l) => makeMetricLane(l.id, l.label, `copied from ${l.source}. Own color scale (brown to teal), not ΔD. `
      + `The authors do not state the sign convention; positive values go with lower uptake in ${label(stored.b)} than in ${label(stored.a)} `
      + `(r = −0.60 with ΔD per amide of ${label(stored.b)} minus ${label(stored.a)}, computed here).`, true)),
  ], [view, comp, stored, binLabel, label]);
  const contactCutoff = (view.parameters.ligand_contacts as { cutoff_angstrom?: number } | undefined)?.cutoff_angstrom ?? 4;
  const excluded = (view.parameters.ligand_contacts as { excluded_components?: string[] } | undefined)?.excluded_components ?? [];
  const extraLanes = useMemo(() => [
    classLane(residues, frame, hidden),
    ...(structure ? view.structures.flatMap((s) => s.ligand_contacts.map((c) => contactLane(s, c, frame, structure.pdb, contactCutoff))) : []),
  ], [residues, frame, structure, view, contactCutoff, hidden]);
  const onLaneHover = useCallback((ref: ResidueRef | null) => setHover({ ref, from: "ui" }), []);
  const onLaneSelect = useCallback((r: ResidueRange) => setSelection([r]), []);

  const legend = mode === "class" ? null : mode === "coverage"
    ? { gradient: rampGradient(STABILITY_RAMP), lo: "0", hi: `${maxCov} peptides` }
    : { gradient: rampGradient(DEUTERATION_RAMP), lo: `−${mode === "pct" ? fmt(maxVal * 100, 1) + "%" : fmt(maxVal)} (lower in ${label(comp.b)})`, hi: `+${mode === "pct" ? fmt(maxVal * 100, 1) + "%" : fmt(maxVal) + " Da/amide"}` };

  const timeOptions = (
    <>
      <option value="max">Largest |ΔD| over time</option>
      {bins.map((b) => <option key={b.id} value={b.id}>{b.label}{b.n_times > 1 ? ` (${b.n_times} measured times)` : ""}</option>)}
    </>
  );

  const controls = (
    <aside className="grid gap-3 rounded-lg border border-line bg-white p-3 text-[13px] sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Comparison" htmlFor="pe-comparison" info="Two states measured in the same labeling experiment. ΔD is the uptake of the compared state minus the uptake of the reference state.">
        <select id="pe-comparison" value={compId} onChange={(e) => setCompId(e.target.value)} className="w-full rounded border border-line-strong bg-white px-2 py-1">
          {view.comparisons.map((c) => <option key={c.id} value={c.id}>{c.id === compId ? `${label(comp.a)} vs ${label(comp.b)}` : `${label(c.a)} vs ${label(c.b)}`}</option>)}
        </select>
        <div className="flex items-center gap-1 text-[12.5px] text-ink-secondary">
          <label htmlFor="pe-ref" className="shrink-0">Reference state</label>
          <select id="pe-ref" value={refId} onChange={(e) => setRef(e.target.value)} className="min-w-0 flex-1 rounded border border-line-strong bg-white px-2 py-0.5">
            {[stored.a, stored.b].map((s) => <option key={s} value={s}>{label(s)}{s === stored.a ? " (default)" : ""}</option>)}
          </select>
          <Info wide label="About the reference state">
            ΔD is the uptake of the compared state minus the uptake of the reference state. Protected: lower uptake than in the reference state. Deprotected: higher uptake than in the reference state.
            The default reference state is the first state of the stored comparison, assigned by the curator. A change of reference state reverses the sign of ΔD and exchanges the protected and deprotected classes; p values are unchanged.
          </Info>
        </div>
        {view.states.some((s) => s.inferred) && <Note>State meaning partly inferred <Info>{view.states.find((s) => s.inferred)?.inferred}</Info></Note>}
      </Field>
      <Field label="Labeling time" htmlFor="pe-time" info="One time for the structure, lanes, Woods plot and volcano plot. Only times measured in both states are offered. 'Largest |ΔD|' takes, for each peptide, the time with the largest difference.">
        <select id="pe-time" value={bin} onChange={(e) => setBin(e.target.value)} className="w-full rounded border border-line-strong bg-white px-2 py-1">
          {timeOptions}
        </select>
      </Field>
      <Field label="Significance test" htmlFor="pe-test" info={<>
        {isDefault ? <>Default: {comp.criteria.source === "computed here" ? "chosen here (the authors did not report a per-peptide test)" : "the authors' criteria"}. </> : <>Changed from the default. The settings are saved in this page's link and in every CSV download. </>}
        {comp.criteria.text}
        {comp.authors_agreement && isDefault && <> These settings reproduce the authors' own calls in {comp.authors_agreement.agree} of {comp.authors_agreement.total} peptide-time cells.</>}
      </>}>
        <div className="grid grid-cols-2 gap-1">
          <select id="pe-test" value={crit.test} onChange={(e) => setCrit({ ...crit, test: e.target.value as Criteria["test"] })} className="col-span-2 rounded border border-line-strong bg-white px-2 py-1">
            {(Object.keys(TEST_LABEL) as Criteria["test"][]).map((t) => <option key={t} value={t}>{TEST_LABEL[t]}</option>)}
          </select>
          <NumberField label="p <" value={crit.alpha} step={0.005} onChange={(v) => setCrit({ ...crit, alpha: v ?? 0.01 })} />
          <NumberField label="|ΔD| ≥ Da" value={crit.min_abs_da} step={0.1} onChange={(v) => setCrit({ ...crit, min_abs_da: v })} />
          <NumberField label="|Δ%D| ≥" value={crit.min_abs_pct} step={1} onChange={(v) => setCrit({ ...crit, min_abs_pct: v })} />
          <button type="button" disabled={isDefault} onClick={() => setCrit(comp.criteria)}
            className="rounded border border-line-strong px-2 py-0.5 text-[12.5px] text-ink-secondary enabled:hover:bg-surface-muted disabled:opacity-40">Reset</button>
        </div>
      </Field>
      <Field label="Peptides to residues" htmlFor="pe-projection" info="Overlapping peptides are projected onto residues. A peptide reports the average over its exchangeable amides, so residue values are an approximation.">
        <select id="pe-projection" value={method} onChange={(e) => setMethod(e.target.value as Projection)} className="w-full rounded border border-line-strong bg-white px-2 py-1">
          {PROJECTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <Note>{PROJECTIONS.find((p) => p.id === method)?.hint}</Note>
      </Field>
    </aside>
  );

  const colorPanel = (
    <div className="flex flex-col gap-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-labelledby="pe-colorby">
        <span id="pe-colorby" className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Color by</span>
        {([["class", "Class"], ["value", "ΔD per amide"], ["pct", "Δ%D"], ["coverage", "Coverage"]] as [ColorMode, string][]).map(([m, l]) => (
          <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
            className={`rounded border px-2 py-0.5 text-[12.5px] ${mode === m ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-secondary hover:bg-surface-muted"}`}>{l}</button>
        ))}
        <Info>Δ%D is ΔD as a percent of the peptide's theoretical maximum (exchangeable amides: length − 2 − prolines after position 2). It puts peptides of different lengths on one scale; it is not corrected for back-exchange.</Info>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <label htmlFor="pe-time-color" className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Labeling time</label>
        <select id="pe-time-color" value={bin} onChange={(e) => setBin(e.target.value)} className="rounded border border-line-strong bg-white px-2 py-0.5 text-[12.5px]">
          {timeOptions}
        </select>
        <Info>The same setting as "Labeling time" above. It applies to the {structure ? "structure colors, " : ""}sequence lanes, Woods plot and volcano plot. Only times measured in both states are offered.</Info>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-ink-muted" role="group" aria-label="Classes shown">
        {CLASSES.map((c) => (
          <button key={c} type="button" onClick={() => toggleClass(c)} aria-pressed={!hidden.has(c)} title={`${CLASS_HINT[c]} Select to ${hidden.has(c) ? "show" : "hide"}.`}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${hidden.has(c) ? "border-line text-ink-muted line-through opacity-60" : "border-line-strong text-ink-secondary hover:bg-surface-muted"}`}>
            <span className="inline-block h-3 w-3 rounded-sm border border-ink-muted/60" style={{ background: hidden.has(c) ? hex(FILTERED_COLOR) : classBg(c) }} aria-hidden="true" />
            {c} ({computed.counts[c] ?? 0})
          </button>
        ))}
        {hidden.size > 0 && <button type="button" onClick={() => setHidden(new Set())} className="text-accent underline">Show all</button>}
        <Info wide label="About the class filter">
          Peptide classes for {label(comp.a)} vs {label(comp.b)}. Protected: lower uptake in {label(comp.b)}. Classes depend on the significance settings; they are exploratory, not validated results.
          {" "}Selecting a class shows or hides it. Peptides of hidden classes are removed from the peptide map, Woods plot, volcano plot and ΔD chart; peptides are filtered by their class over all labeling times, as colored in the peptide map.
          {" "}Residues of hidden classes are drawn in white on the class lane{structure ? " and the structure" : ""}, and their ΔD is omitted from the ΔD lane; residues are filtered by their projected class at the selected labeling time. "mixed" is a separate class. The selection is saved in the page link and in every CSV download.
        </Info>
      </div>
      {mode !== "class" && legend && (
        <div className="flex flex-col gap-1">
          <div className="h-2.5 rounded" style={{ background: legend.gradient }} />
          <div className="flex justify-between font-mono text-[12px] text-ink-muted"><span>{legend.lo}</span><span>{legend.hi}</span></div>
        </div>
      )}
    </div>
  );

  // every figure's CSV carries the settings it was drawn with
  const csvSettings = {
    comparison: `${label(comp.a)} vs ${label(comp.b)}`, reference_state: label(comp.a), time_choice: bin === "max" ? "largest |ΔD| per peptide" : binLabel,
    test: crit.test, alpha: crit.alpha, min_abs_da: crit.min_abs_da, min_abs_pct: crit.min_abs_pct,
    hybrid_limit_da: crit.test === "hybrid" ? computed.limit : null, projection: method, hidden_classes: hideKey || "none",
    uptake_correction: "none (not corrected for back-exchange)",
  };

  return (
    <CsvSettings.Provider value={csvSettings}>
    <div className="flex flex-col gap-4">
      {controls}
      {structure ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="relative h-[380px] overflow-hidden rounded-lg border border-line bg-white sm:h-[440px] lg:col-span-8">
            <MolstarViewer data={cif} binary={false} view={structView} onReady={setViewer} onLoaded={onLoaded} />
            <div className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-1 font-mono text-[12px] text-ink-secondary">
              {pdb} · {structure.chains ? `${view.protein.name} (chain${copies.length > 1 ? "s" : ""} ${copies.join(", ")})` : structure.ligands.filter((l) => !excluded.includes(l)).join(", ") || "no ligand"}
              {" · "}{bin === "max" ? "largest |ΔD| per peptide" : binLabel}
              {hover.ref && <> · {hover.ref.chain}/{hover.ref.seq}</>}
            </div>
            <button type="button" onClick={resetView} title="Clear the residue selection and return the camera to the whole structure."
              className="absolute right-2 top-2 rounded border border-line-strong bg-white/90 px-2 py-0.5 text-[12.5px] text-ink-secondary hover:bg-surface-muted">Reset view</button>
          </div>
          <aside className="flex flex-col gap-3 rounded-lg border border-line bg-white p-3 text-[13px] lg:col-span-4">
            <Field label="Reference structure" htmlFor="pe-structure" info="A deposited model used for numbering and comparison; it is not treated as the true structure.">
              <select id="pe-structure" value={pdb ?? ""} onChange={(e) => setPdb(e.target.value)} className="w-full rounded border border-line-strong bg-white px-2 py-1">
                {view.structures.map((s) => <option key={s.pdb} value={s.pdb}>{s.pdb} · {label(s.state)} · {s.method.toLowerCase()} {s.resolution ? `${s.resolution} Å` : ""}</option>)}
              </select>
              {canIsolate && (
                <div className="flex flex-wrap items-center gap-1" role="group" aria-labelledby="pe-chains">
                  <span id="pe-chains" className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Show</span>
                  {([[false, "Complex"], [true, `${view.protein.name} only`]] as [boolean, string][]).map(([v, l]) => (
                    <button key={l} type="button" onClick={() => setIsolate(v)} aria-pressed={isolate === v}
                      className={`rounded border px-2 py-0.5 text-[12.5px] ${isolate === v ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink-secondary hover:bg-surface-muted"}`}>{l}</button>
                  ))}
                  <Info>"{view.protein.name} only" draws chain{copies.length > 1 ? "s" : ""} {copies.join(", ")} of {pdb} without the other chains of the complex. The contact lanes are still computed from the complex.</Info>
                </div>
              )}
              {structure.chains && <ChainKey structure={structure} protein={view.protein.name} copies={copies} othersHidden={!!shownKey}
                swatch={mode === "class" ? `linear-gradient(to right, ${CLASS_HEX.protected}, ${CLASS_HEX["no significant difference"]}, ${CLASS_HEX.deprotected})`
                  : rampGradient(mode === "coverage" ? STABILITY_RAMP : DEUTERATION_RAMP)} />}
              {structure.notes.map((n) => <Note key={n}>Note: {n}.</Note>)}
            </Field>
            {colorPanel}
            <div className="flex flex-col gap-1 border-t border-line pt-2 text-[12.5px] text-ink-muted">
              <SourceLine id={`color:${mode === "pct" ? "value" : mode}`} label="Access the coloring data" />
              <SourceLine id={`structure:coords:${pdb}`} label="Access the structure" />
              <span className="inline-flex items-center gap-1">
                <button type="button" onClick={downloadPymol} className="text-accent underline">Download for PyMOL (.pml)</button>
                <Info wide label="About the PyMOL download">
                  A PyMOL script is generated from the current view. The script loads {pdb} from this site, applies the residue colors shown here and stores ΔD per amide in the B-factor column.
                  The entry, comparison, reference state, labeling time, test, cutoffs and projection method are recorded in the script header. Residue values are computed here.
                  A PyMOL session is produced with: pymol -cq &lt;file&gt;.pml -d "save &lt;file&gt;.pse"
                </Info>
              </span>
            </div>
          </aside>
        </div>
      ) : (
        <div className="rounded-lg border border-line bg-white p-3">
          {colorPanel}
          <p className="mt-2 text-[12.5px] text-ink-muted">No reference structure for this entry yet; values are drawn on the sequence ({view.numbering.label} numbering).</p>
        </div>
      )}

      <div className="rounded-lg border border-line bg-white p-3">
        <SequenceLanes
          model={seqModel}
          secondary={frame.chain.secondary ?? null}
          metrics={laneMetrics}
          metricLanes={metricLanes}
          extraLanes={extraLanes}
          colorBy={null}
          hoverRef={hover.ref}
          selection={selection}
          onHover={onLaneHover}
          onSelect={onLaneSelect}
          leading={<span className="inline-flex items-center gap-1 text-[12.5px] font-semibold uppercase tracking-wide text-ink-secondary">
            Sequence ({structure ? pdb : view.numbering.label} numbering)
            <Info>Class, ΔD and coverage at {binLabel}. {structure ? `Contact lanes mark residues within ${contactCutoff} Å of a ligand or another chain in the reference structure (computed here). A contact is not an HDX observation.` : ""}</Info>
          </span>}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <PeptideMap view={view} comp={comp} c={computed} vis={vis} selected={selected} onSelect={selectPeptide} resNo={resNo} label={label} />
        <UptakePlot view={view} comp={comp} pep={selected ? pepById.get(selected)! : null} color={stateColor} label={label} resNo={resNo} />
        <WoodsPlot view={view} comp={comp} c={computed} vis={vis} bin={bin} binLabel={binLabel} units={units} setUnits={setUnits} onSelect={selectPeptide} resNo={resNo} label={label} crit={crit} />
        <VolcanoPlot view={view} comp={comp} c={computed} vis={vis} bin={bin} onSelect={selectPeptide} label={label} crit={crit} />
        <DeltaChiclet view={view} comp={comp} c={computed} vis={vis} bins={bins} units={units} onSelect={selectPeptide} label={label} />
        <ReproPlot view={view} color={stateColor} label={label} />
      </div>
      <PeptidePanel view={view} pep={selected ? pepById.get(selected)! : null} resNo={resNo} label={label} comp={comp} c={computed} />
    </div>
    </CsvSettings.Provider>
  );
}

/** the explorer settings carried in the link: #/entry/<id>/explore?comp=…&ref=…&t=…&test=…&p=…&da=…&pct=…&proj=…&color=…&units=…&chains=…&hide=… */
interface Settings { comp?: string; ref?: string; t?: string; test?: string; p?: number | null; da?: number | null; pct?: number | null; proj?: string; color?: string; units?: string; chains?: string; hide?: string }

/** the comparison seen from a reference state: ΔD = the other state minus the reference state.
 *  Stored comparisons hold ΔD = b - a, so a reference of b negates ΔD and exchanges protected and
 *  deprotected; p values and significance are symmetric and stay as stored. */
function orient(c: Comparison, ref: string): Comparison {
  if (ref !== c.b) return c;
  const flip = (k: DiffClass): DiffClass => (k === "protected" ? "deprotected" : k === "deprotected" ? "protected" : k);
  return {
    ...c,
    a: c.b,
    b: c.a,
    results: Object.fromEntries(Object.entries(c.results).map(([pid, rs]) => [pid, rs.map(([t, d, p, s]) => [t, -d, p, s] as Cell)])),
    classes: Object.fromEntries(Object.entries(c.classes).map(([pid, k]) => [pid, flip(k)])),
    counts: { ...c.counts, protected: c.counts.deprotected, deprotected: c.counts.protected },
    residue: Object.fromEntries(Object.entries(c.residue).map(([pos, r]) => [pos, { ...r, class: flip(r.class), value: r.value == null ? null : -r.value }])),
  };
}

function readSettings(): Settings & { crit: Partial<Criteria> } {
  const q = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  const num = (k: string) => (q.has(k) ? (q.get(k) === "" ? null : Number(q.get(k))) : undefined);
  const crit: Partial<Criteria> = {};
  const test = q.get("test");
  if (test === "student" || test === "welch" || test === "hybrid") crit.test = test;
  const p = num("p");
  if (p != null && p > 0 && p < 1) crit.alpha = p;
  if (num("da") !== undefined) crit.min_abs_da = num("da")!;
  if (num("pct") !== undefined) crit.min_abs_pct = num("pct")!;
  return { comp: q.get("comp") ?? undefined, ref: q.get("ref") ?? undefined, t: q.get("t") ?? undefined, proj: q.get("proj") ?? undefined, color: q.get("color") ?? undefined, units: q.get("units") ?? undefined, chains: q.get("chains") ?? undefined, hide: q.get("hide") ?? undefined, crit };
}

function writeSettings(s: Settings) {
  const [path] = window.location.hash.split("?");
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(s)) q.set(k, v == null ? "" : String(v));
  const next = `${path}?${q.toString()}`;
  // replaceState does not fire hashchange, so the router does not reload the page
  if (next !== window.location.hash) window.history.replaceState(null, "", next);
}

function classLane(residues: Map<number, { class: DiffClass }>, frame: Frame, hidden: Set<DiffClass>): LaneModule {
  const byAuth = new Map<number, DiffClass>();
  for (const [pos, r] of residues) {
    const a = frame.auth_of[String(pos)];
    if (a != null) byAuth.set(a, r.class);
  }
  const View = memo(function ClassLane({ ctx }: LaneProps) {
    const n = Math.max(1, ctx.chain.length);
    return (
      <>
        {ctx.chain.positions.map((p) => {
          const c = p.ref ? byAuth.get(p.ref.seq) : undefined;
          if (!c) return null;
          return <span key={p.pos} className="absolute inset-y-0" style={{ left: `${((p.pos - 1) / n) * 100}%`, width: `${100 / n}%`, background: hidden.has(c) ? hex(FILTERED_COLOR) : classBg(c) }} />;
        })}
      </>
    );
  });
  return {
    id: "class", label: "Class", description: "differential class per residue, projected from overlapping peptides", defaultOn: true, height: 10,
    unavailable: () => null, Component: View,
    readout: (ctx, pos) => {
      const p = ctx.chain.positions[pos - 1];
      const c = p?.ref ? byAuth.get(p.ref.seq) : undefined;
      return p?.ref ? (c ? (hidden.has(c) ? `${c} (hidden by the class filter)` : c) : "not covered") : null;
    },
  };
}

// residues of classes hidden by the legend filter; distinct from "no value reported" (MISSING_COLOR)
const FILTERED_COLOR = 0xffffff;

// light colors for the chains of a complex that are not the mapped protein
const PARTNER_LIGAND_COLOR = 0xe6cf9c; // the partner that differs between the HDX states (e.g. a nanobody)
const OTHER_CHAIN_COLOR = 0xeeeeee;

/** which chains of the reference structure are colored, and how the others are drawn */
function ChainKey({ structure, protein, copies, swatch: mapped, othersHidden }: { structure: PeptideView["structures"][number]; protein: string; copies: string[]; swatch: string; othersHidden: boolean }) {
  const groups = new Map<string, { name: string; role: string; ids: string[] }>();
  for (const c of structure.chains ?? []) {
    if (c.role === "mapped") continue;
    const g = groups.get(c.entity) ?? { name: c.name, role: c.role, ids: [] };
    g.ids.push(c.id);
    groups.set(c.entity, g);
  }
  const swatch = (bg: string) => <span className="inline-block h-3 w-3 shrink-0 rounded-sm border border-ink-muted/60" style={{ background: bg }} aria-hidden="true" />;
  const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
  return (
    <ul className="mt-1 flex flex-col gap-0.5 text-[12.5px] text-ink-muted">
      <li className="flex items-center gap-1.5">{swatch(mapped)}{protein} (chain{copies.length > 1 ? "s" : ""} {copies.join(", ")}): colored by the setting below</li>
      {othersHidden && <li>Other chains of the complex are hidden.</li>}
      {!othersHidden && [...groups.values()].map((g) => (
        <li key={g.name + g.ids.join()} className="flex items-center gap-1.5">
          {swatch(hex(g.role === "HDX state ligand" ? PARTNER_LIGAND_COLOR : OTHER_CHAIN_COLOR))}
          {g.name} (chain{g.ids.length > 1 ? "s" : ""} {g.ids.join(", ")}): {g.role === "HDX state ligand" ? "present in one HDX state" : g.role}
        </li>
      ))}
    </ul>
  );
}

/** one ligand's or chain's contact residues in one reference structure, drawn on the shown frame */
function contactLane(source: PeptideView["structures"][number], c: LigandContact, frame: Frame, shownPdb: string, cutoff: number): LaneModule {
  const color = c.role === "HDX state ligand" ? "#3f3f46" : c.role === "in both HDX states" ? "#71717a" : "#a1a1aa";
  const name = c.label ?? c.ccd;
  const byAuth = new Set<number>();
  for (const pos of c.contacts) {
    const a = frame.auth_of[String(pos)];
    if (a != null) byAuth.add(a);
  }
  const View = memo(function ContactLane({ ctx, onSelectSpan }: LaneProps) {
    const n = Math.max(1, ctx.chain.length);
    return (
      <>
        {ctx.chain.positions.map((p) => {
          if (!p.ref || !byAuth.has(p.ref.seq)) return null;
          return (
            <button key={p.pos} type="button" title={`${name} contact (${source.pdb})`} onClick={() => onSelectSpan({ start: p.pos, end: p.pos }, { additive: true })}
              className="absolute inset-y-0" style={{ left: `${((p.pos - 1) / n) * 100}%`, width: `${100 / n}%`, background: color }} />
          );
        })}
      </>
    );
  });
  return {
    id: `contacts:${source.pdb}:${c.ccd}`, label: `${name} · ${source.pdb}`,
    description: `${c.name ?? name}: residues within ${cutoff} Å in ${source.pdb} (${c.role}; computed here)`,
    defaultOn: c.role === "HDX state ligand", height: 8,
    unavailable: () => (byAuth.size ? null : `no ${name} contact residue maps to ${shownPdb}`), Component: View,
    readout: (ctx, pos) => {
      const p = ctx.chain.positions[pos - 1];
      return p?.ref && byAuth.has(p.ref.seq) ? `${name} contact in ${source.pdb}` : null;
    },
  };
}

// --- plots ------------------------------------------------------------------------------

interface PlotProps {
  view: PeptideView;
  comp: Comparison;
  c: Computed;
  label: (id: string) => string;
  /** peptides left visible by the class filter; null shows all */
  vis?: Set<string> | null;
}

function PeptideMap({ view, comp, c, selected, onSelect, resNo, label, vis }: PlotProps & { selected: string | null; onSelect: (id: string) => void; resNo: (p: number) => number }) {
  const all = useMemo(() => view.peptides.filter((p) => p.states.includes(comp.a) || p.states.includes(comp.b)), [view, comp]);
  const peps = useMemo(() => (vis ? all.filter((p) => vis.has(p.id)) : all), [all, vis]);
  const rows = useMemo(() => packRows(peps), [peps]);
  const data = useMemo<Partial<Plotly.Data>[]>(() => {
    const byClass = new Map<DiffClass, Peptide[]>();
    for (const p of peps) {
      const k = c.classes[p.id] ?? "not tested";
      byClass.set(k, [...(byClass.get(k) ?? []), p]);
    }
    return [...byClass.entries()].map(([k, ps]) => ({
      type: "scatter", mode: "lines", name: k,
      x: ps.flatMap((p) => [resNo(p.start) - 0.4, resNo(p.end) + 0.4, null]),
      y: ps.flatMap((p) => [rows.get(p.id)!, rows.get(p.id)!, null]),
      line: { color: CLASS_HEX[k], width: 5, dash: k === "not tested" ? "dot" : "solid" },
      customdata: ps.flatMap((p) => [p.id, p.id, null]),
      text: ps.flatMap((p) => [`${p.seq} (${resNo(p.start)}–${resNo(p.end)})`, `${p.seq}`, ""]),
      hovertemplate: "%{text}<extra>" + k + "</extra>",
    }));
  }, [peps, c, rows, resNo]);
  const sel = selected ? view.peptides.find((p) => p.id === selected) : null;
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    xaxis: { title: { text: `residue (${view.numbering.label})` } },
    yaxis: { visible: false, autorange: "reversed" },
    margin: { l: 12, r: 12, t: 8, b: 84 },
    shapes: sel ? [{ type: "rect", xref: "x", yref: "paper", x0: resNo(sel.start) - 0.5, x1: resNo(sel.end) + 0.5, y0: 0, y1: 1, fillcolor: "rgba(102,59,228,0.12)", line: { width: 0 } }] : [],
  }), [sel, resNo, view]);
  return (
    <Card title={`Peptides (${vis ? `${peps.length} of ${all.length} shown` : peps.length})`} prov="plot:peptide_map" hint="Click a bar to show that peptide's uptake. Dotted bars: not tested."
      csv={() => [["peptide", "sequence", "start", "end", "class"], ...peps.map((p) => [p.id, p.seq, resNo(p.start), resNo(p.end), c.classes[p.id] ?? "not tested"])]}
      caption={<>Each bar is a peptide measured in {label(comp.a)} or {label(comp.b)}, colored by its class. Click one to show its uptake and select it on the sequence. Residues at or below 0 belong to a tag.</>}>
      <Plot data={data} layout={layout} height={340} onClick={(e) => {
        const id = e.points[0]?.customdata;
        if (typeof id === "string") onSelect(id);
      }} />
    </Card>
  );
}

type YUnit = "da" | "theory" | "fd";

function UptakePlot({ view, comp, pep, color, label, resNo }: { view: PeptideView; comp: Comparison; pep: Peptide | null; color: Map<string, string>; label: (id: string) => string; resNo: (p: number) => number }) {
  const hasFd = view.states.some((s) => Object.keys(view.fd[s.id] ?? {}).length > 0);
  const [y, setY] = useState<YUnit>("da");
  const data = useMemo<Partial<Plotly.Data>[]>(() => {
    if (!pep) return [];
    const out: Partial<Plotly.Data>[] = [];
    for (const s of [comp.a, comp.b]) {
      const fd = view.fd[s]?.[pep.id];
      const tr = (v: number) => (y === "da" ? v : y === "theory" ? (pep.n_ex > 0 ? (v / pep.n_ex) * 100 : NaN) : fd ? (v / fd) * 100 : NaN);
      const rows = (view.uptake[s]?.[pep.id] ?? []).filter((r) => r[0] !== "t0" && r[0] !== "fd" && r[2]);
      const pts = rows.map((r) => ({ t: r[2]!, v: tr(r[3]), r })).filter((p) => Number.isFinite(p.v));
      out.push({ type: "scatter", mode: "markers", name: label(s), x: pts.map((p) => p.t), y: pts.map((p) => p.v),
        marker: { color: color.get(s), size: 6, opacity: 0.6 }, text: pts.map((p) => `replicate ${p.r[1]}`), legendgroup: s,
        hovertemplate: "%{x:.0f} s<br>%{y:.2f}<extra>" + label(s) + " %{text}</extra>" });
      const byBin = new Map<string, { t: number[]; v: number[] }>();
      for (const p of pts) {
        const g = byBin.get(p.r[0]) ?? { t: [], v: [] };
        g.t.push(p.t);
        g.v.push(p.v);
        byBin.set(p.r[0], g);
      }
      const order = [...byBin.values()].sort((a, b) => Math.min(...a.t) - Math.min(...b.t));
      out.push({ type: "scatter", mode: "lines", name: `${label(s)} mean`, x: order.map((g) => Math.min(...g.t)), y: order.map((g) => g.v.reduce((a, b) => a + b, 0) / g.v.length),
        line: { color: color.get(s), width: 2 }, hoverinfo: "skip", showlegend: false, legendgroup: s });
    }
    return out;
  }, [view, comp, pep, y, color, label]);
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    xaxis: { type: "log", title: { text: "labeling time" }, tickvals: [1, 10, 100, 1e3, 1e4, 1e5], ticktext: ["1 s", "10 s", "100 s", "17 min", "2.8 h", "1.2 d"] },
    yaxis: { title: { text: y === "da" ? "uptake (Da, uncorrected)" : y === "theory" ? "% of theoretical maximum (uncorrected)" : "% of fully deuterated" }, rangemode: "tozero",
      ...(y !== "da" ? { range: [0, 110] } : pep ? { range: [0, pep.n_ex * 1.1] } : {}) },
    margin: { l: 52, r: 12, t: 8, b: 80 },
    legend: { orientation: "h", y: -0.3, x: 0, font: { size: 12.5 } },
  }), [y, pep]);
  const nPro = pep ? pep.n_pro ?? pep.seq.slice(2).split("P").length - 1 : 0;
  return (
    <Card title={pep ? `Uptake: ${pep.seq} (${resNo(pep.start)}–${resNo(pep.end)})` : "Uptake"} prov="plot:uptake" csv={() => plotCsv(data, layout)} hint="Points are replicates; the line is their mean. Choose a peptide by clicking it in any other figure."
      caption={<>Deuterium uptake over time for each replicate, with the mean; charge states merged.
        {" "}<b>Da</b>: measured uptake, not corrected for back-exchange.
        {" "}<b>% of theoretical maximum</b>: uptake divided by the exchangeable amides ({pep ? `${pep.n_ex} here: length ${pep.seq.length} − 2 − ${nPro} prolines` : "length − 2 − prolines after position 2"}).
        {hasFd ? <> <b>% of fully deuterated</b>: uptake divided by the same state's fully deuterated control.</> : " No fully deuterated control was deposited for this entry."}
        {" "}Corrected values never replace the measured ones.</>}
      controls={
        <select aria-label="Uptake units" value={y} onChange={(e) => setY(e.target.value as YUnit)} className="rounded border border-line-strong bg-white px-1.5 py-0.5 text-[12.5px]">
          <option value="da">Da</option>
          <option value="theory">% of theoretical max</option>
          {hasFd && <option value="fd">% of fully deuterated</option>}
        </select>
      }>
      {pep ? <Plot data={data} layout={layout} height={320} /> : <div className="grid h-[320px] place-items-center text-[13px] text-ink-muted">Select a peptide in any plot</div>}
    </Card>
  );
}

/** an axis range holding the central 98% of values (and the thresholds), padded; the count of
 * values outside it. Unfiltered tables can hold a few extreme values that would squash the rest. */
function robustRange(values: number[], keep: number[]): { range: [number, number] | null; outside: number } {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length < 20) return { range: null, outside: 0 };
  const q = (f: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))];
  let lo = Math.min(q(0.01), ...keep.map((k) => -Math.abs(k)), 0);
  let hi = Math.max(q(0.99), ...keep.map((k) => Math.abs(k)), 0);
  const pad = 0.15 * (hi - lo || 1);
  lo -= pad;
  hi += pad;
  const outside = v.filter((x) => x < lo || x > hi).length;
  return outside ? { range: [lo, hi], outside } : { range: null, outside: 0 };
}

function ShowAll({ outside, all, setAll, what }: { outside: number; all: boolean; setAll: (v: boolean) => void; what: string }) {
  if (!outside) return null;
  return (
    <button type="button" onClick={() => setAll(!all)} className="self-start text-[12.5px] text-accent underline">
      {all ? `Zoom to the central 98% of ${what}` : `Show all: ${outside} ${what} lie outside this axis range`}
    </button>
  );
}

function scaled(cell: Cell, pep: Peptide | undefined, units: Units): number {
  return units === "da" ? cell[1] : pep && pep.n_ex > 0 ? (cell[1] / pep.n_ex) * 100 : NaN;
}

function WoodsPlot({ view, comp, c, bin, binLabel, units, setUnits, onSelect, resNo, label, crit, vis }: PlotProps & {
  bin: string; binLabel: string; units: Units; setUnits: (u: Units) => void; onSelect: (id: string) => void; resNo: (p: number) => number; crit: Criteria;
}) {
  const tLabel = useCallback((b: string) => view.time_bins.find((x) => x.id === b)?.label ?? b, [view]);
  const csv = useCallback(() => {
    const rows: (string | number | null)[][] = [["peptide", "sequence", "start", "end", "labeling_time", "delta", "unit", "p_value", "significant", "class"]];
    for (const p of view.peptides) {
      if (vis && !vis.has(p.id)) continue;
      const x = pick(c.results[p.id], bin);
      if (x) rows.push([p.id, p.seq, resNo(p.start), resNo(p.end), tLabel(x[0]), scaled(x, p, units), units === "da" ? "Da" : "% of N_ex", x[2], x[3] ? "true" : "false", c.classes[p.id] ?? "not tested"]);
    }
    return rows;
  }, [view, c, bin, units, resNo, tLabel, vis]);
  const data = useMemo<Partial<Plotly.Data>[]>(() => {
    const segs: { p: Peptide; d: number; sig: boolean; time: string }[] = [];
    for (const p of view.peptides) {
      if (vis && !vis.has(p.id)) continue;
      const x = pick(c.results[p.id], bin);
      if (x) segs.push({ p, d: scaled(x, p, units), sig: x[3], time: tLabel(x[0]) });
    }
    return SIGN_GROUPS.map((g) => {
      const ss = segs.filter((s) => g.test(s.sig, s.d) && Number.isFinite(s.d));
      return {
        type: "scatter", mode: "lines", name: g.name,
        x: ss.flatMap((s) => [resNo(s.p.start), resNo(s.p.end), null]), y: ss.flatMap((s) => [s.d, s.d, null]),
        line: { color: g.color, width: g.sig ? 3 : 2 },
        customdata: ss.flatMap((s) => [s.p.id, s.p.id, null]), text: ss.flatMap((s) => [`${s.p.seq} · ${s.time}`, `${s.p.seq} · ${s.time}`, ""]),
        hovertemplate: `%{text}<br>ΔD %{y:.2f} ${units === "da" ? "Da" : "%"}<extra>${g.name}</extra>`,
      } as Partial<Plotly.Data>;
    });
  }, [view, c, bin, units, resNo, tLabel, vis]);
  const lines = useMemo(() => (units === "da"
    ? [crit.test === "hybrid" ? c.limit : null, crit.min_abs_da]
    : [crit.min_abs_pct]).filter((x): x is number => x != null), [units, crit, c]);
  const [all, setAll] = useState(false);
  const robust = useMemo(() => robustRange(data.flatMap((t) => (((t as { y?: unknown }).y ?? []) as (number | null)[]).filter((v): v is number => v != null)), lines), [data, lines]);
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    xaxis: { title: { text: `residue (${view.numbering.label})` } },
    yaxis: { title: { text: `ΔD (${units === "da" ? "Da" : "% of theoretical max"}, uncorrected)` }, zeroline: true, ...(robust.range && !all ? { range: robust.range } : {}) },
    shapes: lines.flatMap((y) => [-y, y]).map((y) => ({ type: "line", xref: "paper", x0: 0, x1: 1, y0: y, y1: y, line: { color: "#663be4", width: 1, dash: "dash" } })),
    margin: { l: 52, r: 12, t: 8, b: 80 },
  }), [view, units, lines, robust, all]);
  return (
    <Card title="Woods plot" prov="plot:woods" csv={csv} hint="Click a segment to show that peptide's uptake."
      caption={<>Each segment is one peptide at {binLabel}, placed along the sequence; its height is the uptake difference, {label(comp.b)} minus {label(comp.a)}. Blue: significantly lower uptake in {label(comp.b)} (protected); red: significantly higher (deprotected); grey: not significant. Dashed lines are the thresholds in these units. With "largest |ΔD|", each segment can come from a different time; hover to see it.</>}
      controls={<UnitToggle units={units} setUnits={setUnits} />}>
      <Plot data={data} layout={layout} height={300} onClick={(e) => {
        const id = e.points[0]?.customdata;
        if (typeof id === "string") onSelect(id);
      }} />
      <ShowAll outside={robust.outside / 2} all={all} setAll={setAll} what="peptides" />
    </Card>
  );
}

function UnitToggle({ units, setUnits }: { units: Units; setUnits: (u: Units) => void }) {
  return (
    <span className="inline-flex overflow-hidden rounded border border-line-strong text-[12.5px]" role="group" aria-label="Units">
      {(["da", "pct"] as Units[]).map((u) => (
        <button key={u} type="button" onClick={() => setUnits(u)} aria-pressed={units === u} className={`px-1.5 py-0.5 ${units === u ? "bg-accent-soft text-accent" : "text-ink-secondary hover:bg-surface-muted"}`}>
          {u === "da" ? "Da" : "%"}
        </button>
      ))}
    </span>
  );
}

function VolcanoPlot({ view, comp, c, bin, onSelect, label, crit, vis }: PlotProps & { bin: string; onSelect: (id: string) => void; crit: Criteria }) {
  const binLabel = useMemo(() => new Map(view.time_bins.map((b) => [b.id, b.label])), [view]);
  const pep = useMemo(() => new Map(view.peptides.map((p) => [p.id, p])), [view]);
  const data = useMemo<Partial<Plotly.Data>[]>(() => {
    const pts = Object.entries(c.results).filter(([pid]) => !vis || vis.has(pid)).flatMap(([pid, rs]) => rs.filter((r) => r[2] != null && r[2] > 0 && (bin === "max" || r[0] === bin)).map((r) => ({ pid, r })));
    return SIGN_GROUPS.map((g) => {
      const ps = pts.filter((x) => g.test(x.r[3], x.r[1]));
      return {
        type: "scatter", mode: "markers", name: g.name,
        x: ps.map((x) => x.r[1]), y: ps.map((x) => -Math.log10(x.r[2]!)),
        marker: { color: g.color, size: 5, opacity: g.sig ? 0.85 : 0.6 },
        customdata: ps.map((x) => x.pid), text: ps.map((x) => `${pep.get(x.pid)?.seq} · ${binLabel.get(x.r[0])}`),
        hovertemplate: "%{text}<br>ΔD %{x:.2f} Da<br>−log10 p %{y:.1f}<extra></extra>",
      } as Partial<Plotly.Data>;
    });
  }, [c, pep, binLabel, bin, vis]);
  const vlines = useMemo(() => [crit.test === "hybrid" ? c.limit : null, crit.min_abs_da].filter((x): x is number => x != null), [crit, c]);
  const [all, setAll] = useState(false);
  const robust = useMemo(() => robustRange(data.flatMap((t) => ((t as { x?: unknown }).x ?? []) as number[]), vlines), [data, vlines]);
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    xaxis: { title: { text: "ΔD (Da)" }, ...(robust.range && !all ? { range: robust.range } : {}) },
    yaxis: { title: { text: "−log10 p" } },
    shapes: [
      ...vlines.flatMap((x) => [-x, x]).map((x) => ({ type: "line" as const, xref: "x" as const, yref: "paper" as const, x0: x, x1: x, y0: 0, y1: 1, line: { color: "#663be4", width: 1, dash: "dash" as const } })),
      { type: "line", xref: "paper", yref: "y", x0: 0, x1: 1, y0: -Math.log10(crit.alpha), y1: -Math.log10(crit.alpha), line: { color: "#663be4", width: 1, dash: "dash" } },
    ],
    margin: { l: 52, r: 12, t: 8, b: 80 },
  }), [crit, vlines, robust, all]);
  return (
    <Card title="Volcano plot" prov="plot:volcano" csv={() => plotCsv(data, layout)} hint="Click a point to show that peptide's uptake."
      caption={<>One point per peptide and time ({bin === "max" ? "all times" : "the selected time"}); ΔD is {label(comp.b)} minus {label(comp.a)}. Blue: significant and lower uptake in {label(comp.b)}; red: significant and higher; grey: not significant. Points beyond the dashed lines pass the p and ΔD thresholds; a %D threshold, if set, also applies.</>}>
      <Plot data={data} layout={layout} height={300} onClick={(e) => {
        const id = e.points[0]?.customdata;
        if (typeof id === "string") onSelect(id);
      }} />
      <ShowAll outside={robust.outside} all={all} setAll={setAll} what="points" />
    </Card>
  );
}

function DeltaChiclet({ view, c, bins, units, onSelect, vis }: PlotProps & { bins: PeptideView["time_bins"]; units: Units; onSelect: (id: string) => void }) {
  const pepMap = useMemo(() => new Map(view.peptides.map((p) => [p.id, p])), [view]);
  const peps = useMemo(() => view.peptides.filter((p) => c.results[p.id] && (!vis || vis.has(p.id))).sort((a, b) => a.start - b.start || a.end - b.end), [view, c, vis]);
  const z = useMemo(() => peps.map((p) => bins.map((b) => {
    const x = c.results[p.id].find((r) => r[0] === b.id);
    return x ? scaled(x, pepMap.get(p.id), units) : null;
  })), [peps, bins, c, units, pepMap]);
  // color scale over the central 98% of |ΔD|, so a few extreme values do not wash out the rest
  const lim = useMemo(() => {
    const a = z.flat().filter((v): v is number => v != null && Number.isFinite(v)).map(Math.abs).sort((x, y) => x - y);
    return Math.max(units === "da" ? 0.5 : 5, a.length ? a[Math.round(0.98 * (a.length - 1))] : 0);
  }, [z, units]);
  const data = useMemo<Partial<Plotly.Data>[]>(() => [{
    type: "heatmap", x: bins.map((b) => b.label), y: peps.map((p) => p.id), z,
    customdata: peps.map((p) => bins.map(() => p.id)) as unknown as Plotly.Datum[][],
    text: peps.map((p) => bins.map((b) => {
      const r = c.results[p.id].find((x) => x[0] === b.id);
      return `${p.seq}${r?.[3] ? " · significant" : ""}`;
    })) as unknown as string[],
    zmin: -lim, zmax: lim, colorscale: [[0, "#2166ac"], [0.5, "#f7f7f7"], [1, "#b2182b"]],
    colorbar: { title: units === "da" ? "ΔD (Da, uncorrected)" : "Δ%D (uncorrected)", titleside: "right", thickness: 10 }, xgap: 1, ygap: 0,
    hovertemplate: "%{text}<br>%{x}<br>ΔD %{z:.2f}<extra></extra>",
  }], [peps, bins, c, z, lim, units]);
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    xaxis: { title: { text: "labeling time" }, type: "category" }, yaxis: { visible: false, autorange: "reversed" },
    margin: { l: 12, r: 12, t: 8, b: 60 },
  }), []);
  return (
    <Card title="ΔD per peptide and time" prov="plot:chiclet" csv={() => plotCsv(data, layout)} hint="Click a cell to show that peptide's uptake. Blue: lower uptake in the second state; red: higher."
      caption={<>{peps.length} tested peptides (rows, by start residue) at each labeling time (columns). Blue: lower uptake in the second state; red: higher. Blank cells were not tested. The color scale covers the central 98% of values; larger values show at full color.</>}>
      <Plot data={data} layout={layout} height={Math.min(1000, Math.max(340, 100 + 2.5 * peps.length))} onClick={(e) => {
        const id = e.points[0]?.customdata;
        if (typeof id === "string") onSelect(id);
      }} />
    </Card>
  );
}

function ReproPlot({ view, color, label }: { view: PeptideView; color: Map<string, string>; label: (id: string) => string }) {
  const data = useMemo<Partial<Plotly.Data>[]>(() => view.states.map((s) => {
    const sds: number[] = [];
    for (const rows of Object.values(view.uptake[s.id] ?? {})) {
      const byBin = new Map<string, number[]>();
      for (const r of rows) if (r[0] !== "t0" && r[0] !== "fd") byBin.set(r[0], [...(byBin.get(r[0]) ?? []), r[3]]);
      for (const v of byBin.values()) {
        if (v.length < 2) continue;
        const m = v.reduce((a, b) => a + b, 0) / v.length;
        sds.push(Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)));
      }
    }
    return { type: "histogram", name: `${label(s.id)} (median ${fmt(view.reproducibility[s.id].median_sd_da)} Da)`, x: sds, opacity: 0.55,
      marker: { color: color.get(s.id) }, xbins: { start: 0, end: 1, size: 0.02 } } as Partial<Plotly.Data>;
  }), [view, color, label]);
  const layout = useMemo<Partial<Plotly.Layout>>(() => ({
    barmode: "overlay", xaxis: { title: { text: "replicate SD per peptide and time (Da)" }, range: [0, 0.8] },
    yaxis: { title: { text: "count" } }, margin: { l: 52, r: 12, t: 8, b: 80 }, legend: { orientation: "h", y: -0.3, x: 0, font: { size: 12.5 } },
  }), []);
  return (
    <Card title="Replicate spread" prov="plot:repro" csv={() => plotCsv(data, layout)} hint="How far apart repeated measurements of the same peptide, state and time are. Smaller is more precise."
      caption={<>How much replicates of the same peptide, state and time differ. Replicates per state: {view.states.map((s) => `${label(s.id)} ${s.replicates.join(", ")}`).join("; ")}. Measured uptake, charge states merged.</>}>
      <Plot data={data} layout={layout} height={300} />
    </Card>
  );
}

function PeptidePanel({ view, pep, resNo, label, comp, c }: { view: PeptideView; pep: Peptide | null; resNo: (p: number) => number; label: (id: string) => string; comp: Comparison; c: Computed }) {
  const authors = pep && comp.authors?.[pep.id];
  return (
    <section className="grid gap-3 rounded-lg border border-line bg-white p-3 text-[13px] lg:grid-cols-2">
      <div className="flex flex-col gap-1">
        <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">Peptide identification <Info wide>{view.identification_protocol}</Info></h3>
        <p className="text-ink-secondary">{view.peptides.length} peptides. Construct: {view.construct.note.replace(/\.$/, "")}.</p>
        <SourceLine id="plot:peptide_map" />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-[13px] font-semibold text-ink">{pep ? `Selected peptide ${pep.seq}` : "Selected peptide"}</h3>
        {pep ? (
          <dl className="grid grid-cols-[170px_minmax(0,1fr)] gap-x-2 gap-y-1">
            <dt className="text-ink-muted">Residues ({view.numbering.label})</dt><dd>{resNo(pep.start)}–{resNo(pep.end)} (construct {pep.start}–{pep.end})</dd>
            <dt className="text-ink-muted">Theoretical maximum</dt><dd>{pep.n_ex} amides (length {pep.seq.length} − {pep.n_term_excluded ?? 2} N-terminal − {pep.n_pro ?? pep.seq.slice(2).split("P").length - 1} prolines){pep.max_reported != null && pep.max_reported !== pep.n_ex ? `; ${pep.max_reported} in the source file` : ""}</dd>
            <dt className="text-ink-muted">Fully deuterated control</dt><dd>{view.states.map((s) => `${label(s.id)}: ${view.fd[s.id]?.[pep.id] != null ? fmt(view.fd[s.id][pep.id]) + " Da" : "none"}`).join(" · ")}</dd>
            <dt className="text-ink-muted">Charge states merged</dt><dd>{pep.charges.join(", ")}</dd>
            {pep.conf != null && <><dt className="text-ink-muted">Score (max)</dt><dd>{pep.conf}</dd></>}
            {pep.rt_min != null && <><dt className="text-ink-muted">Retention time</dt><dd>{pep.rt_min} min</dd></>}
            <dt className="text-ink-muted">Class here</dt><dd>{c.classes[pep.id] ?? "not tested"}</dd>
            {authors && <><dt className="text-ink-muted">Authors' calls (copied)</dt><dd>{authors.map(([b, s]) => `${view.time_bins.find((x) => x.id === b)?.label}: ${s ? "significant" : "not significant"}`).join(" · ")}</dd></>}
          </dl>
        ) : <p className="text-ink-muted">Select a peptide in any plot.</p>}
        {view.time_bins.some((b) => b.n_times > 1) && (
          <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-ink-muted">
            Labeling times are grouped ({fmtTime(view.time_bins[1]?.t_s ?? 0)}, …)
            <Info>The deposited times come from instrument logs and differ slightly between replicates. Times within {String(((view.parameters.time_bins as { relative_tolerance: number }).relative_tolerance ?? 0) * 100)}% of each other are shown as one labeling time; the actual times are kept in the data.</Info>
          </p>
        )}
      </div>
    </section>
  );
}

/** a labeled control: htmlFor names the control the label describes (screen readers announce it) */
function Field({ label, info, htmlFor, children }: { label: string; info?: React.ReactNode; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
        <label htmlFor={htmlFor}>{label}</label>
        {info && <Info wide label={`About ${label.toLowerCase()}`}>{info}</Info>}
      </span>
      {children}
    </div>
  );
}

function NumberField({ label, value, step, onChange }: { label: string; value: number | null; step: number; onChange: (v: number | null) => void }) {
  return (
    <label className="flex items-center gap-1 text-[12.5px] text-ink-muted">
      <span className="whitespace-nowrap">{label}</span>
      <input type="number" step={step} min={0} value={value ?? ""} placeholder="off"
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className="w-full min-w-0 rounded border border-line-strong bg-white px-1 py-0.5 text-[12.5px] text-ink" />
    </label>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="inline-flex flex-wrap items-center gap-1 text-[12.5px] leading-snug text-ink-muted">{children}</p>;
}
