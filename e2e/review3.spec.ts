// Browser regressions for defects confirmed in the code review of 2026-12-23.
import { expect, test, type Page } from "@playwright/test";

const at = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((k) => (window as unknown as { methodBenchDrawing: { locate(id: string): { x: number; y: number } } }).methodBenchDrawing.locate(k), id);

async function start(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" }); // camera moves at once, so positions are stable
  await page.goto("/");
  await page.getByRole("button", { name: /Hemp cannabinoids/ }).click();
  await page.getByRole("button", { name: /^(Start|Discard)/ }).click();
  await expect(page.locator(".bench3d canvas")).toBeVisible();
}

test("a knob turned all the way down stops at the lowest value its field in the form takes", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Pump", exact: true }).click();
  let p = await at(page, "flow");
  await page.mouse.move(p.x, p.y);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, 100);
  const flow = page.getByLabel("Flow, mL/min");
  await expect(flow).toHaveValue("0.01");
  expect(await flow.getAttribute("min")).toBe("0.01");

  await page.getByRole("button", { name: "Autosampler", exact: true }).click();
  p = await at(page, "inj");
  await page.mouse.move(p.x, p.y);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);
  const inj = page.getByLabel("Injection, µL");
  await expect(inj).toHaveValue("0.1");
  expect(await inj.getAttribute("min")).toBe("0.1");
  // One detent up from the floor lands back on the half-microlitre steps.
  await page.mouse.wheel(0, -100);
  await expect(inj).toHaveValue("0.5");
});

test("a module chosen on the drawing itself opens and marks its settings at once", async ({ page }) => {
  await start(page);
  await expect(page.locator("#group-oven")).not.toHaveClass(/lit/);
  // The oven's display, found from three of its controls: right of the temperature knob, a little below it.
  const [prev, next, temp] = [await at(page, "col-prev"), await at(page, "col-next"), await at(page, "temp")];
  const ex = { x: (next.x - prev.x) / 0.6, y: (next.y - prev.y) / 0.6 };
  const ey = { x: (temp.x - next.x - 0.85 * ex.x) / 0.32, y: (temp.y - next.y - 0.85 * ex.y) / 0.32 };
  await page.mouse.click(temp.x + 1.5 * ex.x - 0.15 * ey.x, temp.y + 1.5 * ex.y - 0.15 * ey.y);
  // Nothing else is pressed: the settings follow the drawing by themselves.
  await expect(page.locator("#group-oven")).toHaveClass(/lit/);
  await expect(page.getByRole("button", { name: "Column oven", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("a change of window size leaves a half-written entry alone", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chromatogram, run 1" })).toBeVisible();
  const note = page.locator("#entry-observation-1");
  // Real keystrokes: nothing tells the page the field has changed until it is left.
  await note.click();
  await note.pressSequentially("Two peaks close together");
  await page.evaluate(() => { (window as unknown as { held: Element | null }).held = document.getElementById("entry-observation-1"); });
  await page.setViewportSize({ width: 1180, height: 760 });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({
    sameField: (window as unknown as { held: Element | null }).held === document.getElementById("entry-observation-1"),
    focused: document.activeElement?.id,
    written: (window as unknown as { methodBench: any }).methodBench.lab.session.runs[0].reasoning.observation,
    topVar: getComputedStyle(document.documentElement).getPropertyValue("--top-h").trim(),
    topBar: `${document.querySelector<HTMLElement>(".top")!.offsetHeight}px`,
  }));
  // The page was not rebuilt under the writer, and the entry was not put in the notebook half finished.
  expect(after.sameField).toBe(true);
  expect(after.focused).toBe("entry-observation-1");
  expect(after.written).toBe("");
  // The Bench still fits the new window: the settings hang under the top bar at its present height.
  expect(after.topVar).toBe(after.topBar);
  // Typing carries on where it was, and leaving the field writes the entry as usual.
  await note.pressSequentially(" near the end of the run.");
  await note.press("Tab");
  await expect.poll(() => page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.lab.session.runs[0].reasoning.observation)).toBe("Two peaks close together near the end of the run.");
});
