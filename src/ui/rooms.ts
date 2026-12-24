// The four rooms of the page, and whether each analysis view has what it needs yet.
// Readiness is judged from the notebook as the student sees it: runs made and peaks named.

import { replicateKey } from "../lab/analysis.ts";
import { methodKey } from "../lab/session.ts";
import type { App, TabId } from "./app.ts";

export type RoomId = "overview" | "bench" | "analysis" | "report";

export const ROOMS: ReadonlyArray<{ id: RoomId; label: string; tabs: readonly TabId[] }> = [
  { id: "overview", label: "Overview", tabs: ["setup"] },
  { id: "bench", label: "Bench", tabs: ["instrument"] },
  { id: "analysis", label: "Analysis", tabs: ["compare", "model", "quant", "validation"] },
  { id: "report", label: "Report", tabs: ["report"] },
];

/** Reference and marking pages. They sit at the edge of the page, outside the rooms. */
export const UTILITY: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: "limits", label: "How it works" },
  { id: "instructor", label: "For instructors" },
];

export const VIEW_LABEL: Record<TabId, string> = {
  setup: "Overview",
  instrument: "Bench",
  compare: "Compare runs",
  model: "Fit and predict",
  quant: "Quantitation",
  validation: "Suitability and validation",
  report: "Report",
  limits: "How it works",
  instructor: "For instructors",
};

export function roomOf(tab: TabId): RoomId | null {
  return ROOMS.find((r) => r.tabs.includes(tab))?.id ?? null;
}

export interface Progress {
  runs: number;
  /** Runs in which at least one peak carries a name. */
  namedRuns: number;
  /** Standards in which at least one peak carries a name. */
  namedStandards: number;
  /** Different concentrations among the standards with named peaks. */
  standardLevels: number;
  /** The most injections made of any one standard, under one method, with named peaks. */
  standardReplicates: number;
  /** Different separations among the runs with named peaks. */
  namedMethods: number;
  /** Peaks named in the latest run, and how many peaks it has. */
  latestNamed: number;
  latestPeaks: number;
  /** Analytes of the case that carry a name in some run. */
  analytesNamed: number;
  entries: number;
}

export function progress(app: App): Progress {
  const s = app.lab.session;
  const named = new Set<string>();
  const methods = new Set<string>();
  const levels = new Set<string>();
  const repeats = new Map<string, number>();
  let namedRuns = 0;
  let namedStandards = 0;
  let entries = 0;
  for (const r of s.runs) {
    const ex = app.lab.execute(r);
    if (ex.names.size > 0) {
      namedRuns += 1;
      methods.add(methodKey(r.method));
      if (r.spec.kind === "standard" && !r.spec.stress) {
        namedStandards += 1;
        const level = JSON.stringify(Object.entries(r.spec.levels).filter(([, v]) => v > 0).sort());
        levels.add(level);
        // The same vial and volume as Suitability counts them, so the two cannot disagree about what is a replicate.
        const same = `${methodKey(r.method)}|${replicateKey(r as typeof r & { spec: { kind: "standard" } })}`;
        repeats.set(same, (repeats.get(same) ?? 0) + 1);
      }
      for (const id of ex.names.values()) named.add(id);
    }
    if (r.reasoning.observation !== "" || r.reasoning.interpretation !== "" || r.reasoning.decision !== "") entries += 1;
  }
  const last = s.runs[s.runs.length - 1];
  const lastEx = last ? app.lab.execute(last) : null;
  return {
    runs: s.runs.length,
    namedRuns,
    namedStandards,
    standardLevels: levels.size,
    standardReplicates: Math.max(0, ...repeats.values()),
    namedMethods: methods.size,
    latestNamed: lastEx?.names.size ?? 0,
    latestPeaks: lastEx?.integration.peaks.length ?? 0,
    analytesNamed: app.lab.case.analytes.filter((id) => named.has(id)).length,
    entries,
  };
}

/** Empty when the view has what it needs. Otherwise what to do first, in a few words. */
export function waitingFor(tab: TabId, p: Progress): string {
  if (tab === "compare") return p.runs >= 2 ? "" : "make two injections on the Bench first";
  if (tab === "model") return p.namedMethods >= 2 ? "" : p.runs < 2 ? "run two different gradients on the Bench first" : "name the peaks in two different gradients on the Bench first";
  if (tab === "quant" || tab === "validation") {
    if (p.namedStandards === 0) return p.runs === 0 ? "inject a standard on the Bench first" : "name the peaks of a standard on the Bench first";
    // A calibration line needs more than one point; suitability needs the same standard injected again.
    if (tab === "quant") return p.standardLevels >= 3 ? "" : "inject standards at three or more concentrations on the Bench first";
    return p.standardReplicates >= 2 ? "" : "inject the same standard at least twice on the Bench first";
  }
  if (tab === "report") return p.runs >= 1 ? "" : "make an injection on the Bench first";
  return "";
}
