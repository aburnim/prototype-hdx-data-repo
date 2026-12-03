// Scientific color scales. Ramps are hetstar's (components/compare/metrics.ts), so a
// reader moving between the two viewers reads colors the same way.

/** hetstar SEQUENTIAL_RAMP: light (low) to deep red (high). Used for ΔG and protection. */
export const STABILITY_RAMP = [0xf0f0f0, 0xfdae61, 0xd7191c];
/** hetstar DIVERGING_BWR: blue (protected, 0) to red (exchanged, 1). HDX convention. */
export const DEUTERATION_RAMP = [0x2166ac, 0xf7f7f7, 0xb2182b];
/** hetstar's missing-value grey (density.ts METRIC_MISSING_COLOR). */
export const MISSING_COLOR = 0xcfd8dc;

/** CSS gradient of a ramp, for legends */
export function rampGradient(stops: number[]): string {
  const css = stops.map((c, i) => `#${c.toString(16).padStart(6, "0")} ${(100 * i) / (stops.length - 1)}%`);
  return `linear-gradient(to right, ${css.join(", ")})`;
}

/** Differential class colors, chosen for at least 3:1 contrast against white (WCAG 1.4.11)
 * and for differences in lightness as well as hue (blue dark, red lighter, purple darkest,
 * grey mid). "not tested" is never a flat fill: it is hatched (CSS) or dashed (plots), so it
 * reads apart from "no significant difference" without color. Shared by every view. */
export const CLASS_HEX = {
  protected: "#2166ac",
  deprotected: "#d6604d",
  mixed: "#542788",
  "no significant difference": "#8c919e",
  "not tested": "#5f6470",
} as const;
/** CSS background for "not tested" swatches and lane cells: diagonal hatch on a light fill */
export const NOT_TESTED_CSS = "repeating-linear-gradient(135deg, #5f6470 0 1.5px, #e4e7ee 1.5px 4px)";
/** fill for "not tested" where a pattern is impossible (Plotly heatmaps) */
export const NOT_TESTED_FILL = "#c9ced8";
/** Authors' protection-factor lanes: their own diverging ramp (brown to teal), so they are
 * not read as ΔD. Teal = positive. */
export const PF_RAMP = [0x8c510a, 0xf5f5f5, 0x01665e];
