import type { App } from "../app.ts";
import { download, field, h, select } from "../dom.ts";
import { loadSample, SAMPLES } from "../samples.ts";

let pending: { caseId: string; seed: string; instrumentId: string; student: string; requirePrediction: boolean } | null = null;

export function setupView(app: App): HTMLElement {
  const s = app.lab.session;
  const draft = pending ?? { caseId: s.caseId, seed: s.seed, instrumentId: s.instrumentId, student: s.student, requirePrediction: s.requirePrediction };
  pending = draft;
  const c = app.catalog.cases.get(draft.caseId)!;
  const hasRuns = s.runs.length > 0;
  const changed = draft.caseId !== s.caseId || draft.seed.trim() !== s.seed || draft.instrumentId !== s.instrumentId;

  const cases = h(
    "div",
    { class: "cards", role: "group", "aria-label": "Case" },
    [...app.catalog.cases.values()].map((k) =>
      h(
        "button",
        {
          type: "button",
          class: "card",
          "aria-pressed": String(k.id === draft.caseId),
          onClick: () => {
            draft.caseId = k.id;
            app.refresh();
          },
        },
        h("strong", {}, k.title),
        h("p", { class: "muted" }, k.product.name),
      ),
    ),
  );

  const seed = h("input", { type: "text", value: draft.seed, autocomplete: "off", spellcheck: "false" });
  seed.addEventListener("change", () => {
    draft.seed = seed.value;
    app.refresh();
  });
  const student = h("input", { type: "text", value: draft.student, autocomplete: "name" });
  student.addEventListener("change", () => {
    draft.student = student.value;
    s.student = student.value;
    app.persist();
  });
  const instruments = [...app.catalog.instruments.values()];
  const inst = app.catalog.instruments.get(draft.instrumentId)!;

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

  // The requirement is fixed for the life of a notebook, so it is offered only where a notebook is about to start.
  const require = h("input", { type: "checkbox", id: "require-prediction", checked: draft.requirePrediction });
  require.addEventListener("change", () => {
    draft.requirePrediction = require.checked;
    app.refresh();
  });
  const predictionRule =
    hasRuns && !changed
      ? h("p", { class: "muted", style: "margin-top:8px" }, s.requirePrediction ? "This notebook asks for a prediction before each injection." : "This notebook does not insist on a prediction before each injection. You can still write one.")
      : h("div", { class: "check", style: "margin-top:8px" }, require, h("label", { for: "require-prediction" }, "Ask for a prediction before every injection (your instructor may require this)"));

  const file = h("input", { type: "file", accept: "application/json,.json" });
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
    });
  });

  return h(
    "div",
    { class: "grid2" },
    h(
      "section",
      { class: "panel" },
      h("h1", {}, "Setup"),
      h("p", { class: "lede" }, "Choose a case, enter the assignment code your instructor gave you, and pick an instrument. The code fixes your unknown sample, so the same code always gives the same sample."),
      h("h2", {}, "Case"),
      cases,
      h("div", { class: "cols", style: "margin-top:12px" }, field("Assignment code", seed, "Any text. Use DEMO-0001 to explore."), field("Your name (for the report)", student), field("Instrument", select(draft.instrumentId, instruments.map((i) => ({ value: i.id, label: i.name })), (v) => { draft.instrumentId = v; app.refresh(); }))),
      h("p", { class: "muted", style: "margin-top:8px" }, `Dwell volume ${inst.dwellMl} mL. Pressure limit ${inst.pMaxBar} bar. Flow cell ${inst.pathCm} cm.`),
      predictionRule,
      hasRuns && changed ? h("p", { class: "note warn" }, `Your notebook has ${s.runs.length} injection(s) under code ${s.seed}. Starting again discards them. Download the notebook first if you want to keep it.`) : null,
      h("div", { class: "row", style: "margin-top:8px" }, hasRuns && !changed ? h("button", { type: "button", class: "primary", onClick: () => app.go("instrument") }, "Continue this notebook") : null, !hasRuns || changed ? start : null),
      app.message ? h("p", { class: `note ${app.message.kind === "bad" ? "bad" : ""}` }, app.message.text) : null,
      h("h2", { style: "margin-top:16px" }, "Notebook file"),
      h("p", { class: "muted" }, "The notebook holds every injection you made. Results are recomputed from it, so it reproduces exactly on another computer."),
      h("div", { class: "row" }, h("button", { type: "button", onClick: () => download(`method-bench-${s.caseId}-${s.seed}.json`, app.exportSession()) }, "Download notebook"), field("Load a notebook", file)),
      h("h2", { style: "margin-top:16px" }, "Sample notebooks"),
      h("p", { class: "muted" }, hasRuns ? "Finished pieces of work to look around in. Loading one replaces the notebook you have open, so download yours first if you want to keep it." : "Finished pieces of work to look around in."),
      h(
        "ul",
        {},
        SAMPLES.map((x) =>
          h(
            "li",
            { style: "margin-bottom:8px" },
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
            " ",
            h("span", { class: "muted" }, x.about),
          ),
        ),
      ),
    ),
    h(
      "section",
      { class: "panel" },
      h("h2", {}, c.title),
      h("p", {}, c.brief),
      h("h3", {}, "Product"),
      h("p", {}, c.product.name),
      h("ul", {}, c.product.claim.map((k) => h("li", {}, `Label claim: ${app.soluteName(k.soluteId)} ${k.mgPerG} mg/g`))),
      h("h3", {}, "Reference standards available"),
      h("p", {}, [...c.analytes, ...c.extraStandards].map((id) => app.catalog.solutes.get(id)?.name ?? id).join(", "), "."),
      h("h3", {}, "How the bench works"),
      h(
        "ul",
        {},
        h("li", {}, "Every injection costs instrument time and solvent. The running total is at the top of the page."),
        h("li", {}, "The chromatogram is all you get. Peaks are not named for you: inject standards to find out which peak is which."),
        h("li", {}, "Before each injection you can write what you expect to see. After it, the notebook asks what you saw, what you take it to mean, and what you will do next. That record is printed in your report."),
        h("li", {}, "Fit and predict lets you build a retention model from your own scouting runs and test it against a real injection."),
        h("li", {}, "Quantitation and validation use the method of the run you mark as the reference method."),
      ),
    ),
  );
}
