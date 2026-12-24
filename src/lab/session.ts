// The student's lab notebook: every injection made, and everything derived from it.
// Results are never stored. They are recomputed from the record, so a saved session
// reproduces exactly on any machine.

import type { Column, Instrument, Method, RunResult, Solute } from "../engine/types.ts";
import { deadVolumeMl } from "../engine/efficiency.ts";
import { integrate, type Integration, type IntegrationParams, type Peak } from "../engine/integrate.ts";
import { methodFaults, simulateRun, spectraAt, type RunInput } from "../engine/simulate.ts";
import { METHOD_LIMITS, REEQUILIBRATION_CV } from "../engine/tunables.ts";
import { emptyConclusion, emptyReasoning, REASONING_MAX, VARIABLES } from "./reasoning.ts";
import { toSample, vialContents } from "./samples.ts";

export { METHOD_LIMITS };
import type { AnalysisSettings, CaseDef, Conclusion, Investigation, PredictionCheck, Reasoning, RunRecord, SampleSpec, Session, SpecDraft, Variable } from "./types.ts";

export interface Catalog {
  solutes: ReadonlyMap<string, Solute>;
  columns: ReadonlyMap<string, Column>;
  instruments: ReadonlyMap<string, Instrument>;
  cases: ReadonlyMap<string, CaseDef>;
}

export interface Executed {
  record: RunRecord;
  result: RunResult;
  integration: Integration;
  /** Name assigned by the student to each integrated peak, by peak number. */
  names: Map<number, string>;
}

export function defaultAnalysis(c: CaseDef): AnalysisSettings {
  return {
    refRun: null,
    solute: c.analytes[0] ?? "",
    weighting: "none",
    response: "area",
    excluded: [],
    integration: { minSignalToNoise: 6, tStart: 0 },
    criteria: { areaRsd: 2.0, resolution: 2.0, symLo: 0.8, symHi: 1.8, plates: 2000 },
    specs: {},
  };
}

export function newSession(c: CaseDef, seed: string, instrumentId: string): Session {
  return { version: 2, caseId: c.id, seed, instrumentId, runs: [], nextId: 1, debriefAt: null, student: "", analysis: defaultAnalysis(c), requirePrediction: false, investigations: [], conclusion: emptyConclusion() };
}

function keyOf(m: Method): string {
  return JSON.stringify([m.columnId, m.modifier, m.pH, m.buffer ?? "", m.tempC, m.flowMlMin, m.program, m.runTimeMin, m.detector]);
}

const keyCache = new WeakMap<Method, string>();
/**
 * Two methods are the same separation when everything but the injection volume matches.
 * The key is remembered for each method object, so this is for methods held in the notebook,
 * which are copies made at injection and never edited. For a method that is edited in place
 * (the one in the editor), use `draftKey`.
 */
export function methodKey(m: Method): string {
  let k = keyCache.get(m);
  if (k === undefined) {
    k = keyOf(m);
    keyCache.set(m, k);
  }
  return k;
}

/** The key of a method that may be edited in place. Worked out afresh on every call. */
export function draftKey(m: Method): string {
  return keyOf(m);
}

/** Retention-time window used to carry a peak name between runs of the same method. */
export const ID_WINDOW = 0.025;

export class Lab {
  // The trace of a run depends only on its record. The integration also depends on the
  // student's integration settings, so the two are kept apart: changing a threshold
  // integrates the traces again and simulates nothing.
  private results = new Map<number, RunResult>();
  private integrations = new Map<number, Integration>();

  constructor(
    readonly catalog: Catalog,
    public session: Session,
  ) {}

  get case(): CaseDef {
    const c = this.catalog.cases.get(this.session.caseId);
    if (!c) throw new Error(`unknown case ${this.session.caseId}`);
    return c;
  }

  get instrument(): Instrument {
    const i = this.catalog.instruments.get(this.session.instrumentId);
    if (!i) throw new Error(`unknown instrument ${this.session.instrumentId}`);
    return i;
  }

