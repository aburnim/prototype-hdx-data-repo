// Differential analysis in the browser, so readers can change the test, thresholds, time
// and projection method. The defaults reproduce the stored comparison (pipeline
// build_peptide.py / build_registered.py: test_cell, classify, project).

import type { Comparison, Criteria, DiffClass, PeptideView } from "./types";

// --- Student t distribution ------------------------------------------------------------

function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const k of c) s += k / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}

function betacf(a: number, b: number, x: number): number {
  const EPS = 3e-14;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-300) d = 1e-300;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** regularized incomplete beta I_x(a, b) */
function ibeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** two-sided p for Student's t with df degrees of freedom */
export function tTwoSided(t: number, df: number): number {
  return ibeta(df / (df + t * t), df / 2, 0.5);
}

/** t such that the two-sided p equals alpha */
export function tCritical(alpha: number, df: number): number {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tTwoSided(mid, df) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const variance = (v: number[]) => {
  const m = mean(v);
  return v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1);
};

/** p of b vs a: Student (equal variance) or Welch */
export function ttest(a: number[], b: number[], equalVar: boolean): number | null {
  const va = variance(a);
  const vb = variance(b);
  if (va + vb === 0) return null;
  const na = a.length;
  const nb = b.length;
  const d = mean(b) - mean(a);
  if (equalVar) {
    const sp = ((na - 1) * va + (nb - 1) * vb) / (na + nb - 2);
    return tTwoSided(d / Math.sqrt(sp * (1 / na + 1 / nb)), na + nb - 2);
  }
  const se2 = va / na + vb / nb;
  const df = se2 ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
  return tTwoSided(d / Math.sqrt(se2), df);
}

// --- comparison -------------------------------------------------------------------------

export type Cell = [string, number, number | null, boolean];

export interface Computed {
  results: Record<string, Cell[]>;
  classes: Record<string, DiffClass>;
  counts: Record<DiffClass, number>;
  limit: number | null;
  n: number;
}

export const CLASSES: DiffClass[] = ["protected", "deprotected", "mixed", "no significant difference", "not tested"];

/** replicate values at one time; only the comparison's replicate ids (same-day pairs where declared) */
function values(view: PeptideView, state: string, pid: string, bin: string, reps: Set<number>): number[] {
  return (view.uptake[state]?.[pid] ?? []).filter((r) => r[0] === bin && reps.has(r[1])).map((r) => r[3]);
}

export function sameCriteria(a: Criteria, b: Criteria): boolean {
  return a.test === b.test && a.alpha === b.alpha && a.min_abs_da === b.min_abs_da && a.min_abs_pct === b.min_abs_pct;
}

export function compute(view: PeptideView, comp: Comparison, crit: Criteria): Computed {
  // the stored comparison already holds the default criteria's results
  if (sameCriteria(crit, comp.criteria)) {
    return { results: comp.results, classes: comp.classes, counts: comp.counts, limit: comp.limit_da, n: comp.n };
  }
  const bins = view.time_bins.filter((b) => b.id !== "t0" && b.id !== "fd").map((b) => b.id);
  const reps = new Set(comp.replicates);
  const n = comp.replicates.length;
  const cells: [string, string, number[], number[]][] = [];
  const sq: number[] = [];
  for (const p of view.peptides) {
    for (const b of bins) {
      const a = values(view, comp.a, p.id, b, reps);
      const c = values(view, comp.b, p.id, b, reps);
      if (a.length >= 2 && c.length >= 2) {
        cells.push([p.id, b, a, c]);
        sq.push(variance(a), variance(c));
      }
    }
  }
  const sPooled = sq.length ? Math.sqrt(mean(sq)) : null;
  const limit = sPooled && n >= 2 ? tCritical(crit.alpha, 2 * n - 2) * sPooled * Math.sqrt(2 / n) : null;
  const nex = new Map(view.peptides.map((p) => [p.id, p.n_ex]));
  const results: Record<string, Cell[]> = {};
  for (const [pid, b, a, c] of cells) {
    const d = mean(c) - mean(a);
    const p = ttest(a, c, crit.test === "student");
    let ok = p != null && p < crit.alpha;
    if (crit.test === "hybrid") ok = ok && limit != null && Math.abs(d) > limit;
    if (crit.min_abs_da != null) ok = ok && Math.abs(d) >= crit.min_abs_da;
    const ne = nex.get(pid) ?? 0;
    if (crit.min_abs_pct != null) ok = ok && ne > 0 && (Math.abs(d) / ne) * 100 >= crit.min_abs_pct;
    (results[pid] ??= []).push([b, d, p, ok]);
  }
  const classes: Record<string, DiffClass> = {};
  for (const p of view.peptides) classes[p.id] = classify(results[p.id] ?? []);
  const counts = Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<DiffClass, number>;
  for (const c of Object.values(classes)) counts[c]++;
  return { results, classes, counts, limit, n };
}

