// Shapes of the JSON the pipeline writes (schema/hdx_entry.v0.json, web/public/index.json).

import type { ChainJSON } from "../vendor/hetstar/sequence";

export type Level = "L0" | "L1" | "L2" | "L3";

/** a provenance node of a view: a file, or a model whose values are stored in a file */
export interface Artifact {
  id: string;
  kind: "artifact" | "model";
  /** owning entry; null for view-level records */
  entry: string | null;
  stored_in?: string;
  short: string;
  level: Level;
  title: string;
  format: string;
  uri: string | null;
  sha256: string | null;
  license: string;
  held: boolean;
  fields?: string[];
}

export interface Run {
  id: string;
  software: string;
  version: string | null;
  description: string;
  inputs: string[];
  outputs: string[];
  parsed_from: string;
}

export interface Metric {
  key: string;
  value: number;
  unit: string | null;
  level: "L2" | "L3";
  interpretation: string;
  source_field: string;
  computed_here: boolean;
  entry: string | null;
}

/** where one displayed value or plot comes from (schema "derivations") */
export interface Derivation {
  id: string;
  label: string;
  /** copied: verbatim from an archived file; computed: derived by this repository */
  tier: "copied" | "computed";
  /** owning entry; null for cross-entry values */
  entry: string | null;
  value: number | null;
  unit: string | null;
  inputs: { artifact: string; fields: string[]; rows: (string | null)[] }[];
  /** upstream run chain, raw data first */
  runs: string[];
  /** regeneration from raw data */
  raw: "pipelines" | "blocked" | "deposited";
  operation: string | null;
  code: string | null;
  check: string | null;
}

export interface ViewMember {
  id: string;
  kind: "hdx" | "structure";
  method: string;
  title: string;
}

/** one HDX entry of a protein in web/public/index.json */
export interface EntryListRow {
  id: string;
  name: string;
  title: string;
  method: string;
  /** e.g. "Differential HDX" (curated per experiment) */
  experiment_type?: string;
  samples: number;
  constructs: string[];
  /** reference structures, one per state */
  structures: { pdb: string; entry: string; state: string }[];
  raw: string | null;
  /** the view that shows this protein's data in the entry */
  view?: string;
  /** registered entries: labeling conditions and peptide summary, for comparisons on the protein page */
  conditions?: { d2o_percent: number | null; pH: number | null; pH_kind?: string | null; temperature_C: number | null; times_s: number[] | null; replicates: number; partners: string[] };
  summary?: Summary;
}

export interface Summary {
  n_peptides: number;
  coverage: number;
  mean_length: number | null;
  redundancy: number | null;
}

/** one protein of web/public/index.json, from its pinned UniProt record */
export interface ProteinRow {
  uniprot: string;
  uniprot_id: string;
  reviewed: boolean;
  name: string;
  gene: string | null;
  organism: string;
  taxon_id: number;
  length: number;
  entry_version: number;
  source: { url: string; sha256: string; license: string };
  entries: EntryListRow[];
}

/** web/public/index.json: the front page, proteins by UniProt accession */
export interface ProteinIndex {
  schema_version: string;
  proteins: ProteinRow[];
}

// --- entry records (entries/<id>.json, schema/hdx_entry.v0.1.json) ---------------------

export interface Selector {
  fields?: string[];
  rows?: string[];
}

export interface RecordArtifact {
  id: string;
  name: string;
  level: Level;
  type: "model" | "structure_factors" | "fasta" | "other";
  format: string;
  uri: string;
  size_bytes?: number;
  sha256: string | null;
  license: string;
  stored: boolean;
}

export interface RecordRun {
  id: string;
  software_name: string;
  software_version: string | null;
  command: string | null;
  parameters: Record<string, unknown> | null;
  inputs: { artifact?: string; selector?: Selector }[];
  outputs: { artifact?: string; model?: string; selector?: Selector }[];
}

export interface RecordMetric {
  key: string;
  value: number;
  unit: string | null;
  software_name: string;
  software_version: string | null;
  source_field?: string;
}

export interface RecordModel {
  id: string;
  revision_number: number;
  title: string;
  model_type: string;
  purpose: string;
  model_source: "pdb" | "ext";
  authors?: string[];
  run?: string;
  primary_artifact?: string;
  source?: { artifact: string; selector?: Selector };
  residue_frame?: { entry: string; model: string; mapping: string };
  residue_data?: Record<string, unknown>[] | null;
  ensemble_members?: number;
  atom_count?: number;
  modeled_residues?: number;
  metrics: RecordMetric[];
}

