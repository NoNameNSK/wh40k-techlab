# Competing legal movement endpoints: target-aware ranker design v1

This is a predeclared **disclosed development** design. No parent selection
outcomes, branch labels, generation-only screen outcomes, independent or
pilot results were consulted when writing it. No runtime score or model
is changed.

Immutable preregistration:
`.practice-artifacts/target-aware-competing-endpoint-v1-predeclared/plan.json`,
SHA-256 `73325cc530d8d55e1d32ee91e12d215c495202c34a1b14c812db63b0558b449c`.

## Why competing endpoints, not movement versus phase pass

The last disclosed movement-versus-pass study saturated the existing
heuristic: both fixed controls already chose all nine seed-averaged optimal
moves, every new model made exactly the same validation choices, and no
attack-target staging slots occurred. Another classifier of "move at all"
would not answer whether the bot executes a roster plan, chooses the right
position, and preserves the next scoring unit while enabling attacks.

The new parent plan fixes 16 full legacy games (eight train/eight held),
four verified disclosed roster/mission families. Parent IDs
attack-staging-v1-parent-0..15, train 0..7, validation 8..15. Each split
has four attack-staging and four mission-staging assignments. The
immutable source parent plan canonical SHA
`462fb1679020a7e527ccc0f0238e0ea6ab0806f1e2ae9c3d8e62475ec0296843`,
raw file SHA `8e065aaad6c44740fc5642c5dd931e5ee374db5de6f23f9b62b0a7bef233b298`,
split SHA `01b9d05f7d2d85399303a1cdcbd8e4fc90c98078567aafe0524851abc406502a`.
No old split is reassigned; historical outcomes remain diagnostic only.

Selection is predeclared: examine first twelve assessed actor's ordinary
normal reform decisions in the assigned family. Same living unit, same
mask, same specific known target or assigned nonhome objective, original
legal baseline reform versus distinct target-aware **authoritative legal**
reform endpoint differing >=1 inch. Never substitute a phase pass, another
family or another favorable outcome. Earliest eligible slot, then fixed
prototype rank and deterministic action tie-break. A target hypothesis is
not proof of a future attack. Preserve exactly these source choices,
including no-opportunities/incomplete branches in the report. Same two
fresh common seeds (1824003,1824033), four branches per admitted parent.
Each must exact replay to a complete second opponent turn-ending scoring
window, or true terminal, with same endpoint type. No partial labels.

## Proposed features: legal-preview observations, not damage or distance

The detached SoftCombatIntent prototype is **generation only**, base
`6edd769b08d62df351e5e7ecb7e8e5051ce705f1`, patch SHA
`7db6162dba2f5d2cf909e7f2e221aa3d7ab596b22ccb9896504987bf0b55839c`.
It generates at most two target-aware endpoints per unit; the score remains
unchanged. Its range+movement tags can shortlist potential endpoints but
are not route or declaration proofs. The proposed ranker must never treat
`own-move-lower-bound` or `later-own-move-lower-bound` tags alone as
achieved attack access. No raw distance reward and no printed expected
damage, expected removal or inferred future casualties in this model.

Both alternatives are independently accepted by engine preview from the
same seat-masked snapshot; derive the source plan once with recorded style.
Only current public board, chosen unit/target, equipped printed profiles,
actual control/contribution, and known restrictions may be read. No
future actual randomness, private choices or labels as inputs. Five signed
raw bounded features, same definition for either alternative:

1. **attackAccessGain**. For a fixed visible target, let C be an actual
   conservative same-turn declaration existence witness, let N be a
   conditional stationary-board next-window lane witness. Use
   `(2*delta(C)+delta(N))/3`. For C require known equipped printed range,
   count, base-distance, engine visibility and current retreat, advance,
   actions and target permissions. Only certify a legal attack
   declaration after real deterministic public engine transitions to the
   actual appropriate phase. Never patch a phase, invent opponent passes,
   read future roll outcomes, or assume a charge succeeded. If unresolved
   reaction/randomness precludes this proof, C=0 means no witness, not
   impossible. For charge the engine eligible-target/declaration check
   is only declaration possibility, **not successful charge distance**.
   N means a concrete engine-legal movement endpoint with known printed
   range/LOS or known charge-target geometry, alive unit before round 5
   and no known next-turn prohibition, conditional on the board/target
   remaining as observed. It is not legal next-turn attack proof or a
   guaranteed route after enemy movement. No hypothetical next move by
   just adding printed movement to range. Report unknown separately.
