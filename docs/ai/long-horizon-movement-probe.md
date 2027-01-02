# Movement: longer-horizon disclosed diagnostics

This experiment is a separate development probe, not a change to the current
candidate, independent strength gate, or default behavior.

## Hypothesis and predeclaration

For this tabletop game, movement is useful when it secures the planned
scoring position, keeps the unit available, preserves required holding and
replacement, and creates the next useful combat opportunity. Moving closer
alone is not a success metric: the opponent may remove the unit or prevent
the intended mission. A one-response score can miss value occurring after
the next friendly turn, so we compare the **same legal movement and pass**
alternatives through two complete opponent turn-ending scoring transitions,
or true terminal. Longer-horizon actual VP margin and terminal win outcomes
are separate labels. Immediate goal progress, actual objective contribution
and control, retention between scoring windows, and first opponent-window VP
are diagnostic only. Never reward proximity in lieu of game outcomes.

Immutable predeclaration:
`.practice-artifacts/long-horizon-movement-v1-learning-predeclared/plan.json`
SHA-256 `7a5a3c00e55899b50bb59024ac26e725a8962219015071b443a52b38c2cdc0d9`.
Collector declaration raw SHA
`307c5b42b3eca8b4cabde2e32afcf12f84850c8d93e4ceadcfeaa20ff2f74ff4`
(canonical `ed1a3f0d6dc5cdb9ac7c2c8c34587fa68e82341c6c299e00e9a44b2bb76e87e0`).
Split SHA `6e48360d7535f8a960da35f0e8b3dcd5e26e04d145121904c014e3a4c81b2525`.
The collector fixed 11 movement/pass decisions from old disclosed diversity
and role-onpolicy training sources **without interpreting outcomes**, two
common seeds each and two first-action alternatives (44 branches maximum).
Original parent splits: six train decisions from five parents, five
validation decisions from four parents; no reassignments or replacement.
Only exact replayed legal branches with common endpoint type across both
alternatives/seeds qualify. Actual historical continuation style and allocator
are retained, not assumed identical. No independent/closed/pilot sources.

## Candidate capacity and controls

The fixed baseline is the corrected legacy balanced heuristic. The second
control is the unchanged frozen V4 model
`74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc`.
The same masked observation and legal previews produce features for both
actions, using corrected legacy planning and fixed independent preview
seed. Neither previous outcome nor future dice are inputs.

A single fixed, deliberately low-capacity correction on frozen V4 for an
ordinary owned Movement window (no pending reaction), comparing legal
`reformUnit` and phase pass actions:

```
corrected_score = frozen_V4_score + 0.5*tanh(dot(weights, raw_features))
```

Four interpreted bounded coordinates, no normalization or rare-feature
amplification: taskProgress, assignedObjectiveOCGain, holderCoverageGain,
combatOpportunityGain. No feature/algorithm selection from validation, no
hyperparameter grid. 100 gradient steps, learning rate .15 decaying by
sqrt(1+epoch/25), L2 .1, zero initialization. Within a decision, average the
two common-seed actual long VP margins (or terminal win scores) before
deriving one informative pair; ties omitted. Equal total weight per
informative train parent, not per branch or per scoring window.

Strict exploratory gate before fitting: >=4 informative train parents and
decisions, >=3 informative validation parents and decisions. A resulting
probe must lower parent-weighted long-VP regret against both controls (or
terminal regret if all held groups terminal), with no deterioration on any
represented parent and endpoint and improvement on at least two validation
parents versus each control. Missing terminal evidence cannot be reported as
an improvement. No candidate nomination under inadequate data, and **even
if all exploratory conditions pass, no deployment or nomination from this
small dataset alone**: require new predeclared disclosed confirmation on at
least eight fresh parents with more varied scenarios and movement windows.

With four held parents, even four same-sign improvements have one-sided
sign-test p=0.0625; 44 branches are not 44 independent observations.
Consequently provide paired per-parent regret, seed sign agreement, actual
goal/replacement/holding window metrics and denominators, and separately
state incomplete/terminal coverage. Do not infer general strength.

## Reproducible implementation

- `scripts/practice/long-horizon-movement.ts`: source collector owned separately.
- `scripts/practice/long-horizon-movement-features.ts`: actual legal
  masked-preview reembedding, explicit final source summary/dataset SHA,
  exact branch/endpoint source verification, no gameplay changes.
- `scripts/practice/long-horizon-movement-probe.py`: fixed exploratory fit
  only on qualifying disclosed train parents. Reports both controls,
  separate long/short/terminal and actual goal-window diagnostics,
  per-parent comparisons, and excluded decisions. Cannot nominate a model.
