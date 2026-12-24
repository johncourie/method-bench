// Regression tests for defects confirmed in the code review of 2026-12-23.
import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/index.ts";
import { fitLine } from "../src/engine/calibration.ts";
import { integrate } from "../src/engine/integrate.ts";
import { emg } from "../src/engine/peakshape.ts";
import { makeRng } from "../src/engine/rng.ts";
import { simulateRun, spectraAt } from "../src/engine/simulate.ts";
import { suitability } from "../src/lab/analysis.ts";
import { degrade, exact, networkOf } from "../src/lab/degradation.ts";
import { variablesChanged } from "../src/lab/reasoning.ts";
import { sameSpec } from "../src/lab/samples.ts";
import { draftKey, Lab, loadSession, methodKey, newSession, saveSession } from "../src/lab/session.ts";
import type { Reaction } from "../src/lab/types.ts";

const cannabis = catalog.cases.get("cannabis")!;
const greentea = catalog.cases.get("greentea")!;
const all = (x: number): Record<string, number> => Object.fromEntries(cannabis.analytes.map((id) => [id, x]));

describe("the key of a method", () => {
  it("follows a method that is edited in place, where the remembered key does not", () => {
    const m = structuredClone(cannabis.defaultMethod);
    const before = draftKey(m);
    expect(methodKey(m)).toBe(before);
    m.program = [{ t: 0, phi: 0.3 }, { t: 12, phi: 0.9 }];
    m.tempC += 5;
    expect(draftKey(m)).not.toBe(before);
    // A copy made at injection has the key of the method as it then stood.
    expect(methodKey(structuredClone(m))).toBe(draftKey(m));
  });
});

describe("degradation under a stress far beyond the step limit", () => {
  const rx = (from: string, to: string, kRefPerH: number): Reaction => ({ from, to, agent: "heat", kRefPerH, tRefC: 25, eaKJ: 0, yield: 1, ref: "test", basis: "assumed" });

  it("the longest, hottest stress the bench offers gives finite amounts and loses nothing it should keep", () => {
    const start = new Map([...greentea.analytes, ...greentea.extraStandards].map((id) => [id, 1]));
    for (const agent of ["heat", "acid", "base", "peroxide", "light"] as const) {
      const out = degrade(start, greentea.reactions, agent, 720, 150);
      for (const v of out.values()) expect(Number.isFinite(v) && v >= 0).toBe(true);
    }
    // Caffeine takes part in no reaction.
    expect(degrade(start, greentea.reactions, "base", 720, 150).get("caf")).toBe(1);
  });

  it("a reaction 36 times faster than the step ends where the closed form says", () => {
    // k dt = 1000 x 720 / 20000 = 36, far outside what Runge-Kutta can follow.
    const out = degrade(new Map([["a", 2]]), [rx("a", "b", 1000)], "heat", 720, 25);
    expect(out.get("a")).toBe(0);
    expect(out.get("b")).toBeCloseTo(2, 12);
  });

  it("a fast reversible pair settles at k forward over k back", () => {
    const out = degrade(new Map([["a", 1]]), [rx("a", "b", 3000), rx("b", "a", 1000)], "heat", 720, 25);
    // Squaring the step matrix back up to 720 h costs a few digits; seven are far more than a preparation is good for.
    expect(out.get("b")! / out.get("a")!).toBeCloseTo(3, 7);
    expect(out.get("a")! + out.get("b")!).toBeCloseTo(1, 7);
  });

  it("partway through a single reaction the exact solution is exp(-k t)", () => {
    const net = networkOf(["a", "b"], [rx("a", "b", 0.37)], "heat", 25);
    const y = exact(net, [1, 0], 4.2);
    expect(y[0]).toBeCloseTo(Math.exp(-0.37 * 4.2), 13);
    expect(y[1]).toBeCloseTo(1 - Math.exp(-0.37 * 4.2), 13);
  });

  it("the exact and the stepped solution agree where both hold", () => {
    const ids = [...cannabis.analytes, ...cannabis.extraStandards, ...new Set(cannabis.reactions.flatMap((r) => [r.from, ...(r.to ? [r.to] : [])]))].filter((id, i, a) => a.indexOf(id) === i);
    for (const [agent, hours, tempC] of [["heat", 2, 80], ["base", 5, 25], ["light", 100, 25]] as const) {
      const stepped = degrade(new Map(ids.map((id) => [id, 1])), cannabis.reactions, agent, hours, tempC);
      const y = exact(networkOf(ids, cannabis.reactions, agent, tempC), ids.map(() => 1), hours);
      ids.forEach((id, i) => expect(y[i]).toBeCloseTo(stepped.get(id)!, 8));
    }
  });
});

