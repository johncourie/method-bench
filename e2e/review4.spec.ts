// Browser regressions for defects confirmed in the second code review of 2026-12-23.
import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers.ts";

type Motion = { doorOpen: boolean; needleBusy: boolean; replaying: boolean; cameraMoving: boolean };
const motion = (page: Page): Promise<Motion> => page.evaluate(() => (window as unknown as { methodBenchDrawing: { motion: Motion } }).methodBenchDrawing.motion);

async function setNumber(page: Page, label: string | RegExp, value: string): Promise<void> {
  const f = page.getByLabel(label, { exact: typeof label === "string" }).first();
  await f.fill(value);
  await f.press("Tab");
}

test("the first injection of a new notebook is replayed on the drawing, and a notebook that is reopened is not", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^(Start|Discard)/ }).click();
  await expect(page.locator(".bench3d canvas")).toBeVisible();
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  await expect.poll(async () => (await motion(page)).needleBusy, { timeout: 3000 }).toBe(true);
  await expect.poll(async () => (await motion(page)).replaying, { timeout: 3000 }).toBe(true);

  // The same notebook, opened again from the browser's store: its run was not just injected.
  await page.goto("/#instrument");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  await expect(page.locator(".bench3d canvas")).toBeVisible();
  for (let i = 0; i < 6; i++) {
    const m = await motion(page);
    expect(m.replaying || m.needleBusy).toBe(false);
    await page.waitForTimeout(150);
  }
  // The next injection is.
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 2" })).toBeVisible();
  await expect.poll(async () => (await motion(page)).replaying, { timeout: 3000 }).toBe(true);
});

test("two peaks that run together fail suitability on resolution: they are not reported as alone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: /Hemp cannabinoids/ }).click();
  await page.getByRole("button", { name: /^(Start|Discard)/ }).click();
  // At 60% B on the default column CBD and THCV leave together.
  await setNumber(page, "Step 1 percent B", "60");
  await setNumber(page, "Replicate injections", "2");
  await page.getByRole("button", { name: "Inject 2 times" }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 2" })).toBeVisible();
  // Name the CBD peak, as a student would after injecting it alone.
  const widthRead = await page.evaluate(() => {
    const app = (window as unknown as { methodBench: any }).methodBench;
    const ex = app.lab.run(app.selectedRun);
    const truth = ex.result.peaks.find((t: any) => t.soluteId === "cbd");
    const peak = [...ex.integration.peaks].sort((a: any, b: any) => Math.abs(a.tR - truth.tR) - Math.abs(b.tR - truth.tR))[0];
    app.lab.label(ex.record.id, peak.tR, "cbd");
    app.persist();
    app.refresh();
    return Number.isFinite(peak.wHalf);
  });
  expect(widthRead).toBe(false);
  await openView(page, "Suitability and validation");
  const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "CBD", exact: true }) });
  await expect(row).toContainText("not measurable");
  await expect(row).not.toContainText("alone");
  await expect(row).toContainText("fails");
});

test("a number typed for one kind of prediction is not carried into another, and a retention time of zero is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^(Start|Discard)/ }).click();
  const kind = page.getByLabel("A prediction to check");
  await kind.selectOption("tR");
  await setNumber(page, "Expected retention time, min", "150");
  await expect(page.getByLabel("Expected retention time, min")).toHaveValue("150");
  // 150 would be accepted as a resolution of 150 if it were carried over.
  await kind.selectOption("rs");
  await expect(page.getByLabel("Expected resolution")).toHaveValue("");
  await kind.selectOption("tR");
  await expect(page.getByLabel("Expected retention time, min")).toHaveValue("");
  await setNumber(page, "Expected retention time, min", "0");
  await expect(page.getByLabel("Expected retention time, min")).toHaveValue("");
  expect(await page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.prediction.value)).toBeNull();
});
