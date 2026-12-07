// The public address of the site and of its code repository. Both are set in site.json, which
// scripts/static-pages.mjs also reads, so a move of the repository is one edit there.
// Static pages for search engines live at entry/<id>/ and protein/<accession>/ (written by
// scripts/static-pages.mjs); those are the citable URLs.

import site from "./site.json";

export const SITE_URL: string = site.site_url;
export const REPO_URL: string = site.repo_url;
export const entryUrl = (id: string) => `${SITE_URL}entry/${id}/`;
export const proteinUrl = (accession: string) => `${SITE_URL}protein/${accession}/`;
/** the repository's code at one commit */
export const commitUrl = (commit: string) => `${REPO_URL}/tree/${commit}`;
