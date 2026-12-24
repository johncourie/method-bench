# Instructor guide

## Setting an exercise

1. Open the For instructors page (top right) and choose the case. Generate a list of assignment codes, or make up your own: any text works.
2. Give each student a code. The code fixes that student's unknown sample, its hidden situation, and all detector noise. The same code always gives the same sample.
3. Tell students which instrument to use if you want results to be comparable.
4. Decide whether a prediction is compulsory. On the Overview, "Ask for a prediction before every injection" is ticked before starting the notebook. It is then fixed for that notebook and printed on the report, so tell students to tick it if you want it.
5. Ask for two things: the printed report (Report, print or save as PDF) and the notebook file (Overview, Download notebook).

The key table lists, for each code, the hidden situation, the true extraction recovery, and the true content of each analyte as the lot reached the student (after anything in its hidden history).

## Hidden situations

Each code lands on one of four situations per case, chosen by the code itself. Generate a batch and read the key if you want a particular mix. A situation is not announced to the student: finding it is the exercise.

Green tea: an unremarkable lot; a matrix compound that co-elutes exactly with EGCG under the starting gradient (so the purity check across the peak passes), shows as an extra band near 325 nm in the peak spectrum, has a different mass, and moves away when the gradient slope changes; a lot that was held warm, so EGCG has partly epimerized to GCG; an under-strength lot with added caffeine.

Hemp: an unremarkable lot; a lot whose total THC is over the limit only if THCA is counted; a lot stored in light, with THC partly oxidized to CBN; a lot containing d8-THC, which has the same mass as d9-THC and elutes beside it.

## Marking

A student's result will be lower than the true content by the extraction recovery (92 to 99%) unless they determine recovery by spiking and correct for it. Decide in advance whether you expect that.

Things the notebook shows that the report alone does not:

- The number of injections, the instrument time and the solvent used.
- Whether the debrief was opened, and after how many injections.
- Whether the student identified peaks by injecting standards or guessed.
- Every method they tried.

Load a student's notebook file on the Overview to see exactly what they saw: the file carries their processing choices (reference method, weighting, area or height, excluded points, integration threshold, suitability criteria) as well as every injection. The fingerprint on the report matches the fingerprint you get from the same file.

## What a student meets

The page opens on an Overview that poses the question, shows how a run works with a small cartoon, and starts a notebook. The Bench shows a few levers (what to inject, flow, where the gradient starts and ends and how long it takes, wavelength) with the others folded under the module they belong to; "Show every setting" unfolds them all. Technical words explain themselves when pressed. A student who comes back later lands on a summary of where they left off. The debrief asks for confirmation before it opens, because opening it is recorded.

## The reasoning record

Each injection carries the time it was made and a notebook entry:

- **Before:** a prediction in words, and optionally something to check: the retention time of a compound, the resolution of a pair, or which of two elutes first. It is fixed when the injection is made.
- **After:** how the run compared with the check, an observation, an interpretation, a decision to change or keep the method with the reason, what the run does not support, and, where the prediction missed, the student's account of why.

A student can also name an **investigation**: a question, and the one thing they will change to answer it (temperature, gradient, flow, solvent A, column, detection, or what is injected). The first run filed under it is the reference. Before each later injection, and in each entry afterwards, the notebook says what differs from the reference and whether everything else was held constant. It warns, without blocking, when more than one thing has changed.

On Quantitation a student can propose a **provisional specification** for an analyte: a tolerance around their own mean, what the compound is measured for (content, identity, substitution, activity), how far the number has got (a measured value only, a provisional target, evidence that could support a specification later, no defensible limit yet), and what it rests on. The page refuses to show a range, and says why, until there are three standard concentrations, three sample preparations, results inside the calibrated range, and a peak that is resolved (1.5) and well above the noise (S/N 10) in every run used.

The Report ends with a **decision**: accept, reject or not yet, with evidence, inference and unknowns written separately, and the single most informative next test.

The comparison uses the peaks the integrator found and the names the student gave them. Until the student has named the peaks involved, nothing is compared. A retention time within 2% and a resolution within 0.2 count as agreeing.

The report prints the record, and a table of every change of method beside the reason recorded on the run before it.

At present the hidden model has the same form as the model a student fits on the Fit and predict tab, so a careful prediction from a good fit will usually agree. Predictions made by judgement, before a model exists, are where the misses are. A later version makes the bench less ideal; see `DECISIONS.md`, 2026-12-10.

