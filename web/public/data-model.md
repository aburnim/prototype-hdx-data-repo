# Prism HDX-MS registry: data model

Schema version 0.3.0. Updated 2026-12-03. Generated from data-model.json and schema-fields.json; edit those, not this file.

Definitions of the terms, fields and calculations in the Prism HDX-MS registry (peptide-level HDX-MS), schema 0.3.0. Start with the worked example: one peptide followed from the deposited file to a residue class. Each term then gives its definition, the record field that stores it, its unit, how it is computed (for values computed here), the code, and an example from entry hdx_02vo199i (HPK1 kinase domain vs full-length HPK1, MassIVE MSV000094133). The full field list of schema 0.3.0 follows the terms.

## How to read this

- **field**: JSON path. 'entry:' is the entry record (entries/<entry id>.json); 'view:' is the data view for one protein (views/<view id>.json). [] marks an array.
- **tier**: copied: read verbatim from an archived file. computed here: produced by this repository's code from archived files. curated: entered by the curator from the paper or archive text. identifier: assigned by this registry.
- **code**: Path in the repository https://github.com/aburnim/prototype-hdx-data-repo (branch main), with the function name.
- **status**: Calculations marked 'computed here' are exploratory: they are not validated against a reference analysis.
- **dictionary**: This page is the only data dictionary. It is generated from data-model.json (terms) and schema-fields.json (every field); earlier dictionary drafts are superseded.

## Records

- **Entry record** (`entries/<entry id>.json`, schema `schema/hdx_entry.v0.3.json`): One experiment: constructs, samples, labeling conditions with sources, files, software runs, the peptide workflow with a reporting status per stage, and the reporting checklist.
- **Data view** (`views/<view id>.json`, schema `schema/hdx_view.v0.3.json`): Every value drawn on the entry's Explore tab for one protein, and the provenance of each value; mirrors the entry's peptide workflow.
- **Canonical tables** (`tables/<entry id>/<table>.csv`): Peptides, uptake, reproducibility, differential results and residue projection as flat CSV files, referenced from the entry's workflow with a column mapping.
- **Field reference** (`schema-fields.json`): Every field of schema 0.3.0 with type, allowed values, description and how many current records fill it.
- **Protein index** (`index.json`): All proteins (UniProt accession) and their entries, with summary counts.
- **Source lock** (`sources.lock.json`): URL, SHA-256, size and license of every pinned input.

## Worked example: one peptide from file to residue class

Peptide p001 (VVDPDIF) of entry hdx_02vo199i, kinase domain (A) vs full-length HPK1 (B), at 30 s labeling. Each step names the term defined below and the field that stores it.

1. **Peptide**: VVDPDIF, construct residues 5–11 = UniProt Q92918 residues 3–9 (offset 2: the GS tag precedes residue 1). (`view: peptides[] (id p001)`)
2. **Exchangeable amides**: N_ex = 7 − 2 − 1 proline = 4. (`view: peptides[].n_ex`)
3. **Uptake (copied)**: Kinase domain, 3 replicates: 2.8865, 2.8434, 2.8564 Da (mean 2.8621). Full length: 2.4664, 2.6864, 2.5748 Da (mean 2.5759). Charge states merged; not corrected for back-exchange. (`view: uptake; tables/hdx_02vo199i/uptake.csv`)
4. **ΔD (computed here)**: ΔD = 2.5759 − 2.8621 = −0.2862 Da (lower uptake in full length). Per amide −0.072 Da; Δ%D −7.2%. (`view: comparisons[].results; tables/hdx_02vo199i/differential.csv`)
5. **Significance (hybrid test)**: Welch p = 0.041, not below α = 0.01: not significant. At 80 s p = 0.0045 passes, but |ΔD| = 0.29 Da is below the pooled-SD limit of 1.15 Da: not significant. (`view: comparisons[] (criteria, limit_da)`)
6. **Peptide class**: No time is significant: no significant difference. (`view: comparisons[].classes`)
7. **Residue projection**: Residue 8 of the construct (UniProt 6) is covered by 7 tested peptides; the significant ones are all protected, so the residue is protected (value −0.175 Da per amide). p001 contributes, but its own class is no significant difference. (`view: comparisons[].residue; tables/hdx_02vo199i/projection.csv`)

## Conventions

### Residue numbering

Positions are given in UniProt numbering of the protein's canonical sequence unless marked 'construct'. Construct position = UniProt position + offset.

- Field: `view: numbering.offset`
- Unit: residues
- Example: offset 2 (two tag residues, GS, precede UniProt residue 1)

### Not reported

A value the archive record and the paper do not give. Stored as null with the reason and the question put to the authors; shown as 'not reported'. Never stored as 0.

- Field: `experiment_conditions.<key> (value null, reason, author_query)`
- Example: Labeling temperature (HPK1): null; reason: not stated in the MassIVE record or the paper

### Null, absent and zero

null: the field exists and the value is not known (not reported or not measured). Absent: an optional field that does not apply to this record. 0: a measured zero. A required field is never absent; a core condition is never null without a reason.

- Field: `any field`
- Example: uptake_corrected = null (no correction applied); fd = {} (no control deposited); ΔD = 0.0 would be a measured value

### Source of a condition

Where a stated value was read: archive (deposited record or file names), paper, or curator (stated by the registrant). Computed values are marked 'computed here'.

- Field: `entry: experiment_conditions.<key>.source`
- Example: pH: paper

### Units

Uptake and ΔD in Da (daltons); labeling time in s; temperature in °C (experiment_conditions) or K (hdx.samples); D₂O as percent of the labeling solution.

- Field: `unit given per term`

### Schema version

Version of the record format (MAJOR.MINOR.PATCH). It describes the file layout, not the data, and changes only when the schema changes: a minor version adds fields, a major version removes or redefines them. Field names follow the Dynamic PDB schema v0.2.0 where an equivalent exists; HDX-MS additions are listed per record.

- Field: `entry: schema_version; entry: extensions[]`
- Example: 0.3.0 (since 2026-12-03; previously 0.2.0)

### Fields not in the schema

Some objects accept extra keys. An extra key is not a defined field: it is not validated, not documented here, and not shown on the site. Only fields listed in the field reference are part of schema 0.3.0.

- Field: `schema-fields.json`

## Entry

### Entry

One HDX-MS labeling experiment: the states measured together under one protocol. States are compared only within an entry. One archive project can yield several entries (PXD066213 holds two experiments, so two entries).

- Field: `entry (whole record)`
- Example: hdx_02vo199i

### Entry kind

hdx: an HDX-MS experiment. structure: a reference structure, kept as its own entry so it can be updated without changing the HDX entry. An HDX entry does not require a structure.

- Field: `entry: kind`
- Example: hdx (all current entries)

### Entry ID

Registry identifier of the entry: 'hdx_' plus 8 characters (0–9, a–z). Minted once at registration and stored in the ID ledger; never re-derived. It stays the same through new revisions and changes to data or metadata; only a new experiment receives a new ID. It identifies the experiment, not a revision or a file.

- Field: `entry: id; pipeline/ids.json`
- Tier: identifier
- Code: `pipeline/build_entries.py: mint_id`
- Example: hdx_02vo199i

### Entry state

Lifecycle of the entry ID. new: registered, no active revision yet. active: has an active revision, shown on the site. deleted: withdrawn; the ID is kept and never reused.

- Field: `entry: state`
- Example: active

### Method

Experimental technique, from a controlled list. HDX entries: HDX-MS (peptide level) or HDX-MS (intact protein). Structure entries: the PDBx/mmCIF _exptl.method value (X-RAY DIFFRACTION, ELECTRON MICROSCOPY, SOLUTION NMR).

- Field: `entry: method`
- Example: HDX-MS (peptide level)

### Method source

Where the method was read: archive record (PRIDE, MassIVE, Zenodo), paper, PDB (_exptl.method), or curator.

- Field: `entry: method_source`
- Example: archive record

### Revision

Version of the entry's content. A new revision is made when any stored value, condition, file or analysis parameter changes; changes to site wording do not make one. Each revision is written once as a fixed file and never rewritten; the entry ID stays the same.

- Field: `entry: revision; revisions[]; pipeline/revisions.json`
- Code: `pipeline/revisions.py: assign`
- Example: revision 1 (2026-12-03): Initial import from the published archives

### Revision state

active: the revision shown on the site (one per entry). archived (shown as 'superseded'): an earlier revision, kept as a fixed file entries/<id>/r<N>.json and listed on the Overview tab. pending, in_review and rejected are for revisions under review.

- Field: `entry: revision.state; revisions[].state, .file`
- Example: active

### External references

Archive accession of the deposited data (PRIDE, MassIVE or Zenodo), a dataset DOI when the archive mints one, and the DOI and PubMed ID of the associated paper.

- Field: `entry: external_refs (pride, massive, zenodo, data_doi, doi, pmid)`
- Tier: copied
- Example: massive MSV000094133; doi 10.1038/s41467-024-48014-9; pmid 38697971

### Citation

Citation text of the associated publication; its DOI is external_refs.doi. The Overview tab shows two copyable citations: the dataset (archive record) and the paper (with DOI).

- Field: `entry: citation; external_refs.doi`
- Example: Chitre AS et al. Nat Commun 15 (2024). https://doi.org/10.1038/s41467-024-48014-9

### Registry entry citation

How to cite the entry itself, for its curated conditions and values computed here: publisher, year, title, entry ID, revision, date and the entry's page URL, as text, BibTeX or RIS on the Overview tab.

- Field: `entry: id, revision, publisher; page entry/<id>/`
- Example: Prism project, Astera Institute (2026). HPK1 kinase domain alone and in full-length HPK1. Prism HDX-MS registry, entry hdx_02vo199i, revision 1 (2026-12-03). https://aburnim.github.io/prototype-hdx-data-repo/entry/hdx_02vo199i/

### Contributors and publisher

People named on the archive record (role 'archive submitter') and the organization publishing the entry. ORCID and ROR iDs are recorded when supplied; the archive records do not hold them, so they are empty today.

