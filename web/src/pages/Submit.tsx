import { useMemo, useState } from "react";

import { useJSON } from "../hdx/data";
import { Info } from "../hdx/info";
import type { ProteinIndex } from "../hdx/types";

// Register a dataset from its archive link. The browser previews what the archive record
// already answers (PRIDE allows this; MassIVE does not allow browser requests). The full
// intake (file download, format detection, parsing) runs on the curator side:
//   python pipeline/intake.py <link>

type Archive = "PRIDE" | "MassIVE";

function resolve(link: string): { archive: Archive; acc: string } | null {
  const pxd = link.match(/\bPXD\d{6}\b/);
  if (pxd) return { archive: "PRIDE", acc: pxd[0] };
  const msv = link.match(/\bMSV\d{9}\b/);
  if (msv) return { archive: "MassIVE", acc: msv[0] };
  return null;
}

interface PrideFile { fileName: string; fileSizeBytes: number; fileCategory?: { value: string } }
interface PrideProject {
  title: string; license?: string; projectDescription?: string; sampleProcessingProtocol?: string; dataProcessingProtocol?: string;
  organisms?: { name: string }[]; instruments?: { name: string }[]; references?: { pubmedID?: number; doi?: string; referenceLine?: string }[];
}

/** file role from its name, as pipeline/intake.py does before reading file contents */
function role(f: PrideFile): string {
  const n = f.fileName.toLowerCase();
  if (/\.(raw|mzxml|mzml|wiff2?|mgf)$/.test(n) || (n.endsWith(".zip") && f.fileSizeBytes > 1e9)) return "raw";
  if (n.endsWith(".hdx")) return "HDExaminer project (proprietary)";
  if (n.endsWith(".hxms")) return "uptake (HXMS)";
  if (n.endsWith("_peptides.csv") || n.endsWith(".mzid")) return "identification";
  if (/\.(fasta|fa)$/.test(n)) return "sequence";
  if (n.endsWith(".pdf")) return "figure";
  if (/\.(xlsx|xls|csv|txt|tsv)$/.test(n)) return "processed table (format checked on intake)";
  return "other";
}

const gb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`);

export default function Submit() {
  const [link, setLink] = useState("");
  const [state, setState] = useState<{ status: "idle" | "loading" | "done" | "error"; project?: PrideProject; files?: PrideFile[]; error?: string }>({ status: "idle" });
  const { data: index } = useJSON<ProteinIndex>("index.json");
  const target = resolve(link);
  const existing = useMemo(() => {
    if (!target || !index) return [];
    const seen = new Map<string, { id: string; name: string; protein: string }>();
    for (const p of index.proteins) for (const e of p.entries) if (e.raw?.includes(target.acc) && !seen.has(e.id)) seen.set(e.id, { id: e.id, name: e.name, protein: p.uniprot });
    return [...seen.values()];
  }, [target, index]);

  const check = async () => {
    if (!target || target.archive !== "PRIDE") return;
    setState({ status: "loading" });
    try {
      const base = `https://www.ebi.ac.uk/pride/ws/archive/v3/projects/${target.acc}`;
      const [project, files] = await Promise.all([fetch(base).then((r) => r.json()), fetch(`${base}/files/all`).then((r) => r.json())]);
      setState({ status: "done", project, files });
    } catch (e) {
      setState({ status: "error", error: (e as Error).message });
    }
  };

  const command = target ? `python pipeline/intake.py ${link.trim()}` : "";
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[24px] font-semibold tracking-tight text-ink">Register a dataset</h1>
        <p className="max-w-[80ch] text-[13.5px] text-ink-secondary">
          Paste the link to an HDX-MS dataset in PRIDE or MassIVE. The registry reads the archive's description and file list, keeps raw files in
          the archive, and lists what still needs to come from the authors.
        </p>
      </header>

      <div className="flex flex-col gap-2 rounded-lg border border-line bg-white p-4">
        <label className="text-[13px] font-medium text-ink" htmlFor="link">Archive link</label>
        <div className="flex flex-wrap gap-2">
          <input id="link" value={link} onChange={(e) => { setLink(e.target.value); setState({ status: "idle" }); }}
            placeholder="https://www.ebi.ac.uk/pride/archive/projects/PXD066213"
            className="min-w-0 flex-1 rounded border border-line-strong px-2 py-1.5 font-mono text-[13.5px]" />
          <button type="button" onClick={check} disabled={!target || target.archive !== "PRIDE" || state.status === "loading"}
            className="rounded bg-accent px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-40">Check</button>
        </div>
        <div className="flex flex-wrap gap-3 text-[12.5px] text-ink-muted">
          Examples:
          {["https://www.ebi.ac.uk/pride/archive/projects/PXD066213", "https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=MSV000094133"].map((x) => (
            <button key={x} type="button" className="font-mono text-accent underline" onClick={() => { setLink(x); setState({ status: "idle" }); }}>{resolve(x)!.acc}</button>
          ))}
        </div>
        {link && !target && <p className="text-[13px] text-danger">Not a PRIDE (PXD…) or MassIVE (MSV…) link.</p>}
      </div>

      {target && existing.length > 0 && (
        <div className="rounded-lg border border-line bg-white p-4 text-[13px]">
          <b className="text-ink">{target.archive} {target.acc} is already registered</b> as {existing.length} experiment{existing.length > 1 ? "s" : ""}:
          <ul className="mt-1 list-disc pl-5">
            {existing.map((e) => <li key={e.id}><a className="text-accent underline" href={`#/entry/${e.id}/overview`}>{e.name}</a> <span className="font-mono text-[12.5px] text-ink-muted">{e.id}</span></li>)}
          </ul>
        </div>
      )}

      {target?.archive === "MassIVE" && (
        <div className="rounded-lg border border-line bg-white p-4 text-[13px] text-ink-secondary">
          <b className="text-ink">MassIVE {target.acc}</b>: MassIVE does not allow requests from web pages, so the preview runs in the curator's intake.
          It reads the dataset record (PROXI), lists every file over FTPS, reads the license from the submission parameters (params.xml), and
          downloads the processed tables.
        </div>
      )}

      {state.status === "loading" && <p className="text-[13px] text-ink-muted">Reading {target?.acc} from PRIDE…</p>}
      {state.status === "error" && <p className="text-[13px] text-danger">Could not read PRIDE: {state.error}</p>}
      {state.status === "done" && state.project && state.files && <PridePreview acc={target!.acc} project={state.project} files={state.files} />}

      {target && (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-white p-4 text-[13px] text-ink-secondary">
          <h2 className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">
            Next step
            <Info wide>In this prototype the registration is completed by a curator: intake writes a template with everything it detected; the curator, or the submitter, fills the open items; the build checks every peptide against the deposited sequence and maps it to UniProt.</Info>
          </h2>
          <p>Send the link to the Prism team. The curator runs:</p>
          <pre className="overflow-x-auto rounded bg-surface-muted px-3 py-2 font-mono text-[13px] text-ink">{command}</pre>
        </div>
      )}
    </div>
  );
}

