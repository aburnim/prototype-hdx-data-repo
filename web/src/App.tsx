import { lazy, Suspense, useEffect, useState } from "react";

import ErrorBoundary from "./ErrorBoundary";
import About from "./pages/About";
import Api from "./pages/Api";
import Browse from "./pages/Browse";
import DataModel from "./pages/DataModel";
import Submit from "./pages/Submit";

// header links: href, label, the route pages that highlight it
const NAV: [string, string, string[]][] = [
  ["#/", "Proteins", ["", "protein", "entry"]],
  ["#/submit", "Register a dataset", ["submit"]],
  ["#/schema", "Data model", ["schema"]],
  ["#/api", "API", ["api"]],
  ["#/about", "About", ["about"]],
];

// Mol* is most of the bundle; only entry pages need it.
const Entry = lazy(() => import("./pages/Entry"));
// Plotly is the next largest; only protein and entry pages need it.
const Protein = lazy(() => import("./pages/Protein"));

// Hash routes, so the built site runs from any static host with no server rewrites:
//   #/                      all proteins (UniProt accession)
//   #/protein/<accession>   one protein and its HDX-MS entries
//   #/entry/<id>[/<tab>[/<uniprot>]]  one entry (and protein, for complexes)
//   #/submit                register a dataset from its archive link
//   #/about                 data sources, licenses, schema, provenance terms, credits
//   #/api[/<entry id>]      static JSON files and example queries
//   #/schema                data model: terms, fields and calculations (public/data-model.json)
function useRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean); // "?…" holds page settings
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => {
      setParts(read());
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return parts;
}

export default function App() {
  const [page, id, tab, sub] = useRoute();
  // Braces matter: newer Chromium returns a Promise from scrollTo, and an effect that
  // returns a non-function crashes React ("destroy is not a function").
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, id]);
  // the browser-tab title names the page (entry and protein pages set their own once loaded)
  useEffect(() => {
    const titles: Record<string, string> = { "": "Proteins", submit: "Register a dataset", schema: "Data model", api: "API and example queries", about: "About" };
    if (page in titles || !page) document.title = `${titles[page ?? ""] ?? "Proteins"} | Prism HDX-MS registry`;
  }, [page]);
  return (
    <div className="min-h-screen bg-surface-muted/60">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <a href="#/" className="flex items-baseline gap-2">
            <span className="text-[16px] font-semibold tracking-tight text-ink">Prism</span>
            <span className="text-[13px] text-ink-muted">HDX-MS registry</span>
            <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[12px] font-semibold uppercase text-accent">prototype v0.3</span>
          </a>
          <nav className="ml-auto flex items-center gap-4 text-[14px]">
            {NAV.map(([href, label, match]) => {
              const on = match.includes(page ?? "");
              return <a key={href} href={href} className={on ? "font-medium text-accent" : "text-ink-secondary hover:text-accent"}>{label}</a>;
            })}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <ErrorBoundary key={`${page}/${id}`}>
          {page === "entry" && id ? (
            <Suspense fallback={<p className="text-ink-muted">Loading viewer…</p>}>
              <Entry id={id} tab={tab ?? "explore"} sub={sub} />
            </Suspense>
          ) : page === "protein" && id ? (
            <Suspense fallback={<p className="text-ink-muted">Loading protein…</p>}>
              <Protein accession={id} />
            </Suspense>
          ) : page === "submit" ? (
            <Submit />
          ) : page === "about" ? (
            <About />
          ) : page === "schema" ? (
            <DataModel />
          ) : page === "api" ? (
            <Api entryId={id} />
          ) : (
            <Browse />
          )}
        </ErrorBoundary>
      </main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 text-[13px] text-ink-muted">
        A Prism prototype, Astera Institute. <a className="text-accent underline" href="#/about">About this registry</a>: data sources, licenses, schema and credits.
      </footer>
    </div>
  );
}
