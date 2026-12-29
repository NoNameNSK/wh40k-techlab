# Singular Purpose: source-only plan confidence / deliberate tie break

No runtime/default change, fit or full-game strength claim. This diagnostic
uses only the exact disclosed full-size normalized Tyranid vs Knights
source through the three initial purpose commands, never later outcome.
Source checkpoint and plan are pinned in the result:

- plan file SHA
  `165d5aa45a716ae771cfc71b8ea95dcb028aa5da76809facb4537e75900e6d89`
- checkpoint file SHA
  `52a65264ea8d36e7ea3e1a97acc9a06d3193ca2cecaab65e81dbb05e14069cea`
- exact first 41 commands tape canonical SHA
  `795493a87954765eb0137a04fbedc8701b14ed7e784f2721d3209649a716564f`

## Actual masked current plan

At commands 39–41 (after source prefix 38), each initial Singular
Purpose window offered six legal actual objectives and six legal living
enemy-unit targets. All 12 options per Norn had unchanged legacy heuristic
0. All three recorded choices are objective index 0, not evidence of a
deliberate shared objective plan.

The primary is Inescapable Dominion. Forward objectives 0/1/4/5 have
equal plan priority 7.575, own home3 priority 5.275, enemy2 priority 4.75.
Actual objective0 control 3:0 comes from current contributors 1-3, 1-5, 1-6, not its planned holder 1-11 (not currently contributing). Home3 actual friendly OC36:0 has a separate planned and actual contributing holder 1-0.
None of the three Norns is assigned any of those objective tasks:
all three share explicit legacy engage/assault target unit 2-0.

| Norn | Assigned role/target | Geometry to target 2-0 | Printed ranged max | Normal move | Public LOS or eligible charge target |
|---|---|---:|---:|---:|---|
| 1-7 Assimilator | engage 2-0 | 36.09 | 12 | 10 | no |
| 1-8 Emissary | engage 2-0 | 47.22 | 18 | 10 | no |
| 1-9 Emissary | engage 2-0 | 49.28 | 18 | 10 | no |

This is actual board geometry, not a future route/damage claim.
Distance to objective0 approximately 6.74, 17.68, 20.48 respectively.
The two Emissaries already occupy home3. Existing purpose choices
objective0 after each initial command were correctly visible to the next
decision (0/1/2 pre-existing selections), but the legacy role plan did not
change. Therefore **no evidence supports splitting Norns across arbitrary
different objectives**, nor forcing all to enemy target 2-0 without a
current credible public opportunity witness. The large target distance
and no LOS flag show an uncertain engage plan, not a broken legality
rule. Concentration may be optimal if a genuine shared role supports it.

## Conservative optional source prototype (not active)

`scripts/practice/singular-purpose-plan-v1.ts` ranks only exact legal
initial mandatory purpose choices, keyed by actual friendly model ID
and public enemy unit IDs or actual objective indices. It does not
change a non-tied legacy score. On an exact tie, favor only a choice
matching the existing unit's concrete public plan assignment **and**
a current evidence witness:

- assigned hold/capture/deny/mission objective with living model
  actually in objective range and positive current OC; straight-line
  within a printed normal move but no actual route remains
  conditional/unknown, not a sufficient preference;
- assigned engage/fire-support target with known equipped printed
  target-specific range/engine LOS or protocol eligible charge-target
  geometry. The latter is a geometric declaration possibility, not
  actual legal future attack, charge displacement, success or damage;
- no supported current witness => keep baseline tie order exactly.
  Unavailable/unknown future target or mere approach does not count.
- existing actual purpose allocations are included as public evidence,
  with no retroactive re-selection (engine initial-window guard).
  No artificial diversity score or duplicate penalty: if multiple
  units genuinely share a supported task/target, they may concentrate.

This is an explicitly restricted tie break, not invented long-term
combat value or a learned model. Same-plan concentration and different
meaningful roles are both legitimate. Current actual source does
**not** activate it (all three choices unchanged).

## Actual source and counterfactual control evidence

