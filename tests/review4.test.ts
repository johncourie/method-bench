// Regression tests for defects confirmed in the second code review of 2026-12-23.
import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/index.ts";
import { migrate } from "../src/engine/gradient.ts";
import { calibrate, neighbourResolution, replicateKey, resolutionText, suitability } from "../src/lab/analysis.ts";
import { degrade, exact, networkOf } from "../src/lab/degradation.ts";
import { Lab, newSession } from "../src/lab/session.ts";
import { provisionalRange } from "../src/lab/spec.ts";
import type { RunRecord } from "../src/lab/types.ts";

const cannabis = catalog.cases.get("cannabis")!;
const greentea = catalog.cases.get("greentea")!;
const all = (x: number): Record<string, number> => Object.fromEntries(cannabis.analytes.map((id) => [id, x]));

describe("two peaks that run together", () => {
  // At 60% B on the C18 column CBD and THCV leave within a tenth of a minute of each other:
  // the valley between them stays above half height, so neither has a width that can be read.
  const m = { ...structuredClone(cannabis.defaultMethod), columnId: "cb-c18", program: [{ t: 0, phi: 0.6 }] };
  const lab = new Lab(catalog, newSession(cannabis, "PAIR-1", "uhplc"));
  const runs: RunRecord[] = [];
  for (const level of [20, 50, 100]) runs.push(lab.inject(m, { kind: "standard", levels: all(level), prep: 1 }, 0.8));
  runs.push(lab.inject(m, { kind: "standard", levels: all(50), prep: 1 }, 0.8));
  for (const prep of [1, 2, 3]) lab.inject(m, { kind: "unknown", prep, mg: cannabis.product.prepMg, ml: cannabis.product.prepMl, dilution: 1 }, 0.8);
  const first = lab.execute(runs[1]!);
  const truth = first.result.peaks.find((p) => p.soluteId === "cbd")!;
  const cbd = [...first.integration.peaks].sort((p, q) => Math.abs(p.tR - truth.tR) - Math.abs(q.tR - truth.tR))[0]!;
  const pair = first.integration.peaks.filter((p) => p.n === cbd.n || p.n === cbd.n + 1);
  lab.label(runs[1]!.id, cbd.tR, "cbd");

  it("are a pair the integrator splits at a valley, with no width at half height on either", () => {
    expect(pair.length).toBe(2);
    expect(pair.every((p) => Number.isNaN(p.wHalf))).toBe(true);
    expect(pair[0]!.endKind).toBe("valley");
    expect(pair[1]!.tR - pair[0]!.tR).toBeLessThan(0.25);
  });

  it("have a resolution that is not measurable, which is not the same as having no neighbour", () => {
    const rs = neighbourResolution(first.integration.peaks, cbd);
    expect(Number.isNaN(rs)).toBe(true);
    expect(resolutionText(rs)).toBe("not measurable");
  });

  it("do not pass system suitability on resolution", () => {
    const s = suitability(lab, m, "cbd")!;
    expect(s.n).toBe(2);
    expect(Number.isNaN(s.resolutionMin)).toBe(true);
    // Any limit at all: unknown does not meet it.
    expect(s.resolutionMin >= 0.1).toBe(false);
  });

  it("cannot carry a specification range", () => {
    const cal = calibrate(lab, m, "cbd", "none", "area");
    expect(cal.fit).not.toBeNull();
    const range = provisionalRange(lab, m, "cbd", cal, "area", 15);
    expect(range.preparations).toBe(3);
    expect(range.reasons.some((r) => r.includes("resolution"))).toBe(true);
  });

  it("a peak with nothing on either side is alone, and one with measured neighbours has a number", () => {
    const solo = new Lab(catalog, newSession(cannabis, "PAIR-2", "uhplc"));
    const one = solo.execute(solo.inject(m, { kind: "standard", levels: { cbn: 50 }, prep: 1 }, 0.8));
    expect(one.integration.peaks.length).toBe(1);
    expect(neighbourResolution(one.integration.peaks, one.integration.peaks[0]!)).toBe(Infinity);
    expect(resolutionText(Infinity)).toBe("alone");
    // The first peak of the mixture has no peak before it and a measured one after it.
    const head = first.integration.peaks[0]!;
    const rs = neighbourResolution(first.integration.peaks, head);
    expect(rs).toBe(first.integration.peaks[1]!.resolution);
    expect(Number.isFinite(rs)).toBe(true);
  });
});

