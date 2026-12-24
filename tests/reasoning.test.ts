// The reasoning record: predictions fixed at injection, compared with the student's own
// named peaks, saved with the notebook, and older notebooks left exactly as they were.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/index.ts";
import { methodChanges, outcomeOf, reasoningCounts, revisions, RS_TOLERANCE } from "../src/lab/reasoning.ts";
import { Lab, loadSession, newSession, saveSession, type Executed } from "../src/lab/session.ts";

const cannabis = catalog.cases.get("cannabis")!;
const method = { ...structuredClone(cannabis.defaultMethod), columnId: "cb-c18sp", runTimeMin: 14 };
const std = (x: number) => ({ kind: "standard" as const, levels: Object.fromEntries(cannabis.analytes.map((id) => [id, x])), prep: 1 });

/** Stands in for a student who has injected single standards: names each peak from the true peak list. */
function nameAll(lab: Lab, ex: Executed): void {
  for (const p of ex.integration.peaks) {
    const near = ex.result.peaks.filter((t) => t.eluted && t.area > 0).sort((a, b) => Math.abs(a.tR - p.tR) - Math.abs(b.tR - p.tR))[0];
    if (near && Math.abs(near.tR - p.tR) < 0.15) lab.label(ex.record.id, p.tR, near.soluteId);
  }
}

