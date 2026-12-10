# Chaos Daemons detachment evidence

Focused reducer coverage from `tests/chaos-daemons-unverified.test.ts` (2026-12-09):

| Inventory entry | Evidence | Result |
|---|---|---|
| Daemonic Incursion — Warp Rifts | `closeDeepStrikeOptions` offers the rule for a Khorne Deep Strike unit; `closeDeepStrikeRegionIssue` accepts a matching Bloodthirster anchor and rejects a Nurgle anchor. | Pass |
| Daemonic Incursion — A’rgath, The King of Blades | Khorne bearer receives +1 melee Attacks and Strength; changing its god keyword removes the bonus. | Pass |
| Daemonic Incursion — The Everstave | Tzeentch bearer ranged weapon gains +3" Range and +1 Strength. | Pass |
| Daemonic Incursion — The Endless Gift | Nurgle bearer receives Feel No Pain 5+; wrong god does not receive it. | Pass |
| Daemonic Incursion — Soulstealer | A Slaanesh bearer that kills in melee can regain a lost wound after the recovery roll. | Pass |
| Plague Legion — Font of Spores (Aura) | Nearby Nurgle unit gains improved melee AP; the bonus ends outside 6". | Pass |
| Plague Legion — Droning Shroud (Aura) | A nearby Nurgle unit cannot be targeted by a ranged attack from beyond 18". | Pass |
| Shadow Legion — Mantle of Gloom (Aura) | Enemy unit engaged with the bearer loses 1 OC. | Pass |
| Shadow Legion — Fade to Darkness | At end of Fight, a qualifying unengaged bearer with a recorded unit kill returns its unit to Strategic Reserves. | Pass |
| Shadow Legion — Malice Made Manifest | At Fight phase start, an engaged enemy is a valid target; a D6 result of 6 inflicted 3 mortal wounds. | Pass |
| Cavalcade of Chaos — Unholy Avalanche | A mounted unit in Cavalcade remains eligible to declare a charge after its recorded Fall Back move; the Blood Legion control case remains ineligible. | Pass |
| Cavalcade of Chaos — Soul-shattering Charge (Upgrade) | After a charge, a unit can target an enemy within 3" when another model in that unit is engaged; the extra target access expires after Fight phase. | Pass |

Runs: `node --test tests/chaos-daemons-unverified.test.ts` — 11 tests passed after this batch.

TypeScript check: `tsc --noEmit` was started, but the compiler produced no output and remained running for over two minutes, so it was interrupted. No type errors were observed before interruption; a completed typecheck is still pending.

This is a partial evidence batch. Remaining unverified Chaos Daemons rules and enhancements still need independent verification; stratagems are out of scope. No engine or shared inventory edits were made.
