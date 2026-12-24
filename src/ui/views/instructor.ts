import { classCsv, markRow, trailCsv } from "../../lab/marking.ts";
import { contentAsReceived, truthFor } from "../../lab/samples.ts";
import { Lab, loadSession, saveSession } from "../../lab/session.ts";
import type { App, Marked } from "../app.ts";
import { download, field, fixed, h, select, sig } from "../dom.ts";
import { investigationTable, reasoningSummary, reasoningTable, revisionTable, stamp } from "./reasoning.ts";
import { fingerprintOf } from "./report.ts";

/** What is looked for in the reasoning record, at three levels. The same text is in docs/INSTRUCTOR.md. */
export const RUBRIC: ReadonlyArray<{ item: string; notYet: string; developing: string; sound: string }> = [
  { item: "Prediction", notYet: "Missing, or says only that peaks will appear.", developing: "States an outcome without a reason for expecting it.", sound: "States an outcome that could turn out wrong, and the reason for expecting it." },
  { item: "Observation", notYet: "Repeats the prediction or jumps to a conclusion.", developing: "Describes the chromatogram loosely.", sound: "Reports what the trace shows in numbers (retention, resolution, shape, area) before saying what it means." },
  { item: "Interpretation, and the account of a miss", notYet: "A miss is passed over, or put down to the instrument with no evidence.", developing: "A cause is named but nothing is done to test it.", sound: "A cause is named, and the next injection is chosen so that it can show the cause to be wrong." },
  { item: "Revision", notYet: "Settings change with no reason recorded.", developing: "A reason is given, but several settings change at once.", sound: "Each change follows from the entry before it, and changes are kept apart so the effect of each can be read." },
  { item: "Investigation", notYet: "Runs follow one another with no stated question.", developing: "A question is named, but runs meant to answer it differ in more than one thing.", sound: "A question is named, one thing is varied against a reference run, and the rest is shown to be held constant." },
  { item: "Limits of the evidence", notYet: "Nothing recorded.", developing: "A general caution that would fit any run.", sound: "Names a specific claim this run cannot carry, and what would be needed to carry it." },
  { item: "Decision", notYet: "A verdict with nothing behind it, or none.", developing: "A verdict with evidence, but what was measured and what was inferred run together.", sound: "Evidence, inference and unknowns are kept apart, and the next test named is one whose result could reverse the decision." },
];

function readForMarking(app: App, file: string, text: string): Marked {
  try {
    const session = loadSession(text, app.catalog);
    // The fingerprint is taken from the notebook as this version saves it, which is what the student's report shows.
    return { file, lab: new Lab(app.catalog, session), fingerprint: fingerprintOf(saveSession(session)), error: null };
  } catch (e) {
    return { file, lab: null, fingerprint: "", error: e instanceof Error ? e.message : String(e) };
  }
}

