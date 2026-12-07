// Static landing pages for search engines and citations. The app uses hash routes
// (#/entry/<id>), which crawlers and dataset indexes cannot see, so each entry and protein also
// gets a plain HTML page with its own title, description, canonical URL and schema.org JSON-LD
// (Dataset for entries). These are the citable URLs; a button opens the interactive view.
// Writes public/entry/<id>/index.html, public/protein/<accession>/index.html, sitemap.xml and
// robots.txt from public/index.json and public/entries/*.json. Run by `npm run build`.
//   node scripts/static-pages.mjs

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// the site address is set in one place, shared with the app (src/hdx/site.json)
const SITE = JSON.parse(readFileSync(join(here, "..", "src", "hdx", "site.json"), "utf8")).site_url;
const pub = join(here, "..", "public");
const read = (p) => JSON.parse(readFileSync(join(pub, p), "utf8"));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ARCHIVE_URL = {
  pride: (a) => `https://www.ebi.ac.uk/pride/archive/projects/${a}`,
  massive: (a) => `https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=${a}`,
  zenodo: (a) => `https://zenodo.org/records/${a}`,
};
const ARCHIVE_NAME = { pride: "PRIDE", massive: "MassIVE", zenodo: "Zenodo" };

const index = read("index.json");
const entries = readdirSync(join(pub, "entries")).filter((f) => f.endsWith(".json")).map((f) => read(`entries/${f}`));
const proteins = new Map(index.proteins.map((p) => [p.uniprot, p]));