function PridePreview({ acc, project, files }: { acc: string; project: PrideProject; files: PrideFile[] }) {
  const byRole = new Map<string, PrideFile[]>();
  for (const f of files) byRole.set(role(f), [...(byRole.get(role(f)) ?? []), f]);
  const ref = (project.references ?? []).find((r) => r.doi || r.pubmedID);
  const found = (ok: boolean, label: string, value: string) => ({ ok, label, value });
  const auto = [
    found(!!project.license, "License", project.license ?? "not stated"),
    found(!!project.organisms?.length, "Organism", project.organisms?.map((o) => o.name).join(", ") || "not stated"),
    found(!!project.instruments?.length, "Instrument", project.instruments?.map((o) => o.name).join(", ") || "not stated"),
    found(!!ref, "Publication", ref ? (ref.doi ? `doi:${ref.doi}` : `PubMed ${ref.pubmedID}`) : "not linked"),
    found(!!project.sampleProcessingProtocol, "Sample protocol text", project.sampleProcessingProtocol ? `${project.sampleProcessingProtocol.length} characters (labeling, quench, digestion, LC, MS are read from it)` : "missing"),
    found(!!project.dataProcessingProtocol, "Data processing text", project.dataProcessingProtocol ? `${project.dataProcessingProtocol.length} characters (identification and uptake software, criteria)` : "missing"),
    found(byRole.has("sequence"), "Sequence files", byRole.has("sequence") ? `${byRole.get("sequence")!.length} FASTA` : "none by name; text files are checked on intake"),
    found(byRole.has("processed table (format checked on intake)") || byRole.has("uptake (HXMS)"), "Uptake tables", [...(byRole.get("uptake (HXMS)") ?? []), ...(byRole.get("processed table (format checked on intake)") ?? [])].map((f) => f.fileName).join(", ") || "none found"),
  ];
  const fromAuthors = ["What each state is (ligand, partner, mutation)", "Protein identity (UniProt) of each sequence", "Labeling pH, temperature and D₂O % if not in the protocol text", "Significance criteria if not stated", "Construct boundaries and tags"];
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-white p-4 text-[13px]">
      <div>
        <div className="font-mono text-[12.5px] text-ink-muted">PRIDE {acc}</div>
        <h2 className="text-[16px] font-semibold text-ink">{project.title}</h2>
      </div>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">Read from the archive</h3>
        <table className="w-full text-left text-[13.5px]">
          <tbody>
            {auto.map((a) => (
              <tr key={a.label} className="border-t border-line align-top">
                <td className="w-44 py-1.5 pr-2 text-ink-muted">{a.label}</td>
                <td className="w-20 py-1.5 pr-2"><span className={`rounded px-1.5 py-0.5 text-[12.5px] font-medium ${a.ok ? "bg-[#e8f4ea] text-[#1b7837]" : "bg-[#eeeff2] text-[#5f616b]"}`}>{a.ok ? "found" : "missing"}</span></td>
                <td className="break-all py-1.5 text-ink-secondary">{a.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">Files by role</h3>
        <ul className="text-[13.5px] text-ink-secondary">
          {[...byRole.entries()].map(([r, fs]) => (
            <li key={r}><b className="text-ink">{r}</b>: {fs.length} file{fs.length > 1 ? "s" : ""}, {gb(fs.reduce((a, b) => a + b.fileSizeBytes, 0))}{r === "raw" ? " (stay in PRIDE, cited by link)" : ""}</li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">Usually needed from the authors</h3>
        <ul className="list-disc pl-5 text-[13.5px] text-ink-secondary">{fromAuthors.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
    </div>
  );
}
