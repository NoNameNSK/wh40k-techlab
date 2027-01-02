# Training decisions: movement starvation under the time cap

## V5 disclosed training match, seed 127531

Scope: **only the exposed training assignment `assignment-0000`**, a single match on `armageddon-small-catalogue-v1`. Neither closed evaluation nor independent holdout was used. Runtime frozen during diagnostics; no game engine or policy source changed.

Source: `.practice-artifacts/league-v5/games/5aac4154f8fb56d8fb14497b.json`, SHA-256
`adee3f97398075043ccda74074ca27221c193c8613e492752137697a4c7371bd`.
The plan labels the assignment training, baseline-balanced versus baseline-balanced, learner seat 1, budget 600ms. Actual completed score Tyranids 24–58 Emperor’s Children; 238 commands, 0 illegal, raw replay 238/238 matching original snapshot digests.

The three Tyranid models deployed at Swarmlord (44.3339,23.6947), Psychophage (46.5,26.5), Exocrine (51.5,21.5). Their positions and wounds were unchanged at all five ordinary movement phase endings. They issued `request` (phase-end) instead of any normal `reformUnit`. This is not evidence that the strategic role heuristic prefers stationary units.

### Reproducing the actual decisions

At each of the five original Tyr movement requests, replayed the exact preceding tape through PracticeSimulator, then independently ran the balanced policy on the resulting player-visible snapshot with the original planner seed `127531 ^ 0x50524143`, and 256 maximum simulations. Neither diagnostic selection nor its hypothetical dice were executed into the original tape. Time is wall clock, machine-load dependent.

| Round | Tape index (0-based) | Actual | 600ms reproduction (ms, probes) | 3000ms reproduction (ms, probes) | Best legal normal movement / heuristic utility |
|---|---:|---|---|---|---|
| 1 | 51 | request | request / fallback, 603.75 / 76 | reformUnit, 1866.50 / 210 | Exocrine to 46.12,20.828 via alternate passage / +3.0023 |
| 2 | 91 | request | request / fallback, 600.58 / 72 | reformUnit, 1571.63 / 210 | Swarmlord to 43.584,15.730 / +3.0029 |
| 3 | 130 | request | request / fallback, 603.62 / 82 | reformUnit, 1445.54 / 206 | Swarmlord to 43.584,15.730 / +4.6439 |
| 4 | 173 | request | request / fallback, 605.25 / 65 | reformUnit, 1260.50 / 171 | Swarmlord to 43.584,15.730 / +2.7003 |
| 5 | 220 | request | request / fallback, 608.44 / 75 | reformUnit, 1434.43 / 171 | Swarmlord to 43.584,15.730 / +2.7003 |

All 600ms reproductions returned `fallback:true`, explanation `budget exhausted before ranking`. All 3000ms reproductions returned `fallback:false`. With a 192 generation-probe cap and no wall deadline, each of the five snapshots enumerates 24 valid alternatives including 21 normal movement commands; request heuristic is -0.35 in every case. A separate expanded enumeration (48 cap, 512 probes) finds 16 legal Swarmlord positions, 16 Psychophage and 13 Exocrine alternatives on each board. Its geometry diagnostics show repeated route/endpoint collisions in `gwDenseRuinLWide · 11` and `gwDenseRailLong · 29`.

### Cause and recommendations

The shared planning deadline is consumed in `generateCandidates`, before `choosePracticeAction` can rank even the first legal move. Candidate order is one unit at a time and rejection-heavy movement geometry around nearby walls can delay all other units. Reserving a legal request before that loop correctly preserves game liveness; it also makes this failure look like successful (but passive) full games. Changing the strategic objective weight cannot recover a candidate that has never been ranked. Increasing the time cap reproduces successful movement but is not a robust fix at 600ms.

Proposed next **fresh** runtime cycle:
1. Divide time/probe budget into geometry generation and evaluation, with an explicit scoring reserve (initially 30–40% of remaining time; adjust by measured per-candidate cost). Score at least the legal fallback and first productive command as soon as available, not only after exhaustive enumeration; incrementally keep the best evaluated command. Separate genuine stationary policy decisions from time exhaustion and missing productive candidate.
2. Enumerate ordinary phase movement in deterministic rounds across units before spending all geometric probes on one blocked unit. Use a small per-unit first-pass quota before expanded waypoints; prioritize each assigned objective and current attack lane, not every geometric candidate adjacent to the first marker. Route proposals must still be checked by the engine. Fast, conservative terrain endpoint/route filtering can avoid redundant cloning/probing, using the geometry/trait-aware protocol methods rather than duplicating faction legality.
3. Avoid treating a fallback pass or incomplete comparison as a teacher label. Movement-phase training sampling must log time-exhaustion category, legal productive candidates discovered, number actually evaluated, per-unit coverage and productive movement count.
4. Add regression fixture from **the above training snapshot**, no holdout: verify under a bounded generation budget and deterministic probe cap that each movable unit gets a first-pass route opportunity; reserve scoring and find productive `reformUnit` with positive heuristic; check that returned command is engine-legal and actually changes position under the real simulator. A wall-clock 600ms smoke can be separately repeated under a declared machine/load profile; do not make a timing-dependent single CI assertion the only correctness gate. Re-run all five snapshots and collect no-forced-pass/positive progress metrics, then compare complete games under same budget with a frozen old policy. Old V5 training artifacts remain tied to their own fingerprint and cannot establish performance of these changes.

