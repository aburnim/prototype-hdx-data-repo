# Prism HDX-MS registry (prototype)

> [!IMPORTANT]
> This repository is a small-scale prototype and is no longer under active development.
> The next phase of the Prism HDX-MS registry pilot has moved to Hugging Face:
> [PrismScienceOrg/hdx-sandbox](https://huggingface.co/datasets/PrismScienceOrg/hdx-sandbox).

A prototype registry of hydrogen-deuterium exchange mass spectrometry (HDX-MS) experiments,
organized by protein. A dataset is registered from its archive link (PRIDE, MassIVE or
Zenodo). Raw files stay in the archive and are cited by URL. Every displayed value records
whether it was copied from a deposited file or computed here, and from which file. Built
for the Prism project (Astera Institute).

Live site: https://aburnim.github.io/prototype-hdx-data-repo/

Status: prototype, schema 0.3.0 (draft). Three peptide-level HDX-MS entries for four
proteins.

## Data

| Entry | Proteins (UniProt) | States compared | Archive | Paper |
| --- | --- | --- | --- | --- |
| TTC7B–FAM126A ± F3IN | TTC7B (Q86TV6), FAM126A 1–308 (Q9BYI3) | without vs with the F3IN nanobody | PRIDE [PXD066213](https://www.ebi.ac.uk/pride/archive/projects/PXD066213), CC0 | Suresh et al., J Biol Chem 2025, doi:10.1016/j.jbc.2025.110886 |
| PI4KA complex ± F3IN | PI4KA (P42356), TTC7B, FAM126A | without vs with the F3IN nanobody | same | same |
| HPK1 kinase domain vs full length | HPK1 / MAP4K1 (Q92918) | kinase domain alone vs full-length HPK1 | MassIVE [MSV000094133](https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=MSV000094133), CC0 | Chitre et al., Nat Commun 2024, doi:10.1038/s41467-024-48014-9 |

## Analysis

| Step | What | Copied or computed here |
| --- | --- | --- |
| Identification | peptides and their sequence positions | copied |
| Uptake | deuterium uptake per peptide, charge state, replicate and time | copied |
| Charge merging | weighted mean over charge states | computed here |
| Replicate spread | SD over replicates per peptide and time | computed here |
| Significance | the authors' criteria where stated; otherwise a hybrid test (Welch p < 0.01 and \|ΔD\| above a pooled-SD limit) | computed here |
| Classes | protected / deprotected / mixed / no significant difference / not tested | computed here |
| Residue projection | overlapping peptides to residues (weighted average by default) | computed here |

Definitions of every term and field: the site's Data model page
(https://aburnim.github.io/prototype-hdx-data-repo/#/schema).

## Build

```zsh
conda env create -f environment.yml && conda activate hdx-data-repo
python pipeline/intake.py https://www.ebi.ac.uk/pride/archive/projects/PXD066213
python pipeline/intake.py "https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=MSV000094133"
python pipeline/fetch.py            # pins the UniProt records
python pipeline/build_entries.py    # writes and validates web/public/
cd web && npm ci && npm run dev     # http://localhost:5173
```

The site reads static JSON files, which also serve as the API: `index.json`,
`entries/<id>.json`, `views/<id>.json`.

## Credits and license

Data: Suresh et al., J Biol Chem (2025), doi:10.1016/j.jbc.2025.110886 (PRIDE PXD066213,
CC0); Chitre et al., Nat Commun (2024), doi:10.1038/s41467-024-48014-9 (MassIVE
MSV000094133, CC0). Protein records from UniProtKB (CC-BY-4.0). Registry metadata and
values computed here are CC0-1.0.

The structure viewer and sequence lanes adapt [hetstar](https://github.com/rtviii/hetstar)
by rtviii (commit `fc08cdb`); each adapted file names its source. A license for the code is
not yet chosen.