export interface Sample {
  id: string;
  polymer_entity: string;
  ligand?: string | null;
  replicates?: number[];
  d2o_saturation?: number;
  pH_kind?: string;
  library?: string;
  pH_labels?: string[];
  merged_pH_series?: boolean;
  pH?: number | null;
  temperature_kelvin?: number | null;
  buffer?: string | null;
  labeling_times_s?: (number | null)[];
  source: { artifact: string; rows: string[] };
}

export interface PolymerEntity {
  id: string;
  description: string;
  construct: string | null;
  sequence: string;
  source_organisms: unknown[];
  mutations: string[];
  uniprot_mappings: {
    accession: string;
    unp_entry_version?: number;
    construct_begin?: number;
    construct_end?: number;
    unp_begin?: number;
    unp_end?: number;
    mismatches?: { construct_pos: number; unp_pos: number; construct: string; uniprot: string }[];
    source: string;
  }[];
}

/** a condition with where it was read from */
export interface Condition {
  value: string | number | number[] | null;
  source: string;
  kind?: string;
  note?: string;
  conflict?: string;
  inferred?: string;
  /** why the value is null (required for a null core condition) */
  reason?: string;
  /** the question put to the authors for a null value */
  author_query?: string;
}

export interface ChecklistItem {
  key: string;
  label: string;
  hint: string;
  status: "reported" | "computed here" | "inferred" | "conflict" | "not reported";
  value: string | null;
  source: string | null;
  note?: string | null;
}

export interface EntryRecord {
  schema_version: string;
  id: string;
  kind: "hdx" | "structure";
  state: string;
  revision: { revision_number: number; parent_revision_id: string | null; state: string; published_at: string | null; change_summary: string | null; code_commit?: string | null; code_state?: string };
  /** every revision, newest last; each a fixed file */
  revisions?: { revision_number: number; state: string; published_at: string; change_summary: string | null; file: string }[];
  title: string;
  method: string;
  method_source?: string;
  polymer_entities: PolymerEntity[];
  hdx?: { samples: Sample[] };
  artifacts: RecordArtifact[];
  runs: RecordRun[];
  undeclared_inputs?: string[];
  models: RecordModel[];
  external_refs: Record<string, string>;
  view: string;
  linked_entries: { entry: string; method: string; basis: string }[];
  extensions: string[];
  citation: string;
  /** one view per protein (registered entries) */
  views?: { view: string; protein: string; uniprot: string }[];
  registration?: {
    link: string; archive: string; accession: string; retrieved: string; dataset_file: string; template_file: string; sequence_checks: string[];
    /** archive record metadata, as deposited */
    title?: string | null; submitters?: string[]; publication_date?: string | null;
  };
  experiment_conditions?: Record<string, Condition>;
  open_questions?: string[];
  checklist?: ChecklistItem[];
  contributors?: { name: string; role: string; orcid: string | null }[];
  publisher?: { name: string; ror: string | null };
  /** SPDX ID for the record and the values computed here */
  license?: string;
  license_note?: string;
}

// --- peptide-level views (views/view_ecdhfr.json, kind "peptide") ----------------------

export type DiffClass = "protected" | "deprotected" | "mixed" | "no significant difference" | "not tested";

/** significance criteria of a comparison */
export interface Criteria {
  test: "student" | "welch" | "hybrid";
  alpha: number;
  min_abs_da: number | null;
  min_abs_pct: number | null;
  source?: string;
  text?: string;
}

export interface Peptide {
  id: string;
  start: number;
  end: number;
  seq: string;
  n_ex: number;
  n_pro?: number;
  n_term_excluded?: number;
  max_reported?: number | null;
  conf: number | null;
  rt_min: number | null;
  charges: number[];
  states: string[];
}

/** [time_bin, replicate, time_s, uptake_da_uncorrected, uptake_corrected] */
export type UptakeRow = [string, number, number | null, number, number | null];

export interface Comparison {
  id: string;
  a: string;
  b: string;
  replicates: number[];
  n: number;
  s_pooled_da: number | null;
  df: number;
  limit_da: number | null;
  alpha: number;
  criteria: Criteria;
  /** the authors' own calls per peptide and time (copied), where deposited */
  authors?: Record<string, [string, boolean][]> | null;
  authors_agreement?: { agree: number; total: number } | null;
  /** per peptide: [time_bin, dD (b - a, Da), p, significant] */
  results: Record<string, [string, number, number | null, boolean][]>;
  classes: Record<string, DiffClass>;
  counts: Record<DiffClass, number>;
  /** keyed by construct position */
  residue: Record<string, { class: DiffClass; value: number | null; n_peptides: number }>;
}

