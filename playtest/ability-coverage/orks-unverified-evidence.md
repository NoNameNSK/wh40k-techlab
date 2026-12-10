# Orks implemented but unverified: evidence batch

Scope for these batches: reducer-backed Brute Bosses and Green Tide enhancements, plus four detachment rules. The shared detachment inventory remains unchanged.

## Evidence

`tests/ork-implemented-unverified.test.ts` exercises `boardModelProfile` after reducer roster setup.

- **Da Gobshot Thunderbuss**: the Warboss bearer receives the expected 6/7/-2/2 weapon profile; an unenhanced Boy does not receive it. Pass.
- **Brutal But Kunnin’**: the enhanced Warboss’s melee damage increases by 1, while a second unenhanced Warboss remains unchanged. Pass.
- **Ferocious Show-off**: verified +2 attacks for the bearer in an 11-model unit and +1 for the bearer in a 10-model unit. The bonus dropped from +2 to +1 after a casualty. The initial fixture had selected two models from the same 11-model unit. Pass.
- **Unstoppable Momentum (Blitz Brigade)**: a Wagon returns fixed Advance 6 and the free charge reroll source; an infantry control unit does not get fixed Advance. Pass.
- **Suspiciously Well Organised (Taktikal Brigade)**: Stormboyz gain Battleline and a qualifying fallback no longer blocks charge declaration; a control unit without the detachment rule remains blocked. Pass.
- **Adrenaline Junkies (Kult of Speed)**: Speed Freeks can charge after advancing and gain Assault after the move; an infantry control unit cannot charge after advancing. Pass.
- **Displays of Savagery (Bully Boyz)**: Meganobz gain Sustained Hits 1 on melee attacks only. Pass.
- **Skyborne Loons (Flyboyz)**: a riled Aircraft gets +1 to ranged hit rolls, while the same Aircraft without the riled condition does not. Pass.
- **Wreckin’ and Lootin’ (Wreckas)**: Flash Gitz reroll hit rolls of 1 when the attacker is within objective range; moving the objective away removes that reroll source. Pass.
- **Get Stuck In (War Horde)**: Orks gain Sustained Hits 1 on melee attacks, not ranged attacks. Pass.
- **Sneaky Little Gitz (Runt Swarm)**: Gretchin retain action permissions after advancing or falling back; control unit without the detachment does not. Pass.

Run `node --disable-warning=ExperimentalWarning --test tests/ork-implemented-unverified.test.ts`. All eleven tests passed.

This evidence does not verify the remaining Orks detachment rules or enhancements marked unverified in `detachment-inventory.json`.