`scripts/practice/verify-singular-purpose-plan-v1.ts` independently
replayed first41 exact commands with source RNG, digest and VP parity,
checked 36 exact legal choice previews, three hidden-opponent marker
invariance controls and source mask immutability; all passed.
Actual proposal equals recorded objective0 for all three.

Counterfactual **plan input only on the same exact source mask**:
assign both home-range Emissaries the meaningful home3 hold task.
Both choose objective3 together; each independent actual legal
engine-preview realizes Singular Purpose OC +10 on home3, controller
remains own. No forced spread and no invented future holding outcome.
The remaining unsupported engage target is unchanged; a non-tied
legacy prior remains unchanged.

A separate clearly synthetic public board-geometry control puts the
same enemy target within a witnessed current lane of both Emissaries.
Both legal tie choices concentrate explicitly on target 2-0. This is a
counterfactual geometry unit control, **not actual source movement,
attack, damage, or game result**.

Actual source report:
`.practice-artifacts/singular-purpose-plan-v1/report.json`
SHA `3297894d686c40d97a0a989647f2d478cceaad81231f5f045b319457b6d37272`.
Prototype source SHA
`b891e18a87d9d1daa0238aeae8305c001b70e9f6ec9bf658f0fb7a07b648c29b`,
verifier SHA
`ce25af38bda6fff29e536d8e9d077617f8584e592eae934419ce36f86ddf903d`.

Next useful development should create explicit credible persistent
objective and combat assignments on fresh large rosters, testing actual
lawful movement/staging before a permanent purpose tie-break can
reasonably choose. The first-turn engage focus being too far to witness
is a planning-confidence limitation; distributing permanent purposes
arbitrarily or claiming damage would not solve it. No default change is
recommended from this source diagnostic alone.

## Ability-aware holder potential: exact source follow-up

A further source-only audit replays **first38** exact commands and uses
the current registered model profiles, actual objective contributions
and public mission. Script
`scripts/practice/singular-purpose-holder-audit-v1.ts` and result
`.practice-artifacts/singular-purpose-holder-audit-v1/report.json`.
No new gameplay behavior applied.

### Actual ability and mission value

All three Norns are actual T11, 2+ save, 4++ invulnerable, 16 wounds,
base OC5 and M10 monsters (Assimilator 280 points, the two Emissaries
250/280 with their registered roster differences). Their registered
Singular Purpose rule offers a real persistent choice: while on chosen
objective, engine OC15 and Feel No Pain 5+; against chosen enemy unit,
hit and wound rerolls are offered in the engine. Do not inflate base
OC globally or estimate future damage from these conditional effects.
The static `analyzeArmy` role precedence classifies each as assault
because its melee proxy exceeds its ranged proxy; `objectiveSuitability`
then uses base OC, distance and a price-risk proxy, not conditional
objective-purpose durability or role flexibility.

Inescapable Dominion's actual implemented primary scoring is
+5 for >=2 own controlled objectives and +4 for owning more than the
opponent in regular scoring windows from R2 (R5 end-turn), +4 for
>=3 controlled at own turn end, and +5 for enemy home at battle end.
The visible source has two own controlled objectives and one opponent
controlled objective; the third-objective threshold is not met.
This is source-rule/board evidence, **not a claim of future VP**.
Objective0 contributors 1-3 Lictor, 1-5 Neurolictor and 1-6 Neurolictor
(OC3) are current actual holders; assigned 1-11 Zoanthropes has M5 and
distance 7.319, not in range, normal-move lower bound two moves.
Current contributors have plans to leave or support, so the planned
replacement should not be treated as already holding. Home3 contributors
are seven own models including both Emissaries, OC36:0; planned
Neurotyrant 1-0 is already an actual contributor. No evidence requires
committing two costly Norns permanently to oversupplied home control.

Several other R1 objective task deadlines likewise lack one normal-move
geometry: Lictor assigned objective1 distance 15.46 / M8, Maleceptor
objective4 distance 22.97 / M8, Neurolictor enemy objective2 distance
20.11 / M8; Red Terror objective5 distance 8.64 / M10 is one-move
conditional only. Advance/abilities may change later availability;
none of these distances proves a legal route or failure.

