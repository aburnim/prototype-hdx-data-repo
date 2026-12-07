// PyMOL script (.pml) for the structure view of the Explore tab. Mol* cannot write PyMOL
// sessions, so the script rebuilds the view in PyMOL: it loads the reference structure the site
// uses, applies the residue colors shown, and stores ΔD per amide in the B-factor column.
// A session is made from the script with: pymol -cq <file>.pml -d "save <file>.pse"

export interface PymolInput {
  /** PDB ID and the URL of the exact file the site shows */
  pdb: string;
  cifUrl: string;
  sha256: string | null;
  /** lines describing the view (entry, comparison, time, test, projection, coloring, link) */
  header: string[];
  /** "chain|auth_seq_id|ins" -> 0xRRGGBB, as painted in the viewer */
  colors: Map<string, number>;
  /** fallback color per chain (other chains of a complex) */
  chainColors: Map<string, number>;
  missingColor: number;
  /** "chain|auth_seq_id|ins" -> ΔD per amide (Da); residues without a value are absent */
  values: Map<string, number>;
  /** chains drawn; null draws every chain */
  shownChains: string[] | null;
}

const rgb = (c: number) => `[${[(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => (v / 255).toFixed(3)).join(", ")}]`;

/** PyMOL resi list: consecutive numbers as ranges (12-20+25); insertion codes appended (100A) */
function resiList(keys: { seq: number; ins: string }[]): string {
  const plain = [...new Set(keys.filter((k) => !k.ins).map((k) => k.seq))].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < plain.length; i++) {
    let j = i;
    while (j + 1 < plain.length && plain[j + 1] === plain[j] + 1) j++;
    // PyMOL reads "-5" as a range start, so negative numbers are escaped
    const n = (v: number) => (v < 0 ? `\\${v}` : String(v));
    parts.push(i === j ? n(plain[i]) : `${n(plain[i])}-${n(plain[j])}`);
    i = j;
  }
  for (const k of keys.filter((k) => k.ins)) parts.push(`${k.seq}${k.ins}`);
  return parts.join("+");
}

const split = (key: string) => {
  const [chain, seq, ins] = key.split("|");
  return { chain, seq: Number(seq), ins: ins ?? "" };
};

export function pymolScript(x: PymolInput): string {
  const obj = `hdx_${x.pdb}`;
  const shown = x.shownChains?.length ? `${obj} and chain ${x.shownChains.join("+")}` : obj;
  const out: string[] = [
    ...x.header.map((l) => `# ${l}`),
    `# Structure file: ${x.cifUrl}${x.sha256 ? ` (SHA-256 ${x.sha256})` : ""}`,
    "# B-factor: ΔD per exchangeable amide (Da), computed here. Occupancy: 1 where a value exists, 0 where none is reported.",
    "# Residues with occupancy 0 carry B = 0, which is not a measurement.",
    "# The camera orientation of the Explore tab is not transferred; the script orients on the shown chains.",
    `# Make a PyMOL session: pymol -cq <this file> -d "save ${obj}.pse"`,
    "",
    `load ${x.cifUrl}, ${obj}`,
    `hide everything, ${obj}`,
    `show cartoon, ${shown}`,
    "bg_color white",
    `set_color hdx_missing, ${rgb(x.missingColor)}`,
    `color hdx_missing, ${obj}`,
  ];
  // other chains: one named color per distinct fallback color
  const byChainColor = new Map<number, string[]>();
  for (const [ch, c] of x.chainColors) byChainColor.set(c, [...(byChainColor.get(c) ?? []), ch]);
  [...byChainColor].forEach(([c, chains], i) => {
    out.push(`set_color hdx_chain${i}, ${rgb(c)}`, `color hdx_chain${i}, ${obj} and chain ${chains.join("+")}`);
  });
  // residues: one named color per distinct color, grouped by chain
  const byColor = new Map<number, Map<string, { seq: number; ins: string }[]>>();
  for (const [key, c] of x.colors) {
    const k = split(key);
    const chains = byColor.get(c) ?? new Map();
    chains.set(k.chain, [...(chains.get(k.chain) ?? []), k]);
    byColor.set(c, chains);
  }
  [...byColor].forEach(([c, chains], i) => {
    out.push(`set_color hdx_c${i}, ${rgb(c)}`);
    for (const [ch, keys] of chains) out.push(`color hdx_c${i}, ${obj} and chain ${ch} and resi ${resiList(keys)}`);
  });
  // values into B-factor and occupancy, from one table
  const vals = [...x.values].map(([key, v]) => {
    const k = split(key);
    return `(${JSON.stringify(k.chain)}, ${JSON.stringify(`${k.seq}${k.ins}`)}): ${v.toFixed(4)}`;
  });
  out.push(
    "python",
    `hdx_values = {${vals.join(", ")}}`,
    `cmd.alter("${obj}", "b = hdx_values.get((chain, resi), 0.0)", space={"hdx_values": hdx_values})`,
    `cmd.alter("${obj}", "q = 1.0 if (chain, resi) in hdx_values else 0.0", space={"hdx_values": hdx_values})`,
    "python end",
    `orient ${shown}`,
    "",
  );
  return out.join("\n");
}

/** save text as a file in the browser */
export function downloadText(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}
