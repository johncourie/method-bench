// What a newcomer meets: the front door, the folded Bench, and the things that used to trap them.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers.ts";

// These tests run as a first visit, with nothing remembered.
test.use({ storageState: { cookies: [], origins: [] } });

async function scan(page: Page, what: string): Promise<void> {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${what}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
}

const inViewport = async (page: Page, selector: string): Promise<boolean> =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight && r.width > 0;
  });

test("the front door: daylight, a question, a cartoon that answers to the hand, and words that explain themselves", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("light");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("How would you find out whether that is true?");
  await expect(page.getByRole("tab")).toHaveText(["Overview", "Bench", "Analysis", "Report"]);

  // One slider: stronger solvent brings the peaks out sooner and closer together.
  const said = page.locator("#cartoon-said");
  const slider = page.getByLabel(/Wash strength/);
  await slider.fill("20");
  await expect(said).toContainText("fully apart");
  await slider.fill("60");
  await expect(said).toContainText("running together");

  // The four steps are shown on the picture itself, not only in words beside it.
  await expect(page.locator("svg.cartoon")).toContainText("Shaded area: how much");
  await page.getByRole("button", { name: "2. Column" }).click();
  await expect(page.locator("#part-text")).toContainText("That difference is the separation.");
  await expect(page.locator("svg.cartoon")).toContainText("Time held back in the column");
  // Crowded letters step aside, and none sits on another.
  const xs = await page.locator("svg.cartoon text[font-weight='600'][text-anchor='middle']").evaluateAll((els) => els.map((e) => Number(e.getAttribute("x"))));
  expect(xs.length).toBe(3);
  expect(xs[1]! - xs[0]!).toBeGreaterThanOrEqual(13);
  expect(xs[2]! - xs[1]!).toBeGreaterThanOrEqual(13);

  // A term explains itself and gets out of the way.
  // In the running text, where the word is met.
  await page.getByRole("button", { name: /^epimerize/ }).click();
  await expect(page.locator("#gloss")).toContainText("mirror-image form");
  await page.keyboard.press("Escape");
  await expect(page.locator("#gloss")).toBeHidden();

  // The instrument is not a decision a newcomer has to make.
  await expect(page.getByLabel("Instrument", { exact: true })).toBeHidden();
  await scan(page, "overview");
});

test("the bench: few levers showing, the chromatogram in sight of them, the machine as the way to the rest", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByLabel("Flow, mL/min")).toBeVisible();
  await expect(page.getByLabel("Wavelength, nm")).toBeVisible();
  await expect(page.getByLabel("Starts at, % B")).toBeVisible();
  for (const hidden of ["Column", "Solvent A pH", "Data rate, Hz", "Diluent, % organic", "Replicate injections"]) await expect(page.getByLabel(hidden, { exact: true })).toBeHidden();

  // The limit is explained where it is shown.
  await expect(page.locator("#method-status")).toContainText("set by this column, which is rated to 400 bar (the pump could reach 600)");

  // Choosing a module opens its settings and lands on them.
  await page.getByRole("button", { name: "Column oven", exact: true }).click();
  await expect(page.getByLabel("Column", { exact: true })).toBeFocused();
  await expect(page.locator("#group-oven")).toHaveClass(/lit/);

  // The simple gradient levers edit the same programme as the full table.
  const end = page.getByLabel("Ends at, % B");
  await end.fill("50");
  await end.press("Tab");
  expect(await page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.method.program.at(-1).phi)).toBe(0.5);

  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  // Lever and response share the screen.
  expect(await inViewport(page, "#chromatogram")).toBe(true);
  expect(await inViewport(page, ".chart canvas")).toBe(true);
  expect(await inViewport(page, "#inject")).toBe(true);
  await expect(page.locator("#name-hint")).toContainText("These peaks have no names yet");

  // A click on a peak in the chromatogram selects it in the table.
  const tR = await page.evaluate(() => {
    const app = (window as unknown as { methodBench: any }).methodBench;
    return app.lab.run(app.selectedRun).integration.peaks[2].tR as number;
  });
  const box = (await page.locator(".chart canvas").first().boundingBox())!;
  const x = await page.evaluate(({ t }) => {
    const app = (window as unknown as { methodBench: any }).methodBench;
    const run = app.lab.run(app.selectedRun);
    return t / run.result.time[run.result.time.length - 1];
  }, { t: tR });
  // The plot area is inset from the canvas; try across a small span around the expected place.
  for (const dx of [0, -6, 6, -12, 12, -18, 18, 24, 30, 36]) {
    await page.mouse.click(box.x + 48 + (box.width - 60) * x + dx, box.y + box.height / 2);
    // The viewed run's row in the notebook table is marked selected too, so ask the page which peak is chosen,
    // once it has had the moment it takes to act on the click. The inset depends on the width of the axis labels,
    // which differs between systems, so the first place tried is not always on the peak.
    await page.waitForTimeout(100);
    if (await page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.selectedPeak !== null)) break;
  }
  await expect(page.getByRole("heading", { name: /Peak \d+: UV spectrum and purity/ })).toBeVisible();

  await page.getByLabel("Show every setting").check();
  await expect(page.getByLabel("Data rate, Hz")).toBeVisible();
  await page.getByLabel("Show every setting").uncheck();
  await scan(page, "bench");
});