These are recommendations derived from a disclosed loss, not validated runtime modifications or a claim of stronger population play.

### Exact movement regression input

The masked seat-1 observation immediately before the R1 phase-end command is generated by replaying entries 0–50 of the disclosed V5 tape (51 digest checks), calling `sim.observe(1)`, and serializing the resulting snapshot alone. Temporary fixture: `/tmp/practice-movement-starvation.json` (about 41 KB; SHA-256 `5b680fad13bd1a30d2588ac39782daa06938e2ecba14d89733e6a032f1b90762`; canonical state hash `61a32adea4f20328cb9219644a01366d8a56b4cab86a6a580b3d6accff38c5aa`). No roster sources, opponent-private formations/choices/dispositions, actual future random tape or credentials. Active seat 1, round 1, movement phase 1, firstPlayer 2, phaseOpening `1:1:1`, layout `armageddon-v1.3-p9`, scenario configuration as returned by `loadPracticeScenario()`, rules version `f27bc41:ba562bb81036eab954eaecf602011a4b7b213243`, planner seed 1347662696, 600ms/256 simulations. Raw pre-patch candidate diagnostics temporarily in `/tmp/diagnose-tyr-v5.jsonl`, timing in `/tmp/diagnose-tyr-v5-time.jsonl`.

Recommended streaming regression mechanics, independent of host speed:
- Use a controlled monotonic clock or deterministic probe units (test-only injection into planning, not match random). First register the engine-validated phase-end fallback. Then emit one valid positive movement candidate, followed by a sequence of deliberately rejected geometry proposals that exhaust the remaining generation budget. Instrument the candidate-accepted and candidate-scored callbacks, verify fallback and movement each carry exactly one evaluation, check accepted→scored ordering for the movement **before** the rejected sequence reaches the cap, and verify selected action is movement instead of a default phase-end. The selected motion must actually change model position after PracticeSimulator dispatch.
- Verify cap sharing: every legality check and every hypothetical evaluation counts; no extra uncounted action or future RNG. Under the same deterministic cap, a genuinely negative movement alternative should lose to scored fallback (not blindly force aggression). No productive alternative means fallback remains legal and explicitly identified. A slow single legality check cannot be preempted in a synchronous engine; log any residual overrun rather than claiming a hard real-time guarantee.
- Run the exact 41 KB observation as a supplementary 600ms wall-clock smoke after the patch. Report measured time, probes, scored candidates and selected real legal action; repeat under declared CPU availability, not as a flaky absolute CI performance assertion. Inspect whether the selected action is meaningful against the assigned objective or combat opportunity, not simply any positive translation.

## Separate optional curriculum data (V7 and later)

`scripts/practice/curriculum-data.ts` creates a new immutable local dataset with `practice-features-v2` using the same feature measurement and strict manifest/export checks as the learning league. It has no dependency on V6 training or an independent holdout. To regenerate with the current frozen engine:

```sh
node scripts/practice/curriculum-data.ts --out .practice-artifacts/curriculum-next
```

A precommitted manifest assigns one parent per fixture, a distinct scenario ID (`tactical-school-v1-<case>`) and a single split by competency family. Validation competencies are control replacement and secondary denial, keeping each S/B near-twin on the same side of the split. These are development examples, not independent validation of general bot strength. Legal prespecified **first actions** are engine-validated on separate forks, measured from masked observations, then compared by the common `comparePracticeAlternatives` function. Both actions have the same two independent continuation seeds (43, 73) and the same deterministic quiet reply policy. Outcomes come from a real comparable opponent-turn-end or terminal engine endpoint, not the exercise's positive/negative name, custom control metric, or rejected command. Any incomplete branch/replay mismatch excludes that case; all actual completed branch tapes are independently replayed with their recorded dice.

Actual extraction to `.practice-artifacts/curriculum-v1/`: 20 planned fixtures; 12 complete, 8 excluded. All 48 completed alternative branches (1,446 real engine commands) verified by exact replay. 24 exported groups (two seeds per completed case), 20 contain a non-tied training target. Training: 8 cases, 16 groups, 12 informative. Validation: 4 cases, 8 groups, 8 informative. Two terminal cases (S10, B10); remaining groups compared at opponent-turn-end.

