# Opt-in same-unit charge target ranking (TRAIN-only prototype)

No default, learned model, or movement-ranker change. This isolates a real
charge-target ranking issue from the fixed TRAIN diagnostic. It is not a
whole-game strength estimate. The prototype requires explicit
`chargeTargetRanking:'target-specific-v1'` with unmodified legacy policy;
conflicting learned/descriptor model, role-aware/custom plan, search,
expanded or target-aware-generation options reject. Baseline behavior
unchanged when absent. No admission or activation is implied.

After the unchanged legal candidate list and heuristic have chosen a
normal **single-target charge declaration**, compare only that same
unit's alternate legal target. Never change a phase pass, mission action,
different unit or attack mode. Skip holder, mission, screen and transport
delivery tasks. One alternate ordered by current assigned target then
public base-distance and prior. All additional authoritative probes
count toward existing budget and stop at the reserved deadline.

A charge declaration alone does not establish a successful charge.
For a plain target declaration, use an unrelated hypothetical 6+6
engine probe, requiring actual two ordinary dice, no unresolved
interruption/reaction and unchanged material/positions. Sample up to
six ordinary legal movement candidates on that exact public hypothetical
charge state. A particular legal route that reaches the fixed target is
revalidated through the same actual engine declaration with its minimum
qualifying two-dice sum and the same reform; reject if no actual successful
movement/engagement. The two-dice probability is a conditional
stationary-board witness under known charge limits without reroll or
opponent future choices, **not** a forecast of live success. The geometric
eligibility fraction without a route is only an optimistic upper bound.
Unknown geometry is not impossible. A change when the baseline route
is unknown requires the verified assigned target's lower-bound chance
to exceed baseline's optimistic geometric upper bound by at least 1/9,
and no loss of actual current assigned/essential control/contribution.
If both routes verified, preserve baseline-achievable assigned goal and
actual essential holders/control before considering target relevance.

The bounded correction is .8 conditional roll probability + .2 shorter
route + .35 explicit assigned target + .25 hostile target contributes to
publicly controlled objective - .35 normalized adverse melee-power risk,
clamped [-.35,1.5], leaving existing heuristic and features unchanged.
Unknown baseline receives optimistic upper-probability and best possible
short-route bonus. No difference unless alternate total distinctly better.
Only accepted candidate actions may be selected; actual referee revalidates.
No actual game random stream, future hidden choice or outcome labels enter.

## Exact preselected TRAIN checkpoint
Parent4 actual seed1939003, R2 Charge v127, 126 exact prior commands.
Lucius target Captain2-0 and assigned Gladiator2-2 both engine legal,
both production generated, unchanged heuristic1.8333333333333335.
Captain base gap5.601″; bounded candidate route not found (many
rejections from undeclared Gladiator engagement/terrain, not proof
impossible). Its optimistic geometric no-reroll upper chance 26/36.
Gladiator base gap3.539″; actual legal same route at max/required roll4,
route length2.739″, conditional 33/36, retains real source contribution
to contested objective0. Prototype chooses assigned Gladiator with
bounded bonuses 0.777778 vs1.487684. The actual independent control
declaration was accepted, recorded dice 2+3; no subsequent successful
charge movement/attack was attempted or claimed. Same exact 127/127
command tape as the previous prespecified control.

Proof artifacts are in `.practice-artifacts/target-charge-ranking/`.
No new training labels, no held/independent exposure. Current
whole-game baseline and existing model pins are untouched in original
checkout. Future integration requires explicit new source fingerprint,
updated descriptor/source dependency pins, separate predeclared disclosed
whole-game screen and new nomination process.

## Mission action/charge sequencing source-only finding
Same TRAIN parent R1 v70 current plan Lucius assault role but task
`capture objective4`, primary Cleanse, no explicit target assignment.
Actual legal beginCleanse objective5 was within a currently held friendly
objective (OC2:1, Lucius + Lord contributors); prospective fixed charge
target gap7.678″, no charge declaration proof yet. Later actual phase3
engine blocks charge because mission action started. No justification to
suppress this valid mission action: task is not engage and actual mission
contribution matters. No sequencing policy changed. A future conflict
diagnostic must require engage assignment with fixed enemy target, actual
legal mission alternative and a separately scripted **legal** actual
transition to a charge decision where a verified target route exists;
compare actual mission/holder safety, not just geometric potential or
invented phase. No behavior change from this case.

## Actual predeclared disclosed whole-game screen

Frozen final source plan SHA256
`f120a5543c1a36a5a0983e3247006dec52415c7a23e68b3da990c1a7e80f4f67`,
execution source fingerprint `5f5b6a38a51d1fc082563904536e6abbbc047ccd326f9b44038640c2c0de3580`.
Four new source families (six factions), 16/16 exact setup replays,
416 setup commands. Source pool remains disjoint from earlier reserved
keys. Both explicit modes audited actual legal candidate list and prior;
no default/weights or old historical descriptor rebound.

All 16 game prefixes exactly replayed (2380 commands, zero illegal
commands/fallbacks/probe/time overruns); only **6/16 terminal**, ten
mirrored runs stopped at no legal candidate. No selective retry. Six
games had true multi-target opportunities (16 opportunities), below
predeclared minimum across eight games. Zero actual changed target
choices and zero matched changed displacements; outcomes equivalent
between modes. The fixed gate fails terminal, opportunity distribution,
changed declaration and realization. **No nominee, no activation, no
independent fresh-v5 run.** Separate correctness diagnosis of stopped
prefixes is not a retry or a change to this screen. Raw summary SHA256
`0dcd37367484e27d9c192f83c16e2568d69426679d3f06628434c62c2bb649a6`.

Separate post-screen correctness diagnosis (not an evaluation retry):
all five unique stopped mirror prefixes exact, four due the same omitted
War Cry optional opening response for the inactive Ork owner, fifth due
already-counted Paroxysm. War Cry patch `7a0f582` routes the choice by
authoritative `canWarCry`, offers both ordinary explicit choices, no new
engine authority. Four unique original prefixes, 165 commands, both
choice/decline variants 8/8 actual accepted, no repeat/wrong owner/phase.
Incremental patch raw SHA256
`09a21984f12807c13d2279ebae77e4575ec820a3682789c7be6f2969adda3eba`.
Independent proof log SHA256
`0e01d91a584273b62eb8ecd4b65a95f6b9d2078ea899b7f34af47e727a9287b0`.
Integrated full native 2366 total,2359 pass,7 skipped,0 failed; log raw
`96798e40ab8de889819c8111e31ed2a6295e2d0d79bbf9c2a99ac8433c12aa6b`.
Actual screen remains failed, no rerun, no nomination. Source fix belongs
to normal bot correctness, not a strength result.
