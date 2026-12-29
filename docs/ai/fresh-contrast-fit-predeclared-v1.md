# Fresh observable contrast ranker: immutable fit protocol v1

This protocol was sealed before any new paired continuation outcomes were
read or fitted. It uses the already-declared five masked features and the
unchanged corrected legacy score. It is not a candidate admission, a fit
result, or a promotion.

- Machine preregistration: `.practice-artifacts/fresh-contrast-fit-prereg/plan.json`
  SHA-256 `68cd53a214a1c2dddc9af0e40468f08a0c621d9d0d2f8d94a678a392b98e9094`.
- Python source: `scripts/practice/fresh-contrast-residual-fit-v1.py`
  SHA-256 `fac37fa598fe9f24bf7f6f42e062bafab1396d2aa4ef811e31bba9ba0050c38e`.
- Fixed fresh parent plan, split and selector declaration hashes are
  embedded in the preregistration. Common continuation seeds
  **1939003, 1939033**. No old held, pilot or independent outcome access.

## Model, objective, and coverage

Exactly four presets: caps 1 and 2 crossed with L2 .2 and .5. Score is
legacy heuristic + cap × tanh(dot(w, the same five raw [-1,1] values)).
Training is full-batch equal-parent binary pairwise logistic preference
loss plus L2/2 × sum(w²). For each exact pair, average the two actual
common-seed labels (long nonterminal VP margin or true terminal win
score); only preference direction is used. Exact ties do not train, but
remain in evaluation. Zero initialization, 100 steps, learning rate
.15/sqrt(1+epoch/25), no normalization, no added features, no
family-specific model, no label magnitudes or seed pseudoreplication.
Prediction ties use deterministic ascending action SHA. Fit only
informative TRAIN parents, never validation.

Before any actual fit: all24 declared parents accounted for; exactly two
alternatives and two complete exact common-seed branches per admitted
parent; a common second opponent turn-end endpoint or all true terminal
for each pair. Exclude any partial or mixed endpoint, no substitutions.
At least six admitted per split, three informative distinct parents in
each family/split, two scenarios in each family/split, and two informative
parents with relevant observed feature contrast in each family/split
(attack coordinates 0/1; mission 3/4). Failed coverage writes no-fit
report only. Pre-label selection and prior generation-only whole-game
screen must already pass.

## Independent controls within the held development comparison

Recorded legacy is the exact recorded first action. Generation-only pair
is unchanged legacy heuristic argmax on the two legal positions, not a
claim about the whole policy. Also record actual generation-only policy
choice; if third action, unmatched and no invented label. For at least
three matched held parents each family, require nonworse endpoint regret
on that matched subset as in prior preregistration. Actual corrected
legacy controls are preserved in source export; these do not replace the
recorded baseline.

Strict lower parent-balanced held nonterminal VP regret against **both**
recorded legacy and generation-only pair; if all held terminal, strict
terminal regret improvement. No worse represented terminal regret
overall or by family, no family aggregate long VP deterioration. At
least two distinct held improved parents, including one of each family
against each control. No individual held deterioration >2 VP at
nonterminal or >0 terminal regret. No seed/windows treated as separate
parents. Eligible preset order: primary held regret, represented terminal
regret, minimum family informative accuracy descending, smaller cap,
stronger L2. No tuning or later feature changes if coverage or gates fail.

## Added actual plan-execution and holder-safety gates (not fit labels)

These are independent held gates, not additional features or training
labels. Compute on each exact branch at the true endpoint, then average
two seeds per parent and weight each parent equally. Against BOTH
controls require no degradation in each assigned family and aggregate:
- Attack execution success is at least one actual matched resolved
  attack with exact source and target weapon/pool attribution and a
  positive actual hit, wound or loss; alternatively a matched successful
  charge with actual positive displacement. Mixed/unresolved attribution
  cannot establish success. A declaration, placement, distance, or
  prospective LOS does not count. Keep actual matched declaration,
  resolution and successful charge-displacement counts separately.
- Mission execution success is actual selected source contributor on
  assigned objective with our controller (deny task: controller not
  enemy and actual living source contributor); or real new holder
  replacement after the source was itself an initially contributing
  holder, with our controller and actual living new contributor.
  Existing/suggested future replacement, sticky control without
  contributor, and range or movement alone do not qualify. Retaining or
  gaining a real contribution is observed goal execution, not predicted
  VP. An initially held assigned objective has our actual controller
  and living contributing holder(s); endpoint preservation requires
  own controller and living contributor(s). Require mean assigned-goal
  success and initial holder retention nonworse overall/by family,
  with no parent-level new loss of an initially held assigned objective
  against either control. Undefined assigned goal/holder denomination
  excluded explicitly, never credited as success.