describe("predictions", () => {
  it("a retention-time prediction is compared only once the peak is named, and against the integrated peak", () => {
    const lab = new Lab(catalog, newSession(cannabis, "R-1", "uhplc"));
    const run = lab.inject(method, std(40), 0.8, { at: "2026-12-10T10:00:00.000Z", prediction: "CBD near six minutes", check: { kind: "tR", soluteId: "cbd", min: 6 } });
    expect(outcomeOf(lab, lab.execute(run))).toEqual({ status: "unnamed", missing: ["cbd"] });
    nameAll(lab, lab.execute(run));
    const ex = lab.execute(run);
    const o = outcomeOf(lab, ex);
    if (o.status !== "compared") throw new Error("not compared");
    const peak = lab.peakOf(ex, "cbd")!;
    expect(o.observed).toBe(peak.tR);
    expect(o.difference).toBeCloseTo(peak.tR - 6, 12);
    expect(o.percent).toBeCloseTo((100 * (peak.tR - 6)) / 6, 9);
    expect(o.agrees).toBe(Math.abs(peak.tR - 6) <= 0.02 * 6);
  });

  it("resolution of a named pair uses the half-height definition of the peak table, for peaks that are not neighbours too", () => {
    const lab = new Lab(catalog, newSession(cannabis, "R-2", "uhplc"));
    const run = lab.inject(method, std(40), 0.8, { prediction: "well apart", check: { kind: "rs", a: "cbn", b: "cbd", value: 3 } });
    nameAll(lab, lab.execute(run));
    const ex = lab.execute(run);
    const a = lab.peakOf(ex, "cbd")!;
    const b = lab.peakOf(ex, "cbn")!;
    const o = outcomeOf(lab, ex);
    if (o.status !== "compared") throw new Error("not compared");
    expect(o.observed).toBeCloseTo((1.18 * Math.abs(b.tR - a.tR)) / (a.wHalf + b.wHalf), 12);
    expect(o.agrees).toBe(Math.abs(o.observed - 3) <= RS_TOLERANCE);
    // Neighbouring peaks: the same number the peak table shows.
    const later = ex.integration.peaks[3]!;
    const earlier = ex.integration.peaks[2]!;
    const n1 = ex.names.get(earlier.n);
    const n2 = ex.names.get(later.n);
    if (n1 && n2) {
      const lab2 = new Lab(catalog, newSession(cannabis, "R-2", "uhplc"));
      const again = lab2.inject(method, std(40), 0.8, { prediction: "x", check: { kind: "rs", a: n1, b: n2, value: 1 } });
      nameAll(lab2, lab2.execute(again));
      const o2 = outcomeOf(lab2, lab2.execute(again));
      if (o2.status !== "compared") throw new Error("not compared");
      expect(o2.observed).toBeCloseTo(later.resolution, 9);
    }
  });

  it("an elution order is judged from the named peaks", () => {
    const lab = new Lab(catalog, newSession(cannabis, "R-3", "uhplc"));
    const right = lab.inject(method, std(40), 0.8, { prediction: "acid first", check: { kind: "order", first: "cbda", second: "d9thc" } });
    const wrong = lab.inject(method, std(40), 0.8, { prediction: "neutral first", check: { kind: "order", first: "d9thc", second: "cbda" } });
    nameAll(lab, lab.execute(right));
    const a = outcomeOf(lab, lab.execute(right));
    const b = outcomeOf(lab, lab.execute(wrong));
    expect(a.status === "compared" && a.agrees).toBe(true);
    expect(b.status === "compared" && !b.agrees).toBe(true);
  });

  it("a notebook that requires a prediction refuses an injection without one, and records nothing", () => {
    const s = newSession(cannabis, "R-4", "uhplc");
    s.requirePrediction = true;
    const lab = new Lab(catalog, s);
    expect(() => lab.inject(method, std(40), 0.8)).toThrow(/prediction/);
    expect(() => lab.inject(method, std(40), 0.8, { prediction: "   " })).toThrow(/prediction/);
    expect(lab.session.runs.length).toBe(0);
    lab.inject(method, std(40), 0.8, { prediction: "ten peaks" });
    expect(lab.session.runs.length).toBe(1);
    // The rule cannot be dropped once there is a record made under it.
    lab.requirePrediction(false);
    expect(lab.session.requirePrediction).toBe(true);
  });

  it("the prediction cannot be rewritten after the run; the after-run entry can", () => {
    const lab = new Lab(catalog, newSession(cannabis, "R-5", "uhplc"));
    const run = lab.inject(method, std(40), 0.8, { prediction: "before" });
    lab.reason(run.id, { observation: "ten peaks", decision: "change", reason: "pair 4 and 5 touch", ...({ prediction: "after" } as object) }, "2026-12-10T10:05:00.000Z");
    expect(run.reasoning.prediction).toBe("before");
    expect(run.reasoning.observation).toBe("ten peaks");
    expect(run.reasoning.decision).toBe("change");
    expect(run.reasoning.editedAt).toBe("2026-12-10T10:05:00.000Z");
  });

  it("a bad check is refused at injection", () => {
    const lab = new Lab(catalog, newSession(cannabis, "R-6", "uhplc"));
    expect(() => lab.inject(method, std(40), 0.8, { prediction: "x", check: { kind: "tR", soluteId: "nothing", min: 3 } })).toThrow();
    expect(() => lab.inject(method, std(40), 0.8, { prediction: "x", check: { kind: "rs", a: "cbd", b: "cbd", value: 2 } })).toThrow();
    expect(lab.session.runs.length).toBe(0);
  });
});

describe("revisions", () => {
  it("lists each change of method in words, and skips replicates", () => {
    const lab = new Lab(catalog, newSession(cannabis, "V-1", "uhplc"));
    lab.inject(method, std(40), 0.8);
    lab.inject(method, std(40), 0.8);
    const first = lab.session.runs[1]!;
    lab.reason(first.id, { decision: "change", reason: "last pair too close" }, null);
    lab.inject({ ...method, tempC: method.tempC + 10 }, std(40), 0.8);
    lab.inject({ ...method, tempC: method.tempC + 10, flowMlMin: 0.25 }, std(40), 0.8);
    const list = revisions(lab.session);
    expect(list.map((v) => [v.from.id, v.run.id])).toEqual([[2, 3], [3, 4]]);
    expect(list[0]!.changes).toEqual([`temperature ${method.tempC} to ${method.tempC + 10} °C`]);
    expect(methodChanges(method, method)).toEqual([]);
    const c = reasoningCounts(lab);
    expect(c.revisions).toBe(2);
    expect(c.revisionsReasoned).toBe(1);
    expect(c.changes).toBe(1);
  });
});

