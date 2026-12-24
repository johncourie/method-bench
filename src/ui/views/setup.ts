// The front door. With no notebook in progress it introduces the question and the
// technique and starts a notebook. With one in progress it says where things stand
// and gets out of the way.

import { describeSpec } from "../../lab/samples.ts";
import type { App } from "../app.ts";
import { download, field, fixed, h, select } from "../dom.ts";
import { annotate, chips, term } from "../glossary.ts";
import { progress } from "../rooms.ts";
import { loadSample, SAMPLES } from "../samples.ts";
import { stamp } from "./reasoning.ts";

let pending: { caseId: string; seed: string; instrumentId: string; student: string; requirePrediction: boolean } | null = null;
/** The notebook that draft was begun in. Another notebook, however it arrived, starts a fresh one. */
let pendingIn: unknown = null;

// The cartoon. Three made-up compounds on a made-up column, to show one idea:
// a stronger solvent brings everything out sooner and closer together.
const CARTOON = { t0: 1, plates: 2500, tMax: 16, compounds: [{ kw: 9, s: 4.2 }, { kw: 16, s: 5.0 }, { kw: 34, s: 6.2 }] } as const;
let strength = 35;
let part: "sample" | "column" | "detector" | "peaks" = "peaks";

export function cartoonPeaks(pctB: number): Array<{ tR: number; sigma: number }> {
  const phi = pctB / 100;
  return CARTOON.compounds.map((c) => {
    const tR = CARTOON.t0 * (1 + c.kw * Math.exp(-c.s * phi));
    return { tR, sigma: tR / Math.sqrt(CARTOON.plates) };
  });
}

/** Resolution of the closest neighbouring pair, Rs = (t2 - t1) / (2 (sigma1 + sigma2)). */
export function cartoonResolution(pctB: number): number {
  const p = cartoonPeaks(pctB);
  return Math.min(...p.slice(1).map((b, i) => (b.tR - p[i]!.tR) / (2 * (p[i]!.sigma + b.sigma))));
}

type Part = "sample" | "column" | "detector" | "peaks";

