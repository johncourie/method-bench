import type { Page } from "@playwright/test";

const ROOM: Record<string, string> = { "Compare runs": "Analysis", "Fit and predict": "Analysis", Quantitation: "Analysis", "Suitability and validation": "Analysis" };
const UTILITY: Record<string, string> = { "Model and limits": "How it works", "How it works": "How it works", Instructor: "For instructors", "For instructors": "For instructors" };
const RENAMED: Record<string, string> = { Setup: "Overview", Instrument: "Bench" };

/** Go to a view by the name a reader would use: a room, a view inside Analysis, or one of the pages at the edge. */
export async function openView(page: Page, name: string): Promise<void> {
  if (UTILITY[name]) {
    await page.getByRole("button", { name: UTILITY[name], exact: true }).click();
    return;
  }
  const room = ROOM[name];
  if (room) {
    await page.getByRole("tab", { name: room, exact: true }).click();
    await page.getByRole("tab", { name: new RegExp(`^${name}`) }).click();
    return;
  }
  await page.getByRole("tab", { name: RENAMED[name] ?? name, exact: true }).click();
}
