# Manual singleton movement around walls — user report 27 December

The ordinary browser emitted `placeModel` at each drag release. For a
single living MONSTER or VEHICLE (and other singleton), the engine called
`finishCommandMove` immediately, marked `normalMoveCompleted`, and rejected
a second otherwise legal segment. Reproduced in the actual ordinary
browser with registered Exocrine, M8, oval 120×92: first drag 2.5″ accepted,
next legal release rejected and position/version unchanged.

The fix is an opt-in ordinary human manual `continueMove` action flag.
It uses cumulative `movementUsed`, existing move draft semantics and an
explicit visible «Завершить движение» button showing remaining distance.
Each segment, including each rotation, is checked by the engine; illegal
wall crossing, enemy/invalid endpoint, exceeding M, second unit, changing
movement mode/override or acting after finish are rejected. Existing
atomic `placeModel`/`moveUnit` callers including the bot remain unchanged.
Special/arrival/charge/random M workflows are not implicitly replaced.
Explicit completion or phase request validates final position, records
completion and queues move-end reactions once. Independent checks confirm
Fires of Covenant and Floating Death do not fire during draft and are
not lost at finish; invalid endpoints retain the draft.

Final isolated actual Chromium reproduced a route of three release/rotation
steps with Exocrine (final (22.5,24), facing 3°, 7.402/8″), committed only
at separate finish. Ordinary human-room 3/3 and monster regression 1/1.
The tested final exact engine, protocol and battlefield source SHA256 were
`f6fb5a3f40b5a3405fa699a3ea4ec046db4247888b72f4ec2822f320053a9860`,
`8d8f330667e99beea1f1b76b81ff5239ade000e56255063c4bd40ab375a861cc`,
`ac15a0d01128d0768ddf4470942e8ee6d6bdb7402044736ab9310e3db988f4a4`.
Integrated commit `f277bcc` copied exactly those source bytes and two tests.
Full native regression 2356 total, 2349 passed, 7 skipped, 0 failed.
Native log SHA256 `74b9bc8448194037ee76484cf41ea027d7245eeb9c5399f659b9ec18f977c55a`.
Actual repro/final browser proof in `.practice-artifacts/monster-move-user-fix/`.
Independent engine checks in `.practice-artifacts/monster-manual-move-independent-review/`.
No user DB, push, or user PC deployment. Exact older bot evaluation
runtime remains archived, not re-certified on the new source fingerprint.
Separate network isolation test also passed with its required environment
explicitly enabled (1/1); total unique Chromium 5/5. Final isolated proof
summary SHA256 `318b5a4b2ab4a22675f652b477db9f12f1c4f4f4ddde0e6b08be009b0c72d919`,
patch SHA256 `1418255e83e301a734e0e349407e36b6d14d8d61fd787f58bb7e06855f4febe9`.