2. **targetMissionDenialAccessGain**. Access gain times publicly
   established objective relevance of that target: fraction of nonnegative
   plan objective weight where enemy actually controls and the target
   actually contributes. This is access to a mission-relevant target,
   not a prediction of removal, denial, VP or damage.
3. **safeThreatExposureGain**. Reduction in fraction of distinct visible
   known enemy units with a static printed-range/LOS or eligible charge
   geometry witness against the moved unit. Fixed known-source denominator
   from prestate; unknown is not unseen damage. Current/observed only,
   no adversary future movement assumption.
4. **missionCoverageSafetyGain**. Actual engine objective control delta,
   weighted by pre-plan nonnegative priorities, doubling known home/
   coverage-essential goals. Objective coverage score: .5 actual
   controller ours, +.25 actual control with living contribution
   (including proven replacement after prior holder loss), +.25 positive
   normalized friendly-vs-enemy OC edge when actually controlled. A sticky
   marker without a living contributor is not proof of holding the next
   scoring window. No projected points or assumed future replacement.
5. **assignedTaskCompatibilityGain**. For actual hold/capture/deny/mission
   assignment, change in average of actual controller ours and actual
   controller ours with that moved unit contributing. For engage /
   fire-support, use access gain only for the fixed **assigned** target,
   not arbitrary proximity to any enemy. Other roles unsupported neutral
   zero. Diagnostic task/role and target identity are retained.

All coordinates clipped to [-1,1], no normalization or rare-sample scaling.
Unknown feasibility is absence of a certified positive witness, not
negative opponent evidence. Do not exclude a legal pair for zero/equal
features, inconvenient labels or no realized hit; if relevant features
cannot contrast, fail the predeclared coverage gate rather than invent.

### Verification before any feature extraction

A standalone feature implementation should prove, without game outcomes:
- exact input/mask unchanged and hidden opponent private info invariance;
- same-unit two accepted legal endpoints and one fixed target or goal;
- visible in-range versus hidden/out-of-range target negative controls;
- movement lane with blocked terrain and charge reachable-geometry but
  unresolved future permission not credited as actual legal attack;
- no later-window witness after round five, actual unavailable equipment/
  unit, known action/retreat restrictions;
- occupied home-control loss, sticky no-contributor, actual legal
  replacement, role/target mismatch, unknown target/profile cases;
- finite feature schema, deterministic seeded preview and exact unchanged
  heuristic score for a common action regardless of generation switch.
No runtime integration or outcome-dependent feature changes here.

## Small fit and fairly defined controls

Fit only one bounded correction on the unchanged corrected legacy
heuristic for ordinary same-unit competing reform endpoints:

```
score = base_heuristic + cap * tanh(dot(w, five_raw_features))
cap in {1, 2}, L2 in {.2, .5}
```

100 steps, lr .15 decayed by sqrt(1+epoch/25), zero initialization,
no normalization, no family-specific models. One paired preference per
parent after averaging both common-seed actual VP margins (nonterminal)
or actual terminal win score (terminal). Ties omit preference. Equal
informative train parent weight; never treat seeds/windows as independent.
Only new train parents 0..7, never old validation/pilot/closed outcomes.

Controls:
- **recorded legacy** original action in each pair (known real policy
  choice on the source game), with its paired measured label;
- **generation-only pair** unchanged corrected heuristic argmax over
  these exact two legal endpoints, deterministic action-hash tie. This
  measures the score's choice once both are available, **not** complete
  generation-only policy performance;