  column(id: string): Column {
    const c = this.catalog.columns.get(id);
    if (!c) throw new Error(`unknown column ${id}`);
    return c;
  }

  runInput(r: RunRecord): RunInput {
    const contents = vialContents(this.case, this.session.seed, r.spec, this.catalog.solutes);
    return {
      method: r.method,
      instrument: this.instrument,
      column: this.column(r.method.columnId),
      sample: toSample(`run${r.id}`, contents, r.diluentPhi),
      solutes: this.catalog.solutes,
      seed: `${this.session.caseId}|${this.session.seed}|run|${r.id}`,
    };
  }

  /**
   * Add an injection to the notebook. Throws with a readable message if the method cannot run.
   * `at` is the time of the injection as the caller's clock gives it; the notebook has no clock of its own.
   */
  inject(method: Method, spec: SampleSpec, diluentPhi: number, entry: { note?: string; at?: string | null; prediction?: string; check?: PredictionCheck | null; investigation?: number | null } = {}): RunRecord {
    const prediction = (entry.prediction ?? "").trim().slice(0, REASONING_MAX);
    if (this.session.requirePrediction && prediction === "") throw new Error("This notebook asks for a prediction before each injection. Write what you expect to see, then inject.");
    const check = entry.check ? checkPrediction(entry.check, this.catalog) : null;
    const record: RunRecord = { id: this.session.nextId, method: structuredClone(method), spec: structuredClone(spec), diluentPhi, labels: [], note: entry.note ?? "", at: entry.at ?? null, investigation: this.session.investigations.some((x) => x.id === entry.investigation) ? entry.investigation! : null, reasoning: { ...emptyReasoning(), prediction, check } };
    const size = (record.method.runTimeMin * 60 * record.method.detector.rateHz) / 1e6;
    if (size > 1) throw new Error("That run would record more than a million data points. Shorten the run or lower the data rate.");
    const result = simulateRun(this.runInput(record)); // throws on faults before anything is recorded
    this.session.runs.push(record);
    this.session.nextId += 1;
    this.session.version = 2;
    this.results.set(record.id, result);
    this.integrations.set(record.id, integrate(result.time, result.signal, this.integrationFor(record)));
    return record;
  }

  private integrationFor(r: RunRecord): IntegrationParams {
    // Skip the unretained disturbance unless the student asked for an explicit start.
    const t0 = deadVolumeMl(this.column(r.method.columnId)) / r.method.flowMlMin;
    const a = this.session.analysis.integration;
    return { minSignalToNoise: a.minSignalToNoise, tStart: Math.max(a.tStart, 0.6 * t0), smoothHalfWindow: 0 };
  }

  execute(r: RunRecord): Executed {
    let result = this.results.get(r.id);
    if (!result) {
      result = simulateRun(this.runInput(r));
      this.results.set(r.id, result);
    }
    let integration = this.integrations.get(r.id);
    if (!integration) {
      integration = integrate(result.time, result.signal, this.integrationFor(r));
      this.integrations.set(r.id, integration);
    }
    return { record: r, result, integration, names: this.namesFor(r, integration.peaks) };
  }

  /** Call after the integration settings change. The traces are kept. */
  reintegrate(): void {
    this.integrations.clear();
  }

  run(id: number): Executed | undefined {
    const r = this.session.runs.find((x) => x.id === id);
    return r ? this.execute(r) : undefined;
  }

