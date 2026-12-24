// The reasoning record on screen: the prediction written before an injection, the
// notebook entry written after it, and the tables the report and the marking view share.

import { controlOf, hasAfterRun, outcomeOf, reasoningCounts, revisions, VARIABLES, variablesChanged, type Outcome } from "../../lab/reasoning.ts";
import { describeSpec } from "../../lab/samples.ts";
import type { Executed, Lab } from "../../lab/session.ts";
import type { PredictionCheck, Reasoning, RunRecord, Variable } from "../../lab/types.ts";
import type { App } from "../app.ts";
import { field, fixed, h, select } from "../dom.ts";

/** A recorded time as text that reads the same on every machine. */
export function stamp(at: string | null): string {
  return at === null ? "no time recorded" : `${at.slice(0, 10)} ${at.slice(11, 16)} UTC`;
}

export function checkText(app: App, c: PredictionCheck): string {
  if (c.kind === "tR") return `${app.soluteName(c.soluteId)} at ${fixed(c.min, 2)} min`;
  if (c.kind === "rs") return `resolution ${fixed(c.value, 2)} between ${app.soluteName(c.a)} and ${app.soluteName(c.b)}`;
  return `${app.soluteName(c.first)} before ${app.soluteName(c.second)}`;
}

/** How a checkable prediction compared with its run, in a sentence. Empty when there was nothing to check. */
export function outcomeText(app: App, c: PredictionCheck | null, o: Outcome): string {
  if (!c || o.status === "none") return "";
  if (o.status === "unnamed") {
    if (o.missing.length === 0) return "The two peaks overlap too far for a resolution to be measured.";
    return `Not compared yet: ${o.missing.map((id) => app.soluteName(id)).join(" and ")} must each be named on exactly one peak of this run.`;
  }
  if (c.kind === "tR") return `Predicted ${app.soluteName(c.soluteId)} at ${fixed(o.predicted, 2)} min. Observed ${fixed(o.observed, 2)} min, ${fixed(Math.abs(o.difference), 2)} min ${o.difference >= 0 ? "later" : "earlier"} (${fixed(Math.abs(o.percent), 1)}%).`;
  if (c.kind === "rs") return `Predicted resolution ${fixed(o.predicted, 2)} between ${app.soluteName(c.a)} and ${app.soluteName(c.b)}. Observed ${fixed(o.observed, 2)}, ${o.difference >= 0 ? "higher" : "lower"} by ${fixed(Math.abs(o.difference), 2)}.`;
  return `Predicted ${app.soluteName(c.first)} before ${app.soluteName(c.second)}. ${o.agrees ? "Observed in that order." : "Observed in the opposite order."}`;
}

function compoundOptions(app: App): Array<{ value: string; label: string }> {
  const c = app.lab.case;
  return [{ value: "", label: "choose" }, ...[...c.analytes, ...c.extraStandards].map((id) => ({ value: id, label: app.soluteName(id) }))];
}

const variableName = (v: Variable): string => (VARIABLES.find((x) => x.id === v)?.label ?? v).toLowerCase();
const listOf = (vs: readonly Variable[]): string => vs.map(variableName).join("; ");

/** What changed against the first run of an investigation, and whether the rest was held. */
function controlText(variable: Variable, firstId: number, changed: readonly Variable[]): { text: string; clean: boolean } {
  const also = changed.filter((v) => v !== variable);
  if (changed.length === 0) return { text: `Same as run ${firstId} in every setting: a repeat.`, clean: true };
  if (also.length === 0) return { text: `Against run ${firstId}, only ${variableName(variable)} differs. Everything else is held constant.`, clean: true };
  if (!changed.includes(variable)) return { text: `Against run ${firstId}, ${variableName(variable)} has not changed, but this has: ${listOf(also)}.`, clean: false };
  return { text: `Against run ${firstId}, ${variableName(variable)} differs, and so does this: ${listOf(also)}. With more than one thing changed, a difference between the runs cannot be put down to either.`, clean: false };
}

