import { useEffect, useRef } from "react";
import Plotly from "plotly.js-dist-min";

// A thin Plotly host: react() on every data/layout change, events re-bound through refs so
// handler identity never forces a redraw. Shared look: Plex fonts, light grid, no logo.

const BASE_LAYOUT: Partial<Plotly.Layout> = {
  font: { family: '"IBM Plex Sans", system-ui, sans-serif', size: 13, color: "#3d414f" },
  margin: { l: 52, r: 12, t: 8, b: 40 },
  paper_bgcolor: "rgba(0,0,0,0)",
  plot_bgcolor: "rgba(0,0,0,0)",
  hoverlabel: { font: { family: '"IBM Plex Mono", monospace', size: 12 } },
  legend: { orientation: "h", y: -0.22, x: 0, font: { size: 12.5 } },
};

type PointHandler = (e: Plotly.PlotMouseEvent) => void;

type Cell = string | number | null;
const title = (a: unknown, fallback: string): string => {
  const t = (a as { title?: { text?: string } | string } | undefined)?.title;
  return (typeof t === "string" ? t : t?.text) || fallback;
};

/** The values a figure draws, in long form (one row per point or cell), read from its Plotly
 * traces: series, x, y, z (heatmaps), hover label. Gap markers (null) are skipped. */
export function plotCsv(data: Partial<Plotly.Data>[], layout?: Partial<Plotly.Layout>): Cell[][] {
  const xName = title(layout?.xaxis, "x"), yName = title(layout?.yaxis, "y");
  const rows: Cell[][] = [["series", xName, yName, "value", "label"]];
  for (const t of data as Record<string, unknown>[]) {
    const name = (t.name as string) ?? "";
    const x = (t.x as Cell[]) ?? [], y = (t.y as Cell[]) ?? [], text = t.text as Cell[] | Cell | undefined;
    const lab = (i: number) => (Array.isArray(text) ? text[i] ?? null : null);
    if (t.type === "heatmap") {
      const z = (t.z as Cell[][]) ?? [];
      z.forEach((row, i) => row.forEach((v, j) => rows.push([name, x[j] ?? j, y[i] ?? i, v, Array.isArray(text) ? ((text as unknown as Cell[][])[i]?.[j] ?? null) : null])));
    } else if (t.type === "histogram") {
      x.forEach((v) => v != null && rows.push([name, v, null, null, null]));
    } else {
      x.forEach((v, i) => (v != null || y[i] != null) && rows.push([name, v, y[i] ?? null, null, lab(i)]));
    }
  }
  return rows;
}

export default function Plot({
  data,
  layout,
  height = 280,
  onHover,
  onUnhover,
  onClick,
}: {
  data: Partial<Plotly.Data>[];
  layout?: Partial<Plotly.Layout>;
  height?: number;
  onHover?: PointHandler;
  onUnhover?: () => void;
  onClick?: PointHandler;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onHover, onUnhover, onClick });
  // the draw in progress: purging during a draw makes Plotly emit on a torn-down element
  const pending = useRef<Promise<unknown> | null>(null);
  handlers.current = { onHover, onUnhover, onClick };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const xaxis = { gridcolor: "#eaebf4", zerolinecolor: "#d5d7e4", ...(layout?.xaxis ?? {}) };
    const yaxis = { gridcolor: "#eaebf4", zerolinecolor: "#d5d7e4", ...(layout?.yaxis ?? {}) };
    pending.current = Plotly.react(el, data as Plotly.Data[], { ...BASE_LAYOUT, ...layout, xaxis, yaxis, height, autosize: true }, {
      displaylogo: false,
      responsive: true,
      modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d"],
    }).then((gd) => {
      const g = gd as Plotly.PlotlyHTMLElement & { removeAllListeners?: (ev: string) => void };
      // the component may have unmounted (and purged the plot) before the draw finished
      if (!el.isConnected || typeof g.on !== "function") return;
      g.removeAllListeners?.("plotly_hover");
      g.removeAllListeners?.("plotly_unhover");
      g.removeAllListeners?.("plotly_click");
      g.on("plotly_hover", (e) => handlers.current.onHover?.(e));
      g.on("plotly_unhover", () => handlers.current.onUnhover?.());
      g.on("plotly_click", (e) => handlers.current.onClick?.(e));
    });
  }, [data, layout, height]);

  // Purge on unmount, but only once a pending draw has finished, and only if the component
  // is still unmounted then: React StrictMode (dev) unmounts and remounts every component
  // once, and purging after that rehearsal would wipe the live plot.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const el = ref.current;
    return () => {
      mounted.current = false;
      if (!el) return;
      const purge = () => {
        if (!mounted.current) Plotly.purge(el);
      };
      if (pending.current) pending.current.then(purge, purge);
      else purge();
    };
  }, []);

  return <div ref={ref} className="w-full" style={{ height }} />;
}