  /**
   * Names for the peaks of a run. Each label names the one peak nearest to it, if that
   * peak lies within the retention window. A label given in this run wins over one
   * carried from another run of the same method, which is what an identification
   * table in a data system does.
   */
  private namesFor(r: RunRecord, peaks: readonly Peak[]): Map<number, string> {
    const key = methodKey(r.method);
    const best = new Map<number, { soluteId: string; d: number; own: boolean }>();
    for (const other of this.session.runs) {
      if (methodKey(other.method) !== key) continue;
      const own = other.id === r.id;
      for (const l of other.labels) {
        const peak = nearestPeak(peaks, l.tR);
        if (!peak) continue;
        const d = Math.abs(l.tR - peak.tR) / peak.tR;
        if (d > ID_WINDOW) continue;
        const cur = best.get(peak.n);
        if (!cur || (own && !cur.own) || (own === cur.own && d < cur.d)) best.set(peak.n, { soluteId: l.soluteId, d, own });
      }
    }
    const names = new Map<number, string>();
    for (const [n, b] of best) if (b.soluteId !== "") names.set(n, b.soluteId);
    return names;
  }

  /**
   * Assign or clear the name of the peak at tR in one run. Only that peak's own label is replaced:
   * one that names it, by the same retention window names are carried with. A label whose peak is
   * not integrated at present (the threshold was raised) is left for when the peak comes back.
   */
  label(runId: number, tR: number, soluteId: string): void {
    const r = this.session.runs.find((x) => x.id === runId);
    if (!r) return;
    const peaks = this.execute(r).integration.peaks;
    const target = nearestPeak(peaks, tR);
    r.labels = r.labels.filter((l) => !target || nearestPeak(peaks, l.tR) !== target || Math.abs(l.tR - target.tR) / target.tR > ID_WINDOW);
    r.labels.push({ tR: target?.tR ?? tR, soluteId });
  }

  /**
   * Write the after-run part of a run's reasoning. The prediction and its check were
   * fixed at injection and cannot be changed here.
   */
  reason(runId: number, patch: Partial<Pick<Reasoning, "observation" | "interpretation" | "decision" | "reason" | "establishes" | "unsupported" | "miss">>, at: string | null): void {
    const r = this.session.runs.find((x) => x.id === runId);
    if (!r) return;
    const q = r.reasoning;
    for (const k of ["observation", "interpretation", "reason", "establishes", "unsupported", "miss"] as const) if (typeof patch[k] === "string") q[k] = patch[k].slice(0, REASONING_MAX);
    if (patch.decision === "" || patch.decision === "change" || patch.decision === "retain") q.decision = patch.decision;
    q.editedAt = at;
    this.session.version = 2;
  }

  /** Open an investigation: a question, and the one thing that will be varied to answer it. */
  investigate(question: string, variable: Variable): Investigation {
    const text = question.trim().slice(0, REASONING_MAX);
    if (text === "") throw new Error("Write the question this investigation is meant to answer.");
    const inv: Investigation = { id: this.session.investigations.reduce((m, x) => Math.max(m, x.id), 0) + 1, question: text, variable };
    this.session.investigations.push(inv);
    this.session.version = 2;
    return inv;
  }

  /** Write or change the provisional specification for an analyte. */
  specify(soluteId: string, patch: Partial<SpecDraft>): void {
    const cur: SpecDraft = this.session.analysis.specs[soluteId] ?? { tolerancePct: 15, purpose: "", status: "", basis: "" };
    this.session.analysis.specs[soluteId] = { ...cur, ...patch, basis: (patch.basis ?? cur.basis).slice(0, REASONING_MAX) };
    this.session.version = 2;
  }

  /** Write the closing decision. */
  conclude(patch: Partial<Omit<Conclusion, "editedAt">>, at: string | null): void {
    const c = this.session.conclusion;
    for (const k of ["evidence", "inference", "unknown", "nextTest"] as const) if (typeof patch[k] === "string") c[k] = patch[k].slice(0, REASONING_MAX);
    if (patch.decision !== undefined) c.decision = patch.decision;
    c.editedAt = at;
    this.session.version = 2;
  }

  /**
   * Turn the prediction requirement on or off. Recorded in the notebook. It can be set
   * only while the notebook is empty, so a record made under it was made under it throughout.
   */
  requirePrediction(on: boolean): void {
    if (this.session.requirePrediction === on || this.session.runs.length > 0) return;
    this.session.requirePrediction = on;
    this.session.version = 2;
  }