- Field: `entry: contributors[] (name, role, orcid); publisher (name, ror)`
- Example: Benjamin Walters, archive submitter, ORCID not recorded

### Entry page

A plain HTML page per entry (and per protein) with its own title, description and schema.org Dataset metadata, so search engines and dataset indexes can find it. It is the URL to cite; a button opens the interactive view.

- Field: `entry/<id>/index.html; protein/<accession>/index.html; sitemap.xml`
- Code: `web/scripts/static-pages.mjs`
- Example: https://aburnim.github.io/prototype-hdx-data-repo/entry/hdx_02vo199i/

### License

Registry metadata and values computed here are CC0-1.0 (public domain dedication). Deposited files keep their archive's license; UniProt-derived fields keep UniProt's CC-BY-4.0. Every record and file carries an SPDX license ID.

- Field: `entry: license, license_note; artifacts[].license`
- Example: CC0-1.0

### Registration

The archive link the entry was registered from, when it was read, and the archive record's title and submitters as deposited.

- Field: `entry: registration`
- Tier: copied
- Code: `pipeline/intake.py; pipeline/build_registered.py: build_experiment`
- Example: MassIVE MSV000094133, read 2026-12-03

### Data view

Derived record for one protein of an entry: the values the site displays and the provenance of each. An entry on a complex has one view per protein.

- Field: `entry: views[]; view: id`
- Example: view_b4phbzlp

## Registration

### Archive

Where the deposited files stay: PRIDE or MassIVE (raw and processed mass spectrometry data), or Zenodo (processed files; 50 GB per record by default, more on request). The registry cites files by URL and does not mirror them.

- Field: `entry: registration.archive`
- Code: `pipeline/intake.py`
- Example: MassIVE

### Registration by link

The submitter gives an archive link. Metadata and the file list are read from the archive, processed files are downloaded and checksummed, and a curator completes what the archive does not state.

- Field: `entry: registration`
- Code: `pipeline/intake.py; pipeline/build_registered.py`
- Example: https://massive.ucsd.edu/ProteoSAFe/dataset.jsp?accession=MSV000094133

### Core conditions

Required at registration: D₂O percentage, labeling pH or pD, labeling temperature, labeling times, replicates, quench, a construct description per protein, and the significance criteria. Each holds a value, or null with a reason and an author query; otherwise registration fails.

- Field: `entry: experiment_conditions (required keys)`
- Code: `pipeline/build_registered.py: check_core`
- Example: HPK1: 4 of 6 conditions stated; D₂O % and temperature null with reasons and author queries

### Author query

The question put to the authors for a null core condition; listed in the follow-up notes and resolved by a new revision when answered.

- Field: `experiment_conditions.<key>.author_query`
- Example: At what temperature was the exchange reaction run?

## Protein and construct

### Polymer entity

One measured polypeptide chain, with its sequence as measured.

- Field: `entry: polymer_entities[]`
- Example: pe_1

### Construct

The sequence that was measured, including tags and substitutions, with the curator's description of where each part was read (deposited FASTA or paper).

- Field: `entry: polymer_entities[].sequence; .construct`
- Tier: copied (sequence); curated (description)
- Example: GS + HPK1 1–285 (deposited FASTA), 287 residues

### UniProt mapping

Correspondence between construct positions and UniProt positions.

- Field: `entry: polymer_entities[].uniprot_mappings[]`
- Tier: computed here
- Computed as: Align the construct to the pinned UniProt sequence (difflib SequenceMatcher; matching blocks longer than 5 residues). Equal-length gaps between blocks are mapped position by position.
- Code: `pipeline/build_entries.py: align, uniprot_record`
- Example: Q92918 1–285 = construct 3–287

### Substitution

A mapped position where the measured residue differs from UniProt, written UniProt residue, UniProt position, measured residue. Positions use UniProt numbering.

- Field: `entry: polymer_entities[].mutations; .uniprot_mappings[].mismatches[]`
- Tier: computed here
- Computed as: Mapped positions with construct residue ≠ UniProt residue.
- Code: `pipeline/build_entries.py: align`
- Example: T165E, S171E

### Tag residues

Construct residues with no UniProt counterpart (affinity tags, cloning scars).

- Field: `derived from polymer_entities[].uniprot_mappings[].construct_begin, construct_end`
- Tier: computed here
- Computed as: Construct residues before construct_begin or after construct_end.
- Code: `web/src/pages/Entry.tsx: ProteinTable`
- Example: N-terminal GS

## Reference structures

### Reference structure

A deposited model (PDB) used for residue numbering and comparison, not treated as the true structure. Optional: an HDX entry without one draws its values on the sequence. Stored as its own entry (kind structure), linked from the HDX entry, and updated independently.

- Field: `entry: linked_entries[]; kind structure`
- Example: none for the current entries

### Structure ligands

Small molecules in a reference structure (CCD codes, water excluded). They need not be present in the HDX sample; a structure ligand absent from the HDX sample is flagged on the site.

- Field: `entry: ligands (structure entries)`
- Example: NDP in PDB 6XG5 vs an HDX sample without NADPH (v0.2 ecDHFR)

### Mapping to structural models

L3: projecting residue values onto a reference structure with a recorded residue mapping, mismatches and unmapped positions. Not 'agreement': the structure is a reference, not ground truth.

- Field: `entry: hdx.peptide_workflow.structural_mapping`
- Example: not applicable (no reference structure)

## Samples and states

### State

A sample condition compared within the entry; states differ in construct, ligand or binding partner.

- Field: `view: states[]; entry: hdx.samples[]`
- Tier: curated
- Example: kinase domain (KD); full-length HPK1 (M1–E821)

### Replicate

Repeated measurement of the same state at the same labeling time under the same conditions.

- Field: `view: states[].replicates; uptake row column 'replicate'`
- Tier: copied
- Example: 1, 2, 3 (R1–R3 in the file names)

### Ligand or partner

Small molecule or protein present in a state's sample; null if none.

- Field: `entry: hdx.samples[].ligand; view: states[].ligand`
- Tier: curated
- Example: none (HPK1); F3IN nanobody (PXD066213 entries)

## Labeling conditions

Each condition is stored as { value, source, note, kind, conflict } under entry: experiment_conditions.

### D₂O percentage

Final D₂O content of the labeling solution.

- Field: `entry: experiment_conditions.d2o_percent`
- Unit: %
- Tier: copied
- Example: not reported (sample diluted 3:60 into deuterated buffer of unstated D₂O content)

### Labeling pH or pD

Acidity of the labeling reaction. 'pD(read)' is the glass-electrode reading in D₂O without the isotope correction; 'pH(read)' is the same convention for a pH reading.

- Field: `entry: experiment_conditions.pH (value, kind)`
- Tier: copied
- Example: 7.1, pD(read), source paper

### Labeling temperature

Temperature of the exchange reaction.

- Field: `entry: experiment_conditions.temperature_C`
- Unit: °C
- Tier: copied
- Example: not reported

### Labeling buffer

Buffer composition during labeling.

- Field: `entry: experiment_conditions.buffer`
- Tier: copied
- Example: 10 mM HEPES, 150 mM NaCl

### Labeling time

Time the protein is exposed to D₂O before quench.

- Field: `entry: experiment_conditions.times_s; uptake row column 'time_s'`
- Unit: s
- Tier: copied
- Example: 30, 80, 420, 2280, 12180, 64800

### Time bin

A labeling time with its display label; replicate measurements at the same nominal time share a bin.

- Field: `view: time_bins[] (id, label, t_s)`
- Example: t3 = 7 min (420 s)

### Quench

Conditions that stop exchange (low pH, low temperature).

- Field: `entry: experiment_conditions.quench`
- Tier: copied
- Example: 1:1 addition of 4 M GdmCl, 1 M glycine, pH 2.5

### Digestion

Protease, column format and temperature used to produce peptides.

- Field: `entry: experiment_conditions.digestion`
- Tier: copied
- Example: pepsin and fungal protease XIII 1:1 column, online at 1 °C

### Chromatography

Trap, analytical column, gradient and temperature.

- Field: `entry: experiment_conditions.lc`
- Tier: copied
- Example: BEH C8 trap; BEH C18 column; 1 °C

### Mass spectrometer

Instrument used for the deuterated samples.

- Field: `entry: experiment_conditions.ms`
- Tier: copied
- Example: Q-Exactive HF-X (paper); conflict: archive lists Orbitrap Exploris 480

### Conflict

The archive record and the paper state different values; both are kept and shown.

- Field: `entry: experiment_conditions.<key>.conflict`
- Example: mass spectrometer (HPK1)

## Peptide workflow (schema 0.3.0)

Each entry records ten stages, each with a reporting status. 'recorded' requires the stage's typed details and its runs and sources; any other status requires a reason.

### Peptide workflow

The ordered stages of a peptide-level HDX-MS analysis: identification, envelope processing, uptake, controls, calibration, reproducibility, validity, differential, projection, structural mapping.

- Field: `entry: hdx.peptide_workflow`
- Code: `pipeline/workflow_v03.py`

### Reporting status

recorded: the stage's details are available and filled. not recorded: the stage may have been performed, but its details are not deposited or not normalized here. not performed: the stage was not done. not applicable: the stage does not apply (e.g. structural mapping without a structure). 'Not recorded' does not mean 'not performed'.

- Field: `hdx.peptide_workflow.<stage>.status, .reason`
- Example: HPK1: identification, uptake, reproducibility, differential, projection recorded; envelope processing, controls, calibration, validity not recorded; structural mapping not applicable

### Data level

L0 raw instrument files. L1a peptide identification; L1b uptake per state, time and replicate; L1c fully deuterated controls or maximum-uptake estimates; L1d calibrated values (separate runs; uncorrected values kept); L1 technical reproducibility. L2 validity, statistical tests, classes and residue projection. L3 mapping to structural models.

- Field: `entry: artifacts[].level; workflow stages`

### Identification (L1a)

