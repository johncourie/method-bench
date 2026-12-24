// Application state and the render loop. Views are plain functions of this state.

import type { Method } from "../engine/types.ts";
import { Lab, loadSession, newSession, saveSession, type Catalog } from "../lab/session.ts";
import type { AnalysisSettings, PredictionCheck, SampleSpec, StressAgent, Variable } from "../lab/types.ts";
import { clear, h, resetIds, slug } from "./dom.ts";
import { closeGloss } from "./glossary.ts";
import { progress, roomOf, ROOMS, UTILITY, VIEW_LABEL, waitingFor } from "./rooms.ts";

export type TabId = "setup" | "instrument" | "compare" | "model" | "quant" | "validation" | "report" | "limits" | "instructor";

export const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: "setup", label: "Overview" },
  { id: "instrument", label: "Bench" },
  { id: "compare", label: "Compare runs" },
  { id: "model", label: "Fit and predict" },
  { id: "quant", label: "Quantitation" },
  { id: "validation", label: "Suitability and validation" },
  { id: "report", label: "Report" },
  { id: "limits", label: "How it works" },
  { id: "instructor", label: "For instructors" },
];

/** What the student has dialled in at the sample bench, before pressing Inject. */
export interface SampleDraft {
  kind: "blank" | "standard" | "unknown";
  levels: Record<string, number>;
  prep: number;
  mg: number;
  ml: number;
  dilution: number;
  spike: Record<string, number>;
  stressOn: boolean;
  stress: { agent: StressAgent; hours: number; tempC: number };
  replicates: number;
  diluentPct: number;
}

/** The prediction being written for the next injection. */
export interface PredictionDraft {
  text: string;
  kind: "none" | PredictionCheck["kind"];
  /** Compound for a retention time; first of a pair otherwise. */
  a: string;
  b: string;
  value: number | null;
}

/** One notebook loaded on the Instructor tab for marking. */
export interface Marked {
  file: string;
  lab: Lab | null;
  /** Fingerprint of the notebook, or the reason it could not be read. */
  fingerprint: string;
  error: string | null;
}

const STORE_KEY = "method-bench-session-v1";
const DEFAULT_MAP = { tgMin: 5, tgMax: 40, phiMin: 0.05, phiMax: 0.5, phiEnd: 0.95 };

export class App {
  lab: Lab;
  tab: TabId = "setup";
  method: Method;
  sample: SampleDraft;
  selectedRun: number | null = null;
  overlayRun: number | null = null;
  selectedPeak: number | null = null;
  message: { kind: "ok" | "bad"; text: string } | null = null;
  /** False once the browser has refused to store the notebook. */
  stored = true;
  // Fit and predict: working state, not part of the notebook.
  fitRuns = new Set<number>();
  fitT0: number | null = null;
  fitPlates = 10000;
  map = { ...DEFAULT_MAP };
  /** Compare runs: which runs, what colour stands for, and how far apart the traces sit. */
  compare: { runs: Set<number>; touched: boolean; by: "run" | "sample" | "column" | "buffer" | "temp" | "ph" | "flow" | "tg" | "phi0" | "inj"; spacing: number; normalise: boolean } = { runs: new Set(), touched: false, by: "run", spacing: 0.5, normalise: false };
  /** Bench settings groups that are open. Every group is open when `allSettings` is set. */
  openGroups = new Set<string>(["sample", "pump", "detector", "prediction"]);
  /** Show every setting on the Bench, with nothing folded away. Remembered in this browser. */
  allSettings = false;
  /** The module last chosen on the instrument, whose settings are marked. */
  litGroup: string | null = null;
  /** Run whose notebook entry is open for writing. A saved entry is shown as prose until it is edited. */
  editingEntry: number | null = null;
  /** A step that asks to be confirmed before it is taken. */
  confirming: "debrief" | "fresh" | null = null;
  /** Whether the new-notebook form is shown on the Overview while a notebook is in progress. */
  showStart = false;
  /** Whether the introduction is shown on the Overview while a notebook is in progress. */
  showIntro = false;
  /** Whether the instrument drawing is shown. */
  showBench = true;
  prediction: PredictionDraft = { text: "", kind: "none", a: "", b: "", value: null };
  /** The investigation new runs are filed under, or null. */
  investigation: number | null = null;
  /** A new investigation being written. */
  newInvestigation: { open: boolean; question: string; variable: Variable } = { open: false, question: "", variable: "gradient" };
  /** Notebooks loaded for marking. Held in memory only. */
  marked: Marked[] = [];
  instructorCodes = "";
  instructorOpen = false;
  private views = new Map<TabId, (app: App) => HTMLElement>();
  private openDetails = new Set<string>();
  /** The view last used in each room, so coming back to a room returns to it. */
  private lastIn = new Map<string, TabId>();
  private pointerDown = false;
  private pending = false;
  private timer: number | null = null;

