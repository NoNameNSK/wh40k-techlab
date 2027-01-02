# Experimental, opt-in role allocator (detached candidate)

**Not a default/runtime admission.** This candidate is isolated from the original worktree, based on `1bab9f2` and all three verified required-window fixes including Secure Asset. It does not alter active configuration. `buildTurnPlan(..., 'role-aware-candidate')` / `choosePracticeAction(...,{roleAllocation:'role-aware-candidate'})` opts into the new behavior; omitted or legacy selection is unchanged. Old learned rankers are explicitly refused when the new option is used, since plan/feature semantics differ and require new training. This is heuristic-only development work on disclosed examples. No independent or closed/pilot outcome was accessed.

## Motivation and algorithm

On the earlier disclosed V3 plan analysis, plain V3 used all 56 assault/fire-support role assignments for objective tasks and reserved no dedicated combat unit; baseline 57/58 and search 53/53. Plain V3 objective proxy13/66; new arrival3/55; actual charge displacements0. A1-2 opening had home OC10 but assigned all three units to forward objectives, two outside a straight normal move lower bound; A1-2 round4 deficit all three distant original tasks; A3-1 round5 held three goals but one unit assigned distant empty objective.

The opt-in allocator:
- Uses real `modelInObjectiveRange` and marker/area geometry. Normal reach is explicitly only a straight-line lower bound, and unrolled Advance is conditional, not a guarantee. Reject already-used/unavailable ordinary movement and dead/off-board/battle-shocked or inadequate OC as guaranteed coverage. Coverage options use observed current OC and conservative raw per-unit prospective OC, with bounded two-unit combinations for contested goals and no double assignment.
- Cover current controlled occupied markers / necessary home / legal current mission actions and a meaningful reachable forward goal. Greedy deterministic bounded matching with scarcity penalty (do not waste the only forward-capable runner on home if another holder works). Preserve currently controlled home or explicit Defend Stronghold; do not force retreat to an *uncontrolled* home under Battlefield Dominance merely because home is reachable when an attainable forward goal exists.
- Try reserving one meaningful assault/fire-support actor, but only if all previously attainable important coverage remains covered, including no replacement of a normal/occupant edge by a speculative Advance. Release experimental reserve late when behind; combat units still naturally free when no attainable goal. Essential coverage loss receives a finite penalty checked against actual objective control in a hypothetical legal movement. No forced sacrificial aggression.
- Remaining optional objectives only if reachable and adequate and do not consume reserved combat actor. For combat choose a visible target; keep a fire-support unit's current firing lane if valid, else stage toward a possible lane; assault stage toward a chosen target while leaving reasonable approximate gap. Real engine remains sole authority for path, attack range, timing, OC and damage.
- Current implementation is bounded and intentionally conservative: raw individual OC lower-bound estimate is not exact faction-modified future OC; two-unit coverage is capped; existing mission heuristic prioritization retained and not claimed comprehensive. Does not make a previously illegal or unresolved Secure Asset action valid.

## Tests and data provenance

Committed fixture `tests/fixtures/practice-role-allocation-disclosed.json` SHA256 `cf1fab37671b89242e7e8c9425391fedb310af686d2fa32b4d4b39438e2b874d` contains five *masked public* observations, exact-replayed from disclosed V3 game prefixes on base engine, not closed data: A1-2 seat1 R1 start (48 commands)/movement (51), R4 (236), A3-1 seat1 R5 (239), A3-2 seat2 R5 (206). The fixture preserves source file SHA and exact last-prefix digests; no tapes, future dice, roster sources, opponent-private choices. Historical A1-2 R4 plan changed due intervening official mission fix, exact snapshot still matches old digest. Both first-player/board positions and current mission state are actual, not hand-generated.