  /** The peak of a run carrying a given name, if exactly one does. */
  peakOf(ex: Executed, soluteId: string): Peak | undefined {
    const hits = ex.integration.peaks.filter((p) => ex.names.get(p.n) === soluteId);
    return hits.length === 1 ? hits[0] : undefined;
  }

  /** Diode-array spectra at several times in a run, before detector noise. The bands are those of the run's trace. */
  spectra(r: RunRecord, times: readonly number[], grid: readonly number[]): number[][] {
    return spectraAt(this.runInput(r), times, grid);
  }

  /** Diode-array spectrum at one time in a run, before detector noise. */
  spectrum(r: RunRecord, t: number, grid: readonly number[]): number[] {
    return this.spectra(r, [t], grid)[0]!;
  }

  /** Instrument time and solvent consumed so far. */
  ledger(): { injections: number; minutes: number; solventMl: number } {
    let minutes = 0;
    let solventMl = 0;
    for (const r of this.session.runs) {
      const col = this.column(r.method.columnId);
      const gradient = r.method.program.some((p) => p.phi !== r.method.program[0]!.phi);
      const reeq = gradient ? (REEQUILIBRATION_CV * deadVolumeMl(col)) / r.method.flowMlMin : 0;
      minutes += r.method.runTimeMin + reeq;
      solventMl += (r.method.runTimeMin + reeq) * r.method.flowMlMin;
    }
    return { injections: this.session.runs.length, minutes, solventMl };
  }
}

/** The integrated peak closest in time to t. */
function nearestPeak(peaks: readonly Peak[], t: number): Peak | undefined {
  let best: Peak | undefined;
  for (const p of peaks) if (!best || Math.abs(p.tR - t) < Math.abs(best.tR - t)) best = p;
  return best;
}

/**
 * Serialize for download or local storage. A version 1 notebook that has gained nothing
 * new is written in its original form, so its text, and the fingerprint computed from
 * it, are what they were when it was made.
 */
export function saveSession(s: Session): string {
  if (s.version === 2) return JSON.stringify(s);
  const { requirePrediction: _r, investigations: _i, conclusion: _c, ...rest } = s;
  const { specs: _s, ...analysis } = s.analysis;
  return JSON.stringify({ ...rest, runs: s.runs.map(({ at: _a, reasoning: _q, investigation: _v, ...run }) => run), analysis });
}

const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const AGENTS = ["heat", "acid", "base", "peroxide", "light"];

function checkLevels(v: unknown, catalog: Catalog, what: string): void {
  if (!isObj(v)) throw new Error(`${what} is not a list of concentrations.`);
  for (const [id, x] of Object.entries(v)) if (!catalog.solutes.has(id) || !isNum(x, 0, 1e6)) throw new Error(`${what} has an unknown compound or a bad concentration.`);
}

function checkStress(v: unknown, what: string): void {
  if (v === undefined) return;
  if (!isObj(v) || !AGENTS.includes(v.agent as string) || !isNum(v.hours, 0, 1e5) || !isNum(v.tempC, -80, 300)) throw new Error(`${what} has a bad stress condition.`);
}

const isText = (v: unknown): v is string => typeof v === "string" && v.length <= REASONING_MAX;
/** A time as `Date.prototype.toISOString` writes it. */
const isStamp = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v);

/** A checked copy of a checkable prediction. Throws when it names a compound this version does not have or a value out of range. */
function checkPrediction(v: unknown, catalog: Catalog): PredictionCheck {
  const bad = new Error("A prediction names a compound this version does not have, or a value out of range.");
  const known = (x: unknown): x is string => typeof x === "string" && (catalog.solutes.has(x) || /^unk[a-e]$/.test(x));
  if (!isObj(v)) throw bad;
  if (v.kind === "tR" && known(v.soluteId) && isNum(v.min, 0.001, 1e4)) return { kind: "tR", soluteId: v.soluteId, min: v.min };
  if (v.kind === "rs" && known(v.a) && known(v.b) && v.a !== v.b && isNum(v.value, 0, 1000)) return { kind: "rs", a: v.a, b: v.b, value: v.value };
  if (v.kind === "order" && known(v.first) && known(v.second) && v.first !== v.second) return { kind: "order", first: v.first, second: v.second };
  throw bad;
}

