// The reasoning record of a notebook: what the student predicted, how the run compared,
// and how the method changed from one injection to the next.
// Nothing here reads engine truth. A prediction is compared with the peaks the
// integrator found on the trace and the names the student gave them.

import type { Method } from "../engine/types.ts";
import { sameSpec } from "./samples.ts";
import type { Executed, Lab } from "./session.ts";
import { methodKey } from "./session.ts";
import type { Conclusion, PredictionCheck, Reasoning, RunRecord, Session, Variable } from "./types.ts";

/** Longest text kept in any one reasoning field. */
export const REASONING_MAX = 4000;

export function emptyReasoning(): Reasoning {
  return { prediction: "", check: null, observation: "", interpretation: "", decision: "", reason: "", establishes: "", unsupported: "", miss: "", editedAt: null };
}

export function emptyConclusion(): Conclusion {
  return { decision: "", evidence: "", inference: "", unknown: "", nextTest: "", editedAt: null };
}

export const VARIABLES: ReadonlyArray<{ id: Variable; label: string }> = [
  { id: "temperature", label: "Column temperature" },
  { id: "gradient", label: "Gradient or solvent strength" },
  { id: "flow", label: "Flow" },
  { id: "solvent", label: "Solvent A: pH, buffer, or solvent B" },
  { id: "column", label: "Column" },
  { id: "detector", label: "Detection" },
  { id: "sample", label: "What is injected" },
];

/** Which kinds of thing differ between two runs. Replicates of one vial under one method differ in nothing. */
export function variablesChanged(a: RunRecord, b: RunRecord): Variable[] {
  const out: Variable[] = [];
  const m = a.method;
  const n = b.method;
  if (m.tempC !== n.tempC) out.push("temperature");
  if (JSON.stringify(m.program) !== JSON.stringify(n.program) || m.runTimeMin !== n.runTimeMin) out.push("gradient");
  if (m.flowMlMin !== n.flowMlMin) out.push("flow");
  if (m.pH !== n.pH || (m.buffer ?? "") !== (n.buffer ?? "") || m.modifier !== n.modifier) out.push("solvent");
  if (m.columnId !== n.columnId) out.push("column");
  if (JSON.stringify(m.detector) !== JSON.stringify(n.detector)) out.push("detector");
  if (m.injUl !== n.injUl || a.diluentPhi !== b.diluentPhi || !sameSpec(a.spec, b.spec)) out.push("sample");
  return out;
}

export interface Control {
  /** The earlier run of the same investigation this one is compared with, or null for the first. */
  against: RunRecord | null;
  changed: Variable[];
  /** Things that changed besides the variable under study. */
  alsoChanged: Variable[];
  /** Whether the variable under study changed at all. */
  variableChanged: boolean;
}

/**
 * How a run stands against the first run of its investigation: what changed and what was held.
 * The first run is the reference, so that a third run is still read against the same baseline.
 */
export function controlOf(s: Session, run: RunRecord): Control | null {
  const inv = s.investigations.find((x) => x.id === run.investigation);
  if (!inv) return null;
  const first = s.runs.find((r) => r.investigation === inv.id);
  if (!first || first.id === run.id) return { against: null, changed: [], alsoChanged: [], variableChanged: false };
  const changed = variablesChanged(first, run);
  return { against: first, changed, alsoChanged: changed.filter((v) => v !== inv.variable), variableChanged: changed.includes(inv.variable) };
}


/** True when the student has written anything after the run. */
export function hasAfterRun(r: Reasoning): boolean {
  return r.observation !== "" || r.interpretation !== "" || r.decision !== "" || r.reason !== "" || r.establishes !== "" || r.unsupported !== "" || r.miss !== "";
}

export type Outcome =
  /** No checkable prediction was made. */
  | { status: "none" }
  /** The compounds named in the prediction have not each been given to exactly one peak in this run. */
  | { status: "unnamed"; missing: string[] }
  | {
      status: "compared";
      kind: PredictionCheck["kind"];
      /** Predicted and observed values. For an elution order these are 1 when the first compound leads and 0 otherwise. */
      predicted: number;
      observed: number;
      /** Observed minus predicted. */
      difference: number;
      /** Difference as a percentage of the predicted value. NaN for an elution order. */
      percent: number;
      /** For an elution order: whether the order was as predicted. For numbers: whether the miss is within the tolerance. */
      agrees: boolean;
    };

/** A retention time within this fraction, or a resolution within RS_TOLERANCE, counts as agreeing. */
export const TR_TOLERANCE = 0.02;
export const RS_TOLERANCE = 0.2;

