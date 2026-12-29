# Disclosed paired V4 residual — combined on-policy development evidence

This is a development comparison, **not independent strength or deployment
evidence**. The previous V4 artifact remains the nominee; no runtime default,
search, or role allocation was changed by this experiment.

## Predeclared data and selection

Before the new opportunity outcomes were available, the immutable plan
`.practice-artifacts/paired-intent-v4-onpolicy-predeclared/plan.json` fixed the
source hashes, parent partitions, 24-parent manifest
`1a38b1b92eb475121fb287f5984909073bf09ac67bcea45f0e25d15dd4e2cae9`, grid
(cap 0.5, 1, 2 × L2 0.01, 0.1, two allocators), and rule for retaining or replacing
the original frozen model. Plan SHA-256:
`b9372a57968f7f06c37e99ce8617c964b95c8d956ddb0ab941837d8bb7164319`.
Only train parents fit weights/normalization. Selection uses disclosed
validation against the corrected legacy heuristic, requires no worse terminal
regret, and a strict short-VP regret or paired informative accuracy gain; a
new refit must also strictly beat an eligible frozen model. New parents are
role-onpolicy-v1-parent-0..5, three train and three validation, the same two
disclosed diversity scenarios, not new independent scenarios.

Source collector admitted five full parents, 10 decisions, 40/40 exact branch
replays (1,846 branch commands); 20 groups, 12 train and eight validation.
Parent 5 did not finish and was excluded **before** labels, but remains in the
manifest. Source SHA:
`cd2d4b662dc6194a7f0dd62742851f844e375a4f94f58a79da98605586c3c438`.
Historical labels are preserved, not replaced with current heuristic scores.
The combined extractor rechecked 190 old unique legal previews under both
current corrected allocators, 18,240 feature coordinates across all rows
exact, then appended 20 new groups without exclusions. Actual historical
allocator/style are recorded; new features use the fixed balanced planner.
Neither closed nor pilot data was accessed.

| Dataset | Groups | SHA-256 |
|---|---:|---|
| legacy-corrected V4 + new | 170 | `699cf0a79ecd4ba805b968229e506914560d6d2a90a8d3c2e13863c7829acf9d` |
| role-aware V4 + new | 170 | `a1a1b78ee7003d6e4d55078b35e02c918500271c52a57471bfb066511d8c2230` |

Both datasets contain identical outcome labels (canonical SHA
`897bd4148834651338a20b2d23083601c6557fbb2c84e43749da0e31a48ffcae`).
86 train groups (27 informative), 84 validation (33 informative).
New groups: four informative train pairs, three informative validation pairs.
Lineage sidecars include both original diversity plan/preflight and exact
role-onpolicy extension, SHA
`a5c5ab5315908b1006679f1d4adcb8b3e3ba31c2238fe2d4a0ee6a365963014c`.

## Actual outcome

| Disclosed validation | Corrected legacy prior | Frozen prior + residual |
|---|---:|---:|
| Mean short-VP regret (68 short groups) | 0.970588 | 0.647059 |
| Pairwise informative accuracy (49 pairs) | 0.530612 | 0.591837 |
| Terminal regret (16 groups) | 0.0625 | 0.0625 |
| Mean short-VP difference | -4.5 | -4.176471 |
| Informative optimal-choice rate (33 groups) | 0.515152 | 0.606061 |
| New-only short regret (8 groups) | 2.125 | 0 |
| New-only pairwise accuracy (3 informative pairs) | 0.333333 | 1 |

12 new residuals were fit. Best new legacy short regret 0.691176,
best role-aware 0.720588; neither beats the frozen 0.647059. No new model is
nominated. Retain the byte-identical original legacy cap2/L2.01 artifact sha
`74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc`.
Its training data/split are still the original 150 groups and 18 parents.
The new split is comparison evidence only and must not be put into its model
training metadata.

The gain is concentrated: shooting group regret 2.1 → 1.1 (22 groups, 13
informative pairs), charge+pass 2 → 1.666667 (6 groups, 4 pairs).
Movement 0.291667 (36 groups, 24 pairs) and movement+pass 0.5 (10 groups, 3
pairs) unchanged, melee 4 groups all tied. The entire incremental new-only
gain is parent3 (4 groups, 3 informative pairs), while parent4 has only ties.
Old diversity motion/combat sources unchanged. This is **not** evidence of
robust movement improvement, broad transfer, terminal strength improvement,
or a causal advantage from changing battle plans. Full independent testing
remains necessary.

## Reproducibility

The new extraction, fit and verification scripts are standalone and do not
modify gameplay source. Actual outputs:

- `.practice-artifacts/{legacy,role}-intent-v4-onpolicy/` — immutable plan,
  datasets, checksums, split, lineage, summaries.
- `.practice-artifacts/paired-intent-v4-onpolicy-fit/report.json` SHA
  `31c44381c4ca61ce575ade54abb68671f8b3e188adcac2d95496450b20977655`
  — complete metrics by parent, phase, family/scenario/source plus all grid
  entries, frozen nomination and old/new controls.
- Repeat all 16 fit JSON files byte-identical.
- TS parity rebuilt all 210 unique actual masked legal previews, 420 action
  scores, 10,080 feature coordinates exactly (5,040 unique), heuristic error
  0, score error 1.77636e-15, largest absolute residual 1.99998432 ≤ cap 2.
  Evidence SHA `cfc76b2d768388f608f6bddf1cc3bc702d0730a5aa6c25c7f455c32ae94490d0`.

Proceed only to the separately predeclared cross-faction paired full-game
screen with the unchanged candidate. Unlike this disclosed comparison, actual
full-game success and exact replays are necessary to establish candidate quality.