test("analysis says what it is waiting for, and coming back finds where you left off", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();

  await openView(page, "Quantitation");
  await expect(page.getByRole("tab", { name: /^Quantitation/ })).toContainText("name the peaks of a standard on the Bench first");
  await expect(page.locator("#waiting")).toContainText("Quantitation has nothing to work on yet");
  await page.getByRole("button", { name: "Go to the Bench" }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  // One named peak in one standard is still not enough to measure with, and the views say what is.
  await page.locator("#name-1-1").selectOption("caf");
  await openView(page, "Quantitation");
  await expect(page.getByRole("tab", { name: /^Quantitation/ })).toContainText("inject standards at three or more concentrations on the Bench first");
  await expect(page.getByRole("tab", { name: /^Suitability and validation/ })).toContainText("inject the same standard at least twice on the Bench first");

  // Suitability and validation has its own analyte picker.
  await openView(page, "Suitability and validation");
  await page.getByLabel("Analyte", { exact: true }).selectOption("egcg");
  await expect(page.getByRole("heading", { name: /Validation evidence: .*Epigallocatechin gallate/ })).toBeVisible();

  // The debrief asks before it records anything.
  await openView(page, "How it works");
  await page.getByRole("button", { name: "Open the debrief" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  expect(await page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.lab.session.debriefAt)).toBeNull();

  // A week later.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.locator("#resume")).toContainText("8 of its 9 peaks are not named yet");
  // One compound named, counted once, with the counter able to explain itself.
  await expect(page.locator("#resume dl")).toContainText("Compounds named so far1 of 9");
  await page.getByRole("button", { name: /^Compounds named so far/ }).click();
  await expect(page.locator("#gloss")).toContainText("A peak named Unknown does not count");
  await page.keyboard.press("Escape");
  await scan(page, "resume");
  // A clean start is always on offer, and can be backed out of.
  await page.getByRole("button", { name: "Start a new notebook" }).click();
  await expect(page.getByRole("button", { name: "Discard this notebook and start a new one" })).toBeVisible();
  await page.getByRole("button", { name: "Keep my notebook" }).click();
  await page.getByRole("button", { name: "Resume at the Bench" }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
});

test("the bench at phone width: one column, and the new chromatogram is brought into view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await scan(page, "phone bench");
});

for (const [width, height] of [[1280, 768], [1440, 900], [1280, 800]] as const) {
  test(`on a ${width} by ${height} laptop the way in and the Inject button are on the first screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator(".bench3d canvas")).toBeVisible();
    await expect(page.locator("#inject")).toBeInViewport({ ratio: 1 });
    // Room to work: the settings between the drawing and Inject get a fair share of the rail.
    const share = await page.evaluate(() => document.querySelector(".rail-scroll")!.clientHeight / document.querySelector(".rail")!.clientHeight);
    expect(share).toBeGreaterThan(0.5);
  });
}

test("in a half-width window the introduction fits on the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/");
  const bottom = await page.locator("#intro").evaluate((el) => el.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("peak labels on a crowded chromatogram do not sit on each other", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Hemp cannabinoids/ }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  // Name every peak, which makes the labels as long as they get.
  await page.evaluate(() => {
    const app = (window as unknown as { methodBench: any }).methodBench;
    const ex = app.lab.run(app.selectedRun);
    for (const p of ex.integration.peaks) {
      const near = ex.result.peaks.filter((t: any) => t.eluted && t.area > 0).sort((a: any, b: any) => Math.abs(a.tR - p.tR) - Math.abs(b.tR - p.tR))[0];
      if (near && Math.abs(near.tR - p.tR) < 0.15) app.lab.label(ex.record.id, p.tR, near.soluteId);
    }
    app.refresh();
  });
  await page.waitForTimeout(200);
  const boxes = await page.evaluate(() => (window as unknown as { methodBenchLabels?: Array<{ l: number; r: number; t: number; b: number }> }).methodBenchLabels ?? []);
  expect(boxes.length).toBeGreaterThanOrEqual(9);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]!;
    const b = boxes[j]!;
    expect(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t, `labels ${i + 1} and ${j + 1} overlap`).toBe(false);
  }
});