- actual generation-only policy same masked input and limits, record
  whether its choice belongs to pair. If a third candidate is chosen,
  unmatched; never substitute invented labels. Require nonworse regret on
  matched subset if at least three matched held parents per family;
- frozen V4 only if exact current feature/version parity is verified,
  diagnostic, not incumbent or training/selection target.

The separate predeclared **actual generation-only full-game** screen is a
required gate, plan SHA
`672fad3f19593215d1de35570b531c5b6a56514c446960f9e5ecb1b54e8058e5`.
Require all 16 terminal/legal/exact, score >=.5, mean VP >=0; at least
eight target-aware selections across four games/two families and actual
matching resolved attack or charge displacement in three games/two
families; primary mean deficit <=2VP, combined mission deficit <=3,
goal/holder rates no >10pp degradation, fallback <=2pp degradation,
p95 game-level decision p95 <=1.25x baseline+50ms, no budget overrun.
No access to its outcomes for tuning. Failed/incomplete/unavailable
generation screen means no ranker nominee irrespective of pair fit.

## Coverage, admission limits and actual future diagnostics

Require >=6 exact admitted parents per split, >=3 **informative distinct**
parents per family per split, >=2 scenario IDs represented per family per
split. At least two informative attack parents per split must have
nonzero target-specific attack/denial feature contrast, and two
informative mission parents must have mission coverage/assigned-task
contrast. Otherwise no fit; report coverage failure.

Strict held parent-balanced long VP regret improvement over **both**
recorded legacy and generation-only pair controls; if all held terminal,
strict terminal improvement. No worse represented terminal regret overall
or per family, no family aggregate long VP degradation, >=2 improved held
parents including >=1 of each family against each control, no individual
held deterioration >2VP or terminal regret. Fixed ordering among eligible
fits: primary held regret, terminal regret when represented, minimum family
informative accuracy descending, smaller cap, stronger L2. No later
grid changes or tuning on held cases.

Actual endpoint labels alone are the target; report first opponent-window
VP (not substitute endpoint if early terminal); actual accepted target
attack and **resolved matching attack** separately; actual charge
displacement, objective arrival/contribution/control, holder retention and
succession, survival, CP use and material loss. Report current vs next
conditional witness counts, attack conversion and denominators, paired
seed disagreement and per-parent/family/scenario results. A geometric
witness can fail to become an actual action and an actual local mission
success can still lose the game.

At most four held parents per family, so even a pass is only an external
candidate for a separately predeclared disclosed full-game screen.
No default promotion or independent admission from these conditional
branches. No actual ranker results at preregistration.

## Feature-only result (sealed before reading any continuation labels)

The generation-only full-game gate separately passed its own disclosed
predeclared screen (summary SHA
`a6d3ceefef5436109556281569b46c66fe15132d207f486406ef8ea211b34298`).
Its outcome is a gate fact, not a ranker training label or tuning input.
The final source selector selected 13/16 original terminal parents:
train four attack/three mission, held three attack/three mission.
Three missing slots remain assigned but absent, not replaced. All 4,912
source game commands replayed exactly. Selection file SHA
`20b66664326a19f1cb38aa76d357a92985920a9d7eaa0193d4f7b779ffdded4f`,
canonical selector plan SHA
`7ad1adbdca4e001a0d8db3b490c8ea74b1fa76d06d4f4cbee2045adec9908087`.
Both choices present at offline deployment-count cap for 13/13, proof
SHA `3a74506bacaf8d44acf9ec4e9ef03c494180ad64d1aec9573d9c75b91d5be442`.

Actual source-only feature export rechecked both legal same-unit
destinations independently from the mask, the exact unchanged legacy plan
and identical prior with/without the generation-only option. Exported all
13 pairs, zero exclusions; actual generation-only choices under the actual
600 ms budget belonged to the pair 13/13 (single pre-label run, no retries).
Feature SHA `d76389536013a06ec6075765c1e1b4e0a51d7ea571fd526da08c24e47e0cb391`.