function markingPanel(app: App): HTMLElement {
  const files = h("input", { type: "file", accept: "application/json,.json", multiple: true, id: "marking-files" });
  files.addEventListener("change", () => {
    const list = [...(files.files ?? [])];
    if (list.length === 0) return;
    void Promise.all(list.map((f) => f.text().then((text) => readForMarking(app, f.name, text), (): Marked => ({ file: f.name, lab: null, fingerprint: "", error: "The browser could not read this file." })))).then((read) => {
      const names = new Set(read.map((m) => m.file));
      app.marked = [...app.marked.filter((m) => !names.has(m.file)), ...read].sort((a, b) => a.file.localeCompare(b.file));
      app.message = { kind: "ok", text: `${read.length} notebook file(s) read.` };
      app.refresh();
    });
  });
  const good = app.marked.filter((m): m is Marked & { lab: Lab } => m.lab !== null);
  const bad = app.marked.filter((m) => m.lab === null);
  const head = ["File", "Student", "Code", "Situation", "Fingerprint", "Injections", "First and last injection", "Predictions", "Checked: agreed, differed (explained)", "Observations", "Decisions", "Revisions (with a reason)", "Debrief opened"];
  // Marking a notebook recomputes its results, so each is marked once and used for both tables.
  const marks = new Map(good.map((m) => [m, markRow(m.lab)]));
  const rows = good.map((m) => {
    const r = marks.get(m)!;
    const k = r.counts;
    return h(
      "tr",
      {},
      h("th", { scope: "row", class: "l" }, m.file),
      h("td", { class: "l" }, r.student || "not entered"),
      h("td", { class: "l" }, r.code),
      h("td", { class: "l" }, r.situation),
      h("td", { class: "l" }, m.fingerprint),
      h("td", {}, String(k.runs)),
      h("td", { class: "l" }, k.first === null ? "no times recorded" : `${stamp(k.first)} to ${stamp(k.last)}`),
      h("td", {}, `${k.predicted}${r.predictionRequired ? " (required)" : ""}`),
      h("td", {}, `${k.agreed}, ${k.missed} (${k.missExplained})`),
      h("td", {}, String(k.observed)),
      h("td", {}, String(k.decided)),
      h("td", {}, `${k.revisions} (${k.revisionsReasoned})`),
      h("td", { class: "l" }, r.debriefAt === null ? "no" : `after ${r.debriefAt}`),
    );
  });
  const detail = good.map((m) => {
    const r = marks.get(m)!;
    const c = m.lab.case;
    const variant = c.variants.find((v) => v.id === r.situation);
    return h(
      "details",
      { style: "margin-top:8px" },
      h("summary", {}, `${m.file}: ${r.student || "no name"}, code ${r.code}`),
      h("p", { class: "muted" }, reasoningSummary(m.lab)),
      variant ? h("div", {}, h("p", {}, h("strong", {}, "Hidden situation. "), variant.label), h("ul", {}, variant.key.map((x) => h("li", {}, x)))) : null,
      h(
        "div",
        { class: "scroll" },
        h(
          "table",
          {},
          h("caption", {}, `Reported content against the true content as received, mg/g. True recovery ${fixed(r.recoveryPct, 1)}%.`),
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Analyte"), h("th", { scope: "col" }, "Reported"), h("th", { scope: "col" }, "Preparations"), h("th", { scope: "col" }, "True"), h("th", { scope: "col" }, "Reported, % of true"))),
          h("tbody", {}, r.results.map((x) => h("tr", {}, h("th", { scope: "row" }, app.soluteName(x.soluteId)), h("td", {}, x.reported === null ? "not determined" : sig(x.reported, 4)), h("td", {}, String(x.preparations)), h("td", {}, sig(x.truth, 4)), h("td", {}, x.reported === null || !(x.truth > 0) ? "" : fixed((100 * x.reported) / x.truth, 1))))),
        ),
      ),
      investigationTable(m.lab),
      reasoningTable(app, m.lab) ?? h("p", { class: "muted" }, "No predictions or notebook entries were written."),
      revisionTable(m.lab),
      (() => {
        const k = m.lab.session.conclusion;
        if (k.decision === "" && k.evidence === "" && k.inference === "" && k.unknown === "" && k.nextTest === "") return h("p", { class: "muted" }, "No decision was written.");
        return h("div", { class: "entry", style: "margin-top:8px" }, [["Decision", k.decision === "accept" ? "accept" : k.decision === "reject" ? "reject" : k.decision === "more" ? "not yet, more evidence needed" : "not stated"], ["Evidence", k.evidence], ["Inference", k.inference], ["Unknown", k.unknown], ["Next test", k.nextTest]].map(([a, b]) => h("p", {}, h("strong", {}, `${a}. `), b || "Not written.")));
      })(),
    );
  });
  const items = good.map((m) => ({ file: m.file, fingerprint: m.fingerprint, lab: m.lab }));
  return h(
    "section",
    { class: "panel" },
    h("h2", {}, "Mark a class"),
    h("p", {}, "Load the notebook files your students handed in. Nothing leaves this computer: the files are read in the page and are gone when you close it. Each row shows how the work was done. The reasoning is in the detail under the table."),
    h("div", { class: "row" }, field("Notebook files", files, "Choose any number at once. Loading a file with the same name again replaces it.")),
    app.message ? h("p", { class: `note ${app.message.kind === "bad" ? "bad" : ""}`, style: "margin-top:8px" }, app.message.text) : null,
    bad.length ? h("div", { class: "note bad", style: "margin-top:8px" }, h("p", {}, "These files could not be read:"), h("ul", {}, bad.map((m) => h("li", {}, `${m.file}: ${m.error ?? ""}`)))) : null,
    good.length
      ? [
          h("div", { class: "scroll", style: "margin-top:8px" }, h("table", { id: "marking-table" }, h("caption", {}, "Notebooks loaded for marking"), h("thead", {}, h("tr", {}, head.map((x, i) => h("th", { scope: "col", class: i < 5 || i === 6 || i === 12 ? "l" : "" }, x)))), h("tbody", {}, rows))),
          h(
            "div",
            { class: "row", style: "margin-top:8px" },
            h("button", { type: "button", id: "class-csv", onClick: () => download("method-bench-class.csv", classCsv(items), "text/csv") }, "Download the class table (CSV)"),
            h("button", { type: "button", id: "trail-csv", onClick: () => download("method-bench-reasoning.csv", trailCsv(items), "text/csv") }, "Download every reasoning entry (CSV)"),
            h("button", { type: "button", onClick: () => { app.marked = []; app.message = null; app.refresh(); } }, "Clear the list"),
          ),
          h("p", { class: "muted", style: "margin-top:8px" }, "The class table has one row per notebook, with the reported and true content of every analyte. The reasoning file has one row per injection."),
          detail,
        ]
      : null,
  );
}