describe("replicates and the injection volume", () => {
  const m = { ...structuredClone(cannabis.defaultMethod), columnId: "cb-c18sp", runTimeMin: 14 };
  const name = (lab: Lab, r: RunRecord): void => {
    const ex = lab.execute(r);
    const truth = ex.result.peaks.find((p) => p.soluteId === "cbn")!;
    lab.label(r.id, [...ex.integration.peaks].sort((p, q) => Math.abs(p.tR - truth.tR) - Math.abs(q.tR - truth.tR))[0]!.tR, "cbn");
  };

  it("replicates are still found when the latest run of the method used another volume", () => {
    const lab = new Lab(catalog, newSession(cannabis, "VOL-1", "uhplc"));
    const reps = [1, 2, 3].map(() => lab.inject(m, { kind: "standard", levels: all(40), prep: 1 }, 0.8));
    name(lab, reps[0]!);
    // The same method, a smaller injection: the reference method is now this run's.
    const small = lab.inject({ ...m, injUl: m.injUl / 2 }, { kind: "standard", levels: all(40), prep: 1 }, 0.8);
    const s = suitability(lab, small.method, "cbn");
    expect(s?.runIds).toEqual(reps.map((r) => r.id));
  });

  it("the same vial at two volumes is not a pair of replicates", () => {
    const lab = new Lab(catalog, newSession(cannabis, "VOL-2", "uhplc"));
    const a = lab.inject(m, { kind: "standard", levels: all(40), prep: 1 }, 0.8);
    const b = lab.inject({ ...m, injUl: m.injUl / 2 }, { kind: "standard", levels: all(40), prep: 1 }, 0.8);
    name(lab, a);
    expect(suitability(lab, m, "cbn")).toBeNull();
    type Standard = RunRecord & { spec: { kind: "standard" } };
    expect(replicateKey(a as Standard)).not.toBe(replicateKey(b as Standard));
  });

  it("between two sets of the same size, the one at the volume of the reference method is used", () => {
    const lab = new Lab(catalog, newSession(cannabis, "VOL-3", "uhplc"));
    const small = [1, 2].map(() => lab.inject({ ...m, injUl: m.injUl / 2 }, { kind: "standard", levels: all(40), prep: 1 }, 0.8));
    const full = [1, 2].map(() => lab.inject(m, { kind: "standard", levels: all(40), prep: 1 }, 0.8));
    name(lab, small[0]!);
    expect(suitability(lab, m, "cbn")?.runIds).toEqual(full.map((r) => r.id));
    expect(suitability(lab, small[0]!.method, "cbn")?.runIds).toEqual(small.map((r) => r.id));
  });
});

describe("degradation the stepped solution cannot follow, though each loss is inside the limit", () => {
  const total = (m: ReadonlyMap<string, number>): number => [...m.values()].reduce((s, v) => s + v, 0);

  it("epimers that convert both ways stay bounded just past the limit of the step", () => {
    // Green tea, heat, 150 degC: EGCG to GCG and back have rate constants near 45 and 6 per hour.
    // Each is inside the limit of the step at 1095 to 1100 h; their sum is not.
    const ids = [...greentea.analytes, ...greentea.extraStandards];
    const start = new Map(ids.map((id) => [id, 1]));
    for (const hours of [1093, 1095, 1098, 1100]) {
      const out = degrade(start, greentea.reactions, "heat", hours, 150);
      // Epimerisation makes nothing and loses nothing.
      expect(total(out)).toBeCloseTo(ids.length, 6);
      const ref = exact(networkOf([...out.keys()], greentea.reactions, "heat", 150), [...out.keys()].map((id) => start.get(id) ?? 0), hours);
      [...out.values()].forEach((v, i) => expect(v).toBeCloseTo(ref[i]!, 9));
    }
  });

  it("a chain of reactions does not make material when the step is too coarse for it", () => {
    // Cannabinoids in acid: CBD to the two THCs, and delta-9 on to delta-8. Every yield is one.
    const ids = [...cannabis.analytes, ...cannabis.extraStandards];
    const start = new Map(ids.map((id) => [id, 1]));
    for (const [hours, tempC] of [[720, 175], [650, 175], [200, 200]] as const) {
      const out = degrade(start, cannabis.reactions, "acid", hours, tempC);
      expect(total(out)).toBeCloseTo(ids.length, 6);
    }
  });

  it("inside the limits of the bench the stepped solution is the one returned", () => {
    // 720 h at 150 degC is at the ceiling on steps, and the stepped solution follows it:
    // the answer is the stepped one to the last bit, which the exact one is not.
    const ids = [...greentea.analytes, ...greentea.extraStandards];
    const start = new Map(ids.map((id, i) => [id, 1 + 0.1 * i]));
    const out = degrade(start, greentea.reactions, "heat", 720, 150);
    const ref = exact(networkOf([...out.keys()], greentea.reactions, "heat", 150), [...out.keys()].map((id) => start.get(id) ?? 0), 720);
    const got = [...out.values()];
    got.forEach((v, i) => expect(v).toBeCloseTo(ref[i]!, 9));
    expect(got.some((v, i) => v !== ref[i])).toBe(true);
  });
});

describe("migration through a flat programme", () => {
  it("works out the retention factor once for a composition, not at every stage of every step", () => {
    let asked = 0;
    const run = (program: Array<{ t: number; phi: number }>): ReturnType<typeof migrate> =>
      migrate({ program, t0: 1, tD: 0.5, k: (phi) => { asked++; return Math.exp(6 - 8 * phi); }, dlnk: () => -8, h: () => 1e-4, v0: 0, tMax: 30 });
    const flat = run([{ t: 0, phi: 0.5 }]);
    expect(asked).toBe(1);
    // Closed form for an isocratic run: tR = t0 (1 + k).
    expect(flat.tR).toBeCloseTo(1 + Math.exp(6 - 8 * 0.5), 9);
    // A programme that leaves a composition and comes back to it asks again: only the last one is kept.
    asked = 0;
    const stepped = run([{ t: 0, phi: 0.5 }, { t: 1, phi: 0.5 }, { t: 1, phi: 0.6 }, { t: 2, phi: 0.6 }, { t: 2, phi: 0.5 }]);
    expect(asked).toBeGreaterThanOrEqual(3);
    expect(stepped.eluted).toBe(true);
    expect(stepped.tR).toBeLessThan(flat.tR);
  });
});