describe("the notebook file", () => {
  it("version 2 saves and reloads every reasoning field and time exactly", () => {
    const lab = new Lab(catalog, newSession(cannabis, "F-1", "uhplc"));
    const run = lab.inject(method, std(40), 0.8, { at: "2026-12-10T10:00:00.000Z", prediction: "CBD before THC", check: { kind: "order", first: "cbd", second: "d9thc" } });
    lab.reason(run.id, { observation: "o", interpretation: "i", decision: "retain", reason: "r", establishes: "e", unsupported: "u", miss: "m" }, "2026-12-10T10:06:00.000Z");
    const inv = lab.investigate("Does heat help?", "temperature");
    lab.inject(method, std(40), 0.8, { investigation: inv.id });
    lab.specify("cbd", { tolerancePct: 10, purpose: "content", status: "provisional", basis: "one lot" });
    lab.conclude({ decision: "more", evidence: "ev", inference: "in", unknown: "un", nextTest: "nt" }, "2026-12-10T10:09:00.000Z");
    const text = saveSession(lab.session);
    const back = loadSession(text, catalog);
    expect(back).toEqual(lab.session);
    expect(saveSession(back)).toBe(text);
    expect(back.version).toBe(2);
  });

  it("the shipped version 1 notebooks save back to the same text, so their fingerprints stand", () => {
    for (const name of ["hemp-full-exercise", "greentea-scouting-and-fit", "greentea-coeluting-interferent"]) {
      const text = readFileSync(new URL(`../public/examples/${name}.json`, import.meta.url), "utf8");
      const s = loadSession(text, catalog);
      expect(s.version, name).toBe(1);
      expect(saveSession(s), name).toBe(text);
    }
  });

  it("a version 1 notebook becomes version 2 when an injection or an entry is added, and not when a peak is named", () => {
    const text = readFileSync(new URL("../public/examples/greentea-scouting-and-fit.json", import.meta.url), "utf8");
    const named = new Lab(catalog, loadSession(text, catalog));
    const r = named.session.runs[0]!;
    named.label(r.id, named.execute(r).integration.peaks[0]!.tR, "unka");
    expect(named.session.version).toBe(1);
    const entered = new Lab(catalog, loadSession(text, catalog));
    entered.reason(entered.session.runs[0]!.id, { observation: "one peak" }, null);
    expect(entered.session.version).toBe(2);
    expect(loadSession(saveSession(entered.session), catalog).runs[0]!.reasoning.observation).toBe("one peak");
    const injected = new Lab(catalog, loadSession(text, catalog));
    injected.inject(injected.session.runs[0]!.method, { kind: "blank" }, 0.05);
    expect(injected.session.version).toBe(2);
  });

  it("a damaged reasoning record or time is refused", () => {
    const lab = new Lab(catalog, newSession(cannabis, "F-2", "uhplc"));
    lab.inject(method, std(40), 0.8, { at: "2026-12-10T10:00:00.000Z", prediction: "p" });
    const good = JSON.parse(saveSession(lab.session));
    const broken = (change: (s: { runs: Array<Record<string, unknown> & { reasoning: Record<string, unknown> }> }) => void): string => {
      const copy = structuredClone(good);
      change(copy);
      return JSON.stringify(copy);
    };
    expect(() => loadSession(broken((s) => { s.runs[0]!.at = "yesterday"; }), catalog)).toThrow(/time/);
    expect(() => loadSession(broken((s) => { s.runs[0]!.reasoning.decision = "maybe"; }), catalog)).toThrow(/reasoning/);
    expect(() => loadSession(broken((s) => { s.runs[0]!.reasoning.observation = 4; }), catalog)).toThrow(/reasoning/);
    expect(() => loadSession(broken((s) => { s.runs[0]!.reasoning.check = { kind: "tR", soluteId: "nothing", min: 2 }; }), catalog)).toThrow(/reasoning/);
    expect(() => loadSession(broken((s) => { s.runs[0]!.reasoning.prediction = "x".repeat(5000); }), catalog)).toThrow(/reasoning/);
  });
});