function checkReasoning(v: unknown, catalog: Catalog, what: string): Reasoning {
  if (v === undefined) return emptyReasoning();
  if (!isObj(v)) throw new Error(`${what} has a damaged reasoning record.`);
  // Written before the field existed: nothing was recorded for it.
  if (v.establishes === undefined) v.establishes = "";
  for (const k of ["prediction", "observation", "interpretation", "reason", "establishes", "unsupported", "miss"]) if (!isText(v[k])) throw new Error(`${what} has a damaged reasoning record.`);
  if (v.decision !== "" && v.decision !== "change" && v.decision !== "retain") throw new Error(`${what} has a damaged reasoning record.`);
  if (v.editedAt !== null && !isStamp(v.editedAt)) throw new Error(`${what} has a damaged reasoning record.`);
  let check: PredictionCheck | null = null;
  if (v.check !== null) {
    try {
      check = checkPrediction(v.check, catalog);
    } catch {
      throw new Error(`${what} has a damaged reasoning record.`);
    }
  }
  return { prediction: v.prediction as string, check, observation: v.observation as string, interpretation: v.interpretation as string, decision: v.decision, reason: v.reason as string, establishes: v.establishes as string, unsupported: v.unsupported as string, miss: v.miss as string, editedAt: v.editedAt as string | null };
}

function readSpecs(v: unknown, c: CaseDef): Record<string, SpecDraft> {
  const out: Record<string, SpecDraft> = {};
  if (!isObj(v)) return out;
  for (const [id, x] of Object.entries(v)) {
    if (!c.analytes.includes(id) || !isObj(x)) continue;
    const purpose = ["content", "identity", "substitution", "activity"].includes(x.purpose as string) ? (x.purpose as SpecDraft["purpose"]) : "";
    const status = ["measured", "provisional", "candidate", "none"].includes(x.status as string) ? (x.status as SpecDraft["status"]) : "";
    out[id] = { tolerancePct: isNum(x.tolerancePct, 1, 50) ? x.tolerancePct : 15, purpose, status, basis: isText(x.basis) ? x.basis : "" };
  }
  return out;
}

function readConclusion(v: unknown): Conclusion {
  const c = emptyConclusion();
  if (!isObj(v)) return c;
  for (const k of ["evidence", "inference", "unknown", "nextTest"] as const) if (isText(v[k])) c[k] = v[k];
  if (v.decision === "accept" || v.decision === "reject" || v.decision === "more") c.decision = v.decision;
  if (isStamp(v.editedAt)) c.editedAt = v.editedAt;
  return c;
}

