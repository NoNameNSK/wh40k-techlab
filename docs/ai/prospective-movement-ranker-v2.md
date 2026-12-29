# Prospective movement V2 (disclosed development, predeclared)

The previous long-horizon movement study did not pass coverage; no model was
fit. This is a separate prospective study, not retroactive tuning of that
study, independent outcomes, or runtime promotion. The new source selector
was fixed and performing source replay/selection only, before counterfactual
branch labels existed, when this plan was sealed:

`.practice-artifacts/prospective-movement-ranker-v2-predeclared/plan.json`
SHA-256 `d3c6daeb97a4ca0d6adc524837b758a16cc0c52a90341e234969a3fa7ff9a1e5`.

## Sources and tactical distinction

Twelve fixed source parent assignments, ten terminal parent tapes expected
(five train/five validation); original two incomplete parents remain in the
assignment manifest but cannot contribute labels. No replacement or
assignment changes. One opportunity per parent under the predeclared
selector (first 12 actual owned Movement reform/request decisions,
engine-legal reform vs phase request, assigned nonhome objective or visible
assigned enemy attack target, positive progress at least .25 inch; current
objective feasibility vs future staging prioritized by fixed parent parity,
then earliest window and action hash). This procedure does not consult
continuation wins, VP, later goal arrival or opponent casualties.

Each comparison forks the same exact source prefix with two fixed common
seeds. Each first action must be legal under the recorded source and current
engine. All four branches must reach the same comparable two-opponent-turn
end scoring endpoint, or all true terminal, and replay exactly. A failed
prefix, unfinished branch, mismatched endpoint, or unpreviewable action
excludes the whole decision, never creates a negative label.

Distinguish actual objective arrival and control from useful combat staging:
first-action progress is a selection criterion, not a reward. Actual plan
success is tested through next scoring windows (assigned unit alive,
in range, contributing, controlling, retained at next opponent window).
For an assigned enemy target, actual accepted matching attack proposals
and conversion of staging to that attack are separate diagnostics.
**These are not interchangeable denominators.** No geometry-only reward,
and no claiming that a proposed attack necessarily hit or destroyed its
target. A successful local objective can lose VP elsewhere, and a movement
that does not reach a target immediately can create a later winning action.

## Fixed model and split

Four interpreted legal-preview features, from the corrected balanced
legacy plan, raw bounded coordinates: taskProgress,
assignedObjectiveOCGain, holderCoverageGain, combatOpportunityGain.
No hidden information, future dice, or outcome-derived features; fixed
independent preview seed. Actual historical continuation styles in each
branch are preserved.

Fixed external movement-only correction to frozen V4 score:

```
score = frozen_score + cap * tanh(dot(w, features))
cap in {1, 2}; L2 in {.1, .5}
```

100 deterministic gradient steps from zero, learning rate .15 decaying by
sqrt(1+epoch/25). No scaling or normalization. This 4-point grid is frozen
before new labels. Controls are the actual corrected legacy incumbent
heuristic and unchanged frozen V4 residual (SHA
`74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc`).
Only legal ordinary owned movement choices, not other phases or reactions.

Average the two actual seed outcomes within one decision before ranking
alternatives: actual long VP margin for comparable nonterminal branches;
terminal actual win score for all-terminal branches, never mix. Ties
excluded from training preferences. Every informative train parent has
equal total weight, not every branch/seed/window. The previous six old
train decisions may enter fitting only after exact current legal-preview,
feature and prior/frozen score parity for all 22 old alternatives. Old
five validation decisions maintain their role and are negative guard and
diagnostic **only**, never reassign/rank/grid-fit on them. Historical source
data and prior no-fit report hashes pinned.

## Predeclared coverage/selection

- At least four prospective exact admitted parents per split.
- At least three distinct informative prospective train and validation
  parents and five informative combined train parents.
- Strict fresh parent-weighted long VP regret improvement against **both**
  corrected legacy and frozen V4, with no worse represented terminal regret
  against either. If all fresh held groups are terminal, strict terminal
  improvement against both instead.
- At least two improved fresh validation parents versus each control;
  no fresh parent deterioration >2 VP or terminal win regret increase.
- Historical validation guard disqualifies any candidate with aggregate
  terminal regret worse than either control, aggregate long VP regret
  more than 1 above either, or any old parent long VP mean regret more
  than 2 above either. It is not used for model ordering.
- Among passing candidates select only by fresh parent-weighted long VP
  regret (terminal if all terminal), terminal regret when represented,
  informative accuracy, smaller cap, stronger L2. No further tuning,
  retrying a favorable result, or replacement when coverage falls short.

At most five prospective validation parents are available: these paired
conditional opportunities remain underpowered for robust game-strength
claims. Any passing model is a candidate for separately predeclared
disclosed full games; **not a default promotion or independent admission**.
If no pass or inadequate data, retain current behavior and report actual
reason.

## Evidence and standalone implementation

- Source selector/branch collector:
  `scripts/practice/movement-confirmation-combined-opportunities.ts`.
- `scripts/practice/prospective-movement-features-v2.ts`: explicit finalized
  selector/summary/dataset SHA, exact source identity/prefix/label evidence,
  immutable source partitions, 22 old feature/prior previews current parity
  gate; no gameplay source modification.
