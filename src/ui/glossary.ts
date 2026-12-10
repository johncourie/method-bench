// Plain-English definitions that can be asked for where a term is used.
// Each is one or two sentences, true of how this tool uses the word.

import { h } from "./dom.ts";

export const GLOSSARY = {
  chromatogram: ["Chromatogram", "The detector signal drawn against time. Each compound that leaves the column shows as a peak."],
  retention: ["Retention time (tR)", "How long after injection a compound takes to reach the detector. The more strongly it holds to the column packing, the later it comes."],
  rs: ["Resolution (Rs)", "How well two neighbouring peaks are separated: the gap between them divided by their widths. About 1.5 means they return to the baseline between them. Here it is measured from the previous peak."],
  plates: ["Plates (N)", "A measure of how narrow a peak is for its retention time. More plates means sharper peaks. It describes the column only in a run at constant solvent strength."],
  sn: ["Signal to noise (S/N)", "Peak height compared with the random wobble of the baseline. Below about 10 a peak is too small to measure well; below about 3 it may not be real."],
  whalf: ["Width at half height", "The width of a peak, in minutes, measured halfway up. It is used to work out resolution and plates."],
  symmetry: ["Symmetry", "Whether a peak is the same shape on both sides. 1.0 is symmetrical; above 1 the back of the peak trails (tailing)."],
  area: ["Peak area", "The area under a peak. For a given compound it is proportional to the amount injected, which is what makes measurement possible."],
  gradient: ["Gradient", "A run in which the share of the stronger solvent (B) rises with time, so that compounds which hold on tightly are washed off later."],
  isocratic: ["Isocratic", "A run in which the solvent mixture stays the same from start to finish."],
  percentB: ["% B", "The share of solvent B, the organic solvent, in the mixture going through the column. More B washes compounds off sooner."],
  flow: ["Flow", "How fast solvent is pumped through the column. Faster shortens the run and raises the pressure."],
  wavelength: ["Wavelength", "The colour of ultraviolet light the detector measures. A compound shows only if it absorbs light at that wavelength."],
  standard: ["Reference standard", "A pure, known compound bought to compare against. Injecting it shows where that compound comes out and how big a peak a known amount gives."],
  blank: ["Blank", "An injection of the solvent with no sample in it. Anything that shows up is not from the sample."],
  marker: ["Unretained marker", "A compound that does not hold to the column at all. The time it takes to come out measures the volume of solvent inside the column."],
  dwell: ["Dwell volume", "The volume between where the pump mixes the solvents and the top of the column. A change in the mixture arrives at the column this much later."],
  pump: ["Quaternary and binary pumps", "A quaternary pump mixes up to four solvents before pumping, at lower pressure. A binary pump pressurises two solvents and then mixes them. It reaches higher pressure with less delay."],
  pressure: ["Pressure limit", "The pump and the column each have a highest safe pressure. The lower of the two applies, so a column rated below the pump sets the limit."],
  uhplc: ["HPLC and UHPLC", "The same technique at two pressures. UHPLC uses smaller particles and higher pressure for faster, sharper separations."],
  epimer: ["Epimerize", "To turn into a mirror-image form at one position in the molecule. The two forms have the same mass but come out of the column at different times."],
  claim: ["Label claim", "The amount of a compound that the product label says it contains."],
  recovery: ["Recovery", "The share of a compound that sample preparation gets out of the product and into the vial. It is found by adding a known amount and seeing how much of it is measured."],
  spike: ["Spike", "A known amount of reference standard added to a sample before it is prepared, to measure recovery."],
  weighting: ["Weighting (1/x)", "A way of fitting a calibration line that stops the highest standards from dominating, so that low amounts are measured more truly."],
  calibration: ["Calibration", "The line relating peak area to known amounts of a standard. An unknown is read from it."],
  ql: ["Quantitation limit (QL)", "The smallest amount that can be measured with acceptable certainty. Below it a result is only an estimate."],
  suitability: ["System suitability", "A check, made with a standard before trusting results, that the instrument and method are behaving: steady areas, enough resolution, good peak shape."],
  ich: ["ICH Q2(R2)", "The international guideline that says what evidence shows an analytical method is valid: specificity, linearity, accuracy, precision, limits and robustness."],
  purity: ["Peak purity", "A comparison of the UV spectrum at the front, top and tail of a peak. If it changes, more than one compound is probably there. If it does not, that is not proof of one compound."],
  diluent: ["Diluent", "The solvent a sample or standard is dissolved in before injection."],
  buffer: ["Buffer", "An acid with its salt, added to solvent A to hold the pH steady. It works only within about one pH unit of its own value."],
  replicate: ["Replicate injections", "The same vial injected several times, to see how repeatable the instrument is."],
  reversed: ["Reversed-phase", "The most common kind of liquid chromatography. The column packing is oily and the solvent is water mixed with an organic solvent, so oilier compounds hold on longer and come out later."],
  decarboxylate: ["Decarboxylate", "To lose carbon dioxide, usually on heating. An acidic cannabinoid turns into its neutral form this way."],
  identified: ["Compounds named", "Each compound of the case counts once, as soon as one peak in any run carries its name. A peak named Unknown does not count. A name is your claim, so it is only as good as the standard you checked it against."],
  simulated: ["Simulated", "Worked out by a model built on published measurements, with detector noise added. It behaves like an instrument, but it is not a measurement of a real sample, and its numbers must not be used for a real product."],
  investigation: ["Investigation", "A question you set out to answer with a few runs that differ in one thing only. If two things change between runs, a difference cannot be put down to either."],
  spec: ["Provisional specification", "A range you propose for how much of a compound a lot should contain, drawn from your own results. It is a starting point for discussion, and becomes a specification only with more lots and a validated method."],
  markerIdentity: ["Identity marker", "A compound measured to help show the material is what it is said to be. The question to ask: is it found only in this plant, or in others too?"],
  markerSubstitution: ["Substitution marker", "A compound measured to catch a wrong or added material. The question to ask: what else could put this compound here?"],
  markerActivity: ["Activity marker", "A compound measured because it is thought to matter for the effect. The question to ask: what evidence in people links it to that effect, and what is still unknown?"],
  debrief: ["Debrief", "The page that shows what was really in your sample and what the hidden model was. Opening it is recorded in your notebook."],
} as const satisfies Record<string, readonly [string, string]>;

