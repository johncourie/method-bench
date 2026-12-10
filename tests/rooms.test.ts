// The front-door cartoon must show what its caption says, and analysis views must ask for the right thing.
import { describe, expect, it } from "vitest";
import { GLOSSARY } from "../src/ui/glossary.ts";
import { waitingFor, type Progress } from "../src/ui/rooms.ts";
import { cartoonPeaks, cartoonResolution } from "../src/ui/views/setup.ts";

describe("the cartoon on the front door", () => {
  it("a stronger solvent brings every peak out sooner and the closest pair closer together", () => {
    for (let pct = 16; pct <= 60; pct++) {
      const before = cartoonPeaks(pct - 1);
      const after = cartoonPeaks(pct);
      after.forEach((p, i) => expect(p.tR, `${pct}% peak ${i}`).toBeLessThan(before[i]!.tR));
      expect(cartoonResolution(pct), `${pct}%`).toBeLessThan(cartoonResolution(pct - 1));
    }
  });
  it("keeps its order and stays on the axis across the slider, apart at one end and merged at the other", () => {
    for (const pct of [15, 35, 60]) {
      const p = cartoonPeaks(pct);
      expect(p[0]!.tR).toBeLessThan(p[1]!.tR);
      expect(p[1]!.tR).toBeLessThan(p[2]!.tR);
      expect(p[2]!.tR).toBeLessThan(16);
    }
    expect(cartoonResolution(15)).toBeGreaterThan(1.5);
    expect(cartoonResolution(60)).toBeLessThan(1);
  });
});

describe("readiness of the analysis views", () => {
  const none: Progress = { runs: 0, namedRuns: 0, namedStandards: 0, standardLevels: 0, standardReplicates: 0, namedMethods: 0, latestNamed: 0, latestPeaks: 0, analytesNamed: 0, entries: 0 };
  it("each view asks for the step it actually needs", () => {
    expect(waitingFor("compare", none)).toContain("two injections");
    expect(waitingFor("compare", { ...none, runs: 2 })).toBe("");
    expect(waitingFor("quant", none)).toContain("inject a standard");
    expect(waitingFor("quant", { ...none, runs: 3 })).toContain("name the peaks");
    expect(waitingFor("quant", { ...none, runs: 3, namedStandards: 2, standardLevels: 2 })).toContain("three or more concentrations");
    expect(waitingFor("quant", { ...none, runs: 3, namedStandards: 3, standardLevels: 3 })).toBe("");
    expect(waitingFor("validation", { ...none, runs: 3, namedStandards: 2, standardLevels: 2, standardReplicates: 1 })).toContain("same standard at least twice");
    expect(waitingFor("validation", { ...none, runs: 3, namedStandards: 2, standardReplicates: 2 })).toBe("");
    expect(waitingFor("model", { ...none, runs: 3, namedMethods: 1 })).toContain("two different gradients");
    expect(waitingFor("model", { ...none, runs: 3, namedMethods: 2 })).toBe("");
    expect(waitingFor("setup", none)).toBe("");
  });
});

describe("glossary", () => {
  it("every entry is short, plain, and within the house rules for student-facing text", () => {
    for (const [id, [title, text]] of Object.entries(GLOSSARY)) {
      expect(title.length, id).toBeGreaterThan(1);
      expect(text.length, id).toBeLessThan(260);
      expect(/[–—‘’“”!]/.test(title + text), id).toBe(false);
    }
  });
});