/** Compare a checkable prediction with the run it was made for. */
export function outcomeOf(lab: Lab, ex: Executed): Outcome {
  const check = ex.record.reasoning.check;
  if (!check) return { status: "none" };
  const ids = check.kind === "tR" ? [check.soluteId] : check.kind === "rs" ? [check.a, check.b] : [check.first, check.second];
  const peaks = ids.map((id) => lab.peakOf(ex, id));
  const missing = ids.filter((_, i) => !peaks[i]);
  if (missing.length) return { status: "unnamed", missing };
  if (check.kind === "tR") {
    const observed = peaks[0]!.tR;
    const difference = observed - check.min;
    return { status: "compared", kind: "tR", predicted: check.min, observed, difference, percent: (100 * difference) / check.min, agrees: Math.abs(difference) <= TR_TOLERANCE * check.min };
  }
  const [p, q] = peaks[0]!.tR <= peaks[1]!.tR ? [peaks[0]!, peaks[1]!] : [peaks[1]!, peaks[0]!];
  if (check.kind === "order") {
    const observed = peaks[0]!.tR < peaks[1]!.tR ? 1 : 0;
    return { status: "compared", kind: "order", predicted: 1, observed, difference: observed - 1, percent: NaN, agrees: observed === 1 };
  }
  // Same definition as the peak table: Rs = 1.18 (t2 - t1) / (w_half1 + w_half2), on measured widths.
  const observed = (1.18 * (q.tR - p.tR)) / (p.wHalf + q.wHalf);
  if (!Number.isFinite(observed)) return { status: "unnamed", missing: [] };
  const difference = observed - check.value;
  return { status: "compared", kind: "rs", predicted: check.value, observed, difference, percent: check.value > 0 ? (100 * difference) / check.value : NaN, agrees: Math.abs(difference) <= RS_TOLERANCE };
}

/** Plain words for each setting that differs between two methods. Empty when they are the same separation. */
export function methodChanges(a: Method, b: Method): string[] {
  const out: string[] = [];
  const pct = (phi: number): string => `${Math.round(phi * 1000) / 10}%`;
  const prog = (m: Method): string => m.program.map((p) => `${p.t} min ${pct(p.phi)}`).join(", ");
  const det = (m: Method): string => (m.detector.kind === "uv" ? `UV ${m.detector.nm} nm` : `MS ${m.detector.polarity} m/z ${m.detector.mz}`);
  if (a.columnId !== b.columnId) out.push("column");
  if (a.modifier !== b.modifier) out.push("solvent B");
  if ((a.buffer ?? "") !== (b.buffer ?? "")) out.push("buffer");
  if (a.pH !== b.pH) out.push(`pH ${a.pH} to ${b.pH}`);
  if (a.tempC !== b.tempC) out.push(`temperature ${a.tempC} to ${b.tempC} °C`);
  if (a.flowMlMin !== b.flowMlMin) out.push(`flow ${a.flowMlMin} to ${b.flowMlMin} mL/min`);
  if (prog(a) !== prog(b)) out.push(`programme ${prog(a)} to ${prog(b)}`);
  if (a.runTimeMin !== b.runTimeMin) out.push(`run time ${a.runTimeMin} to ${b.runTimeMin} min`);
  if (det(a) !== det(b) || a.detector.rateHz !== b.detector.rateHz) out.push(`detection ${det(a)} to ${det(b)}`);
  if (a.injUl !== b.injUl) out.push(`injection ${a.injUl} to ${b.injUl} µL`);
  return out;
}

export interface Revision {
  /** First run made with the changed method. */
  run: RunRecord;
  /** The run before it. */
  from: RunRecord;
  changes: string[];
}

/** Every point in the notebook where the method differs from the injection before it. */
export function revisions(s: Session): Revision[] {
  const out: Revision[] = [];
  for (let i = 1; i < s.runs.length; i++) {
    const from = s.runs[i - 1]!;
    const run = s.runs[i]!;
    if (methodKey(from.method) === methodKey(run.method) && from.method.injUl === run.method.injUl) continue;
    out.push({ run, from, changes: methodChanges(from.method, run.method) });
  }
  return out;
}

export interface ReasoningCounts {
  runs: number;
  predicted: number;
  checkable: number;
  compared: number;
  agreed: number;
  missed: number;
  /** Missed predictions the student has written an account of. */
  missExplained: number;
  observed: number;
  interpreted: number;
  decided: number;
  changes: number;
  retains: number;
  unsupported: number;
  revisions: number;
  /** Revisions where the run before carries a decision to change, with a reason. */
  revisionsReasoned: number;
  first: string | null;
  last: string | null;
}

/** Totals over the reasoning record, for the report and for marking. */
export function reasoningCounts(lab: Lab): ReasoningCounts {
  const s = lab.session;
  const c: ReasoningCounts = { runs: s.runs.length, predicted: 0, checkable: 0, compared: 0, agreed: 0, missed: 0, missExplained: 0, observed: 0, interpreted: 0, decided: 0, changes: 0, retains: 0, unsupported: 0, revisions: 0, revisionsReasoned: 0, first: null, last: null };
  for (const r of s.runs) {
    const q = r.reasoning;
    if (q.prediction !== "") c.predicted += 1;
    if (q.check) {
      c.checkable += 1;
      const o = outcomeOf(lab, lab.execute(r));
      if (o.status === "compared") {
        c.compared += 1;
        if (o.agrees) c.agreed += 1;
        else {
          c.missed += 1;
          if (q.miss !== "") c.missExplained += 1;
        }
      }
    }
    if (q.observation !== "") c.observed += 1;
    if (q.interpretation !== "") c.interpreted += 1;
    if (q.decision !== "") c.decided += 1;
    if (q.decision === "change") c.changes += 1;
    if (q.decision === "retain") c.retains += 1;
    if (q.unsupported !== "") c.unsupported += 1;
    if (r.at !== null) {
      if (c.first === null || r.at < c.first) c.first = r.at;
      if (c.last === null || r.at > c.last) c.last = r.at;
    }
  }
  for (const v of revisions(s)) {
    c.revisions += 1;
    if (v.from.reasoning.decision === "change" && v.from.reasoning.reason !== "") c.revisionsReasoned += 1;
  }
  return c;
}