/** Which question the next run is for, and whether it changes one thing only. */
export function investigationBlock(app: App): HTMLElement {
  const s = app.lab.session;
  const d = app.newInvestigation;
  const current = s.investigations.find((x) => x.id === app.investigation) ?? null;
  const choice = select(d.open ? "new" : current ? String(current.id) : "none", [{ value: "none", label: "No named question" }, ...s.investigations.map((x) => ({ value: String(x.id), label: `${x.id}. ${x.question.slice(0, 60)}` })), { value: "new", label: "A new question" }], (v) => {
    d.open = v === "new";
    if (v !== "new") app.investigation = v === "none" ? null : Number(v);
    app.refresh();
  });
  let detail: Array<HTMLElement | null> = [];
  if (d.open) {
    const q = h("textarea", { rows: 2, value: d.question, id: "investigation-question", placeholder: "For example: does a cooler column pull the two closest peaks apart?" });
    q.addEventListener("input", () => { d.question = q.value; });
    detail = [
      field("The question", q),
      field("The one thing you will change", select(d.variable, VARIABLES.map((x) => ({ value: x.id, label: x.label })), (v) => { d.variable = v; })),
      h("button", { type: "button", class: "small", id: "begin-investigation", onClick: () => {
        try {
          app.investigation = app.lab.investigate(d.question, d.variable).id;
          app.newInvestigation = { open: false, question: "", variable: d.variable };
          app.persist();
        } catch (e) {
          app.message = { kind: "bad", text: e instanceof Error ? e.message : String(e) };
        }
        app.refresh();
      } }, "Begin this investigation"),
    ];
  } else if (current) {
    const first = s.runs.find((r) => r.investigation === current.id);
    if (!first) detail = [h("p", { class: "muted", style: "margin:0" }, `Changing: ${variableName(current.variable)}. The next run is the reference that later runs are read against.`)];
    else {
      const next: RunRecord = { ...first, id: -1, method: app.method, spec: app.specFromDraft(), diluentPhi: app.sample.diluentPct / 100 };
      const c = controlText(current.variable, first.id, variablesChanged(first, next));
      detail = [h("p", { class: c.clean ? "note" : "note warn", id: "control-now", style: "margin:0" }, c.text)];
    }
  }
  return h("div", { class: "stack" }, field("Which question is this run for?", choice, current || d.open ? undefined : "Optional. Naming a question, and changing one thing at a time to answer it, is how a method gets built."), detail);
}

/** The prediction for the next injection. Sits above the Inject button. */
export function predictionBlock(app: App): HTMLElement {
  const p = app.prediction;
  const required = app.lab.session.requirePrediction;
  const text = h("textarea", { rows: 3, value: p.text, id: "prediction", placeholder: "What do you expect to change, and why? What result would show you were wrong?" });
  text.addEventListener("input", () => { p.text = text.value; });
  const kinds = [
    { value: "none" as const, label: "None" },
    { value: "tR" as const, label: "Retention time of a compound" },
    { value: "rs" as const, label: "Resolution of a pair" },
    { value: "order" as const, label: "Which of two elutes first" },
  ];
  const opts = compoundOptions(app);
  const pick = (which: "a" | "b"): HTMLSelectElement => select(p[which], opts, (v) => { p[which] = v; app.refresh(); });
  // A retention time of zero is not a prediction, and injecting refuses it; the field refuses it too.
  const value = (max: number, zero: boolean): HTMLInputElement => {
    const el = h("input", { type: "number", value: p.value === null ? "" : String(p.value), min: 0, max, step: "any", inputmode: "decimal" });
    el.addEventListener("change", () => {
      const v = el.value.trim() === "" ? NaN : Number(el.value);
      p.value = Number.isFinite(v) && (zero ? v >= 0 : v > 0) && v <= max ? v : null;
      if (p.value === null) el.value = "";
    });
    return el;
  };
  const detail =
    p.kind === "tR"
      ? [field("Compound", pick("a")), field("Expected retention time, min", value(240, false))]
      : p.kind === "rs"
        ? [field("First compound", pick("a")), field("Second compound", pick("b")), field("Expected resolution", value(100, true))]
        : p.kind === "order"
          ? [field("Elutes first", pick("a")), field("Elutes second", pick("b"))]
          : [];
  return h(
    "div",
    {},
    field("What do you expect to see, and why?", text, required ? "This notebook asks for a prediction before each injection. It is fixed once you inject." : "Fixed once you inject, and printed in your report."),
    h("div", { class: "cols", style: "margin-top:8px" }, field("A prediction to check", select(p.kind, kinds, (v) => { if (v !== p.kind) p.value = null; p.kind = v; app.refresh(); })), detail),
    p.kind !== "none" ? h("p", { class: "muted", style: "margin-top:6px" }, "The comparison is made with the peaks you name in the run, so it appears once those peaks are named.") : null,
  );
}