| Split/family | Pairs | Attack access contrast | Target-denial contrast | Threat contrast | Mission-coverage contrast | Assignment contrast |
|---|---:|---:|---:|---:|---:|---:|
| Train attack | 4 | 1 | 1 | 1 | 1 | 0 |
| Held attack | 3 | 1 | 1 | 2 | 1 | 1 |
| Train mission | 3 | 1 | 0 | 3 | 0 | 0 |
| Held mission | 3 | 1 | 0 | 1 | 0 | 0 |

The predeclared contrast gate **cannot pass even if all eventual labels are
informative**: attack/denial contrast in only one distinct attack parent per
split (requires two), and mission-coverage/assignment contrast in zero
mission parents in each split (requires two). All 26 candidate successors
lack same-turn declaration witness C: either known geometry is not present
or actual deterministic own phase progression encounters an unresolved
transition. The exporter does not invent an opponent approval or phase.
Therefore attack-access differences are conditional static N witness only,
not evidence of current legal attack declarations. The generator's
distance-based staging shortlist can offer real distinct legal positions
without a new certified firing/control witness. That is a representation
and selection coverage limitation, not grounds to widen the gate or add a
distance feature after selection.

Actual verifier recomputed all 26 vectors and diagnostics exactly, tested
26 synthetic hidden opponent private-marker invariance cases, 26 missing
target cases (no positive access), 26 round-five cases (no next-window
witness), and original source/preview immutability. SHA
`96e26beeb59fa8f4f786655fc8126248c20e534cfe9092040f765e478b12b574`.
This is source-only evidence, not realized play quality.

Standalone scripts:
- `scripts/practice/target-aware-endpoint-features-v1.ts`
- `scripts/practice/target-aware-endpoint-export-v1.ts`
- `scripts/practice/verify-target-aware-endpoint-features-v1.ts`
- `scripts/practice/target-aware-endpoint-outcomes-v1.py` (joins explicit
  finalized exact labels for descriptive comparison only; refuses fitting).

No fit/no nominee on fixed impossible gate. Await actual sealed branches
for descriptive endpoint and attack/holder diagnostics; there will be no
post-hoc feature modification, family replacement, or threshold expansion.

## Actual sealed primary continuations: informative outcomes, insufficient representation

The collector completed all 13 selected paired positions: 52/52 exact
branch replays, 6,543 actual commands, 26 seed groups (24 seed-informative),
all 13 seed-averaged decisions informative. Every branch pair reached the
same two-opponent-window endpoint; **no true terminal labels**. Source
dataset `e3c82e9808f248f61a5803cb0c4d751f158c71ece82a718282eb3daec9980805`;
summary `7c727966db59971828e38549c52df9f49e579563201c9d8b6f1c1b70a232d415`;
canonical branch plan
`af4e975f4c97c19daf22d7a43ea5653181265594c06050e713dc3751069a8f08`.
The primary descriptive join reverified exact source label/selection/branch
identity and identical earlier legal-preview prior for all 13; no new
exclusions. Repeat report byte-identical. Exact report at
`.practice-artifacts/target-aware-endpoint-outcomes-v1/report.json`,
SHA `ca1d5c24c646bdc6950a24706e9b60f3d30f30ae726683fae0ece98fb0050b70`.

| Split/family | Informative parents | Distinct scenarios | Relevant informative contrast parents (minimum 2) |
|---|---:|---:|---:|
| Train attack | 4 | 4 | **1** |
| Held attack | 3 | 3 | **1** |
| Train mission | 3 | 3 | **0** |
| Held mission | 3 | 3 | **0** |

Thus **NO FIT, no ranker nomination, no changed runtime**. Informative
outcomes and parent/family counts alone cannot repair a representation
that lacks relevant contrasts. The declared coverage gate failed, as
already proved before labels.

Alternate versus recorded legal endpoint improved the seed-averaged long
VP outcome in 10/13 parents, worse in three. Train six of seven improve,
mean delta +5.857 VP; held four of six improve, mean +0.75 VP. On the
26 repeated seed pairs: 15 improve, nine worsen, two tie; five parent
comparisons have opposite ordering between the two seeds. These
conditional branch outcomes are **not independent game-strength samples**.