Endpoint evidence comes from exact engine transition audit windows:
actual fixed target/source identities, actual matching combat events,
source/end assigned objective contributor IDs, controller and actual
holder/new successor IDs. The evaluator verifies consistency of proof
fields and does not use mere geometry as achieved execution.

## Normalized finalized input contract

Separate source exporter/joiner must bind the exact pre-label features,
selection and exact branch audit files; verify raw SHA and identities,
all selected first actions and exact legal replay before producing
`fresh-contrast-fit-input-v1`. The fitting script opens no actual
parent/branch directories and only accepts one caller-pinned finalized
normalized JSON. Top-level fields:
`version, sourceParentPlanSha256, sourceSplitSha256,
selectorDeclarationSha256, selectionSha256, branchPlanSha256,
branchSummarySha256, featureExportSha256, preLabelCoveragePassed,
fullyFinalized, noIndependentInputs, seeds, featureNames,
generationOnlyScreenSha256, generationOnlyScreenPassed, rows`.
Rows account for all 24 fixed parent assignments and include
`parentGameId, split, family, scenarioId, actor, admitted`. Excluded
rows carry `reason` and no alternatives. Admitted rows additionally
need `sourceExact, firstActionsExact, sourceVersion,
sourcePrefixSha256, sourceMaskSha256, sourceFileSha256,
branchAuditSha256, featureRowSha256, sourceUnit, targetUnit,
assignedObjective, assignedTask, recordedLegacyActionId,
generationOnlyActualActionId, alternatives` (target/goal nullable
when absent). Generation-only pair is computed from base score and
action SHA, not fitted or supplied outcome-based. Original actual
generation-only/legacy control proof stays in pre-label export.

Each alternative: `actionId, base, features, branches`. Two common
seed branches include `seed, actionId, status, exact, endpoint,
opponentWindows, outcome, tapeSha256, windows, combatEvents`.
Source/end windows are exact evidence from real branch auditor (same
source in all four branches). For objective-bearing units require
`objective, controller, unitAliveOnBoard, objectiveInRange,
contributing, objectiveContributors, holderUnits, sourceHolders,
successorUnits`; absent objective may be omitted/null. Actual combat
event structure follows existing exact attack-staging auditor:
`matched-attack-declaration` with action, `matched-attack-resolved`
with pending source-target and exact or mixed pool attribution and
hits/wounds/losses, `matched-charge-declaration` with action,
`matched-charge-finished` with charge and displacement; all versioned.
No branch labels if partial. Source joiner must retain raw artifact
hashes and verify first accepted action, actual complete tape and exact
replay, and the pre-label five feature coordinates/base unchanged.

Future explicit command (not run):
```
python scripts/practice/fresh-contrast-residual-fit-v1.py fit \
  --prereg .practice-artifacts/fresh-contrast-fit-prereg/plan.json \
  --prereg-sha256 68cd53a214a1c2dddc9af0e40468f08a0c621d9d0d2f8d94a678a392b98e9094 \
  --parent-plan .practice-artifacts/contrast-curriculum-v1/plan.json \
  --dataset <finalized-normalized-input.json> --dataset-sha256 <exact-input-sha> \
  --out <new-empty-output-dir>
```
A successful conditional fit only nominates weights, not a runtime
artifact. A separate predeclared actual disclosed whole-game screen
and independent 15-pair/60-game gate are subsequently required; any
failed pre-label/fit/screen gate leaves the incumbent unchanged.

## Actual final frozen fit

Normalized evidence SHA256
`e11252aebe2b305783976223a0f2d098ba2a516288c0d3cec583c77527f4d1d5`.
88/88 exact branches, 22 admitted parents (two predeclared source
no-opportunity exclusions), 9966 commands. Informative contrast coverage
passed all four family/split cells (train attack5, mission4; held attack6,
mission6; four distinct scenario groups per cell). The separate independent
normalizer replayed every accepted branch and verified actual events.
All four fixed fits executed with no other hyperparameters or post-hoc
threshold changes. Each chose **the same 12/12 held actions** as both fixed
controls. Parent-balanced held regret 1.9166667 VP (attack .5833333,
mission 3.25), informative accuracy 10/12; actual family execution attack
.4166667, mission .1666667, goal .0909091, holder .75, all unchanged.
The required strict improvement over BOTH controls and distinct improved
held parents was absent in every preset. **No nominee. No runtime model,
new default, disclosed whole-game screen or independent strength test.**
A deterministic repeat produced byte-identical report SHA256
`cd76c9f71a39f20bf658b85139d0981ede48d42c11b359f9c2c4cd1faa59cf3b`.
All candidate gate failures/weights are audit evidence only. Do not reuse
this held cohort for training or alter the gate. A separate source-only
curriculum can require balanced positive and negative observable endpoint
contrasts rather than sampling primarily positions that lose an existing
lane/holder. That rationale was known from the frozen pre-label features
before current continuation outcomes. No closed outcomes consulted.