/** The notebook entry for one run: its prediction, how the run compared, and what the student makes of it. */
export function entryBlock(app: App, ex: Executed): HTMLElement {
  const r = ex.record;
  const q = r.reasoning;
  const o = outcomeOf(app.lab, ex);
  const write = (patch: Parameters<Lab["reason"]>[1], redraw = false): void => {
    app.lab.reason(r.id, patch, new Date().toISOString());
    app.persist();
    if (redraw) app.refresh();
  };
  const GHOST = {
    observation: "Describe what differs, in numbers where you can. For example: nine peaks between 4 and 21 min; peaks 5 and 6 overlap, resolution 0.9. Do not explain it yet.",
    interpretation: "Now the explanation, kept apart from what you saw. For example: the two that overlap probably differ least, so strength alone will not part them.",
    reason: "What is the next experiment, and why that one? For example: a shallower gradient gives that pair more time.",
    establishes: "For example: nine compounds absorb at this wavelength under this method, and the last pair is not resolved.",
    unsupported: "For example: which peak is which. A matching retention time is not proof of identity.",
    miss: "For example: I assumed the column volume from the label and it is larger.",
  } as const;
  const area = (key: "observation" | "interpretation" | "reason" | "establishes" | "unsupported" | "miss", rows: number): HTMLTextAreaElement => {
    const el = h("textarea", { rows, value: q[key], id: `entry-${key}-${r.id}`, placeholder: GHOST[key] });
    el.addEventListener("change", () => write({ [key]: el.value }));
    return el;
  };
  const decisions = [
    { value: "" as const, label: "Not decided" },
    { value: "change" as const, label: "Change the method" },
    { value: "retain" as const, label: "Keep the method" },
  ];
  const missed = o.status === "compared" && !o.agrees;
  const inv = app.lab.session.investigations.find((x) => x.id === r.investigation);
  const control = controlOf(app.lab.session, r);
  const held = inv && control?.against ? controlText(inv.variable, control.against.id, control.changed) : null;
  const head = [
    h("h3", {}, `Notebook entry, run ${r.id}`),
    h("p", { class: "muted" }, `Injected ${stamp(r.at)}.`),
    inv ? h("p", {}, h("strong", {}, `Investigation ${inv.id}. `), inv.question, control && !control.against ? " This run is its reference." : "") : null,
    held ? h("p", { class: held.clean ? "note" : "note warn", id: `control-${r.id}` }, held.text) : null,
    h("p", {}, h("strong", {}, "Prediction. "), q.prediction !== "" ? q.prediction : "None was written for this injection."),
    q.check ? h("p", { class: missed ? "note warn" : "note", id: `outcome-${r.id}` }, outcomeText(app, q.check, o)) : null,
  ];
  // A saved entry reads as prose. It opens for writing when new, when asked, and when a missed prediction still wants an account.
  const writing = app.editingEntry === r.id || !hasAfterRun(q);
  if (!writing) {
    const line = (label: string, text: string): HTMLElement | null => (text !== "" ? h("p", {}, h("strong", {}, `${label}. `), text) : null);
    return h(
      "div",
      { style: "margin-top:14px" },
      head,
      h(
        "div",
        { class: "entry" },
        line("Why it differed", q.miss),
        line("Observation", q.observation),
        line("Interpretation", q.interpretation),
        line("Next step", q.decision === "change" ? `Change the method. ${q.reason}` : q.decision === "retain" ? `Keep the method. ${q.reason}` : q.reason),
        line("Establishes", q.establishes),
        line("Not supported", q.unsupported),
      ),
      missed && q.miss === "" ? h("p", { class: "muted" }, "The prediction differed from the run and no account of why has been written.") : null,
      h("button", { type: "button", class: "small", id: `edit-entry-${r.id}`, style: "margin-top:6px", onClick: () => { app.editingEntry = r.id; app.refresh(); } }, "Edit this entry"),
    );
  }
  return h(
    "div",
    { style: "margin-top:14px" },
    head,
    missed ? h("div", { style: "margin-bottom:8px" }, field("Why did the run differ from your prediction?", area("miss", 3), "A miss you can explain is worth more than a hit you cannot.")) : null,
    h(
      "div",
      { class: "grid2" },
      field("Observation: what does the chromatogram show?", area("observation", 3)),
      field("Interpretation: what do you take it to mean?", area("interpretation", 3)),
    ),
    h(
      "div",
      { class: "grid2", style: "margin-top:8px" },
      field("Next step", select(q.decision, decisions, (v) => write({ decision: v }))),
      field("Reason for that step", area("reason", 2)),
    ),
    h(
      "div",
      { class: "grid2", style: "margin-top:8px" },
      field("What this result can establish", area("establishes", 2)),
      field("What this result does not support", area("unsupported", 2), "A claim someone might make from this run that the run cannot carry."),
    ),
    h("div", { class: "row", style: "margin-top:8px" }, h("button", { type: "button", class: "small", id: `save-entry-${r.id}`, onClick: () => { app.editingEntry = null; app.refresh(); } }, "Save entry"), h("small", { class: "muted" }, "Entries are kept as you type. Saving folds this one away so the notebook reads as a record.")),
  );
}