describe("marking", () => {
  it("one row per notebook, with the reported result beside the truth, and CSV that a spreadsheet reads safely", async () => {
    const { classCsv, csvField, markRow, trailCsv } = await import("../src/lab/marking.ts");
    const { truthFor } = await import("../src/lab/samples.ts");
    const lab = new Lab(catalog, newSession(cannabis, "M-1", "uhplc"));
    lab.session.student = "Ada, \"Countess\"";
    for (const x of [2, 10, 40, 100, 200]) nameAll(lab, lab.execute(lab.inject(method, std(x), 0.8, { at: "2026-12-10T09:00:00.000Z", prediction: "=SUM(A1)" })));
    for (const prep of [1, 2]) lab.inject(method, { kind: "unknown", prep, mg: 100, ml: 50, dilution: 1 }, 0.8, { at: "2026-12-10T09:30:00.000Z" });
    const row = markRow(lab);
    const truth = truthFor(cannabis, "M-1");
    expect(row.situation).toBe(truth.variant.id);
    expect(row.counts.runs).toBe(7);
    expect(row.counts.predicted).toBe(5);
    expect(row.counts.first).toBe("2026-12-10T09:00:00.000Z");
    expect(row.counts.last).toBe("2026-12-10T09:30:00.000Z");
    const cbda = row.results.find((r) => r.soluteId === "cbda")!;
    expect(cbda.preparations).toBe(2);
    // The uncorrected result reads low by the recovery, within preparation scatter.
    expect(Math.abs(cbda.reported! / (cbda.truth * truth.recovery) - 1)).toBeLessThan(0.04);

    expect(csvField('a "b", c')).toBe('"a ""b"", c"');
    expect(csvField("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvField(-3.5)).toBe("-3.5");
    expect(csvField(null)).toBe("");
    const table = classCsv([{ file: "ada.json", fingerprint: "X", lab }]).split("\r\n");
    expect(table.length).toBe(3);
    expect(table[0]!.split(",").length).toBe(34 + 2 * cannabis.analytes.length);
    expect(table[1]).toContain('"Ada, ""Countess"""');
    const trail = trailCsv([{ file: "ada.json", lab }]).split("\r\n");
    expect(trail.length).toBe(9);
    expect(trail[1]).toContain("'=SUM(A1)");
  });

  it("every hidden situation has a worked key", () => {
    for (const c of catalog.cases.values()) for (const v of c.variants) expect(v.key.length, `${c.id} ${v.id}`).toBeGreaterThanOrEqual(3);
  });
});

describe("investigations: one thing changed, the rest held", () => {
  it("names what differs from the reference run, and flags anything changed besides the variable under study", async () => {
    const { controlOf, variablesChanged } = await import("../src/lab/reasoning.ts");
    const lab = new Lab(catalog, newSession(cannabis, "I-1", "uhplc"));
    const inv = lab.investigate("Does a warmer column part the last pair?", "temperature");
    const ref = lab.inject(method, std(40), 0.8, { investigation: inv.id });
    const repeat = lab.inject(method, std(40), 0.8, { investigation: inv.id });
    const clean = lab.inject({ ...method, tempC: method.tempC + 10 }, std(40), 0.8, { investigation: inv.id });
    const loose = lab.inject({ ...method, tempC: method.tempC + 20, flowMlMin: 0.25 }, std(40), 0.8, { investigation: inv.id });
    const off = lab.inject({ ...method, columnId: "cb-c18" }, std(40), 0.8, { investigation: inv.id });
    const outside = lab.inject(method, std(40), 0.8);
    expect(controlOf(lab.session, ref)).toEqual({ against: null, changed: [], alsoChanged: [], variableChanged: false });
    expect(controlOf(lab.session, repeat)!.changed).toEqual([]);
    expect(controlOf(lab.session, clean)).toMatchObject({ changed: ["temperature"], alsoChanged: [], variableChanged: true });
    expect(controlOf(lab.session, loose)).toMatchObject({ changed: ["temperature", "flow"], alsoChanged: ["flow"], variableChanged: true });
    expect(controlOf(lab.session, off)).toMatchObject({ alsoChanged: ["column"], variableChanged: false });
    expect(controlOf(lab.session, outside)).toBeNull();
    // A different vial is a change too.
    const other = lab.inject(method, std(80), 0.8, { investigation: inv.id });
    expect(variablesChanged(ref, other)).toEqual(["sample"]);
    expect(() => lab.investigate("   ", "flow")).toThrow(/question/);
    // A run cannot be filed under an investigation that does not exist.
    expect(lab.inject(method, std(40), 0.8, { investigation: 99 }).investigation).toBeNull();
  });

  it("a notebook saved before the newer fields existed still loads, with those fields empty", () => {
    const lab = new Lab(catalog, newSession(cannabis, "I-2", "uhplc"));
    lab.inject(method, std(40), 0.8, { prediction: "p" });
    const old = JSON.parse(saveSession(lab.session));
    delete old.investigations;
    delete old.conclusion;
    delete old.analysis.specs;
    delete old.runs[0].investigation;
    delete old.runs[0].reasoning.establishes;
    const back = loadSession(JSON.stringify(old), catalog);
    expect(back.investigations).toEqual([]);
    expect(back.conclusion.decision).toBe("");
    expect(back.analysis.specs).toEqual({});
    expect(back.runs[0]!.investigation).toBeNull();
    expect(back.runs[0]!.reasoning.establishes).toBe("");
    expect(back.runs[0]!.reasoning.prediction).toBe("p");
  });
});

describe("provisional specification", () => {
  it("refuses a range until the results can carry one, and says why; then gives mean plus or minus the tolerance", async () => {
    const { calibrate } = await import("../src/lab/analysis.ts");
    const { provisionalRange } = await import("../src/lab/spec.ts");
    const lab = new Lab(catalog, newSession(cannabis, "S-1", "uhplc"));
    const a = lab.session.analysis;
    const cal = () => calibrate(lab, method, "cbda", a.weighting, a.response);
    for (const x of [10, 40]) nameAll(lab, lab.execute(lab.inject(method, std(x), 0.8)));
    lab.inject(method, { kind: "unknown", prep: 1, mg: 100, ml: 50, dilution: 10 }, 0.8);
    let r = provisionalRange(lab, method, "cbda", cal(), a.response, 15);
    expect(r.reasons.join(" ")).toMatch(/2 concentration/);
    expect(r.reasons.join(" ")).toMatch(/sample preparation/);
    nameAll(lab, lab.execute(lab.inject(method, std(100), 0.8)));
    r = provisionalRange(lab, method, "cbda", cal(), a.response, 15);
    expect(r.reasons.join(" ")).not.toMatch(/concentration\(s\)/);
    expect(r.reasons.join(" ")).toMatch(/1 sample preparation/);
    for (const prep of [2, 3]) lab.inject(method, { kind: "unknown", prep, mg: 100, ml: 50, dilution: 10 }, 0.8);
    r = provisionalRange(lab, method, "cbda", cal(), a.response, 15);
    expect(r.reasons, r.reasons.join(" | ")).toEqual([]);
    expect(r.preparations).toBe(3);
    expect(r.lo).toBeCloseTo(r.mean * 0.85, 9);
    expect(r.hi).toBeCloseTo(r.mean * 1.15, 9);
    // An undiluted sample is far above the top standard: outside the calibrated range.
    lab.inject(method, { kind: "unknown", prep: 4, mg: 100, ml: 50, dilution: 1 }, 0.8);
    r = provisionalRange(lab, method, "cbda", cal(), a.response, 15);
    expect(r.reasons.join(" ")).toMatch(/outside the calibrated range/);
  });
});
