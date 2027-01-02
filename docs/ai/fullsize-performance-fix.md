# Full-size setup speed without changing candidate choices

Eight actual genuine-list setups at 90–91 models recorded four decisions
over 3000 ms, highest 3401.3ms (only seven probes, deploy 21 models).
All four exact before-state/source hashes, actual accepted actions, and
unclamped times were preserved. This is setup, not a full-game latency
claim. Source checkpoint index SHA256
`02f2bfac00847242d51e0a2b93381b5104d3cbc530da4be99d3985cefa5eb0d4`.

Isolated profiling identified repeated exact polygon gaps in attack
opportunity sorting and repeated board array construction. Patch `a2d7baa`
computes the same distance keys once before the stable sort, memoizes
profiles only in a single immutable estimate and reuses the same ordered
read-only overlap array. No approximation, quality/probe budget reduction,
ordering, hidden-state, or rules behavior change.

The original four before-states and five ordinary fixtures compared all
ordered candidate IDs, exact feature vectors/scores/reasons, actual chosen
legal actions/engine successor digests, with fixed-clock full candidate
parity. Independent 9/9 byte-identical, 74 candidate accepts/151 probes;
proof SHA256 `996614ab3fbfcad10c269197e5b2e1b4b591ec56dad72f3a8f5a664924dd0403`.
Agent 46/46 tests; two actual real-wall repeats at each large state on a
fixed CPU5/nice10, original baseline first 2999.9/2494.7ms versus optimized
2023/1539ms; all eight optimized measurements 684–2023ms and same replay
choices. Two historical captures differed from later baseline due to
actual time cutoff even before optimization; no claim of historic tape
identity for those truncated choices.

Integrated root a2d7baa/8755a68 performance recheck: all four ordered
candidate/score hashes unchanged from prior optimized proofs,
8/8 actual real wall selections matched optimized baseline choice hashes,
wall ms 2854,1570,812,755,988,957,881,759; no fallback/overrun.
Actual root probe log SHA256
`3e10079432e4d4aa8eec5d837b8cac40ef75779f9f07dd680ddf798dcc1722c6`.
Root subsequent full native 2376 total,2369 pass,7 skip,0 fail (includes
Dread arbitration), SHA256
`acf37f2cf4f4315f44b78fea77cba16fe5fd97adba87bffbbcc2ef4710c75596`.
No claim all decisions in a full-size game stay under 3s or user hardware
performance is measured. Source proof and reproducible scripts in
`.practice-artifacts/fullsize-performance-v1/` and independent proof directory.

## Separate real large-army shooting bottleneck

Corrected actual fullsize v83 R1 CK Shooting public checkpoint:
real 3s-bound policy could return an ordinary request due expensive
rejected probes, even though a fully enumerated finite230-probe exact
policy finds a legal coordinated shot (attacker2-6-0-0→target1-0-0-0,
weapon2+additional1), heuristic6.222222. **Not a sole legal action**, so
no one-choice short-circuit or arbitrary prune. Pure requested-group
nearestAttackTarget correction `a7fdfee` preserves strict comparison
order/ties, requested target eligibility and actual range/LOS,
including target-only boolean caller. Fixed actual full candidate+score
and policy ~100.2→17.8s/76.9→16.68s, ordered 24 valid candidates,
70 rejected command orders, features/scores/actual best/successor exact.
Independent 208 queries and full fixed policy 94 probes exact, five
ordinary source fixtures exact; test65/65 and independent9/9 pass.
Real wall two trials after patch 3110.5 and2997.2ms, still returned
request before the best shot: **hard 3s quality target remains open**.
No artificial elapsed clamp or default candidate/model change.
Patch SHA256 `2ce886b9b2d7dd15ae54a155e918958c94676bd3c35314d22ed29596b022f21c`;
isolated proof raw `3e32f159a53d7cbfd7ee9661d4994a4fc10d56b7fbc55a0f1da1e403d8b9dbdb`.
Current integrated native2386 total2379 passed,7 skipped,0 failed log
`e96d2e68a5cb565ae10f7c5af3759b61c7c018b38b0b949c092c5e1e1fdff18f`.
Further exact bounded per-decision redundant-work diagnosis ongoing.

## Exact ordinary reform terrain preflight (current source)

Actual corrected full-size A v423 R5 Movement: previous fixed full
enumeration70 probes/24 legal. Authoritative 46 rejections all terrain
(29 route,17 solid endpoint). `d2cd9fd` adds ground ordinary complete
normal movement only exact per-model authority endpoint+route trace on
same isolated `[member,...others]` board and full/isolated traversal mode
agreement; uncertainty/elevated/manual/reaction/Advance/Fall Back deferred.
No rotation/attempt slot/order change. All24 previously legal retain
identical action/score/features/reasons/successor and best, actual probes
70→24, fixed wall9.35→7.50s. Actual 3s repeated both selected score21.7502
(vs baseline3.5934/21.7502), wall3054.6/3019.4ms still slight overrun.
No hard deadline claim. Independent native2/2 actual plus terrain controls;
agent38/38 targeted incl infantry/FLY/TITANIC Strides and detour. Earlier
War Dog aura microoptimization exact72 legal alternatives but unstable
real-budget decision quality, rejected NOT merged. Proof SHA256
`7b67474c512dbf4a7589fa5001b41fea83378fd42093b23eff1f83350ff7acbf`,
patch `e85b0b0c86d3562a25976b9642e56ea03c276c4795e4ce2d9eb90759dc318411`.
Evidence `.practice-artifacts/regression-overrun-profile-v1/`.