How peptides were identified before uptake analysis: software, sequence database, search parameters, acceptance criteria and curation, with the peptide map.

- Field: `hdx.peptide_workflow.identification`
- Example: Byonic 3.2 / Byologic 3.2; deposited FASTA; 237 peptides

### Envelope processing (L1b)

How deuterated isotope envelopes were extracted and evaluated: software, method, quality criteria and manual validation, with per-charge evidence. Separate from identification.

- Field: `hdx.peptide_workflow.envelope_processing`
- Example: not recorded: per-charge evidence is in the deposited ExMS2 tables but not yet normalized

### Canonical table

A flat CSV written by the registry with one column per field of the stage's row definition, referenced from the record with a column mapping. Arrays are joined with ';', booleans are true/false, null is an empty cell.

- Field: `hdx.peptide_workflow.<stage>.details.<table> (source, columns)`
- Code: `pipeline/workflow_v03.py`
- Example: tables/hdx_02vo199i/differential.csv

## Peptides and uptake

### Peptide

A proteolytic peptide identified and tracked across states and times, with start and end in construct numbering.

- Field: `view: peptides[] (id, start, end, seq)`
- Tier: copied
- Example: p001 VVDPDIF, construct 5–11

### Deuterium uptake

Mass increase of a peptide after labeling, relative to the undeuterated peptide, for one state, replicate and time. Not corrected for back-exchange.

- Field: `view: uptake[state][peptide][] = [time_bin, replicate, time_s, uptake_da_uncorrected, uptake_corrected]`
- Unit: Da
- Tier: copied, then charge states merged here
- Computed as: Uptake per charge state is read from the processed tables (ExMS2 'Delta Mass', centroid shift), then charge states are merged (see Charge-state merging).
- Code: `pipeline/build_registered.py: parse_exms2, parse_hdexaminer, merge`
- Example: p001, KD, 30 s, replicate 1: 2.8865 Da

### Charge-state merging

Combination of the uptake values of one peptide's charge states into one value per state, replicate and time.

- Field: `view: parameters.merge`
- Tier: computed here
- Computed as: Weighted mean over charge states; weight = summed isotope-envelope amplitudes (ExMS2). Equal weights when the export has no intensities.
- Code: `pipeline/build_registered.py: merge`

### Exchangeable amides (N_ex)

Theoretical maximum number of backbone amide deuterons a peptide can retain.

- Field: `view: peptides[].n_ex`
- Tier: computed here
- Computed as: N_ex = length − 2 − (prolines after position 2). The first two residues are assumed to back-exchange completely; proline has no amide hydrogen.
- Code: `pipeline/build_registered.py: n_exchangeable`
- Example: VVDPDIF: 7 − 2 − 1 = 4

### % of theoretical maximum

Uptake as a percent of N_ex; puts peptides of different length on one scale. Not corrected for back-exchange.

- Tier: computed here
- Computed as: uptake / N_ex × 100
- Code: `web/src/hdx/PeptideExplorer.tsx: UptakePlot`

### Fully deuterated control

Uptake of a maximally labeled sample, used to correct for back-exchange.

- Field: `view: fd[state][peptide]`
- Unit: Da
- Tier: copied
- Example: none deposited (HPK1)

### Back-exchange

Deuterium lost to solvent during quench, digestion and chromatography. Uptake values in this registry are not corrected for it unless a corrected value is stored separately.

- Field: `uptake row column 'uptake_corrected' (null when not corrected)`

### Sequence coverage

Fraction of construct residues contained in at least one peptide.

- Field: `view: summary.coverage`
- Tier: computed here
- Computed as: residues covered / construct length
- Code: `pipeline/build_registered.py: build_experiment`
- Example: 0.969

### Redundancy

Mean number of peptides covering each covered residue.

- Field: `view: summary.redundancy`
- Tier: computed here
- Computed as: sum of peptide lengths / residues covered
- Code: `pipeline/build_registered.py: build_experiment`
- Example: 11.66

### Per-residue coverage

Number of peptides with data in both compared states that contain a residue, at the selected time.

- Tier: computed here
- Computed as: Count of peptides with start ≤ residue ≤ end and uptake in both states at the selected time (any time for 'largest |ΔD|').
- Code: `web/src/hdx/diff.ts: coverageAt`
- Example: up to 26 peptides (HPK1)

### Replicate SD

Spread of replicate uptake values for one peptide, state and time.

- Field: `view: reproducibility[state] (median_sd_da, p95_sd_da, pooled_sd_da)`
- Unit: Da
- Tier: computed here
- Computed as: Sample SD over replicates (≥ 2) per peptide, state and time; summarized as median, 95th percentile and pooled SD = √(mean SD²).
- Code: `pipeline/build_registered.py: build_experiment`
- Example: KD median 0.0499 Da

## Comparisons and classes

### Comparison

Two states A and B of the same entry. All differences are B minus A.

- Field: `view: comparisons[] (a, b)`
- Example: A = kinase domain (KD); B = full-length HPK1

### ΔD

Difference in mean uptake between the two states for one peptide and time.

- Field: `view: comparisons[].results[peptide][] = [time_bin, ΔD, p, significant]`
- Unit: Da
- Tier: computed here
- Computed as: ΔD = mean uptake(B) − mean uptake(A), over the replicates at that time.
- Code: `web/src/hdx/diff.ts: compute; pipeline/build_registered.py: test_cell`

### ΔD per amide

ΔD divided by the peptide's exchangeable amides.

- Unit: Da per amide
- Tier: computed here
- Computed as: ΔD / N_ex
- Code: `web/src/hdx/diff.ts: project`

### Δ%D

ΔD as a percent of the theoretical maximum. Not corrected for back-exchange.

- Unit: %
- Tier: computed here
- Computed as: ΔD / N_ex × 100
- Code: `web/src/hdx/PeptideExplorer.tsx (display); web/src/hdx/diff.ts: compute (threshold)`

### Testable cell

A peptide and time with at least 2 replicates in both states. Other cells are not tested. A cell whose replicate values are identical in both states has no p value and is not significant.

- Tier: computed here
- Code: `web/src/hdx/diff.ts: compute`

### Significance test

Two-sided two-sample t-test on replicate uptake, B vs A: Student (equal variance), Welch (unequal variance), or hybrid (Welch plus a global ΔD limit). Readers can change the test and thresholds on the Explore tab.

- Field: `view: comparisons[].criteria (test, alpha, min_abs_da, min_abs_pct)`
- Tier: computed here
- Code: `web/src/hdx/diff.ts: ttest, compute`
- Example: hybrid, α = 0.01

### Hybrid test

A cell is significant if the Welch p < α and |ΔD| exceeds a limit set by the pooled replicate variance of the whole comparison.

- Field: `view: comparisons[] (s_pooled_da, df, limit_da)`
- Unit: Da (limit)
- Tier: computed here
- Computed as: limit = t(1 − α/2, df = 2n − 2) × s_pooled × √(2/n); s_pooled = √(mean replicate variance over all testable cells and both states); n = replicates per state.
- Code: `web/src/hdx/diff.ts: compute; pipeline/build_registered.py: build_experiment`
- Example: n = 3, df = 4, s_pooled = 0.3058 Da, limit = 1.1497 Da

### ΔD and Δ%D thresholds

Optional minimum effect sizes applied after the test.

- Field: `view: comparisons[].criteria.min_abs_da, min_abs_pct`
- Computed as: significant only if |ΔD| ≥ min_abs_da and |ΔD| / N_ex × 100 ≥ min_abs_pct (each when set)
- Code: `web/src/hdx/diff.ts: compute`
- Example: off (HPK1 default)

### Peptide class

Summary of a peptide's significant cells over all tested times. Protected: lower uptake in B. Deprotected: higher uptake in B. Mixed: both directions at different times. No significant difference: no significant cell. Not tested: no testable cell. Classes depend on the chosen test and thresholds and are exploratory. Colors: protected blue, deprotected red, mixed purple, no significant difference grey; not tested is hatched or dotted, never a flat fill.

- Field: `view: comparisons[].classes; .counts`
- Tier: computed here
- Computed as: protected if some significant ΔD < 0 and none > 0; deprotected if some > 0 and none < 0; mixed if both; otherwise no significant difference.
- Code: `web/src/hdx/diff.ts: classify; pipeline/build_registered.py: classify`
- Example: HPK1 default: protected 29, deprotected 5, mixed 0, no significant difference 197, not tested 6

### Largest |ΔD| over time

For each peptide, the time with the largest absolute ΔD; used by plots when no single time is chosen.

- Tier: computed here
- Code: `web/src/hdx/diff.ts: pick`

### Residue projection

Assignment of peptide results to residues. Only a peptide's exchangeable span (residue 3 to its end) is used.

- Field: `view: parameters.projection; view: comparisons[].residue`
- Tier: computed here
- Computed as: Average of overlapping peptides (default): class = the single significant class among covering peptides, mixed if they disagree, otherwise no significant difference; value = Σ(w·ΔD/N_ex) / Σw with w = 1/peptide length. Alternatives: shortest covering peptide, or covering peptide with the lowest p.
- Code: `web/src/hdx/diff.ts: project; pipeline/build_registered.py: project`

### Reproduction of the authors' calls

Number of peptide-time cells where this repository's significance call equals the authors' own call, with the authors' criteria.

- Field: `view: comparisons[].authors_agreement (agree, total)`
- Tier: computed here
- Code: `pipeline/build_registered.py: build_experiment`
- Example: PI4KA (PXD066213): 2002 of 2002

### Settings in the link

The Explore tab keeps its settings (comparison, time, test, thresholds, projection, coloring) in the page link, so a shared link opens the same view. Every CSV download adds the same settings as columns.

- Field: `#/entry/<id>/explore?comp=…&t=…&test=…&p=…&da=…&pct=…&proj=…&color=…&units=…`
- Code: `web/src/hdx/PeptideExplorer.tsx: readSettings, writeSettings`
- Example: #/entry/hdx_02vo199i/explore?t=t3&test=welch&p=0.01

