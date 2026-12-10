// Trace colours must be visible against every background they are drawn on, in both themes.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BACKGROUNDS, categorical, contrast, rampFor } from "../src/ui/palette.ts";

describe("comparison colours", () => {
  it("the contrast formula gives the known extremes", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 9);
  });
  it("the backgrounds tested are the ones the stylesheet uses", () => {
    const css = readFileSync(new URL("../src/ui/styles.css", import.meta.url), "utf8");
    for (const theme of ["light", "dark"] as const) for (const [i, name] of ["--page", "--panel", "--inset"].entries()) expect(css, `${theme} ${name}`).toContain(`${name}: ${BACKGROUNDS[theme][i]};`);
  });
  for (const theme of ["light", "dark"] as const) {
    it(`every categorical colour and every point on the ramp holds 3:1 in the ${theme} theme`, () => {
      const colours = [...categorical(theme === "dark"), ...Array.from({ length: 41 }, (_, i) => rampFor(i / 40, theme === "dark"))];
      for (const c of colours) for (const bg of BACKGROUNDS[theme]) expect(contrast(c, bg), `${c} on ${bg}`).toBeGreaterThanOrEqual(3);
    });
    it(`categorical colours are all different in the ${theme} theme`, () => {
      const list = categorical(theme === "dark");
      expect(new Set(list).size).toBe(list.length);
    });
  }
});