describe("spectra and trace of one run", () => {
  it("come from the same bands, also when the pH is not held and retention wanders", () => {
    // Formate does not buffer at pH 6, so the pH at the column differs from the set value in every run.
    const lab = new Lab(catalog, newSession(cannabis, "SPECTRA-1", "uhplc"));
    const m = { ...structuredClone(cannabis.defaultMethod), pH: 6 };
    for (let i = 0; i < 4; i++) {
      const r = lab.inject(m, { kind: "standard", levels: all(40), prep: 1 }, 0.8);
      const input = lab.runInput(r);
      const truth = simulateRun(input).peaks.filter((p) => p.eluted && p.area > 0);
      const nm = m.detector.kind === "uv" ? m.detector.nm : 230;
      // On the flanks, where a band that sat somewhere else would show at once.
      const times = truth.flatMap((p) => [p.tR - p.sigma, p.tR, p.tR + p.sigma]);
      const seen = spectraAt(input, times, [nm]).map((s) => s[0]!);
      times.forEach((t, j) => {
        const expected = truth.reduce((s, p) => s + p.area * emg(t, p.tR, p.sigma, p.tau), 0);
        expect(seen[j]! / expected).toBeCloseTo(1, 9);
      });
    }
  });
});

describe("the overload warning", () => {
  it("is given exactly when the recorded peaks pass 1500 mAU, tailing and co-elution included", () => {
    const lab = new Lab(catalog, newSession(cannabis, "OVER-1", "hplc"));
    let warned = 0;
    let quiet = 0;
    // The levels straddle the limit closely: near it, a tailed peak stands well below the
    // height a Gaussian of the same area and width would have.
    for (const x of [20, 40, 60, 66, 70, 74, 80, 100, 300]) {
      const r = lab.inject({ ...structuredClone(cannabis.defaultMethod), injUl: 10 }, { kind: "standard", levels: all(x), prep: 1 }, cannabis.diluentPhi);
      const res = lab.execute(r).result;
      const bands = res.peaks.filter((p) => p.eluted && p.area > 0);
      let tallest = 0;
      for (let i = 0; i < res.time.length; i++) tallest = Math.max(tallest, bands.reduce((s, p) => s + p.area * emg(res.time[i]!, p.tR, p.sigma, p.tau), 0));
      // Keep clear of the limit itself, where the last digit of a sum decides.
      if (Math.abs(tallest - 1500) < 1) continue;
      const says = res.warnings.some((w) => w.includes("1500 mAU"));
      expect(says).toBe(tallest > 1500);
      if (says) warned += 1;
      else quiet += 1;
    }
    expect(warned).toBeGreaterThan(0);
    expect(quiet).toBeGreaterThan(0);
  });
});