## Files and provenance

### Artifact

A file in the source archive that the entry uses or cites. Files stay in the archive; the record holds a pointer.

- Field: `entry: artifacts[] (name, level, role, uri, size_bytes, sha256, license)`
- Tier: copied
- Example: search/HPK_Kinasedomain_shapedGradient_TABdelimited.txt (identification)

### Data level

L0 raw instrument files; L1 processed data (peptide identification, uptake per state, time and replicate, fully deuterated controls, calibrated values); L2 statistical tests, classes and residue projection; L3 mapping to structural models.

- Field: `entry: artifacts[].level`
- Example: L0 (mzXML), L1 (ExMS2 tables)

### Federated raw data

L0 files are referenced by archive URL and size and are not mirrored by the registry.

- Field: `entry: artifacts[] with level L0`
- Example: 40 files, 57.96 GB, held at MassIVE MSV000094133

### SHA-256

Checksum of a file, computed when the registry downloads it; null when the file was not downloaded.

- Field: `entry: artifacts[].sha256; sources.lock.json`
- Tier: computed here

### Run

One software step, with its inputs, outputs, version and parameters.

- Field: `entry: runs[]; view: runs[]`
- Example: msconvert 3.0.19256 (mzXML); ExMS2 (extracted ion chromatograms and centroids)

### Derivation

Provenance record of one displayed value or plot: input files and fields, runs, operation, code location, check command, tier and raw-data status.

- Field: `view: derivations[]`
- Example: plot:uptake

### Copied

Tier of a value read verbatim from an archived file; verify by checksum and field.

- Field: `view: derivations[].tier = 'copied'`

### Computed here

Tier of a value produced by this repository's code from archived files; rerun the build to reproduce.

- Field: `view: derivations[].tier = 'computed'`

### Rerun possible from raw data