function checkMethod(m: unknown, c: CaseDef, catalog: Catalog, what: string): void {
  const L = METHOD_LIMITS;
  if (!isObj(m)) throw new Error(`${what} has no method.`);
  if (typeof m.columnId !== "string" || !catalog.columns.has(m.columnId)) throw new Error(`${what} uses a column this version does not have.`);
  if (!c.modifiers.includes(m.modifier as never)) throw new Error(`${what} uses a solvent this case does not have.`);
  // Notebooks saved before buffers existed take the case's usual buffer.
  if (m.buffer === undefined) m.buffer = c.defaultMethod.buffer;
  if (m.buffer !== undefined && (typeof m.buffer !== "string" || !c.buffers.includes(m.buffer))) throw new Error(`${what} uses a buffer this case does not have.`);
  if (!isNum(m.pH, 0, 14) || !isNum(m.tempC, L.tempC[0], L.tempC[1]) || !isNum(m.flowMlMin, L.flow[0], L.flow[1]) || !isNum(m.runTimeMin, L.runTime[0], L.runTime[1]) || !isNum(m.injUl, L.inj[0], L.inj[1])) throw new Error(`${what} has a method setting out of range.`);
  if (!Array.isArray(m.program) || m.program.length < 1 || m.program.length > L.steps) throw new Error(`${what} has a bad gradient table.`);
  for (const p of m.program) if (!isObj(p) || !isNum(p.t, 0, 1e4) || !isNum(p.phi, 0, 1)) throw new Error(`${what} has a bad gradient table.`);
  const d = m.detector;
  if (!isObj(d) || !isNum(d.rateHz, L.rate[0], L.rate[1])) throw new Error(`${what} has a bad detector setting.`);
  if (d.kind === "uv" ? !isNum(d.nm, L.nm[0], L.nm[1]) : d.kind === "ms" ? !isNum(d.mz, L.mz[0], L.mz[1]) || (d.polarity !== "pos" && d.polarity !== "neg") : true) throw new Error(`${what} has a bad detector setting.`);
}

/**
 * Read a notebook from text. Every field is checked, so a damaged, hand-edited or
 * out-of-date file is refused with a message instead of breaking the page later.
 */