function reasoningCell(app: App, q: Reasoning, o: Outcome): HTMLElement {
  const part = (label: string, text: string): HTMLElement | null => (text !== "" ? h("p", { style: "margin:0 0 4px" }, h("strong", {}, `${label}. `), text) : null);
  return h(
    "td",
    { class: "l", style: "white-space:normal;min-width:260px" },
    part("Prediction", q.prediction),
    part("Check", outcomeText(app, q.check, o)),
    part("Why it differed", q.miss),
    part("Observation", q.observation),
    part("Interpretation", q.interpretation),
    part("Establishes", q.establishes),
    part("Next step", q.decision === "change" ? `change the method${q.reason !== "" ? `: ${q.reason}` : ""}` : q.decision === "retain" ? `keep the method${q.reason !== "" ? `: ${q.reason}` : ""}` : q.reason),
    part("Not supported", q.unsupported),
  );
}

/** Every run that carries any reasoning, in order. Null when none does. */
export function reasoningTable(app: App, lab: Lab): HTMLElement | null {
  const rows = lab.session.runs.filter((r) => r.reasoning.prediction !== "" || r.reasoning.check !== null || hasAfterRun(r.reasoning));
  const invOf = (r: RunRecord): string => (r.investigation === null ? "" : `Investigation ${r.investigation}. `);
  if (rows.length === 0) return null;
  return h(
    "div",
    { class: "scroll" },
    h(
      "table",
      {},
      h("caption", {}, "Reasoning record"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Run"), h("th", { scope: "col", class: "l" }, "Injected"), h("th", { scope: "col", class: "l" }, "Sample"), h("th", { scope: "col", class: "l" }, "Reasoning"))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("th", { scope: "row" }, String(r.id)), h("td", { class: "l" }, stamp(r.at)), h("td", { class: "l", style: "white-space:normal" }, invOf(r), describeSpec(r.spec, lab.catalog.solutes)), reasoningCell(app, r.reasoning, outcomeOf(lab, lab.execute(r)))))),
    ),
  );
}

/** Each change of method, with the reason given on the run before it. Null when the method never changed. */
export function revisionTable(lab: Lab): HTMLElement | null {
  const list = revisions(lab.session);
  if (list.length === 0) return null;
  return h(
    "div",
    { class: "scroll" },
    h(
      "table",
      {},
      h("caption", {}, "Revisions of the method"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "From run"), h("th", { scope: "col" }, "To run"), h("th", { scope: "col", class: "l" }, "What changed"), h("th", { scope: "col", class: "l" }, "Reason recorded before the change"))),
      h("tbody", {}, list.map((v) => h("tr", {}, h("th", { scope: "row" }, String(v.from.id)), h("td", {}, String(v.run.id)), h("td", { class: "l", style: "white-space:normal" }, v.changes.join("; ")), h("td", { class: "l", style: "white-space:normal" }, v.from.reasoning.decision === "change" && v.from.reasoning.reason !== "" ? v.from.reasoning.reason : "none recorded")))),
    ),
  );
}

/** One sentence of totals over the reasoning record. */
export function reasoningSummary(lab: Lab): string {
  const c = reasoningCounts(lab);
  const parts = [
    `${c.predicted} of ${c.runs} injections carry a prediction`,
    `${c.compared} checked against the run (${c.agreed} agreed, ${c.missed} differed, ${c.missExplained} of those explained)`,
    `${c.observed} observations`,
    `${c.decided} decisions (${c.changes} to change, ${c.retains} to keep)`,
    `${c.revisions} revisions of the method, ${c.revisionsReasoned} with a reason recorded beforehand`,
  ];
  return `${parts.join("; ")}.`;
}

/** Each investigation: its question, what was varied, and whether the runs kept to changing that alone. Null when there are none. */
export function investigationTable(lab: Lab): HTMLElement | null {
  const s = lab.session;
  if (s.investigations.length === 0) return null;
  return h(
    "div",
    { class: "scroll" },
    h(
      "table",
      {},
      h("caption", {}, "Investigations"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "No."), h("th", { scope: "col", class: "l" }, "Question"), h("th", { scope: "col", class: "l" }, "Varied"), h("th", { scope: "col", class: "l" }, "Runs"), h("th", { scope: "col", class: "l" }, "Held constant"))),
      h("tbody", {}, s.investigations.map((inv) => {
        const runs = s.runs.filter((r) => r.investigation === inv.id);
        const loose = runs.filter((r) => (controlOf(s, r)?.alsoChanged.length ?? 0) > 0);
        return h("tr", {}, h("th", { scope: "row" }, String(inv.id)), h("td", { class: "l", style: "white-space:normal" }, inv.question), h("td", { class: "l" }, variableName(inv.variable)), h("td", { class: "l" }, runs.length ? runs.map((r) => r.id).join(", ") : "none yet"), h("td", { class: "l", style: "white-space:normal" }, runs.length < 2 ? "needs a second run" : loose.length === 0 ? "yes, in every run" : `no: run ${loose.map((r) => `${r.id} also changed ${listOf(controlOf(s, r)!.alsoChanged)}`).join("; run ")}`));
      })),
    ),
  );
}