Whether the processing chain behind a value could be rerun from the raw instrument files: yes (raw files archived and every step recorded; the rerun has not been done here), raw input not found (an input has no known location), or deposited file (the authors' file; rerunning it is outside this registry). Distinct from reproducibility, which here means replicate spread (L1).

- Field: `view: derivations[].raw = 'pipelines' | 'blocked' | 'deposited'`

### Source lock

Pinned list of every external input with URL, SHA-256, size and license.

- Field: `sources.lock.json`
- Code: `pipeline/fetch.py`

## Reporting checklist

### Checklist item

One reporting item after the HDX-MS summary table recommended by Masson et al. 2019 (Nat. Methods 16, 595), plus identity and provenance items, with its value, status and source.

- Field: `entry: checklist[] (key, label, status, value, source, note)`
- Code: `pipeline/build_registered.py: checklist`
- Example: ph: Labeling pH, reported, 7.1, paper

### Status: reported

Stated in the archive record or the paper; copied with its source.

- Field: `entry: checklist[].status`

### Status: computed here

Calculated by this repository from the deposited files.

- Field: `entry: checklist[].status`

### Status: inferred

Not stated by the authors; inferred by the curator and awaiting confirmation.

- Field: `entry: checklist[].status`

### Status: conflict

Sources disagree; both values are shown.

- Field: `entry: checklist[].status`

### Status: not reported

Not stated in the archive record or the paper.

- Field: `entry: checklist[].status`

## Planned

- **Per-step condition blocks (labeling, quench, digestion, LC, MS) with typed fields** (planned): Conditions are stored as value + source today.
- **Envelope rows and EX1-like (bimodal) envelope flags** (planned): Needs per-charge evidence normalized from ExMS2 and HDExaminer exports.
- **PRIDE-linked submission record (upload, file associations, import runs, review)** (planned): A separate record type, not part of entry or view records.
- **Term identifiers (ontology terms for methods, software, units)** (planned): Methods use a controlled list today.
- **LICENSE file for the code and CITATION.cff** (planned): Deferred until the copyright holder and author line are decided.
- **ORCID iDs for contributors and a ROR iD for the publisher** (planned): Fields exist; values to be supplied.

## Open questions

- Replicate type (technical or biological) for the current datasets is not stated by the authors. For: authors.

## Display fields

Fields used only to draw the site and not defined here: view: chain, tracks, grouping, members, structures (empty in v0.3), author_lanes (copied values shown as an extra lane), uptake_columns, metrics.

## Field reference (schema 0.3.0)

Every field of the entry and view schemas. Filled: number of current records that hold a value (for canonical table rows: records that reference the table as CSV).

### Entry record

| Field | Type | Allowed values | Required | Filled | Description |
| --- | --- | --- | --- | --- | --- |
| `schema_version` | constant "0.3.0" |  | yes | 3/3 | Version of the record format (MAJOR.MINOR.PATCH). A minor version adds fields; a major version removes or redefines fields. It describes the file layout, not the data, and changes only when the schema changes. |
| `id` | string |  | yes | 3/3 | Registry identifier of the entry, minted once at registration and stored in pipeline/ids.json. It never changes: new revisions and changes to data or metadata keep it. Only a new experiment receives a new ID. |
| `kind` | one of | hdx, structure | yes | 3/3 | hdx: an HDX-MS experiment. structure: a reference structure, kept as its own entry, linked from HDX entries and updated independently. An HDX entry does not require a structure; without one, values are drawn on the sequence. |
| `state` | one of | new, active, deleted | yes | 3/3 | Lifecycle of the entry ID. new: registered, no active revision yet. active: has an active revision, shown on the site. deleted: withdrawn; the ID is kept and never reused. |
| `revision` | object |  | yes | 3/3 | Version of the entry's content. A new revision is made when any stored value, condition, file or analysis parameter changes; changes to site wording do not make one. The active revision is shown by default; earlier revisions stay listed and viewable, marked superseded. |
| `revision.revision_number` | integer |  | yes | 3/3 | Sequence number of the revision, starting at 1. |
| `revision.parent_revision_id` | string or null |  | yes | 0/3 | The revision this one replaces; null for the first. |
| `revision.state` | one of | pending, in_review, active, rejected, archived | yes | 3/3 | Review status of the revision. pending: drafted. in_review: under review. active: the revision shown on the site (one per entry). rejected: not accepted. archived: superseded by a later active revision; still viewable. |
| `revision.published_at` | string or null |  |  | 3/3 | Date the revision was published (ISO 8601). |
| `revision.change_summary` | string or null |  |  | 3/3 |  |
| `revision.code_commit` | string or null |  |  | 3/3 | Git commit of this repository's code that built the revision (https://github.com/aburnim/prototype-hdx-data-repo). |
| `revision.code_state` | one of | clean, uncommitted changes, not recorded |  | 3/3 | Whether the build ran on committed code. |
| `title` | string |  | yes | 3/3 |  |
| `method` | one of | HDX-MS (peptide level), HDX-MS (intact protein), X-RAY DIFFRACTION, ELECTRON MICROSCOPY, SOLUTION NMR | yes | 3/3 | Experimental technique. HDX entries: HDX-MS (peptide level) or HDX-MS (intact protein). Structure entries: the PDBx/mmCIF _exptl.method value. |
| `method_source` | one of | archive record, paper, PDB, curator |  | 3/3 | Where the method was read: the archive record (PRIDE, MassIVE, Zenodo), the paper, the PDB entry (_exptl.method), or the curator. |
| `polymer_entities` | array |  | yes | 3/3 |  |
| `polymer_entities[]` | object |  |  | 3/3 |  |
| `polymer_entities[].id` | string |  | yes | 3/3 |  |
| `polymer_entities[].description` | string |  | yes | 3/3 |  |
| `polymer_entities[].construct` | string or null |  |  | 3/3 | Curator's description of the measured construct and where each part was read (deposited FASTA, paper). The measured sequence is in sequence. |
| `polymer_entities[].sequence` | string |  | yes | 3/3 |  |
| `polymer_entities[].source_organisms` | array |  | yes | 3/3 |  |
| `polymer_entities[].mutations` | array |  | yes | 1/3 | Substitutions relative to UniProt, written UniProt residue, UniProt position, measured residue (e.g. T165E); positions use UniProt numbering. |
| `polymer_entities[].mutations[]` | string |  |  | 1/3 |  |
| `polymer_entities[].uniprot_mappings` | array |  | yes | 3/3 | Construct-to-UniProt correspondence: accession, mapped ranges in both numberings, and substitutions. Computed by aligning the measured sequence to the pinned UniProt sequence (matching blocks longer than 5 residues). |
| `hdx` | object |  |  | 3/3 | Extension: HDX experimental block, one record per sample (construct, replicate, labeling conditions), modeled on crystallography.crystals[]. |
| `hdx.samples` | array |  |  | 3/3 |  |
| `hdx.samples[]` | object |  |  | 3/3 |  |
| `hdx.samples[].id` | string |  | yes | 3/3 |  |
| `hdx.samples[].polymer_entity` | string |  | yes | 3/3 |  |
| `hdx.samples[].measurement` | integer or string or null |  |  | 0/3 | index of the measurement within its construct, or 'mean' |
| `hdx.samples[].mean_of_rows` | array |  |  | 0/3 | source rows a mean averages, identified by recomputation |
| `hdx.samples[].mean_of_rows[]` | string |  |  | 0/3 |  |
| `hdx.samples[].mean_check_max_abs_error` | number |  |  | 0/3 |  |
| `hdx.samples[].conditions_differ` | boolean |  |  | 0/3 | the averaged measurements differ in pH, temperature or buffer |
| `hdx.samples[].library` | string |  |  | 0/3 |  |
| `hdx.samples[].pH` | number or null |  |  | 3/3 |  |
| `hdx.samples[].pH_labels` | array |  |  | 0/3 |  |
| `hdx.samples[].pH_labels[]` | string |  |  | 0/3 |  |
| `hdx.samples[].merged_pH_series` | boolean |  |  | 0/3 |  |
| `hdx.samples[].temperature_kelvin` | number or null |  |  | 2/3 |  |
| `hdx.samples[].buffer` | string or null |  |  | 3/3 |  |
| `hdx.samples[].labeling_times_s` | array |  |  | 3/3 |  |
| `hdx.samples[].labeling_times_s[]` | number or null |  |  | 3/3 |  |
| `hdx.samples[].source` | object |  | yes | 3/3 |  |
| `hdx.peptide_map` | object |  |  | 0/3 | Extension: peptide count and coverage, with the identification run (L1a). |
| `hdx.peptide_workflow` | object |  |  | 3/3 | Peptide HDX workflow. Every stage has an explicit reporting/performance status, including absent controls or analyses. Raw instrument files remain entry artifacts at L0. Not recorded does not mean not performed. |
| `hdx.peptide_workflow.identification` | object |  | yes | 3/3 | L1a identification of peptides before deuterated uptake analysis. Recorded means some evidence is available, not that all metadata are known. Search settings are distinct from acceptance thresholds. |
| `hdx.peptide_workflow.identification.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.runs` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.identification.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.input_labeling` | one of | undeuterated, labeled, not recorded |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.software` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.software[]` | object |  |  | 3/3 | One actual tool and its role. Version may be null when not recorded. A repository commit must not be assigned to other tools in the same workflow. |
| `hdx.peptide_workflow.identification.details.software[].name` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.software[].version` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.software[].role` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.strategy` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database` | object |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.name` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.version` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source.artifact` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.details.sequence_database.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.sequence_database.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.search_parameters` | object |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[]` | object |  |  | 3/3 | Declared acceptance or statistical rule, not a schema-selected scientific threshold. Null means the threshold was not recorded. |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].name` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].operator` | one of | <, <=, =, >=, >, in, custom, not recorded | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].value` | number or string or array or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].unit` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].scope` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.artifact` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria[].source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.acceptance_criteria_status` | one of | recorded, not recorded |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.curation` | object |  |  | 3/3 | Curation or envelope review history. A CLEANED filename alone does not establish the reviewer, criteria or individual decisions. |
| `hdx.peptide_workflow.identification.details.curation.status` | one of | performed, not performed, not recorded | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.curation.method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.reviewer` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.reviewed_at` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record.artifact` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.details.curation.record.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.curation.record.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map` | object |  |  | 3/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.identification.details.peptide_map.source` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.identification.details.peptide_map.source.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.details.peptide_map.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[]` | object |  |  | 3/3 | L1a map row in one-based inclusive construct numbering. Preserve excluded candidates. Evidence can select MS/MS scans, scores and source identification rows. |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].id` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].polymer_entity` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].start` | integer |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].end` | integer |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].sequence` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].evidence[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].flags` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].flags[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].decision` | one of | accepted, excluded, unresolved, not recorded | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.peptide_map.records[].reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.identification.details.notes` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.envelope_processing` | object |  | yes | 3/3 | L1b upstream extraction and evaluation of deuterated envelopes, before charge merging. Record software for each actual role and decisions for rejected envelopes. |
| `hdx.peptide_workflow.envelope_processing.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.envelope_processing.reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.envelope_processing.runs` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.envelope_processing.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.envelope_processing.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.software` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.software[]` | object |  |  | 0/3 | One actual tool and its role. Version may be null when not recorded. A repository commit must not be assigned to other tools in the same workflow. |
| `hdx.peptide_workflow.envelope_processing.details.software[].name` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.software[].version` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.software[].role` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.extraction_method` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.uptake_method` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.parameters` | object |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[]` | object |  |  | 0/3 | Declared acceptance or statistical rule, not a schema-selected scientific threshold. Null means the threshold was not recorded. |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].name` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].operator` | one of | <, <=, =, >=, >, in, custom, not recorded | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].value` | number or string or array or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].unit` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].scope` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.artifact` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria[].source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.quality_criteria_status` | one of | recorded, not recorded |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation` | object |  |  | 0/3 | Curation or envelope review history. A CLEANED filename alone does not establish the reviewer, criteria or individual decisions. |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.status` | one of | performed, not performed, not recorded | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.reviewer` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.reviewed_at` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.artifact` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.manual_validation.record.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes` | object |  |  | 0/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[]` | object |  |  | 0/3 | L1b per-charge envelope evidence. Null time with explicit control_type replaces infinite time. Preserve rejected envelopes and their evidence. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].id` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].peptide` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].sample` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].state` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].replicate` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].time_s` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].control_type` | one of | labeling, undeuterated, fully deuterated, internal reporter, other | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].charge` | integer |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].retention_time_s` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum` | object |  | yes | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].spectrum.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].uptake_da` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].scores` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].scores[]` | object |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].scores[].name` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].scores[].value` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].scores[].unit` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].flags` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].flags[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].decision` | one of | accepted, excluded, unresolved, not recorded | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.envelopes.records[].reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.envelope_processing.details.notes` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake` | object |  | yes | 3/3 | L1b uptake by state, time, replicate and peptide after charge merging; retain per-charge evidence upstream. |
| `hdx.peptide_workflow.uptake.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.uptake.runs` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.uptake.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.uptake.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.identification_runs` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.identification_runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.envelope_processing_runs` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.envelope_processing_runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.charge_merge_method` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.time_grouping_method` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.parameters` | object |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements` | object |  |  | 3/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.uptake.details.measurements.source` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.uptake.details.measurements.source.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.uptake.details.measurements.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[]` | object |  |  | 3/3 | L1b charges-merged observation. State, actual time, replicate and peptide remain explicit. Null uptake is missing, never replaced by zero. |
| `hdx.peptide_workflow.uptake.details.measurements.records[].id` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].peptide` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].sample` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].state` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].replicate` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].time_s` | number |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].time_bin` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].charges` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].charges[]` | integer |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].envelope_ids` | array |  | yes | 3/3 | Envelope rows merged into this value; empty when per-charge envelope rows are not normalized (envelope processing not recorded). |
| `hdx.peptide_workflow.uptake.details.measurements.records[].envelope_ids[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].uptake_da` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].value_status` | one of | reported, no value reported, excluded | yes | 3/3 |  |
| `hdx.peptide_workflow.uptake.details.measurements.records[].reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.controls` | object |  | yes | 3/3 | L1c optional maximally labeled controls, alternative maximum-uptake estimates or internal reporter metadata. If absent, explicitly report not performed or not recorded. |
| `hdx.peptide_workflow.controls.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.controls.reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.controls.runs` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.sources` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.sources[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.controls.sources[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.controls.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.method` | one of | fully deuterated, estimated maximum, internal reporters, combined, other |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.preparation` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.d2o_fraction` | number or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.saturation_evidence` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.baseline_method` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.pooling_method` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.alternative_estimation_method` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements` | object |  |  | 0/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.controls.details.measurements.source` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.controls.details.measurements.source.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.controls.details.measurements.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[]` | object |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].id` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].peptide` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].sample` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].state` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].replicates` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].replicates[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].kind` | one of | fully deuterated, estimated maximum, internal reporter, other | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].uptake_da` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].uncertainty_da` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].evidence[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].flags` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.controls.details.measurements.records[].flags[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.controls.details.limitations` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration` | object |  | yes | 3/3 | L1d calibration branches. Each correction has a separate run and parameters. Corrections never overwrite inputs. |
| `hdx.peptide_workflow.calibration.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.calibration.reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.calibration.runs` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.sources[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[]` | object |  |  | 0/3 | L1d separate correction execution. Distinct input/output selectors are required even within one file. Original uncorrected measurements remain addressable. Reanalysis uses retained inputs; an algebraic inverse is not promised. |
| `hdx.peptide_workflow.calibration.details.corrections[].id` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].run` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].method` | one of | FD normalization, internal exchange reporter, other | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].formula` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].parameters` | object |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements` | object |  | yes | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].input_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements` | object |  | yes | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncorrected_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].controls[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements` | object |  | yes | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].output_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].preserves_inputs` | constant true |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].missing_control_policy` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].zero_time_policy` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].uncertainty_method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].limitations` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements` | object |  | yes | 0/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[]` | object |  |  | 0/3 | A separate L1d observation with explicit L1b parent. Unit and calibration scale must be stated. |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].id` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].input_observation` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].peptide` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].sample` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].state` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].replicate` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].time_s` | number |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].value` | number or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].unit` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].correction_run` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].control_ids` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].control_ids[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.calibration.details.corrections[].measurements.records[].reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.reproducibility` | object |  | yes | 3/3 | L1 technical reproducibility of measurements, separate from L2 validity and differential inference. |
| `hdx.peptide_workflow.reproducibility.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.runs` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.reproducibility.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.reproducibility.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.level` | constant "L1" |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.replicate_type` | one of | technical, biological, mixed, not recorded |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.experimental_unit` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.grouping` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.method` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.input_measurements` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.input_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary` | object |  |  | 3/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.reproducibility.details.summary.source` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.reproducibility.details.summary.source.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.reproducibility.details.summary.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[]` | object |  |  | 3/3 | L1 technical reproducibility cell. Replicate counts must describe independent experimental units, not charge states. |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].peptide` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].sample` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].state` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].time_s` | number |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].replicate_ids` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].replicate_ids[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].n` | integer |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].mean` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].sd` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].unit` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].input_observations` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.reproducibility.details.summary.records[].input_observations[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity` | object |  | yes | 3/3 | L2 valid/excluded/not-tested decisions about L1 measurements. Significance is not a validity filter. |
| `hdx.peptide_workflow.validity.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.validity.reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.validity.runs` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.sources` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.sources[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.validity.sources[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.validity.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[]` | object |  |  | 0/3 | Declared acceptance or statistical rule, not a schema-selected scientific threshold. Null means the threshold was not recorded. |
| `hdx.peptide_workflow.validity.details.criteria[].name` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].operator` | one of | <, <=, =, >=, >, in, custom, not recorded | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].value` | number or string or array or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].unit` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].scope` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].method` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source.artifact` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.validity.details.criteria[].source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria[].source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.criteria_status` | one of | recorded, not recorded |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.input_measurements` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.validity.details.input_measurements.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.input_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.validity.details.input_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.input_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.input_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.input_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions` | object |  |  | 0/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.validity.details.decisions.source` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.validity.details.decisions.source.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.validity.details.decisions.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[]` | object |  |  | 0/3 | L2 validity decision about an L1 observation. An accepted observation may still have no significant differential result. |
| `hdx.peptide_workflow.validity.details.decisions.records[].observation` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].decision` | one of | accepted, excluded, not tested | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].criteria` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].criteria[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].flags` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.validity.details.decisions.records[].flags[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.validity.details.notes` | string or null |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential` | object |  | yes | 3/3 | L2 differential testing and peptide classification from stated input validity decisions and uptake version. Does not claim mechanical rigidity or validated error control. |
| `hdx.peptide_workflow.differential.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.differential.runs` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.differential.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.differential.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.analysis_status` | one of | exploratory, source reported |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.test` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.alpha` | number or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.effect_threshold` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.replicate_selection` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.pairing` | one of | paired, unpaired, not recorded |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.multiple_testing` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.sign_convention` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.classification_rule` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.validity_runs` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.validity_runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.input_measurements` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.differential.details.input_measurements.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.input_measurements.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.differential.details.input_measurements.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.input_measurements.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.input_measurements.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.input_measurements.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results` | object |  |  | 3/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.differential.details.results.source` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.differential.details.results.source.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.differential.details.results.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results.records` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[]` | object |  |  | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].peptide` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].state_a` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].state_b` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].time_s` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].time_bin` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].delta` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].unit` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].n_a` | integer or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].n_b` | integer or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].p_value` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].significant` | boolean or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].class` | one of | protected, deprotected, mixed, no significant difference, not tested | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].input_observations` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].input_observations[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.differential.details.results.records[].reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.differential.details.limitations` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection` | object |  | yes | 3/3 | L2 residue projection from overlapping peptides in construct coordinates, independent of any structure. Resolution remains limited by peptides and the projection model. |
| `hdx.peptide_workflow.projection.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.projection.runs` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.sources` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.sources[]` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.projection.sources[].artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.projection.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details` | object or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.analysis_status` | one of | exploratory, source reported |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.method` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.exchangeable_span` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.overlap_rule` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.weighting` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.time_aggregation` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.differential_runs` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.differential_runs[]` | string |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results` | object |  |  | 3/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.projection.details.results.source` | object |  |  | 3/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.projection.details.results.source.artifact` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.projection.details.results.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details.results.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details.results.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details.results.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details.results.records` | array |  |  | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[]` | object |  |  | 3/3 | L2 projection from overlapping peptides. A numeric summary need not represent a single time or individual-amide measurement. |
| `hdx.peptide_workflow.projection.details.results.records[].polymer_entity` | string |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].construct_position` | integer |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].class` | one of | protected, deprotected, mixed, no significant difference, not tested | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].value` | number or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].unit` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].peptides` | array |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].peptides[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.projection.details.results.records[].time_scope` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.projection.details.limitations` | string or null |  |  | 3/3 |  |
| `hdx.peptide_workflow.structural_mapping` | object |  | yes | 3/3 | L3 mapping to structural models, not agreement or validation. Residue projection is L2 and does not require a coordinate model. |
| `hdx.peptide_workflow.structural_mapping.status` | one of | recorded, not recorded, not performed, not applicable | yes | 3/3 |  |
| `hdx.peptide_workflow.structural_mapping.reason` | string or null |  | yes | 3/3 |  |
| `hdx.peptide_workflow.structural_mapping.runs` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources` | array |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources[]` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.structural_mapping.sources[].artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.structural_mapping.sources[].selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources[].selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources[].selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.sources[].selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details` | object or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.level` | constant "L3" |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.purpose` | constant "mapping to structural models" |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.method` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.projection_runs` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.projection_runs[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings` | object |  |  | 0/3 | Inline records or an exact external table and a mapping of every canonical column to its source field. External bytes require separate validation against the row definition. |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source` | object |  |  | 0/3 | Exact artifact and optional field/row selector. IDs resolve within the owning entry. A reference does not establish accessibility or byte integrity. |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.artifact` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.selector.fields` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.selector.fields[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.selector.rows` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.source.selector.rows[]` | string |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records` | array |  |  | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[]` | object |  |  | 0/3 | L3 mapping to a structural model. Mapping establishes neither identity of experimental conditions nor structural validation. |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].polymer_entity` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].construct_position` | integer |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].reference_entry` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].reference_model` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].label_asym_id` | string |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].label_seq_id` | integer or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].auth_asym_id` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].auth_seq_id` | integer or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].insertion_code` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].status` | one of | matched, mismatch, unmapped | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.mappings.records[].reason` | string or null |  | yes | 0/3 |  |
| `hdx.peptide_workflow.structural_mapping.details.limitations` | string or null |  |  | 0/3 |  |
| `artifacts` | array |  | yes | 3/3 |  |
| `artifacts[]` | object |  |  | 3/3 |  |
| `artifacts[].id` | string |  | yes | 3/3 |  |
| `artifacts[].name` | string |  | yes | 3/3 |  |
| `artifacts[].level` | one of | L0, L1, L2, L3 | yes | 3/3 |  |
| `artifacts[].type` | one of | model, structure_factors, fasta, other | yes | 3/3 |  |
| `artifacts[].format` | string |  |  | 3/3 |  |
| `artifacts[].uri` | string |  | yes | 3/3 |  |
| `artifacts[].size_bytes` | integer |  |  | 3/3 |  |
| `artifacts[].sha256` | string or null |  | yes | 3/3 |  |
| `artifacts[].license` | string |  |  | 3/3 | License of the file, as an SPDX identifier: the archive's license for deposited files, CC0-1.0 for files written by this registry. |
| `artifacts[].stored` | boolean |  |  | 3/3 |  |
| `artifacts[].processing_roles` | array |  |  | 0/3 | Optional roles for multi-level files; broad artifact.level remains L0-L3. Selectors separate the content used by runs. |
| `artifacts[].processing_roles[]` | one of | L0, L1a, L1b, L1c, L1d, L1 technical reproducibility, L2, L3 |  | 0/3 |  |
| `runs` | array |  | yes | 3/3 |  |
| `runs[]` | object |  |  | 3/3 |  |
| `runs[].id` | string |  | yes | 3/3 |  |
| `runs[].software_name` | string |  | yes | 3/3 |  |
| `runs[].software_version` | string or null |  | yes | 3/3 |  |
| `runs[].command` | string or null |  |  | 3/3 |  |
| `runs[].parameters` | object or null |  |  | 3/3 | Generic legacy parameters. Structured peptide workflow details additionally document method-specific metadata and missing information. |
| `runs[].inputs` | array |  | yes | 3/3 |  |
| `runs[].inputs[]` | object |  |  | 3/3 |  |
| `runs[].inputs[].artifact` | string |  |  | 3/3 |  |
| `runs[].inputs[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `runs[].inputs[].selector.fields` | array |  |  | 0/3 |  |
| `runs[].inputs[].selector.fields[]` | string |  |  | 0/3 |  |
| `runs[].inputs[].selector.rows` | array |  |  | 0/3 |  |
| `runs[].inputs[].selector.rows[]` | string |  |  | 0/3 |  |
| `runs[].outputs` | array |  | yes | 3/3 |  |
| `runs[].outputs[]` | object |  |  | 3/3 |  |
| `runs[].outputs[].artifact` | string |  |  | 3/3 |  |
| `runs[].outputs[].model` | string |  |  | 3/3 |  |
| `runs[].outputs[].selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `runs[].outputs[].selector.fields` | array |  |  | 0/3 |  |
| `runs[].outputs[].selector.fields[]` | string |  |  | 0/3 |  |
| `runs[].outputs[].selector.rows` | array |  |  | 0/3 |  |
| `runs[].outputs[].selector.rows[]` | string |  |  | 0/3 |  |
| `runs[].stage` | one of | identification, envelope_processing, uptake, controls, calibration, reproducibility, validity, differential, projection, structural_mapping |  | 0/3 |  |
| `undeclared_inputs` | array |  |  | 0/3 | Extension: sources a model depends on that cannot be registered as artifacts because no URI is known. |
| `undeclared_inputs[]` | string |  |  | 0/3 |  |
| `models` | array |  | yes | 3/3 |  |
| `models[]` | object |  |  | 3/3 |  |
| `models[].id` | string |  | yes | 3/3 |  |
| `models[].revision_number` | integer |  | yes | 3/3 |  |
| `models[].title` | string |  | yes | 3/3 |  |
| `models[].model_type` | one of | Single Conformer, Multiconformer, Ensemble, Deposited, HDX ΔG set, HDX differential set | yes | 3/3 | 'HDX ΔG set' and 'HDX differential set' are extensions: L2 interpretations without coordinates. |
| `models[].purpose` | one of | Model Building, Refinement, Reference | yes | 3/3 |  |
| `models[].model_source` | one of | pdb, ext | yes | 3/3 |  |
| `models[].authors` | array |  |  | 3/3 |  |
| `models[].authors[]` | string |  |  | 3/3 |  |
| `models[].run` | string |  |  | 3/3 |  |
| `models[].primary_artifact` | string |  |  | 0/3 |  |
| `models[].source` | object |  |  | 3/3 |  |
| `models[].source.artifact` | string |  |  | 3/3 |  |
| `models[].source.selector` | object |  |  | 0/3 | Extension: the fields and rows of a shared multi-row file that a link refers to. |
| `models[].source.selector.fields` | array |  |  | 0/3 |  |
| `models[].source.selector.fields[]` | string |  |  | 0/3 |  |
| `models[].source.selector.rows` | array |  |  | 0/3 |  |
| `models[].source.selector.rows[]` | string |  |  | 0/3 |  |
| `models[].residue_frame` | object |  |  | 0/3 | Extension: the reference model whose label_* numbering the residue data use. |
| `models[].residue_data` | array or null |  |  | 0/3 |  |
| `models[].residue_data[]` | object |  |  | 0/3 |  |
| `models[].residue_data[].sample` | string |  |  | 0/3 |  |
| `models[].residue_data[].label_asym_id` | string |  | yes | 0/3 |  |
| `models[].residue_data[].label_seq_id` | integer |  | yes | 0/3 |  |
| `models[].residue_data[].label_comp_id` | string |  | yes | 0/3 |  |
| `models[].residue_data[].auth_asym_id` | string |  |  | 0/3 |  |
| `models[].residue_data[].auth_seq_id` | integer |  |  | 0/3 |  |
| `models[].residue_data[].pdbx_pdb_ins_code` | string or null |  |  | 0/3 |  |
| `models[].residue_data[].dg` | number or null |  |  | 0/3 |  |
| `models[].residue_data[].kobs` | number or null |  |  | 0/3 |  |
| `models[].residue_data[].kint` | number or null |  |  | 0/3 |  |
| `models[].residue_data[].logpf` | number or null |  |  | 0/3 |  |
| `models[].residue_data[].too_slow` | boolean or null |  |  | 0/3 |  |
| `models[].site_data` | object |  |  | 0/3 | Extension: values for sites not assigned to residues. |
| `models[].ensemble_members` | integer |  |  | 0/3 |  |
| `models[].atom_count` | integer |  |  | 0/3 |  |
| `models[].modeled_residues` | integer |  |  | 0/3 |  |
| `models[].unique_protein_chains` | integer |  |  | 0/3 |  |
| `models[].metrics` | array |  | yes | 0/3 |  |
| `models[].metrics[]` | object |  |  | 0/3 |  |
| `models[].metrics[].key` | string |  | yes | 0/3 |  |
| `models[].metrics[].value` | number |  | yes | 0/3 |  |
| `models[].metrics[].unit` | string or null |  |  | 0/3 |  |
| `models[].metrics[].software_name` | string |  | yes | 0/3 |  |
| `models[].metrics[].software_version` | string or null |  |  | 0/3 |  |
| `models[].metrics[].source_field` | string |  |  | 0/3 |  |
| `external_refs` | object |  |  | 3/3 | Identifiers outside the registry. |
| `external_refs.pride` | string |  |  | 2/3 | PRIDE project accession of the deposited data. |
| `external_refs.massive` | string |  |  | 1/3 | MassIVE dataset accession of the deposited data. |
| `external_refs.zenodo` | string |  |  | 0/3 | Zenodo record ID of the deposited data. |
| `external_refs.data_doi` | string |  |  | 0/3 | DOI minted for the dataset itself, when the archive provides one. |
| `external_refs.doi` | string |  |  | 3/3 | DOI of the associated publication. |
| `external_refs.pmid` | string |  |  | 3/3 | PubMed ID of the associated publication. |
| `external_refs.pdb` | string |  |  | 0/3 | PDB ID (structure entries). |
| `view` | string |  | yes | 3/3 |  |
| `linked_entries` | array |  |  | 0/3 |  |
| `linked_entries[]` | object |  |  | 0/3 |  |
| `linked_entries[].entry` | string |  | yes | 0/3 |  |
| `linked_entries[].method` | string |  |  | 0/3 |  |
| `linked_entries[].basis` | string |  | yes | 0/3 |  |
| `extensions` | array |  | yes | 3/3 | Fields or values not defined in Dynamic PDB v0.2.0. |
| `extensions[]` | string |  |  | 3/3 |  |
| `citation` | string |  |  | 3/3 | Citation text of the associated publication. Its DOI and PubMed ID are in external_refs.doi and external_refs.pmid. |
| `ligands` | array |  |  | 0/3 | CCD codes of small molecules in a reference structure entry (kind structure), water excluded. They need not occur in the HDX samples; a structure ligand absent from the HDX sample is flagged on the site. Ligands in HDX samples are in hdx.samples[].ligand. |
| `ligands[]` | string |  |  | 0/3 |  |
| `registration` | object |  |  | 3/3 | How the entry was registered: the archive link, when it was read, and the archive record's title, submitters and publication date as deposited. |
| `registration.link` | string |  | yes | 3/3 |  |
| `registration.archive` | one of | PRIDE, MassIVE, Zenodo | yes | 3/3 |  |
| `registration.accession` | string |  | yes | 3/3 |  |
| `registration.retrieved` | string |  | yes | 3/3 |  |
| `registration.title` | string or null |  |  | 3/3 |  |
| `registration.submitters` | array |  |  | 3/3 |  |
| `registration.submitters[]` | string |  |  | 3/3 |  |
| `registration.publication_date` | string or null |  |  | 2/3 |  |
| `registration.dataset_file` | string |  |  | 3/3 |  |
| `registration.template_file` | string |  |  | 3/3 |  |
| `registration.sequence_checks` | array |  |  | 3/3 |  |
| `registration.sequence_checks[]` | string |  |  | 3/3 |  |
| `experiment_conditions` | object |  |  | 3/3 | Labeling, quench, digestion, chromatography and instrument conditions, each with its source. The core conditions are required at registration: each holds a value, or null with a reason and an author query. |
| `experiment_conditions.times_s` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.times_s.value` | string or number or array or null |  | yes | 3/3 |  |
| `experiment_conditions.times_s.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.times_s.kind` | string |  |  | 0/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.times_s.note` | string |  |  | 1/3 |  |
| `experiment_conditions.times_s.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.times_s.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.times_s.reason` | string |  |  | 0/3 | Why the value is null. |
| `experiment_conditions.times_s.author_query` | string |  |  | 0/3 | The question put to the authors for a null value. |
| `experiment_conditions.temperature_C` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.temperature_C.value` | string or number or array or null |  | yes | 2/3 |  |
| `experiment_conditions.temperature_C.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.temperature_C.kind` | string |  |  | 0/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.temperature_C.note` | string |  |  | 0/3 |  |
| `experiment_conditions.temperature_C.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.temperature_C.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.temperature_C.reason` | string |  |  | 1/3 | Why the value is null. |
| `experiment_conditions.temperature_C.author_query` | string |  |  | 1/3 | The question put to the authors for a null value. |
| `experiment_conditions.replicates` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.replicates.value` | string or number or array or null |  | yes | 3/3 |  |
| `experiment_conditions.replicates.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.replicates.kind` | string |  |  | 0/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.replicates.note` | string |  |  | 0/3 |  |
| `experiment_conditions.replicates.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.replicates.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.replicates.reason` | string |  |  | 0/3 | Why the value is null. |
| `experiment_conditions.replicates.author_query` | string |  |  | 0/3 | The question put to the authors for a null value. |
| `experiment_conditions.pH` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.pH.value` | string or number or array or null |  | yes | 3/3 |  |
| `experiment_conditions.pH.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.pH.kind` | string |  |  | 3/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.pH.note` | string |  |  | 0/3 |  |
| `experiment_conditions.pH.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.pH.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.pH.reason` | string |  |  | 0/3 | Why the value is null. |
| `experiment_conditions.pH.author_query` | string |  |  | 0/3 | The question put to the authors for a null value. |
| `experiment_conditions.quench` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.quench.value` | string or number or array or null |  | yes | 3/3 |  |
| `experiment_conditions.quench.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.quench.kind` | string |  |  | 0/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.quench.note` | string |  |  | 0/3 |  |
| `experiment_conditions.quench.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.quench.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.quench.reason` | string |  |  | 0/3 | Why the value is null. |
| `experiment_conditions.quench.author_query` | string |  |  | 0/3 | The question put to the authors for a null value. |
| `experiment_conditions.d2o_percent` | object |  | yes | 3/3 | One stated condition and where it was read. A null value must say why (reason) and what the authors are asked (author_query); there are no silent nulls. |
| `experiment_conditions.d2o_percent.value` | string or number or array or null |  | yes | 2/3 |  |
| `experiment_conditions.d2o_percent.source` | one of | archive, paper, curator, computed here, not reported | yes | 3/3 |  |
| `experiment_conditions.d2o_percent.kind` | string |  |  | 0/3 | Qualifier of the value, e.g. pD(read) or pH(read) for labeling pH. |
| `experiment_conditions.d2o_percent.note` | string |  |  | 1/3 |  |
| `experiment_conditions.d2o_percent.conflict` | string |  |  | 0/3 | The other source's value when the archive record and the paper disagree; both are shown. |
| `experiment_conditions.d2o_percent.inferred` | string |  |  | 0/3 | Why the curator inferred the value; awaits confirmation by the authors. |
| `experiment_conditions.d2o_percent.reason` | string |  |  | 1/3 | Why the value is null. |
| `experiment_conditions.d2o_percent.author_query` | string |  |  | 1/3 | The question put to the authors for a null value. |
| `checklist` | array |  |  | 3/3 | Reporting items after Masson et al. 2019 (Nat. Methods 16, 595), with value, status and source. |
| `open_questions` | array |  |  | 3/3 | Questions for the authors about missing or conflicting information. |
| `open_questions[]` | string |  |  | 3/3 |  |
| `views` | array |  |  | 3/3 | One data view per protein of the entry (views/<view id>.json). |
| `license` | string |  | yes | 3/3 | License of this record's metadata and the values computed here, as an SPDX identifier (CC0-1.0 in this registry). SPDX license identifier (https://spdx.org/licenses/), e.g. CC0-1.0 or CC-BY-4.0. |
| `license_note` | string |  |  | 3/3 | Which license applies to which parts: registry metadata and computed values, deposited files, UniProt-derived fields. |
| `revisions` | array |  |  | 3/3 | Every revision of the entry, newest last. Each is a fixed file that is never rewritten; the entry ID stays the same. |
| `revisions[]` | object |  |  | 3/3 |  |
| `revisions[].revision_number` | integer |  | yes | 3/3 |  |
| `revisions[].state` | one of | active, archived | yes | 3/3 |  |
| `revisions[].published_at` | string |  | yes | 3/3 |  |
| `revisions[].change_summary` | string or null |  | yes | 3/3 |  |
| `revisions[].file` | string |  | yes | 3/3 | Path of the fixed revision file, entries/<id>/r<N>.json. |
| `contributors` | array |  |  | 3/3 | People who produced or curated the data. ORCID iDs are recorded when supplied; the archive records do not hold them. |
| `contributors[]` | object |  |  | 3/3 |  |
| `contributors[].name` | string |  | yes | 3/3 |  |
| `contributors[].role` | one of | archive submitter, author, curator, data collector | yes | 3/3 | Role in this entry. 'archive submitter' is the person named on the archive record. |
| `contributors[].orcid` | string or null |  | yes | 0/3 | ORCID iD as a URL; null when not supplied. |
| `publisher` | object |  |  | 3/3 | Organization that publishes the registry entry. |
| `publisher.name` | string |  | yes | 3/3 |  |
| `publisher.ror` | string or null |  | yes | 0/3 | ROR iD as a URL; null when not supplied. |