  constructor(
    readonly catalog: Catalog,
    readonly version: string,
  ) {
    const first = [...catalog.cases.values()][0];
    const inst = [...catalog.instruments.values()][0];
    if (!first || !inst) throw new Error("no cases or instruments in the catalog");
    let session = newSession(first, "DEMO-0001", inst.id);
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (saved) session = loadSession(saved, catalog);
    } catch {
      // Storage blocked, or a stored notebook this version cannot read: start fresh.
    }
    try {
      this.allSettings = localStorage.getItem("method-bench-settings") === "all";
    } catch {
      // Storage blocked: the calm view is used.
    }
    this.lab = new Lab(catalog, session);
    this.investigation = session.runs[session.runs.length - 1]?.investigation ?? null;
    this.method = structuredClone(this.lab.case.defaultMethod);
    this.sample = this.freshSample();
    const last = session.runs[session.runs.length - 1];
    if (last) {
      this.selectedRun = last.id;
      this.method = structuredClone(last.method);
      // A returning visitor meets the front door, which says where they left off. A link to a view still opens that view.
    }
    // A change event fires when a field loses focus, which is often the press of a
    // button. Rebuilding the page at that instant would destroy the button before its
    // click arrives, so drawing waits until the pointer is released.
    document.addEventListener("pointerdown", () => { this.pointerDown = true; }, true);
    const release = (): void => {
      window.setTimeout(() => {
        this.pointerDown = false;
        if (this.pending) this.refresh();
      }, 0);
    };
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    // A press that opens the context menu, or one that ends outside the window, may never report
    // its release. Without these the page would wait for a release that is not coming.
    document.addEventListener("contextmenu", release, true);
    window.addEventListener("blur", release);
    // Charts and drawings follow their own size. A change of window size needs only the height of
    // the top bar; redrawing the page would discard whatever is half typed in a field.
    window.addEventListener("resize", () => this.fitTopBar());
    window.addEventListener("hashchange", () => {
      // An address with no view named is the front door.
      const t = (location.hash.slice(1) || "setup") as TabId;
      if (t !== this.tab && TABS.some((x) => x.id === t)) this.go(t);
    });
  }

  /** How the student is processing the data. Stored in the notebook. */
  get analysis(): AnalysisSettings {
    return this.lab.session.analysis;
  }

  /** Call after changing anything under `analysis`. */
  analysisChanged(reintegrate = false): void {
    if (reintegrate) this.lab.reintegrate();
    this.persist();
    this.refresh();
  }

  freshSample(): SampleDraft {
    const c = this.lab.case;
    return {
      kind: "standard",
      levels: Object.fromEntries(c.analytes.map((id) => [id, 50])),
      prep: 1,
      mg: c.product.prepMg,
      ml: c.product.prepMl,
      dilution: 1,
      spike: {},
      stressOn: false,
      stress: { agent: "heat", hours: 2, tempC: 80 },
      replicates: 1,
      diluentPct: Math.round(c.diluentPhi * 100),
    };
  }

  /** Start an empty notebook. */
  reset(caseId: string, seed: string, instrumentId: string, student: string, requirePrediction = false): void {
    const c = this.catalog.cases.get(caseId);
    if (!c) return;
    const s = newSession(c, seed.trim().slice(0, 200) || "DEMO-0001", instrumentId);
    s.student = student;
    s.requirePrediction = requirePrediction;
    this.adopt(new Lab(this.catalog, s));
  }

  adopt(lab: Lab): void {
    this.lab = lab;
    const last = lab.session.runs[lab.session.runs.length - 1];
    this.method = structuredClone(last?.method ?? lab.case.defaultMethod);
    this.sample = this.freshSample();
    this.selectedRun = last?.id ?? null;
    this.overlayRun = null;
    this.selectedPeak = null;
    this.fitRuns.clear();
    this.fitT0 = null;
    this.fitPlates = 10000;
    this.map = { ...DEFAULT_MAP };
    this.compare = { runs: new Set(), touched: false, by: "run", spacing: 0.5, normalise: false };
    this.prediction = { text: "", kind: "none", a: "", b: "", value: null };
    this.editingEntry = null;
    this.confirming = null;
    this.showStart = false;
    this.investigation = lab.session.runs[lab.session.runs.length - 1]?.investigation ?? null;
    this.newInvestigation = { open: false, question: "", variable: "gradient" };
    this.persist();
  }

  importSession(text: string): void {
    this.adopt(new Lab(this.catalog, loadSession(text, this.catalog)));
  }

  exportSession(): string {
    return saveSession(this.lab.session);
  }

  persist(): void {
    try {
      localStorage.setItem(STORE_KEY, saveSession(this.lab.session));
      this.stored = true;
    } catch {
      // Storage unavailable or full: the notebook lives in memory and can still be downloaded.
      this.stored = false;
    }
  }

  /** The sample the bench draft describes. */
  specFromDraft(): SampleSpec {
    const d = this.sample;
    const stress = d.stressOn ? { stress: { ...d.stress } } : {};
    if (d.kind === "blank") return { kind: "blank" };
    // A compound left at zero is not in the vial, so it is not written down: the same standard is then the same record however it was dialled in.
    if (d.kind === "standard") return { kind: "standard", levels: Object.fromEntries(Object.entries(d.levels).filter(([, v]) => v > 0)), prep: d.prep, ...stress };
    const spike = Object.fromEntries(Object.entries(d.spike).filter(([, v]) => v > 0));
    return { kind: "unknown", prep: d.prep, mg: d.mg, ml: d.ml, dilution: d.dilution, ...(Object.keys(spike).length ? { spike } : {}), ...stress };
  }

  /** The checkable part of the prediction draft, or null when none was asked for. Throws when it is half filled in. */
  checkFromDraft(): PredictionCheck | null {
    const p = this.prediction;
    if (p.kind === "none") return null;
    const unfinished = new Error("The prediction to check is not complete. Finish it, or set it to none.");
    if (p.a === "") throw unfinished;
    if (p.kind === "tR") {
      if (p.value === null || !(p.value > 0)) throw unfinished;
      return { kind: "tR", soluteId: p.a, min: p.value };
    }
    if (p.b === "" || p.a === p.b) throw unfinished;
    if (p.kind === "order") return { kind: "order", first: p.a, second: p.b };
    if (p.value === null || p.value < 0) throw unfinished;
    return { kind: "rs", a: p.a, b: p.b, value: p.value };
  }

  inject(): void {
    try {
      let last = null;
      // The clock is read here, at the bench. The notebook and the engine have none.
      const entry = { at: new Date().toISOString(), prediction: this.prediction.text, check: this.checkFromDraft(), investigation: this.investigation };
      for (let i = 0; i < Math.max(1, Math.min(10, Math.round(this.sample.replicates))); i++) {
        last = this.lab.inject(this.method, this.specFromDraft(), this.sample.diluentPct / 100, entry);
      }
      if (last) {
        this.prediction = { text: "", kind: "none", a: "", b: "", value: null };
        this.editingEntry = last.id;
        this.selectedRun = last.id;
        this.selectedPeak = null;
        // Where the page is one column, bring the new chromatogram into view.
        if (window.matchMedia("(max-width: 979px)").matches) window.setTimeout(() => document.getElementById("chromatogram")?.scrollIntoView({ block: "start", behavior: "auto" }), 60);
        const warnings = this.lab.execute(last).result.warnings;
        this.message = warnings.length ? { kind: "bad", text: warnings.join(" ") } : { kind: "ok", text: `Injection ${last.id} complete.` };
      }
      this.persist();
    } catch (e) {
      this.message = { kind: "bad", text: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Id of the run whose method quantitation, suitability and validation refer to: the chosen one, or the latest. */
  refRunId(): number | null {
    const runs = this.lab.session.runs;
    const chosen = this.analysis.refRun;
    if (chosen !== null && runs.some((r) => r.id === chosen)) return chosen;
    return runs[runs.length - 1]?.id ?? null;
  }

  refMethod(): Method | null {
    const id = this.refRunId();
    return this.lab.session.runs.find((r) => r.id === id)?.method ?? null;
  }

  /** Calibration points the student left out, as "soluteId|runId". */
  excluded(): ReadonlySet<string> {
    return new Set(this.analysis.excluded);
  }

  soluteName(id: string): string {
    if (id.startsWith("unk")) return `Unknown ${id.slice(3).toUpperCase()}`;
    return this.catalog.solutes.get(id)?.abbr ?? id;
  }

  register(id: TabId, view: (app: App) => HTMLElement): void {
    this.views.set(id, view);
  }

  setAllSettings(on: boolean): void {
    this.allSettings = on;
    try {
      localStorage.setItem("method-bench-settings", on ? "all" : "calm");
    } catch {
      // Not remembered; still applied for this visit.
    }
  }

  go(tab: TabId): void {
    this.tab = tab;
    this.message = null;
    this.confirming = null;
    try {
      if (location.hash.slice(1) !== tab) history.replaceState(null, "", `#${tab}`);
    } catch {
      // Sandboxed frames may forbid history changes.
    }
    this.render();
    window.scrollTo({ top: 0 });
    document.getElementById(`tab-${roomOf(tab) ?? ""}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    document.getElementById("main")?.focus({ preventScroll: true });
  }

  /** Ask for a redraw. Coalesced, and held back while a pointer is down (see the constructor). */
  refresh(): void {
    this.pending = true;
    if (this.pointerDown || this.timer !== null) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      if (!this.pointerDown) this.render();
    }, 0);
  }

  /** The Bench rail hangs under the top bar, whatever height that bar has at this width. */
  private fitTopBar(): void {
    const bar = document.querySelector<HTMLElement>(".top");
    if (bar) document.documentElement.style.setProperty("--top-h", `${getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0}px`);
  }

  /** Redraw now. */
  render(): void {
    this.pending = false;
    const main = document.getElementById("main");
    const tablist = document.getElementById("tablist");
    if (!main || !tablist) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement.id : "";
    const scroll = window.scrollY;
    // The Bench settings scroll on their own; a redraw must leave them where the reader had them.
    const railScroll = main.querySelector(".rail-scroll")?.scrollTop ?? 0;
    const detailsKey = (d: HTMLDetailsElement): string => `${this.tab}|${d.querySelector("summary")?.textContent ?? ""}`;
    // Groups with a key keep their own state; the rest are remembered by their heading.
    main.querySelectorAll<HTMLDetailsElement>("details:not([data-key])").forEach((d) => {
      if (d.open) this.openDetails.add(detailsKey(d));
      else this.openDetails.delete(detailsKey(d));
    });
    resetIds();
    closeGloss();
    clear(tablist);
    const room = roomOf(this.tab);
    ROOMS.forEach((r, i) => {
      const selected = r.id === room;
      const b = h("button", { role: "tab", type: "button", id: `tab-${r.id}`, "aria-selected": String(selected), "aria-controls": "main", tabindex: selected || (room === null && i === 0) ? 0 : -1, onClick: () => this.go(selected && r.tabs.includes(this.tab) ? this.tab : (r.tabs.find((t) => t === this.lastIn.get(r.id)) ?? r.tabs[0]!)) }, r.label);
      b.addEventListener("keydown", (e) => {
        const to = e.key === "ArrowRight" ? (i + 1) % ROOMS.length : e.key === "ArrowLeft" ? (i - 1 + ROOMS.length) % ROOMS.length : e.key === "Home" ? 0 : e.key === "End" ? ROOMS.length - 1 : -1;
        if (to < 0) return;
        e.preventDefault();
        const next = ROOMS[to]!;
        this.go(next.tabs.find((t) => t === this.lastIn.get(next.id)) ?? next.tabs[0]!);
        document.getElementById(`tab-${next.id}`)?.focus();
      });
      tablist.appendChild(b);
    });
    if (room) this.lastIn.set(room, this.tab);
    const utility = document.getElementById("utility");
    if (utility) {
      clear(utility);
      for (const u of UTILITY) utility.appendChild(h("button", { type: "button", class: "util", id: `util-${u.id}`, "aria-current": this.tab === u.id ? "page" : undefined, onClick: () => this.go(u.id) }, u.label));
    }
    clear(main);
    main.setAttribute("aria-labelledby", room ? `tab-${room}` : `util-${this.tab}`);
    try {
      const view = this.views.get(this.tab);
      if (room === "analysis") {
        // The views inside Analysis, each saying what it is waiting for.
        const p = progress(this);
        const tabs = ROOMS.find((r) => r.id === "analysis")!.tabs;
        main.appendChild(
          h(
            "div",
            { class: "subnav no-print", role: "tablist", "aria-label": "Analysis views" },
            tabs.map((t) => {
              const wait = waitingFor(t, p);
              return h("button", { role: "tab", type: "button", id: `view-tab-${t}`, "aria-selected": String(t === this.tab), "aria-controls": "main", onClick: () => this.go(t) }, h("strong", {}, VIEW_LABEL[t]), h("small", {}, wait === "" ? "ready" : wait));
            }),
          ),
        );
        const wait = waitingFor(this.tab, p);
        if (wait !== "") main.appendChild(h("div", { class: "panel note no-print", id: "waiting" }, h("p", {}, `${VIEW_LABEL[this.tab]} has nothing to work on yet. To use it, ${wait}.`), h("button", { type: "button", class: "small", onClick: () => this.go("instrument") }, "Go to the Bench")));
      }
      if (view) main.appendChild(view(this));
      const l = this.lab.ledger();
      const ledger = document.getElementById("ledger");
      if (ledger) ledger.textContent = `${l.injections} injection${l.injections === 1 ? "" : "s"} | ${(l.minutes / 60).toFixed(1)} h instrument time | ${l.solventMl.toFixed(0)} mL solvent${this.stored ? "" : " | not saved in this browser: download the notebook"}`;
    } catch (e) {
      clear(main);
      main.appendChild(h("div", { class: "panel note bad", role: "alert" }, `This view could not be drawn: ${e instanceof Error ? e.message : String(e)}`));
    }
    // Wide tables scroll sideways inside their own box; make each box reachable by keyboard.
    main.querySelectorAll<HTMLElement>(".scroll, .eq").forEach((el, i) => {
      el.tabIndex = 0;
      el.setAttribute("role", "region");
      el.setAttribute("aria-label", el.querySelector("caption")?.textContent ?? `Table ${i + 1}, scrolls sideways`);
    });
    // Panels the viewer opened stay open across redraws.
    main.querySelectorAll<HTMLDetailsElement>("details:not([data-key])").forEach((d) => {
      if (this.openDetails.has(detailsKey(d))) d.open = true;
    });
    // Every control gets a stable id from what it is, so focus can be put back after a redraw.
    const seen = new Map<string, number>();
    main.querySelectorAll<HTMLElement>("button, select, input, textarea, summary, canvas, [tabindex]").forEach((el) => {
      if (el.id) return;
      const base = `${el.tagName.toLowerCase()}-${slug(el.getAttribute("aria-label") ?? el.textContent ?? "")}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      el.id = n ? `${base}-${n}` : base;
    });
    // Announce the outcome of the last action from a region that is not rebuilt.
    const live = document.getElementById("live");
    const text = this.message?.text ?? "";
    if (live && live.textContent !== text) live.textContent = text;
    this.fitTopBar();
    const rail = main.querySelector(".rail-scroll");
    if (rail) rail.scrollTop = railScroll;
    if (active) document.getElementById(active)?.focus({ preventScroll: true });
    window.scrollTo({ top: scroll });
    if (active && document.activeElement === document.body) main.focus({ preventScroll: true });
  }
}