- Syntax and synthetic controls verified: deterministic fit, rejects
  validation fitting, averages opposite-seed outcomes as a tie, bounded
  score correction and missing-window metrics. These are not game results.

Actual source collection and analysis must complete under the locked
gameplay fingerprint before measuring real performance. If that runtime
changes, do not silently mix semantic versions or rerun selected successes.

## Actual results and decision

The collector completed all 11 predefined source decisions, 44/44 exact
branch replays and 3,836 commands; 22 seed groups, 12 train/10 validation,
16 two-opponent-window and six terminal. Dataset SHA
`e7397d1ca11831f8f98ac33db60e441d53b85fdf705c704617461f13212f2003`;
summary SHA
`bd435078afb5e77d15356c7ff46dc6fa56731eda3d3b424946d69b1e158edc9e`.
All 11 decisions reembedded with both legal current masked previews, zero
exclusions. Feature dataset SHA
`ad875f1a718edb0b08c5a02b3a86a1bdc880e2d4067da27a910e485f71e5a995`.
The actual corrected engine and collector source fingerprints matched.

| Coverage | Train | Validation |
|---|---:|---:|
| Decisions | 6 | 5 |
| Distinct parents with comparisons | 5 | 4 |
| Informative decisions (mean pair outcome across seeds) | 4 | 3 |
| Informative parents | 4 | **2** |
| Predeclared informative-parent minimum | 4 | **3** |

**Coverage gate failed. No fit, no weights, no nominee, no runtime change.**
Repeated the complete coverage report byte-identically. Report SHA
`95afba66bcb7b67e717579562eebfd33bc1777011d8ca3f48dc1a6ee1b6daa35`.

Among the five validation decisions, both corrected-legacy and frozen V4
choose exactly the same actions. Parent-balanced two-opponent-window VP
regret is 1.125 for both, representing two parents; terminal regret is zero
for both, representing two different parents. Only one of three informative
validation decisions is optimal. The first opponent-window VP diagnostic
shows regret 1.25 over four comparable decisions, one missing; it does not
capture both long-horizon ranking errors. On train, parent-balanced long
VP regret of frozen V4 is 0.5 against heuristic 0.25, informative optimal
2/4 vs 3/4. This small development dataset supplies no affirmative evidence
that the current residual improved movement.

The two nonoptimal validation decisions are both on role-onpolicy parent4:
move versus pass long-VP margin differences -1/0 and -4/-4 on the common
seeds. Their frozen V4 move-pass score margins are approximately +1.720
and +2.800; even the maximum pair-score alteration 1.0 under the sealed
0.5 correction cap cannot reverse either. Thus even adequate sample
coverage would not make this particular bounded probe able to fix those
observed errors. This is a negative capacity diagnosis, **not** an
authorization to enlarge the cap or tune these validation windows.

Actual assigned-goal arrival plus contribution plus control improved on
four paired seed windows. Two of those scored four fewer VP across the
two-opponent-window endpoint, and the other two tied terminal win outcomes.
Moving into the intended scoring position is important but not sufficient:
a local task can succeed and still lead to a worse global game result.
Two decisions also reverse outcome ordering between common seeds, reinforcing
why seed repetitions cannot be counted as independent parent evidence.

## Next movement experiment, not yet executed

Collect new parent windows with frozen partitions **before outcomes**. At
least eight fresh disclosed parents for confirmation should represent several
roster/mission/layout combinations and both seat assignments, not repeated
windows from one game. To support any further fit, use a separate group of
fresh training parents as well; do not recycle this held validation as fit
data or select parents by effect size.

Prioritize one predeclared movement window per parent from each feasible
mechanism: primary scoring/denial, protecting the next holder, replacing an
unavailable holder, coordinated combat staging, and a late-score deficit
versus lead. Include a planned pass as control and competing legal
movement **destinations**, not only reform versus phase pass; use the same
source snapshot and common future seed for each alternative. Explicitly
record the assigned unit, target/objective, relevant scoring window,
actual reach/control/hold/succession through the next two scoring windows,
and real VP/terminal outcome. Balance/stratify source windows by roster role,
mission urgency and opponent style, preserving all eligible slots incl
noninformative/failed ones. Predeclare larger samples and tighter
candidate-capacity tests on new train windows (not these errors), then
require a separate held-parent comparison before proposing any runtime
change. Goal geometry remains a diagnostic, not a substitute reward.