### Data view

| Field | Type | Allowed values | Required | Filled | Description |
| --- | --- | --- | --- | --- | --- |
| `schema_version` | constant "0.3.0" |  | yes | 6/6 |  |
| `id` | string |  | yes | 6/6 |  |
| `name` | string |  | yes | 6/6 |  |
| `title` | string |  |  | 6/6 |  |
| `protein` | object |  |  | 6/6 |  |
| `protein.name` | string |  | yes | 6/6 |  |
| `protein.origin` | one of | de novo design, design variant, natural domain, PDB-derived domain, natural protein | yes | 6/6 |  |
| `protein.topology` | string or null |  |  | 0/6 |  |
| `protein.uniprot` | string or null |  |  | 6/6 |  |
| `chain` | object |  | yes | 6/6 |  |
| `chain.id` | string |  | yes | 6/6 |  |
| `chain.entity_description` | string or null |  |  | 6/6 |  |
| `chain.positions` | array |  | yes | 6/6 |  |
| `chain.positions[]` | object |  |  | 6/6 |  |
| `chain.positions[].pos` | integer |  | yes | 6/6 |  |
| `chain.positions[].compId` | string |  | yes | 6/6 |  |
| `chain.positions[].letter` | string |  | yes | 6/6 |  |
| `chain.positions[].seq` | integer |  | yes | 6/6 | auth_seq_id |
| `chain.secondary` | array |  |  | 0/6 |  |
| `chain.secondary[]` | object |  |  | 0/6 |  |
| `chain.secondary[].start` | integer |  | yes | 0/6 |  |
| `chain.secondary[].end` | integer |  | yes | 0/6 |  |
| `chain.secondary[].kind` | one of | helix, strand | yes | 0/6 |  |
| `conditions` | array |  |  | 0/6 |  |
| `conditions[]` | object |  |  | 0/6 |  |
| `conditions[].id` | string |  | yes | 0/6 |  |
| `conditions[].label` | string |  | yes | 0/6 |  |
| `conditions[].method` | one of | HDX-NMR, mHDX-MS | yes | 0/6 |  |
| `conditions[].construct` | string or null |  |  | 0/6 |  |
| `conditions[].replicate` | integer or string or null |  |  | 0/6 |  |
| `conditions[].pH` | number or string or null |  |  | 0/6 |  |
| `conditions[].temp_K` | number or null |  |  | 0/6 |  |
| `conditions[].buffer` | string or null |  |  | 0/6 |  |
| `external_refs` | object |  | yes | 6/6 |  |
| `external_refs.pdb` | string or null |  |  | 0/6 |  |
| `external_refs.pride` | string or null |  |  | 5/6 |  |
| `external_refs.zenodo` | string or null |  |  | 0/6 |  |
| `external_refs.doi` | string or null |  |  | 6/6 |  |
| `external_refs.github` | array |  |  | 0/6 |  |
| `external_refs.github[]` | string |  |  | 0/6 |  |
| `artifacts` | array |  | yes | 6/6 |  |
| `artifacts[]` | object |  |  | 6/6 |  |
| `artifacts[].id` | string |  | yes | 6/6 |  |
| `artifacts[].short` | string |  |  | 6/6 | short display name |
| `artifacts[].level` | one of | L0, L1, L2, L3 | yes | 6/6 |  |
| `artifacts[].title` | string |  | yes | 6/6 |  |
| `artifacts[].format` | string |  | yes | 6/6 |  |
| `artifacts[].uri` | string or null |  | yes | 6/6 | null when the source exists but its location is not known |
| `artifacts[].fields` | array |  |  | 0/6 | the fields of a multi-level file this artifact covers |
| `artifacts[].fields[]` | string |  |  | 0/6 |  |
| `artifacts[].sha256` | string or null |  |  | 6/6 |  |
| `artifacts[].license` | string |  | yes | 6/6 | SPDX license identifier (https://spdx.org/licenses/), e.g. CC0-1.0 or CC-BY-4.0. |
| `artifacts[].held` | boolean |  | yes | 6/6 | true when this registry stores the bytes; false when it only references them |
| `artifacts[].kind` | one of | artifact, model | yes | 6/6 |  |
| `artifacts[].entry` | string or null |  |  | 6/6 | owning entry; null for view-level records |
| `artifacts[].stored_in` | string |  |  | 0/6 | for a model node: the artifact holding its values |
| `runs` | array |  | yes | 6/6 |  |
| `runs[]` | object |  |  | 6/6 |  |
| `runs[].id` | string |  | yes | 6/6 |  |
| `runs[].software` | string |  | yes | 6/6 |  |
| `runs[].version` | string or null |  |  | 6/6 |  |
| `runs[].description` | string |  |  | 6/6 |  |
| `runs[].inputs` | array |  | yes | 6/6 |  |
| `runs[].inputs[]` | string |  |  | 6/6 |  |
| `runs[].outputs` | array |  | yes | 6/6 |  |
| `runs[].outputs[]` | string |  |  | 6/6 |  |
| `runs[].parsed_from` | string |  |  | 6/6 |  |
| `tracks` | object |  |  | 0/6 | Per-residue values in hetstar's Track JSON shape, keyed on auth numbering. |
| `derivations` | array |  | yes | 6/6 | Where each displayed value or plot comes from, and how to check it. |
| `derivations[]` | object |  |  | 6/6 |  |
| `derivations[].id` | string |  | yes | 6/6 |  |
| `derivations[].label` | string |  | yes | 6/6 |  |
| `derivations[].tier` | one of | copied, computed | yes | 6/6 | copied: verbatim from an archived file; computed: derived by this repository from archived files |
| `derivations[].value` | number or null |  |  | 0/6 |  |
| `derivations[].unit` | string or null |  |  | 0/6 |  |
| `derivations[].inputs` | array |  | yes | 6/6 |  |
| `derivations[].inputs[]` | object |  |  | 6/6 |  |
| `derivations[].inputs[].artifact` | string |  | yes | 6/6 |  |
| `derivations[].inputs[].fields` | array |  | yes | 6/6 |  |
| `derivations[].inputs[].fields[]` | string |  |  | 6/6 |  |
| `derivations[].inputs[].rows` | array |  | yes | 0/6 |  |
| `derivations[].inputs[].rows[]` | string or null |  |  | 0/6 |  |
| `derivations[].runs` | array |  | yes | 6/6 | upstream run chain, raw data first |
| `derivations[].runs[]` | string |  |  | 6/6 |  |
| `derivations[].raw` | one of | pipelines, blocked, deposited | yes | 6/6 | regeneration from raw data: needs the upstream pipelines, is blocked because a raw input was not found (displayed as "raw input not found"), or does not apply (deposited file) |
| `derivations[].operation` | string or null |  |  | 6/6 |  |
| `derivations[].code` | string or null |  |  | 6/6 |  |
| `derivations[].check` | string or null |  |  | 6/6 |  |
| `derivations[].entry` | string or null |  | yes | 6/6 | owning entry; null for cross-entry values |
| `metrics` | array |  |  | 0/6 |  |
| `metrics[]` | object |  |  | 0/6 |  |
| `metrics[].key` | string |  | yes | 0/6 |  |
| `metrics[].value` | number |  | yes | 0/6 |  |
| `metrics[].unit` | string or null |  |  | 0/6 |  |
| `metrics[].level` | one of | L1, L2, L3 | yes | 0/6 | L1 for technical reproducibility of processed data |
| `metrics[].interpretation` | string |  | yes | 0/6 |  |
| `metrics[].source_field` | string |  |  | 0/6 |  |
| `metrics[].computed_here` | boolean |  |  | 0/6 |  |
| `metrics[].entry` | string or null |  |  | 0/6 |  |
| `grouping` | string |  |  | 6/6 |  |
| `members` | array |  | yes | 6/6 |  |
| `members[]` | object |  |  | 6/6 |  |
| `members[].id` | string |  | yes | 6/6 |  |
| `members[].kind` | one of | hdx, structure | yes | 6/6 |  |
| `members[].method` | string |  | yes | 6/6 |  |
| `members[].title` | string |  |  | 6/6 |  |
| `kind` | one of | intact, peptide |  | 6/6 | intact-protein mHDX-MS view, or peptide-level HDX-MS view |
| `structures` |  |  |  | 0/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `time_bins` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `peptides` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `uptake` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `fd` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `reproducibility` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `comparisons` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `states` |  |  |  | 6/6 | peptide-level view field (kind 'peptide'); historical renderer payload. Use peptide_workflow for canonical workflow validation. |
| `peptide_workflow` |  |  |  | 6/6 |  |
| `license` | string |  | yes | 6/6 | License of this record's metadata and the values computed here, as an SPDX identifier (CC0-1.0 in this registry). SPDX license identifier (https://spdx.org/licenses/), e.g. CC0-1.0 or CC-BY-4.0. |
| `license_note` | string |  |  | 6/6 | Which license applies to which parts: registry metadata and computed values, deposited files, UniProt-derived fields. |
