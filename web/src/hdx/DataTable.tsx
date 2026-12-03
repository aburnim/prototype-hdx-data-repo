import { type ReactNode, useMemo, useState } from "react";

// One table for the whole site: click a header to sort, type to filter, and click facet
// chips (with counts) to keep only rows with that value. Columns opt in to each feature.

export interface Col<T> {
  label: ReactNode;
  cell: (r: T) => ReactNode;
  /** enables sorting on this column */
  sort?: (r: T) => string | number | null | undefined;
  /** enables a chip filter on this column; the label shown above the table */
  facet?: { label: string; value: (r: T) => string };
  /** text matched by the filter box (defaults to the sort value) */
  text?: (r: T) => string;
  className?: string;
}

interface Props<T> {
  cols: Col<T>[];
  rows: T[];
  rowKey?: (r: T, i: number) => string;
  minWidth?: number;
  /** show the text filter (default: when there are more than 5 rows) */
  search?: boolean;
  /** what a row is called in the count line, e.g. "files" */
  noun?: string;
  onRowClick?: (r: T) => void;
  caption?: ReactNode;
  tableClass?: string;
  headClass?: string;
  cellClass?: string;
  rowClass?: string;
}

const CHIP = "rounded-full border px-2 py-0.5 text-[12.5px] transition-colors";

export default function DataTable<T>({
  cols, rows, rowKey, minWidth = 560, search, noun = "rows", onRowClick, caption,
  tableClass = "text-[13px]", headClass = "bg-surface-muted text-[12px] uppercase tracking-wide text-ink-muted",
  cellClass = "px-3 py-2", rowClass = "",
}: Props<T>) {
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Record<number, string | null>>({});
  const showSearch = search ?? rows.length > 5;

  const facets = useMemo(() => cols.flatMap((c, i) => {
    if (!c.facet) return [];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const v = c.facet.value(r);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return counts.size > 1 ? [{ i, label: c.facet.label, counts: [...counts.entries()].sort((a, b) => b[1] - a[1]) }] : [];
  }), [cols, rows]);

  const shown = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    let out = rows.filter((r) => {
      for (const [i, v] of Object.entries(picked)) if (v != null && cols[+i].facet!.value(r) !== v) return false;
      if (!terms.length) return true;
      const hay = cols.map((c) => (c.text ? c.text(r) : String(c.sort?.(r) ?? ""))).join(" ").toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    if (sort) {
      const key = cols[sort.i].sort!;
      out = [...out].sort((a, b) => {
        const x = key(a), y = key(b);
        if (x == null || x === "") return 1;
        if (y == null || y === "") return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
      });
    }
    return out;
  }, [rows, cols, query, picked, sort]);

  const filtered = shown.length !== rows.length;
  return (
    <div className="flex flex-col gap-2">
      {(showSearch || facets.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {showSearch && (
            <input
              type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Filter ${noun}…`}
              aria-label={`Filter ${noun}`}
              className="h-8 w-56 rounded border border-line-strong bg-white px-2 text-[13px] placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          )}
          {facets.map((f) => (
            <div key={f.i} className="flex flex-wrap items-center gap-1.5" role="group" aria-label={f.label}>
              <span className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">{f.label}</span>
              {f.counts.map(([v, n]) => {
                const on = picked[f.i] === v;
                return (
                  <button key={v} type="button" aria-pressed={on}
                    onClick={() => setPicked((p) => ({ ...p, [f.i]: on ? null : v }))}
                    className={`${CHIP} ${on ? "border-accent bg-accent-soft text-accent" : "border-line-strong bg-white text-ink-secondary hover:border-accent"}`}>
                    {v} <span className="tabular-nums opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {(filtered || query) && (
            <span className="text-[12.5px] text-ink-muted">
              {shown.length} of {rows.length} {noun}
              {" · "}
              <button type="button" className="text-accent underline" onClick={() => { setQuery(""); setPicked({}); }}>clear</button>
            </span>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className={`w-full text-left ${tableClass}`} style={{ minWidth }}>
          {caption}
          <thead className={headClass}>
            <tr>
              {cols.map((c, i) => {
                const on = sort?.i === i;
                return (
                  <th key={i} scope="col" aria-sort={on ? (sort!.dir === 1 ? "ascending" : "descending") : undefined} className={`${cellClass} font-semibold ${c.className ?? ""}`}>
                    {c.sort ? (
                      <button type="button" title="Sort by this column"
                        onClick={() => setSort(on ? (sort!.dir === 1 ? { i, dir: -1 } : null) : { i, dir: 1 })}
                        className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-accent ${on ? "text-accent" : ""}`}>
                        {c.label}
                        <span aria-hidden="true" className={on ? "" : "opacity-40"}>{on ? (sort!.dir === 1 ? "↑" : "↓") : "↕"}</span>
                      </button>
                    ) : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey ? rowKey(r, i) : i} onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`border-t border-line align-top ${onRowClick ? "cursor-pointer hover:bg-accent-soft/50" : ""} ${rowClass}`}>
                {cols.map((c, j) => <td key={j} className={`${cellClass} ${c.className ?? ""}`}>{c.cell(r)}</td>)}
              </tr>
            ))}
            {!shown.length && (
              <tr className="border-t border-line">
                <td colSpan={cols.length} className={`${cellClass} text-ink-muted`}>No {noun} match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