describe("integration at the edges", () => {
  it("every apex lies inside its own peak, and no symmetry factor is negative", () => {
    // A detector driven to its ceiling: flat tops with noise on them, cut into slivers by the valley rule.
    const rng = makeRng(1);
    const n = 20 * 60 * 5 + 1;
    const time = new Float64Array(n);
    const signal = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      time[i] = i / 300;
      const t = time[i]!;
      const raw = 4e6 * Math.exp(-0.5 * ((t - 6) / 0.12) ** 2) + 9e7 * Math.exp(-0.5 * ((t - 13.4) / 0.2) ** 2) + 3e6 * Math.exp(-0.5 * ((t - 20.05) / 0.15) ** 2);
      const seen = raw / (1 + raw / 2e6);
      signal[i] = Math.max(0, seen + Math.sqrt(seen + 50) * 3 * rng.gauss());
    }
    for (const sn of [3, 6, 20]) {
      const peaks = integrate(time, signal, { minSignalToNoise: sn, tStart: 0, smoothHalfWindow: 0 }).peaks;
      expect(peaks.length).toBeGreaterThan(2);
      for (const p of peaks) {
        expect(p.tR).toBeGreaterThanOrEqual(p.tStart);
        expect(p.tR).toBeLessThanOrEqual(p.tEnd);
        if (Number.isFinite(p.symmetry)) expect(p.symmetry).toBeGreaterThan(0);
      }
    }
  });

  it("the start of integration is a time, wherever the trace begins", () => {
    const n = 3001;
    const t0 = Float64Array.from({ length: n }, (_, i) => i / 300);
    const y = Float64Array.from(t0, (t) => 40 * Math.exp(-0.5 * ((t - 3) / 0.04) ** 2) + 40 * Math.exp(-0.5 * ((t - 7) / 0.04) ** 2) + 0.02 * Math.sin(t * 911));
    const shifted = Float64Array.from(t0, (t) => t + 100);
    const a = integrate(t0, y, { minSignalToNoise: 6, tStart: 5, smoothHalfWindow: 0 }).peaks;
    const b = integrate(shifted, y, { minSignalToNoise: 6, tStart: 105, smoothHalfWindow: 0 }).peaks;
    expect(a.length).toBe(1);
    expect(b.length).toBe(1);
    expect(b[0]!.tR - 100).toBeCloseTo(a[0]!.tR, 9);
  });
});

describe("naming peaks", () => {
  it("naming one peak leaves alone the name of a peak the threshold has hidden for now", () => {
    const lab = new Lab(catalog, newSession(cannabis, "LABEL-1", "uhplc"));
    const m = { ...structuredClone(cannabis.defaultMethod), columnId: "cb-c18sp", runTimeMin: 14 };
    const [big, small] = [cannabis.analytes[0]!, cannabis.analytes[1]!];
    const r = lab.inject(m, { kind: "standard", levels: { [big]: 200, [small]: 1.5 }, prep: 1 }, 0.8);
    const first = lab.execute(r).integration.peaks;
    expect(first.length).toBe(2);
    const [tall, short] = [...first].sort((a, b) => b.height - a.height) as [typeof first[0], typeof first[0]];
    lab.label(r.id, tall.tR, big);
    lab.label(r.id, short.tR, small);
    // Raise the threshold until only the tall peak is integrated, and name that peak again.
    lab.session.analysis.integration.minSignalToNoise = Math.ceil(short.sn * 2);
    lab.reintegrate();
    expect(lab.execute(r).integration.peaks.length).toBe(1);
    lab.label(r.id, tall.tR, "unka");
    lab.label(r.id, tall.tR, big);
    lab.session.analysis.integration.minSignalToNoise = 6;
    lab.reintegrate();
    const ex = lab.execute(r);
    expect(lab.peakOf(ex, big)?.tR).toBeCloseTo(tall.tR, 6);
    expect(lab.peakOf(ex, small)?.tR).toBeCloseTo(short.tR, 6);
  });

  it("changing the integration settings integrates again and simulates nothing", () => {
    const lab = new Lab(catalog, newSession(cannabis, "KEEP-1", "uhplc"));
    const r = lab.inject(structuredClone(cannabis.defaultMethod), { kind: "standard", levels: all(40), prep: 1 }, 0.8);
    const before = lab.execute(r);
    lab.session.analysis.integration.tStart = 0.5 * (before.integration.peaks[0]!.tR + before.integration.peaks[1]!.tR);
    lab.reintegrate();
    const after = lab.execute(r);
    expect(after.result).toBe(before.result);
    expect(after.integration).not.toBe(before.integration);
    expect(after.integration.peaks.length).toBe(before.integration.peaks.length - 1);
  });
});

