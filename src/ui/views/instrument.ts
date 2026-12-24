import { pressureBar } from "../../engine/efficiency.ts";
import { programPhi } from "../../engine/gradient.ts";
import { maxPressure, methodFaults } from "../../engine/simulate.ts";
import { BUFFERS, buffers, METHOD_LIMITS } from "../../engine/tunables.ts";
import type { Method } from "../../engine/types.ts";
import { peakPurity, PURITY_LIMIT, SPECTRUM_GRID } from "../../lab/analysis.ts";
import { describeSpec } from "../../lab/samples.ts";
import type { Executed } from "../../lab/session.ts";
import type { StressAgent } from "../../lab/types.ts";
import { entryBlock, investigationBlock, predictionBlock } from "./reasoning.ts";
import type { App } from "../app.ts";
import { Chart, type Series } from "../chart.ts";
import { field, fixed, h, numberInput, select, sig } from "../dom.ts";
import { chips, term } from "../glossary.ts";
import { Bench, type ButtonId, type KnobId, type ModuleId, type Readout } from "../three/bench.ts";

export function methodSummary(app: App, m: Method): string {
  const col = app.catalog.columns.get(m.columnId);
  const prog = m.program.length === 1 || m.program.every((p) => p.phi === m.program[0]!.phi) ? `${Math.round(m.program[0]!.phi * 100)}% B isocratic` : m.program.map((p) => `${Math.round(p.phi * 1000) / 10}% at ${p.t}`).join(", ");
  const det = m.detector.kind === "uv" ? `UV ${m.detector.nm} nm` : `MS ${m.detector.polarity === "pos" ? "positive" : "negative"} ion m/z ${m.detector.mz}`;
  return `${col?.name ?? m.columnId}; ${m.modifier === "MeCN" ? "acetonitrile" : "methanol"}; pH ${m.pH}${m.buffer && BUFFERS[m.buffer] ? ` ${BUFFERS[m.buffer]!.short.toLowerCase()}` : ""}; ${m.tempC} °C; ${m.flowMlMin} mL/min; ${prog}; ${m.injUl} µL; ${det}`;
}