### Actual public lower bounds, not future legal route proof

| Unit | Obj0 gap / normal-move lower bound | Obj1 | Obj4 | Obj5 |
|---|---:|---:|---:|---:|
| Assimilator 1-7 | 6.74 / 1 | 23.25 / 3 | 17.06 / 2 | 8.97 / 1 |
| Emissary 1-8 | 17.68 / 2 | 32.97 / 4 | 27.71 / 3 | 17.63 / 2 |
| Emissary 1-9 | 20.48 / 3 | 33.48 / 4 | 29.17 / 3 | 21.86 / 3 |

All three lack current range occupancy on these forward markers.
The 30-feature layout has solid obstacles intersecting straight paths to
every forward marker centre in conservative direct terrain geometry
checks (no future traversal permission assumed). This does not prove
every possible position on the objective or alternative route impossible.
It means the one-move Assimilator geometric candidate on objective0/5
is **conditional, not a witnessed legal route**. Two Emissaries have
actual current home3 range, and independent legal purpose3 previews
show +10 actual OC each and current FNP5; committing both to home still
has no role-need evidence. Far enemy engage also lacks current
credible public geometry. Current source advisory therefore recommends
**no active role or purpose override**.

Separate rule defect candidate (not a planning-quality metric): both
Emissaries are registered with Unnatural Resilience; local catalogue
describes mortal-wound FNP4, while current actual engine
`feelNoPainThreshold(source, model, true)` is undefined and in
the independent purpose3 preview returns 5, not 4. Source defect
reported to the rules-verification agent for separate confirmation/fix.
This source-only planning audit does not patch it or claim an actual
combat outcome; keep rule fidelity separate from AI role quality.

### Proposed explicit ability-aware role allocation, opt-in only

For a future fresh source candidate, represent dual capability rather
than classifying durable objective-capable models exclusively as
assault. Record actual registered conditional purpose options and
confidence separately from current OC/wounds/range. Mission-specific
public coverage obligations and actual contributors come first:

1. For currently controlled essential/primary-threshold objectives,
   retain an actual living contributing holder until another
   **actually legal preview/current occupant** can maintain adequate
   control. Do not count the assigned but out-of-range Zoanthropes as
   holding or remove all real contributors prematurely.
2. Reserve candidate Norn objective roles when actual current range and
   meaningful mission/holder need support them (no other adequate actual
   planned holder, vulnerable successor requirement, contested control).
   Conditional OC15/FNP5 is active only for its selected objective
   and actual range; raw OC5 remains elsewhere.
3. Forward candidates may have a conditional lower-bound earliest
   reach round based on current public movement and objective gap;
   mark route and arrival unknown. Do not mark an unproved R1 task as
   executable this turn. A future actual legal movement candidate preview
   can demonstrate objective range/control/retention; only then count
   witnessed route/task progress. No purpose allocation based solely
   on marker distance or a hypothetical attack.
4. Do not reserve multiple expensive units for an already adequate
   uncontested home unless actual mission/visible opponent threat and
   planned role justify concentration. Conversely do not forbid shared
   objective or enemy target when actual public plan warrants it.
   No arbitrary redistribution or one-model-per-marker rule.
5. If a real current objective holder need can be supported while another
   unit takes a credible target lane, plan-specific purpose allocation
   can use the existing optional strict tie-break. If neither useful
   objective occupancy nor target geometry is witnessed in the initial
   mandatory window, retain baseline rather than assert an irreversible
   purpose benefit. Record uncertainty explicitly for later development.

Test future opt-in plan variants on fresh exact legal source assignments:
actual hold/replace and threatened home negative control, distinct
reachable forward objective positive controls, shared supported target
concentration, inaccessible/hidden targets and failed route witnesses,
same public mask and legal action parity. No default promotion without
actual disclosed game and independent strength gates.