## Charge exact threshold comparator and experimental stale-target guard

After legal charge prefilter d311d96, historical TRAIN v127 previously
unknown baseline route now engine-authoritatively verified (single model,
exact rejected-probe savings, not nonrigid): baseline roll8,
15/36 conditional chance, exact reform to23.864,22.162, old optimistic
geometric upper26/36 unchanged; alternate roll4,33/36,
29.437,23.965, both unchanged selected prior vs opt-in actions.
Independent actual successor baseline
`f06472c3dbdae8498fe9b983a9bf19dcc507a4b5f77ba104601000d0b4fe5b33`.
The improved route exposed latent experimental ranking defect when
assigned target missing: both routes could cause switch despite stale
assignment. `796a800` requires real living positioned opposing assigned
target before any probe; five missing/undefined/friendly/dead/offboard
controls all zero probes and incumbent retained. Historical null test
updated only after actual engine route proof; prior two failures kept.
Guard patch SHA256
`25c0afc362ff3c157958c73d565652f7ff6297a29039d01b94e91815193ce543`.
`f3d2e8a` exact bounded same-level polygon threshold comparator avoids
full minimum after witnessing <=threshold; false path same minimum,
original exact metric fallback segmented/elevated/round-round/unusual
thresholds. No epsilon/angles/bisection loop/threshold/order change.
4,522 equality controls; actual same v473 six-model move SHA b8dd4f7…
and successor61f7fe97…, same legality/score, v471 only finish. Unprofiled
normal repeats 2.086/1.429s, independent1.42984s actual generation and
1.49961s normal policy, no fallback, still voluntarily decline. Earlier
3 misses before comparator and instrumented timing failures retained;
no universal SLA. Combined isolated53/53, independent5/5 guard/boundary,
current combined targeted65/65 after emergency, Dread, Flush, deployment,
movement, charge, shooting and rank tests. Comparator patch SHA256
`cdb0a961f4dc62eaf3eeff94b19aa94dbb858bc29965589c489ff960aa2dbac2`,
combined target log SHA256
`2014a2c3b461debf78ba85df5c2e70911df97a5acaedab880a0ef0baa3df2edc`.
Evidence `.practice-artifacts/listhammer-live-source/baseline-live-pair-b-6c82663/hunted-replacement/charge-formation-correction/combined-profile/`.

### Paired exact Overrun regression: solvable and infeasible

Test-only678e4c9 adds actual disclosed current-compatible source masks:
Lictor original165 legal arc and historical Lucius original178 from
`.practice-artifacts/prospective-parent1-mandatory-window/` (not current
prospective execution-intent parent1). Fixed-clock actual positive
engine accepts; negative no fabricated pass, movement, attack or phase
advance, and explicit five authority denials. Conservative analytic
separate proof for this particular ground-only historical geometry:
R=3.000011 includes authoritative movement tolerance, other all living
retained enemies ruled out by circumscribed footprint lower bounds,
actual vertical-ignore false, nonnegative prior spent, wall top5.1>R.
Whole target lens distance+bound0.8915659534 < actual32-gon round
base inradius0.9795125263 (margin0.08794657″), strict wall overlap at all
allowed positions/rotations/elevation. Not general proof from a capped
search or new pass/rule. Root focused4/4 and independent7/7; source masks
raw/canonical pinned, no actual game or future training labels accessed.
Revised conservative test-only patch SHA
`f2754825cf5618b5ddf28ee07e3169370f7e3b58c2bb5e5968ef7db9fcab80e4`.
Evidence `.practice-artifacts/listhammer-daemons-diagnostic-v1/independent-overrun-paired/`.

### Exact singleton Overrun endpoint preflight after paired proof

`596919c` preflights only complete living singleton/nonrepeat ordinary
nonconsolidation Fight movement, using exactly engine final
`fightGeometryModels` retained/living enemy engagement and repeated
completed endpoint `validateTerrain` with same angle; uncertain/multi/
partial/repeat/pending/prebattle/override cases defer original engine.
Same seen slots; retained still authoritatively validated. Removed only
330 recorded original authority rejects, independently revalidated all330.
Actual fixed source v166 Lictor probes164→1, entire ordered legal
candidate/actions/reasons/features/heuristic/successor/fixed choice exact.
Independent normal repeats154.4/136.3ms (primary before1880/1681, after
163/127ms). Actual proved inaccessible Lucius167→0 no legal move/pass,
17/16ms independent, not inferred general impossibility. Prior seat2
boundary/perturbed one-probe legal1→1 same exact order, action/score,
successor,25/27 and29/22ms. No engine rules/reorder, not universal SLA.
Independent native10/10 including all330 old authority rejects, isolated
55/55. Patch SHA `4afe3d73b418171d40e6a8f7b99c489147229593e0aa8e0f2499fa8c80e0d4bc`,
independent after proof `4aeee3273012821b387400da9359e6478c21a05f5064c78aaf4096238c7b513f`,
parity `7606357a650e87061298aff159d80e8c92b1c26ee7015b183b966c9839e16965`.
Evidence `.practice-artifacts/listhammer-daemons-diagnostic-v1/independent-overrun-preflight/`.