function rubricPanel(): HTMLElement {
  return h(
    "section",
    { class: "panel" },
    h("h2", {}, "Rubric for the reasoning record"),
    h("p", {}, "The size of a miss is not marked. A prediction that was wrong, explained, and acted on is better work than one that was right with no reasoning behind it."),
    h(
      "div",
      { class: "scroll" },
      h(
        "table",
        {},
        h("caption", {}, "What to look for in each part of a notebook entry"),
        h("thead", {}, h("tr", {}, h("th", { scope: "col", class: "l" }, "Part"), h("th", { scope: "col", class: "l" }, "Not yet"), h("th", { scope: "col", class: "l" }, "Developing"), h("th", { scope: "col", class: "l" }, "Sound"))),
        h("tbody", {}, RUBRIC.map((r) => h("tr", {}, h("th", { scope: "row", class: "l", style: "white-space:normal" }, r.item), h("td", { class: "l", style: "white-space:normal" }, r.notYet), h("td", { class: "l", style: "white-space:normal" }, r.developing), h("td", { class: "l", style: "white-space:normal" }, r.sound)))),
      ),
    ),
  );
}

let caseId = "";
let prefix = "LAB";
let count = 12;

export function instructorView(app: App): HTMLElement {
  if (!app.catalog.cases.has(caseId)) caseId = app.lab.session.caseId;
  const c = app.catalog.cases.get(caseId)!;
  if (!app.instructorOpen) {
    return h(
      "section",
      { class: "panel" },
      h("h1", {}, "Instructor"),
      h("p", {}, "This page shows the true content of the unknown for any assignment code. It is for the person setting or marking the exercise."),
      h("p", { class: "note warn" }, "This is a static web page. Everything it knows is in the page source, so a student can find this key, and can restart a notebook to clear the record that the debrief was opened. The notebook file records every injection, which shows whether a result was earned. Mark the method and the reasoning, not only the number."),
      h("button", { type: "button", onClick: () => { app.instructorOpen = true; app.refresh(); } }, "Show the instructor key"),
    );
  }
  const codes = app.instructorCodes.split(/[\s,;]+/).filter(Boolean);
  const area = h("textarea", { rows: 5, spellcheck: "false" }, app.instructorCodes);
  area.addEventListener("change", () => { app.instructorCodes = area.value; app.refresh(); });
  const pre = h("input", { type: "text", value: prefix });
  pre.addEventListener("change", () => { prefix = pre.value.trim() || "LAB"; app.refresh(); });
  const n = h("input", { type: "number", value: count, min: 1, max: 200, step: 1 });
  n.addEventListener("change", () => { count = Math.min(200, Math.max(1, Math.round(Number(n.value) || 1))); app.refresh(); });
  const ids = [...c.analytes];
  return h(
    "div",
    { style: "display:grid;gap:16px" },
    h(
      "section",
      { class: "panel" },
      h("h1", {}, "Instructor key"),
      h(
        "div",
        { class: "cols" },
        field("Case", select(caseId, [...app.catalog.cases.values()].map((k) => ({ value: k.id, label: k.title })), (v) => { caseId = v; app.refresh(); })),
        field("Code prefix", pre),
        field("How many codes", n),
      ),
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { type: "button", onClick: () => { app.instructorCodes = Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(3, "0")}`).join("\n"); app.refresh(); } }, "Generate codes")),
      h("div", { style: "margin-top:8px" }, field("Assignment codes, one per line", area)),
      h("h2", {}, "Hidden situations in this case"),
      h("p", { class: "muted" }, "Under each is a worked key: what a sound investigation does and what it finds."),
      c.variants.map((v) => h("details", { style: "margin-top:6px" }, h("summary", {}, v.label), h("ul", {}, v.key.map((x) => h("li", {}, x))))),
    ),
    codes.length
      ? h(
          "section",
          { class: "panel" },
          h("h2", {}, "Key"),
          h(
            "div",
            { class: "scroll" },
            h(
              "table",
              {},
              h("caption", {}, "True content as received, mg/g (after anything that happened to the lot before sampling). Results read low by the recovery unless the student corrects for it."),
              h("thead", {}, h("tr", {}, [h("th", { scope: "col" }, "Code"), h("th", { scope: "col", class: "l" }, "Situation"), h("th", { scope: "col" }, "Recovery, %"), ...ids.map((id) => h("th", { scope: "col" }, app.soluteName(id)))])),
              h("tbody", {}, codes.map((code) => {
                const t = truthFor(c, code);
                const got = contentAsReceived(c, code, app.catalog.solutes);
                return h("tr", {}, h("th", { scope: "row" }, code), h("td", { class: "l", style: "white-space:normal" }, t.variant.label), h("td", {}, (100 * t.recovery).toFixed(1)), ids.map((id) => h("td", {}, sig(got[id] ?? 0, 4))));
              })),
            ),
          ),
        )
      : null,
    markingPanel(app),
    rubricPanel(),
  );
}
