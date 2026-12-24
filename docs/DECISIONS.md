# Decisions

Append-only. Newest last.

**2026-11-13. Standalone repository, own Pages site.** Chosen by the owner over a folder inside the existing teaching-tools site, so the tool can be cited and forked on its own.

**2026-11-13. Two cases in the first version.** Catechins for method development, cannabinoids for the stability-indicating and compliance exercise.

**2026-11-13. MIT for code, CC BY 4.0 for data and text.**

**2026-11-13. No non-commercial sources.** The best-known open LC simulator, its compound parameters, and the public column-selectivity database are all CC BY-NC-SA. None of their code or data is used. Consequence: the hydrophobic-subtraction model is not implemented, and column selectivity comes from per-column retention data instead.

**2026-11-13. Acetonitrile only.** No open data supports methanol for either compound class. Offering it would mean inventing selectivity.

**2026-11-13. The model is hidden; the student fits it.** The alternative, sliders that redraw a labelled chromatogram, teaches the response surface but not the practice of method development. Chosen: unlabelled chromatograms, injections that cost time, a model fitted from the student's own runs.

**2026-11-13. The trace is integrated by an algorithm that sees only the trace.** Peak tables are not derived from the engine's knowledge of where peaks are. This is what makes co-elution, drift and wide-range calibration behave realistically.

**2026-11-13. Linear solvent strength, no curvature.** A shared Neue-Kuss curvature term made the catechin leave-one-out error worse. The engine still supports it for future measured data.

**2026-11-13. Catechin parameters fitted jointly across seven published methods, then calibrated per column.** No measured retention against composition is open. The joint fit gives the only available estimate of S; per-column calibration reproduces each source method. Leave-one-method-out error is published in the application.

**2026-11-13. Generic column names in the interface.** The source column is named in each column's provenance note. Parameters fitted from one paper's methods should not be presented as a description of a commercial product.

**2026-11-13. Acidic-cannabinoid pH response digitized from a published figure.** It exists in no table. The digitization was validated against the same paper's tabulated values.

**2026-11-13. Where a source's legend and its plotted points disagree, the points are used** and the disagreement is recorded in the provenance note.

**2026-11-13. One unresolved literature discrepancy is shown, not hidden** (resolution of CBDA and CBG in Owolabi 2025, Section 2.3).

**2026-11-13. The instructor key is in the page.** A static site cannot keep it secret. The mitigation is the notebook file, which records every injection, and saying so plainly.

**2026-11-13. No generated imagery.**

**2026-11-13. Two adversarial reviews before release; findings fixed and pinned by tests** (`tests/review.test.ts`, `e2e/regressions.spec.ts`). The main ones: peak height and width are measured on the recorded signal, not a smoothed copy; detection limits under weighted regression use the response standard deviation at the lowest standard; thermal reactions apply only to a heat stress; processing choices are part of the notebook; a label names exactly one peak; notebook files are validated field by field.

**2026-11-13. No temperature selectivity.** Each case uses one enthalpy. The alternative, giving compounds different assumed values, would manufacture selectivity effects with no data behind them.

**2026-11-13. The truth stays log-linear, and the application says so.** The published cannabinoid data is linear over its range and curvature made the catechin fit worse. Inventing curvature to make the student's fit less perfect was rejected; the limit is disclosed on the Fit and predict tab.

**2026-11-13. The anomalous C18 column is not offered to students.** One source method implies retention several times higher than any other C18 in the set. It stays in the joint fit and in the literature checks.

**2026-11-13. Plate numbers are calibrated to one published table, and labelled as calibration.**

**2026-11-13. Proper unit symbols** (µ, °) in interface text. The house rule excludes dashes, curly quotes and emoji, not unit signs.

**2026-11-13. three.js for the visual layer, not a game engine.** The owner asked to move beyond flat pages toward something more like an instrument (three.js or Godot). three.js was chosen because the engine is TypeScript and runs unchanged beside it, the site stays static, the download stays small (three.js is fetched only when a drawing is shown), and the forms and tables remain as the accessible route. A Godot web export would have meant porting or bridging the engine and giving up keyboard and screen-reader access.

**2026-11-13. The instrument drawing is generic by design.** Modules are plain boxes with this project's own palette, name plates and readouts. It represents the class of instrument (reservoirs, pump, autosampler, column oven, detector), not a product. Panels show only what an operator sees; the inside of the column is never drawn, because that would hand the student the answer.

**2026-11-13. Colour in the run comparison always has a text twin.** Each trace carries its run number in the drawing and a row in the table under it.

**2026-11-13. The drawing is operable, and the form stays an equal route.** Knobs, buttons and the vial tray on the drawing change the same method the form edits; neither holds state of its own. The drawing covers the settings an instrument front panel would carry. The full gradient table, sample preparation, replicates and stress conditions stay in the form, which is also the keyboard and screen-reader route. Knobs turn by sideways drag or scroll so that a vertical swipe on a phone still scrolls the page.

