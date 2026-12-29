import { internalRivalriesCharacter, avatarOfPerfectionActive, movementPhaseKey, lightOfTheEmperorApplies, attackBoostChargePenalty, cpTurn, postShotMovementPenalty, skyMoveFor, annihilationLegionUnit, unitBelowHalfStrength, hasChivalricQuality, khorneBlessingApplies, commanderModeApplies, matriarchAuraApplies, datasheetMovementRollBonus, synapticImperativeActive, detachmentChargeRollBonus, attackBoostChargeBonus, csmUnitBearer, chaosMarkedEnemy, rosterStratagemActive, graviticPulseActive, chargeRunesOfFortune, gravInhibitorChargeTargets, type Seat, type Snapshot } from '@techlab/protocol';

// Pure model of a normal declaration, shared by game resolution and search.
// Reactions applied after declaration may still change the roll or targets.
export function declaredChargeModifiers(state: Snapshot, actor: Seat, members: NonNullable<Snapshot['models']>,
    targets: string[], harpoonedTarget?: string) {
  const unit = members[0].id.split('-').slice(0, 2).join('-');
  const rivalsIgnore = internalRivalriesCharacter(state, unit) || avatarOfPerfectionActive(state, unit);
  const agile = state.rosterStratagemEffects?.['Preternatural Agility phase:' + unit] === movementPhaseKey(state);
  const penalty = !rivalsIgnore && !agile && !lightOfTheEmperorApplies(state, members[0]) && attackBoostChargePenalty(state, unit, targets, Number(state.neocapacitorPenalty?.[unit] === cpTurn(state)) + postShotMovementPenalty(state, unit, 'charge') +
    (skyMoveFor(state, unit)?.penalty ?? 0)) || undefined;
  const annihilation = annihilationLegionUnit(state, unit, true) && targets.some(target => unitBelowHalfStrength(state, target));
  const bonus = (Number(hasChivalricQuality(state, members[0], 'challenge')) +
    Number(khorneBlessingApplies(state, members[0], 'Unbridled Bloodlust')) +
    Number(commanderModeApplies(state, members[0], 'Banner of the Emperor Victorious')) +
    Number(matriarchAuraApplies(state, members[0], 'The Fiery Heart')) + datasheetMovementRollBonus(state, unit) +
    Number(synapticImperativeActive(state, unit, 'Surging Vitality')) + detachmentChargeRollBonus(state, members[0]) + 2 * Number(!!harpoonedTarget) +
    attackBoostChargeBonus(state, members[0], targets) + Number(annihilation) +
    Number(!!csmUnitBearer(state, members[0], 'Veterans of the Long War', 'Eager for Vengeance') && targets.includes(chaosMarkedEnemy(state, actor) ?? '')) +
    2 * Number(rosterStratagemActive(state, 'Desperate Devotion', unit))) || undefined;
  const gravitic = !rivalsIgnore && graviticPulseActive(state, unit) ? true as const : undefined;
  const runesOfFortune = rivalsIgnore ? undefined : chargeRunesOfFortune(state, targets);

  return { penalty, bonus, gravitic, runesOfFortune, annihilation,
    gravInhibitorTargets: gravInhibitorChargeTargets(state,members[0],targets) };
}