## Marking a class

On the For instructors page, under "Mark a class", choose all the notebook files at once. The files are read in the page and are not sent anywhere.

- The table has a row per notebook: injections, first and last injection time, predictions, how many were checked and agreed or differed (and how many misses were explained), observations, decisions, revisions and how many had a reason recorded beforehand, and whether the debrief was opened.
- Under the table each notebook opens to show its hidden situation with a worked key, the reported content beside the true content, the reasoning record and the revisions.
- "Download the class table" gives one row per notebook. "Download every reasoning entry" gives one row per injection, for reading or coding the text elsewhere.
- A file that is damaged or is not a notebook is listed with the reason.

Notebooks made before version 0.10 have no times or entries. They load and give the same results and fingerprint as before.

### Rubric

The size of a miss is not marked. A prediction that was wrong, explained and acted on is better work than one that was right with no reasoning behind it.

| Part | Not yet | Developing | Sound |
|---|---|---|---|
| Prediction | Missing, or says only that peaks will appear. | States an outcome without a reason for expecting it. | States an outcome that could turn out wrong, and the reason for expecting it. |
| Observation | Repeats the prediction or jumps to a conclusion. | Describes the chromatogram loosely. | Reports what the trace shows in numbers (retention, resolution, shape, area) before saying what it means. |
| Interpretation, and the account of a miss | A miss is passed over, or put down to the instrument with no evidence. | A cause is named but nothing is done to test it. | A cause is named, and the next injection is chosen so that it can show the cause to be wrong. |
| Revision | Settings change with no reason recorded. | A reason is given, but several settings change at once. | Each change follows from the entry before it, and changes are kept apart so the effect of each can be read. |
| Investigation | Runs follow one another with no stated question. | A question is named, but runs meant to answer it differ in more than one thing. | A question is named, one thing is varied against a reference run, and the rest is shown to be held constant. |
| Limits of the evidence | Nothing recorded. | A general caution that would fit any run. | Names a specific claim this run cannot carry, and what would be needed to carry it. |
| Decision | A verdict with nothing behind it, or none. | A verdict with evidence, but what was measured and what was inferred run together. | Evidence, inference and unknowns are kept apart, and the next test named is one whose result could reverse the decision. |

Times come from the student's own computer clock, and a student can edit a notebook file by hand. Treat the times as a guide to the order and pace of the work.

## What the tool cannot stop

This is a static web page. The instructor key is computed in the browser from the code, so a student who reads the source, or who simply opens the For instructors page, can see it. The page asks them not to, and the notebook records what they actually did. A student can also start a fresh notebook under the same code, which clears the record that the debrief was opened, and the fingerprint is a checksum that ties a report to a file, not a seal. If the answer must be secret, mark the method and the reasoning rather than the number.

## Suggested exercises

Each fits one or two hours.

1. **Scouting.** Starting from the given method, identify every peak with as few injections as possible. Hand in the peak table and the injection count.
2. **Model and predict.** Run two scouting gradients, fit the retention model, predict a method with critical resolution of at least 2.0 and the shortest run time you can find, then inject it. Report predicted and observed retention times and explain the difference. (Measuring the column volume with the unretained marker, rather than using the estimate, is the point most students miss.)
3. **Selectivity.** Hemp case: find conditions that resolve d9-THC from d8-THC and CBDA from its neighbours on two different columns. Explain which variable did the work.
4. **Calibration.** Calibrate over a hundredfold range. Compare unweighted, 1/x and 1/x2 fits using the residual plot, and state which you would use for a minor analyte and why.
5. **Is the method stability-indicating?** Stress a standard and the sample under acid, base, oxidation, heat and light. Show whether degradation products are resolved from the analytes, using spectra and, where it helps, the mass detector.
6. **The lot decision.** Full exercise: develop, show suitability, validate what you can, quantify, and write one paragraph that accepts or rejects the lot and says how sure you are.

## Accessibility

Every chart has a table carrying the same information. All controls work from the keyboard; charts zoom with plus and minus and pan with the arrow keys. The pages are scanned automatically for WCAG 2.1 AA violations at desktop and phone widths in both themes as part of the test suite. An automated scan is not a substitute for testing with the people who will use it.