**2026-11-13. Buffers do only what is certain.** A buffer choice was added for solvent A, on the drawing's reservoir and in the form. It affects whether pH is held, the UV background, and whether the mass detector may be used. Giving each buffer its own effect on selectivity was rejected: there is no open data for it here. The cannabinoid case now allows pH up to 5.5 so that leaving the formate range is possible; the retention data itself covers pH 3.0 to 3.8 and the case says so.

**2026-11-13. Moving parts show the order of events, not the chemistry.** The needle samples the chosen vial, the oven door opens when the oven is looked at or the column changes, and beads move through the tubing while a run is replayed, tinted by composition downstream of the pump. The tubing follows the real order of flow. Nothing is drawn inside the column. All of it is skipped under reduced motion.

**2026-11-13. The mark is three peaks that read as an M.** Eight concepts were generated as images to choose a direction; the one chosen was then drawn from scratch as vector by `tools/make-logo.ts`, as the sum of three Gaussians on a baseline. No generated image is shipped: the concept images stay out of the repository, and the earlier rule of no generated imagery in the tool itself stands.

**2026-12-10. First outside review, and what the tool is now for.** Dr. Bhodi (Michael) Tims reviewed version 0.9.0 against published practice and against his graduate course on extraction and analytical methods. The run physics, integration and calibration held up. The teaching loop did not: a student's fitted model always agrees with the hidden one, and nothing records why a student did anything. The owner set two goals: adoption by teachers who find the repository on their own, and full coverage of that course inside this repository. There is no course fork.

**2026-12-10. Realism is sourced first, and assumed where labelled.** This supersedes "No temperature selectivity" and "The truth stays log-linear" above. The reviewer's point was accepted: a bench where every prediction lands removes the questioning and revising that students most need to practise. Effects that make the bench less ideal use measured data where it exists. Where none exists, modest assumed values are allowed, each with the basis `assumed`, shown in the debrief. They are applied as an overlay that is a pure function of the assignment code, the run index and the method, so notebooks still recompute, and it is on by default with an instructor setting to turn it off. The earlier objection, that assumed values manufacture effects with no data behind them, is met by the label and by keeping the sizes within published error ranges. The engine changes follow in later versions; until then the shipped model is still the ideal one.

**2026-12-10. Acetonitrile only stands until the NIST green tea data is in.** Tims, Sander and Sharpless (NIST) measured the effect of the acetonitrile to methanol ratio, of temperature and of column on the green tea separation, and of extraction conditions on yield. The authors have agreed to the figures being digitised. Methanol will be offered for the catechin case when retention fitted to that data is in the data set, and not before.

**2026-12-10. The notebook records reasoning, and marking reads it.** Each injection carries the time it was made, a prediction made before it, and afterwards an observation, an interpretation, a decision to change or keep the method with a reason, and what the result does not support. A numeric or ordinal prediction is compared with the student's own integrated and named peaks, never with the engine's truth. The reviewer's rule is adopted: the size of the miss is shown but the explanation is what is marked. The notebook format becomes version 2; version 1 files load unchanged.

**2026-12-10. Courses are data.** A course is a set of activities, each a small record that sets the case, the levers offered, the prompts and the rubric. The alternative, a fork per course, was rejected because forks drift and because a stranger adopting the tool needs the same mechanism. Activities are written for this project. Closed course material is not copied in.

**2026-12-10. Four rooms, and reference pages at the edge.** A first walk through the page as a newcomer found nine equal tabs, a first screen that asked for an instrument choice, and a chromatogram a long scroll below the levers that move it. The views are now grouped as Overview, Bench, Analysis and Report. How it works (the model, its limits and the debrief) and For instructors sit in the header. Addresses did not change: `#setup`, `#instrument` and the rest still open the same views. A step-by-step wizard was rejected: method development loops back, and adults do not need to be walked.

**2026-12-10. The Bench is two panes.** The instrument and its settings are on the left and scroll on their own. The chromatogram is on the right and stays in sight while a lever is changed. Below 980 px it is one column, and a new chromatogram is brought into view after an injection.

**2026-12-10. A calm surface over the full set of settings.** Settings are grouped under the module they belong to. Sample, Pump and Detector are open at first, showing what to inject, flow, gradient start, end and time, run time and wavelength. Everything else is one step away, and "Show every setting" unfolds the lot and is remembered. No setting was removed. The gradient start, end and time fields edit the same programme as the full table.

