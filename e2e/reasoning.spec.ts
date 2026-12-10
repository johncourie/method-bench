import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openView } from "./helpers.ts";

/** Name every integrated peak of the selected run after the compound that really eluted there (a student would inject single standards). */
async function nameSelectedRun(page: Page): Promise<void> {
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

async function start(page: Page, code: string, require: boolean): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: /Hemp cannabinoids/ }).click();
  const seed = page.getByLabel("Assignment code", { exact: true });
  await seed.fill(code);
  await seed.press("Tab");
  if (require) await page.getByLabel(/Ask for a prediction before every injection/).check();
  await page.getByRole("button", { name: /^(Start|Discard)/ }).click();
  await page.getByLabel("Column", { exact: true }).selectOption("cb-c18sp");
}

test("a required prediction: refused without one, fixed once made, compared when the peak is named, printed in the report", async ({ page }) => {
  await start(page, "REASON-1", true);
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.locator("#live")).toContainText("asks for a prediction");
  await expect(page.getByText("No injections yet")).toBeVisible();

  await page.getByLabel("What do you expect to see, and why?").fill("CBD well before the THC pair, because it is less retained on C18.");
  await page.getByLabel("A prediction to check").selectOption("tR");
  await page.getByLabel("Compound", { exact: true }).selectOption("cbd");
  const expected = page.getByLabel("Expected retention time, min");
  await expected.fill("1");
  await expected.press("Tab");
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Notebook entry, run 1" })).toBeVisible();
  await expect(page.locator("#outcome-1")).toContainText("Not compared yet");
  // The draft is cleared for the next injection; the record keeps the text.
  await expect(page.getByLabel("What do you expect to see, and why?")).toHaveValue("");

  await nameSelectedRun(page);
  await expect(page.locator("#outcome-1")).toContainText(/Predicted CBD at 1\.00 min\. Observed \d+\.\d\d min, \d+\.\d\d min later/);
  const why = page.getByLabel("Why did the run differ from your prediction?");
  await why.fill("I used the column volume of a shorter column.");
  await why.press("Tab");
  const obs = page.getByLabel("Observation: what does the chromatogram show?");
  await obs.fill("Ten peaks, the last pair close.");
  await obs.press("Tab");
  await page.getByLabel("Next step").selectOption("change");
  const reason = page.getByLabel("Reason for that step");
  await reason.fill("Raise the temperature to pull the last pair apart.");
  await reason.press("Tab");

  // A changed method is a revision, and the reason recorded before it is shown beside it.
  const temp = page.getByLabel(/^Column temperature/).first();
  await temp.fill("40");
  await temp.press("Tab");
  await page.getByLabel("What do you expect to see, and why?").fill("The last pair moves apart.");
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Notebook entry, run 2" })).toBeVisible();

  // Entries survive a reload, and the prediction is not an editable field.
  await page.reload();
  await page.getByRole("button", { name: "View run 1" }).click();
  // A saved entry is shown as prose until it is opened again.
  await expect(page.locator(".entry")).toContainText("Ten peaks, the last pair close.");
  await page.getByRole("button", { name: "Edit this entry" }).click();
  await expect(page.getByLabel("Observation: what does the chromatogram show?")).toHaveValue("Ten peaks, the last pair close.");
  await expect(page.getByText("CBD well before the THC pair")).toBeVisible();

  await openView(page, "Report");
  await expect(page.getByRole("heading", { name: "Reasoning" })).toBeVisible();
  await expect(page.getByText("required by this notebook")).toBeVisible();
  const record = page.getByRole("table", { name: "Reasoning record" });
  await expect(record).toContainText("I used the column volume of a shorter column.");
  await expect(record).toContainText("change the method: Raise the temperature");
  const revisions = page.getByRole("table", { name: "Revisions of the method" });
  await expect(revisions).toContainText("to 40 °C");
  await expect(revisions).toContainText("Raise the temperature to pull the last pair apart.");
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("marking a class: several notebooks in, a row each, a bad file reported, CSV out", async ({ page }) => {
  await start(page, "REASON-2", false);
  await page.getByLabel("What do you expect to see, and why?").fill("Ten peaks.");
  await page.getByRole("button", { name: "Inject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Notebook entry, run 1" })).toBeVisible();
  const mine = await page.evaluate(() => (window as unknown as { methodBench: any }).methodBench.exportSession() as string);
  const fingerprint = await (async () => {
    await openView(page, "Report");
    return (await page.getByRole("row", { name: /Notebook fingerprint/ }).getByRole("cell").textContent()) ?? "";
  })();
  const shipped = readFileSync(new URL("../public/examples/hemp-full-exercise.json", import.meta.url), "utf8");

  await openView(page, "Instructor");
  await page.getByRole("button", { name: "Show the instructor key" }).click();
  await page.locator("#marking-files").setInputFiles([
    { name: "student-a.json", mimeType: "application/json", buffer: Buffer.from(mine) },
    { name: "student-b.json", mimeType: "application/json", buffer: Buffer.from(shipped) },
    { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{}") },
  ]);
  const table = page.locator("#marking-table");
  await expect(table.getByRole("row")).toHaveCount(3);
  // The fingerprint shown to the marker is the one on the student's report.
  await expect(table.getByRole("row", { name: /student-a\.json/ })).toContainText(fingerprint.trim());
  await expect(table.getByRole("row", { name: /student-b\.json/ })).toContainText("no times recorded");
  await expect(page.getByText("broken.json: This file is not a Method Bench notebook.")).toBeVisible();

  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#class-csv").click()]);
  const csv = readFileSync(await file.path(), "utf8").split("\r\n");
  expect(csv[0]).toMatch(/^file,fingerprint,student,case,code,situation/);
  expect(csv.length).toBe(4);
  expect(csv[1]).toContain("student-a.json");
  expect(csv[1]).toContain("REASON-2");

  await page.getByText(/^student-a\.json: /).click();
  await expect(page.getByRole("table", { name: "Reasoning record" })).toContainText("Ten peaks.");
  await expect(page.getByRole("heading", { name: "Rubric for the reasoning record" })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});
