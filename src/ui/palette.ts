// Colours for traces in the run comparison. Every colour here holds at least 3:1
// against the page, panel and inset backgrounds of its theme (WCAG 1.4.11), which
// tests/palette.test.ts checks. No DOM in this file, so it can be tested directly.

/** Backgrounds a trace or swatch can sit on, per theme. Kept in step with styles.css by the test. */
export const BACKGROUNDS = { light: ["#f6f2ea", "#ffffff", "#efe9dd"], dark: ["#12151a", "#1b2027", "#252b34"] } as const;

/** Categorical colours after Okabe and Ito, adjusted in lightness for each theme. */
const CATEGORICAL = {
  light: ["#0072b2", "#b54f00", "#00775a", "#a8487e", "#7a5c00", "#1b2a6b", "#7a3fa0", "#5b5b5b"],
  dark: ["#56b4e9", "#ff9a52", "#35c9a0", "#e39ac4", "#e0bf3a", "#b9e0f7", "#c4a0e8", "#c2c2c2"],
} as const;

export function categorical(dark: boolean): readonly string[] {
  return dark ? CATEGORICAL.dark : CATEGORICAL.light;
}

const RAMP: Record<"light" | "dark", Array<[number, number, number]>> = {
  light: [[68, 1, 84], [59, 82, 139], [20, 120, 118], [40, 125, 50], [150, 100, 0]],
  dark: [[196, 160, 232], [130, 175, 240], [70, 200, 190], [150, 220, 110], [240, 200, 80]],
};

/** An ordered ramp from violet through green to amber, for 0..1. */
export function rampFor(t: number, dark: boolean): string {
  const stops = dark ? RAMP.dark : RAMP.light;
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const [a, b] = [stops[i]!, stops[i + 1]!];
  const ch = (k: 0 | 1 | 2): string => Math.round(a[k] + (b[k] - a[k]) * f).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}

/** Relative luminance of a #rrggbb colour (WCAG 2). */
export function luminance(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
}

/** Contrast ratio of two #rrggbb colours (WCAG 2). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