describe("loading a notebook edited by hand", () => {
  const lab = new Lab(catalog, newSession(cannabis, "LOAD-1", "uhplc"));
  lab.inject(structuredClone(cannabis.defaultMethod), { kind: "blank" }, 0.8);
  const good = JSON.parse(saveSession(lab.session)) as { runs: Array<{ method: Record<string, unknown> }> };
  const withMethod = (patch: Record<string, unknown>): string => JSON.stringify({ ...good, runs: [{ ...good.runs[0], method: { ...good.runs[0]!.method, ...patch } }] });

  it("the notebook as saved still loads", () => {
    expect(loadSession(JSON.stringify(good), catalog).runs.length).toBe(1);
  });

  it("refuses every run that the bench would have refused to inject", () => {
    // Each of these passes the field-by-field checks and would have failed only when the run was computed.
    expect(() => loadSession(withMethod({ program: [{ t: 5, phi: 0.5 }, { t: 1, phi: 0.9 }] }), catalog)).toThrow(/Injection 1.*times must increase/);
    expect(() => loadSession(withMethod({ runTimeMin: 240, detector: { kind: "uv", nm: 230, rateHz: 100 } }), catalog)).toThrow(/Injection 1.*million/);
    expect(() => loadSession(withMethod({ pH: 13 }), catalog)).toThrow(/Injection 1.*rated for pH/);
    expect(() => loadSession(withMethod({ flowMlMin: 10 }), catalog)).toThrow(/Injection 1.*Pressure/);
  });
});

describe("calibration", () => {
  it("a flat response gives no line, since it could not be read back to a concentration", () => {
    expect(fitLine([{ x: 1, y: 5 }, { x: 2, y: 5 }, { x: 4, y: 5 }])).toBeNull();
    expect(fitLine([{ x: 1, y: 5 }, { x: 2, y: 5.5 }, { x: 4, y: 6.5 }])).not.toBeNull();
  });
});

describe("the same sample, written down differently", () => {
  const lab = new Lab(catalog, newSession(cannabis, "SAME-1", "uhplc"));
  const m = { ...structuredClone(cannabis.defaultMethod), columnId: "cb-c18sp", runTimeMin: 14 };
  const forward = all(40);
  const backward = Object.fromEntries(Object.entries(forward).reverse());
  const a = lab.inject(m, { kind: "standard", levels: forward, prep: 1 }, 0.8);
  const b = lab.inject(m, { kind: "standard", levels: backward, prep: 1 }, 0.8);

  it("is one vial for suitability, whatever order its compounds are listed in", () => {
    const ex = lab.execute(a);
    const id = cannabis.analytes[0]!;
    const truth = ex.result.peaks.find((p) => p.soluteId === id)!;
    const near = [...ex.integration.peaks].sort((p, q) => Math.abs(p.tR - truth.tR) - Math.abs(q.tR - truth.tR))[0]!;
    lab.label(a.id, near.tR, id);
    const s = suitability(lab, m, id);
    expect(s?.n).toBe(2);
    expect(s?.runIds).toEqual([a.id, b.id]);
  });

  it("is no change of sample in the record of what was varied", () => {
    expect(variablesChanged(a, b)).toEqual([]);
    const extra = cannabis.extraStandards[0] ?? "unused";
    expect(sameSpec({ kind: "standard", levels: forward, prep: 1 }, { kind: "standard", levels: { ...backward, [extra]: 0 }, prep: 1 })).toBe(true);
    expect(sameSpec({ kind: "standard", levels: forward, prep: 1 }, { kind: "standard", levels: forward, prep: 2 })).toBe(false);
    expect(sameSpec({ kind: "standard", levels: forward, prep: 1 }, { kind: "standard", levels: { ...forward, [cannabis.analytes[0]!]: 41 }, prep: 1 })).toBe(false);
    expect(sameSpec({ kind: "unknown", prep: 1, mg: 100, ml: 50, dilution: 1 }, { kind: "unknown", prep: 1, mg: 100, ml: 50, dilution: 1, spike: { [cannabis.analytes[0]!]: 0 } })).toBe(true);
    expect(sameSpec({ kind: "unknown", prep: 1, mg: 100, ml: 50, dilution: 1 }, { kind: "unknown", prep: 1, mg: 100, ml: 50, dilution: 1, stress: { agent: "heat", hours: 1, tempC: 60 } })).toBe(false);
  });
});