function cartoon(): HTMLElement {
  const W = 560;
  const H = 168;
  const pad = { l: 16, r: 24, t: 34, b: 22 };
  const base = H - pad.b;
  const X = (t: number): number => pad.l + ((W - pad.l - pad.r) * t) / CARTOON.tMax;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "cartoon");
  svg.setAttribute("role", "img");
  const make = (parent: Element, name: string, attrs: Record<string, string | number>, text?: string): SVGElement => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  const el = (name: string, attrs: Record<string, string | number>, text?: string): SVGElement => make(svg, name, attrs, text);
  const area = el("path", { fill: "var(--band)", stroke: "none" });
  const axis = el("line", { x1: pad.l, x2: W - pad.r, y1: base, y2: base, stroke: "var(--edge)", "stroke-width": 1 });
  for (let t = 0; t <= CARTOON.tMax; t += 2) {
    el("line", { x1: X(t), x2: X(t), y1: base, y2: base + 4, stroke: "var(--edge)" });
    // The unit rides on the last tick, under the axis, where no peak can run through it.
    el("text", { x: X(t), y: H - 5, "text-anchor": t === CARTOON.tMax ? "end" : "middle", "font-size": 11, fill: "var(--ink-muted)" }, t === CARTOON.tMax ? `${t} min` : String(t));
  }
  const trace = el("path", { fill: "none", stroke: "var(--series-1)", "stroke-width": 2.2, "stroke-linejoin": "round" });
  const labels = ["A", "B", "C"].map((name) => el("text", { "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: "var(--ink)" }, name));
  // What the chosen step of the run looks like on this picture.
  const note = document.createElementNS(NS, "g");
  svg.appendChild(note);
  const said = h("p", { id: "cartoon-said", style: "margin:4px 0 0;font-size:0.92rem" });
  const slider = h("input", { type: "range", min: 15, max: 60, step: 1, value: strength, id: "cartoon-strength" });
  const draw = (): void => {
    const peaks = cartoonPeaks(strength);
    const y = (t: number): number => peaks.reduce((sum, p) => sum + Math.exp(-0.5 * ((t - p.tR) / p.sigma) ** 2) / (p.sigma * Math.sqrt(2 * Math.PI)), 0);
    const scale = (base - pad.t - 16) / Math.max(...peaks.map((p) => y(p.tR)));
    let d = "";
    for (let i = 0; i <= 800; i++) {
      const t = (CARTOON.tMax * i) / 800;
      d += `${i === 0 ? "M" : "L"}${X(t).toFixed(1)} ${(base - scale * y(t)).toFixed(1)}`;
    }
    trace.setAttribute("d", d);
    // Letters sit over their peaks, and step aside sideways when the peaks crowd together.
    // Peaks that have run together share one row of letters, centred over them.
    const gap = 13;
    let i0 = 0;
    while (i0 < peaks.length) {
      let i1 = i0;
      while (i1 + 1 < peaks.length && X(peaks[i1 + 1]!.tR) - X(peaks[i1]!.tR) < gap) i1 += 1;
      const n = i1 - i0 + 1;
      const centre = (X(peaks[i0]!.tR) + X(peaks[i1]!.tR)) / 2;
      const top = Math.min(...peaks.slice(i0, i1 + 1).map((p) => base - scale * y(p.tR) - 5));
      for (let k = 0; k < n; k++) {
        labels[i0 + k]!.setAttribute("x", (centre + (k - (n - 1) / 2) * gap).toFixed(1));
        labels[i0 + k]!.setAttribute("y", top.toFixed(1));
      }
      i0 = i1 + 1;
    }
    const lit = part as Part;
    area.setAttribute("d", lit === "peaks" ? `${d}L${X(CARTOON.tMax)} ${base}L${X(0)} ${base}Z` : "");
    axis.setAttribute("stroke", lit === "peaks" ? "var(--accent)" : "var(--edge)");
    axis.setAttribute("stroke-width", lit === "peaks" ? "2.5" : "1");
    trace.setAttribute("stroke-width", lit === "detector" ? "3.4" : "2.2");
    note.replaceChildren();
    const words = (x: number, anchor: string, text: string): void => void make(note, "text", { x, y: 14, "text-anchor": anchor, "font-size": 12, "font-weight": 600, fill: "var(--accent)" }, text);
    if (lit === "sample") {
      make(note, "line", { x1: X(0), x2: X(0), y1: 20, y2: base, stroke: "var(--accent)", "stroke-width": 2.5 });
      words(X(0) + 2, "start", "The sample goes in here, at time zero");
    } else if (lit === "column") {
      const to = X(Math.min(peaks[2]!.tR, CARTOON.tMax));
      make(note, "line", { x1: X(0), x2: to, y1: 22, y2: 22, stroke: "var(--accent)", "stroke-width": 2.5 });
      for (const x of [X(0), to]) make(note, "line", { x1: x, x2: x, y1: 17, y2: 27, stroke: "var(--accent)", "stroke-width": 2.5 });
      words(X(0) + 2, "start", "Time held back in the column: least for A, most for C");
    } else if (lit === "detector") words(X(0) + 2, "start", "This line is what the detector draws as each compound passes");
    else words(X(0) + 2, "start", "Where on the axis: which compound. Shaded area: how much");
    const rs = cartoonResolution(strength);
    const text = `At ${strength}% strong solvent, A, B and C come out at ${peaks.map((p) => fixed(p.tR, 1)).join(", ")} min. The closest two are ${rs >= 1.5 ? "fully apart" : rs >= 1 ? "just touching" : "running together"} (resolution ${fixed(rs, 1)}).`;
    said.textContent = text;
    svg.setAttribute("aria-label", `Cartoon chromatogram of three made-up compounds. ${text}`);
    slider.setAttribute("aria-valuetext", `${strength}% strong solvent`);
  };
  slider.addEventListener("input", () => {
    strength = Number(slider.value);
    draw();
  });
  draw();
  return h("div", {}, svg, field("Wash strength. Drag it: stronger brings the peaks out sooner and closer together.", slider), said, h("small", { class: "muted" }, "A cartoon of three made-up compounds. The bench uses a fuller model and published data."));
}

const PARTS: ReadonlyArray<{ id: Part; label: string; text: string }> = [
  { id: "sample", label: "1. Sample", text: "A little of the product is dissolved, and a few millionths of a litre are injected into a stream of solvent." },
  { id: "column", label: "2. Column", text: "The stream carries it through a tube packed with fine particles. Each compound holds to them to a different degree, so some are slowed more than others. That difference is the separation." },
  { id: "detector", label: "3. Detector", text: "At the far end a lamp shines through the stream. Each compound absorbs some of the light as it passes." },
  { id: "peaks", label: "4. Peaks", text: "Drawn against time, each compound is a peak. When it comes out hints at which compound it is. How large it is says how much is there." },
];

function intro(app: App, caseId: string): HTMLElement {
  const c = app.catalog.cases.get(caseId)!;
  const claim = c.product.claim[0];
  // The short name a chemist would say, which is also the one the case uses below.
  const what = claim ? `${app.soluteName(claim.soluteId)} at ${claim.mgPerG} mg/g` : "what its label says";
  return h(
    "section",
    { class: "panel hero", id: "intro" },
    h(
      "div",
      {},
      h("h1", {}, `A label claims ${what}. How would you find out whether that is true?`),
      h("p", { class: "lede" }, `You cannot see what is in ${c.product.name.toLowerCase().replace(/, .*/, "")} by looking. Liquid chromatography takes it apart, one compound at a time, and measures each.`),
      h("div", { class: "story-parts", role: "group", "aria-label": "The four parts of a run" }, PARTS.map((p) => h("button", { type: "button", class: "small", "aria-pressed": String(part === p.id), onClick: () => { part = p.id; app.refresh(); } }, p.label))),
      h("p", { id: "part-text", style: "margin:0" }, PARTS.find((p) => p.id === part)!.text),
    ),
    cartoon(),
  );
}

function samples(app: App, hasRuns: boolean): HTMLElement {
  return h(
    "section",
    { class: "panel" },
    h("h2", {}, "See a finished investigation"),
    h("p", { class: "muted" }, hasRuns ? "Notebooks someone has already worked through. Loading one replaces the notebook you have open, so download yours first if you want to keep it." : "Notebooks someone has already worked through. Open one and look around before you start your own."),
    h(
      "div",
      { class: "cards" },
      SAMPLES.map((x) =>
        h(
          "div",
          { class: "card" },
          h("strong", {}, x.title),
          h("p", { class: "muted", style: "margin:4px 0 8px" }, x.about),
          h("button", {
            type: "button",
            class: "small",
            onClick: () => {
              loadSample(app, x.id).then(
                () => { pending = null; app.message = { kind: "ok", text: `Sample notebook loaded: ${x.title}.` }; app.go("instrument"); },
                (e: unknown) => { app.message = { kind: "bad", text: e instanceof Error ? e.message : String(e) }; app.refresh(); },
              );
            },
          }, `Load: ${x.title}`),
        ),
      ),
    ),
  );
}

function resume(app: App): HTMLElement {
  const s = app.lab.session;
  const c = app.lab.case;
  const p = progress(app);
  const last = s.runs[s.runs.length - 1]!;
  const q = last.reasoning;
  const next = q.decision === "change" ? `You had decided to change the method${q.reason !== "" ? `: ${q.reason}` : "."}` : q.decision === "retain" ? `You had decided to keep the method${q.reason !== "" ? `: ${q.reason}` : "."}` : p.latestPeaks > p.latestNamed ? `${p.latestPeaks - p.latestNamed} of its ${p.latestPeaks} peaks are not named yet.` : "";
  return h(
    "section",
    { class: "panel resume", id: "resume" },
    h("h1", {}, s.student ? `Welcome back, ${s.student}` : "Welcome back"),
    h("p", { class: "lede" }, `${c.title}, assignment code ${s.seed}.`),
    h(
      "dl",
      {},
      h("div", {}, h("dt", {}, "Injections"), h("dd", {}, String(p.runs))),
      h("div", {}, h("dt", {}, term("identified", "Compounds named so far")), h("dd", {}, `${p.analytesNamed} of ${c.analytes.length}`)),
      h("div", {}, h("dt", {}, "Peaks named in the last run"), h("dd", {}, `${p.latestNamed} of ${p.latestPeaks}`)),
      h("div", {}, h("dt", {}, "Notebook entries"), h("dd", {}, String(p.entries))),
    ),
    h("p", {}, h("strong", {}, "Where you left off. "), `Run ${last.id}${last.at ? `, ${stamp(last.at)}` : ""}: ${describeSpec(last.spec, app.catalog.solutes)}. ${next}`),
    h(
      "div",
      { class: "row" },
      h("button", { type: "button", class: "primary", id: "resume-bench", onClick: () => app.go("instrument") }, "Resume at the Bench"),
      h("button", { type: "button", onClick: () => download(`method-bench-${s.caseId}-${s.seed}.json`, app.exportSession()) }, "Download notebook"),
      h("button", { type: "button", id: "start-new", onClick: () => { app.showStart = true; app.refresh(); } }, "Start a new notebook"),
      h("button", { type: "button", class: "util", "aria-expanded": String(app.showIntro), onClick: () => { app.showIntro = !app.showIntro; app.refresh(); } }, "How chromatography works"),
    ),
    h("p", { class: "muted" }, s.requirePrediction ? "This notebook asks for a prediction before each injection." : "This notebook does not insist on a prediction before each injection. You can still write one."),
    app.message ? h("p", { class: `note ${app.message.kind === "bad" ? "bad" : ""}` }, app.message.text) : null,
  );
}

export function setupView(app: App): HTMLElement {
  const s = app.lab.session;
  if (pendingIn !== app.lab) {
    pendingIn = app.lab;
    pending = null;
  }
  const draft = pending ?? { caseId: s.caseId, seed: s.seed, instrumentId: s.instrumentId, student: s.student, requirePrediction: s.requirePrediction };
  pending = draft;
  const c = app.catalog.cases.get(draft.caseId)!;
  const hasRuns = s.runs.length > 0;
  const starting = !hasRuns || app.showStart;

  const file = h("input", { type: "file", accept: "application/json,.json", id: "load-notebook", "aria-label": "Load a notebook" });
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    if (!f) return;
    void f.text().then((text) => {
      try {
        app.importSession(text);
        pending = null;
        app.message = { kind: "ok", text: "Notebook loaded." };
        app.go("instrument");
      } catch (e) {
        app.message = { kind: "bad", text: e instanceof Error ? e.message : String(e) };
        app.refresh();
      }
    }, () => {
      app.message = { kind: "bad", text: "The browser could not read that file." };
      app.refresh();
    });
  });
  const notebookFile = h(
    "section",
    { class: "panel" },
    h("h2", {}, "Notebook file"),
    h("p", { class: "muted" }, "The notebook holds every injection you made and everything you wrote. Results are recomputed from it, so it reproduces exactly on another computer. Your work is also kept in this browser between visits."),
    h("div", { class: "row" }, h("button", { type: "button", onClick: () => download(`method-bench-${s.caseId}-${s.seed}.json`, app.exportSession()) }, "Download notebook"), h("label", { class: "filepick" }, file, h("span", {}, "Load a notebook file"))),
  );

  if (!starting) return h("div", { style: "display:grid;gap:20px" }, resume(app), app.showIntro ? intro(app, s.caseId) : null, notebookFile, samples(app, true));

  const cases = h(
    "div",
    { class: "cards", role: "group", "aria-label": "Case" },
    [...app.catalog.cases.values()].map((k) => h("button", { type: "button", class: "card", "aria-pressed": String(k.id === draft.caseId), onClick: () => { draft.caseId = k.id; app.refresh(); } }, h("strong", {}, k.title), h("p", { class: "muted" }, k.product.name))),
  );
  const seed = h("input", { type: "text", value: draft.seed, autocomplete: "off", spellcheck: "false" });
  seed.addEventListener("change", () => { draft.seed = seed.value; app.refresh(); });
  const student = h("input", { type: "text", value: draft.student, autocomplete: "name" });
  student.addEventListener("change", () => {
    draft.student = student.value;
    if (!hasRuns) {
      s.student = student.value;
      app.persist();
    }
  });
  const instruments = [...app.catalog.instruments.values()];
  const inst = app.catalog.instruments.get(draft.instrumentId)!;
  const require = h("input", { type: "checkbox", id: "require-prediction", checked: draft.requirePrediction });
  require.addEventListener("change", () => { draft.requirePrediction = require.checked; app.refresh(); });
  const start = h(
    "button",
    {
      type: "button",
      class: "primary",
      onClick: () => {
        app.reset(draft.caseId, draft.seed, draft.instrumentId, draft.student, draft.requirePrediction);
        pending = null;
        app.go("instrument");
      },
    },
    hasRuns ? "Discard this notebook and start a new one" : "Start",
  );

  return h(
    "div",
    { style: "display:grid;gap:20px" },
    intro(app, draft.caseId),
    h(
      "div",
      { class: "grid2" },
      h(
        "section",
        { class: "panel" },
        h("h2", {}, hasRuns ? "Start a new notebook" : "Start your notebook"),
        cases,
        h("div", { class: "cols", style: "margin-top:10px;align-items:start" }, field("Assignment code", seed, "From your instructor. It fixes your unknown sample. DEMO-0001 is for exploring."), field("Your name (for the report)", student), h("div", { class: "field" }, h("span", { "aria-hidden": "true", style: "font-size:0.85rem" }, "\u00a0"), start)),
        h("div", { class: "check", style: "margin-top:8px" }, require, h("label", { for: "require-prediction" }, "Ask for a prediction before every injection (your instructor may require this)")),
        h(
          "details",
          { "data-key": "setup-instrument", open: app.allSettings || draft.instrumentId !== instruments[0]!.id, style: "margin-top:8px" },
          h("summary", {}, `Instrument: ${inst.name}`),
          h("p", { class: "muted" }, "The first one is the usual choice and you can leave it. Change it only if your instructor asks."),
          field("Instrument", select(draft.instrumentId, instruments.map((i) => ({ value: i.id, label: i.name })), (v) => { draft.instrumentId = v; app.refresh(); })),
          h("p", { class: "muted", style: "margin-top:8px" }, `Dwell volume ${inst.dwellMl} mL. Pump pressure limit ${inst.pMaxBar} bar; a column rated lower sets a lower limit on the Bench. Flow cell ${inst.pathCm} cm.`),
          chips(["uhplc", "pump", "dwell", "pressure"]),
        ),
        hasRuns ? h("p", { class: "note warn", style: "margin-top:8px" }, `Your notebook has ${s.runs.length} injection(s) under code ${s.seed}. Starting again discards them. Download the notebook first if you want to keep it.`) : null,
        hasRuns ? h("div", { class: "row", style: "margin-top:10px" }, h("button", { type: "button", onClick: () => { app.showStart = false; pending = null; app.refresh(); } }, "Keep my notebook")) : null,
        app.message ? h("p", { class: `note ${app.message.kind === "bad" ? "bad" : ""}`, style: "margin-top:8px" }, app.message.text) : null,
      ),
      h(
        "section",
        { class: "panel" },
        h("h2", {}, c.title),
        h("p", {}, annotate(c.brief)),
        h("ul", {}, c.product.claim.map((k) => h("li", {}, "Label claim: ", `${app.soluteName(k.soluteId)} ${k.mgPerG} mg/g`))),
        h("p", { class: "muted" }, annotate(`Reference standards you can use: ${[...c.analytes, ...c.extraStandards].map((id) => app.catalog.solutes.get(id)?.name ?? id).join(", ")}.`)),
        h("h3", {}, "How the bench works"),
        h(
          "ul",
          {},
          h("li", {}, "Every injection costs instrument time and solvent. The running total is at the top of the page."),
          h("li", {}, "The ", term("chromatogram", "chromatogram"), " is all you get. Nothing is labelled for you: inject standards to find out which peak is which. Working that out is part of the job."),
          h("li", {}, "Before each injection you can write what you expect to see. After it, the notebook asks what you saw, what you take it to mean, and what you will do next. That record is printed in your report."),
          h("li", {}, "Analysis opens up as you go: comparing runs, fitting a model from your own runs, measuring amounts, and checking the method."),
        ),
      ),
    ),
    samples(app, hasRuns),
    notebookFile,
  );
}