export type TermId = keyof typeof GLOSSARY;

let box: HTMLElement | null = null;
let opener: HTMLElement | null = null;

export function closeGloss(): void {
  if (box) box.hidden = true;
  opener?.setAttribute("aria-expanded", "false");
  opener = null;
}

function open(from: HTMLElement, id: TermId): void {
  if (!box) {
    box = h("div", { id: "gloss", role: "note", hidden: true });
    document.body.appendChild(box);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && opener) {
        const back = opener;
        closeGloss();
        back.focus();
      }
    });
    document.addEventListener("pointerdown", (e) => {
      if (box && !box.hidden && e.target instanceof Node && !box.contains(e.target) && !(e.target instanceof Element && e.target.closest(".term"))) closeGloss();
    });
  }
  if (opener === from) {
    closeGloss();
    return;
  }
  closeGloss();
  const [title, text] = GLOSSARY[id];
  box.replaceChildren(h("strong", {}, title), h("p", {}, text));
  box.hidden = false;
  const r = from.getBoundingClientRect();
  const width = Math.min(340, window.innerWidth - 24);
  box.style.left = `${Math.max(12, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - width - 12))}px`;
  box.style.top = `${r.bottom + window.scrollY + 6}px`;
  opener = from;
  from.setAttribute("aria-expanded", "true");
  // Read out by screen readers from the live region the page already has.
  const live = document.getElementById("live");
  if (live) live.textContent = `${title}. ${text}`;
}

/** A word that explains itself when pressed. `label` is the text shown; it defaults to the glossary title. */
export function term(id: TermId, label?: string): HTMLButtonElement {
  const b = h("button", { type: "button", class: "term", "aria-expanded": "false", "aria-describedby": undefined }, label ?? GLOSSARY[id][0]);
  b.setAttribute("aria-label", `${label ?? GLOSSARY[id][0]}: what this means`);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    open(b, id);
  });
  return b;
}

const INLINE: ReadonlyArray<[RegExp, TermId]> = [
  [/epimeri[sz]e/i, "epimer"],
  [/unretained marker/i, "marker"],
  [/label claim/i, "claim"],
  [/reference standards?/i, "standard"],
  [/reversed-phase/i, "reversed"],
  [/decarboxylate/i, "decarboxylate"],
  [/suitable/i, "suitability"],
];

/** Running text with the first use of each known term turned into something that can be asked about. */
export function annotate(text: string): Array<string | HTMLButtonElement> {
  let parts: Array<string | HTMLButtonElement> = [text];
  for (const [pattern, id] of INLINE) {
    const i = parts.findIndex((x) => typeof x === "string" && pattern.test(x));
    if (i < 0) continue;
    const s = parts[i] as string;
    const m = pattern.exec(s)!;
    parts = [...parts.slice(0, i), s.slice(0, m.index), term(id, m[0]), s.slice(m.index + m[0].length), ...parts.slice(i + 1)];
  }
  return parts.filter((x) => x !== "");
}

/** A row of terms to ask about. */
export function chips(ids: readonly TermId[]): HTMLElement {
  return h("div", { class: "chips", role: "group", "aria-label": "Words used here" }, ids.map((id) => term(id)));
}
