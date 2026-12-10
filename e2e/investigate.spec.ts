// The working habits the course tools teach, as Method Bench carries them: one question, one thing
// changed, a single standard to name a peak, a range only when the results can carry it, and a decision.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers.ts";

test.use({ storageState: { cookies: [], origins: [] } });

async function scan(page: Page, what: string): Promise<void> {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${what}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
}

async function nameAll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const app = (window as unknown as { methodBench: any }).methodBench;
    const ex = app.lab.run(app.selectedRun);
    for (const p of ex.integration.peaks) {
      const near = ex.result.peaks.filter((t: any) => t.eluted && t.area > 0).sort((a: any, b: any) => Math.abs(a.tR - p.tR) - Math.abs(b.tR - p.tR))[0];
      if (near && Math.abs(near.tR - p.tR) < 0.15) app.lab.label(ex.record.id, p.tR, near.soluteId);
    }
    app.persist();
    app.refresh();
  });
}

const inject = async (page: Page, n: number): Promise<void> => {
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Chromatogram, run ${n}` })).toBeVisible();
};

test("an investigation: a question, one thing changed, and the notebook saying whether the rest was held", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText("Simulated", { exact: true })).toHaveCount(0);

  await page.getByLabel("Which question is this run for?").selectOption("new");
  await page.getByLabel("The question").fill("Does a cooler column pull the closest pair apart?");
  await page.getByLabel("The one thing you will change").selectOption("temperature");
  await page.getByRole("button", { name: "Begin this investigation" }).click();
  await expect(page.getByText(/The next run is the reference/)).toBeVisible();
  await inject(page, 1);
  await expect(page.getByText("This run is its reference.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Simulated/ })).toBeVisible();

  // Before the next injection the notebook already says what would differ.
  await page.getByRole("button", { name: "Column oven", exact: true }).click();
  const temp = page.getByLabel("Column temperature, °C");
  await temp.fill("20");
  await temp.press("Tab");
  await expect(page.locator("#control-now")).toContainText("only column temperature differs. Everything else is held constant.");
  const flow = page.getByLabel("Flow, mL/min");
  await flow.fill("0.8");
  await flow.press("Tab");
  await expect(page.locator("#control-now")).toContainText("and so does this: flow");
  await expect(page.locator("#control-now")).toContainText("cannot be put down to either");
  await inject(page, 2);
  await expect(page.locator("#control-2")).toContainText("and so does this: flow");
  const can = page.getByLabel("What this result can establish");
  await can.fill("Retention rose on cooling and on slower flow together.");
  await can.press("Tab");

  await openView(page, "Report");
  const inv = page.getByRole("table", { name: "Investigations" });
  await expect(inv).toContainText("Does a cooler column pull the closest pair apart?");
  await expect(inv).toContainText("no: run 2 also changed flow");
  await expect(page.getByRole("table", { name: "Reasoning record" })).toContainText("Retention rose on cooling");

  // The decision keeps evidence, inference and unknowns apart.
  await page.getByLabel("Decision", { exact: true }).selectOption("more");
  const unknown = page.getByLabel("Unknown: what you could not establish");
  await unknown.fill("Which change did the work.");
  await unknown.press("Tab");
  await page.reload();
  await expect(page.locator("#conclusion .entry")).toContainText("Not yet: more evidence is needed first");
  await expect(page.locator("#conclusion .entry")).toContainText("Which change did the work.");
  await scan(page, "report");
});

test("a single standard names a peak, and a range is refused until the results can carry it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Hemp cannabinoids/ }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  // One compound alone: one peak.
  await page.getByLabel("Standard contains").selectOption("cbd");
  await inject(page, 1);
  await expect(page.locator("table", { hasText: "Integrated peaks" }).locator("tbody tr")).toHaveCount(1);
  expect(await page.evaluate(() => Object.entries((window as unknown as { methodBench: any }).methodBench.lab.session.runs[0].spec.levels).filter(([, v]) => (v as number) > 0).map(([k]) => k))).toEqual(["cbd"]);

  // Mixtures at two levels, named, then one sample: not enough for a range.
  await page.getByLabel("Standard contains").selectOption("mix");
  for (const [i, level] of ["10", "100"].entries()) {
    const all = page.getByLabel(/Set every listed analyte/);
    await all.fill(level);
    await all.press("Tab");
    await inject(page, i + 2);
    await nameAll(page);
  }
  await page.getByLabel("What to inject").selectOption("unknown");
  await page.getByRole("button", { name: /Weighing, dilution, spiking, stress/ }).or(page.getByText("Weighing, dilution, spiking, stress")).first().click();
  const dil = page.getByLabel("Further dilution, 1 to");
  await dil.fill("10");
  await dil.press("Tab");
  await inject(page, 4);
  // Named in a sample: the caution about identity appears.
  await expect(page.locator("#identity-caution")).toContainText("It does not confirm it");

  await openView(page, "Quantitation");
  await page.getByLabel("Analyte", { exact: true }).selectOption("cbda");
  // Two levels give no line, so there is nothing to propose a range from yet.
  await expect(page.locator("#spec")).toHaveCount(0);

  await openView(page, "Bench");
  await page.getByLabel("What to inject").selectOption("standard");
  const all = page.getByLabel(/Set every listed analyte/);
  await all.fill("40");
  await all.press("Tab");
  await inject(page, 5);
  await openView(page, "Quantitation");
  await expect(page.locator("#spec-result")).toContainText("Not defensible yet");
  await expect(page.locator("#spec-result")).toContainText("1 sample preparation(s)");

  await openView(page, "Bench");
  await page.getByLabel("What to inject").selectOption("unknown");
  for (const prep of [2, 3]) {
    const p = page.getByLabel("Preparation number");
    await p.fill(String(prep));
    await p.press("Tab");
    await inject(page, 4 + prep);
  }
  await openView(page, "Quantitation");
  await expect(page.locator("#spec-result")).toContainText(/Mean of 3 preparations .* Provisional range at plus or minus 15%/);
  await page.getByLabel("What this compound is measured for").selectOption("content");
  await page.getByLabel("How far this number has got").selectOption("provisional");
  await page.getByRole("button", { name: /^Substitution marker/ }).click();
  await expect(page.locator("#gloss")).toContainText("what else could put this compound here");
  await page.keyboard.press("Escape");
  await scan(page, "quantitation");

  await openView(page, "Report");
  const specs = page.getByRole("table", { name: "Provisional specifications proposed" });
  await expect(specs).toContainText("A provisional target for development");
  await expect(specs).toContainText("plus or minus 15%");
});