Validated:
- Actual 3-unit opening now assigns Psychophage normal lower-bound central capture, Exocrine actual home occupant, Swarmlord explicit combat reserve/engage. Actual movement-phase policy executes a legal `reformUnit`, positions change, home retained.
- Actual R4 margin −15 selects attainable mission/deny and home, reservation released; actual R5 lead +14 retains all three holders (no forced reserve or impossible final-round capture); actual R5 deficit −3 avoids false OC capture, synthetic adequate-OC variation restores needed control task. Synthetic dead prior holder replacement succeeds; Secure Asset and Cleanse never assigned on own home, actual legal non-home mission dispatch works. Five existing real masked Necron Secure Asset checkpoints retain goal validity and no fabricated shooting-phase actions.
- Legacy exercise suite 10/10 S + 10/10 B, 523 real commands. Candidate-specific first-action ranking control on those same 20 actual prescribed legal/negative alternatives **20/20**; this compares preferences by actual first-action engine previews, not a full game-policy run of all exercises. An initial new-candidate regression on S02 was found (over-required uncontrolled home, preferred retreat) and fixed as described. First historical comparison retained, whole two-match series rerun with new source hash, not cherry-picked.
- Runtime remains opt-in; model incompatibility guard and unchanged legacy default explicitly tested. No full-project TypeScript pass claimed for this isolated candidate.

## Actual paired training games (same public seeds, separate frozen plan)

Final corrected source: `.practice-artifacts/role-candidate/comparison-r2/`. Predeclared equal heuristic budgets 3000ms / 256 probes, balanced style both, two disclosed seeds, seat roles swapped. Same supported Armageddon small-catalogue lineup and layout armageddon-v1.3-p9; first player seat2. All commands legal, both games completed with exact replay and final digest. Zero fallback and time/probe overruns. No trained old ranker used.

| Assignment | Seed | Legacy seat | Role-aware seat | VP legacy:role-aware | Commands/replay | p95 legacy:role-aware |
|---|---:|---:|---:|---:|---:|---:|
| R1 | 52731 | 2 | 1 | 31:54 | 258/258 | 392,00:429,94ms |
| R2 | 60650 | 1 | 2 | 33:48 | 274/274 | 485,54:324,50ms |

Both match tapes and terminal snapshots are exactly identical to the initial disclosed pair despite correcting the single-unit school regression; the two repeated runs are **not** four independent games. Do not combine their scores.

| Actual start plan / turn-end proxy, ten own turns per mode | legacy | role-aware candidate |
|---|---:|---:|
| Dedicated combat roles / combat role-turns | 0/23 | 10/27 |
| Turns explicitly reserving combat actor | 0/10 | 8/10 |
| Essential home assignments (experimental metadata) | n/a | 10 |
| Objective proxy reached / assigned | 4/28 | 19/22 |
| Actual new arrival / started outside assigned objective | 2/26 | 2/5 |
| Retained initial holders | 1/1 | 13/13 |
| Accepted own movement displacement commands | 24 | 25 |
| Charge declarations / displacement commands | 4/0 | 8/2 |
| Shooting declarations / melee declarations | 6/1 | 4/2 |
| Mission declarations | 3 | 5 |
| Primary + secondary VP | 46+18=64 | 66+36=102 |
| Gross wounds lost | 24 | 6 |

A useful change in **plan scope**: fewer speculative objective assignments and more actual held-goal coverage. The objective success denominator differs because the new planner avoids unreachable promises; the observed 2 arrivals each is not evidence of better route traversal. Actual movements and charges retain the engine boundary. Shooting count decreased in these games; aggression/coordination not established in general. Two familiar seeds and one roster pair do not prove strength, generalization or independent admission. Next step if chosen: fresh feature-version/learning or heuristic-only development comparison on diverse training rosters, freeze new evaluation; keep prior independent evidence unchanged.

Final provenance:
- plan SHA256 `4d5f62203912a7d3faf2ba652493a08cf41e69d0f1d330eb48e540ad1fb0c044`
- summary SHA256 `24f11cd2c13db6f1abddfbf88aaf55c0d2664a7b11874f4ed056c8461142ffd4`
- R1.json `84a63fccec82003b933186f43b1b43871eea30c103ad85fd62c08ae9d3caad50`
- R2.json `21ef7f346b14dedbdb6833430f343f4f259ff08ccfbd1acba238c9aa729e28b3`
- Initial pre-S02-fix series retained in `.practice-artifacts/role-candidate/comparison/`, summary `bc994f70ef6ab52f7856578fa9a7a014f52b1f31618473208bddfa9621654808`.

Regeneration of disclosed pair in a new output directory: `node scripts/practice/compare-role-allocation.ts --out NEWDIR`. Raw tapes and replay evidence remain local artifacts, not published or merged to original branch.