- `scripts/practice/prospective-movement-ranker-v2.py`: fixed gated grid,
  parent-balanced actual long VP/terminal regret, per-parent results against
  both controls, past validation negative guard only, goal/attack/first
  scoring-window diagnostics and source execution style. External experiment
  only.
- Syntax and synthetic controls passed: deterministic train-only fitting,
  opposite-seed differences average to ties, parent regret comparison,
  missing-window denominators, no validation fitting.

Real result pending final sealed source branches. No independent or pilot
results are in these source files or used in decisions.

## Actual results (sealed source, no nomination)

The source selection completed all ten terminal parent tapes, 3,010/3,010
exact commands, ten legal movements versus phase request slots (5/5).
All selected slots were objective goals: 3 immediate current-objective,
7 future staging toward an objective, **zero assigned attack-target
staging**. The branch run attempted all 40 planned branches: 39 exact
complete, 3,950 continuation commands. One train parent's comparison
(parent1) was excluded wholesale because the branch stopped in a real
unresolved Fight/terrain Overrun window. No replacement or rerun. Nine
admitted distinct parents (4 train/5 held), 18 two-opponent-window seed
groups (8/10), no prospective terminal endpoints.

Source identities:

- selection raw SHA `ccfe97872680d0c60fe9aa0dabc6427d0c797f361fa6384150e2ac1ad1412540`
- source plan canonical SHA `1a579a0436539daa9dd3a6ee9ad54a58abd9046e4783c62a79d13f4438a7f74c`
- source split SHA `aa721cfc44f497b759c380444156766252afe608c10bcefde9995d3778e67e11`
- comparison dataset raw SHA `1f5a3b131f2e705f8f066bb8fff9579f0cc65e1e81c556619d0a59b799247149`
- source summary raw SHA `67fe14359d3ec332913975c00f6eefbb611f7b75532054f177d3577448862920`

Reembedding on the frozen corrected runtime rebuilt all 22 historical unique
legal alternatives with exact full V4 feature, heuristic and frozen-score
parity. All nine admitted fresh decisions reembedded both legal actions,
no further exclusions. Feature dataset SHA
`69b98957e1446049d959ba13cc28c73a3a873c72a964cce654694939bab7c057`.

| Split | Decisions | Parents | Informative decisions | Informative parents |
|---|---:|---:|---:|---:|
| Historical train | 6 | 5 | 4 | 4 |
| Historical held | 5 | 4 | 3 | 2 |
| Prospective train | 4 | 4 | 4 | 4 |
| Prospective held | 5 | 5 | 5 | 5 |
| Combined train | 10 | 9 | 8 | 8 |

All predeclared coverage thresholds passed; four model variants fitted.
**All four failed the strict fresh gain gate, no nominee and no runtime
change.** Both incumbent and frozen V4 chose the optimal movement in all
nine prospective decision means, including all five held parents. All four
new fits made exactly those same choices, so strict gain is mathematically
unavailable on these observed binary decision comparisons.

| Fresh held metrics | Legacy heuristic | Frozen V4 | Each of four fits |
|---|---:|---:|---:|
| Parent-balanced long VP regret | 0 | 0 | 0 |
| Mean long VP margin | -1.2 | -1.2 | -1.2 |
| Informative optimal choices | 5/5 | 5/5 | 5/5 |
| Mean first-opponent-window VP regret | .1 | .1 | .1 |
| Terminal regret | not measured | not measured | not measured |
| Improved held parent versus both | — | 0 | 0 |

All historical negative guards passed without changing their decisions; no
old movement problem was fixed. Neither fitting nor validation accessed
independent/pilot outcomes. A repeat of all five fit report JSON files was
byte-identical. Main report:
`.practice-artifacts/prospective-movement-ranker-v2-fit/report.json` raw SHA
`94dd85c7e02e6335b618de9995f7d87241ec2bf788f1ab5a931a273bcda5b90c`.
Artifact SHA for each rejected fit:
- cap1 L2.1 `d70e8f8ffda98ab140ac39a4810a04a561a0a2dcc77d26ec6654b3a4ff96a502`
- cap1 L2.5 `23bfe18a39b28914d25e176cf93c9b0efd816c3ee707f7a8be2a65e2cb19c964`
- cap2 L2.1 `8a2cc2057f851f530e3a68f3f5562f5773dd81b971faef98717e82466c39e9e6`
- cap2 L2.5 `6d3a6ae52a863b7019d86081b3340aa3d976ad9786a9015e35e49cdf3db4eaf7`

The nine observed movement-vs-phase-pass choices were **too easy for both
controls**: move improved long VP in 16 of 18 seed-level pairs, tied one
and lost one; all nine seed-averaged decisions favor move. Endpoint assigned
objective success differed in only two seed pairs (one movement improvement,
one deterioration, 16 ties), showing local endpoint control is not a
complete explanation for the VP differences. With no actual attack-target
staging selections, this does not establish competent staging to attack.
The next useful experiment should predeclare *competing distinct legal
destinations*, or a movement action versus another legal movement by a
different assigned unit, rather than simply advancing the phase. Select
from the same actual mask, stratify objective capture/denial, holding and
replacement, combat staging, lead/deficit and urgency without consulting
later outcome labels; compare common-seed actual continuations. This will
test prioritization and role-plan execution rather than a trivial decision
to move at all. Preserve this negative result and do not widen the current
grid or select only unfavorable held decisions.
