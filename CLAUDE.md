# Method Bench: project rules

Static browser application. Strict TypeScript, Vite, Vitest, Playwright, no framework. One runtime dependency, three.js, loaded on demand for the instrument drawing and the run comparison (`src/ui/three/`).

## What it is for

Two goals, set by the owner on 2026-12-10 after the first outside review:

1. Teachers who find Method Bench on GitHub, with no contact with the authors, can adopt it. That means it works from the Pages link, explains itself, ships activities ready to assign, and gives an instructor a way to mark a class.
2. It covers everything the graduate course HRB 653 (Extraction, Analytical Methods, and Form) needs, inside Method Bench proper. There is no course fork.

The people using it are mostly users of analytical data, not future chromatographers: they choose methods that are fit for purpose, write specification ranges, talk to laboratories and read their reports. Extraction is a design choice for them, not a fixed step.

What the review asked for, in one line: students predict, are wrong for a real reason, explain the miss and revise, and the record of that reasoning is what gets marked.

The order of work is in `context/first round/roadmap.md` (private). A paper on the tool is planned; see "Private context and the paper" below.

## Rules that do not bend

- `src/engine/` is pure and deterministic. No DOM, no dates, no unseeded randomness. Every constant lives in `tunables.ts` or in the data set, with a source.
- The student-facing side never reads engine truth. Peak tables come from `integrate()` on the trace; quantitation and validation come from `src/lab/analysis.ts`, which sees only integrated peaks and the names the student assigned. The only places truth is shown are the debrief and the For instructors page.
- Every number in `src/data/*.json` has a provenance record. `src/data` is generated: change `tools/`, then rebuild. Never hand-edit the JSON.
- Do not add data or code from sources under non-commercial or unclear licences. Do not name or imitate commercial method-development software. See `docs/DECISIONS.md`.
- A physical claim in the UI or docs must be true of the code. If a value is assumed, the UI says assumed.
- Golden tests before UI. A new engine behaviour gets a closed-form or literature test first.
- The WebGL views are an addition, never the only way in. Every setting on the instrument drawing is in the form beside it, every trace in the comparison is in the table under it, and the page works with WebGL off. Nothing inside the column is drawn: the drawing shows only what an operator could see.
- The drawing never owns a setting. A knob or button calls a handler that changes the method (`turnKnob`, `pressButton` in `src/ui/views/instrument.ts`), and both the drawing and the form are redrawn from the method. A control added to the drawing must already exist in the form, with the same limits.
- Motion on the drawing (needle, oven door, flow in the tubing, run replay) is decoration on top of state, never state itself, and none of it runs when the viewer asks for reduced motion. One loop in `bench.ts` drives it and stops when nothing is moving.
- The instrument drawing is a generic instrument of its class. No maker's shapes, colours, panel layouts, names or badges.
- Accessibility is tested, not asserted: `npm run e2e` scans every view at two widths in both themes. Every chart has a table with the same content. Nothing is conveyed by colour alone.
- Student-facing text: no em or en dashes, no curly quotes, no emoji, no exclamation marks, no "not X but Y".
- Realism is sourced first. An effect that makes the bench less ideal (curvature, temperature selectivity, column lot and ageing, tailing, extraction yield) uses measured data where it exists. Where it does not, a modest assumed value may be used if its basis is `assumed` and the debrief shows that. Such effects live in an overlay that is a pure function of the assignment code, the run index and the method. Base parameters are not changed.
- A saved notebook reproduces. A change to the notebook format bumps its version, and older files still load and recompute to the same results. The record says which model it was made under.
- Reasoning fields (prediction, observation, interpretation, decision, what is unsupported) and timestamps belong to the notebook in `src/lab/`, never to the engine. Scoring a prediction uses the student's own integrated and named peaks, never engine truth.
- The tool teaches habits, and the notebook is where they show: predict before injecting; observe before explaining; change one thing against a reference run; say what a result establishes and what it does not; propose a number only when the results can carry it; keep evidence, inference and unknowns apart. A new feature that touches the student's reasoning should strengthen one of these. The tool warns when a habit is broken and records what the student did; it does not block.
- Courses are data. An activity sets the case, the levers, the prompts and the rubric. Nothing specific to one course goes into `src/engine/` or `src/lab/`. Activities are written fresh for this project; closed course material is never copied in.
- No dependency under a non-commercial, no-derivatives or unclear licence. MIT, BSD, Apache, CC0 and CC BY are fine.

## How the page is laid out

- Four rooms: Overview, Bench, Analysis (Compare runs, Fit and predict, Quantitation, Suitability and validation), Report. How it works and For instructors are in the header. View ids and addresses (`#setup`, `#instrument`, ...) are stable; do not rename them.
- The reader is a capable adult who has never seen a chromatogram. A new control goes under the module it belongs to and is folded away unless a beginner needs it in the first week. Nothing is removed to make the page calmer: it is folded, and "Show every setting" unfolds it.
- A lever and what it changes share the screen. Do not put anything between the settings and the chromatogram on the Bench.
- A technical word a newcomer would not know gets an entry in `src/ui/glossary.ts` and is shown with `term()`.
- A view that needs something first says what, through `waitingFor` in `src/ui/rooms.ts`. Readiness is judged from the notebook as the student sees it.
- Light theme by default; dark is opt-in. Every colour pair is checked in both.
- Anything written into the record for good (the debrief) asks before it happens. No browser dialogs: confirm in the page.
- Browser tests run with every setting unfolded (see `playwright.config.ts`), so fields are reached by label. `e2e/calm.spec.ts` covers the folded view a newcomer sees. A change to the default view needs a test there.

## Commands

`npm run typecheck`, `npm run test:run`, `npm run build`, `npm run e2e`. Data: `node tools/fit-catechins.ts && node tools/fit-cannabinoid-ph.ts && node tools/build-data.ts`. Quick look at where things elute: `node tools/peek.ts`.

Node 24 is the version to use. `.nvmrc` says so, and the workflow reads it, so that file is the one place to change it. `package.json` still accepts 22.18 or later, but nothing tests below 24. Actions in `.github/workflows/` are kept on releases that run on Node 24.

## Where things are

See the table in `README.md`. Decisions and their reasons: `docs/DECISIONS.md`, append-only.

## Private context and the paper

`context/` is git-ignored and stays that way. Its working files are in `context/first round/`: the reviewer's reports and posters, the roadmap, the mapping from activities to HRB 653 weeks (`hrb653-mapping.md`), and the paper log.

- Nothing in `context/` is committed, and the reports are not quoted in the public repository. The reviewer, Dr. Bhodi (Michael) Tims, PhD, may be named, and the two NIST green tea posters (Tims, Sander and Sharpless) may be digitised into the data set with a provenance record like any other source.
- `context/first round/paper-log.md` is append-only with dated entries. At the end of any session that changes the tool, add what changed, why, which piece of feedback or evidence drove it, and any figure worth citing later (test tolerances, fit errors, sizes, counts). Record teaching decisions and their reasons as they are made; they are the hardest thing to reconstruct afterwards.
- Do not cite a teaching or chromatography source in the log as checked unless it was read. Mark leads as leads.
- No student notebook is analysed for research before ethics approval is recorded in the log.
