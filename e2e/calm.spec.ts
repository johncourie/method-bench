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

  await page.getByRole("button", { name: "2. Column" }).click();
  await expect(page.locator("#part-text")).toContainText("That difference is the separation.");

  // A term explains itself and gets out of the way.
  await page.getByRole("button", { name: /^Epimerize/ }).click();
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
    if ((await page.locator("tr.selected").count()) > 0) break;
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
  await expect(page.locator("#resume")).toContainText("9 of its 9 peaks are not named yet");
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