The actual generation-only policy chose an alternate only twice in the
pre-label source evaluation (once train, mean +1.5 VP, once held, mean
−9 VP); all actual choices matched the paired legal endpoints and its
unchanged heuristic pair ranking. Both generation-only ranking and
frozen V4 diagnostic chose identical actions in this study. On held pairs:

| Diagnostic | Recorded legacy choice | Generation-only actual/pair choice |
|---|---:|---:|
| Six held parents, mean long VP regret | 3.083333 | 4.583333 |
| Informative optimal decisions | 2/6 | 1/6 |
| Mean long VP margin | −4.833333 | −6.333333 |
| Attack family regret (3) | 3.833333 | 3.833333 |
| Mission family regret (3) | 2.333333 | 5.333333 |
| Terminal regret | not measured | not measured |

The earlier separate full-game generation-only screen passed its frozen
disclosed criteria; this conditional selected-position analysis does not
overrule that distinct result. It diagnoses possible ranking bottlenecks
when two target-aware endpoints are available, not an independent strength
claim.

Actual matching resolved attack count was better in 10/26 alternative
seed pairs, worse in four, tied in 12. Selected unit survival better in
eight, worse in two, ties 16. Assigned-objective endpoint contribution
plus control differed only once (worse in alternate), 25 ties, zero
improvements. In particular all six mission-family pairs have no relevant
immediate mission coverage or assigned task contrast. The primary stored
successful-charge-displacement metric is not interpreted here, pending
a separate auxiliary audit; no auxiliary field is a training input or
outcome label.

Four distinct parents have all five features exactly equal for both
endpoints yet nonzero mean VP differences (+1, +5, −9, +10 respectively).
A deterministic ranker on those features cannot distinguish those
specific pairs. At the same time one held alternate with conditional
attack-lane gain lost mean five VP, and another with better observed
threat-exposure feature but worse immediate objective coverage gained
1.5 VP mean. These are examples of the genuine tradeoffs in conditional
continuations; not instructions to tune those held windows.

### Next fresh designed opportunities (not yet selected or executed)

Do not simply continue the same selector based on a quarter-inch approach
difference. First predeclare fresh train/held roster/mission/terrain
assignments and visible source-role budgets with **actual observable
contrast before any continuation labels**:
- attack-focused legal same-unit reform endpoints where a **specific
  visible target's equipped printed range + actual engine LOS** changes
  from absent to present (or vice versa), or protocol charge target
  eligibility demonstrably differs. Preserve conservative separate tags
  for current geometric lane, conditional next-window option, and actual
  later accepted/resolved attack; a pending reaction remains unknown
  declaration, not invented approval.
- objective/mission endpoints where actual immediate engine OC contribution,
  controller, essential home holding or replacement genuinely differ
  under the same unit/assignment. Include equal-distance but different
  cover/visibility and OC-edge controls, as well as both lead and deficit.
- use distinct legal destinations and distinct possible coordinated
  moving-unit ordering when the plan requires the successor to move
  first; verify legality and initial visible plan constraints before the
  outcome forks. Prefer designed scenario opportunities (verified
  rosters, actual rule-correct terrain and mission setups) to label-
  filtering random games. Record failures and no eligible windows rather
  than replace families based on later results.
- separate formation-wide lane/known hostile exposure and actual
  friendly/hostile objective contributors from local anchor motion,
  without trying to infer damage or future opponent movement. Real
  declared/resolved attacks, objective retention/denial, actual VP and
  terminal remain future outcome metrics; no raw geometric reward.
- require meaningful observable feature contrast and quotas at a sealed,
  outcome-free design stage; if the source masks only permit unknown
  evidence, report insufficient coverage and stop. Then use paired
  actual continuations with common seeds and exact engine replay as
  before. Never reuse these held errors as training labels or adjust this
  locked gate retroactively.

This preserves the user's desired roster-derived plan, tactical movement,
target choice and holding constraints without calling geometric progress
or mere declarations successful execution.
