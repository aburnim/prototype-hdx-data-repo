# AGENTS.md

Instructions for AI agents and contributors working in this repository. `README.md`
describes the project for readers.

If `local-only-docs/AGENTS.md` exists in your checkout, read it first. That folder is
git-ignored and must never be committed.

## Repository rules

- Public content is the site code, the pipeline, the schemas, the generated records in
  `web/public/` and `README.md`. Do not commit design notes, planning documents, review
  responses or other documentation.
- Work on a feature branch and merge through a pull request. A push to `main` rebuilds and
  deploys the site (`.github/workflows/pages.yml`).
- Validate every entry and view against its JSON Schema (done in
  `pipeline/build_entries.py`). Bump the schema version for additions (minor) or removals
  (major).
- Pin every external source in `sources.lock.json` (URL, SHA-256, size, license).
  `pipeline/fetch.py` run twice must give identical hashes.
- Files in `web/src/vendor/hetstar/` are adapted from hetstar (`rtviii/hetstar`, commit
  `fc08cdb`). Keep the source header at the top of each file.
- Raw instrument data stay in their archives (PRIDE, MassIVE, Zenodo) and are cited by URL.
  `data/raw/` is git-ignored.

## Data rules

- HDX-MS only (peptide-level and intact-protein).
- One entry per experimental context. Entry IDs are `hdx_` plus 8 characters, minted once in
  `pipeline/ids.json` and never reused.
- Absent is absent: a value the source does not give is `null`, never 0, and is shown as
  "not reported".
- Every displayed value records its source file and whether it was copied or computed here.
- Corrections never overwrite uncorrected values; each is a separate run with declared
  parameters.
- A data change makes a new revision (`pipeline/revisions.py`). Revision files are never
  rewritten.
- A deposited structure is a reference for comparison and residue numbering, not ground
  truth.
- Analyses computed here are labeled "computed here" with their parameters and are not
  presented as validated.

## Terms

| Use | Not | Meaning |
| --- | --- | --- |
| protected / deprotected / no significant difference | more rigid, more flexible, stabilized | Differential classes; they depend on the declared criteria. |
| computed here | derived, calculated | Produced by this repository's code, with code location and parameters. |
| copied | | Read verbatim from an archived file. |
| not reported | 0, blank | A value the source does not give. |
| mapping to structural models | agreement | Projecting values onto a structure with a recorded residue mapping. |
| reference structure | true structure | A deposited model used for comparison and residue numbering. |

## Writing

Site text and captions are scientific documentation: name the data and operation, prefer
"compares" or "is consistent with" over "demonstrates", state when an analysis is
exploratory, and write "not stated" instead of guessing. No em dashes, no emojis.

## Checks before a pull request

```zsh
python pipeline/build_entries.py   # validates every record
cd web && npx tsc --noEmit         # typecheck
npm run build                      # production build
```

Load every page and tab in a browser and check the console for errors.
