# Full-size setup transfer and real mandatory oath defect

The five saved published 2000-point Listhammer source lists were checked
against the current catalogue. None is an exact supported input: Tyranids,
Imperial Knights, Emperor's Children and Custodes have current point
mismatches, while T'au has an unsupported AIRCRAFT. Original exports remain
unchanged; no invented kit or geometry. The audit is source-only.

A separate clearly labelled stress fixture retains the legal published
compositions/kit with current catalogue costs; the declared one cheapest
nonessential removal gives Tyranids 1950 (Biovores 60 removed) and Knights
1945 (allied Inquisitor 65 removed). This is NOT an unchanged Listhammer
human list. Matched pointLimit2000; actual source key
`8cb65535a95b7a77fc314797ab2bd7c38fc7ecbcb9b1b8c6cbf629dab27f6faa`.
Four original automatic setup attempts stopped at mandatory Code Chivalric,
38/38 accepted exact prefix commands. The actual engine accepted an
explicit `selectChivalricOath`; four separate explicit setup controls all
completed, 136/136 commands, 23/23 models each, both seat swaps and real
first-player dice. No original attempt relabeled or retried.

Real bug: candidate generator failed to propose the required Knights oath
before formation. Fix checks actual current protocol eligibility/choices,
proposes all nine explicit deeds/qualities through the existing engine
legality checker, then returns to ordinary formation. No RNG guess or
in-battle oath changes. Tests cover both seats and no repeat/opponent
forced selection. Integrated commit `8a8c8d4`, independently reviewed;
strict old target-aware source artifact now correctly rejects candidates
source drift (no rebinding or historical admission weakening).

After integrated MONSTER fix and oath fix, all four autonomous setup
controls again finished: 136/136 exact, 23 models each, same four tape
hashes as explicit V2/isolated V3, no manually forced oath. Source proof
summary raw SHA256 `2038755fb14023e222a73b6e81b9c6f4468031740a7def9540f99a372d6e8aee`.
Current complete native regression 2357 total, 2350 passed, 7 skipped,
0 failed; log raw SHA256
`47d92140c86551631350994cb8a5a5f432003a370680108bcf317cfde1229e51`.
Proofs `.practice-artifacts/fullsize-transfer-v1/`. No user DB, remote push,
or human-level/full-size strength claim. One separate fixed baseline
stress full game may identify further runtime gaps; not an independent
candidate strength comparison.

## Full battle stress: continued exact original seed, not a strength series

Fixed original swap0/seed1947006 isolated debug game stopped at 37/37
accepted exact commands (34 setup + 3 gameplay), no illegal submission.
Mandatory `selectChivalricTyrant` requires an eligible living enemy
CHARACTER **model** ID; generator mistakenly offered unit IDs. Three
actual valid complete model IDs were independently demonstrated and all
unit IDs rejected. Patch `6eae9db` uses visible living model IDs, including
legal attached/reserve characters where engine permits. Exact prior 37
commands then actual automatic legal target accepted; 38/38 replay.

Next mandatory Singular Purpose for three Norn models was unavailable
to the generator. Actual original 38-prefix replay; 36 real legal
choices across three models (six objectives plus six living enemy units
per model) independently checked, correct owner even if inactive.
Patch `88c98ac` adds actual protocol ownership and precise model/target
forms, no repeats/dead/friendly. All three required choices accepted at
versions 40–42; same debug game advanced to 207/207 exact commands, R2
opponent Fight. No artificial re-roll. p95 2769.7ms max2917.5ms <3000,
no fallbacks or illegal actions, no terminal strength claim.

Next real blocker Paroxysm optional activation was required to be
resolved for inactive seat. Actual protocol offered enemy Armiger but
no true public LOS witness; shared automatic boundary appropriately
rejects untrusted human visibility assertions. Patch `9e02ac0` permits
only the exact targetless Paroxysm decline (specific rule/id, no other
attributes, correct actual protocol/owner), not a broad action-policy
relaxation or fabricated visibility. Original 207 exact replay; accepted
actual automatic targetless decline at version209 with no RNG; repeated
choice denied. Independent 27/27 focused tests and source safety checks.
Same isolated debug game continues, not a selective evaluation retry.
All exact original, patched-prefix and subsequent artifacts preserved
under `.practice-artifacts/fullsize-transfer-v1/`.

After the exact Paroxysm-safe continuation the SAME debug game reached
actual terminal at round 5: 441/441 accepted commands exactly replayed,
407 gameplay decisions, zero illegal/fallback/overbudget; p50 74.8ms,
p95 2690.35ms, max decision2961.61ms, max wall2963.38ms (<3000).
Original37→38→207 prefixes remained byte-equivalent entries with same RNG;
Paroxysm declined twice (versions209/253), no target/visibility assertion.
This is the original game continued under three separately verified
corrective patches, **not** a single immutable initial runtime or a
strength benchmark. Final summary raw SHA256
`afc4e03def00e5735f67089b79f97673046d89fd9b1c55cd4692f3e41de76707`,
tape canonical `48bf206bc13aa2b9017d370ca791d9afe4ad7fb3d12adb3713ab4c8872443261`
under baseline-game-resume-v4. Integrated Paroxysm current full native
2365 total,2358 passed,7 skipped,0 failed.