const page = ({ title, description, url, jsonld, body }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Prism HDX-MS registry</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/svg+xml" href="../../favicon.svg">
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 1)}
</script>
<style>
:root{color-scheme:light}
body{margin:0;font:16px/1.6 "IBM Plex Sans",system-ui,sans-serif;color:#1a1e2a;background:#f8f9fc}
main{max-width:56rem;margin:0 auto;padding:2rem 1rem}
a{color:#663be4}
.top{font-size:14px;color:#4b4e5a}
h1{font-size:1.6rem;line-height:1.25;margin:.25rem 0 1rem}
dl{display:grid;grid-template-columns:12rem 1fr;gap:.4rem 1rem;background:#fff;border:1px solid #eaebf4;border-radius:8px;padding:1rem}
dt{color:#4b4e5a}dd{margin:0}
.open{display:inline-block;margin:1.25rem 0;padding:.6rem 1rem;border-radius:8px;background:#663be4;color:#fff;font-weight:600;text-decoration:none}
ul{padding-left:1.2rem}code{font:14px "IBM Plex Mono",monospace}
</style>
</head>
<body>
<main>
<p class="top"><a href="${SITE}">Prism HDX-MS registry</a></p>
${body}
</main>
</body>
</html>
`;

const urls = [SITE];

// --- entries -------------------------------------------------------------------------------
rmSync(join(pub, "entry"), { recursive: true, force: true });
for (const e of entries) {
  const url = `${SITE}entry/${e.id}/`;
  const refs = e.external_refs ?? {};
  const archives = Object.keys(ARCHIVE_URL).filter((k) => refs[k]).map((k) => ({ name: `${ARCHIVE_NAME[k]} ${refs[k]}`, url: ARCHIVE_URL[k](refs[k]) }));
  const accs = [...new Set(e.polymer_entities.flatMap((p) => p.uniprot_mappings.map((m) => m.accession)))];
  const prots = accs.map((a) => proteins.get(a)).filter(Boolean);
  const states = e.hdx?.samples?.map((s) => s.state ?? s.id) ?? [];
  const cond = e.experiment_conditions ?? {};
  const show = (c, unit = "") => (c?.value == null ? "not reported" : `${Array.isArray(c.value) ? c.value.join(", ") : c.value}${unit}${c.kind ? ` (${c.kind})` : ""}`);
  const rev = e.revision ?? {};
  const description = `Peptide-level hydrogen-deuterium exchange mass spectrometry (HDX-MS) data: ${e.title}. `
    + `Proteins: ${prots.map((p) => `${p.name} (UniProt ${p.uniprot})`).join("; ") || "not recorded"}. `
    + `States compared: ${states.join(" vs ") || "not recorded"}. Source data: ${archives.map((a) => a.name).join(", ") || "not recorded"}. `
    + `Includes curated labeling conditions, per-peptide uptake and differential results with their provenance.`;
  const files = [
    { name: "Entry record (JSON)", path: `entries/${e.id}.json`, type: "application/json" },
    ...(e.views ?? []).map((v) => ({ name: `Data view, ${v.protein} (JSON)`, path: `views/${v.view}.json`, type: "application/json" })),
    ...e.artifacts.filter((a) => a.role === "canonical table").map((a) => ({ name: a.title ?? a.name, path: a.uri, type: "text/csv" })),
  ];
  const jsonld = {
    "@context": "https://schema.org", "@type": "Dataset", "@id": url, url,
    name: e.title, description,
    identifier: [e.id, ...archives.map((a) => a.url), ...(refs.data_doi ? [`https://doi.org/${refs.data_doi}`] : [])],
    version: `revision ${rev.revision_number ?? 1}`,
    ...(rev.published_at ? { datePublished: rev.published_at, dateModified: rev.published_at } : {}),
    license: e.license ? `https://spdx.org/licenses/${e.license}.html` : undefined,
    creator: (e.contributors?.length ? e.contributors : []).map((c) => ({ "@type": "Person", name: c.name, ...(c.orcid ? { "@id": c.orcid } : {}) })),
    publisher: { "@type": "Organization", name: e.publisher?.name ?? "Prism project, Astera Institute", ...(e.publisher?.ror ? { "@id": e.publisher.ror } : {}) },
    measurementTechnique: "hydrogen-deuterium exchange mass spectrometry (HDX-MS), peptide level",
    variableMeasured: ["deuterium uptake (Da)", "uptake difference ΔD (Da)", "differential class (protected, deprotected, no significant difference)"],
    ...(archives.length ? { isBasedOn: archives.map((a) => a.url) } : {}),
    ...(refs.doi ? { citation: `https://doi.org/${refs.doi}` } : {}),
    about: prots.map((p) => ({ "@type": "Protein", name: p.name, identifier: `UniProt:${p.uniprot}`, url: `https://www.uniprot.org/uniprotkb/${p.uniprot}/entry` })),
    distribution: files.map((f) => ({ "@type": "DataDownload", name: f.name, encodingFormat: f.type, contentUrl: `${SITE}${f.path}` })),
    includedInDataCatalog: { "@type": "DataCatalog", name: "Prism HDX-MS registry", url: SITE },
  };
  const body = `
<h1>${esc(e.title)}</h1>
<p>${esc(description)}</p>
<a class="open" href="../../#/entry/${e.id}">Open in the interactive registry</a>
<dl>
<dt>Entry</dt><dd><code>${e.id}</code>, revision ${rev.revision_number ?? 1}${rev.published_at ? ` (${rev.published_at})` : ""}</dd>
<dt>Method</dt><dd>${esc(e.method)}</dd>
<dt>Proteins</dt><dd>${prots.map((p) => `<a href="../../protein/${p.uniprot}/">${esc(p.name)}</a> (UniProt <a href="https://www.uniprot.org/uniprotkb/${p.uniprot}/entry">${p.uniprot}</a>)`).join("<br>") || "not recorded"}</dd>
<dt>States compared</dt><dd>${esc(states.join(" vs ")) || "not recorded"}</dd>
<dt>D₂O</dt><dd>${esc(show(cond.d2o_percent, "%"))}</dd>
<dt>pH or pD</dt><dd>${esc(show(cond.pH))}</dd>
<dt>Temperature</dt><dd>${esc(show(cond.temperature_C, " °C"))}</dd>
<dt>Source data</dt><dd>${archives.map((a) => `<a href="${a.url}">${esc(a.name)}</a>`).join(", ") || "not recorded"}</dd>
<dt>Paper</dt><dd>${refs.doi ? `<a href="https://doi.org/${refs.doi}">doi:${esc(refs.doi)}</a>` : "not recorded"}${e.citation ? `<br>${esc(e.citation)}` : ""}</dd>
<dt>License</dt><dd>${e.license ? `<a href="https://spdx.org/licenses/${e.license}.html">${e.license}</a>` : "not recorded"}${e.license_note ? `<br><small>${esc(e.license_note)}</small>` : ""}</dd>
</dl>
<h2>Files</h2>
<ul>${files.map((f) => `<li><a href="../../${f.path}">${esc(f.name)}</a> <code>${f.path}</code></li>`).join("")}</ul>
<p>Definitions of every field: <a href="../../data-model.md">data model</a>.</p>`;
  mkdirSync(join(pub, "entry", e.id), { recursive: true });
  writeFileSync(join(pub, "entry", e.id, "index.html"), page({ title: e.title, description, url, jsonld, body }));
  urls.push(url);
}

// --- proteins ------------------------------------------------------------------------------
rmSync(join(pub, "protein"), { recursive: true, force: true });
for (const p of index.proteins) {
  const url = `${SITE}protein/${p.uniprot}/`;
  const ids = [...new Set(p.entries.map((x) => x.id))];
  const description = `${p.name} (UniProt ${p.uniprot}${p.gene ? `, gene ${p.gene}` : ""}, ${p.organism}): ${ids.length} hydrogen-deuterium exchange mass spectrometry (HDX-MS) ${ids.length === 1 ? "entry" : "entries"} in the Prism HDX-MS registry.`;
  const jsonld = {
    "@context": "https://schema.org", "@type": "WebPage", "@id": url, url, name: `${p.name} (${p.uniprot})`, description,
    about: { "@type": "Protein", name: p.name, identifier: `UniProt:${p.uniprot}`, url: `https://www.uniprot.org/uniprotkb/${p.uniprot}/entry` },
    hasPart: ids.map((id) => ({ "@type": "Dataset", "@id": `${SITE}entry/${id}/`, url: `${SITE}entry/${id}/` })),
  };
  const body = `
<h1>${esc(p.name)} <small><code>${p.uniprot}</code></small></h1>
<p>${esc(description)}</p>
<a class="open" href="../../#/protein/${p.uniprot}">Open in the interactive registry</a>
<h2>HDX-MS entries</h2>
<ul>${p.entries.map((x) => `<li><a href="../../entry/${x.id}/">${esc(x.name)}</a> <code>${x.id}</code></li>`).join("")}</ul>
<p>Protein record: <a href="https://www.uniprot.org/uniprotkb/${p.uniprot}/entry">UniProtKB ${p.uniprot}</a> (CC-BY-4.0).</p>`;
  mkdirSync(join(pub, "protein", p.uniprot), { recursive: true });
  writeFileSync(join(pub, "protein", p.uniprot, "index.html"), page({ title: `${p.name} (${p.uniprot})`, description, url, jsonld, body }));
  urls.push(url);
}

writeFileSync(join(pub, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(join(pub, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
if (!existsSync(join(pub, "favicon.svg"))) console.warn("favicon.svg missing");
console.log(`static pages: ${entries.length} entries, ${index.proteins.length} proteins, sitemap with ${urls.length} URLs`);