export function loadSession(text: string, catalog: Catalog): Session {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Method Bench notebook.");
  }
  if (!isObj(raw) || (raw.version !== 1 && raw.version !== 2) || !Array.isArray(raw.runs) || typeof raw.seed !== "string" || typeof raw.caseId !== "string") throw new Error("This file is not a Method Bench notebook.");
  const c = catalog.cases.get(raw.caseId);
  if (!c) throw new Error("This notebook uses a case this version does not have.");
  const instrument = typeof raw.instrumentId === "string" ? catalog.instruments.get(raw.instrumentId) : undefined;
  if (typeof raw.instrumentId !== "string" || !instrument) throw new Error("This notebook uses an instrument this version does not have.");
  if (raw.runs.length > 5000) throw new Error("This notebook has too many injections to load.");
  const version = raw.version;
  const investigations: Investigation[] = [];
  if (version === 2 && Array.isArray(raw.investigations)) {
    for (const x of raw.investigations.slice(0, 500)) {
      if (!isObj(x) || !isNum(x.id, 1, 1e6) || !Number.isInteger(x.id) || !isText(x.question) || !VARIABLES.some((k) => k.id === x.variable) || investigations.some((y) => y.id === x.id)) throw new Error("This notebook has a damaged investigation.");
      investigations.push({ id: x.id, question: x.question, variable: x.variable as Variable });
    }
  }
  const runs: RunRecord[] = [];
  const seen = new Set<number>();
  for (const [i, r] of raw.runs.entries()) {
    const what = `Injection ${i + 1}`;
    if (!isObj(r) || !isNum(r.id, 1, 1e7) || !Number.isInteger(r.id) || seen.has(r.id)) throw new Error(`${what} has no valid run number.`);
    seen.add(r.id);
    checkMethod(r.method, c, catalog, what);
    // What `inject` refuses is refused here too, so a file edited by hand cannot hold a run that will not compute.
    const method = r.method as unknown as Method;
    if ((method.runTimeMin * 60 * method.detector.rateHz) / 1e6 > 1) throw new Error(`${what} would record more than a million data points.`);
    const faults = methodFaults(method, instrument, catalog.columns.get(method.columnId)!);
    if (faults.length > 0) throw new Error(`${what} has a method that cannot run. ${faults.join(" ")}`);
    if (!isNum(r.diluentPhi, 0, 1)) throw new Error(`${what} has a bad diluent.`);
    const spec = r.spec;
    if (!isObj(spec)) throw new Error(`${what} has no sample.`);
    if (spec.kind === "standard") {
      checkLevels(spec.levels, catalog, what);
      if (!isNum(spec.prep, 1, 1e6)) throw new Error(`${what} has a bad preparation number.`);
      checkStress(spec.stress, what);
    } else if (spec.kind === "unknown") {
      if (!isNum(spec.prep, 1, 1e6) || !isNum(spec.mg, 0.001, 1e6) || !isNum(spec.ml, 0.001, 1e6) || !isNum(spec.dilution, 1, 1e9)) throw new Error(`${what} has a bad sample preparation.`);
      if (spec.spike !== undefined) checkLevels(spec.spike, catalog, what);
      checkStress(spec.stress, what);
    } else if (spec.kind !== "blank") throw new Error(`${what} has an unknown sample type.`);
    const labels = Array.isArray(r.labels) ? r.labels.filter((l): l is { tR: number; soluteId: string } => isObj(l) && isNum(l.tR, 0, 1e4) && typeof l.soluteId === "string").map((l) => ({ tR: l.tR, soluteId: l.soluteId })) : [];
    // Version 1 had neither field. In version 2 both are checked, so a damaged record is refused.
    if (version === 2 && r.at !== null && !isStamp(r.at)) throw new Error(`${what} has a bad time.`);
    const at = version === 2 ? (r.at as string | null) : null;
    const reasoning = version === 2 ? checkReasoning(r.reasoning, catalog, what) : emptyReasoning();
    const investigation = version === 2 && isNum(r.investigation, 1, 1e6) && investigations.some((x) => x.id === r.investigation) ? r.investigation : null;
    runs.push({ id: r.id, method, spec: spec as unknown as SampleSpec, diluentPhi: r.diluentPhi, labels, note: typeof r.note === "string" ? r.note : "", at, investigation, reasoning });
  }
  const d = defaultAnalysis(c);
  const a = isObj(raw.analysis) ? raw.analysis : {};
  const integ = isObj(a.integration) ? a.integration : {};
  const crit = isObj(a.criteria) ? a.criteria : {};
  const num = (v: unknown, lo: number, hi: number, fallback: number): number => (isNum(v, lo, hi) ? v : fallback);
  const analysis: AnalysisSettings = {
    refRun: isNum(a.refRun, 1, 1e7) && seen.has(a.refRun) ? a.refRun : null,
    solute: typeof a.solute === "string" && c.analytes.includes(a.solute) ? a.solute : d.solute,
    weighting: a.weighting === "1/x" || a.weighting === "1/x2" ? a.weighting : "none",
    response: a.response === "height" ? "height" : "area",
    excluded: Array.isArray(a.excluded) ? a.excluded.filter((x): x is string => typeof x === "string").slice(0, 10000) : [],
    integration: { minSignalToNoise: num(integ.minSignalToNoise, 2, 1000, 6), tStart: num(integ.tStart, 0, 1e4, 0) },
    criteria: { areaRsd: num(crit.areaRsd, 0.01, 100, d.criteria.areaRsd), resolution: num(crit.resolution, 0, 100, d.criteria.resolution), symLo: num(crit.symLo, 0, 10, d.criteria.symLo), symHi: num(crit.symHi, 0, 10, d.criteria.symHi), plates: num(crit.plates, 0, 1e7, d.criteria.plates) },
    specs: version === 2 ? readSpecs(a.specs, c) : {},
  };
  const maxId = runs.reduce((m, r) => Math.max(m, r.id), 0);
  return {
    version,
    caseId: c.id,
    seed: raw.seed.slice(0, 200),
    instrumentId: raw.instrumentId,
    runs,
    nextId: Math.max(maxId + 1, isNum(raw.nextId, 1, 1e7) ? Math.floor(raw.nextId) : 1),
    debriefAt: isNum(raw.debriefAt, 0, 1e7) ? raw.debriefAt : null,
    student: typeof raw.student === "string" ? raw.student.slice(0, 200) : "",
    analysis,
    requirePrediction: version === 2 && raw.requirePrediction === true,
    investigations,
    conclusion: version === 2 ? readConclusion(raw.conclusion) : emptyConclusion(),
  };
}
