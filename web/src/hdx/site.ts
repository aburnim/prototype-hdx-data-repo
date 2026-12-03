// The public address of the site. Static pages for search engines live at entry/<id>/ and
// protein/<accession>/ (written by scripts/static-pages.mjs); those are the citable URLs.

export const SITE_URL = "https://aburnim.github.io/prototype-hdx-data-repo/";
export const entryUrl = (id: string) => `${SITE_URL}entry/${id}/`;
export const proteinUrl = (accession: string) => `${SITE_URL}protein/${accession}/`;