| Fixture | Split | VP difference, prescribed alternatives (seed 43 / seed 73) |
|---|---|---|
| S02 | Train | 2:2 / 2:2 |
| S04 | Train | 2:0 / 2:0 |
| S05 | Validation | 2:0 / 2:0 |
| S06 | Train | 0:-5 / 0:0 |
| S07 | Train | 0:-5 / 0:0 |
| S09 | Validation | -3:-13 / -3:-13 |
| S10 | Train | 2:-1 / 2:-1 |
| B04 | Train | -3:-5 / -3:-5 |
| B05 | Validation | 2:0 / 2:0 |
| B07 | Train | 2:0 / 2:0 |
| B09 | Validation | -5:-13 / -5:-13 |
| B10 | Train | 0:-3 / 0:-3 |

Terminal labels also contain actual win/draw/loss. Auxiliary loss difference is not a primary tie-break. S02 has no learnable VP preference despite its original short-window objective-control hypothesis; S06/S07 tie on the second seed. Those ties were retained in the dataset and contribute no pairwise preference. S01/B01 setup lack active game decisions, B02/B03/B06/B08 have intentional illegal/rejected branches, S03 measures a different script-specific reply obstruction endpoint, and S08's prescribed CP branches have unequal command sequences; all eight were excluded from the ranker dataset, without converting their rejections or custom metrics into outcome labels.

Dataset SHA-256 `4528ad92178f1769662cb48c53c07b8795cdbe451882e73e27cda4a8b9f0c88a`; manifest canonical SHA-256 `44e1c9b69503c7b681f81ce35f8f43125b974fd6de283dee4dd3c54f543e6657`; plan file SHA-256 `75e295bcd84095cd996b3c80361a608472610b8de97bf3522f675c3e204414c7`. The artifact includes source hashes, case snapshot hashes, exact branch audit tapes, manifest and summary. Neither V6 model nor its dataset were modified, and no ranker was trained on these groups yet.

**Limits:** these are compact synthetic school positions with current catalogue profiles; a fixed quiet continuation is deliberately not a strong opponent. They can add targeted role/mission examples to a later *training* cycle, but cannot substitute for actual full games, adversarial reply branches or independent admission. If merged, preserve IDs/splits, rebuild and hash a combined manifest, re-export through the canonical writer, and freeze a fresh evaluation protocol.

### V6 follow-up on the exact movement-starvation snapshot

Frozen runtime dc3cef5; repeated the identical masked R1 fixture three times, CPU affinity 8, nice5, original balanced strategy/600ms/256 simulations. All three independently selected the same positive `reformUnit` for Exocrine: waypoint (51.447,19.101), destination (46.12,20.828), heuristic +3.002294. Actual PracticeSimulator dispatch succeeded each time, confirmed position changed, input snapshot digest unchanged. Measurements: 601.768ms/41 probes, 602.052ms/54 probes, 601.973ms/73 probes; all fallback=false. Thus the original starvation failure no longer reproduced on this exact state, with small residual wall-clock overruns explicitly reported (1.77–2.05ms). Raw output: `/tmp/movement-starvation-v6-smoke.jsonl`. The full six-game V6 disclosed ablation at 3000ms is separately documented in policy-comparison.md; no closed evaluation data was used.

### 27 Dec: independent failure is evidence; prefer a smaller verified residual
Reject deterministic role-only V1 after a valid negative 16-game gate. Preserve the original model/registry and frozen source even when disclosed proxies improved. Train two explicit feature embeddings on paired identical outcomes, keep the strict corrected-legacy residual only when validation improves against the actual incumbent and terminal regret does not worsen. From 12 additional combined fits, retain the exact original V4 artifact instead of replacing with a larger but worse model. Keep original fitted split identity; all additional disclosed selection parents are separately verified and excluded from independent scenarios. Fresh-v2 has a fixed four-case suffix after union12 prior exclusions, no downsize if pilot requests more. The main gate still requires positive lower CI, correctness and budget. Four disclosed games are a predeclared screen, not admission. Candidate-specific exact runtime/model audit binds the actual V4 artifact and each accepted command/observation/score to independent replay. No external deployment.

### 27 Dec 16:15 — nominate target-aware generation-only, not failed endpoint ranker
The predeclared disclosed generator-only 16-game gate passed (9W7L +2.4375 VP, actual extra35 moves and 18 realized matching opportunities, legal/exact), with benefit concentrated in one family. The separately preregistered competing-endpoint ranker has insufficient feature contrast already at paired masked preview export (before branch outcome labels: target attack contrast one train and one held parent vs min2, zero actual mission-control/task contrast). Do not fit or relax its gate posthoc. Freeze the deterministic generation-only nomination now; the still-running prospective branches are diagnostic evidence, not candidate selection. No weights, no default change, mandatory independently verified descriptor actual mode and source/lineage/seal, fresh-v4 unopened scope. Current learned V4 remains unadmitted. All earlier independent results are excluded from training and selection.
