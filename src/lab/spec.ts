// A provisional specification: a range proposed from the student's own results, and
// the checks that say whether those results can carry one. Uses only integrated
// peaks and the names the student gave them.

import { mean, rsdPct } from "../engine/calibration.ts";
import { quantify, runsOfMethod, type Calibration, type Response } from "./analysis.ts";
import type { Lab } from "./session.ts";
import type { Method } from "../engine/types.ts";

/** Fewest standard concentrations and sample preparations a range may rest on. */
export const SPEC_MIN_LEVELS = 3;
export const SPEC_MIN_PREPS = 3;
/** A peak closer than this to a neighbour, or smaller than this against the noise, is not measured well enough. */
export const SPEC_MIN_RS = 1.5;
export const SPEC_MIN_SN = 10;

export interface ProvisionalRange {
  /** Reasons a range is not defensible yet. Empty when one can be proposed. */
  reasons: string[];
  preparations: number;
  mean: number;
  rsd: number;
  lo: number;
  hi: number;
}

export function provisionalRange(lab: Lab, method: Method, soluteId: string, cal: Calibration, response: Response, tolerancePct: number): ProvisionalRange {
  const reasons: string[] = [];
  const levels = new Set(cal.rows.map((r) => r.x)).size;
  if (!cal.fit || levels < SPEC_MIN_LEVELS) reasons.push(`The calibration has ${levels} concentration(s). At least ${SPEC_MIN_LEVELS} are needed before an amount can be trusted.`);
  const results = cal.fit ? quantify(lab, method, cal, response) : [];
  if (results.length < SPEC_MIN_PREPS) reasons.push(`There are ${results.length} sample preparation(s) with this peak named. At least ${SPEC_MIN_PREPS} separate preparations are needed to see how much results scatter.`);
  if (results.some((r) => !r.inRange)) reasons.push("At least one result lies outside the calibrated range. Dilute the sample, or add standards, and measure again.");
  // The peak itself must be measured cleanly in every sample run that feeds the result.
  const used = new Set(results.flatMap((r) => r.runIds));
  let crowded = false;
  let weak = false;
  for (const ex of runsOfMethod(lab, method)) {
    if (!used.has(ex.record.id)) continue;
    const peak = lab.peakOf(ex, soluteId);
    if (!peak) continue;
    const next = ex.integration.peaks.find((p) => p.n === peak.n + 1);
    if ((Number.isFinite(peak.resolution) && peak.resolution < SPEC_MIN_RS) || (next && Number.isFinite(next.resolution) && next.resolution < SPEC_MIN_RS)) crowded = true;
    if (peak.sn < SPEC_MIN_SN) weak = true;
  }
  if (crowded) reasons.push(`In at least one sample run the peak is less than ${SPEC_MIN_RS} in resolution from a neighbour. Its area includes some of that neighbour, so change the method first.`);
  if (weak) reasons.push(`In at least one sample run the peak is less than ${SPEC_MIN_SN} times the noise. It is too small to measure well.`);
  const values = results.map((r) => r.mgPerG);
  const m = values.length ? mean(values) : NaN;
  return { reasons, preparations: values.length, mean: m, rsd: values.length > 1 ? rsdPct(values) : NaN, lo: m * (1 - tolerancePct / 100), hi: m * (1 + tolerancePct / 100) };
}