**2026-12-10. The drawing is the way round the settings.** Choosing a module, on the drawing or by its button, turns the drawing to it and opens and marks its settings. The two rows of buttons and the sentence saying the form does more than the drawing are gone. The drawing is smaller and its displays are dark ink on a pale panel. The rule that the drawing never owns a setting stands.

**2026-12-10. Daylight by default.** The page opens in a warm light theme whatever the system setting; dark is a choice the viewer makes and is remembered. This reverses following the system, because a dark first screen read as a terminal to the people the tool is for. Surfaces are lifted by soft shadow, type is a humanist sans from fonts the system already has, and monospace is kept for equations.

**2026-12-10. Words explain themselves.** Terms such as resolution, plates, unretained marker and dwell volume are buttons that open a one or two sentence definition from a single glossary (`src/ui/glossary.ts`). The definitions say how this tool uses the word.

**2026-12-10. The front door teaches one idea with a cartoon, and says it is one.** Three invented compounds and one slider show that a stronger solvent brings peaks out sooner and closer together. It is labelled as a cartoon and is separate from the engine, so that nothing on it can be mistaken for the model or its data. A returning visitor gets a summary of where they left off in its place.

**2026-12-10. Steps that are recorded ask first.** Opening the debrief now takes a second, explicit press. A new notebook can be started at any time from the Overview, with the same warning as before and a way back.

**2026-12-10. Habits of work taken from a course that uses the tool, written fresh.** The instructor of the course the tool must serve shared the pages his students use now. They were read for how he wants students to work, not for content, and nothing was copied from them. Six habits were found that the tool did not yet support, and each was built in general form:

- *One question, one thing changed.* A student can name an investigation and the one variable it changes. The first run filed under it is the reference. The notebook says, before each injection and after it, what differs from the reference and whether the rest was held constant. It warns and does not block: seeing the warning and going ahead is the student's decision, and it is recorded.
- *A single standard to name a peak* is a choice on the Bench, not a table to fill in.
- *What a result can establish* is asked beside what it does not support, and observation is asked for before, and apart from, explanation.
- *A matching retention time is not identity.* Said where a peak in a sample is given a name.
- *A range only when the results can carry it.* The provisional specification refuses to show a range until there are three standard concentrations, three preparations, results inside the calibrated range, and a peak that is resolved and well above the noise in every run used. It then asks what the compound is measured for and how far the number has got toward being a specification.
- *A decision that keeps evidence, inference and unknowns apart*, with the one next test whose result could reverse it.

Two things in those pages were not adopted. They show bands moving inside the column; here nothing inside the column is drawn, because that hands the student the answer. They let the student choose which runs enter the record; here every injection is recorded, and the runs with an entry are the ones the report sets out.

**2026-12-10. These additions are part of notebook version 2.** Version 2 had not been released when they were made. A version 2 file written before them loads with the new fields empty.

**2026-12-23. A speed-up of the engine may not change a number.** A code review proposed several faster routes through the retention calculation. Those that give the same result to the last bit were taken: the gradient-compression term is skipped where the programme is flat, a state already worked out is reused, medians are taken on typed arrays, and the traces of a notebook are kept when only the integration settings change. They were checked by running 408 injections and 70 degradation cases through the old and the new code and comparing every trace, peak list, pressure and amount exactly. Those that would change the last digits were declined: a closed form for isocratic runs, an analytic derivative of ln k, and constants hoisted out of the plate-height calculation. Each is sound, and each would make an existing notebook recompute to slightly different retention times and widths. They wait for a change that already carries a new model version.

**2026-12-23. Degradation is solved in closed form where the stepped solution cannot follow.** The stepped solution has a ceiling of 20000 steps. With the longest and hottest stress the Bench offers (720 h at 150 degC) the fastest reactions outran the step and the amounts became infinite. When the fastest loss times the step passes 2.7, or the stepped result is not finite, the network is now solved as a matrix exponential. Below that the stepped solution is untouched, so every notebook made with it recomputes as before.

**2026-12-23. The overload warning reads the recorded peaks.** It was worked out from the height a Gaussian of each band's area and width would have. A tailed or overloaded peak stands lower than that, and two bands that co-elute stand higher, so the warning could say a peak passed 1500 mAU when none did, and stay silent when one did. It is now the tallest point of the summed peaks before noise. The trace is unchanged; only when the sentence appears is.

**2026-12-23. Spectra are those of the recorded run.** The spectra behind the purity check were computed from the method as set, while the trace is computed from the method as delivered, with that injection's seeded variation in flow, temperature and pH. Outside a buffer's range the two could place a band at different times. Both now use the delivered run. Purity scores in an existing notebook can change; peak tables cannot.

