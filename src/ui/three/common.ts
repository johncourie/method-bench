// Shared pieces for the WebGL views. three.js is loaded on demand, so the forms,
// tables and charts work before (and without) it.

import type * as Three from "three";
import { categorical, luminance, rampFor } from "../palette.ts";

export type ThreeModule = typeof Three;

let loading: Promise<ThreeModule> | null = null;
export function loadThree(): Promise<ThreeModule> {
  loading ??= import("three");
  return loading;
}

/** A colour token from the page theme. */
export function token(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Text drawn to a small canvas, for use as a texture. */
export function textCanvas(lines: string[], opts: { w: number; h: number; bg: string; fg: string; font?: string; align?: CanvasTextAlign }): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = opts.w;
  c.height = opts.h;
  drawText(c, lines, opts);
  return c;
}

export function drawText(c: HTMLCanvasElement, lines: string[], opts: { bg: string; fg: string; font?: string; align?: CanvasTextAlign }): void {
  const g = c.getContext("2d");
  if (!g) return;
  g.fillStyle = opts.bg;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = opts.fg;
  const size = Math.floor(Math.min(c.height / (lines.length + 0.6), c.width / 9));
  g.font = opts.font ?? `600 ${size}px ui-monospace, Menlo, Consolas, monospace`;
  g.textAlign = opts.align ?? "left";
  g.textBaseline = "middle";
  const x = opts.align === "center" ? c.width / 2 : c.width * 0.06;
  lines.forEach((t, i) => g.fillText(t, x, ((i + 0.5) * c.height) / lines.length, c.width * 0.9));
}

/** Whether the page is showing its dark theme, judged from the page colour itself. */
export function darkTheme(): boolean {
  const page = token("--page", "#f4f5f7");
  return /^#[0-9a-f]{6}$/i.test(page) && luminance(page) < 0.2;
}

/** Categorical trace colours for the theme now showing. */
export function categoricalNow(): readonly string[] {
  return categorical(darkTheme());
}

/** A point on the ordered ramp, 0..1, for the theme now showing. */
export function ramp(t: number): string {
  return rampFor(t, darkTheme());
}
