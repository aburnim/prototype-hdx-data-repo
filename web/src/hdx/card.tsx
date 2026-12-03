import { createContext, type ReactNode, useContext } from "react";

import { Info } from "./info";
import { type Csv, SourceLine } from "./provenance-card";

// A titled plot panel. A visible one-line hint says how to use the figure; the fuller
// explanation is behind the (i) icon. Every panel ends with the same line, "Access this data
// (source: …)", which opens the provenance card and, when the panel passes csv, a download of
// the plotted values with the settings they were drawn with (CsvSettings).

/** settings appended as columns to every CSV a figure exports (comparison, time, test, …) */
export const CsvSettings = createContext<Record<string, string | number | null>>({});

export function Card({
  title,
  prov,
  children,
  caption,
  controls,
  csv,
  hint,
}: {
  title: string;
  /** derivation id: where the plotted values come from */
  prov: string;
  children: ReactNode;
  caption?: ReactNode;
  controls?: ReactNode;
  /** the plotted values as CSV rows (header first) */
  csv?: Csv;
  /** one visible line on how to use the figure */
  hint?: string;
}) {
  const settings = useContext(CsvSettings);
  const keys = Object.keys(settings);
  const withSettings: Csv | undefined = csv && (() => {
    const rows = csv();
    if (!keys.length || !rows.length) return rows;
    return [[...rows[0], ...keys], ...rows.slice(1).map((r) => [...r, ...keys.map((k) => settings[k])])];
  });
  return (
    <section className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-white p-3" aria-label={title}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          {title}
          {caption && <Info wide label={`About the ${title.toLowerCase()} figure`}>{caption}</Info>}
        </h3>
        {controls}
      </header>
      {hint && <p className="text-[13px] text-ink-secondary">{hint}</p>}
      {children}
      <SourceLine id={prov} csv={withSettings} name={title} />
    </section>
  );
}
