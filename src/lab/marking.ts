// Marking: what one notebook shows about how the work was done, as a flat record
// that can be tabulated for a class and written out as CSV.
// This is the instructor's side, so it may read the truth for the assignment code.

import { mean } from "../engine/calibration.ts";
import { calibrate, quantify } from "./analysis.ts";
import { controlOf, outcomeOf, reasoningCounts, type ReasoningCounts } from "./reasoning.ts";
import { contentAsReceived, describeSpec, truthFor } from "./samples.ts";
import type { Lab } from "./session.ts";

export interface MarkRow {
  student: string;
  caseId: string;
  code: string;
  situation: string;
  recoveryPct: number;
  predictionRequired: boolean;
  debriefAt: number | null;
  instrumentHours: number;
  counts: ReasoningCounts;
  /** Reported content by analyte, mg/g, as the notebook's own processing choices give it, beside the true content as received. */
  results: Array<{ soluteId: string; reported: number | null; preparations: number; truth: number }>;
}

export function markRow(lab: Lab): MarkRow {
  const s = lab.session;
  const c = lab.case;
  const truth = truthFor(c, s.seed);
  const received = contentAsReceived(c, s.seed, lab.catalog.solutes);
  const a = s.analysis;
  const ref = s.runs.find((r) => r.id === a.refRun) ?? s.runs[s.runs.length - 1];
  const results = c.analytes.map((soluteId) => {
    let reported: number | null = null;
    let preparations = 0;
    if (ref) {
      const cal = calibrate(lab, ref.method, soluteId, a.weighting, a.response, new Set(a.excluded));
      const res = quantify(lab, ref.method, cal, a.response);
      preparations = res.length;
      if (res.length) reported = mean(res.map((r) => r.mgPerG));
    }
    return { soluteId, reported, preparations, truth: received[soluteId] ?? 0 };
  });
  return {
    student: s.student,
    caseId: c.id,
    code: s.seed,
    situation: truth.variant.id,
    recoveryPct: 100 * truth.recovery,
    predictionRequired: s.requirePrediction,
    debriefAt: s.debriefAt,
    instrumentHours: lab.ledger().minutes / 60,
    counts: reasoningCounts(lab),
    results,
  };
}

/** One CSV field: quoted when it holds a comma, a quote or a line break. A leading =, +, - or @ is defused so a spreadsheet does not run it. */
export function csvField(v: string | number | boolean | null): string {
  if (v === null) return "";
  let t = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function toCsv(header: string[], rows: Array<Array<string | number | boolean | null>>): string {
  return [header, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

const round = (x: number | null, n: number): number | null => (x === null || !Number.isFinite(x) ? null : Number(x.toFixed(n)));

/** One row per notebook. */
export function classCsv(items: Array<{ file: string; fingerprint: string; lab: Lab }>): string {
  const header = ["file", "fingerprint", "student", "case", "code", "situation", "recovery_pct", "prediction_required", "debrief_opened_after_injection", "injections", "instrument_hours", "first_injection", "last_injection", "predictions", "checkable", "compared", "agreed", "differed", "differed_explained", "observations", "interpretations", "decisions", "decisions_change", "decisions_keep", "unsupported_entries", "revisions", "revisions_with_reason", "investigations", "runs_changing_more_than_one_thing", "decision", "decision_evidence", "decision_inference", "decision_unknown", "decision_next_test"];
  const analytes = [...new Set(items.flatMap((x) => x.lab.case.analytes))];
  for (const id of analytes) header.push(`${id}_reported_mg_g`, `${id}_true_mg_g`);
  const rows = items.map((x) => {
    const m = markRow(x.lab);
    const k = m.counts;
    const row: Array<string | number | boolean | null> = [x.file, x.fingerprint, m.student, m.caseId, m.code, m.situation, round(m.recoveryPct, 1), m.predictionRequired, m.debriefAt, k.runs, round(m.instrumentHours, 2), k.first, k.last, k.predicted, k.checkable, k.compared, k.agreed, k.missed, k.missExplained, k.observed, k.interpreted, k.decided, k.changes, k.retains, k.unsupported, k.revisions, k.revisionsReasoned, x.lab.session.investigations.length, x.lab.session.runs.filter((r) => (controlOf(x.lab.session, r)?.alsoChanged.length ?? 0) > 0).length, x.lab.session.conclusion.decision, x.lab.session.conclusion.evidence, x.lab.session.conclusion.inference, x.lab.session.conclusion.unknown, x.lab.session.conclusion.nextTest];
    for (const id of analytes) {
      const r = m.results.find((y) => y.soluteId === id);
      row.push(r ? round(r.reported, 3) : null, r ? round(r.truth, 3) : null);
    }
    return row;
  });
  return toCsv(header, rows);
}

/** One row per injection, across every notebook: the reasoning trail in full. */
export function trailCsv(items: Array<{ file: string; lab: Lab }>): string {
  const header = ["file", "student", "code", "run", "injected", "sample", "prediction", "check_kind", "check_predicted", "check_observed", "check_agrees", "why_it_differed", "observation", "interpretation", "decision", "reason", "establishes", "not_supported", "entry_edited", "investigation", "investigation_question", "investigation_variable", "also_changed"];
  const rows: Array<Array<string | number | boolean | null>> = [];
  for (const x of items) {
    const s = x.lab.session;
    for (const r of s.runs) {
      const q = r.reasoning;
      const o = outcomeOf(x.lab, x.lab.execute(r));
      const compared = o.status === "compared" ? o : null;
      const inv = s.investigations.find((x) => x.id === r.investigation);
      rows.push([x.file, s.student, s.seed, r.id, r.at, describeSpec(r.spec, x.lab.catalog.solutes), q.prediction, q.check?.kind ?? null, compared ? round(compared.predicted, 3) : null, compared ? round(compared.observed, 3) : null, compared ? compared.agrees : null, q.miss, q.observation, q.interpretation, q.decision, q.reason, q.establishes, q.unsupported, q.editedAt, r.investigation, inv?.question ?? null, inv?.variable ?? null, controlOf(s, r)?.alsoChanged.join(" ") ?? null]);
    }
  }
  return toCsv(header, rows);
}