**2026-12-23. A compound entered at zero is not written into the record of a standard.** The text that identifies a standard vial, and seeds its preparation error, lists every compound entered, zeros included. A standard dialled in by way of the single-compound choice therefore became a different vial from the same standard dialled in directly, with nothing on the screen to show it. New injections leave zeros out. Old records are untouched and recompute as before. Suitability and the readiness line now use that same text to decide what is a replicate; the record of what was varied compares samples as the student sees them, ignoring order and zeros.

**2026-12-23. A notebook that holds a run the Bench would refuse is refused on loading.** Loading checked each field but not what injection checks: gradient times in order, the ceiling of a million points, and the limits of the column and pump. A file edited by hand could load and then fail in every view that touched the run. Not changed: a peak found between two valleys but below the height threshold is still left out without its area going to its neighbours, which is what a threshold does in a data system, and changing it would alter areas in existing notebooks.

**2026-12-23. A resolution that could not be measured is not a pass.** The integrator leaves a resolution empty in two different cases: the first peak, which has nothing before it, and a peak whose width at half height cannot be read, because it overlaps its neighbour above half height or the run ends on it. Suitability, the specificity line, the count of stressed solutions, robustness and the gate on a specification range read both as "no neighbour". The worst separation a student can make was therefore let through: at 60% B on the default cannabinoid column CBD and THCV leave about 0.15 min apart, and the pair was shown as "alone". The two cases are now kept apart. A peak with no neighbour is still "alone". A neighbour that cannot be measured reads "not measurable" and meets no limit. The peak table and the trace are unchanged.

**2026-12-23. Replicates are the same vial at the same injection volume, whichever volume the reference run used.** Suitability counted only standards injected at the volume of the reference run, which is the latest run of the method unless another is chosen. Six replicates at 3 uL followed by one injection at 1.5 uL therefore read as "needs at least two replicate injections", while the readiness line, which did not look at the volume, counted the same vial at two volumes as a pair. Both now group by vial and volume. The largest set is used; between sets of the same size, the one at the reference volume, then the earliest. A notebook in which the reference volume already had the largest set recomputes as before.

**2026-12-23. At the ceiling on steps the stepped degradation is held against the exact solution.** The stability check added earlier today looked at each loss on its own. Two reactions that run both ways are faster together than either is alone, and a chain of reactions can be driven below zero and clipped when the step is too coarse for it, which makes material. Neither produces a number that is not finite, so the fallback did not see them: epimers under heat at 150 degC for 1095 to 1100 h came out at 1e72 to 1e221, and cannabinoids in acid at 175 degC for 720 h gained four units in eleven. Both lie beyond what the Bench offers (720 h, 150 degC) and can only come from a file edited by hand. Wherever the stepped solution reaches its ceiling of 20000 steps it is now compared with the matrix exponential and kept only if the two agree to one part in a million of the largest amount. Inside the limits of the Bench 11134 cases were run through the old and the new code and none changed; over 1375 of them taken at the ceiling the two solutions differ by at most 3 parts in 1e11. An overflow guard inside the exact solution was declined: it needs a rate constant times a duration above 2^1023, and loading holds a stress to 1e5 h and 300 degC.

**2026-12-23. The retention factor and the plate height are kept while the composition does not change.** Through a dwell, a hold or an isocratic run every stage of every step asked for the same two values again. The last composition and its values are now remembered inside one migration. Same inputs, same functions, so the same bits: 408 injections and 105 other records through the old and the new code are identical. One injection of the default cannabinoid method, which is isocratic, went from 23 to 4.9 ms; the default green tea gradient is unchanged at 23 ms. Declined again, for the reasons given earlier today or because the gain did not show: scalar locals in the solver, one lookup for composition and slope, the trace loop (0.4 ms of a 4.9 ms injection), a selection algorithm in place of the sorts behind the medians, and caches in the views.

**2026-12-23. The first injection of a notebook is replayed on the drawing.** The first injection of a page visit was left out of the replay because the drawing could not tell a run just made from the last run of a notebook being reopened. It now notes the latest run when a notebook is opened or loaded and replays every run made after that. A reopened notebook is still not replayed.

**2026-12-23. The camera moves on the drawing's one loop.** The glide to a module ran on a frame loop of its own beside the loop that moves the needle, the door and the solvent, so for a quarter of a second the scene was drawn twice a frame, and the rule that one loop drives the drawing was true only of the parts it listed. The glide is now a state the one loop carries out, and it stops with the rest. Not changed: the drawing is still redrawn at once when a setting changes, so the change shows in the same frame.

**2026-12-23. Node 24 is the version the project is built and tested with.** The workflow built on Node 22 with actions that ran on Node 20, which GitHub has deprecated. The actions were moved to their Node 24 releases, and the build moved to Node 24 with them; the version is stated once, in `.nvmrc`, which the workflow reads. The floor in `package.json` stays at 22.18 so that nobody who already has that is turned away, but below 24 nothing is tested any more, and the README says so.