export function classify(rs: Cell[]): DiffClass {
  if (!rs.length) return "not tested";
  const neg = rs.some((x) => x[3] && x[1] < 0);
  const pos = rs.some((x) => x[3] && x[1] > 0);
  return neg && pos ? "mixed" : neg ? "protected" : pos ? "deprotected" : "no significant difference";
}

/** the cell a plot shows for a peptide: the chosen time, or the time of largest |ΔD| */
export function pick(rs: Cell[] | undefined, bin: string): Cell | undefined {
  if (!rs?.length) return undefined;
  if (bin === "max") return rs.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a));
  return rs.find((x) => x[0] === bin);
}

// --- residue projection -----------------------------------------------------------------

export type Projection = "weighted" | "shortest" | "significant";

export const PROJECTIONS: { id: Projection; label: string; hint: string }[] = [
  { id: "weighted", label: "Average of overlapping peptides", hint: "Each residue takes the classes of all tested peptides covering it; the value is their ΔD per amide, averaged with weight 1/length." },
  { id: "shortest", label: "Shortest peptide", hint: "Each residue takes the shortest tested peptide covering it (highest resolution)." },
  { id: "significant", label: "Most significant peptide", hint: "Each residue takes the covering peptide with the lowest p value (conservative for 'is anything happening here')." },
];

export interface ResidueValue {
  class: DiffClass;
  /** ΔD per exchangeable amide (Da) */
  value: number | null;
  n: number;
  peptide: string;
}

const N_FAST = 2;

export function project(view: PeptideView, c: Computed, bin: string, method: Projection): Map<number, ResidueValue> {
  const out = new Map<number, ResidueValue>();
  const tested = view.peptides.filter((p) => c.results[p.id]?.length);
  const len = view.construct.sequence.length;
  for (let pos = 1; pos <= len; pos++) {
    const cov = tested.filter((p) => p.start + N_FAST <= pos && pos <= p.end && pick(c.results[p.id], bin));
    if (!cov.length) continue;
    const classOf = (pid: string): DiffClass => {
      if (bin === "max") return c.classes[pid];
      const x = pick(c.results[pid], bin)!;
      return x[3] ? (x[1] < 0 ? "protected" : "deprotected") : "no significant difference";
    };
    if (method === "weighted") {
      const set = new Set(cov.map((p) => classOf(p.id)));
      const sig = [...set].filter((x) => x !== "no significant difference" && x !== "not tested");
      const cls: DiffClass = !sig.length ? "no significant difference" : sig.length === 1 && sig[0] !== "mixed" ? sig[0] : "mixed";
      let num = 0;
      let den = 0;
      for (const p of cov) {
        if (p.n_ex <= 0) continue;
        const w = 1 / p.seq.length;
        num += (w * pick(c.results[p.id], bin)![1]) / p.n_ex;
        den += w;
      }
      out.set(pos, { class: cls, value: den ? num / den : null, n: cov.length, peptide: cov.map((p) => p.id).join(",") });
    } else {
      const best = method === "shortest"
        ? cov.reduce((a, b) => (b.seq.length < a.seq.length ? b : a))
        : cov.reduce((a, b) => ((pick(c.results[b.id], bin)![2] ?? 1) < (pick(c.results[a.id], bin)![2] ?? 1) ? b : a));
      const x = pick(c.results[best.id], bin)!;
      out.set(pos, { class: classOf(best.id), value: best.n_ex > 0 ? x[1] / best.n_ex : null, n: cov.length, peptide: best.id });
    }
  }
  return out;
}

/** peptides with data in both states at the chosen time (any time for "max") */
export function coverageAt(view: PeptideView, comp: Comparison, bin: string): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of view.peptides) {
    const has = (s: string) => (view.uptake[s]?.[p.id] ?? []).some((r) => r[0] !== "t0" && r[0] !== "fd" && (bin === "max" || r[0] === bin));
    if (!has(comp.a) || !has(comp.b)) continue;
    for (let i = p.start; i <= p.end; i++) m.set(i, (m.get(i) ?? 0) + 1);
  }
  return m;
}