/** The textbook estimate a chromatographer makes from the tube dimensions (about two thirds of the empty volume). */
export function estimatedColumnVolumeMl(col: { lengthMm: number; idMm: number }): number {
  return 0.65 * Math.PI * (col.idMm / 20) ** 2 * (col.lengthMm / 10);
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Limits of the settings that are both a field in the form and a knob on the drawing. One table, so the two agree. */
const SET = { flow: [0.01, 10], inj: [0.1, 100], tempC: [5, 100], nm: [200, 400], mz: [50, 1500] } as const;
const snap = (v: number, step: number): number => Number((Math.round(v / step) * step).toFixed(6));

type Kid = Parameters<typeof h>[2];

/** One module's settings: a heading that says what is set now, the levers most used, and the rest one step away. */
function group(app: App, key: string, title: string, now: string, body: Kid, more?: { label: string; body: Kid }): HTMLElement {
  const fold = (k: string, cls: string, summary: Kid, inner: Kid): HTMLDetailsElement => {
    const d = h("details", { class: cls, "data-key": k, id: `group-${k}`, open: app.allSettings || app.openGroups.has(k) }, h("summary", {}, summary), inner);
    d.addEventListener("toggle", () => {
      if (app.allSettings) return;
      if (d.open) app.openGroups.add(k);
      else app.openGroups.delete(k);
    });
    return d;
  };
  return fold(key, `group${app.litGroup === key ? " lit" : ""}`, [title, h("small", {}, now)], h("div", { class: "body" }, body, more ? fold(`${key}-more`, "more", more.label, h("div", { class: "stack" }, more.body)) : null));
}

const pctOf = (phi: number): number => Math.round(phi * 1000) / 10;

/** Start of the programme, % B. An isocratic method stays isocratic: every step follows. */
function setStart(m: Method, pct: number): void {
  const phi = clamp(pct, 0, 100) / 100;
  const first = m.program[0]!;
  if (m.program.every((p) => p.phi === first.phi)) for (const p of m.program) p.phi = phi;
  else first.phi = phi;
}

/** End of the programme, % B. Moving it away from the start makes a gradient of an isocratic method. */
function setEnd(m: Method, pct: number): void {
  const first = m.program[0]!;
  if (m.program.length === 1) m.program.push({ t: first.t + 10, phi: first.phi });
  m.program[m.program.length - 1]!.phi = clamp(pct, 0, 100) / 100;
}

function rail(app: App): HTMLElement {
  const m = app.method;
  const d = app.sample;
  const c = app.lab.case;
  const inst = app.lab.instrument;
  const col = app.lab.column(m.columnId);
  const det = m.detector;
  const first = m.program[0]!;
  const last = m.program[m.program.length - 1]!;
  const gradient = m.program.some((p) => p.phi !== first.phi);
  const standards = [...c.analytes, ...c.extraStandards];

  // Sample.
  const kinds = [
    { value: "standard" as const, label: "Reference standard" },
    { value: "unknown" as const, label: "Sample (the product)" },
    { value: "blank" as const, label: "Blank" },
  ];
  const concTable = (target: Record<string, number>, ids: string[], caption: string): HTMLElement =>
    h(
      "div",
      { class: "scroll" },
      h(
        "table",
        {},
        h("caption", {}, caption),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Compound"), h("th", { scope: "col" }, "µg/mL"))),
        h(
          "tbody",
          {},
          ids.map((id) => {
            const el = numberInput(target[id] ?? 0, { min: 0, step: 1, onChange: (v) => { target[id] = Math.max(0, v); app.refresh(); } });
            el.setAttribute("aria-label", `${app.soluteName(id)} concentration, µg/mL`);
            el.id = `${caption.slice(0, 3)}-${id}`;
            return h("tr", {}, h("th", { scope: "row" }, app.catalog.solutes.get(id)?.name ?? id), h("td", {}, el));
          }),
        ),
      ),
    );
  const prep = field("Preparation number", numberInput(d.prep, { min: 1, step: 1, onChange: (v) => { d.prep = Math.max(1, Math.round(v)); app.refresh(); } }), "A new number is a fresh weighing.");
  const diluent = field("Diluent, % organic", numberInput(d.diluentPct, { min: 0, max: 100, step: 5, onChange: (v) => { d.diluentPct = Math.min(100, Math.max(0, v)); app.refresh(); } }), "The solvent the vial is made up in.");
  const samplePrimary: Kid[] = [field("What to inject", select(d.kind, kinds, (v) => { d.kind = v; app.refresh(); }))];
  const sampleMore: Kid[] = [];
  if (d.kind === "standard") {
    const all = numberInput(NaN, { min: 0, step: 1, onChange: (v) => { for (const id of standards) if ((d.levels[id] ?? 0) > 0 || c.analytes.includes(id)) d.levels[id] = Math.max(0, v); app.refresh(); } });
    all.placeholder = "value";
    // One compound alone is how a peak gets its name, so it is a choice here and not a table to fill in.
    const present = standards.filter((id) => (d.levels[id] ?? 0) > 0);
    const isMix = present.length === c.analytes.length && c.analytes.every((id) => present.includes(id));
    const level = Math.max(0, ...present.map((id) => d.levels[id] ?? 0)) || 50;
    const which = select(isMix ? "mix" : present.length === 1 ? present[0]! : "custom", [{ value: "mix", label: "All the analytes together" }, ...standards.map((id) => ({ value: id, label: `Only ${app.catalog.solutes.get(id)?.name ?? id}` })), ...(isMix || present.length === 1 ? [] : [{ value: "custom", label: "A mixture set by hand" }])], (v) => {
      if (v === "custom") return;
      for (const id of standards) d.levels[id] = v === "mix" ? (c.analytes.includes(id) ? level : 0) : id === v ? level : 0;
      app.refresh();
    });
    samplePrimary.push(field("Standard contains", which, "A single compound shows which peak is that compound."), field("Set every listed analyte to, µg/mL", all, "Zero leaves a compound out."));
    sampleMore.push(concTable(d.levels, standards, "Standard solution"), h("div", { class: "cols" }, prep, diluent));
  } else if (d.kind === "unknown") {
    sampleMore.push(
      h(
        "div",
        { class: "cols" },
        prep,
        field("Sample weighed, mg", numberInput(d.mg, { min: 1, step: 1, onChange: (v) => { d.mg = Math.max(1, v); app.refresh(); } })),
        field("Extract volume, mL", numberInput(d.ml, { min: 1, step: 1, onChange: (v) => { d.ml = Math.max(1, v); app.refresh(); } })),
        field("Further dilution, 1 to", numberInput(d.dilution, { min: 1, step: 1, onChange: (v) => { d.dilution = Math.max(1, v); app.refresh(); } })),
        diluent,
      ),
      h("details", { open: Object.values(d.spike).some((v) => v > 0) }, h("summary", {}, "Spike with reference material (for recovery)"), concTable(d.spike, c.analytes, "Added before extraction, as µg/mL in the vial")),
    );
  } else sampleMore.push(h("div", { class: "cols" }, diluent));
  if (d.kind !== "blank") {
    const agents: Array<{ value: StressAgent; label: string }> = [
      { value: "heat", label: "Heat" },
      { value: "acid", label: "Acid, 0.1 M HCl" },
      { value: "base", label: "Base, 0.1 M NaOH" },
      { value: "peroxide", label: "Oxidation, 3% H2O2" },
      { value: "light", label: "Light" },
    ];
    const on = h("input", { type: "checkbox", checked: d.stressOn });
    on.addEventListener("change", () => { d.stressOn = on.checked; app.refresh(); });
    sampleMore.push(
      h(
        "details",
        { open: d.stressOn },
        h("summary", {}, "Stress the solution first (forced degradation)"),
        h("div", { class: "check" }, on, h("label", { for: (on.id = "stress-on") }, "Apply stress before injecting")),
        h(
          "div",
          { class: "cols" },
          field("Condition", select(d.stress.agent, agents, (v) => { d.stress.agent = v; app.refresh(); })),
          field("Time, h", numberInput(d.stress.hours, { min: 0, max: 720, step: 0.5, onChange: (v) => { d.stress.hours = v; app.refresh(); } })),
          field("Temperature, °C", numberInput(d.stress.tempC, { min: 4, max: 150, step: 1, onChange: (v) => { d.stress.tempC = v; app.refresh(); } })),
        ),
      ),
    );
  }

  // Pump.
  const rows = m.program.map((p, i) =>
    h(
      "tr",
      {},
      h("th", { scope: "row" }, String(i + 1)),
      h("td", {}, (() => { const el = numberInput(p.t, { min: 0, max: 240, step: 0.1, onChange: (v) => { p.t = v; app.refresh(); } }); el.setAttribute("aria-label", `Step ${i + 1} time, min`); el.id = `prog-t-${i}`; return el; })()),
      h("td", {}, (() => { const el = numberInput(pctOf(p.phi), { min: 0, max: 100, step: 0.5, onChange: (v) => { p.phi = Math.min(100, Math.max(0, v)) / 100; app.refresh(); } }); el.setAttribute("aria-label", `Step ${i + 1} percent B`); el.id = `prog-b-${i}`; return el; })()),
      h("td", {}, m.program.length > 1 ? h("button", { type: "button", class: "small", "aria-label": `Remove step ${i + 1}`, onClick: () => { m.program.splice(i, 1); app.refresh(); } }, "Remove") : null),
    ),
  );
  const gradTime = numberInput(gradient || m.program.length > 1 ? last.t - first.t : NaN, { min: 0.5, max: 240, step: 0.5, onChange: (v) => { if (m.program.length > 1) { last.t = Math.max((m.program[m.program.length - 2]?.t ?? 0) + 0.5, first.t + v); app.refresh(); } } });
  if (m.program.length === 1) gradTime.disabled = true;
  const pumpPrimary: Kid = [
    h(
      "div",
      { class: "cols" },
      field("Flow, mL/min", numberInput(m.flowMlMin, { min: SET.flow[0], max: SET.flow[1], step: 0.05, onChange: (v) => { m.flowMlMin = v; app.refresh(); } })),
      field("Starts at, % B", numberInput(pctOf(first.phi), { min: 0, max: 100, step: 1, onChange: (v) => { setStart(m, v); app.refresh(); } })),
      field("Ends at, % B", numberInput(pctOf(last.phi), { min: 0, max: 100, step: 1, onChange: (v) => { setEnd(m, v); app.refresh(); } })),
      field("Gradient time, min", gradTime, m.program.length === 1 ? "Set a different end to make a gradient." : undefined),
      field("Run time, min", numberInput(m.runTimeMin, { min: 0.5, max: 240, step: 0.5, onChange: (v) => { m.runTimeMin = v; app.refresh(); } })),
    ),
    m.program.length > 2 ? h("p", { class: "muted" }, `The programme has ${m.program.length} steps. Start and end are its first and last; the table under More has them all.`) : null,
    gradient && m.runTimeMin < last.t ? h("p", { class: "note warn" }, `The run stops at ${m.runTimeMin} min, before the gradient ends at ${last.t} min.`) : null,
  ];
  const pumpMore: Kid = [
    h("p", { class: "muted" }, "Time at the pump, and % B at that time. One row means isocratic. The last value holds to the end of the run."),
    h("div", { class: "scroll" }, h("table", {}, h("caption", {}, "Gradient table"), h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Step"), h("th", { scope: "col" }, "Time, min"), h("th", { scope: "col" }, "% B"), h("th", { scope: "col" }, h("span", { class: "sr" }, "Remove")))), h("tbody", {}, rows))),
    h(
      "div",
      { class: "row" },
      h("button", { type: "button", class: "small", disabled: m.program.length >= METHOD_LIMITS.steps, onClick: () => { const end = m.program[m.program.length - 1]!; m.program.push({ t: Math.min(240, end.t + 5), phi: end.phi }); app.refresh(); } }, "Add step"),
      h("button", { type: "button", class: "small", onClick: () => { m.program.sort((x, y) => x.t - y.t); app.refresh(); } }, "Sort by time"),
    ),
  ];

  // Detector.
  const detPrimary: Kid = h(
    "div",
    { class: "cols" },
    det.kind === "uv" ? field("Wavelength, nm", numberInput(det.nm, { min: SET.nm[0], max: SET.nm[1], step: 1, onChange: (v) => { det.nm = clamp(v, SET.nm[0], SET.nm[1]); app.refresh(); } })) : null,
    det.kind === "ms" ? field("Selected ion, m/z", numberInput(det.mz, { min: SET.mz[0], max: SET.mz[1], step: 0.1, onChange: (v) => { det.mz = v; app.refresh(); } }), "Window is plus or minus 0.5.") : null,
    det.kind === "ms" ? field("Polarity", select(det.polarity, [{ value: "pos", label: "Positive, [M+H]+" }, { value: "neg", label: "Negative, [M-H]-" }], (v) => { det.polarity = v; app.refresh(); })) : null,
  );
  const detMore: Kid = h(
    "div",
    { class: "cols" },
    field(
      "Type",
      select(det.kind, [{ value: "uv", label: "UV diode array" }, { value: "ms", label: "Single quadrupole MS" }], (v) => {
        m.detector = v === "uv" ? { kind: "uv", nm: 280, rateHz: det.rateHz } : { kind: "ms", mz: 300, polarity: "pos", rateHz: Math.min(det.rateHz, 5) };
        app.refresh();
      }),
    ),
    field("Data rate, Hz", select(String(det.rateHz), ["1", "2", "5", "10", "20", "40"].map((x) => ({ value: x, label: x })), (v) => { det.rateHz = Number(v); app.refresh(); })),
  );

  // Column oven and solvents.
  const columns = c.columns.map((id) => {
    const k = app.lab.column(id);
    return { value: id, label: `${k.name}, ${k.lengthMm} x ${k.idMm} mm, ${k.particleUm} um` };
  });
  const b = BUFFERS[m.buffer ?? ""];
  const holds = !b || buffers(b, m.pH);

  const faults = methodFaults(m, inst, col);
  const p = faults.length === 0 || faults.every((f) => f.startsWith("Pressure")) ? maxPressure(m, col) : NaN;
  const limit = Math.min(inst.pMaxBar, col.pMaxBar);
  const limitedBy = col.pMaxBar < inst.pMaxBar ? `this column, which is rated to ${col.pMaxBar} bar (the pump could reach ${inst.pMaxBar})` : col.pMaxBar > inst.pMaxBar ? `the pump (this column is rated to ${col.pMaxBar})` : "the pump and the column alike";
  const every = h("input", { type: "checkbox", checked: app.allSettings, id: "all-settings" });
  every.addEventListener("change", () => { app.setAllSettings(every.checked); app.refresh(); });

  return h(
    "section",
    { class: "panel rail", "aria-label": "Instrument and settings" },
    h("h2", { class: "sr" }, "Instrument and settings"),
    benchBlock(app),
    h(
      "div",
      { class: "rail-scroll" },
    group(app, "sample", "Sample", describeSpec(app.specFromDraft(), app.catalog.solutes), samplePrimary, { label: d.kind === "standard" ? "Each compound, preparation, diluent, stress" : d.kind === "unknown" ? "Weighing, dilution, spiking, stress" : "Diluent", body: sampleMore }),
    group(app, "pump", "Pump", `${m.flowMlMin} mL/min, ${gradient ? `${pctOf(first.phi)} to ${pctOf(last.phi)}% B in ${Number((last.t - first.t).toFixed(2))} min` : `${pctOf(first.phi)}% B, isocratic`}`, pumpPrimary, { label: "Full gradient table", body: pumpMore }),
    group(app, "detector", "Detector", det.kind === "uv" ? `UV ${det.nm} nm` : `MS ${det.polarity === "pos" ? "positive" : "negative"} m/z ${det.mz}`, detPrimary, { label: "Detector type and data rate", body: detMore }),
    group(
      app,
      "oven",
      "Column oven",
      `${col.name}, ${m.tempC} °C`,
      h(
        "div",
        { class: "cols" },
        field("Column", select(m.columnId, columns, (v) => { m.columnId = v; app.refresh(); })),
        field("Column temperature, °C", numberInput(m.tempC, { min: SET.tempC[0], max: SET.tempC[1], step: 1, onChange: (v) => { m.tempC = v; app.refresh(); } })),
      ),
    ),
    group(
      app,
      "solvents",
      "Solvents",
      `A ${b ? b.short.toLowerCase() : "acidified water"} pH ${m.pH}, B ${m.modifier === "MeCN" ? "acetonitrile" : "methanol"}`,
      [
        h(
          "div",
          { class: "cols" },
          field("Solvent A pH", numberInput(m.pH, { min: c.pH.min, max: c.pH.max, step: c.pH.step, onChange: (v) => { m.pH = Math.min(c.pH.max, Math.max(c.pH.min, v)); app.refresh(); } }), c.pH.note),
          field("Solvent A buffer", select(m.buffer ?? c.buffers[0]!, c.buffers.map((id) => ({ value: id, label: BUFFERS[id]?.name ?? id })), (v) => { m.buffer = v; app.refresh(); }), b ? `Buffers pH ${b.ranges.map(([lo, hi]) => `${lo} to ${hi}`).join(" and ")}. ${b.volatile ? "Volatile: suits the mass detector." : "Not volatile: UV detector only."}` : undefined),
          field("Solvent B", select(m.modifier, c.modifiers.map((x) => ({ value: x, label: x === "MeCN" ? "Acetonitrile" : "Methanol" })), (v) => { m.modifier = v; app.refresh(); })),
        ),
      ],
    ),
    group(
      app,
      "sampler",
      "Autosampler",
      `${m.injUl} µL${d.replicates > 1 ? `, ${d.replicates} injections` : ""}`,
      h(
        "div",
        { class: "cols" },
        field("Injection, µL", numberInput(m.injUl, { min: SET.inj[0], max: SET.inj[1], step: 0.5, onChange: (v) => { m.injUl = v; app.refresh(); } })),
        field("Replicate injections", numberInput(d.replicates, { min: 1, max: 10, step: 1, onChange: (v) => { d.replicates = Math.min(10, Math.max(1, Math.round(v))); app.refresh(); } })),
      ),
    ),
    group(app, "prediction", "Before you inject", app.prediction.text.trim() !== "" ? "prediction written" : app.lab.session.requirePrediction ? "a prediction is needed" : "write what you expect", [investigationBlock(app), predictionBlock(app)]),
    h(
      "p",
      { class: faults.length ? "note bad" : "note", id: "method-status" },
      faults.length
        ? faults.join(" ")
        : [`Pressure about ${fixed(p, 0)} of ${limit} bar. The `, term("pressure", "limit"), ` is set by ${limitedBy}. Column volume about ${fixed(estimatedColumnVolumeMl(col), 2)} mL by the usual estimate from its dimensions; inject an `, term("marker", "unretained marker"), " to measure it."],
    ),
    !holds && b ? h("p", { class: "note warn" }, `pH ${m.pH} is outside the range where ${b.name.toLowerCase()} buffers. The pH at the column will not be well controlled.`) : null,
    h("div", { class: "row" }, h("div", { class: "check" }, every, h("label", { for: "all-settings" }, "Show every setting")), h("button", { type: "button", class: "small", onClick: () => { app.method = structuredClone(c.defaultMethod); app.refresh(); } }, "Reset to starting method")),
    ),
    h(
      "div",
      { class: "inject-bar" },
      h("button", { type: "button", class: "primary", id: "inject", onClick: () => { app.inject(); app.refresh(); } }, d.replicates > 1 ? `Inject ${d.replicates} times` : "Inject"),
      app.message ? h("p", { class: `note ${app.message.kind === "bad" ? "bad" : ""}`, style: "margin:0" }, app.message.text) : null,
    ),
  );
}

function labelOptions(app: App): Array<{ value: string; label: string }> {
  const c = app.lab.case;
  return [
    { value: "", label: "not named" },
    ...[...c.analytes, ...c.extraStandards].map((id) => ({ value: id, label: app.soluteName(id) })),
    ...["a", "b", "c", "d", "e"].map((x) => ({ value: `unk${x}`, label: `Unknown ${x.toUpperCase()}` })),
  ];
}

function resultPanel(app: App): HTMLElement {
  const runs = app.lab.session.runs;
  if (runs.length === 0)
    return h(
      "section",
      { class: "panel" },
      h("h2", {}, "Chromatogram"),
      h("p", { class: "muted" }, "No injections yet. Set a method and a sample, then inject."),
      h("p", {}, "The ", term("chromatogram"), " will be drawn here and stays in view while you change settings. A good first injection is the reference standard with the method as it stands."),
      chips(["standard", "gradient", "percentB", "flow", "wavelength", "blank"]),
    );
  const ex = app.lab.run(app.selectedRun ?? runs[runs.length - 1]!.id) ?? app.lab.execute(runs[runs.length - 1]!);
  const over = app.overlayRun !== null && app.overlayRun !== ex.record.id ? app.lab.run(app.overlayRun) : undefined;
  const { result, integration } = ex;
  const unit = result.unit;
  const chart = new Chart(320);
  const series: Series[] = [{ label: `Run ${ex.record.id}`, x: result.time, y: result.signal }];
  if (over) series.push({ label: `Run ${over.record.id}`, x: over.result.time, y: over.result.signal });
  chart.set({
    series: [...series, { label: "baseline", x: result.time, y: integration.baseline, muted: true }],
    xLabel: "Time, min",
    yLabel: `Response, ${unit}`,
    markers: integration.peaks.map((p) => ({ x: p.tR, y: p.height + p.baseline, text: ex.names.has(p.n) ? `${p.n} ${app.soluteName(ex.names.get(p.n)!)}` : String(p.n) })),
    drops: integration.peaks.flatMap((p) => {
      if (p.endKind !== "valley") return [];
      // The sample the boundary falls on, counted from the first point of the trace.
      const i = Math.round((p.tEnd - result.time[0]!) / (result.time[1]! - result.time[0]!));
      return [{ x: p.tEnd, y0: integration.baseline[i] ?? 0, y1: result.signal[i] ?? 0 }];
    }),
    onPick: (x) => {
      // A click on a peak selects it: its row is marked and its spectrum opens.
      const hit = integration.peaks.find((p) => x >= p.tStart && x <= p.tEnd);
      if (!hit) return;
      app.selectedPeak = hit.n;
      app.refresh();
    },
    summary: `Chromatogram of run ${ex.record.id}: ${integration.peaks.length} integrated peaks between ${fixed(integration.peaks[0]?.tR ?? 0, 2)} and ${fixed(integration.peaks[integration.peaks.length - 1]?.tR ?? 0, 2)} min. The peak table below lists them.`,
  });

  const opts = labelOptions(app);
  const peakRows = integration.peaks.map((p) => {
    const sel = select(ex.names.get(p.n) ?? "", opts, (v) => { app.lab.label(ex.record.id, p.tR, v); app.persist(); app.refresh(); });
    sel.setAttribute("aria-label", `Name for peak ${p.n}`);
    sel.id = `name-${ex.record.id}-${p.n}`;
    const pick = h("button", { type: "button", class: "small", "aria-pressed": String(app.selectedPeak === p.n), onClick: () => { app.selectedPeak = app.selectedPeak === p.n ? null : p.n; app.refresh(); } }, String(p.n));
    pick.setAttribute("aria-label", `Show spectrum for peak ${p.n}`);
    pick.id = `pick-${ex.record.id}-${p.n}`;
    return h(
      "tr",
      { class: app.selectedPeak === p.n ? "selected" : "" },
      h("th", { scope: "row" }, pick),
      h("td", { class: "l" }, sel),
      h("td", {}, fixed(p.tR, 3)),
      h("td", {}, sig(p.area, 4)),
      h("td", {}, sig(p.height, 4)),
      h("td", {}, fixed(p.areaPct, 1)),
      h("td", {}, fixed(p.wHalf, 3)),
      h("td", {}, fixed(p.resolution, 2)),
      h("td", {}, fixed(p.symmetry, 2)),
      h("td", {}, Number.isFinite(p.plates) ? String(Math.round(p.plates)) : "n/a"),
      h("td", {}, sig(p.sn, 3)),
      h("td", { class: "l" }, p.truncated ? h("span", { class: "fail" }, "cut off by the run") : p.startKind === "valley" || p.endKind === "valley" ? "valley" : "baseline"),
    );
  });

  const runRows = [...runs].reverse().map((r) => {
    const view = h("button", { type: "button", class: "small", "aria-pressed": String(r.id === ex.record.id), onClick: () => { app.selectedRun = r.id; app.selectedPeak = null; app.refresh(); } }, "View");
    view.id = `view-${r.id}`;
    view.setAttribute("aria-label", `View run ${r.id}`);
    const ov = h("button", { type: "button", class: "small", "aria-pressed": String(r.id === app.overlayRun), onClick: () => { app.overlayRun = app.overlayRun === r.id ? null : r.id; app.refresh(); } }, "Overlay");
    ov.id = `overlay-${r.id}`;
    ov.setAttribute("aria-label", `Overlay run ${r.id}`);
    const load = h("button", { type: "button", class: "small", onClick: () => { app.method = structuredClone(r.method); app.refresh(); } }, "Load method");
    load.id = `load-${r.id}`;
    load.setAttribute("aria-label", `Load method of run ${r.id}`);
    return h("tr", { class: r.id === ex.record.id ? "selected" : "" }, h("th", { scope: "row" }, String(r.id)), h("td", { class: "l wrap" }, describeSpec(r.spec, app.catalog.solutes)), h("td", { class: "l wrap" }, methodSummary(app, r.method)), h("td", {}, h("div", { class: "row", style: "flex-wrap:nowrap;justify-content:flex-end" }, view, ov, load)));
  });

  const integ = app.analysis.integration;
  const minSn = numberInput(integ.minSignalToNoise, { min: 2, max: 1000, step: 1, onChange: (v) => { integ.minSignalToNoise = v; app.analysisChanged(true); } });
  const from = numberInput(integ.tStart, { min: 0, max: 240, step: 0.1, onChange: (v) => { integ.tStart = v; app.analysisChanged(true); } });

  return h(
    "section",
    { class: "panel" },
    h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" }, h("h2", { id: "chromatogram" }, `Chromatogram, run ${ex.record.id}`), h("small", { class: "muted" }, term("simulated", "Simulated"))),
    h("p", { class: "muted" }, `${describeSpec(ex.record.spec, app.catalog.solutes)}. ${methodSummary(app, ex.record.method)}.`),
    result.warnings.length ? h("p", { class: "note warn" }, result.warnings.join(" ")) : null,
    chart.el,
    over ? h("div", { class: "legend" }, h("span", {}, h("i", { style: "border-color:var(--series-1)" }), `Run ${ex.record.id} (solid)`), h("span", {}, h("i", { style: "border-color:var(--series-2);border-top-style:dashed" }), `Run ${over.record.id} (dashed)`)) : null,
    h("div", { class: "cols", style: "margin:10px 0" }, field("Ignore peaks below S/N", minSn), field("Integrate from, min", from, "Zero skips only the solvent front."), h("p", { class: "muted" }, `Noise ${sig(integration.noiseSd, 2)} ${unit} (sd). Pressure ${fixed(result.pressureBarMax, 0)} bar.`)),
    h(
      "div",
      { class: "scroll" },
      h(
        "table",
        {},
        h("caption", {}, "Integrated peaks"),
        h("thead", {}, h("tr", {}, (["Peak", "Name", term("retention", "tR, min"), term("area", "Area"), "Height", "Area %", term("whalf", "W half, min"), term("rs", "Rs"), term("symmetry", "Symmetry"), term("plates", "Plates"), term("sn", "S/N"), "Bounds"] as Kid[]).map((x, i) => h("th", { scope: "col", class: i === 1 || i === 11 ? "l" : "" }, x)))),
        h("tbody", {}, peakRows.length ? peakRows : h("tr", {}, h("td", { class: "l", colspan: 12 }, "No peaks above the threshold."))),
      ),
    ),
    h("p", { class: "muted" }, "Rs is resolution from the previous peak. Heights and widths are measured on the recorded signal. In a gradient run the plate number is an apparent value and does not describe the column. Name a peak once and the name is carried to the nearest peak at that retention time in every run of the same method."),
    ex.record.spec.kind === "standard" && integration.peaks.length > 0 && ex.names.size === 0
      ? h("p", { class: "note", id: "name-hint" }, "These peaks have no names yet. Nothing on the screen tells you which compound is which: inject one ", term("standard", "reference standard"), " at a time to find out, then choose its name in the Name column. Analysis works from named peaks.")
      : null,
    ex.record.spec.kind === "unknown" && ex.names.size > 0
      ? h("p", { class: "note", id: "identity-caution" }, "In a plant extract, a peak at the same time as a standard supports a name. It does not confirm it. Compare the spectrum with the standard's, and where it matters check on a second column or with the mass detector.")
      : null,
    spectrumPanel(app, ex),
    entryBlock(app, ex),
    h("h3", { style: "margin-top:14px" }, "Notebook"),
    h("div", { class: "scroll", style: "max-height:320px;overflow-y:auto" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Run"), h("th", { scope: "col", class: "l" }, "Sample"), h("th", { scope: "col", class: "l" }, "Method"), h("th", { scope: "col" }, h("span", { class: "sr" }, "Actions")))), h("tbody", {}, runRows))),
  );
}

function spectrumPanel(app: App, ex: Executed): HTMLElement | null {
  const peak = ex.integration.peaks.find((p) => p.n === app.selectedPeak);
  if (!peak) return h("p", { class: "muted" }, "Select a peak number to see its UV spectrum and a purity check.");
  if (ex.record.method.detector.kind !== "uv") return h("p", { class: "note" }, "Spectra are recorded only with the diode array detector.");
  const pur = peakPurity(app.lab, ex, peak);
  const norm = (s: number[]): number[] => {
    const m = Math.max(...s, 1e-12);
    return s.map((v) => v / m);
  };
  const chart = new Chart(220);
  const names = ["Front", "Apex", "Tail"];
  chart.set({
    series: [pur.spectra[0]!, pur.spectra[2]!, pur.spectra[4]!].map((s, i) => ({ label: names[i]!, x: SPECTRUM_GRID as number[], y: norm(s) })),
    xLabel: "Wavelength, nm",
    yLabel: "Normalised absorbance",
    yFloorZero: true,
    summary: `UV spectra at the front, apex and tail of peak ${peak.n} at ${fixed(peak.tR, 2)} min.`,
  });
  const apex = pur.spectra[2]!;
  const maxI = apex.indexOf(Math.max(...apex));
  return h(
    "div",
    {},
    h("h3", {}, `Peak ${peak.n}: UV spectrum and purity`),
    chart.el,
    h("div", { class: "legend" }, h("span", {}, h("i", { style: "border-color:var(--series-1)" }), "Front (solid)"), h("span", {}, h("i", { style: "border-color:var(--series-2);border-top-style:dashed" }), "Apex (dashed)"), h("span", {}, h("i", { style: "border-color:var(--series-3);border-top-style:dotted" }), "Tail (dotted)")),
    h(
      "p",
      {},
      `Absorbance maximum near ${SPECTRUM_GRID[maxI]} nm. `,
      Number.isNaN(pur.match)
        ? "The peak is too small for a purity check: its spectra on the flanks are lost in detector noise."
        : [
            `Lowest spectral match between the apex and ${pur.used} point(s) on the flanks: ${fixed(pur.match, 1)} of 1000. `,
            pur.match < PURITY_LIMIT ? h("span", { class: "fail" }, "The spectrum changes across the peak, which points to more than one compound.") : h("span", {}, "No spectral change found across the peak. That does not prove one compound: an impurity with a similar spectrum, or one that elutes exactly under the apex, would not show."),
          ],
    ),
  );
}

let bench: Bench | null = null;
let benchFailed = false;
let benchLoading = false;
/** The newest run already shown on the drawing, so a redraw does not replay it. */
let replayed = 0;
/** The notebook that count belongs to. */
let replayedIn: unknown = null;

const MODULE_LABEL: Record<ModuleId, string> = { pump: "Pump", sampler: "Autosampler", oven: "Column oven", detector: "Detector", solvents: "Solvents" };


/** What the front panels show for the method and sample now in the editor. */
function readoutOf(app: App): Readout {
  const m = app.method;
  const c = app.lab.case;
  const col = app.lab.column(m.columnId);
  const inst = app.lab.instrument;
  const faults = methodFaults(m, inst, col);
  const first = m.program[0]!;
  const last = m.program[m.program.length - 1]!;
  const gradient = m.program.some((p) => p.phi !== first.phi);
  return {
    flow: m.flowMlMin,
    pctB: first.phi * 100,
    pctBEnd: gradient ? last.phi * 100 : null,
    gradMin: gradient ? last.t - first.t : null,
    pressure: faults.some((f) => !f.startsWith("Pressure")) ? 0 : maxPressure(m, col),
    pressureLimit: Math.min(inst.pMaxBar, col.pMaxBar),
    tempC: m.tempC,
    injUl: m.injUl,
    vial: app.sample.kind,
    sample: app.sample.kind === "blank" ? "BLANK" : app.sample.kind === "standard" ? "STANDARD" : `SAMPLE PREP ${app.sample.prep}`,
    column: { name: col.name, lengthMm: col.lengthMm, idMm: col.idMm, index: Math.max(0, c.columns.indexOf(m.columnId)), count: c.columns.length },
    detectorKind: m.detector.kind,
    detectorValue: m.detector.kind === "uv" ? m.detector.nm : m.detector.mz,
    detector: m.detector.kind === "uv" ? `UV ${m.detector.nm} nm` : `MS ${m.detector.polarity === "pos" ? "+" : "-"} m/z ${m.detector.mz}`,
    signal: faults.length ? "NOT READY" : "READY",
    pH: m.pH,
    buffer: BUFFERS[m.buffer ?? ""]?.short ?? "ACIDIFIED WATER",
    bufferHolds: !m.buffer || !BUFFERS[m.buffer] || buffers(BUFFERS[m.buffer]!, m.pH),
    organic: m.modifier === "MeCN" ? "ACETONITRILE" : "METHANOL",
  };
}

/** A knob on the drawing was turned. The same limits apply as in the form. */
function turnKnob(app: App, knob: KnobId, detents: number): void {
  const m = app.method;
  const first = m.program[0]!;
  const last = m.program[m.program.length - 1]!;
  const flat = m.program.every((p) => p.phi === first.phi);
  // Snap to the detent first, then hold inside the limits, so the lowest setting is the form's own minimum.
  if (knob === "flow") m.flowMlMin = clamp(snap(m.flowMlMin + detents * (m.flowMlMin < 1 ? 0.02 : 0.1), 0.01), SET.flow[0], SET.flow[1]);
  else if (knob === "inj") m.injUl = clamp(snap(m.injUl + detents * 0.5, 0.5), SET.inj[0], SET.inj[1]);
  else if (knob === "temp") m.tempC = clamp(Math.round(m.tempC + detents), SET.tempC[0], SET.tempC[1]);
  else if (knob === "ph") m.pH = snap(clamp(m.pH + detents * app.lab.case.pH.step, app.lab.case.pH.min, app.lab.case.pH.max), app.lab.case.pH.step);
  else if (knob === "detect") {
    if (m.detector.kind === "uv") m.detector.nm = clamp(Math.round(m.detector.nm + detents), SET.nm[0], SET.nm[1]);
    else m.detector.mz = clamp(Math.round(m.detector.mz + detents), SET.mz[0], SET.mz[1]);
  } else if (knob === "bStart") {
    const phi = snap(clamp(first.phi + detents * 0.01, 0, 1), 0.001);
    // An isocratic method stays isocratic: every step follows.
    if (flat) for (const p of m.program) p.phi = phi;
    else first.phi = phi;
  } else if (knob === "bEnd") {
    // Turning the end away from the start makes a gradient of an isocratic method.
    if (m.program.length === 1) m.program.push({ t: first.t + 10, phi: first.phi });
    const end = m.program[m.program.length - 1]!;
    end.phi = snap(clamp(end.phi + detents * 0.01, 0, 1), 0.001);
  } else if (knob === "gradTime") {
    if (m.program.length === 1) return;
    const before = m.program[m.program.length - 2]!;
    last.t = snap(clamp(last.t + detents * 0.5, before.t + 0.5, 240), 0.5);
  }
}

function pressButton(app: App, button: ButtonId): void {
  const m = app.method;
  const c = app.lab.case;
  if (button === "inject") app.inject();
  else if (button === "vial-blank" || button === "vial-standard" || button === "vial-unknown") app.sample.kind = button.slice(5) as "blank" | "standard" | "unknown";
  else if (button === "col-prev" || button === "col-next") {
    const i = Math.max(0, c.columns.indexOf(m.columnId));
    m.columnId = c.columns[(i + (button === "col-next" ? 1 : c.columns.length - 1)) % c.columns.length]!;
  } else if (button === "buffer-next") {
    const i = Math.max(0, c.buffers.indexOf(m.buffer ?? ""));
    m.buffer = c.buffers[(i + 1) % c.buffers.length]!;
  } else if (button === "det-mode") {
    m.detector = m.detector.kind === "uv" ? { kind: "ms", mz: 300, polarity: "pos", rateHz: Math.min(m.detector.rateHz, 5) } : { kind: "uv", nm: 280, rateHz: m.detector.rateHz };
  }
}

/** Which settings group belongs to each module of the drawing, and the field to land on. */
const MODULE_GROUP: Record<ModuleId, { group: string; field: () => string }> = {
  pump: { group: "pump", field: () => "f-flow-ml-min" },
  sampler: { group: "sampler", field: () => "f-injection-l" },
  oven: { group: "oven", field: () => "f-column" },
  detector: { group: "detector", field: () => "f-wavelength-nm" },
  solvents: { group: "solvents", field: () => "f-solvent-a-ph" },
};
let lastFocus: ModuleId | null = null;

/** Choose a module: the drawing turns to it, and its settings open and are marked. The machine is the way round the form. */
function chooseModule(app: App, id: ModuleId | null, focusField: boolean): void {
  bench?.frame(id);
  lastFocus = id;
  app.litGroup = id ? MODULE_GROUP[id].group : null;
  if (id) app.openGroups.add(MODULE_GROUP[id].group);
  app.refresh();
  // Beside the chromatogram the settings have their own scroll, so landing on the field does not move the drawing.
  if (id && focusField && window.matchMedia("(min-width: 980px)").matches) {
    // The settings are redrawn first; wait for the field to be there, for a short while.
    let tries = 0;
    const land = (): void => {
      const el = document.getElementById(MODULE_GROUP[id].field()) ?? document.querySelector<HTMLElement>(`#group-${MODULE_GROUP[id].group} input, #group-${MODULE_GROUP[id].group} select`);
      if (el && el.offsetParent !== null) {
        // Bring the whole group to the top of the settings, then land on its first lever.
        // Only the settings list moves. The page, and with it the drawing and the chromatogram, stays where it is.
        const g = document.getElementById(`group-${MODULE_GROUP[id].group}`);
        const list = g?.closest(".rail-scroll");
        if (g && list) list.scrollTop += g.getBoundingClientRect().top - list.getBoundingClientRect().top;
        el.focus({ preventScroll: true });
      }
      if (document.activeElement !== el && ++tries < 12) window.setTimeout(land, 40);
    };
    window.setTimeout(land, 20);
  }
}

/** The instrument, drawn and operable. Its modules are also the headings of the settings under it. */
function benchBlock(app: App): HTMLElement {
  // Short words on the buttons so they sit in one row; the full name is what assistive technology reads.
  const SHORT: Record<ModuleId, string> = { pump: "Pump", sampler: "Autosampler", oven: "Column", detector: "Detector", solvents: "Solvents" };
  // A notebook that is opened or loaded already holds its runs: none of them was just injected, so
  // none is replayed. Every injection made from here on is, the first one of an empty notebook included.
  if (replayedIn !== app.lab) {
    replayedIn = app.lab;
    replayed = app.lab.session.runs[app.lab.session.runs.length - 1]?.id ?? 0;
  }
  // A module chosen on the drawing itself opens its settings too. Read before the buttons are made, so they show it.
  const picked = bench?.focused ?? null;
  if (app.showBench && picked !== lastFocus) {
    lastFocus = picked;
    app.litGroup = picked ? MODULE_GROUP[picked].group : null;
    if (picked) app.openGroups.add(MODULE_GROUP[picked].group);
  }
  const modules = (Object.keys(MODULE_LABEL) as ModuleId[]).map((id) => {
    const el = h("button", { type: "button", "aria-pressed": String(app.litGroup === MODULE_GROUP[id].group), onClick: () => chooseModule(app, id, true) }, SHORT[id]);
    el.id = `goto-${id}`;
    el.setAttribute("aria-label", MODULE_LABEL[id]);
    return el;
  });
  const whole = h("button", { type: "button", "aria-label": "All: the whole instrument", "aria-pressed": String(app.litGroup === null), onClick: () => chooseModule(app, null, false) }, "All");
  const show = h("button", { type: "button", "aria-expanded": "false", onClick: () => { app.showBench = true; app.refresh(); } }, "Show the instrument drawing");
  const buttons = h("div", { class: "pills", role: "group", "aria-label": "Instrument modules" }, whole, modules, app.showBench ? null : show);
  if (!app.showBench) return buttons;
  const runs = app.lab.session.runs;
  const last = runs[runs.length - 1];
  const holder = h("div", { class: "bench-holder" });
  if (bench) {
    const b = bench;
    holder.appendChild(b.el);
    requestAnimationFrame(() => {
      b.update(readoutOf(app));
      // Replay a run that has just been injected: what the panels would have shown as it ran.
      if (last && last.id > replayed && app.selectedRun === last.id) {
        replayed = last.id;
        const ex = app.lab.execute(last);
        const col = app.lab.column(last.method.columnId);
        const t = ex.result.time;
        const n = 90;
        const fmt = (v: number): string => (ex.result.unit === "mAU" ? `${v.toFixed(v < 100 ? 2 : 0)} mAU` : `${v.toExponential(1)} cps`);
        b.play(Array.from({ length: n }, (_, i) => {
          const k = Math.floor((i / (n - 1)) * (t.length - 1));
          return { t: t[k]!, pctB: programPhi(last.method.program, t[k]!) * 100, pressure: pressureBar(col, last.method.flowMlMin, last.method.modifier, programPhi(last.method.program, t[k]! - ex.result.tDwell), last.method.tempC), signal: fmt(ex.result.signal[k]!) };
        }));
      }
    });
  } else if (benchFailed) {
    holder.appendChild(h("p", { class: "note warn" }, "The drawing needs WebGL, which this browser has turned off or does not have. Every setting is in the groups below."));
  } else {
    holder.appendChild(h("p", { class: "muted" }, "Loading the drawing."));
    if (!benchLoading) {
      benchLoading = true;
      // The handlers read `app` afresh each time, so they stay valid across notebooks and redraws.
      Bench.create({
        turn: (k, d) => { turnKnob(app, k, d); return readoutOf(app); },
        press: (id) => { pressButton(app, id); return readoutOf(app); },
        settled: () => app.refresh(),
      }).then((b) => {
        bench = b;
        (window as unknown as { methodBenchDrawing?: Bench }).methodBenchDrawing = b;
        // A module chosen on the drawing itself: open and mark its settings now, not at the next redraw.
        b.el.addEventListener("framed", () => { if (b.focused !== lastFocus) app.refresh(); });
      }, () => { benchFailed = true; }).finally(() => { benchLoading = false; app.refresh(); });
    }
  }
  // Hiding the drawing is a small control in its corner, out of the way of the settings.
  const hide = h("button", { type: "button", class: "corner", "aria-label": "Hide the drawing", "aria-expanded": "true", onClick: () => { app.showBench = false; app.refresh(); } }, "Hide");
  holder.appendChild(hide);
  return h("div", { style: "display:grid;gap:6px" }, holder, buttons);
}

export function instrumentView(app: App): HTMLElement {
  return h("div", { class: "bench" }, h("h1", { class: "sr" }, "Bench"), rail(app), resultPanel(app));
}