export interface PeptideStructure {
  pdb: string;
  entry: string;
  state: string;
  title: string;
  method: string;
  resolution: number | null;
  ligands: string[];
  chain: ChainJSON;
  /** construct position -> label_seq_id / auth_seq_id */
  label_of: Record<string, number>;
  auth_of: Record<string, number>;
  mismatches: { construct_pos: number; label_seq_id: number; construct: string; structure: string }[];
  /** residues in contact with each ligand (CCD code) or other chain, in construct positions; computed here */
  ligand_contacts: LigandContact[];
  notes: string[];
  /** author chain IDs of every copy of the mapped entity (all are colored) */
  copies?: string[];
  /** every polymer chain of the structure, with its role relative to the HDX sample */
  chains?: { id: string; entity: string; description: string | null; name: string; role: ContactRole | "mapped" }[];
  unmodeled_ranges?: [number, number][];
  source?: string;
}

export type ContactRole = "HDX state ligand" | "in both HDX states" | "not in the HDX sample" | "other copy in the structure";

export interface LigandContact {
  ccd: string;
  name: string | null;
  role: ContactRole;
  /** display name (polymer partners); CCD code for ligands */
  label?: string;
  kind?: "ligand" | "polymer";
  chains?: string[];
  instances: number;
  contacts: number[];
  unmapped_label_seq_ids: number[];
}

export interface PeptideView {
  schema_version: string;
  id: string;
  kind: "peptide";
  name: string;
  title: string;
  grouping: string;
  members: ViewMember[];
  protein: { name: string; origin: string; topology: string | null; uniprot: string | null };
  construct: { sequence: string; note: string };
  /** displayed residue number = construct position - offset */
  numbering: { label: string; offset: number };
  chain: ChainJSON;
  labeling_conditions: { temperature_K: number | null; pH_read: number | null; d2o_saturation: number | null };
  experiment_conditions?: Record<string, Condition>;
  states: { id: string; label: string; ligand: string | null; replicates: number[]; n_peptides: number; pdb: string | null; inferred?: string | null }[];
  author_lanes?: { id: string; label: string; unit: string; source: string; values: Record<string, number>; uncertainty: Record<string, number> }[];
  summary?: Summary;
  structures: PeptideStructure[];
  time_bins: { id: string; label: string; t_s: number | null; n_times: number }[];
  peptides: Peptide[];
  uptake: Record<string, Record<string, UptakeRow[]>>;
  fd: Record<string, Record<string, number>>;
  reproducibility: Record<string, { n_points: number; median_sd_da: number; p95_sd_da: number; pooled_sd_da: number; replicates: number[] }>;
  comparisons: Comparison[];
  parameters: Record<string, Record<string, unknown>>;
  identification_protocol: string | null;
  external_refs: Record<string, string>;
  artifacts: Artifact[];
  runs: Run[];
  metrics: Metric[];
  derivations: Derivation[];
  license: string;
  citation: string;
}

// --- intact-protein views (views/view_<id>.json, kind "intact") -----------------------

/** one Dataset_3 row: an intact-protein mHDX-MS measurement */
export interface MhdxMeasurement {
  id: string;
  source_row: number;
  library: string;
  pH_label: string;
  pH_labels: string[];
  merged: boolean;
  /** pH label of each timepoint (merged series have two) */
  pH_index: string[];
  retention_time_min: number | null;
  sequence: string;
  timepoints_s: (number | null)[];
  exp_distribution: (number | null)[][];
  pred_distribution: (number | null)[][];
  exp_centroid: (number | null)[];
  pred_centroid: (number | null)[];
  backexchange: (number | null)[];
  dg_sorted: (number | null)[];
  ln_k_sorted: (number | null)[];
  ln_k_ci5: (number | null)[];
  ln_k_ci95: (number | null)[];
  group: string;
}

export interface IntactView {
  schema_version: string;
  id: string;
  kind: "intact";
  name: string;
  title: string;
  grouping: string;
  members: ViewMember[];
  protein: { name: string; origin: string; topology: string | null; uniprot: string | null };
  chain: ChainJSON;
  external_refs: Record<string, string | string[] | null>;
  artifacts: Artifact[];
  runs: Run[];
  mhdx: MhdxMeasurement[];
  metrics: Metric[];
  derivations: Derivation[];
  license: string;
  citation: string;
}

export type AnyView = IntactView | PeptideView;
