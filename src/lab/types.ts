// The teaching layer: cases, samples the student can prepare, and the session record.

import type { Method, Modifier } from "../engine/types.ts";

export type StressAgent = "heat" | "acid" | "base" | "peroxide" | "light";

/** First-order reaction used for degradation and forced-degradation samples. */
export interface Reaction {
  from: string;
  /** Product solute id, or null when the product is not seen by the detector. */
  to: string | null;
  /** Condition that drives the reaction. */
  agent: StressAgent;
  /** Rate constant at tRefC, per hour. */
  kRefPerH: number;
  tRefC: number;
  /** Activation energy, kJ/mol. */
  eaKJ: number;
  /** Moles of product per mole of reactant consumed. */
  yield: number;
  /** Second product formed mole for mole (for example the acid released by ester hydrolysis). */
  coProduct?: string;
  ref: string;
  basis: "reported" | "fitted" | "assumed";
}

export interface Variant {
  id: string;
  /** Shown to the instructor only. */
  label: string;
  /** Hidden species added to the unknown, mg/g. */
  add?: Record<string, number>;
  /** Stress the product went through before it reached the lab. */
  stress?: { agent: StressAgent; hours: number; tempC: number };
  /** Multiplier on listed analytes (for example an under-strength product). */
  scale?: Record<string, number>;
  /** Worked key, shown to the instructor only: what a sound investigation does and what it finds. */
  key: string[];
}

export interface CaseDef {
  id: string;
  title: string;
  /** One-paragraph task statement. */
  brief: string;
  product: {
    name: string;
    /** Label claim, mg/g. */
    claim: Array<{ soluteId: string; mgPerG: number }>;
    /** Default sample preparation. */
    prepMg: number;
    prepMl: number;
  };
  /** Analytes the student reports. Reference standards are available for these. */
  analytes: string[];
  /** Further reference standards that can be bought (degradants, related compounds). */
  extraStandards: string[];
  /** Seeded content ranges in the product, mg/g. */
  composition: Record<string, [number, number]>;
  /** Hidden matrix species, mg/g. */
  matrix: Record<string, [number, number]>;
  /** Seeded extraction recovery range (fraction). */
  recovery: [number, number];
  columns: string[];
  modifiers: Modifier[];
  /** Buffers offered for solvent A (keys of BUFFERS in the engine). */
  buffers: string[];
  pH: { min: number; max: number; step: number; note: string };
  reactions: Reaction[];
  variants: Variant[];
  ratios: Array<{ label: string; num: string; den: string }>;
  /** Weighted sums the student reports, with an optional specification limit, mg/g. */
  totals: Array<{ label: string; terms: Array<{ id: string; factor: number }>; limit?: { kind: "max" | "min"; mgPerG: number; text: string } }>;
  defaultMethod: Method;
  /** Organic fraction of the default sample and standard diluent. */
  diluentPhi: number;
}

export type SampleSpec =
  | { kind: "blank" }
  | { kind: "standard"; levels: Record<string, number>; prep: number; stress?: { agent: StressAgent; hours: number; tempC: number } }
  | {
      kind: "unknown";
      /** Preparation number: each is a fresh weighing with its own small error. */
      prep: number;
      mg: number;
      ml: number;
      dilution: number;
      /** Reference material added before extraction, ug/mL in the final vial at 100% recovery. */
      spike?: Record<string, number>;
      stress?: { agent: StressAgent; hours: number; tempC: number };
    };

/** A peak name the student has assigned, keyed by retention time in that run. */
export interface PeakLabel {
  tR: number;
  soluteId: string;
}

/** A guess the notebook can compare with the run once the peaks involved are named. */
export type PredictionCheck =
  | { kind: "tR"; soluteId: string; min: number }
  | { kind: "rs"; a: string; b: string; value: number }
  | { kind: "order"; first: string; second: string };

/**
 * The student's reasoning about one injection. The prediction is fixed when the
 * injection is made. The rest is written afterwards and can be revised.
 */
export interface Reasoning {
  /** What the student expected to see, and why, written before injecting. */
  prediction: string;
  check: PredictionCheck | null;
  /** What the chromatogram showed. */
  observation: string;
  /** What the student takes it to mean. */
  interpretation: string;
  /** Whether the method is changed or kept after this run. */
  decision: "" | "change" | "retain";
  reason: string;
  /** What this result can establish. */
  establishes: string;
  /** What this result does not establish. */
  unsupported: string;
  /** The student's account of a prediction that missed. */
  miss: string;
  /** When the after-run fields were last edited, ISO 8601, or null. */
  editedAt: string | null;
}

/** The one thing an investigation sets out to vary. Everything else is meant to be held constant. */
export type Variable = "temperature" | "gradient" | "flow" | "solvent" | "column" | "detector" | "sample";

/** A question the student is trying to answer with a series of runs that differ in one thing. */
export interface Investigation {
  id: number;
  question: string;
  variable: Variable;
}

/** What a marker is measured for. The answer decides what evidence a limit on it needs. */
export type MarkerPurpose = "" | "content" | "identity" | "substitution" | "activity";
/** How far a number has got toward being a specification. */
export type LimitStatus = "" | "measured" | "provisional" | "candidate" | "none";

/** A provisional specification for one analyte, proposed by the student from their own results. */
export interface SpecDraft {
  tolerancePct: number;
  purpose: MarkerPurpose;
  status: LimitStatus;
  basis: string;
}

/** The decision the work leads to, and how firmly it stands. */
export interface Conclusion {
  decision: "" | "accept" | "reject" | "more";
  /** What the notebook documents. */
  evidence: string;
  /** What is inferred from it. */
  inference: string;
  /** What is not known. */
  unknown: string;
  /** The single most informative next test, what it holds constant, and what result would reverse the decision. */
  nextTest: string;
  editedAt: string | null;
}

export interface RunRecord {
  id: number;
  method: Method;
  spec: SampleSpec;
  diluentPhi: number;
  labels: PeakLabel[];
  note: string;
  /** When the injection was made, ISO 8601. Null in notebooks made before version 2. */
  at: string | null;
  /** The investigation this run belongs to, or null. */
  investigation: number | null;
  reasoning: Reasoning;
}

/** How the student chose to process the data. Part of the notebook, so a report can be reproduced from the file. */
export interface AnalysisSettings {
  /** Run whose method is "the method" for quantitation, suitability and validation. Null means the latest run. */
  refRun: number | null;
  /** Analyte shown on the Quantitation tab and in the validation table. */
  solute: string;
  weighting: "none" | "1/x" | "1/x2";
  response: "area" | "height";
  /** Calibration points left out, as "soluteId|runId". */
  excluded: string[];
  integration: { minSignalToNoise: number; tStart: number };
  criteria: { areaRsd: number; resolution: number; symLo: number; symHi: number; plates: number };
  /** Provisional specifications by analyte. */
  specs: Record<string, SpecDraft>;
}

export interface Session {
  /**
   * Notebook format. Version 2 added the time of each injection and the reasoning record.
   * A version 1 notebook stays version 1, and is saved in its original form, until an
   * injection or a reasoning entry is added to it.
   */
  version: 1 | 2;
  caseId: string;
  /** Assignment code. Fixes the unknown and all noise. */
  seed: string;
  instrumentId: string;
  runs: RunRecord[];
  nextId: number;
  /** Run count at the moment the debrief was opened, or null. */
  debriefAt: number | null;
  student: string;
  analysis: AnalysisSettings;
  /** When true, an injection is refused until a prediction has been written for it. */
  requirePrediction: boolean;
  investigations: Investigation[];
  conclusion: Conclusion;
}
