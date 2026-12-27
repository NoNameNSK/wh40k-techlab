import {randomMovementRollOption, pendingRandomMovementUnit, randomMovementRecord} from '@techlab/protocol';
import { secondaryCardMaximum } from '@techlab/protocol';
import { canPassFight, footprintInTableQuarter } from '@techlab/protocol';
import { skullThroneBlessingReady } from '@techlab/protocol';
import { attackBoostChargeTargetIssue, attackDefenceFightOnDeath, broodProgenitorApplies, datasheetFightOnDeathOption, overwatchBlockOptions } from '@techlab/protocol';
import { retreatShootingForecast } from './ai-aow-retreat.ts';
import { evaluateAowLanes } from './ai-aow-lanes.ts';
import { probePolygonContest } from './ai-polygon-contest.ts';
import { declaredChargeModifiers } from './charge-modifiers.ts';
import { bileAugmentationOptions, canOutflankIntoEnemyZone, commandSupportTargets, delayedMutationOptions, divineInterventionOption, kindredSorceryOptions, leaderAdvanceReroll, outOfPhaseChargeOptions, plagueMiasmaOptions, risenRubricaeOptions, screamingDescentTargets, sekhetarSupportOptions, shieldOfFaithOptions, spiderSpecimensTargets, unravelledFatesTargets } from '@techlab/protocol';
import { arcaneFocusPayments, cabalRituals, cabalRitualTargets, extendedMeleeTarget, warpmeldSacrificeOptions, warpSyphonTargets } from '@techlab/protocol';
import { sensorMission, sensorMarkerSetupOptions, sensorSweepRemovalOptions, sensorRelicSecured, punishmentTargetOptions, punishmentDeparturePoints, consecrateOptions, surveilActions, surveilTargetScores, surveilTheFoePoints, battleFocusMovementOptions, battleTurnIndex, deathTrapAreas, deathTrapOptions, canReplaceTacticalSecondary, activeSecondaryReviewClosed, discardableSecondaries, invalidMovementPositions, missionTerritory, objectiveMissionActions, objectiveMissionRules, registeredReserveExitStratagems, subterraneanArrivalEffect } from '@techlab/protocol';
import { reserveReplyThreat } from './ai-enemy-reply.ts';
import type { OpponentCapabilities } from './ai-opponent-understanding.ts';
import { deceptorFormationOptions, huronMotivationOptions } from '@techlab/protocol';
import { adamantineAvalancheWindow, khorneBlessingRerollOptions, khorneBlessingWindow, worldEatersEnhancementOptions,
  wrathOfKhorneOptions } from '@techlab/protocol';
import { artillerySupportOptions, currentChivalricChoices, guerrillaAdeptsTarget, knightDefensiveLine, knightFoundationOptions, masterManoeuvristOptions,
  deathGuardPlagueChoice, dreadAspectOptions, dreadLordEnhancementOptions, flyblownFormationOptions, maleficSurgeOptions, miasmicBombardmentOptions, objectiveStratagemPayments, objectiveStratagemTargets, onKnightDefensiveLine, questorisEnhancementOptions, shootingSelectionOption, tyrantsShadowOptions, unitSetUpThisTurn, votannDeploymentOptions,
  votannDetachmentBearer, votannYieldOptions } from '@techlab/protocol';
import {
  accomplishedTacticianOptions, accomplishedTacticianWindow, agentsFormationOptions, agentsPriorityOptions, blindingSpeedOption, chaosMarkedEnemyOptions,
  combatDoctrineOptions, exquisiteSwordsmanshipOption, fightStrikeOption, formidableResolveTargets, possessedBladeOptions,
  riseToChallengeOptions, sensationalPerformanceOption, sublimePrescienceTargets,
  channelledForceOption, greyKnightEnhancementOptions, greyKnightMoveOptions, proximityMoveIssues, sigilOfExigenceOptions,
  sigilPlacementIssue, surgeMoveTargets,
  mechanisedAssaultEmbarkOptions, summonedSlaughterOptions,
  bloodTitheOptions, bloodTitheStratagemOptions, bondsmanOptions, chapletOfSacrificeChoice, daemontideOptions, drawnToTheSlaughterOptions, factionWarlordOptions, integratedTacticsTarget, khorneBlessingOptions, khorneIdolOptions, ourTimeIsNighOption, psionicParasitismOptions, roundCpWarlordRule, selectedShootingUnit,
  canGainExtraCp, enragedBehemothsAttack, mindhungerApplies, surpriseAssaultApplies, temptingTargetChoices, tunnelIngressOptions, tunnelIngressPlacementIssue, tunnelMarkerPlacementIssue,
  aquilaKillTeamToughness, closeQuartersFireRule, closeQuartersNoBlastIssue, counteroffensiveOptions, counteroffensiveOwner, crushingImpactOptions, legacyDemolisherFire, normalizeKeyword, resourceTransmutationAvailable, reverberatingSummonsOptions, smokescreenOptions, watcherDamageOption,
  advanceFor, advanceIssue, airRaidOptions, arrivalBlocksMovement, automaticWeaponAbilities, baseDistance, boardModelProfile, boardMovementMode, burdenGuardAssignments, burdenGuardedObjectives, burdenOfTrustPoints, destroyedEnemyUnitsThisTurn, noPrisonersPoints, overwhelmingForceDestroyedUnits, overwhelmingForcePoints, canDeclareOverwatch, canFightAircraft, canRerollCharge, canSelectChivalricOath, detonatorOptions, hasExtraAttacks, overwatchTargetProtection, unitShotThisPhase, weaponProfileGroup, weaponTargetIssue, alternativeWeaponProfileGroup, independentlySelectableRangedProfile,
  assaultIngressCarrier, assaultIngressPassengers,
  bondsmanStratagemPartners, chargeDeclarationStratagemOptions, closingRosterStratagemOptions, isBondsmanStratagem, recentDisembarkStratagemOptions, recentFallBackStratagemOptions,
  rosterStratagemAttackTargetIssue, rosterStratagemPayments, shootingCompletionStratagemOptions,
  canticThrallnetOptions, dreadfulFoeOptions, favouredKatahTargets, freeChargeRerollRule, haloOverrideOptions, martialKatahOptions, omnissiahAutosermonSource, omnissiahBenedictionOptions, phaseHealingOption, sallyForthOptions,
  acquisitionObjectiveOptions, chronoshardOption, combatDrugOptions, conductorOfTormentOption, cyberneticaReactionSources, exploratorBearer, labyrinthineCunningOption, gscIndustrialisedDestruction, modelInObjectiveRange, radBombardmentOptions, sadisticFulcrumTargets,
  etherealPathwayOptions, guidingPresenceOptions, informantNetworkOptions, leechbitePlateOptions, murderousAgendaOptions,
  spiritConclaveGuideOptions,
  lethalReprisalOptions,
  corsairArchraiderOptions, lucidEyeOptions,
  tauPrototypeOptions, tauStudentOptions, tauSupportOptions,
  canChooseDaemonicAllegiance, canSelectChivalricTyrant, canSelectFatedHero, canSelectSingularPurpose, canSelectVulkanObjective, canUseInsaneBravery, fatedHeroKeywords,
  canChooseNurglePlague, canUnleashShadowInTheWarp,
  chargeContacts, chargeDraftIssues, chargeFor, chargeLimit, chargeRunesOfFortune, chargeTargetUnits, closeDeepStrikeRules, coherenceCasualtyUnits, coherenceViolations, combatDisembarkOption, commandBattleShockTests, consolidationObjectives, counterchargeBaseCost, counterchargeIssue, counterchargeTargets, ctanPowerOption, deffFromShadowsOptions,
  commanderModeOptions, currentFightMovement, daemonicPatronsUnit, declareChargeIssue, defendStrongholdPoints, displayOfMightPoints, forwardPositionPoints, secureNoMansLandPoints, temptingTargetPoints, distanceToObjective, fightGeometryModels, fightMoveDistance, fightOrder, fightStanceOption, inevitableDeathOption,
  emergencyCircularLanding, emergencyLandingRank, enemyWithin, fallBackFor, fitsBattlefield, fitsZone, fixedAdvance, floatingDeathTargets, gridPositions, groundMineOptions, guardOrderOptions, hasDeepStrike, hasKeyword, hasModelRule, hasSecondaryTarget, helbruteFrenzyOptions, bossOfDaHuntEscort, isBossOfDaHunt, inMeleeRange, loneOperativeDistance, matchesMissionPair, mortalWoundTargets, transportDisembarkFormations,
  exactFootprintPointDistance, inside, krootPackmatesOptions, lordOfTheStormOption, manualDefenceOptions, matriarchRelicOption, minimumFootprintProjection, movementCharacteristic, movementPhaseKey, movementSpent, nearestFootprintPoint, neuralDisruptionTargets, neuroloidTargets, normalMoveCrossesEnemy, objectiveAreas, objectiveControlForState, phaseDefenceOption,
  outline, overlapsAt, parasiticInfectionOption, parasiticInfectionPlacementIssue, pileInAssessment, pileInTargets, primaryPair, rangedAttackBonuses, rangedEngagementIssue, reserveReturnOptions, reserveReturnRules, ripperSwarmTokens, scoutDraftIssues, scoutRange, seedSporeMinesIssue, seedSporeMinesModels,
  shootingPowerOptions, sightGeometry, simultaneousGroundMineOpening, sporeMinePlacementIssue, sporeMineTokens, stasisMovementOption, cultMarkerIronSources, findCultAmbushMarkerPlacement, summonTheCultPlacementIssue, summonTheCultSources, supportsAutomaticMelee, supportsAutomaticShooting,
  tacticalPool, touchesZone, transportArrival, trappedPassengerUnits, unitActionPermissions, unitInSynapseRange, unitPsychicOptions, unitRangedAssault, unitStartedAction, validateTerrain, visibleToShooter, withinTableEdgeUnion, woundThreshold,
  type Command, type Layout, type MissionPack, type RoomEvent, type Seat, type Snapshot,
} from '@techlab/protocol';
import { attackStratagems, detachmentAttackOptions, unitSustainedHits } from './detachment-attacks.ts';
import { proximityChoiceDuringTransition } from '@techlab/protocol';
import { adrenalSurgeActive, adrenalSurgeTargets, canSelectHyperAdaptation, canShootAfterRetreat, coteriePactPoints,
  coteriePledgeOptions, eligibleChargeTargets, hyperAdaptationEffects, maximumCharge, rosterStratagemActive,
  rosterStratagemTargets, thrillSeekersTargetIssue, type RosterStratagem } from '@techlab/protocol';
import { coverPositions, deploymentOptions, rangedThreat, rangedThreatEvaluator, type DeploymentTasks } from './ai-deployment.ts';
import { casualtyOrder } from './ai-casualties.ts';
import { applyAction, MatchError } from './match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from './match-random.ts';
import { closingObjectiveStratagemOptions, destroyedObjectiveStratagemOptions, hiddenBeyondDetection, isHidden, isReserveDenialStratagem, openingObjectiveStratagemOptions, openingRosterStratagemOptions, pendingAttackStratagemOptions,
  postShotStratagem, postShotStratagemPayments, reservePlacementDenial } from '@techlab/protocol';
import { canScuttle, crossesModels, fliesForMove, rapidIngressOptions, scuttlingMoveIssue, terrainBypassMode, traceTemporaryMovement,
  translocationShroud, unrestrictedModelMovement } from '@techlab/protocol';
import { advancedTransportDisembarkIssue, assaultVehicleMode, bioMinefieldBlocksAdvance, disembarkIssues, raiderDisembarkDistance,
  reanimationTargets, revivalPlacementIssue } from '@techlab/protocol';
import { meanCharacteristic, roleLabel, rosterRoles, targetClass } from './ai-roles.ts';
import { planDeploymentFormation, plannedDedicatedTransportSplit } from './ai-formation.ts';
import { activeTacticalPolicy, scoreMovement, type MovementFeatures, type ShootingWeights, type TacticalPolicy } from './ai-tactical-policy.ts';
import { orderShots } from './ai-shooting-policy.ts';
import { beaconDesignationOptions, beaconSecondaryPoints, endTurnMissionScoringWindow, beaconStanding, cleansedObjectives, cleanseOptions, cultAmbushMarkerToken, cultInfiltrationIssue, cultInfiltrationOptions, plunderOptions, plunderSecondaryPoints, ramJetsSource, spiritLeechChoice, splitHorrorOption, weaponModeApplies, weaponModeOptions } from '@techlab/protocol';
import { animusDamperOptions, choosesMultipleRerolls, distortionExpansionOptions, starshatterCommandOptions, worthyFoeOptions } from '@techlab/protocol';
import { isFallBackInterruptionStratagem, plunderTerrainAreas, vanguardOperationOptions, vanguardOperationCompleted } from '@techlab/protocol';
import { canWarCry, moveImpactRules, unitHasWaaagh, waaaghRiledUp } from '@techlab/protocol';
import { activeFightOnDeath, availableOverwatchAbilities, brutalExampleCasualties, commandModelRestorationOptions, cpTurn, demolitionChargeTargets, dreadAbilities, dreadChoiceWindow, fightSupportOptions, forcedMoraleDecision, huntedUnitOptions, miracleOptions, solitaireBlitzOption,
  fieryConvictionOption, lethalObsessionTarget, mayEnterReserveInFirstRound, mephistonPowerOption, moraleAbilityOptions, mortarionReactionOptions,
  overwatchAbilityRules, overwatchBlocked, psychicBarrierOption, stratagemBlockedByBattleShock, stratagemDiscounts, stratagemTargetAvailable, timedEnemyMarkOptions, unleashWrathOptions } from '@techlab/protocol';

type Action = Command['action'];
type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Positioned = Model & { position: Point };
type Unit = Positioned[];
type MovementIntent = 'position' | 'mission' | 'attack' | 'cover' | 'screen' | 'support';
export type Decision = { action: Action; reason?: string; trade?: number; missionSwing?: number; tacticalAdvance?: 'outflank';
  aim?: ShootingWeights;
  deployment?: { protection: number; firstTurnThreats: number; shootingDamage?: number; chargeDamage?: number;
    response?: { value: number; progress: number; attackValue: number; passengers: number }; leavesRoom?: boolean };
  movement?: { fixed: number; features: MovementFeatures; score: number; intent?: MovementIntent; targetUnit?: string; attackSetup?: number; replyExposure?: number; escortValue?: number };
  transportIntent?: { carrier: string; passenger: string };
  verifiedCharge?: { chance: number; firstLegal: number; control: number; controlChance: number }; };
export type AgentProfile = 'balanced' | 'territory';
// Offline diagnostic. Neither its wider search nor its answers are used in a room.
export type MovementAudit = {
  polygonReply?: { marker: number; oldRisk: number; newRisk: number; baseRisk: number; ms: number };
  generated: number;
  retained: number;
  edges?: { offered: number; scanned: number; geometryPass: number; positive: number; scores: { unit: string; marker: string; score: number; primaryDelta: number }[] };
  timings: { generateMs: number; exactMs: number; replyMs: number };
  rows: { rawRank: number; retainedRank?: number; checkedInEight?: boolean; score: number; checkedScore: number; decision: Decision;
    currentVP: number; heldVP: number; lostOnReply: number; checkedMs: number }[];
};
export type DecisionFrame = {
  state: Snapshot;
  turnStart: Snapshot;
  actor: Seat;
  roster?: Extract<Action, { type: 'setRoster' }>;
  layouts: Layout[];
  missions?: MissionPack;
  profile?: AgentProfile;
  formation?: Extract<Action, { type: 'declareFormation' }>['formation'];
  /** Replay declared reserves, Deep Strike assignments and passengers without auto-additions. */
  exactFormation?: boolean;
  deploymentTasks?: DeploymentTasks;
  primaryScored?: boolean;
  automaticMissionScoring?: boolean;
  reactionStarted?: boolean;
  secureAssetObjective?: number;
  secureAssetUnit?: string;
  sabotageObjectives?: Record<string, number>;
  vanguardAction?: { unit: string; area: number };
  previousTurnLosses?: number;
  openingRedraws?: string[];
  destroyedFromObjective?: boolean;
  autoFinish?: boolean;
  tacticalPolicy?: TacticalPolicy;
  attackUnits?: readonly string[];
  movementSearch?: 'legacy' | 'expanded' | 'probe' | 'rollout';
  auditMovement?: (audit: MovementAudit) => void;
};

const enemySeat = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unitOf = (model: Model) => model.id.split('-').slice(0, 2).join('-');
const onField = (model: Model): model is Positioned => !!model.position && model.wounds > 0;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const radius = (model: Model) => Math.hypot(model.width, model.length) / 50.8;
const closeEnough = (a: Positioned, b: Positioned, range: number) =>
  distance(a.position, b.position) <= range + radius(a) + radius(b);
const engaged = (model: Positioned, opponents: Positioned[]) => inMeleeRange(model, opponents);
const describe = (action: Action, reason?: string): Decision => ({ action, reason });

export function prematureAggression(exposure: number, previous: number, replyFraction: number, counterValue: number, ownValue: number) {
  return exposure > previous && (replyFraction >= .42 || exposure >= (ownValue >= 120 ? 5 : 6)) &&
    counterValue < Math.max(25, ownValue * .45);
}

// A forecast VP isn't a roster point. This exchange rate is a policy
// parameter for the experimental style, not part of mission rules.
export function strategicTrade(material: number, expectedVP: number) {
  return material + 40 * expectedVP;
}

// The scorer needs the performer itself to contribute OC at completion.
export function preferContributingMissionActors<T extends { unit: string; objective: number }>(
  sameMarker: T[], control: { controller: Seat | null; contributing: string[] } | undefined, actor: Seat,
): T[] {
  if (control?.controller !== actor) return sameMarker;
  const contributing = new Set(control.contributing.map(id => id.split('-').slice(0, 2).join('-')));
  const ready = sameMarker.filter(choice => contributing.has(choice.unit));
  return ready.length ? ready : sameMarker;
}

export function prioritizeFavorableTrades(options: Decision[]): Decision[] {
  const actionsByUnit = new Map<string, number>();
  const key = (id: string) => id.split('-').slice(0, 2).join('-');
  for (const { action } of options) {
    if (action.type !== 'beginPlunder' && action.type !== 'beginCleanse' && action.type !== 'setUnitAction') continue;
    if (action.type === 'setUnitAction' && !action.performing) continue;
    const unit = key(action.type === 'setUnitAction' ? action.id : action.unit);
    const vp = action.type === 'beginPlunder' ? 5 : action.type === 'beginCleanse' ? 2 : 3;
    actionsByUnit.set(unit, Math.max(actionsByUnit.get(unit) ?? 0, vp));
  }
  const ahead = options.filter(option => {
    const { action } = option;
    const source = action.type === 'proposeShot' ? action.attacker : action.type === 'selectShootingUnit' ? action.id : undefined;
    const opportunity = option.missionSwing !== undefined && source ? actionsByUnit.get(key(source)) ?? 0 : 0;
    return (option.trade ?? 0) >= strategicTrade(12, opportunity);
  });
  return ahead.length ? [...ahead, ...options.filter(option => !ahead.includes(option))] : options;
}
const request = describe({ type: 'request' });

export function* directMovementOptions(state: Snapshot, actor: Seat): Generator<Decision> {
  const control = objectiveControlForState(state);
  const objectives = state.layout?.objectives.filter((_, index) => control[index]?.controller !== actor) ?? [];
  const phase = movementPhaseKey(state);
  const used = new Set<string>();
  for (const model of state.models ?? []) {
    if (model.owner !== actor || !model.position || model.wounds <= 0) continue;
    const unit = unitOf(model);
    if (used.has(unit)) continue;
    used.add(unit);
    if (movementSpent(model, phase)) continue;
    const origin = model.position;
    const target = objectives.flatMap(({ name, marker }) => marker ? [{ name, dx: marker.x - origin.x, dy: marker.y - origin.y }] : [])
      .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0];
    if (!target) continue;
    const distance = Math.hypot(target.dx, target.dy);
    if (distance < .2) continue;
    for (const fraction of [.95, .65, .35]) {
      const step = Math.min(1, fraction * movementCharacteristic(state, model, true) / distance);
      if (step * distance >= .2) yield describe({ type: 'moveUnit', id: model.id,
        position: { ...origin, x: origin.x + target.dx * step, y: origin.y + target.dy * step } },
        model.unit + ' · в сторону цели ' + target.name);
    }
  }
}

function chargeChance(required: number) {
  let success = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= required) success++;
  return success / 36;
}

function unitPoints(state: Snapshot, model?: Model) {
  return model ? rosterRoles(state).get(unitOf(model))?.points : undefined;
}

function expectedWeaponDamage(state: Snapshot, model: Positioned, target: Positioned, targets: Unit,
  weapon: NonNullable<NonNullable<ReturnType<typeof boardModelProfile>>['weapons']>[number], overwatch: boolean,
  synapseStrength: number, stratagem?: typeof attackStratagems[keyof typeof attackStratagems], planAdrenal = false, planPatrons = false) {
  const baseRules = automaticWeaponAbilities(weapon) ?? {};
  const rules = weapon.range !== null && subterraneanArrivalEffect(state, 'Enfilading Emergence', unitOf(model)) ?
    { ...baseRules, sustainedHits: Math.max(1, baseRules.sustainedHits ?? 0), ignoresCover: true } : baseRules;
  const adaptation = hyperAdaptationEffects(state, model, targets);
  const pactPoints = coteriePactPoints(state, model);
  const behemoth = enragedBehemothsAttack(state, model);
  const defence = boardModelProfile(state, target);
  const distance = baseDistance(model, target);
  const cover = weapon.range !== null && !rules.ignoresCover && !rules.psychic &&
    hasKeyword(target.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM') &&
    (state.layout?.terrainAreas ?? []).some(area => touchesZone(target, target.position, target.angle ?? 0, area));
  const { attackBonus, damageBonus } = rangedAttackBonuses(rules, targets.length, weapon.range !== null && distance <= weapon.range / 2);
  const criticalFaces = pactPoints >= 7 || weapon.range === null && (planAdrenal || adrenalSurgeActive(state, model)) ? 2 : 1;
  const hit = overwatch ? 1 / 6 : rules.torrent || weapon.hit === null ? 1 :
    Math.min(5, Math.max(criticalFaces, 7 - weapon.hit - Number(cover) + behemoth.hit)) / 6;
  const purpose = state.singularPurpose?.[model.id];
  const vowedTarget = !overwatch && purpose && 'target' in purpose && purpose.target === unitOf(target);
  const hitRerollFactor = stratagem?.rerollHits || vowedTarget || rosterStratagemActive(state, 'Martial Perfection', model.id) ?
    2 - hit : pactPoints >= 1 || !overwatch && !rules.torrent &&
      (surpriseAssaultApplies(state, model) || mindhungerApplies(state, model, targets)) ? 7 / 6 : 1;
  const criticalHit = !overwatch && !rules.torrent && weapon.hit !== null ? hitRerollFactor * criticalFaces / 6 : 0;
  const lethal = rules.lethalHits || stratagem?.lethalHits || adaptation.has('lethal') ||
    weapon.range !== null && broodProgenitorApplies(state, model) ||
    weapon.range === null && pactPoints >= 5 ? criticalHit : 0;
  const rolledHits = hit * hitRerollFactor +
    criticalHit * Math.max(rules.sustainedHits ?? 0, unitSustainedHits(state, model.id),
      Number(adaptation.has('sustained') || weapon.range === null && pactPoints >= 5)) - lethal;
  const anti = rules.anti && hasKeyword(target.keywords, rules.anti.keyword) ? rules.anti.threshold : 6;
  const patrons = weapon.range === null ? state.daemonicPatrons?.[unitOf(model)] : undefined;
  const patronCritical = weapon.range === null && (planPatrons || patrons?.phase === movementPhaseKey(state) && patrons.invoked);
  const criticalWound = (7 - Math.min(anti, patronCritical ? 3 : 6)) / 6;
  const strength = weapon.strength + (stratagem?.strength ?? 0) + synapseStrength;
  const toughness = normalizeKeyword(target.unit) === 'aquila kill team' ? aquilaKillTeamToughness(state, targets.map(model =>
    ({ model, toughness: boardModelProfile(state, model)?.toughness ?? 4 }))) : undefined;
  const wound = Math.max(criticalWound, Math.min(5, 7 - woundThreshold(strength, toughness ?? defence?.toughness ?? 4) + behemoth.wound) / 6);
  const industrialised = gscIndustrialisedDestruction(state, model, target);
  const rerollFactor = rules.twinLinked || industrialised === 'all' ? 2 - wound : pactPoints >= 3 || industrialised === 'ones' ? 7 / 6 : 1;
  const save = Math.max(2, Math.min(7, (defence?.save ?? 7) - weapon.ap, defence?.invulnerable ?? 7));
  const failSave = (save - 1) / 6;
  const normal = (lethal + rolledHits * wound * rerollFactor) * failSave;
  const devastating = rules.devastatingWounds ? rolledHits * criticalWound * rerollFactor * (1 - failSave) : 0;
  return weapon.count * (meanCharacteristic(weapon.attacks) + attackBonus) * (normal + devastating) *
    Math.min(Math.max(...targets.map(member => member.wounds)), meanCharacteristic(weapon.damage) + damageBonus);
}

export function firingOpportunity(state: Snapshot, model: Positioned, enemy: Unit[]) {
  const ranged = (boardModelProfile(state, model)?.weapons ?? []).filter(weapon => supportsAutomaticShooting(weapon) && weapon.range !== null);
  if (!ranged.length) return 0;
  const limit = Math.max(...ranged.map(weapon => weapon.range!));
  const inReach = enemy.filter(group => group.some(other => closeEnough(model, other, limit)));
  if (!inReach.length) return 0;
  const projected = { ...state, models: state.models?.map(piece => piece.id === model.id ? model : piece) };
  const geometry = sightGeometry(projected.layout, projected.models ?? [], model, model.id);
  const role = rosterRoles(state).get(unitOf(model));
  return Math.max(0, ...inReach.map(group => {
    const detection = loneOperativeDistance(projected, group) ?? Infinity;
    const candidates = group.map(target => ({ target, distance: baseDistance(model, target) }))
      .filter(({ distance }) => distance <= Math.min(limit, detection)).sort((a, b) => a.distance - b.distance);
    const visibility = new Map<string, boolean>();
    const visible = (target: Positioned) => {
      if (!visibility.has(target.id)) visibility.set(target.id, visibleToShooter(projected, model, target, geometry));
      return visibility.get(target.id);
    };
    const alternatives = new Map<string, number>();
    let damage = 0;
    for (const weapon of ranged) {
      if (weaponTargetIssue(weapon, group)) continue;
      const shot = candidates.find(({ target, distance }) => distance <= weapon.range! && visible(target));
      if (!shot) continue;
      const value = expectedWeaponDamage(projected, model, shot.target, group, weapon, false, 0);
      const family = independentlySelectableRangedProfile(model, weapon) ? undefined : alternativeWeaponProfileGroup(weapon);
      if (family) alternatives.set(family, Math.max(alternatives.get(family) ?? 0, value));
      else damage += value;
    }
    damage += [...alternatives.values()].reduce((sum, value) => sum + value, 0);
    return Math.min(8, damage) * (role?.specialist === targetClass(group) ? 1.2 : 1);
  }));
}

function meleePotential(state: Snapshot, group: Unit, targets: Unit, planAdrenal = false) {
  const lead = group[0];
  const strength = Number(unitInSynapseRange(state, lead.owner, unitOf(lead)));
  return group.reduce((sum, model) => {
    const weapons = (boardModelProfile(state, model)?.weapons ?? []).filter(supportsAutomaticMelee);
    const damage = (weapon: typeof weapons[number]) => expectedWeaponDamage(state, model, targets[0], targets, weapon,
      false, strength, undefined, planAdrenal);
    return sum + Math.max(0, ...weapons.filter(weapon => !hasExtraAttacks(weapon)).map(damage)) +
      weapons.filter(hasExtraAttacks).reduce((total, weapon) => total + damage(weapon), 0);
  }, 0);
}

function removalValue(state: Snapshot, group: Unit) {
  const role = rosterRoles(state).get(unitOf(group[0]));
  const combat = role ? Math.min(35, Math.max(...Object.values(role.matchup)) * 2) : 0;
  const priority = role?.action || role?.support ? 10 : combat;
  return (unitPoints(state, group[0]) ?? 100) + priority;
}

function attackOpportunity(state: Snapshot, attackers: Unit, enemies: Unit[]) {
  const sources = attackers.filter(model => boardModelProfile(state, model)?.weapons?.some(supportsAutomaticShooting)).slice(0, 4);
  let best: { value: number; target?: string } = { value: 0 };
  if (!sources.length) return best;
  for (const group of enemies) {
    const damage = sources.reduce((sum, model) => sum + firingOpportunity(state, model, [group]), 0);
    const wounds = group.reduce((sum, model) => sum + model.wounds, 0);
    const value = Math.min(1, damage / wounds) * removalValue(state, group);
    if (value > best.value) best = { value, target: unitOf(group[0]) };
  }
  return best;
}

export function priorityAttackChoices(state: Snapshot, actor: Seat, options: Decision[],
    preview: (action: Action, from?: Snapshot, seat?: Seat) => Snapshot | undefined, opponent?: OpponentCapabilities): Decision[] {
  if (!opponent || !state.firstPlayer || !state.layout || state.active !== actor || (state.phase !== 1 && state.phase !== 2) ||
      state.pending || state.preBattle || state.moveImpacts?.length || state.proximityMove || invalidMovementPositions(state).length ||
      state.phase === 1 && options.length && !options.some(({ action }) =>
        ['moveUnit', 'reformUnit', 'rollAdvance', 'arriveUnit', 'request'].includes(action.type))) return options;
  const board = state.layout;
  const models = (state.models ?? []).filter(onField);
  const friendly = unitsOf(models, actor);
  const enemy = unitsOf(models, enemySeat(actor));
  const roles = rosterRoles(state);
  const pressure = (target: Unit) => {
    const unit = opponent.units.find(unit => unit.id === unitOf(target[0]));
    return removalValue(state, target) + (unit?.shootingPower ?? 0) * .8 + (unit?.meleePower ?? 0) * .4 +
      Number(opponent.combinations.some(route => route.unit === unit?.id)) * 35;
  };
  const targets = [...enemy.values()].filter(group => pressure(group) >= 165)
    .sort((a, b) => pressure(b) - pressure(a)).slice(0, 2);
  if (!targets.length) return options;
  const planned: { action: Action; value: number; reason: string }[] = [];
  const phase = movementPhaseKey(state);
  const damageAt = (from: Snapshot, group: Unit, targets: Unit, assaultOnly = false, open = false) => group.reduce((sum, member) => {
    const geometry = open ? undefined : sightGeometry(board, from.models ?? [], member, member.id);
    const modes = new Map<string | number, number>();
    (boardModelProfile(from, member)?.weapons ?? []).forEach((weapon, index) => {
      if (!supportsAutomaticShooting(weapon) || weapon.range === null ||
          (assaultOnly || advanceFor(from, member.id)) && !automaticWeaponAbilities(weapon)?.assault && !unitRangedAssault(from, member)) return;
      const target = open ? targets[0] : targets.find(target => baseDistance(member, target) <= weapon.range! &&
        baseDistance(member, target) <= (loneOperativeDistance(from, targets) ?? Infinity) &&
        visibleToShooter(from, member, target, geometry));
      if (!target) return;
      const family = weaponProfileGroup(weapon) ?? index;
      modes.set(family, Math.max(modes.get(family) ?? 0, expectedWeaponDamage(from, member, target, targets, weapon, false, 0)));
    });
    return sum + [...modes.values()].reduce((total, damage) => total + damage, 0);
  }, 0);
  if (state.phase === 2) {
    const first = options[0];
    if (first && first.action.type !== 'proposeShot' && first.action.type !== 'request') return options;
    const keyOf = (id: string) => id.split('-').slice(0, 2).join('-');
    const estimate = (option: Decision) => {
      if (option.action.type !== 'proposeShot') return 0;
      const group = friendly.get(keyOf(option.action.attacker));
      const target = enemy.get(keyOf(option.action.target));
      if (!group || !target) return 0;
      const wounds = target.reduce((sum, model) => sum + model.wounds, 0);
      const expected = damageAt(state, group, target);
      return Math.min(1, expected / wounds) * pressure(target);
    };
    const major = new Set(targets.map(group => unitOf(group[0])));
    const best = options.filter(({ action }) => action.type === 'proposeShot' && major.has(keyOf(action.target)))
      .map(option => ({ option, value: estimate(option) })).sort((a, b) => b.value - a.value)[0];
    return best && best.value >= Math.max(45, first ? estimate(first) * 1.2 : 0) ?
      [best.option, ...options.filter(option => option !== best.option)] : options;
  }
  for (const target of targets) {
    const wounds = target.reduce((sum, model) => sum + model.wounds, 0);
    const verifiedShot = (projected: Snapshot, unit: string) => {
      const shooting: Snapshot = { ...projected, phase: 2, phaseOpening: undefined };
      const onTable = (shooting.models ?? []).filter(onField);
      const attackers = onTable.filter(model => unitOf(model) === unit);
      const enemies = onTable.filter(model => unitOf(model) === unitOf(target[0]));
      if (!attackers.length || !enemies.length || shooting.pending) return false;
      return shots(shooting, [attackers], [enemies], false).slice(0, 3).some(({ action }) => preview(action, shooting));
    };
    const landingShot = (removed: Snapshot, group: Unit, threshold: number, bias: Point) => {
      const anchors = [12, 16, 20, 24].flatMap(radius => sampleDestinations(target[0].position, radius, bias, 24));
      const live = (removed.models ?? []).filter(onField);
      const landings = anchors.flatMap(position => {
        const positions = gridPositions(group, position);
        const placed = group.map((model, index) => ({ ...model, position: positions[index] }));
        if (placed.some(model => !fitsBattlefield(model, model.position, model.angle ?? 0) ||
            enemyWithin(model, model.position, model.angle ?? 0, live, 8) ||
            overlapsAt(model, model.position, model.angle ?? 0, live) ||
            validateTerrain(board, { ...model, position: null }, model.position, model.angle ?? 0, []).length)) return [];
        const damage = damageAt({ ...removed, phase: 2, models: [...live, ...placed] }, placed, target);
        return damage >= threshold ? [{ damage, action: { type: 'arriveUnit', id: group[0].id,
          placements: placed.map(({ id, position, angle }) => ({ id, position, angle })) } as Action }] : [];
      }).sort((a, b) => b.damage - a.damage);
      return landings.slice(0, 12).find(({ action }) => {
        const placed = preview(action, removed);
        return placed && verifiedShot(placed, unitOf(group[0]));
      });
    };
    for (const unit of Object.keys(state.requiredReserveIngress ?? {})) {
      if (!unit.startsWith(actor + '-') || state.requiredReserveIngress?.[unit] !== battleTurnIndex(state)) continue;
      const members = (state.models ?? []).filter(model => unitOf(model) === unit && model.wounds > 0);
      if (!members.length || members.some(model => model.position)) continue;
      // The candidate formation supplies its own positions when checking Deep Strike.
      const projected = members.map(model => ({ ...model, position: target[0].position }));
      const route = landingShot(state, projected, Math.max(4, wounds * .25), { x: 30, y: 22 });
      if (route) planned.push({ ...route, value: Math.min(1, route.damage / wounds) * pressure(target),
        reason: 'Приоритетная цель · ' + target[0].unit + ' · ' + members[0].unit + ' · Deep Strike на линию огня' });
    }
    const contenders = [...friendly.values()].filter(group => !roles.get(unitOf(group[0]))?.support &&
      !unitStartedAction(state, unitOf(group[0]))).map(group => {
      const gap = Math.min(...group.map(model => baseDistance(model, target[0])));
      const potential = damageAt(state, group, target, false, true);
      return { group, gap, potential };
    }).filter(({ potential }) => potential >= Math.max(4, wounds * .22))
      .sort((a, b) => b.potential / (15 + b.gap) - a.potential / (15 + a.gap)).slice(0, 2);
    for (const { group } of contenders) {
      const anchor = group[0];
      const key = unitOf(anchor);
      const initialDamage = damageAt(state, group, target);
      const minGain = Math.max(3, wounds * .18);
      const label = 'Приоритетная цель · ' + target[0].unit + ' · ' + anchor.unit;
      const save = (action: Action, damage: number, reason: string, scale = 1) => {
        if (damage < initialDamage + minGain) return;
        const value = (Math.min(wounds, damage) - Math.min(wounds, initialDamage)) / wounds * pressure(target) * scale;
        if (value >= 30) planned.push({ action, value, reason: label + ' · ' + reason + ' · ожидаемый урон ' + damage.toFixed(1) });
      };
      const moving = (from: Snapshot, extra = 0) => {
        const budget = Math.min(...group.map(model => movementCharacteristic(from, model, true) +
          (advanceFor(from, model.id) ?? 0) - movementSpent(model, phase))) + extra - .03;
        if (budget < .45) return [];
        const aimed = sampleDestinations(anchor.position, budget, target[0].position, 24);
        return aimed.flatMap(position => {
          const moves = translation(group, position);
          const moved = group.map((model, i) => ({ ...model, position: moves[i].position }));
          if (moved.some(model => !fitsBattlefield(model, model.position, model.angle ?? 0) ||
              validateTerrain(board, { ...model, position: null }, model.position, model.angle ?? 0, []).length)) return [];
          const damage = damageAt({ ...from, phase: 2 }, moved, target, extra > 0);
          return damage >= initialDamage + minGain ? [{ damage, action: { type: 'reformUnit', id: anchor.id, moves } as Action }] : [];
        }).sort((a, b) => b.damage - a.damage);
      };
      const movingIDs = new Set(group.map(model => model.id));
      const legalMove = (from: Snapshot, extra = 0) => {
        const trial = extra ? { ...from, advances: { ...from.advances, [key]: { roll: extra, turn: cpTurn(state) } } } : from;
        return moving(from, extra).slice(0, 10).find(({ action }) => {
          const moved = preview(action, trial);
          return moved && !invalidMovementPositions(moved, movingIDs).length && verifiedShot(moved, key);
        });
      };
      const normal = legalMove(state);
      if (normal) save(normal.action, normal.damage, 'выход на линию огня');
      if (battleFocusMovementOptions(state, actor, anchor.id).includes('Swift as the Wind')) {
        const action = { type: 'useBattleFocusMovement', id: anchor.id, rule: 'Swift as the Wind' } as const;
        const faster = preview(action, state);
        const route = faster && legalMove(faster);
        if (route && route.damage >= (normal?.damage ?? initialDamage) + 1.5) save(action, route.damage, 'Swift as the Wind', .9);
      }
      if (!advanceIssue(state, actor, anchor.id)) {
        const routes = [2, 4, 6].map(roll => legalMove(state, roll)?.damage ?? initialDamage);
        const average = routes.reduce((sum, damage) => sum + damage, 0) / routes.length;
        if (average >= (normal?.damage ?? initialDamage) + 1.5) save({ type: 'rollAdvance', id: anchor.id }, average, 'Advance и Assault', .85);
      }
      if (target === targets[0] && !normal && initialDamage < minGain) {
        const reach = Math.max(0, ...group.flatMap(model => (boardModelProfile(state, model)?.weapons ?? [])
          .filter(supportsAutomaticShooting).map(weapon => weapon.range ?? 0)));
        const gap = (members: Unit) => Math.min(...members.map(model => baseDistance(model, target[0])));
        const initialGap = gap(group);
        const shooters = enemy.values();
        const threats = [...shooters].filter(unit => pressure(unit) >= 120);
        for (const { action, movement } of options) {
          if (!movement || action.type !== 'reformUnit' && action.type !== 'moveUnit' ||
              action.id.split('-').slice(0, 2).join('-') !== key) continue;
          const moved = preview(action, state);
          if (!moved || invalidMovementPositions(moved, movingIDs).length) continue;
          const members = (moved.models ?? []).filter(onField).filter(model => unitOf(model) === key);
          if (members.length !== group.length || gap(members) > reach + movementCharacteristic(state, anchor) ||
              initialGap - gap(members) < 3) continue;
          const exposure = (from: Snapshot, victims: Unit) =>
            Math.max(0, ...threats.map(unit => damageAt(from, unit, victims)));
          if (exposure(moved, members) > exposure(state, group) + 1) continue;
          planned.push({ action, value: Math.min(28, 12 + (initialGap - gap(members)) * 2),
            reason: label + ' · подготовить позицию для атаки на следующем ходу' });
        }
      }
      const teleport = { type: 'useRosterStratagem', rule: 'Unshrouded Truth', units: [key] } as const;
      const payments = rosterStratagemPayments(state, actor, [key], teleport.rule);
      const eligible = (from: Snapshot) => rosterStratagemTargets(from, actor, teleport.rule, true).some(candidate => candidate.unit === key);
      const canTeleport = payments.length && hasKeyword(state.rosterDetachments?.[actor], 'Seer Council') &&
        !group.some(model => movementSpent(model, phase) > 1e-7);
      if (!canTeleport) continue;
      const support = eligible(state) ? [{ state, action: undefined }] : models.filter(model => model.owner === actor &&
        hasKeyword(boardModelProfile(state, model)?.keywords, 'PSYKER') && !movementSpent(model, phase))
        .sort((a, b) => baseDistance(a, anchor) - baseDistance(b, anchor)).slice(0, 1).flatMap(model => {
          if (baseDistance(model, anchor) > movementCharacteristic(state, model) + 9) return [];
          const attempts = sampleDestinations(model.position, movementCharacteristic(state, model) - .05, anchor.position, 8);
          for (const position of attempts.reverse()) {
            const action: Action = { type: 'reformUnit', id: model.id, moves: [{ id: model.id, position }] };
            const projected = preview(action, state);
            if (projected && eligible(projected)) return [{ state: projected, action }];
          }
          return [];
        });
      for (const step of support) {
        const action: Action = { ...teleport, units: [key], discount: payments[0].discount };
        const removed = preview(action, step.state);
        if (!removed) continue;
        const route = landingShot(removed, group, initialDamage + minGain, anchor.position);
        if (route) save(step.action ?? action, route.damage, 'Unshrouded Truth и Deep Strike', step.action ? .8 : .9);
      }
    }
  }
  const best = planned.sort((a, b) => b.value - a.value)[0];
  return best ? [{ action: best.action, reason: best.reason }, ...options] : options;
}

function canPlanAdrenal(state: Snapshot, group: Unit) {
  const { owner } = group[0];
  return (state.scores?.[owner]?.cp ?? 0) >= 2 &&
    hasKeyword(state.rosterDetachments?.[owner], 'Invasion Fleet') &&
    state.detachmentStratagemUses?.[owner + ':adrenalSurge'] !== movementPhaseKey({ ...state, phase: 4 }) &&
    group.every(model => !model.battleShocked) && group.some(model =>
      hasKeyword(model.keywords, 'TYRANIDS') || hasKeyword(boardModelProfile(state, model)?.keywords, 'TYRANIDS'));
}

export function effectiveControl(state: Snapshot) {
  return objectiveControlForState(state).map((entry, index) => {
    const saved = state.objectiveState?.[index];
    return { ...entry, controller: saved?.override ? saved.override.controller : entry.controller ?? saved?.secured ?? null };
  });
}

function translation(members: Unit, target: Point) {
  const x = target.x - members[0].position.x, y = target.y - members[0].position.y;
  return members.map(model => ({ id: model.id, position: { ...model.position, x: model.position.x + x, y: model.position.y + y } }));
}

export function destroyedUnitKeys(before: Snapshot, after: Snapshot, owner: Seat) {
  const live = new Set((after.models ?? []).filter(model => model.owner === owner && model.wounds > 0).map(unitOf));
  return new Set((before.models ?? []).filter(model => model.owner === owner && model.wounds > 0 && !live.has(unitOf(model))).map(unitOf));
}

export function decisionHistory(events: (RoomEvent & { after?: Snapshot; before?: Snapshot })[], state: Snapshot, actor: Seat) {
  const suffix = ' · окно ' + movementPhaseKey(state);
  const own = events.filter(event => !event.voided && event.actor === actor);
  // Legacy Secure Asset bot decisions used a generic action and the unit's
  // generated label, rather than a recorded objective action. Never infer it
  // from arbitrary score reasons, and do not assign an ambiguous performer.
  const assetLegacy = [...own].reverse().flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Secure Asset · цель (\d+) · ход (\d+):([12])$/.exec(event.label);
    if (!match || Number(match[3]) !== state.round || Number(match[4]) !== actor ||
        event.after && (event.after.phase !== 2 || event.after.active !== actor)) return [];
    const turn = cpTurn(state);
    const identity = event.after ?? state;
    // A genuine old policy only started Secure Asset if no other friendly
    // unit had started an action. Use that historical selection, not the
    // present name (several same-named units can exchange roles).
    const units = [...new Set((identity.models ?? []).filter(model => model.owner === actor && model.unit === match[1] &&
      (!event.after || identity.unitActions?.[unitOf(model)] === turn &&
        identity.interruptedUnitActions?.[unitOf(model)] !== turn)).map(unitOf))];
    return units.length === 1 && state.unitActions?.[units[0]] === turn &&
      state.interruptedUnitActions?.[units[0]] !== turn ? [{ unit: units[0], objective: Number(match[2]) }] : [];
  })[0];
  // Compatibility with already-started legacy bot actions. The entire label
  // must be a real setUnitAction result with an agent suffix, not a user-entered
  // score reason that merely contains the same suffix.
  const sabotageObjectives = Object.fromEntries(own.flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Sabotage · отряд ([12]-\d+) · цель (\d+) · ход (\d+):([12])$/.exec(event.label);
    const model = match && state.models?.find(model => model.owner === actor && unitOf(model) === match[2]);
    return match && model?.unit === match[1] && Number(match[4]) === state.round && Number(match[5]) === actor &&
      (!event.after || event.after.phase === 2 && event.after.active === actor) ? [[match[2], Number(match[3])]] : [];
  }));
  // Old bot turns stored a generic action label. Accept only the
  // original typed event, never an arbitrary proposed score reason.
  const vanguard = [...own].reverse().flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Vanguard Operation · unit ([12]-\d+) · area (\d+) · turn (\d+):([12])$/.exec(event.label);
    if (!match || Number(match[4]) !== state.round || Number(match[5]) !== actor || !match[2].startsWith(actor + '-')) return [];
    const unit = match[2], area = Number(match[3]), turn = cpTurn(state), identity = event.after ?? state;
    if (!identity.models?.some(model => model.owner === actor && unitOf(model) === unit && model.unit === match[1])) return [];
    if (event.after) {
      if (identity.phase !== 2 || identity.active !== actor || identity.unitActions?.[unit] !== turn ||
          identity.interruptedUnitActions?.[unit] === turn) return [];
      // Use the saved actual pre-action state. Very old rows may not have
      // before_state; undo only the action entry in that after snapshot.
      const opening = event.before ?? { ...identity, unitActions: { ...identity.unitActions } };
      if (!event.before) delete opening.unitActions?.[unit];
      if (!vanguardOperationOptions(opening, actor, unit).includes(area)) return [];
    } else if (!plunderTerrainAreas(state, actor).some(entry => entry.index === area) ||
        state.unitActions?.[unit] !== turn) return [];
    return [{ unit, area }];
  })[0];
  let previousTurnLosses: number | undefined;
  if (state.phase >= 2 && state.active === actor && state.round >= 2 &&
      ['Meatgrinder', "Destroyer's Wrath"].includes(state.missions?.players?.[actor]?.primary ?? '')) {
    const previousRound = state.round - Number(state.firstPlayer === actor);
    const previous = events.find(event => !event.voided && event.after?.firstPlayer && !event.after.preBattle &&
      event.after.active === enemySeat(actor) && event.after.round === previousRound && event.after.phase === 0)?.after;
    const current = events.find(event => !event.voided && event.after?.firstPlayer && !event.after.preBattle &&
      event.after.active === actor && event.after.round === state.round && event.after.phase === 0)?.after;
    if (previous && current) previousTurnLosses = destroyedUnitKeys(previous, current, actor).size;
  }
  let destroyedFromObjective = state.primaryObjectiveKillTurn === state.round * 2 + actor;
  if (!destroyedFromObjective && state.phase === 4 && state.active === actor && state.missions?.players?.[actor]?.primary === 'Purge and Secure') {
    let previous: Snapshot | undefined;
    for (const event of events) {
      if (event.voided || !event.after) continue;
      const before = previous;
      previous = event.after;
      if (!before || before.active !== actor || before.round !== state.round || before.pending?.type !== 'shot' ||
          before.pending.player !== actor || !destroyedUnitKeys(before, event.after, enemySeat(actor)).size) continue;
      const shooter = before.pending.attacker.split('-').slice(0, 2).join('-');
      if (before.models?.some(model => unitOf(model) === shooter && onField(model) &&
          before.layout?.objectives.some(objective => onObjective(model, objective)))) {
        destroyedFromObjective = true;
        break;
      }
    }
  }
  return {
    // A window label by itself is not a VP award: manual score edits
    // can legitimately record an unchanged value. Never let a zero/decrease
    // or a non-primary command suppress the engine's pending award.
    primaryScored: own.some(event => {
      if (event.actionType != null && event.actionType !== 'proposeScore') return false;
      const label = event.label.split(' · ИИ: ', 1)[0];
      const score = /^(?:Игрок ([12])) · основная миссия · (\d+) → (\d+) VP(?: · |$)/.exec(label);
      if (!score || Number(score[1]) !== actor || Number(score[3]) <= Number(score[2]) ||
          !label.endsWith(suffix)) return false;
      // Current rooms expose authoritative deltas. Old replay records (and
      // pre-ledger agent turns) may only carry the numeric receipt.
      if (event.vp) return event.vp.some(entry => entry.player === actor &&
        entry.category === 'primary' && entry.round === state.round && entry.delta > 0);
      if (event.before && event.after) return (event.after.scores?.[actor]?.primary ?? 0) >
        (event.before.scores?.[actor]?.primary ?? 0);
      return true;
    }),
    reactionStarted: own.some(event => event.label.includes('ИИ: Реакция') && event.label.endsWith(suffix)),
    secureAssetObjective: assetLegacy?.objective, secureAssetUnit: assetLegacy?.unit,
    sabotageObjectives,
    vanguardAction: vanguard,
    previousTurnLosses,
    openingRedraws: state.round === 1 && state.phase === 0 ? own.flatMap(event => {
      const card = /ИИ: Tactical · opening redraw ([a-z-]+)$/.exec(event.label)?.[1];
      return card ? [card] : [];
    }) : undefined,
    destroyedFromObjective,
  };
}

export function playerView(state: Snapshot, viewer?: Seat): Snapshot {
  const missions = state.missions && { ...state.missions };
  if (missions) {
    delete missions.privateChoices;
    delete missions.privateDispositions;
  }
  const setup = state.setup && { ...state.setup };
  if (setup) delete setup.privateFormations;
  const view = { ...state, missions, setup };
  if (viewer && state.privateFormationSplits) {
    const opponent = enemySeat(viewer);
    const sealed = state.privateFormationSplits[opponent];
    delete view.privateFormationSplits;
    if (sealed) {
      view.armies = { ...view.armies, [opponent]: sealed.army };
      view.models = [...(view.models ?? []).filter(model => model.owner !== opponent), ...sealed.models];
      view.formationSplits = view.formationSplits?.filter(unit => !unit.startsWith(opponent + '-'));
      if (view.transportFormationSplits) view.transportFormationSplits = Object.fromEntries(
        Object.entries(view.transportFormationSplits).filter(([id]) => !id.startsWith(opponent + '-')));
    }
  }
  return view;
}

function unitsOf(models: Positioned[], actor: Seat) {
  const units = new Map<string, Unit>();
  for (const model of models.filter(model => model.owner === actor)) {
    const unit = unitOf(model);
    const entries = units.get(unit) ?? [];
    entries.push(model);
    units.set(unit, entries);
  }
  return units;
}

export function objectivePoint(objective: Layout['objectives'][number]): Point | undefined {
  if (objective.marker) return objective.marker;
  const points = objectiveAreas(objective)[0];
  if (points?.length) return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

const centre = { x: 30, y: 22 };
const eligibleForMission = (model: Positioned) => !model.battleShocked && !hasKeyword(model.keywords, 'AIRCRAFT');
const tacticalCards = new Set(['a-grievous-blow', 'a-tempting-target', 'assassination', 'beacon', 'behind-enemy-lines', 'bring-it-down', 'burden-of-trust', 'centre-ground', 'cleanse', 'display-of-might',
  'defend-stronghold', 'engage-on-all-fronts', 'forward-position', 'no-prisoners', 'outflank', 'overwhelming-force', 'plunder', 'secure-no-man-s-land']);

export function homeObjective(state: Snapshot, actor: Seat) {
  return state.layout?.objectives.findIndex(objective => objective.name.startsWith('Домашняя цель ' +
    (state.setup?.defender === actor ? 'защитника' : 'атакующего'))) ?? -1;
}

function forwardObjectives(state: Snapshot, actor: Seat) {
  const home = homeObjective(state, enemySeat(actor));
  return [home].filter(index => index >= 0).concat(state.layout?.objectives.flatMap((objective, index) =>
    objective.name.startsWith('Цель расширения') ? [index] : []) ?? []);
}

function pointInZone(point: Point, zone: Point[]) {
  return zone.reduce((inside, from, index) => {
    const to = zone[(index + 1) % zone.length];
    if ((from.y > point.y) === (to.y > point.y)) return inside;
    return point.x < from.x + (to.x - from.x) * (point.y - from.y) / (to.y - from.y) ? !inside : inside;
  }, false);
}

function onObjective(model: Positioned, objective: Layout['objectives'][number]) {
  return distanceToObjective(model, objective) <= (objectiveAreas(objective).length ? 1e-7 : 3);
}

function unitQuarter(unit: Unit, requireMissionEligibility = true) {
  if (requireMissionEligibility && !unit.every(eligibleForMission)) return -1;
  const position = unit[0].position;
  const quarter = Number(position.x > 30) + 2 * Number(position.y > 22);
  return unit.every(model => footprintInTableQuarter(model, quarter) &&
    exactFootprintPointDistance(model, centre) > 6 + 1e-7) ? quarter : -1;
}

const edgeGaps = [(p: Point) => p.x, (p: Point) => 60 - p.x, (p: Point) => p.y, (p: Point) => 44 - p.y];

function outflankTerritoryDistance(state: Snapshot, actor: Seat) {
  const other = missionTerritory(state, enemySeat(actor));
  if (other) return { measure: other.signedDistance, threshold: 1e-7 };
  const home = state.layout?.objectives[homeObjective(state, actor)];
  const enemy = state.layout?.objectives[homeObjective(state, enemySeat(actor))];
  const a = home && objectivePoint(home), b = enemy && objectivePoint(enemy);
  if (!a || !b) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) > Math.abs(dy) * 2) return { measure: (p: Point) => (p.x - 30) * Math.sign(dx), threshold: 0 };
  if (Math.abs(dy) > Math.abs(dx) * 2) return { measure: (p: Point) => (p.y - 22) * Math.sign(dy), threshold: 0 };
}

function outflankTerritory(state: Snapshot, actor: Seat) {
  const distance = outflankTerritoryDistance(state, actor);
  return distance && ((point: Point) => distance.measure(point) > distance.threshold);
}

// Core 14.01: a terrain objective is the area itself, not its display
// marker. A non-terrain objective is a 40 mm disc. For "within territory"
// a part must extend into the relevant territory; do not use the centroid.
function objectiveInTerritory(objective: Layout['objectives'][number],
    territory: NonNullable<ReturnType<typeof outflankTerritoryDistance>>) {
  const areas = objectiveAreas(objective);
  return areas.length ? areas.some(area => area.some(point => territory.measure(point) > territory.threshold)) :
    !!objective.marker && territory.measure(objective.marker) + 20 / 25.4 > territory.threshold;
}

// Sabotage's additional VP are earned by the performing unit, not
// necessarily on the selected objective. For terrain objectives, the area
// itself is the objective; a point/centroid on the other side is not decisive.
function sabotageBonus(state: Snapshot, actor: Seat, unit: string) {
  const territory = outflankTerritoryDistance(state, actor);
  if (!territory) return 0;
  const members = (state.models ?? []).filter(model => model.owner === actor && unitOf(model) === unit && onField(model));
  const forward = state.layout?.objectives.filter(objective => objectiveInTerritory(objective, territory)) ?? [];
  return forward.some(objective => members.some(model => modelInObjectiveRange(model, objective))) ? 2 : 0;
}

function outflankStatus(state: Snapshot, actor: Seat, own: Map<string, Unit>) {
  const territory = outflankTerritoryDistance(state, actor);
  return [...own].flatMap(([unit, members]) => {
    if (!members.every(eligibleForMission)) return [];
    const outside = !!territory && members.every(model => minimumFootprintProjection(model, territory.measure) > 1e-7);
    return edgeGaps.flatMap((edge, index) => members.some(model => minimumFootprintProjection(model, edge) <= 6 + 1e-7)
      ? [{ unit, edge: index, outside }] : []);
  });
}

type TacticalAssignment = { card: string; point: Point; range: number; reached?: (members: Unit) => boolean };

const primaryActionMissions = new Set(['Sabotage', 'Secure Asset', 'Vanguard Operation', 'Vital Link']);

function vanguardAreas(state: Snapshot, actor: Seat) {
  const enemies = (state.models ?? []).filter((model): model is Positioned => model.owner !== actor && onField(model));
  return plunderTerrainAreas(state, actor).map(({ area, index }) => {
    const within = (model: Positioned) => touchesZone(model, model.position, model.angle ?? 0, area);
    return { area, index, within, defenders: enemies.filter(within) };
  });
}

export function actionableTacticalCards(state: Snapshot, actor: Seat) {
  const player = state.missions?.players?.[actor];
  if (!player || !secondaryAward(state, actor, 1)) return [];
  const turn = state.finalScoring ? 0 : state.round * 2 + state.active;
  const fixedMax = state.missions?.pack.scoring?.fixedCardMax ?? Infinity;
  return player.active.filter(card => player.scoredAt?.[card] !== turn && (player.mode === 'fixed'
    ? (player.earned[card] ?? 0) < fixedMax
    : !(player.earned[card] || player.spent.includes(card))));
}

function assignTactical(frame: DecisionFrame, own: Map<string, Unit>, guardian?: string) {
  const { state, actor } = frame;
  const active = actionableTacticalCards(state, actor);
  const layout = state.layout;
  const assignments = new Map<string, TacticalAssignment>();
  if (!layout) return assignments;
  const controls = effectiveControl(state);
  const home = homeObjective(state, actor);
  const stationedSaboteurs = new Set<string>();
  const add = (card: string, points: Point[], range: number, reached: (unit: Unit) => boolean, evaluateFormation = false,
    stationedCandidates = [...own], viable?: (unit: Unit) => boolean) => {
    const primary = primaryActionMissions.has(card);
    if ((!primary && !active.includes(card)) || !points.length) return;
    const stationed = stationedCandidates.find(([key, unit]) => !stationedSaboteurs.has(key) && reached(unit));
    if (stationed) {
      if (card === 'Sabotage') stationedSaboteurs.add(stationed[0]);
      return;
    }
    const best = [...own].flatMap(([key, unit]) => {
      if (viable && !viable(unit) || (key === guardian || rosterRoles(state).get(key)?.support) && card !== 'defend-stronghold' ||
          assignments.has(key) || stationedSaboteurs.has(key) || !unit.every(eligibleForMission) ||
          unit.some(model => model.movementUsed?.phase === movementPhaseKey(state))) return [];
      const movement = Math.min(...unit.map(model => movementCharacteristic(state, model)));
      const role = rosterRoles(state).get(key);
      return points.filter(point => card !== 'plunder' ||
        unit.some(model => distance(nearestFootprintPoint(model, model.position, point), point) <= movement + range))
        .map(point => ({ key, point, rating: Math.max(0, distance(unit[0].position, point) - range) / Math.max(1, movement) +
        Number([...assignments.values()].some(task => distance(task.point, point) <= Math.min(task.range, range))) * 2 +
        (unitPoints(state, unit[0]) ?? (25 + unit.length * 7)) / 220 +
        (role?.control ? -1.6 : role?.action ? -1.25 : role?.trade ? .65 : 1.05) +
        Number(controls[home]?.contributing.some(id => id.startsWith(key + '-'))) * .9 }));
    }).sort((a, b) => a.rating - b.rating)[0];
    if (best) assignments.set(best.key, { card, point: best.point, range, reached: evaluateFormation ? reached : undefined });
  };
  const primary = state.missions?.players?.[actor]?.primary;
  const terrainPoints = ({ area }: { area: Point[] }) => {
    const centre = area.reduce((point, vertex) => ({ x: point.x + vertex.x / area.length, y: point.y + vertex.y / area.length }), { x: 0, y: 0 });
    return [centre, ...area.map(vertex => ({
      x: vertex.x * .8 + centre.x * .2, y: vertex.y * .8 + centre.y * .2,
    }))].filter(point => inside(point, area));
  };
  if (primary === 'Vital Link' && (frame.tacticalPolicy ?? activeTacticalPolicy).vitalLinkTeam &&
      (state.scores?.[actor]?.primary ?? 0) < (state.missions?.pack.scoring?.primaryMax ?? 45) &&
      (state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0) < (state.missions?.pack.scoring?.primaryPerRound ?? 15)) {
    const projected = { ...state, phase: 2 };
    const canSpare = (key: string) => {
      const role = rosterRoles(state).get(key);
      return !!role && (role.action || role.control || (role.points ?? Infinity) <= 125 && !role.support);
    };
    const existing = objectiveMissionActions(projected, actor).some(option => canSpare(option.unit) &&
      controls[option.objective]?.controller === actor &&
      controls[option.objective]?.contributing.some(id => id.startsWith(option.unit + '-')));
    if (!existing) {
      const goals = layout.objectives.flatMap((objective, index) => {
        const point = objectivePoint(objective);
        return objective.name.startsWith('Центральная') && point
          ? [{ index, objective, point, held: controls[index]?.controller === actor }] : [];
      }).sort((a, b) => Number(b.held) - Number(a.held) || a.index - b.index);
      for (const { index, objective, point } of goals) {
        const canHelp = (unit: Unit) => {
          const key = unitOf(unit[0]);
          const already = controls[index].contributing.filter(id => id.startsWith(key + '-'));
          const still = unit.filter(m => !m.battleShocked && m.oc > 0);
          if (!canSpare(key) || !still.length || advanceFor(state, key) || fallBackFor(state, key) ||
              unit.some(model => inMeleeRange(model, state.models ?? []))) return false;
          const move = Math.min(...unit.map(model => movementCharacteristic(state, model)));
          const threshold = objectiveAreas(objective).length ? 0 : 3;
          const reaching = still.filter(m => distanceToObjective(m, objective) <= threshold + move + 1e-7);
          const added = reaching.filter(m => !already.includes(m.id)).reduce((sum, m) => sum + m.oc, 0);
          return reaching.length > 0 && controls[index].oc[actor] + added > controls[index].oc[enemySeat(actor)];
        };
        add(primary, [point], 2, unit => canHelp(unit) && unit.some(m => m.oc > 0 && onObjective(m, objective)), true,
          [...own], canHelp);
        if ([...assignments.values()].some(task => task.card === primary)) break;
      }
    }
  }
  if (primary === 'Vanguard Operation') {
    const areas = vanguardAreas(state, actor).filter(area => !area.defenders.length);
    add(primary, areas.flatMap(terrainPoints), 1, members => members.every(eligibleForMission) &&
      areas.some(({ within }) => members.some(within)), true);
  }
  if (active.includes('plunder')) {
    const areas = plunderTerrainAreas(state, actor);
    add('plunder', areas.flatMap(terrainPoints), 1, members => members.every(eligibleForMission) &&
      areas.some(({ area }) => members.some(model => touchesZone(model, model.position, model.angle ?? 0, area))), true);
  }
  if (primary === 'Sabotage' || primary === 'Secure Asset') {
    const primaryBudget = Math.min((state.missions?.pack.scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0),
      (state.missions?.pack.scoring?.primaryPerRound ?? 15) - (state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0));
    const objectiveLimit = primary === 'Sabotage' ? Math.ceil(Math.max(0, primaryBudget) / 3) : 1;
    const central = layout.objectives.flatMap((objective, index) => {
      if (index === home) return [];
      const point = objectivePoint(objective);
      return point ? [{ point, objective }] : [];
    }).sort((a, b) => distance(a.point, centre) - distance(b.point, centre)).filter(({ objective }, index) => {
      if (index < 2) return true;
      const range = objectiveAreas(objective).length ? 0 : 3;
      return [...own.values()].some(unit => unit.some(model => eligibleForMission(model) &&
        distanceToObjective(model, objective) <= movementCharacteristic(state, model) + range));
    }).slice(0, objectiveLimit);
    const canActAt = (unit: Unit, objective: Layout['objectives'][number]) => {
      const key = unitOf(unit[0]);
      const role = rosterRoles(state).get(key);
      const permissions = unitActionPermissions(state, key);
      return !!(role?.action || role?.control) && (permissions.retreated || !fallBackFor(state, key)) &&
        unit.every(model => eligibleForMission(model) && (permissions.advanced || !advanceFor(state, model.id))) &&
        unit.some(model => onObjective(model, objective));
    };
    const stationed = [...own].map(entry => ({ entry, flexibility: central.filter(({ objective }) => canActAt(entry[1], objective)).length }))
      .filter(candidate => candidate.flexibility > 0).sort((a, b) => a.flexibility - b.flexibility).map(({ entry }) => entry);
    for (const { point, objective } of central) add(primary, [point], 1.25, unit => canActAt(unit, objective), false, stationed);
  }
  const occupied = [...own.values()].map(unit => unitQuarter(unit));
  const openQuarters = [{ x: 20, y: 13 }, { x: 40, y: 13 }, { x: 20, y: 31 }, { x: 40, y: 31 }]
    .filter((_, index) => !occupied.includes(index));
  if (new Set(occupied.filter(quarter => quarter >= 0)).size < 3) add('engage-on-all-fronts', openQuarters, 2, () => false);
  const flank = [{ x: 3, y: 10 }, { x: 3, y: 34 }, { x: 57, y: 10 }, { x: 57, y: 34 },
    { x: 15, y: 3 }, { x: 45, y: 3 }, { x: 15, y: 41 }, { x: 45, y: 41 }];
  const beyond = outflankTerritory(state, actor);
  if (beyond && !outflankStatus(state, actor, own).some(status => status.outside)) add('outflank', flank.filter(beyond), 2, () => false);
  add('centre-ground', [centre], 2.5, unit => unit.every(eligibleForMission) &&
    unit.some(model => exactFootprintPointDistance(model, centre) <= 3 + 1e-7));
  const relevant = (indices: number[]) => indices.flatMap(index => {
    const point = layout.objectives[index] && objectivePoint(layout.objectives[index]);
    return point ? [point] : [];
  });
  const forward = forwardObjectives(state, actor);
  const hostileHome = homeObjective(state, enemySeat(actor));
  if (controls[hostileHome]?.controller !== actor && !forward.filter(index => index !== hostileHome)
      .every(index => controls[index]?.controller === actor)) {
    add('forward-position', relevant(forward.filter(index => controls[index]?.controller !== actor)), 1.5, () => false);
  }
  if (controls[home]?.controller !== actor) add('defend-stronghold', relevant([home]), 1.5, () => false);
  return assignments;
}

function sampleDestinations(origin: Point, budget: number, focus?: Point, directions = 12) {
  const bearing = focus ? Math.atan2(focus.y - origin.y, focus.x - origin.x) : 0;
  return [1, .67, .4].flatMap(scale => Array.from({ length: directions }, (_, index) => {
    const angle = bearing + index * Math.PI * 2 / directions;
    return { x: origin.x + Math.cos(angle) * budget * scale, y: origin.y + Math.sin(angle) * budget * scale, z: origin.z };
  }));
}

type Controller = Seat | null;
function forecastPrimary(state: Snapshot, actor: Seat, control: Controller[], actionable: number) {
  const mine = control.filter(owner => owner === actor).length;
  const opposing = control.filter(owner => owner === enemySeat(actor)).length;
  const home = control[homeObjective(state, actor)] === actor;
  const otherGoals = mine - Number(home);
  const mission = state.missions?.players?.[actor]?.primary;
  const central = () => Number(state.layout?.objectives.some((goal, index) =>
    goal.name.startsWith('Центральная') && control[index] === actor));
  const expansion = () => control.some((owner, index) => owner === actor &&
    state.layout?.objectives[index]?.name.startsWith('Цель расширения'));
  const amount = mission === 'Sabotage' ? Number(otherGoals > 0) * 4 + actionable * 2.5 :
    mission === 'Outmanoeuvre' ? otherGoals * (state.round === 1 ? 4 : state.round < 4 ? 5 : 6) +
      Number(control[homeObjective(state, enemySeat(actor))] === actor) * 10 :
    mission === 'Delaying Action' ? Number(control.some((owner, index) => owner === actor &&
      !state.layout?.objectives[index]?.name.startsWith('Домашняя цель'))) * 4 + central() * Number(expansion()) * 3 :
    mission === 'Search and Scour' ? otherGoals * 4 + central() * 3 :
    mission === 'Immovable Object' ? otherGoals * 5 + central() * 3 :
    mission === 'Unstoppable Force' ? otherGoals * 4 + (state.round === 5 ? central() * 5 : 0) :
    mission === 'Vanguard Operation' ? Number(otherGoals > 0) * 4 + Number(control[homeObjective(state, enemySeat(actor))] === actor) * 3 :
    mission === 'Meatgrinder' ? Number(otherGoals > 0) * 4 + Number(control[homeObjective(state, enemySeat(actor))] === actor) * 5 :
    mission === 'Purge and Secure' ? otherGoals * 4 :
    mission === 'Reconnaissance Sweep' ? Number(otherGoals > 0) * 3 :
    mission === 'Secure Asset' ? Number(otherGoals > 0) * 4 + Number(mine >= 3) * 4 + Math.min(1, actionable) * 3 :
    mission === 'Inescapable Dominion' ? Number(mine >= 2) * 5 + Number(mine > opposing) * 4 + Number(mine >= 3) * 4 :
    mission === 'Battlefield Dominance' ? mine * 3 + (home ? otherGoals * 2 : 0) : otherGoals * 2;
  return Math.min(amount, state.missions?.pack.scoring?.primaryPerRound ?? 15,
    Math.max(0, (state.missions?.pack.scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0)));
}

// Reuse the award calculation, but never award points or predict an unstarted
// action, kill, or roll. The response board is only used for later windows.
export function movementPrimaryForecast(frame: DecisionFrame, settled: Snapshot, afterReply = settled,
    controlAt = effectiveControl) {
  const { state, actor } = frame;
  const opponent = enemySeat(actor);
  const empty = { now: 0, hold: 0, denial: 0 };
  if (!state.layout || !state.firstPlayer || state.preBattle || state.finished || state.finalScoring || state.active !== actor) return empty;
  const previous = state.scores?.[actor]?.primary ?? 0;
  const enemyPrevious = state.scores?.[opponent]?.primary ?? 0;
  const end = { ...settled, active: actor, phase: 4, pending: null };
  const award = primaryVP({ ...frame, state: end }, controlAt(end))?.action;
  let now = award?.type === 'proposeScore' ? award.value - previous : 0;
  const banked = (board: Snapshot) => ({ ...board, scores: { ...board.scores, [actor]: {
    cp: 0, secondary: 0, ...board.scores?.[actor], primary: previous + now,
  } } });
  const replyRound = state.round + Number(state.firstPlayer === opponent);
  const enemyCommand = { ...settled, active: opponent, round: replyRound, phase: 0, pending: null };
  const enemyAward = replyRound >= 2 && replyRound < 5
    ? primaryVP({ state: enemyCommand, actor: opponent, turnStart: enemyCommand, layouts: [] }, controlAt(enemyCommand))?.action : undefined;
  let denial = enemyAward?.type === 'proposeScore' ? enemyPrevious - enemyAward.value : 0;
  let hold = 0;
  if (state.round === 5) {
    if (replyRound > 5) {
      const control = controlAt(end);
      denial -= endOfBattlePrimaryOption(end, opponent, control)?.points ?? 0;
      now += endOfBattlePrimaryOption(banked(end), actor, control)?.points ?? 0;
    } else {
      // The opponent still has one turn. Only the battle-end bonus is at risk;
      // the active player's end-of-turn VP would already have been scored.
      const final = banked({ ...afterReply, active: opponent, round: 5, phase: 4, pending: null });
      hold = endOfBattlePrimaryOption(final, actor, controlAt(final))?.points ?? 0;
    }
  } else {
    const nextRound = state.round + 1;
    const command = { ...banked(afterReply), active: actor, round: nextRound, phase: nextRound === 5 ? 4 : 0, pending: null };
    const future = primaryVP({ state: command, actor, turnStart: command, layouts: [] }, controlAt(command))?.action;
    hold = future?.type === 'proposeScore' ? future.value - previous - now : 0;
  }
  return { now, hold, denial };
}

// A projected EOT payout reaching the actual game cap cannot gain more
// primary VP from another marker, but tactics, exposure and future contests
// still have their own scores. Restrict this to the final player-turn.
export function reachesLastVitalLinkCap(frame: DecisionFrame, control = effectiveControl(frame.state)) {
  const { state, actor } = frame;
  const current = state.scores?.[actor]?.primary ?? 0;
  const cap = state.missions?.pack.scoring?.primaryMax ?? 45;
  if (state.round !== 5 || !state.firstPlayer || state.firstPlayer === actor || state.active !== actor ||
      state.preBattle || state.finished || state.finalScoring || current >= cap ||
      state.missions?.players?.[actor]?.primary !== 'Vital Link') return false;
  const end = { ...state, phase: 4, pending: null };
  const award = primaryVP({ ...frame, state: end }, control)?.action;
  return award?.type === 'proposeScore' && award.value >= cap;
}

export function homeDefenseValue(state: Snapshot, actor: Seat) {
  const home = homeObjective(state, actor);
  if (home < 0) return { primary: 0, tactical: 0, denial: 0 };
  const controls = effectiveControl(state);
  const control = controls.map(({ controller }): Controller => controller === 1 || controller === 2 ? controller : null);
  const other = enemySeat(actor);
  const withHome = [...control], neutral = [...control], lost = [...control];
  withHome[home] = actor;
  neutral[home] = null;
  lost[home] = other;
  const actionable = (seat: Seat) => controls.filter((goal, index) =>
    index !== homeObjective(state, seat) && index !== home && goal.controller === seat && goal.contributing.length).length;
  const primary = Math.max(0, forecastPrimary(state, actor, withHome, actionable(actor)) -
    forecastPrimary(state, actor, neutral, actionable(actor)));
  const mission = state.missions?.players?.[actor];
  const canScore = (seat: Seat, card: string) => {
    const player = state.missions?.players?.[seat];
    return !!player?.active.includes(card) && !player.earned[card] &&
      player.scoredAt?.[card] !== state.round * 2 + seat &&
      (state.scores?.[seat]?.secondary ?? 0) < (state.missions?.pack.scoring?.secondaryMax ?? 45);
  };
  const zone = state.layout?.zones?.[state.setup?.defender === actor ? 'defender' : 'attacker'];
  const intruder = zone && state.models?.some(model => model.owner === other && onField(model) &&
    touchesZone(model, model.position, model.angle ?? 0, zone));
  const guarded = burdenGuardAssignments(state, actor)?.some(guard => guard.objective === home);
  const tactical = Math.min(Math.max(0, (state.missions?.pack.scoring?.secondaryMax ?? 45) -
    (state.scores?.[actor]?.secondary ?? 0)),
    Number(canScore(actor, 'defend-stronghold')) * (intruder ? 3 : 5) +
    Number(!!guarded && canScore(actor, 'burden-of-trust')) * 2);
  const forward = forwardObjectives(state, other).filter(index => index !== home);
  const rivalCard = canScore(other, 'forward-position') &&
    (!forward.length || forward.some(index => control[index] !== other));
  const denial = Math.max(0, forecastPrimary(state, other, lost, actionable(other)) -
    forecastPrimary(state, other, neutral, actionable(other))) + (rivalCard ? 5 : 0);
  return { primary, tactical, denial };
}

export function controlEffect(state: Snapshot, actor: Seat, projected: Snapshot, before = effectiveControl(state)) {
  const opponent = enemySeat(actor);
  const after = effectiveControl(projected);
  const scores = (side: Seat, control: typeof before) => {
    const owners = control.map(({ controller }): Controller => controller === 1 || controller === 2 ? controller : null);
    const home = homeObjective(state, side);
    const actionable = control.filter((goal, index) =>
      index !== home && goal.controller === side && goal.contributing.length).length;
    const mission = state.missions?.players?.[side];
    const primary = forecastPrimary(state, side, owners, actionable);
    if (mission?.mode !== 'tactical') return primary;
    const defendActive = mission.active.includes('defend-stronghold') && !mission.earned['defend-stronghold'];
    const forwardActive = mission.active.includes('forward-position') && !mission.earned['forward-position'];
    if (!defendActive && !forwardActive) return primary;
    const limits = state.missions?.pack.scoring;
    const totalRemaining = Math.max(0, (limits?.secondaryMax ?? 45) - (state.scores?.[side]?.secondary ?? 0));
    if (!totalRemaining) return primary;
    const rival = enemySeat(side);
    const hostileHome = homeObjective(state, rival);
    const forward = forwardActive ? forwardObjectives(state, side).filter(index => index !== hostileHome) : [];
    const earnsForward = forwardActive && (owners[hostileHome] === side ||
      forward.length > 0 && forward.every(index => owners[index] === side));
    // Price only the next legal scoring window for each visible card. When it
    // lies in the reply, a second-player move can cross the round boundary.
    // Keep the conservative 3-VP Stronghold estimate; no assumption about
    // clearing the deployment zone before that window.
    const finalTurn = state.round === 5 && state.firstPlayer && state.active !== state.firstPlayer;
    const awards = [
      { card: 'defend-stronghold', seat: finalTurn ? state.active : rival, points: defendActive && owners[home] === side ? 3 : 0 },
      { card: 'forward-position', seat: side, points: earnsForward ? 5 : 0 },
    ].map(award => ({ ...award, round: state.round +
      Number(award.seat !== state.active && !!state.firstPlayer && state.active !== state.firstPlayer) }))
      .sort((a, b) => (a.round - b.round) || Number(a.seat !== state.active) - Number(b.seat !== state.active));
    let secondary = 0, roundAwarded = 0, scoringRound = 0;
    for (const { card, seat, points, round } of awards) {
      if (!points || mission.scoredAt?.[card] === round * 2 + seat ||
          round > 5 || (card === 'defend-stronghold' && round < 2)) continue;
      if (round !== scoringRound) { scoringRound = round; roundAwarded = 0; }
      const roundRemaining = state.finalScoring ? Infinity : (limits?.secondaryPerRound ?? Infinity) -
        (state.scoringByRound?.[side]?.[String(round)]?.secondary ?? 0) - roundAwarded;
      const value = Math.min(points, totalRemaining - secondary);
      // The automatic scoring path defers a tactical card in rounds 1–4 if
      // its award (after total cap) does not fit the round's remaining budget.
      const booked = round < 5 && value > roundRemaining ? 0 : Math.max(0, Math.min(value, roundRemaining));
      secondary += booked;
      roundAwarded += booked;
    }
    return primary + secondary;
  };
  return {
    vp: scores(actor, after) - scores(actor, before) + scores(opponent, before) - scores(opponent, after),
    objectives: after.reduce((sum, goal, index) => sum +
      (Number(goal.controller === actor) - Number(before[index].controller === actor)) +
      (Number(before[index].controller === opponent) - Number(goal.controller === opponent)), 0),
  };
}

export function objectiveDenialChoices(state: Snapshot, actor: Seat, options: Decision[],
    preview: (action: Action, from?: Snapshot) => Snapshot | undefined, original = options,
    requireVerifiedCharge = activeTacticalPolicy.verifiedCharges === true): Decision[] {
  if (!state.firstPlayer || state.active !== actor || state.pending || state.preBattle || state.phase < 1 ||
      !state.layout || invalidMovementPositions(state).length || !original.some(({ action }) => ['request', 'arriveUnit', 'moveUnit', 'reformUnit', 'rollAdvance',
        'proposeShot', 'rollCharge'].includes(action.type))) return options;
  const enemy = enemySeat(actor);
  const control = effectiveControl(state);
  const objectives = state.layout.objectives.flatMap((point, index) => control[index].controller === enemy ?
    [{ index, point, destination: objectivePoint(point) }] : []);
  if (!objectives.length) return options;
  const models = (state.models ?? []).filter(onField);
  const own = unitsOf(models, actor), rival = unitsOf(models, enemy);
  const roles = rosterRoles(state);
  const enemyShooters = models.filter(model => model.owner === enemy);
  const valueOf = (projected: Snapshot) => {
    const after = effectiveControl(projected);
    const abandoned = control.reduce((total, point, index) => total + Number(point.controller === actor && after[index].controller !== actor), 0);
    const denied = objectives.filter(({ index }) => after[index].controller !== enemy);
    const partial = objectives.reduce((total, { index }) => total + (after[index].controller !== enemy ? 0 :
      Math.max(0, after[index].oc[actor] - control[index].oc[actor]) / Math.max(1, control[index].oc[enemy])), 0);
    const missionDelta = denied.length ? controlEffect(state, actor, projected).vp : 0;
    return { denied, value: missionDelta + denied.length * 2 + Math.min(1, partial) - abandoned * 2 };
  };
  const risk = (projected: Snapshot, unit: string) => {
    const group = (projected.models ?? []).filter(onField).filter(model => unitOf(model) === unit);
    if (!group.length) return 0;
    const wounds = group.reduce((total, model) => total + model.wounds, 0);
    const threatened = enemyShooters.filter(model => group.some(member => baseDistance(model, member) <= 30))
      .sort((a, b) => baseDistance(a, group[0]) - baseDistance(b, group[0])).slice(0, 5);
    const pressure = threatened.reduce((sum, attacker) => sum + firingOpportunity(projected, attacker, [group]), 0);
    return Math.min(1, pressure / wounds) * (roles.get(unit)?.points ?? 100) / 45;
  };
  const ranked: { option: Decision; value: number }[] = [];
  const include = (option: Decision, gain: number, cost: number, reason: string) => {
    if (gain <= cost || gain <= 0) return;
    ranked.push({ value: gain - cost, option: { ...option, reason: [option.reason,
      `Срыв контроля · ${reason} · польза ${gain.toFixed(1)} · цена ${cost.toFixed(1)}`].filter(Boolean).join(' · ') } });
  };
  // Check only endpoints we might actually rank, once per projected board.
  const endpointCache = new WeakMap<Snapshot, boolean>();
  const closesMovement = (board: Snapshot) => {
    const cached = endpointCache.get(board);
    if (cached !== undefined) return cached;
    const legal = invalidMovementPositions(board).length === 0;
    endpointCache.set(board, legal);
    return legal;
  };
  const direct = (group: Unit, from: Snapshot, destination: Point, budget: number) => {
    const anchor = group[0];
    const gap = distance(anchor.position, destination);
    const reach = Math.min(gap, budget);
    const bearing = Math.atan2(destination.y - anchor.position.y, destination.x - anchor.position.x);
    const steps = [...new Set([reach, Math.min(reach, Math.max(0, gap - 2.5)), reach * .75])];
    return [0, -.42, .42, -.8, .8].flatMap(offset => steps.flatMap(step => {
      if (step < .4) return [];
      const position = { ...anchor.position, x: anchor.position.x + step * Math.cos(bearing + offset),
        y: anchor.position.y + step * Math.sin(bearing + offset) };
      const action: Action = group.length === 1 ? { type: 'moveUnit', id: anchor.id, position } :
        { type: 'reformUnit', id: anchor.id, moves: translation(group, position) };
      const projected = preview(action, from);
      return projected ? [{ action, projected }] : [];
    }));
  };
  const seen = new Set<string>();
  const placement = (option: Decision, projected = preview(option.action)) => {
      const action = option.action;
      if (!projected || !('id' in action) || typeof action.id !== 'string') return;
      const key = JSON.stringify(action);
      if (seen.has(key)) return;
      seen.add(key);
      const effect = valueOf(projected);
      const cp = Math.max(0, (state.scores?.[actor]?.cp ?? 0) - (projected.scores?.[actor]?.cp ?? 0));
      if (effect.value > 0 && closesMovement(projected)) include(option, effect.value, risk(projected, action.id.split('-').slice(0, 2).join('-')) + cp * 1.5,
        effect.denied.map(({ point }) => point.name).join(', ') || 'добавить OC');
  };
  for (const option of original) if (option.action.type === 'moveUnit' || option.action.type === 'reformUnit' || option.action.type === 'arriveUnit') placement(option);
  if (state.phase === 1 && !state.moveImpacts?.length && boardMovementMode(state, actor) === 'normal') {
    for (const option of original.filter(({ action }) => action.type === 'arriveUnit').slice(0, 12)) {
      const projected = preview(option.action);
      if (!projected || option.action.type !== 'arriveUnit') continue;
      const unit = option.action.id.split('-').slice(0, 2).join('-');
      const members = unitsOf((projected.models ?? []).filter(onField), actor).get(unit);
      if (!members?.length || arrivalBlocksMovement(projected, unit)) continue;
      const budget = Math.min(...members.map(model => movementCharacteristic(projected, model, true)));
      for (const { point, destination } of objectives) {
        if (!destination || members.every(model => distanceToObjective(model, point) > budget)) continue;
        const best = direct(members, projected, destination, budget).map(move => ({ ...move, value: valueOf(move.projected).value }))
          .sort((a, b) => b.value - a.value).find(move => move.value > 0 && closesMovement(move.projected));
        if (best) include(option, best.value, risk(best.projected, unit), 'высадка и выход к «' + point.name + '»');
      }
    }
    for (const [unit, group] of own) {
      if (group.every(model => model.oc <= 0 || model.battleShocked) || movementSpent(group[0], movementPhaseKey(state))) continue;
      const budget = Math.min(...group.map(model => movementCharacteristic(state, model, true) + (advanceFor(state, model.id) ?? 0)));
      for (const { index, point, destination } of objectives) {
        if (!destination || group.every(model => distanceToObjective(model, point) > budget + 6)) continue;
        const moves = direct(group, state, destination, budget);
        for (const move of moves) placement({ action: move.action }, move.projected);
        const holders = [...rival.values()].filter(targets => targets.some(model => control[index].contributing.includes(model.id)));
        const staged = holders.length ? moves.map(move => ({ ...move, members: (move.projected.models ?? []).filter(onField).filter(model => unitOf(model) === unit) }))
          .filter(move => move.members.length).sort((a, b) =>
            Math.min(...a.members.map(model => distanceToObjective(model, point))) - Math.min(...b.members.map(model => distanceToObjective(model, point)))).find(move => closesMovement(move.projected)) : undefined;
        if (staged && valueOf(staged.projected).denied.length === 0) for (const targets of holders) {
          const chargeState: Snapshot = { ...staged.projected, phase: 3 };
          if (declareChargeIssue(chargeState, actor, staged.members)) continue;
          if (!eligibleChargeTargets(chargeState, actor, staged.members).has(unitOf(targets[0]))) continue;
          const gap = (members: Unit) => Math.min(...members.flatMap(model => targets.map(target => baseDistance(model, target))));
          const improvement = chargeChance(gap(staged.members) - 1) - chargeChance(gap(group) - 1);
          const damage = meleePotential(chargeState, staged.members, targets);
          const chanceToRemove = Math.min(1, damage / targets.reduce((sum, model) => sum + model.wounds, 0));
          const removal = valueOf({ ...staged.projected, models: staged.projected.models?.map(model =>
            unitOf(model) === unitOf(targets[0]) ? { ...model, wounds: 0 } : model) }).value;
          include({ action: staged.action }, improvement * chanceToRemove * removal, risk(staged.projected, unit),
            'подготовить чардж по отряду на «' + point.name + '»');
        }
        if (advanceIssue(state, actor, group[0].id)) continue;
        const action: Action = { type: 'rollAdvance', id: group[0].id };
        const rolled = preview(action);
        if (!rolled?.advances?.[unit]) continue;
        const fixed = fixedAdvance(state, unit);
        const outcomes = fixed ? [fixed.distance] : [1, 2, 3, 4, 5, 6];
        let gain = 0, exposure = 0;
        for (const roll of outcomes) {
          const projected = { ...rolled, advances: { ...rolled.advances, [unit]: { ...rolled.advances[unit], roll } } };
          const reach = Math.min(...group.map(model => movementCharacteristic(projected, model, true) + (advanceFor(projected, model.id) ?? 0)));
          if (group.every(model => distanceToObjective(model, point) > reach)) continue;
          const best = direct(group, projected, destination, reach).map(move => ({ ...move, value: valueOf(move.projected).value }))
            .sort((a, b) => b.value - a.value).find(move => move.value > 0 && closesMovement(move.projected));
          if (!best) continue;
          gain += best.value;
          exposure += risk(best.projected, unit);
        }
        const assault = group.some(model => boardModelProfile(state, model)?.weapons?.some(weapon => automaticWeaponAbilities(weapon)?.assault));
        const lostShots = assault ? 0 : group.reduce((sum, model) => sum + firingOpportunity(state, model, [...rival.values()]), 0) / 4;
        include({ action }, gain / outcomes.length, exposure / outcomes.length + lostShots, 'Advance к «' + point.name + '»');
      }
    }
  } else if (state.phase >= 2) {
    const holders = new Set(objectives.flatMap(({ index }) => control[index].contributing.filter(id => id.startsWith(enemy + '-')))
      .map(id => id.split('-').slice(0, 2).join('-')));
    const removing = (unit: string) => valueOf({ ...state, models: state.models?.map(model => unitOf(model) === unit ? { ...model, wounds: 0 } : model) }).value;
    for (const option of options) if (option.action.type === 'proposeShot') {
      const { attacker, target } = option.action;
      const source = own.get(attacker.split('-').slice(0, 2).join('-'));
      const key = target.split('-').slice(0, 2).join('-');
      const targets = rival.get(key);
      if (!source || !targets || !holders.has(key)) continue;
      const damage = state.phase === 4 ? meleePotential(state, source, targets) :
        source.reduce((sum, model) => sum + firingOpportunity(state, model, [targets]), 0);
      const wounds = targets.reduce((sum, model) => sum + model.wounds, 0);
      const opportunity = state.phase === 2 ? Math.max(0, ...[...rival.values()].filter(group => group !== targets)
        .map(group => source.reduce((sum, model) => sum + firingOpportunity(state, model, [group]), 0))) : 0;
      include(option, Math.min(1, damage / wounds) * removing(key), Math.max(0, opportunity - damage) / 3, 'убрать ' + targets[0].unit + ' с точки');
    }
    if (state.phase === 3 && !options.some(option => option.action.type === 'reformUnit' || option.action.type === 'moveUnit')) {
      const verified = options.filter(option => option.verifiedCharge && option.action.type === 'rollCharge');
      for (const option of verified) {
        const action = option.action as Extract<Action, { type: 'rollCharge' }>;
        if (action.targets?.length !== 1) continue;
        const targetKey = action.targets[0].split('-').slice(0, 2).join('-');
        const targets = rival.get(targetKey);
        const group = own.get(action.id.split('-').slice(0, 2).join('-'));
        if (!targets || !group || !objectives.some(({ point }) => targets.some(model => distanceToObjective(model, point) <= 4))) continue;
        const witness = option.verifiedCharge!;
        const removal = holders.has(targetKey) ? Math.min(1,
          meleePotential(state, group, targets) / targets.reduce((n, m) => n + m.wounds, 0)) * removing(targetKey) * witness.chance : 0;
        const reply = meleePotential(state, targets, group) / group.reduce((n, m) => n + m.wounds, 0);
        include(option, Math.max(witness.control * witness.controlChance, removal),
          Math.min(1, reply) * witness.chance * (roles.get(unitOf(group[0]))?.points ?? 100) / 45,
          'чардж в ' + targets[0].unit + ' · проверенный маршрут');
      }
      if (!requireVerifiedCharge) {
        for (const [unit, group] of own) {
          if (declareChargeIssue(state, actor, group)) continue;
          for (const key of eligibleChargeTargets(state, actor, group).keys()) {
            const targets = rival.get(key);
            if (!targets || !objectives.some(({ point }) => targets.some(model => distanceToObjective(model, point) <= 4))) continue;
            const gap = Math.min(...group.flatMap(model => targets.map(other => baseDistance(model, other))));
            const forecast = chargeForecast(state, group, [key], gap, rival);
            if (!forecast.firstLegal) continue;
            const damage = meleePotential(state, group, targets);
            const removal = holders.has(key) ? Math.min(1, damage / targets.reduce((n, m) => n + m.wounds, 0)) * removing(key) : 0;
            const reply = meleePotential(state, targets, group) / group.reduce((n, m) => n + m.wounds, 0);
            const chance = chargeChance(forecast.firstLegal);
            const gain = Math.max(forecast.controlRoll ? forecast.control * chargeChance(forecast.controlRoll) : 0, removal * chance);
            const action: Action = { type: 'rollCharge', id: group[0].id, targets: [targets[0].id] };
            include({ action }, gain, Math.min(1, reply) * chance * (roles.get(unit)?.points ?? 100) / 45,
              'чардж в ' + targets[0].unit + ' · ' + Math.round(chance * 100) + '%');
          }
        }
      }
    }
  }
  const selected = new Map<string, Decision>();
  for (const { option } of ranked.sort((a, b) => b.value - a.value)) {
    const key = JSON.stringify(option.action);
    if (!selected.has(key)) selected.set(key, option);
  }
  return [...selected.values(), ...options.filter(option => !selected.has(JSON.stringify(option.action)))];
}

export function frontierTradeChoices(state: Snapshot, actor: Seat, options: Decision[],
    preview: (action: Action, from: Snapshot, actor: Seat) => Snapshot | undefined, turnStart = state): Decision[] {
  const first = options[0], order = first?.action;
  if (!state.firstPlayer || state.active !== actor || state.phase !== 1 || state.pending || state.preBattle ||
      state.round > 3 || !state.layout || !first?.movement ||
      (order?.type !== 'moveUnit' && order?.type !== 'reformUnit')) return options;
  const unit = order.id.split('-').slice(0, 2).join('-');
  const enemy = enemySeat(actor);
  const field = (state.models ?? []).filter(onField);
  const previous = field.filter(m => unitOf(m) === unit);
  const role = rosterRoles(state).get(unit);
  const wounds = previous.reduce((sum, m) => sum + m.wounds, 0);
  if (!previous.length || (role?.points ?? 0) < 90 || first.movement.intent === 'attack' ||
      previous.some(m => hasKeyword(m.keywords, 'VEHICLE', 'MONSTER', 'AIRCRAFT'))) return options;
  const moved = preview(order, state, actor);
  if (!moved || moved.pending || moved.phase !== 1) return options;
  const targets = (moved.models ?? []).filter(onField).filter(m => unitOf(m) === unit);
  if (!targets.length) return options;
  const oldControl = effectiveControl(state), newControl = effectiveControl(moved);
  const newlyContested = newControl.some((row, i) => row.controller === actor && oldControl[i].controller !== actor &&
    row.contributing.some(id => id.startsWith(unit + '-')));
  const centreNew = (centreGroundReceipt(moved, actor) - centreGroundReceipt(state, actor)) > 0;
  if (!newlyContested && !centreNew) return options;
  const lookup = (board: Snapshot, gun: Positioned, group: Unit) => {
    const geom = sightGeometry(board.layout, board.models ?? [], gun, gun.id);
    const cap = loneOperativeDistance(board, group) ?? Infinity;
    const modes = new Map<string | number, number>();
    for (const [i, weapon] of (boardModelProfile(board, gun)?.weapons ?? []).entries()) {
      if (weapon.range === null) continue;
      const possible = group.filter(m => baseDistance(gun, m) <= Math.min(cap, weapon.range!) &&
        visibleToShooter(board, gun, m, geom));
      if (!possible.length) continue;
      const damage = Math.max(...possible.slice(0, 3).map(m => expectedWeaponDamage(board, gun, m, group, weapon, false, 0)));
      const key = weapon.modeGroup ?? i;
      modes.set(key, Math.max(modes.get(key) ?? 0, damage));
    }
    return [...modes.values()].reduce((sum, damage) => sum + damage, 0);
  };
  const replyRound = state.round + Number(actor !== state.firstPlayer);
  const reply = { ...moved, active: enemy, round: replyRound, phase: 1 as const, pending: null, phaseOpening: undefined };
  const shooters = field.filter(m => m.owner === enemy && hasKeyword(m.keywords, 'VEHICLE', 'MONSTER') &&
     field.filter(other => unitOf(other) === unitOf(m)).length === 1 &&
     (boardModelProfile(state, m)?.weapons ?? []).some(w => w.range !== null && w.range >= 18 && w.strength >= 6))
    .sort((a,b) => baseDistance(a, targets[0]) - baseDistance(b, targets[0])).slice(0,2);
  let witness: { gun: string; harm: number; previous: number } | undefined;
  for (const attacker of shooters) {
    const current = lookup({...moved, phase:2}, attacker, targets);
    if (current >= wounds * .55) continue; // Already visible; this pass addresses newly opened fire.
    const previousRisk = lookup({...state,phase:2}, attacker, previous);
    const close = [...targets].sort((a,b) => baseDistance(attacker, a) - baseDistance(attacker, b))[0];
    const bearing = Math.atan2(close.position.y - attacker.position.y, close.position.x - attacker.position.x);
    const speed = movementCharacteristic(reply, attacker);
    if (speed <= 1 || baseDistance(attacker, close) > speed + 36) continue;
    sample: for (const offset of [0,-.38,.38,-.76,.76]) for (const rate of [.99,.8,.6]) for (const turn of [30,-30,0]) {
      const position = { ...attacker.position, x: attacker.position.x + speed * rate * Math.cos(bearing + offset),
        y: attacker.position.y + speed * rate * Math.sin(bearing + offset) };
      const angle = ((attacker.angle ?? 0) + turn + 360) % 360;
      const next = preview({ type: 'reformUnit', id: attacker.id, moves: [{ id: attacker.id, position, angle }] }, reply, enemy);
      if (!next || next.pending || next.phase !== 1) continue;
      const gun = next.models?.find(model => model.id === attacker.id && onField(model)) as Positioned | undefined;
      if (!gun) continue;
      const harm = lookup({...next,phase:2}, gun, targets);
      const old = lookup({...next,phase:2,models:[...(next.models ?? []).filter(m => unitOf(m) !== unit),...previous]},gun,previous);
      if (harm < wounds * .75 || harm - Math.max(current, previousRisk, old) < wounds * .4) continue;
      witness = { gun: gun.unit, harm, previous: Math.max(current, previousRisk, old) };
      break sample;
    }
    if (witness) break;
  }
  if (!witness) return options;
  const payout = (board: Snapshot) => secondaryScoringOptions({ ...board,phase:4 }, actor, turnStart)
    .reduce((n, row) => n + row.points, 0);
  const immediate = Math.max(0,payout(moved)-payout(state));
  const control = controlEffect(state,actor,moved,oldControl);
  const description = 'Ответ после движения: ' + witness.gun + ' · ожидаемый урон ' + witness.harm.toFixed(1) +
    ' · доступно в эту фазу подсчёта: +' + immediate + ' Tactical VP';
  const annotated = { ...first, reason: [first.reason?.replace('вне проверенных линий огня','вне текущих линий огня'),
    immediate >= 4 ? 'Размен за начисление до ответа' : undefined, description].filter(Boolean).join(' · ') };
  if (immediate >= 4 || control.vp >= 3) return [annotated,...options.slice(1)];
  // Don't force a skip while another candidate is legal. Keep the trade last only
  // if a different legal movement exists or every remaining action is Hold.
  const noMotionBenefit = first.movement.features.mission < 2 && first.movement.features.nextTurn < 3;
  const close = options.find(d => d.action.type === 'request');
  if (!noMotionBenefit || !close || options.some(d => d.action.type === 'arriveUnit' || d.action.type === 'rollAdvance'))
    return [annotated,...options.slice(1)];
  const remaining = options.slice(1).filter(d => {
    const action = d.action;
    return (action.type === 'moveUnit' || action.type === 'reformUnit') &&
      !action.id.startsWith(unit + '-') && !!preview(action,state,actor);
  });
  return [...remaining,{...close,reason:'Не отдавать отряд без начисления сейчас · ' + description},annotated,
    ...options.slice(1).filter(d => d !== close && !remaining.includes(d))];
}

export function enemyReplyChoices(state: Snapshot, actor: Seat, options: Decision[],
    preview: (action: Action, from: Snapshot, actor: Seat) => Snapshot | undefined, opponent?: OpponentCapabilities): Decision[] {
  if (!state.firstPlayer || state.active !== actor || state.pending || state.preBattle ||
      state.phase !== 1 && state.phase !== 2 || !state.layout || !options.length) return options;
  const enemy = enemySeat(actor);
  const formation = state.setup?.formations?.[enemy];
  if (!formation || !opponent?.combinations.length && !formation.reserves.length && !['Subterranean Assault', 'Vanguard Onslaught', 'Ambush Predators', 'Elegant Brutes']
    .some(detachment => hasKeyword(state.rosterDetachments?.[enemy], detachment)) &&
    !Object.values(registeredReserveExitStratagems).some(card => hasKeyword(state.rosterDetachments?.[enemy], card.detachment,
      ...('otherDetachment' in card ? [card.otherDetachment] : []))) && !state.armies?.[enemy]?.some(unit => unit.models.some(model =>
      reserveReturnRules.some(rule => hasModelRule(model, rule.name))))) return options;
  const estimate = (board: Snapshot, attackers: Unit, targets: Unit) => attackers.reduce((total, attacker) => {
    const geometry = sightGeometry(board.layout, board.models ?? [], attacker, attacker.id);
    const modes = new Map<string | number, number>();
    const limit = loneOperativeDistance(board, targets) ?? Infinity;
    for (const [index, weapon] of (boardModelProfile(board, attacker)?.weapons ?? []).entries()) {
      if (weapon.range === null) continue;
      const range = Math.min(weapon.range, limit);
      const target = targets.find(model => baseDistance(attacker, model) <= range && visibleToShooter(board, attacker, model, geometry));
      if (!target) continue;
      const mode = weapon.modeGroup ?? index;
      modes.set(mode, Math.max(modes.get(mode) ?? 0, expectedWeaponDamage(board, attacker, target, targets, weapon, false, 0)));
    }
    return total + [...modes.values()].reduce((sum, value) => sum + value, 0);
  }, 0);
  const cost = (board: Snapshot, unit: Unit, threat?: ReturnType<typeof reserveReplyThreat>) => Math.min(1,
    (threat?.damage ?? 0) / unit.reduce((sum, model) => sum + model.wounds, 0)) * (unitPoints(board, unit[0]) ?? 100);
  const reason = (threat: NonNullable<ReturnType<typeof reserveReplyThreat>>) =>
    'Ответ противника · ' + threat.source + ' · ' + threat.route + ' · ожидаемый урон ' + threat.damage.toFixed(1);
  const groups = (board: Snapshot, seat: Seat) => unitsOf((board.models ?? []).filter(onField), seat);
  const own = groups(state, actor);
  const rival = groups(state, enemy);
  if (state.phase === 2) {
    const considered = new Map<string, { loss: number; threat?: ReturnType<typeof reserveReplyThreat> }>();
    const scored = options.flatMap(option => {
      if (option.action.type !== 'proposeShot') return [];
      const { attacker, target } = option.action;
      const id = attacker.split('-').slice(0, 2).join('-');
      const firingUnit = own.get(id);
      const victim = rival.get(target.split('-').slice(0, 2).join('-'));
      if (!firingUnit || !victim || !firingUnit.some(model => isHidden(state, model))) return [];
      if (!considered.has(id)) {
        if (considered.size >= 3) return [];
        const threat = reserveReplyThreat(state, actor, id, true, preview, estimate, meleePotential, opponent);
        const concealed = threat && reserveReplyThreat(state, actor, id, false, preview, estimate, meleePotential, opponent);
        considered.set(id, { loss: Math.max(0, cost(state, firingUnit, threat) - cost(state, firingUnit, concealed)), threat });
      }
      const forecast = considered.get(id)!;
      const gain = Math.min(1, estimate(state, firingUnit, victim) / victim.reduce((sum, model) => sum + model.wounds, 0)) *
        (rosterRoles(state).get(unitOf(victim[0]))?.points ?? (state.spawnedProfiles?.[unitOf(victim[0])] ? 0 : 100));
      return forecast.threat && forecast.loss >= 20 && forecast.loss > gain + 15 ? [{ option, threat: forecast.threat }] : [];
    });
    if (scored.length) {
      const withheld = new Set(scored.map(entry => entry.option));
      const keep = options.filter(option => !withheld.has(option));
      if (keep.some(({ action }) => action.type === 'request')) return keep.map(option => option.action.type === 'request' ?
        { ...option, reason: reason(scored[0].threat) + ' · сохранить Hidden' } : option);
    }
    return options;
  }
  const first = options[0].action;
  if (first.type !== 'moveUnit' && first.type !== 'reformUnit') return options;
  const firstUnit = own.get(first.id.split('-').slice(0, 2).join('-'));
  if (!firstUnit || (unitPoints(state, firstUnit[0]) ?? 100) < 90) return options;
  const initialRisk = new Map<string, ReturnType<typeof reserveReplyThreat>>();
  const rechecked = options.slice(0, 3).flatMap((option, index) => {
    const action = option.action;
    if (action.type !== 'moveUnit' && action.type !== 'reformUnit') return [];
    const projected = preview(action, state, actor);
    const id = action.id.split('-').slice(0, 2).join('-');
    const moved = projected && groups(projected, actor).get(id);
    const original = own.get(id);
    if (!projected || !moved || !original) return [];
    const mayFire = [...rival.values()].some(targets => estimate(projected, moved, targets) > 0);
    const threat = reserveReplyThreat(projected, actor, id, mayFire, preview, estimate, meleePotential, opponent);
    if (threat && !initialRisk.has(id)) initialRisk.set(id, reserveReplyThreat(state, actor, id, false, preview, estimate, meleePotential, opponent));
    const before = initialRisk.get(id);
    const excess = Math.max(0, cost(projected, moved, threat) - cost(state, original, before));
    const benefit = Math.max(0, controlEffect(state, actor, projected).vp) * 10;
    return [{ option, index, threat, rank: index * 7 + Math.max(0, excess - benefit) }];
  }).sort((a, b) => a.rank - b.rank);
  const chosen = rechecked[0];
  if (!chosen || chosen.index === 0) return options;
  const rejected = rechecked.find(entry => entry.index === 0)?.threat;
  return [{ ...chosen.option, reason: [chosen.option.reason, rejected && 'Избегает угрозы: ' + reason(rejected)].filter(Boolean).join(' · ') },
    ...options.filter(option => option !== chosen.option)];
}

const battleShockFailures = Array.from({ length: 36 }, (_, index) => 2 + index % 6 + Math.floor(index / 6));

function battleShockPlans(state: Snapshot, actor: Seat, targets: Iterable<string>, enemy: Map<string, Unit>) {
  return [...targets].flatMap(unit => {
    const target = enemy.get(unit);
    if (!target?.some(model => !model.battleShocked)) return [];
    const effect = controlEffect(state, actor, { ...state, models: state.models?.map(model =>
      unitOf(model) === unit ? { ...model, battleShocked: true } : model) });
    const leadership = boardModelProfile(state, target[0])?.leadership ?? 7;
    const failure = battleShockFailures.filter(roll => roll < leadership).length / battleShockFailures.length;
    return [{ unit, effect, value: (effect.vp * 2 + effect.objectives) * failure }];
  }).sort((a, b) => b.value - a.value);
}

function objectiveApproaches(state: Snapshot, objective: Layout['objectives'][number], enemy: Map<string, Unit>,
  allowAdvance = false, witnessed = false) {
  const point = objectivePoint(objective);
  if (!point || !state.layout) return [];
  const layout = state.layout;
  const range = objectiveAreas(objective).length ? 1e-6 : 3;
  const occupants = (state.models ?? []).filter(onField);
  return [...enemy].flatMap(([key, group]) => {
    const members = [...group].sort((a, b) => distance(a.position, point) - distance(b.position, point));
    const lead = members[0];
    const budget = Math.min(...members.map(model => movementCharacteristic(state, model))) + (allowAdvance ? 3 : 0);
    const gap = distance(lead.position, point);
    if (gap < .1 || distanceToObjective(lead, objective) > budget + range || members.some(model => onObjective(model, objective))) return [];
    const defenders = occupants.filter(model => model.owner !== lead.owner);
    if (members.some(model => engaged(model, defenders))) return [];
    const others = state.models?.filter(model => unitOf(model) !== key) ?? [];
    const bearing = Math.atan2(point.y - lead.position.y, point.x - lead.position.x);
    return [0, Math.PI / 7, -Math.PI / 7].flatMap(offset => {
      const length = Math.min(budget, gap);
      const dx = Math.cos(bearing + offset) * length, dy = Math.sin(bearing + offset) * length;
      const projected = members.map(model => ({ ...model,
        position: { ...model.position, x: model.position.x + dx, y: model.position.y + dy },
      }));
      if (!projected.some(model => onObjective(model, objective)) || projected.some((model, index) =>
        !fitsBattlefield(model, model.position, model.angle ?? 0) || overlapsAt(model, model.position, model.angle ?? 0, others) ||
        enemyWithin(model, model.position, model.angle ?? 0, others, 1) ||
        validateTerrain(layout, members[index], model.position, model.angle ?? 0, []).length)) return [];
      if (witnessed && members.length === 1) {
        const ward = { ...state, active: lead.owner, phase: 1, pending: null };
        const path = evaluateAowLanes({ state: ward, model: lead, destination: projected[0].position, movementLimit: budget });
        if (path.status !== 'open-witness') return [];
      }
      return [{ key, members, projected, oc: projected.reduce((sum, model) =>
        sum + (!model.battleShocked && onObjective(model, objective) ? model.oc : 0), 0) }];
    });
  });
}

// This deliberately probes a single, legal Normal Move, not a full enemy
// turn. Never sum mutually exclusive samples or treat an untested route as safe.
export function movementHoldRisk(frame: DecisionFrame, settled: Snapshot, control = effectiveControl(settled),
    affected = control.flatMap((goal, index) => goal.controller === frame.actor ? [index] : []),
    intact = movementPrimaryForecast(frame, settled).hold, allowPolygon = false) {
  const { actor, state } = frame;
  const rival = enemySeat(actor);
  const round = state.round + Number(state.firstPlayer === rival);
  if (!intact || round > 5 || !state.layout) return 0;
  const reply: Snapshot = { ...settled, active: rival, round, phase: 1, pending: null };
  const groups = unitsOf((reply.models ?? []).filter(onField), rival);
  let loss = 0;
  let checked = 0;
  for (const index of affected) {
    if (control[index]?.controller !== actor || !state.layout.objectives[index] || state.objectiveState?.[index]?.override) continue;
    const samples = objectiveApproaches(reply, state.layout.objectives[index], groups).sort((a, b) => b.oc - a.oc);
    for (const { key, members, projected, oc } of samples) {
      if (oc <= 0 || oc + control[index].oc[rival] < control[index].oc[actor] ||
          arrivalBlocksMovement(reply, key) || ++checked > 8) continue;
      if (coherenceViolations(projected).size || ramJetsSource(reply, rival, key) ||
          stasisMovementOption(reply, rival, members[0].id)) continue;
      let answered: Snapshot;
      try {
        // Preview with the actual reducer. An action that needs fresh dice is
        // outside this deterministic probe and cannot consume the match's RNG.
        answered = withRecordedMatchRandom([], () => applyAction(reply, [], rival,
          { type: 'moveUnit', id: members[0].id, position: projected[0].position },
          [state.layout!], state.missions?.pack).state, true);
      } catch (error) {
        if (!(error instanceof MatchError || error instanceof UnrecordedMatchRoll)) throw error;
        continue;
      }
      if (answered.pending) continue;
      const answeredControl = effectiveControl(answered);
      if (answeredControl[index]?.controller === actor) continue;
      loss = Math.max(loss, intact - movementPrimaryForecast(frame, settled, answered).hold);
      if (loss >= intact) return loss;
    }
    if (checked >= 8) break;
  }
  if (!loss && allowPolygon && intact >= 5) {
    // A punctual fallback, only for one affected polygon with one defender.
    // Do not sum hypothetical answers or include anything not reducer-legal.
    const marker = affected.find(index => control[index]?.controller === actor &&
      !state.objectiveState?.[index]?.override && state.layout?.objectives[index] &&
      objectiveAreas(state.layout.objectives[index]).length > 0 &&
      new Set(control[index].contributing.filter(id=>id.startsWith(actor + '-')).map(id=>id.split('-').slice(0,2).join('-'))).size === 1);
    if (marker !== undefined) {
      const needed = Math.max(1, control[marker].oc[actor] - control[marker].oc[rival]);
      const answer = probePolygonContest(reply, marker, needed,
        after => effectiveControl(after)[marker]?.controller !== actor).winner;
      if (answer) loss = Math.max(loss, intact - movementPrimaryForecast(frame, settled, answer.state).hold);
    }
  }
  return loss;
}

function minePlacement(state: Snapshot, actor: Seat, sources: Parameters<typeof sporeMinePlacementIssue>[1],
  rival: Map<string, Unit>, witnessed = false) {
  if (!state.layout || !rival.size) return;
  const controls = effectiveControl(state);
  const objectives = state.layout.objectives.flatMap((objective, index) => {
    const point = objectivePoint(objective);
    if (!point) return [];
    const routes = objectiveApproaches(state, objective, rival, true, witnessed);
    return [{ objective, point, routes, weight: controls[index].controller === actor ? 2 : 1 }];
  });
  const reserve = state.setup?.formations?.[enemySeat(actor)]?.deepStrike?.some(index =>
    !state.arrivals?.[enemySeat(actor) + '-' + index]) && state.round < 5;
  const friendly = (state.models ?? []).filter((model): model is Positioned => model.owner === actor && onField(model));
  const reserveSamples = reserve ? objectives.flatMap(({ point, weight }) =>
    sampleDestinations(point, 6, undefined, 8).filter(sample => sample.x > 0 && sample.x < 60 &&
      sample.y > 0 && sample.y < 44 && !friendly.some(model =>
        distance(nearestFootprintPoint(model, model.position, sample), sample) <= 8))
      .map(sample => ({ sample, weight }))) : [];
  const routes = objectives.flatMap(goal => goal.routes.map(route => ({ ...route, goal })));
  const points = objectives.flatMap(({ point }) => [point, ...sampleDestinations(point, 5, undefined, 8)]);
  const parts = sporeMineTokens(state, actor, sources.map(() => null));
  const distanceToPath = (point: Point, a: Point, b: Point) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return distance(point, { x: a.x + dx * t, y: a.y + dy * t });
  };
  return points.flatMap(point => {
    const positions = gridPositions(parts, point, Math.ceil(Math.sqrt(parts.length)), 0);
    const mines = sporeMineTokens(state, actor, positions);
    if (sporeMinePlacementIssue(state, sources, mines)) return [];
    const approaches = new Map<string, { threatened: number; total: number; weight: number }>();
    for (const { key, members, projected, goal } of routes) {
      const threatened = mines.some(mine => projected.some((model, index) =>
        baseDistance(mine, model) <= 3 ||
        distanceToPath(mine.position!, members[index].position, model.position) <= 1 + radius(model) + radius(mine)));
      const routeKey = key + ':' + goal.objective.name;
      const counts = approaches.get(routeKey) ?? { threatened: 0, total: 0, weight: goal.weight };
      counts.total++;
      counts.threatened += Number(threatened);
      approaches.set(routeKey, counts);
    }
    const blocked = reserveSamples.reduce((sum, { sample, weight }) => sum +
      (mines.some(mine => distance(nearestFootprintPoint(mine, mine.position!, sample), sample) <= 8) ? weight : 0), 0);
    const coverage = objectives.reduce((sum, { objective, weight }) =>
      sum + (mines.some(mine => distanceToObjective(mine, objective) <= 3) ? weight * .3 : 0), 0);
    const affected = [...approaches.values()].filter(route => route.threatened > 0);
    const value = affected.reduce((sum, route) => sum + route.threatened / route.total * route.weight, 0) + blocked * .15 + coverage;
    return value > 0 ? [{ positions, value, routes: affected.length, blocked }] : [];
  }).sort((a, b) => b.value - a.value)[0];
}

function rearDefense(state: Snapshot, actor: Seat, own: Map<string, Unit>, enemy: Positioned[], tactical = false) {
  const home = homeObjective(state, actor);
  const objective = state.layout?.objectives[home];
  const point = objective && objectivePoint(objective);
  const zone = state.layout?.zones?.[state.setup?.defender === actor ? 'defender' : 'attacker'];
  if (!objective || !point) return;
  const value = homeDefenseValue(state, actor);
  const pressure = enemy.some(model => distanceToObjective(model, objective) <= movementCharacteristic(state, model) + 7);
  const rival = enemySeat(actor);
  const formation = state.setup?.formations?.[rival];
  const reserves = (state.armies?.[rival] ?? []).flatMap((unit, index) =>
    ((formation ? formation.reserves.includes(index) : hasDeepStrike(unit, state.rosterDetachments?.[rival])) && !state.arrivals?.[rival + '-' + index]) ||
    unit.models.some(model => reserveReturnRules.some(rule => hasModelRule(model, rule.name))) ? [{ unit, index }] : []);
  const clearance = reserves.some(({ unit }) => unit.models.some(model => closeDeepStrikeRules.some(rule => hasModelRule(model, rule)))) ? 6 : 8;
  const alive = tactical ? new Set((state.models ?? []).filter(model => model.owner === rival && model.wounds > 0).map(unitOf)) : undefined;
  const liveReserves = alive ? reserves.filter(({ index }) => alive.has(rival + '-' + index)) : reserves;
  const reserveIds = new Set(liveReserves.map(({ index }) => rival + '-' + index));
  const leader = tactical ? [...own.values()].flat().find(model =>
    state.round < 5 && hasKeyword(model.keywords, 'WARLORD') && roundCpWarlordRule(state, model)) : undefined;
  const probe = (state.models ?? []).filter(model => model.wounds > 0 && reserveIds.has(unitOf(model)))
    .sort((a, b) => radius(a) - radius(b))[0];
  const samples: { point: Point; weight: number }[] = [];
  const arrivalStillPossible = state.round < 5 || state.active === state.firstPlayer;
  const deepIngress = liveReserves.some(({ unit }) => hasDeepStrike(unit, state.rosterDetachments?.[rival]) ||
    unit.models.some(model => reserveReturnRules.some(rule => hasModelRule(model, rule.name))));
  if (liveReserves.length && arrivalStillPossible) for (let x = 1.5; x < 60; x += 3) for (let y = 1.5; y < 44; y += 3) {
    const location = { x, y };
    if (!deepIngress && Math.min(x, y, 60 - x, 44 - y) > 6) continue;
    const gap = distance(location, point);
    const nearLeader = !!leader && distance(leader.position, location) <= 9;
    if ((gap <= 9 || nearLeader || zone && pointInZone(location, zone)) && (!probe || fitsBattlefield(probe, location, probe.angle ?? 0) &&
        !validateTerrain(state.layout!, { ...probe, position: null }, location, probe.angle ?? 0, []).length)) {
      samples.push({ point: location, weight: (gap <= 9 ? 2 : 1) + Number(nearLeader) });
    }
  }
  const blocks = (model: Positioned, at: Point) => distance(model.position, at) <= clearance + radius(model) + (probe ? radius(probe) : 0) &&
    (probe ? baseDistance(model, { ...probe, position: at }) :
      distance(nearestFootprintPoint(model, model.position, at), at)) <= clearance;
  const cover = (members: Unit, exposed = samples) => exposed.reduce((sum, sample) =>
    sum + (members.some(model => blocks(model, sample.point)) ? sample.weight : 0), 0);
  const team = [...own.values()].flat();
  const screenWeights = samples.reduce((sum, sample) => sum + sample.weight, 0);
  const openFor = new Map<string, typeof samples>();
  function screenDelta(key: string, before: Unit, after: Unit) {
    if (!screenWeights) return 0;
    let open = openFor.get(key);
    if (!open) {
      const others = team.filter(model => unitOf(model) !== key);
      open = samples.filter(sample => !others.some(model => blocks(model, sample.point)));
      openFor.set(key, open);
    }
    return (cover(after, open) - cover(before, open)) / screenWeights;
  }
  const enemyOC = effectiveControl(state)[home]?.oc[rival] ?? 0;
  const candidates = [...own].flatMap(([key, members]) => {
    const oc = members.reduce((sum, model) => sum + (model.battleShocked ? 0 : model.oc), 0);
    if (oc <= enemyOC) return [];
    const gap = Math.min(...members.map(model => distanceToObjective(model, objective)));
    const move = Math.min(...members.map(model => movementCharacteristic(state, model)));
    if (gap > move + 3 || gap > 0 && members.some(model => engaged(model, enemy))) return [];
    const points = unitPoints(state, members[0]) ?? 125;
    const positioned = members.some(model => onObjective(model, objective));
    const utility = Math.min(oc, enemyOC + 4) * 3 + Math.min(8, members.length) * 2 +
      (screenWeights ? 35 * cover(members) / screenWeights : 0);
    const role = rosterRoles(state).get(key);
    const exposedGuard = tactical && positioned && pressure ?
      Math.max(0, ...enemy.filter(model => distanceToObjective(model, objective) <= movementCharacteristic(state, model) + 7)
        .map(model => firingOpportunity(state, model, [members]))) : 0;
    const survivalPenalty = 32 * Math.min(1, exposedGuard / Math.max(1, members.reduce((sum, model) => sum + model.wounds, 0)));
    return [{ key, rating: points + gap * 9 - utility - Number(positioned) * 14 + survivalPenalty -
      Number(!!role?.support) * 55 + Number(!!role?.melee && !role.action) * 55 }];
  }).sort((a, b) => a.rating - b.rating);
  const important = value.primary + value.tactical + Number(pressure || samples.length > 0) * value.denial > 0 || !!samples.length;
  const secured = tactical && !pressure && !samples.length && !state.objectiveState?.[home]?.override &&
    state.objectiveState?.[home]?.secured === actor && enemyOC === 0;
  return { point, value, pressure, samples: samples.length, guardian: important && !secured ? candidates[0]?.key : undefined, screenDelta };
}

function centreGroundForecast(state: Snapshot, actor: Seat) {
  if (!state.layout || state.active !== actor) return (_replacement?: Unit) => 0;
  const origin = { x: 30, y: 22 };
  const near = (m: Positioned, radius: number) => exactFootprintPointDistance(m, origin) <= radius + 1e-7;
  const models = (state.models ?? []).filter(onField);
  const opponents = models.filter(m => m.owner !== actor);
  if (opponents.some(m => near(m, 3))) return (_replacement?: Unit) => 0;
  const points = opponents.some(m => near(m, 6)) ? 3 : 5;
  const earns = (group: Unit) => group.every(m => !m.battleShocked && !hasKeyword(m.keywords, 'AIRCRAFT')) &&
    group.some(m => near(m, 3));
  const candidates = new Set([...unitsOf(models, actor)].filter(([, group]) => earns(group)).map(([id]) => id));
  return (replacement?: Unit) => !replacement ? (candidates.size ? points : 0) :
    candidates.size > Number(candidates.has(unitOf(replacement[0]))) || earns(replacement) ? points : 0;
}

export function centreGroundReceipt(state: Snapshot, actor: Seat, replacement?: Unit) {
  return centreGroundForecast(state, actor)(replacement);
}

function forecastTactical(state: Snapshot, actor: Seat, control: Controller[], group: Unit, quarters: Set<number>, centreReceipt?: number) {
  const cards = actionableTacticalCards(state, actor);
  const home = homeObjective(state, actor), hostileHome = homeObjective(state, enemySeat(actor));
  let score = 0;
  for (const card of cards) {
    if (card === 'forward-position') {
      const expansion = forwardObjectives(state, actor).filter(index => index !== hostileHome);
      score += control[hostileHome] === actor || expansion.length && expansion.every(index => control[index] === actor)
        ? 5 : expansion.filter(index => control[index] === actor).length;
    }
    if (card === 'defend-stronghold' && control[home] === actor) score += 3;
    if (card === 'engage-on-all-fronts') {
      const quarter = unitQuarter(group);
      const count = quarters.size + Number(quarter >= 0 && !quarters.has(quarter));
      score += count >= 4 ? 5 : count === 3 ? 3 : count * .6;
    }
    if (card === 'centre-ground') {
      if (centreReceipt !== undefined) score += centreReceipt;
      else if (group.every(eligibleForMission) &&
        group.some(model => exactFootprintPointDistance(model, centre) <= 3 + 1e-7)) score += 2.5;
    }
    if (card === 'plunder' && group.every(eligibleForMission) &&
        (!advanceFor(state, group[0].id) || unitActionPermissions(state, group[0].id).advanced) &&
        plunderTerrainAreas(state, actor).some(({ area }) =>
          group.some(model => touchesZone(model, model.position, model.angle ?? 0, area)))) score += 5;
    if (card === 'outflank' && outflankStatus(state, actor, new Map([[unitOf(group[0]), group]])).some(entry => entry.outside)) score += 3;
    if (card === 'behind-enemy-lines') {
      const zone = state.layout?.zones?.[state.setup?.defender === actor ? 'attacker' : 'defender'];
      if (zone && group.every(model => eligibleForMission(model) && fitsZone(model, model.position, model.angle ?? 0, zone))) score += 3;
    }
  }
  return Math.min(score, Math.max(0, (state.missions?.pack.scoring?.secondaryMax ?? 45) -
    (state.scores?.[actor]?.secondary ?? 0)));
}

function moves(frame: DecisionFrame, own: Map<string, Unit>, enemy: Positioned[], defense: ReturnType<typeof rearDefense>) {
  const { state, actor, auditMovement } = frame;
  const started = auditMovement ? performance.now() : 0;
  const edgeAudit: MovementAudit['edges'] = auditMovement
    ? { offered: 0, scanned: 0, geometryPass: 0, positive: 0, scores: [] } : undefined;
  const layout = state.layout;
  if (!layout) return [];
  const evaluateRisk = rangedThreatEvaluator(state, enemy, false);
  const escortPolicy = (frame.tacticalPolicy ?? activeTacticalPolicy).protectiveEscorts;
  const bosses = escortPolicy ? [...own.values()].filter(group =>
    group.length === 1 && isBossOfDaHunt(state, group[0])).map(([boss]) => boss) : [];
  const allModels = state.models ?? [];
  const escorts = bosses.length ? [...own.values()].flat().filter(ally =>
    bosses.some(boss => bossOfDaHuntEscort(state, boss, ally))) : [];
  const useReply = state.round < 5 || state.firstPlayer === actor;
  const movementByModel = new Map<Model, number>();
  const speedOf = (model: Model) => {
    const cached = movementByModel.get(model);
    if (cached !== undefined) return cached;
    const speed = movementCharacteristic(state, model);
    movementByModel.set(model, speed);
    return speed;
  };
  const controls = effectiveControl(state);
  const controlled = controls.map(({ controller }): Controller => controller === 1 || controller === 2 ? controller : null);
  const home = homeObjective(state, actor);
  const hostileHome = homeObjective(state, enemySeat(actor));
  const baseline = (seat: Seat, homeIndex: number) => forecastPrimary(state, seat, controlled,
    controls.filter((goal, index) => index !== homeIndex && goal.controller === seat && goal.contributing.length).length);
  const policy = frame.tacticalPolicy ?? activeTacticalPolicy;
  const exactPrimary = !!policy.exactPrimaryMovement && !!state.missions?.players && !!state.firstPlayer &&
    frame.movementSearch !== 'legacy' && frame.movementSearch !== 'rollout';
  const roughBefore = exactPrimary ? movementPrimaryForecast(frame, state, state, () => controls) : undefined;
  const capGuard = !exactPrimary && !!policy.lastVitalLinkCapGuard && reachesLastVitalLinkCap(frame, controls);
  const primaryBefore = roughBefore ? 0 : baseline(actor, home);
  const opponentBefore = roughBefore ? 0 : baseline(enemySeat(actor), hostileHome);
  const reconnaissance = state.missions?.players?.[actor]?.primary === 'Reconnaissance Sweep';
  const reconnaissanceQuarters = reconnaissance ? [...own].map(([id, group]) => [id, unitQuarter(group, false)] as const) : [];
  const quarterByUnit = actionableTacticalCards(state, actor).includes('engage-on-all-fronts')
    ? [...own].map(([id, group]) => [id, unitQuarter(group)] as const) : [];
  const phase = movementPhaseKey(state);
  const assignments = assignTactical(frame, own, defense?.guardian);
  const objectiveAssignments = new Map<string, number>();
  const claimed = new Set<number>();
  const bids = [...own].flatMap(([key, members]) => {
    if (key === defense?.guardian || rosterRoles(state).get(key)?.support || assignments.has(key) ||
        members.some(model => movementSpent(model, phase) > 0 || engaged(model, enemy))) return [];
    const speed = Math.min(...members.map(model => speedOf(model)));
    const oc = members.reduce((sum, model) => sum + (model.battleShocked ? 0 : model.oc), 0);
    if (speed <= 0 || oc <= 0) return [];
    return layout.objectives.flatMap((objective, index) => {
      if (index === home || controlled[index] === actor || !objectivePoint(objective)) return [];
      const gap = Math.min(...members.map(model => distanceToObjective(model, objective)));
      if (gap > speed * 2 + 3 || oc + controls[index].oc[actor] <= controls[index].oc[enemySeat(actor)]) return [];
      const role = rosterRoles(state).get(key);
      return [{ key, index, cost: gap / speed + (unitPoints(state, members[0]) ?? 125) / 250 +
        (role?.control ? -1.2 : role?.action ? -.8 : role?.melee ? .85 : 0) }];
    });
  }).sort((a, b) => a.cost - b.cost);
  for (const { key, index } of bids) {
    if (objectiveAssignments.has(key) || claimed.has(index)) continue;
    objectiveAssignments.set(key, index);
    claimed.add(index);
  }
  const needCentre = actionableTacticalCards(state, actor).includes('centre-ground');
  const forecastCentre = (frame.tacticalPolicy ?? activeTacticalPolicy).centreGroundReceipts && needCentre
    ? centreGroundForecast(state, actor) : undefined;
  const baselineCentre = forecastCentre?.();
  const lead = (state.scores?.[actor]?.primary ?? 0) - (state.scores?.[enemySeat(actor)]?.primary ?? 0);
  type Entry = { score: number; decision: Decision; view?: Snapshot; affected?: number[];
    primaryDelta: number; opponentDelta: number };
  const unscored = { primaryDelta: 0, opponentDelta: 0 };
  const plans: Entry[] = [];
  const rawOptions: Entry[] | undefined = auditMovement ? [] : undefined;
  let missionChoice: Entry | undefined;
  const missionGain = (entry: Entry) => entry.primaryDelta + .75 * entry.opponentDelta;
  const rivalGroups = unitsOf(enemy, enemySeat(actor));
  const rivals = [...rivalGroups.values()];
  const openingPressure = policy.prepareAttacks && state.round <= 2;
  const pressureWeight = (policy.attackPressure ?? 0) * (policy.prepareAttacks && !openingPressure ? .1 : 1);
  const rivalSeat = enemySeat(actor);
  const rivalRound = state.active === state.firstPlayer ? state.round : state.round + 1;
  const rivalCharge = { ...state, active: rivalSeat, round: rivalRound, phase: 3, pending: null };
  const openCharges = new Map([...rivalGroups].flatMap(([key, group]) => {
    if (rivalRound > 5 || declareChargeIssue(rivalCharge, rivalSeat, group)) return [];
    const afterAdvance = { ...rivalCharge, advances: { ...state.advances, [key]: { roll: 6, turn: rivalRound * 2 + rivalSeat } } };
    return [[key, !declareChargeIssue(afterAdvance, rivalSeat, group)] as const];
  }));
  const replies = state.round < 5 ? layout.objectives.map(objective => objectiveApproaches(state, objective, rivalGroups)) : [];
  const objectiveEnemies = new Map([...rivalGroups].filter(([key]) =>
    controls.some(goal => goal.contributing.some(id => id.startsWith(key + '-')))));
  const nextCommand = { ...state, phase: 0, round: state.round + 1 };
  for (const [key, members] of own) {
    if (arrivalBlocksMovement(state, key) || members.some(model => model.movementUsed?.phase === phase || engaged(model, enemy))) continue;
    const anchor = members[0];
    const role = rosterRoles(state).get(key);
    const arrival = state.arrivals?.[key];
    const delivered = arrival?.method === 'transport' && !arrival.rapid && !arrival.combat &&
      arrival.round === state.round && arrival.active === actor;
    const guarding = !!defense && (defense.guardian === key || !!role?.support);
    const assignment = guarding ? undefined : assignments.get(key);
    const nextBudget = Math.min(...members.map(model => speedOf(model)));
    const remaining = Math.min(...members.map(model => speedOf(model) + (advanceFor(state, model.id) ?? 0)));
    if (remaining < .1) continue;
    const purpose = state.singularPurpose?.[anchor.id];
    const marker = layout.objectives.map((objective, index) => {
      const point = objectivePoint(objective);
      const status = controls[index];
      const contribution = status.contributing.some(id => members.some(member => member.id === id));
      return { objective, point, contribution, score: point ? distance(anchor.position, point) -
        (objectiveAssignments.get(key) === index ? 10 : 0) +
        (claimed.has(index) && objectiveAssignments.get(key) !== index ? 7 : 0) -
        (purpose && 'objective' in purpose && purpose.objective === index ? 20 : 0) -
        (needCentre && objective.name.startsWith('Центральная') ? 8 : 0) +
        (status.controller === actor ? contribution ? 9 : 14 : status.controller === null ? 1 : 3) +
        (index === home && !guarding && role?.points !== undefined && role.points >= 140 ? 12 : 0) : Infinity };
    }).sort((a, b) => a.score - b.score)[0];
    if (!marker?.point) continue;
    const others = state.models?.filter(model => unitOf(model) !== key) ?? [];
    const ownBefore = objectiveControlForState({ ...state, models: members });
    const quarters = new Set(quarterByUnit.flatMap(([id, quarter]) => id !== key && quarter >= 0 ? [quarter] : []));
    const secondariesBefore = forecastTactical(state, actor, controlled, members, quarters, baselineCentre);
    const configured = members.map(model => boardModelProfile(state, model));
    const titanic = state.models?.filter(model => hasKeyword(model.keywords, 'TITANIC')) ?? [];
    // Model position is an input to rule modifiers. Cache by the exact pose
    // object, never by unit ID (lookahead can use a different pose).
    const routeTraits = new WeakMap<Positioned, {
      traversal: ReturnType<typeof unrestrictedModelMovement>; scuttling: boolean;
      bypass: NonNullable<Parameters<typeof traceTemporaryMovement>[5]>;
    }>();
    const illegalRoute = (model: Positioned, point: Point, angle: number, path: Point[] = []) => {
      let traits = routeTraits.get(model);
      if (!traits) {
        const traversal = unrestrictedModelMovement(state, model, 'move');
        const scuttling = canScuttle(state, model);
        const bypass = fliesForMove(state, model) ? 'flight' : scuttling ||
          (translocationShroud(state, model.id) ? 'horizontal' : terrainBypassMode(traversal));
        traits = { traversal, scuttling, bypass };
        routeTraits.set(model, traits);
      }
      const { traversal, scuttling, bypass } = traits;
      return validateTerrain(layout, { ...model, position: null }, point, angle, []).length > 0 ||
        traceTemporaryMovement(layout, model, point, angle, path, bypass).issues.length > 0 ||
        !!traversal?.titanicBlocks && crossesModels(model, point, angle, path, titanic) ||
        scuttling && !!scuttlingMoveIssue(model, point, angle, path, enemy);
    };
    const large = members.some(model => hasKeyword(model.keywords, 'VEHICLE', 'MONSTER'));
    const primaryAction = assignment && primaryActionMissions.has(assignment.card);
    const distantAction = primaryAction && distance(anchor.position, assignment.point) > remaining + assignment.range + 6;
    const guardedAdvance = !!policy.aggressiveTrade && state.round <= 2 && !guarding && (large || !!role?.melee);
    const staging = (!assignment || distantAction) && (!!role?.support || !guarding && (!!role?.melee || large));
    const nearestEnemy = [...enemy].sort((a, b) => distance(a.position, anchor.position) - distance(b.position, anchor.position))[0];
    const shelter = staging && nearestEnemy ? coverPositions(layout, nearestEnemy.position, radius(anchor) + .3) : [];
    const baselineThreat = staging || guardedAdvance ? evaluateRisk({ members }, others) : undefined;
    const baselineHidden = members.every(model => isHidden(state, model));
    const canPlanShock = state.round < 5 && objectiveEnemies.size > 0 &&
      configured.some(profile => !!profile && hasModelRule(profile, 'Neural Disruption'));
    const shockBefore = canPlanShock ? battleShockPlans(nextCommand, actor,
      neuralDisruptionTargets(nextCommand, actor, anchor.id).keys(), objectiveEnemies)[0]?.value ?? 0 : 0;
    const heavyShooter = members.length === 1 && (role?.points ?? 0) >= 125 &&
      !!configured[0]?.weapons?.some(weapon => (weapon.range ?? 0) >= 12 && weapon.strength >= 5);
    const hasAttackAssignment = !frame.attackUnits || frame.attackUnits.includes(key);
    const pressure = hasAttackAssignment && pressureWeight > 0 && !guarding && !role?.support && !role?.control && !role?.action
      ? pressureWeight : 0;
    const preparation = openingPressure && pressure > 0 && !assignment;
    const preparationRange = preparation ? Math.max(12, ...configured.slice(0, 4).flatMap(profile =>
      (profile?.weapons ?? []).map(weapon => weapon.range ?? 0))) : 0;
    const attackTargets = pressure ? rivals.filter(group => group.some(target =>
      baseDistance(anchor, target) <= remaining + Math.max(30, preparationRange + nextBudget))).sort((a, b) => {
        const value = (group: Unit) => removalValue(state, group) / (preparation ? 1 + distance(group[0].position, anchor.position) / 20 : 1);
        return value(b) - value(a);
      }).slice(0, 3) : [];
    const shootingBefore = attackTargets.length ? attackOpportunity(state, members, attackTargets).value : 0;
    const openingTarget = preparation && attackTargets[0] &&
      (role?.melee || configured.some(profile => profile?.weapons?.some(supportsAutomaticShooting))) ? attackTargets[0] : undefined;
    const openingFire = openingTarget ? attackOpportunity(state, members, [openingTarget]).value : 0;
    const firingBefore = heavyShooter ? firingOpportunity(state, anchor, rivals) : 0;
    const opposingGuns = heavyShooter || guardedAdvance ? enemy.filter(model => boardModelProfile(state, model)?.weapons?.some(weapon =>
      weapon.range !== null && weapon.strength >= 5))
      .sort((a, b) => distance(a.position, anchor.position) - distance(b.position, anchor.position)).slice(0, 3) : [];
    const guardedStaging = !!policy.openingCombinedFire && state.round <= 2 && !!role?.melee && !guarding;
    const replyFire = (targets: Unit, approach?: number, combine = false) => {
      if (!opposingGuns.length) return 0;
      const view = { ...state, models: [...others, ...targets] };
      const incoming = approach === undefined ? [] : replies[approach] ?? [];
      const damage = opposingGuns.map(gun => {
        const advancing = incoming.flatMap(reply => reply.projected.filter(model => model.id === gun.id &&
          !overlapsAt(model, model.position, model.angle ?? 0, targets) &&
          !enemyWithin(model, model.position, model.angle ?? 0, targets, 1))).slice(0, 2);
        return { key: unitOf(gun), wounds: Math.max(...[gun, ...advancing]
          .map(shooter => firingOpportunity(view, shooter, [targets]))) };
      });
      if (!combine) return Math.max(0, ...damage.map(entry => entry.wounds));
      // Mutually exclusive sample paths of one unit are not separate attacks.
      const byUnit = new Map<string,number>();
      for (const { key, wounds } of damage) byUnit.set(key, Math.max(wounds, byUnit.get(key) ?? 0));
      return [...byUnit.values()].sort((a,b) => b-a).slice(0,2).reduce((sum,wounds) => sum+wounds,0);
    };
    const exposureBefore = replyFire(members);
    const stagingDamageBefore = guardedStaging ? replyFire(members, undefined, true) : 0;
    const assaultUnit = !role?.control && (role?.melee || configured.some(profile => profile?.weapons?.some(weapon =>
      weapon.range === null && (weapon.strength >= 6 || meanCharacteristic(weapon.attacks) >= 4))) &&
      !configured.some(profile => profile?.weapons?.some(weapon => (weapon.range ?? 0) >= 24 && weapon.strength >= 6)));
    const offensive = !guarding && assaultUnit ? [...rivalGroups.values()].flatMap(group => {
      if (!group.some(target => members.some(piece => closeEnough(piece, target, remaining * 2 + maximumCharge)))) return [];
      const target = group.reduce((closest, model) => distance(model.position, anchor.position) <
        distance(closest.position, anchor.position) ? model : closest);
      const reach = Math.min(...members.flatMap(member => group.map(model => baseDistance(member, model))));
      if (reach > remaining * 2 + maximumCharge || !group.some(model => members.some(member => canFightAircraft(member, model)))) return [];
      const denies = layout.objectives.some(objective => group.some(model => onObjective(model, objective)));
      const fitsRole = role?.specialist === targetClass(group);
      const fraction = Math.min(1, meleePotential(state, members, group, canPlanAdrenal(state, members)) /
        group.reduce((sum, model) => sum + model.wounds, 0));
      const value = fraction * (pressure ? removalValue(state, group) : unitPoints(state, target) ?? 100);
      const chance = chargeChance(reach - remaining - 1);
      return [{ target, reach, value, priority: (chance + .3) *
        (value / 12 + Number(denies) * 4 + Number(fitsRole) * 2) - reach * .15 }];
    }).sort((a, b) => b.priority - a.priority)[0] : undefined;
    const assaultTarget = offensive?.target;
    const commit = !!offensive && (pressure && !primaryAction ? offensive.value >= 35 : offensive.value >= (delivered ? 25 : 50)) &&
      offensive.reach <= remaining + maximumCharge - 2 &&
      chargeChance(offensive.reach - remaining - 1) >= (delivered ? .27 : assignment ? .58 : pressure ? .2 : .27);
    const preferObjective = objectiveAssignments.has(key) && !commit;
    const focus = guarding && defense ? defense.point : (commit ? assaultTarget?.position : assignment?.point) ??
      (!preferObjective ? assaultTarget?.position : undefined) ?? openingTarget?.[0].position ?? marker.point;
    const originalValue = distance(anchor.position, focus);
    const leadDistance = role?.melee && role.points !== undefined ? Math.min(Infinity, ...[...own].flatMap(([id, group]) => {
      const ally = rosterRoles(state).get(id);
      const gap = distance(group[0].position, focus);
      return id !== key && ally?.trade && ally.points !== undefined && ally.points + 30 < role.points! &&
        gap < originalValue && distance(group[0].position, anchor.position) <= nextBudget * 2 ? [gap] : [];
    })) : Infinity;
    const meleeThreats = enemy.filter(model => openCharges.has(unitOf(model)) &&
        boardModelProfile(state, model)?.weapons?.some(weapon => weapon.range === null))
      .map(model => ({ model, range: radius(anchor) + radius(model) + speedOf(model) + 1,
        advance: openCharges.get(unitOf(model)) }));
    const threatAt = (point: Point) => Math.max(0, ...meleeThreats.map(({ model, range, advance }) => {
      const needed = distance(point, model.position) - range;
      return advance ? [1, 2, 3, 4, 5, 6].reduce((sum, dice) => sum + chargeChance(needed - dice), 0) / 6 :
        chargeChance(needed);
    }));
    const chargeEnvelope = (point: Point) => Math.min(Infinity, ...meleeThreats.map(({ model, range, advance }) =>
      distance(point, model.position) - range - 12 - (advance ? 6 : 0)));
    const threatBefore = threatAt(anchor.position);
    const transitObjectives = !guarding && !assignment ? layout.objectives.flatMap((objective, index) => {
      const point = objectivePoint(objective);
      if (index === home || !point) return [];
      const gap = Math.min(...members.map(model => distanceToObjective(model, objective)));
      return gap <= remaining * 3 ? [{ objective, point, gap,
        priority: objectiveAssignments.get(key) === index ? .75 : claimed.has(index) ? -.75 : 0 }] : [];
    }) : [];
    const actionNeedsNormalMove = primaryAction || assignment?.card === 'plunder';
    if (assignment && (!actionNeedsNormalMove || unitActionPermissions(state, key).advanced) && !advanceIssue(state, actor, anchor.id) &&
        originalValue - assignment.range > remaining && originalValue - assignment.range <= remaining + 4) {
      plans.push({ ...unscored, score: 13, decision: { ...describe({ type: 'rollAdvance', id: anchor.id },
        'Tactical · ' + assignment.card + ' · ' + anchor.unit + ' · нужен Advance'),
        ...(assignment.card === 'outflank' ? { tacticalAdvance: 'outflank' as const } : {}) } });
    }
    const chargeNow = enemy.some(model => baseDistance(anchor, model) <= nextBudget + 8);
    const projectedAdvance = { ...state, phase: 3, advances: { ...state.advances,
      [key]: { roll: 3, turn: state.round * 2 + actor } } };
    if (offensive && offensive.value >= (delivered ? 25 : 45) && !advanceIssue(state, actor, anchor.id) &&
        !declareChargeIssue(projectedAdvance, actor, members) &&
        !thrillSeekersTargetIssue(projectedAdvance, anchor, unitOf(offensive.target)) &&
        [1, 2, 3, 4, 5, 6].reduce((sum, roll) =>
          sum + chargeChance(offensive.reach - remaining - roll - 1), 0) / 6 -
          chargeChance(offensive.reach - remaining - 1) >= (delivered ? .1 : .18)) {
      const hops = sampleDestinations(anchor.position, remaining + 3, offensive.target.position, 5).slice(0, 5);
      if (hops.some(point => translation(members, point).every((move, index) => {
        const piece = members[index], angle = piece.angle ?? 0;
        return fitsBattlefield(piece, move.position, angle) && !overlapsAt(piece, move.position, angle, others) &&
          !engaged({ ...piece, position: move.position }, enemy) && !illegalRoute(piece, move.position, angle);
      }))) plans.push({ ...unscored, score: (delivered ? 16 : 8) + Math.min(8, offensive.value / 30), decision: describe({
        type: 'rollAdvance', id: anchor.id,
      }, 'Advance с последующим чарджем · ' + anchor.unit + ' → ' + offensive.target.unit) });
    }
    const protectedPush = members.some(model => hasKeyword(model.keywords, 'MONSTER') || canScuttle(state, model));
    if (members.some(model => canScuttle(state, model)) && !primaryAction &&
        !advanceIssue(state, actor, anchor.id) && canShootAfterRetreat(projectedAdvance, anchor)) {
      const lanes = sampleDestinations(anchor.position, remaining + 3, focus, 8).slice(0, 8);
      const attackLane = lanes.find(point => {
        if (distance(anchor.position, point) <= remaining || distance(point, focus) >= originalValue ||
            illegalRoute(anchor, point, anchor.angle ?? 0) ||
            overlapsAt(anchor, point, anchor.angle ?? 0, others) ||
            engaged({ ...anchor, position: point }, enemy)) return false;
        const next = { ...anchor, position: point };
        return firingOpportunity(state, next, rivals) > firingBefore + 2 ||
          !declareChargeIssue(projectedAdvance, actor, members) && enemy.some(target =>
            chargeChance(baseDistance(next, target) - 2) - chargeChance(baseDistance(anchor, target) - remaining - 2) >= .3);
      });
      if (attackLane) plans.push({ ...unscored, score: 16, decision: describe({ type: 'rollAdvance', id: anchor.id },
        'Advance · проход через террейн с выходом на стрельбу или чардж') });
    }
    if (staging && (!primaryAction || distantAction) && (role?.melee || protectedPush) &&
        !advanceIssue(state, actor, anchor.id) && (!chargeNow || protectedPush && !declareChargeIssue(projectedAdvance, actor, members)) &&
        (firingOpportunity(state, anchor, rivals) < 1.5 || protectedPush && canShootAfterRetreat(projectedAdvance, anchor))) {
      const covered = shelter.filter(point => distance(anchor.position, point) > remaining &&
        distance(anchor.position, point) <= remaining + 3.5 && originalValue - distance(point, focus) >= remaining * .6)
        .slice(0, 5).some(point => {
          const projected = translation(members, point).map((move, index) => ({ ...members[index], position: move.position }));
          if (projected.some((model, index) => !fitsBattlefield(model, model.position, model.angle ?? 0) ||
              overlapsAt(model, model.position, model.angle ?? 0, others) || engaged(model, enemy) ||
              illegalRoute(members[index], model.position, model.angle ?? 0))) return false;
          const risk = evaluateRisk({ members: projected }, others);
          const hidden = projected.filter(model => isHidden(state, model)).length;
          return !risk.direct && (hidden >= Math.ceil(projected.length / 2) || risk.afterMove <= Number(protectedPush)) &&
            threatAt(point) <= Math.max(.25, threatBefore);
        });
      if (covered) plans.push({ ...unscored, score: protectedPush ? 17 : 12, decision: describe({ type: 'rollAdvance', id: anchor.id },
        'Advance · безопасный переход между укрытиями · без текущей атаки или экшена') });
    }
    const deploymentExit = heavyShooter && firingBefore === 0;
    const shortSteps = members.length > 1 && !role?.action
      ? [Math.min(1.5, remaining - .05), Math.min(3, remaining - .05)].flatMap(step =>
        sampleDestinations(anchor.position, step, undefined, 24).slice(0, 24)) : [];
    const covering = useReply ? bosses.filter(boss => members.some(ally => bossOfDaHuntEscort(state, boss, ally))) : [];
    const supported = useReply && bosses.includes(anchor);
    const escortPeers = supported ? escorts : covering;
    const escortPivots = escortPeers.flatMap(peer => {
      // Target the safe side of the protective band, not the occupied base itself.
      return members.slice(0, 3).flatMap(member => {
        const dx = member.position.x - peer.position.x, dy = member.position.y - peer.position.y;
        const gap = Math.hypot(dx, dy);
        if (gap <= .1 || baseDistance(member, peer) <= 2.5 || baseDistance(member, peer) > remaining + 3) return [];
        const step = Math.min(remaining - .05, Math.max(.1, baseDistance(member, peer) - 2.65));
        return [{ x: anchor.position.x - dx * step / gap, y: anchor.position.y - dy * step / gap, z: anchor.position.z }];
      });
    });
    const originalEscortRisk = new Map(covering.map(boss => [boss.id, evaluateRisk({ members: [boss] },
      allModels.filter(model => model.id !== boss.id))]));
    const standard = [
      ...escortPivots,
      ...(originalValue < remaining && originalValue > .1 ? [{ ...focus, z: anchor.position.z }] : []),
      ...sampleDestinations(anchor.position, remaining - .05, focus),
      ...shortSteps,
      ...shelter.filter(point => distance(anchor.position, point) < remaining - .05),
      ...(large ? [{ ...anchor.position }] : []),
      ...(deploymentExit ? sampleDestinations(anchor.position, remaining - .001, undefined, 24) : []),
      ...layout.objectives.flatMap(goal => {
        const point = objectivePoint(goal);
        if (!point || distance(point, focus) < .5) return [];
        const gap = distance(anchor.position, point);
        if (gap < .1) return [];
        const t = Math.min(1, (remaining - .05) / gap);
        return [{ x: anchor.position.x + (point.x - anchor.position.x) * t,
          y: anchor.position.y + (point.y - anchor.position.y) * t, z: anchor.position.z }];
      }),
    ]
      .sort((a, b) => distance(a, focus) - Number(shelter.includes(a)) * 4 -
        (distance(b, focus) - Number(shelter.includes(b)) * 4));
    const search = frame.movementSearch ?? 'expanded';
    const rollout = search === 'rollout';
    const tacticalMovement = !!policy.tacticalMovement && search !== 'legacy' && !rollout;
    const reach = (point: Point) => {
      const t = Math.min(1, (remaining - .05) / Math.max(.05, distance(anchor.position, point)));
      return { x: anchor.position.x + (point.x - anchor.position.x) * t,
        y: anchor.position.y + (point.y - anchor.position.y) * t, z: anchor.position.z };
    };
    type Destination = { position: Point; intent: MovementIntent; goal?: Point; edge?: string };
    const alternate: Destination[] = [];
    const offer = (intent: MovementIntent, points: Point[], count = 1, project = true) =>
      alternate.push(...points.slice(0, search === 'probe' ? count * 2 : count)
        .map(goal => ({ position: project ? reach(goal) : goal, intent, goal: project ? goal : undefined })));
    if (search !== 'legacy') {
      offer('mission', bids.filter(bid => bid.key === key && !claimed.has(bid.index))
        .map(bid => objectivePoint(layout.objectives[bid.index])!), 2);
      if (!guarding && (role?.melee || heavyShooter)) {
        offer('attack', rivals.filter(group => !group.some(model => model.id === assaultTarget?.id))
          .sort((a, b) => baseDistance(anchor, a[0]) - baseDistance(anchor, b[0]))
          .map(group => group[0].position), 2);
      }
      offer('cover', shelter.filter(point => distance(anchor.position, point) < remaining - .05)
        .sort((a, b) => threatAt(a) - threatAt(b) || distance(a, focus) - distance(b, focus)), 2, false);
      if (guarding && defense && enemy.length) {
        const closest = [...enemy].sort((a, b) => distance(a.position, defense.point) - distance(b.position, defense.point))[0];
        const gap = Math.max(1, distance(closest.position, defense.point));
        offer('screen', [{ ...defense.point, x: defense.point.x + (closest.position.x - defense.point.x) * 3 / gap,
          y: defense.point.y + (closest.position.y - defense.point.y) * 3 / gap }]);
      }
      if (!guarding && (role?.melee || role?.control)) {
        const partner = [...own].find(([id, group]) => id !== key && assignments.has(id) &&
          distance(group[0].position, anchor.position) <= nextBudget * 2);
        const goal = partner && assignments.get(partner[0])?.point;
        if (goal) {
          const dx = goal.x - anchor.position.x, dy = goal.y - anchor.position.y;
          const length = Math.max(1, Math.hypot(dx, dy));
          offer('support', [-1, 1].map(side => ({ ...goal, x: goal.x - side * dy * 5 / length,
            y: goal.y + side * dx * 5 / length })), 2);
        }
      }
    }
    const edgeEntries: Destination[] = [];
    if (policy.objectiveEdgeEntries && (!policy.objectiveEdgeTimingGate || exactPrimary) && search !== 'legacy' && !rollout && members.length === 1 &&
        !anchor.battleShocked && anchor.oc > 0) {
      // The area boundary can be reachable where moving towards the marker
      // centre hits a wall. Leave formations and rotations to the normal
      // search. Geometry and legality are still checked by the common path.
      const goal = layout.objectives.find((objective, index) => {
        const gap = distanceToObjective(anchor, objective);
        return controlled[index] !== actor && !state.objectiveState?.[index]?.override &&
          objectiveAreas(objective).length && !onObjective(anchor, objective) && gap <= .75 &&
          anchor.oc + controls[index].oc[actor] > controls[index].oc[rivalSeat];
      });
      if (goal) {
        const near = [.05, .12, .25, .5, .85].filter(step => step < remaining).flatMap(step =>
          sampleDestinations(anchor.position, step, undefined, 24).slice(0, 24));
        edgeEntries.push(...near.filter(position => onObjective({ ...anchor, position }, goal))
          .slice(0, 12).map(position => ({ position, intent: 'mission' as const, edge: goal.name })));
      }
    }
    if (edgeAudit) edgeAudit.offered += edgeEntries.length;
    const destinations = [...edgeEntries, ...standard.flatMap<Destination>((position, index) => [
      { position, intent: 'position' as const }, ...alternate.slice(index * 2, index * 2 + 2),
    ])];
    const options: typeof plans = [];
    const scoredPositions = new Set<Point>();
    const scoredAlternates = new Set<Point>();
    const scoredEdges = new Set<Point>();
    const turns = members.some(model => model.shape !== 'round') ? rollout ? [0, 90, 30, -30] : [0, 90, 30, -30, 60, -60] : [0];
    const spread = (group: Unit) => Math.max(...group.map(model => distance(model.position, group[0].position)));
    const initialSpread = spread(members);
    const canCompress = members.length >= 3 && initialSpread > Math.sqrt(members.length) * 1.2;
    let scans = 0;
    for (const { position, intent, goal, edge, turn, pack } of destinations.flatMap(destination => [
      ...(destination.edge ? [0] : turns).map(turn => ({ ...destination, turn, pack: false })),
      ...(canCompress ? [{ ...destination, turn: 0, pack: true }] : []),
    ])) {
      const positionLimit = search === 'probe' ? 30 : rollout ? (deploymentExit ? 6 : 4) : deploymentExit ? 18 : 12;
      // Do not let extra mission/cover/support samples exhaust the ordinary
      // routes' budget. The finite alternate list still caps the extra work.
      const seen = edge ? scoredEdges : tacticalMovement && search === 'expanded' && intent !== 'position' ? scoredAlternates : scoredPositions;
      const limit = edge ? 2 : seen === scoredAlternates ? 4 : positionLimit;
      if (seen.size >= limit && !seen.has(position)) {
        if (seen === scoredAlternates || seen === scoredEdges) continue;
        break;
      }
      if (edge && edgeAudit) edgeAudit.scanned++;
      const x = position.x - anchor.position.x, y = position.y - anchor.position.y;
      const packed = pack ? gridPositions(members, position, Math.ceil(Math.sqrt(members.length))) : undefined;
      const translated = members.map((model, index) => ({ ...model,
        angle: model.shape === 'round' ? model.angle : ((model.angle ?? 0) + turn + 360) % 360,
        position: packed?.[index] ?? { ...model.position, x: model.position.x + x, y: model.position.y + y } }));
      if (pack && translated.some((model, index) => distance(members[index].position, model.position) > remaining)) continue;
      if (!turn && !pack && distance(anchor.position, position) < .03) continue;
      if (translated.some(model => !fitsBattlefield(model, model.position, model.angle ?? 0) ||
          overlapsAt(model, model.position, model.angle ?? 0, others) || engaged(model, enemy) ||
          advanceFor(state, model.id) && bioMinefieldBlocksAdvance(state, model))) continue;
      if ((turn || pack) && members.length > 1 &&
          (translated.some(model => overlapsAt(model, model.position, model.angle ?? 0, translated)) ||
            coherenceViolations(translated).size)) continue;
      const clear = (bend?: Point) => members.every((model, index) => {
        const path = bend ? [{ ...model.position, x: model.position.x + bend.x - anchor.position.x,
          y: model.position.y + bend.y - anchor.position.y }] : [];
        const destination = translated[index];
        return !illegalRoute(model, destination.position, destination.angle ?? 0, path) &&
          !normalMoveCrossesEnemy(state, model, destination.position, destination.angle ?? 0, path);
      });
      let waypoints: Point[] | undefined;
      if (!clear()) {
        if (frame.profile !== 'territory' || pack) continue;
        const line = distance(anchor.position, position);
        if (line < .5 || line > remaining - .5) continue;
        const middle = { ...anchor.position, x: anchor.position.x + x / 2, y: anchor.position.y + y / 2 };
        const bend = [-1.5, 1.5].map(offset => ({ ...middle, x: middle.x - y * offset / line, y: middle.y + x * offset / line }))
          .find(point => distance(anchor.position, point) + distance(point, position) <= remaining - .05 && clear(point));
        if (!bend) continue;
        waypoints = [bend];
      }
      if (edge && edgeAudit) edgeAudit.geometryPass++;
      const projected = objectiveControlForState({ ...state, models: translated });
      const view = roughBefore ? { ...state, models: [...others, ...translated] } : undefined;
      const control = projected.map((status, index): Controller => {
        const margin = controls[index].oc[actor] - controls[index].oc[enemySeat(actor)] +
          status.oc[actor] - ownBefore[index].oc[actor];
        const fixed = state.objectiveState?.[index];
        const controller = fixed?.override ? fixed.override.controller :
          margin > 0 ? actor : margin < 0 ? enemySeat(actor) : fixed?.secured ?? null;
        return controller;
      });
      const canAct = translated.every(eligibleForMission) && !advanceFor(state, anchor.id);
      const actionable = control.filter((owner, index) => index !== home && owner === actor &&
        ((canAct && projected[index].contributing.length) ||
          controls[index].contributing.some(id => id.startsWith(actor + '-') && !id.startsWith(key + '-')))).length;
      const opponentActions = control.filter((owner, index) => index !== hostileHome && owner === enemySeat(actor) &&
        controls[index].contributing.some(id => id.startsWith(enemySeat(actor) + '-'))).length;
      const roughControl = view && controls.map((entry, index) => ({
        ...entry, controller: control[index],
        contributing: [...entry.contributing.filter(id => !id.startsWith(key + '-')), ...projected[index].contributing],
      }));
      const rough = view && roughControl ? movementPrimaryForecast(frame, view, view, () => roughControl) : undefined;
      let primaryDelta = rough && roughBefore ? rough.now - roughBefore.now + .6 * (rough.hold - roughBefore.hold) :
        forecastPrimary(state, actor, control, actionable) - primaryBefore;
      if (capGuard && primaryDelta !== 0 && reachesLastVitalLinkCap(frame,
        controls.map((entry, index) => ({ ...entry, controller: control[index] })))) primaryDelta = 0;
      if (!rough && reconnaissance) {
        const occupied = new Set(reconnaissanceQuarters.filter(([id, quarter]) => id !== key && quarter >= 0).map(([, quarter]) => quarter));
        const before = unitQuarter(members, false), after = unitQuarter(translated, false);
        const count = (quarter: number) => occupied.size + Number(quarter >= 0 && !occupied.has(quarter));
        const estimate = (quarters: number) => quarters >= 3 ? (quarters - 2) * 3 : quarters * .75;
        primaryDelta += estimate(count(after)) - estimate(count(before));
      }
      const opponentDelta = rough && roughBefore ? rough.denial - roughBefore.denial :
        opponentBefore - forecastPrimary(state, rivalSeat, control, opponentActions);
      // An edge touch commits a real model, even if it barely moves. The
      // timing-gated variant needs a scoring difference before the opponent
      // can respond, not merely a forecast for the following own turn.
      if (edge && policy.objectiveEdgeTimingGate &&
          (!rough || !roughBefore || rough.now - roughBefore.now + opponentDelta <= 0)) continue;
      const useCentre = forecastCentre?.(translated);
      const secondaryDelta = forecastTactical(state, actor, control, translated, quarters, useCentre) - secondariesBefore;
      if (staging && ++scans > (search === 'probe' ? 75 : rollout ? (large ? 16 : 9) : large ? 45 : 22)) break;
      const screenBody = policy.aowPositioning && (role?.action || role?.trade) && !guarding;
      const exposed = staging || guardedAdvance || screenBody ? evaluateRisk({ members: translated }, others) : undefined;
      const exposureCost = (risk: typeof exposed) => (risk?.direct ?? 0) * (large ? 10 : 6) +
        (risk?.afterMove ?? 0) * (large ? 5 : 3);
      const harm = exposureCost(exposed);
      const sheltered = staging && harm === 0;
      const hiddenNow = translated.every(model => isHidden(state, model));
      const focusProgress = originalValue - distance(translated[0].position, focus);
      const transit = transitObjectives.map(goal => ({ ...goal,
        progress: goal.gap - Math.min(...translated.map(model => distanceToObjective(model, goal.objective))),
      })).sort((a, b) => b.progress + b.priority - a.progress - a.priority)[0];
      const objectiveProgress = transit?.progress ?? -Infinity;
      const usingObjective = objectiveProgress > focusProgress && objectiveProgress > 0;
      const transitGoal = goal ?? (usingObjective && transit ? transit.point : focus);
      const goalProgress = Math.max(focusProgress, objectiveProgress);
      const threat = threatAt(translated[0].position) - threatBefore;
      const controlExposure = role?.control ? Math.max(0, ...enemy.map(model =>
        1 - Math.min(1, Math.max(0, baseDistance(translated[0], model) - speedOf(model) - 8) / 8))) : 0;
      const nextGap = distance(translated[0].position, transitGoal);
      const responseObjective = layout.objectives.findIndex(goal => goal === (usingObjective ? transit?.objective : marker.objective));
      const exposure = heavyShooter && (tacticalMovement ? rivalRound <= 5 : state.round < 5) ?
        Math.max(0, replyFire(translated, responseObjective) - exposureBefore) : 0;
      const safePreparation = preparation && openingTarget && (sheltered || hiddenNow && harm <= 1);
      const lookAhead = state.round < 5 && !guarding && nextGap > 2 && nextBudget > 0 &&
        ((goal ? distance(anchor.position, goal) - nextGap : goalProgress) > .2 || heavyShooter) &&
        nextGap <= Math.max(nextBudget * 2 + 3, safePreparation ? nextBudget + preparationRange : 0);
      let preparedAttack = 0;
      const nextValue = lookAhead ? Math.max(0, ...[0, Math.PI / 4, -Math.PI / 4].map(offset => {
        const angle = Math.atan2(transitGoal.y - position.y, transitGoal.x - position.x) + offset;
        const length = Math.min(nextBudget, nextGap - 1);
        const dx = Math.cos(angle) * length, dy = Math.sin(angle) * length;
        const next = translated.map(model => ({ ...model,
          position: { ...model.position, x: model.position.x + dx, y: model.position.y + dy },
        }));
        const feasible = next.every((model, index) => {
          const point = model.position;
          return fitsBattlefield(model, point, model.angle ?? 0) && !overlapsAt(model, point, model.angle ?? 0, others) &&
            !engaged(model, enemy) && (safePreparation ? !illegalRoute(translated[index], point, model.angle ?? 0) &&
              !normalMoveCrossesEnemy(state, translated[index], point, model.angle ?? 0, []) :
              !validateTerrain(layout, translated[index], point, model.angle ?? 0, []).length);
        });
        if (!feasible) return 0;
        if (safePreparation && openingTarget) {
          const shot = attackOpportunity(state, next, [openingTarget]).value - openingFire;
          const melee = role?.melee ? (chargeChance(Math.min(...next.flatMap(model => openingTarget.map(target =>
            baseDistance(model, target)))) - 1) - chargeChance(Math.min(...members.flatMap(model => openingTarget.map(target =>
            baseDistance(model, target)))) - 1)) * Math.min(1, meleePotential(state, next, openingTarget) /
              openingTarget.reduce((sum, model) => sum + model.wounds, 0)) * removalValue(state, openingTarget) : 0;
          preparedAttack = Math.max(preparedAttack, melee, shot);
        }
        const progress = nextGap - distance(next[0].position, transitGoal);
        const nextControl = objectiveControlForState({ ...state, models: next });
        const gains = nextControl.reduce((sum, goal, index) => {
          const winning = controlled[index] !== actor &&
          goal.oc[actor] + controls[index].oc[actor] - ownBefore[index].oc[actor] > controls[index].oc[enemySeat(actor)] &&
          !state.objectiveState?.[index]?.override &&
          (!claimed.has(index) || objectiveAssignments.get(key) === index);
          if (!winning) return sum;
          const marginal = goal.oc[actor] + controls[index].oc[actor] - ownBefore[index].oc[actor] - controls[index].oc[enemySeat(actor)];
          const contested = replies[index]?.some(reply => reply.oc >= marginal && reply.projected.every(model =>
            !overlapsAt(model, model.position, model.angle ?? 0, translated) &&
            !enemyWithin(model, model.position, model.angle ?? 0, translated, 1)));
          return sum + (contested ? .25 : 1);
        }, 0);
        const futureFire = heavyShooter ? Math.max(0, firingOpportunity(state, next[0], rivals) - firingBefore) : 0;
        return Math.max(0, progress) / nextBudget + gains * 1.5 + Math.min(3, futureFire * .5) -
          Math.max(0, threatAt(next[0].position) - threatBefore);
      })) : 0;
      const followUp = (goalProgress > .2 && !guarding && (assaultTarget || nextGap <= remaining * 2) ? 1.5 : 0) +
        nextValue * .8 - Math.min(2, exposure / Math.max(1, anchor.wounds) * 4);
      const screen = defense?.screenDelta(key, members, translated) ?? 0;
      const reachedFormation = assignment?.reached?.(translated);
      const missionProgress = assignment?.reached && assignment ?
        Math.min(...members.map(model => distance(model.position, assignment.point))) -
          Math.min(...translated.map(model => distance(model.position, assignment.point))) : goalProgress;
      const tacticalValue = assignment && (assignment.card !== 'plunder' || reachedFormation && canAct) ? Math.max(0, missionProgress) * .6 +
        Number(reachedFormation ?? distance(translated[0].position, focus) <= assignment.range) * 6 : 0;
      const chargeTargets = assaultTarget && rivalGroups.get(unitOf(assaultTarget));
      const chargePosition = chargeTargets && offensive ? (chargeChance(Math.min(...translated.flatMap(model =>
        chargeTargets.map(target => baseDistance(model, target)))) - 1) -
        chargeChance(offensive.reach - 1)) * (commit ? 5 + Math.min(10, offensive.value / 20) : 4) : 0;
      const fireGain = heavyShooter ? firingOpportunity(state, translated[0], rivals) - firingBefore : 0;
      let futureAbility = 0;
      if (canPlanShock) {
        const forecast = { ...nextCommand, models: [...others, ...translated] };
        const targets = neuralDisruptionTargets(forecast, actor, anchor.id).keys();
        futureAbility = Math.max(-3, Math.min(3,
          (battleShockPlans(forecast, actor, targets, objectiveEnemies)[0]?.value ?? 0) - shockBefore));
      }
      const protectedAction = role?.action && !assignment && primaryDelta <= 0 && secondaryDelta <= 0 && opponentDelta <= 0;
      const abandonedHome = controlled[home] === actor && control[home] !== actor && state.objectiveState?.[home]?.secured !== actor;
      const homePriority = defense ? defense.value.primary + defense.value.tactical +
        (defense.pressure ? defense.value.denial + 1.5 : 0) : 0;
      const hold = guarding && home >= 0 && projected[home].oc[actor] > 0;
      const heldBefore = guarding && home >= 0 && ownBefore[home].oc[actor] > 0;
      const practicalGuard = hold && !heldBefore ? 4 + homePriority : heldBefore && !hold ? -4 - homePriority : 0;
      const immediate = primaryDelta + secondaryDelta + opponentDelta + Math.max(0, fireGain) * .5 +
        Math.max(0, chargePosition);
      if (role?.support && heldBefore && !hold && screen <= 0 && immediate < 3) continue;
      const coverValue = staging ? (exposureCost(baselineThreat) - harm) * .65 -
        harm / (2 + Math.max(0, immediate)) -
        Number(chargeEnvelope(position) < 0 && chargeEnvelope(anchor.position) >= 0 && immediate < 2) * 1.5 : 0;
      const concealment = Number(hiddenNow && !baselineHidden) * 8 -
        Number(!hiddenNow && baselineHidden && immediate < 3) * 10;
      const territory = !guarding ? layout.objectives.reduce((sum, objective, i) => {
        if (i === home || controls[i].controller === actor) return sum;
        const before = Math.min(...members.map(model => distanceToObjective(model, objective)));
        const after = Math.min(...translated.map(model => distanceToObjective(model, objective)));
        return sum + Math.max(-1, Math.min(1.5, (before - after) / Math.max(2, nextBudget * .6))) *
          (after <= nextBudget + 2 ? 1 : .35);
      }, 0) : 0;
      const actionPosition = primaryAction && canAct && assignment &&
        (reachedFormation ?? distance(position, assignment.point) <= assignment.range) ? assignment.card === 'Vital Link' ? 3.5 : 7 : 0;
      const prematureExposure = harm > 0 && immediate < 2 && Number.isFinite(leadDistance) ?
        Math.min(3, Math.max(0, leadDistance - distance(position, focus))) : 0;
      const packing = pack ? Math.max(0, initialSpread - spread(translated)) * .6 : 0;
      const shot = attackTargets.length ? attackOpportunity(state, translated, attackTargets) : undefined;
      const shootingGain = (shot?.value ?? 0) - shootingBefore;
      const chargeGain = pressure && chargeTargets && offensive ? (chargeChance(Math.min(...translated.flatMap(model =>
        chargeTargets.map(target => baseDistance(model, target)))) - 1) - chargeChance(offensive.reach - 1)) * offensive.value : 0;
      if (guardedAdvance && harm > exposureCost(baselineThreat)) {
        const hp = Math.max(1, members.reduce((sum, model) => sum + model.wounds, 0));
        const response = replyFire(translated, responseObjective) / hp;
        const chargeTrade = chargeTargets && offensive ? offensive.value * chargeChance(Math.min(...translated.flatMap(model =>
          chargeTargets.map(target => baseDistance(model, target)))) - 1) : 0;
        if (prematureAggression(harm, exposureCost(baselineThreat), response,
          Math.max(shot?.value ?? 0, chargeTrade), unitPoints(state, anchor) ?? 100)) continue;
      }
      const pressureScore = pressure * Math.max(0, Math.max(shootingGain, chargeGain, preparedAttack * .65) -
        (policy.prepareAttacks ? Math.max(0, harm - exposureCost(baselineThreat)) * 2 : 0) -
        (unitPoints(state, anchor) ?? 100) * Math.min(.9, exposure / Math.max(1, members.reduce((sum, model) => sum + model.wounds, 0)))) / 10;
      let escortValue = 0;
      if (escortPeers.length) {
        const addedBoard = { ...state, models: [...others, ...translated] };
        for (const boss of supported ? [translated[0]] : covering) {
          const original = supported ? anchor : boss;
          const oldProtection = loneOperativeDistance(state, [original]);
          const newProtection = loneOperativeDistance(addedBoard, [boss]);
          if (oldProtection === newProtection) continue;
          const afterRisk = supported ? exposed ?? evaluateRisk({ members: [boss] }, others)
            : evaluateRisk({ members: [boss] }, addedBoard.models.filter(model => model.id !== boss.id));
          // When the boss itself moves, remove the protection at the same destination to isolate synergy
          // from the value of ordinary terrain concealment already used by the movement evaluator.
          const noEscort = supported ? evaluateRisk({ members: [boss] }, others.filter(model =>
            !bossOfDaHuntEscort(addedBoard, boss, model))) : undefined;
          const oldRisk = supported ? baselineThreat ?? evaluateRisk({ members: [original] }, others) : originalEscortRisk.get(boss.id)!;
          const change = (before: typeof oldRisk, after: typeof oldRisk) =>
            3 * (before.direct - after.direct) + 1.25 * (before.afterMove - after.afterMove);
          escortValue += newProtection && noEscort ? Math.max(0, change(noEscort, afterRisk)) * .5 : change(oldRisk, afterRisk);
        }
      }
      const features: MovementFeatures = {
        mission: primaryDelta * 2 + secondaryDelta * 2 + opponentDelta * (lead < -4 ? 2.4 : 1.6),
        concealment,
        safety: coverValue + Math.max(-8, Math.min(8, escortValue)) - prematureExposure - threat * (unitPoints(state, anchor) ?? 140) / 50 - controlExposure * 9,
        territory: territory * (sheltered || hiddenNow ? 2.4 : 1.25) + screen * (guarding ? 18 : 7),
        role: tacticalValue * .4 + actionPosition + chargePosition * (role?.trade ? 1.35 : role?.action ? .45 : 1),
        nextTurn: followUp + futureAbility * .6,
      };
      // A firing lane isn't a free gain if opening it also gives an enemy gun a shot.
      // Use the same scale as fireGain. Immediate mission gains remain separately valued.
      const stagedHP = guardedStaging ? Math.max(1, members.reduce((sum, model) => sum + model.wounds, 0)) : 1;
      const combinedRisk = guardedStaging && opposingGuns.length
        ? Math.max(0, Math.min(stagedHP, replyFire(translated, responseObjective, true)) -
          Math.min(stagedHP, stagingDamageBefore)) / stagedHP : 0;
      // Penalize a preparation that hands the enemy a combined attack. An
      // immediate charge, shot or scoring swing can still justify exposure.
      const preparationRisk = 16 * combinedRisk * Math.max(.4, 1 - Math.max(immediate,
        Math.max(0, chargeGain) / 8) / 8);
      const replyCost = (tacticalMovement ? 2.4 * exposure : 0) + preparationRisk;
      const unsupportedScreenCost = screenBody && immediate < 2 && fireGain < 2 && exposed && exposed.direct > 0
        ? Math.min(4, harm * .25) : 0;
      const fixed = -
        Number(abandonedHome) * homePriority * 1.75 + practicalGuard +
        goalProgress * (guarding && heldBefore && hold ? 0 : protectedAction ? .3 : .75) +
        (deploymentExit ? Math.max(0, goalProgress - .5) * .85 : 0) +
        fireGain * 2.4 - replyCost - unsupportedScreenCost + packing + pressureScore +
        (sheltered && goalProgress > .2 ? Math.min(remaining, goalProgress) * .55 : 0) -
        Number(protectedAction && !guarding) * 2.75 - Number(!!turn) * .04;
      const score = scoreMovement(fixed, features, (frame.tacticalPolicy ?? activeTacticalPolicy).movementWeights);
      if (edge && edgeAudit) {
        if (score > .2) edgeAudit.positive++;
        if (edgeAudit.scores.length < 24) edgeAudit.scores.push({ unit: key, marker: edge, score, primaryDelta });
      }
      if (score > .2) {
        seen.add(position);
        const action: Action = stasisMovementOption(state, actor, anchor.id) ? { type: 'declareStasisMovement', id: anchor.id } :
          turn || pack ? { type: 'reformUnit', id: anchor.id, moves: translated.map((model, index) => ({
            id: model.id, position: model.position, angle: model.angle, waypoints: waypoints?.map(point => ({
              ...members[index].position, x: members[index].position.x + point.x - anchor.position.x,
              y: members[index].position.y + point.y - anchor.position.y,
            })),
          })) } : { type: 'moveUnit', id: anchor.id, position, waypoints };
        const preparedTarget = preparedAttack > 0 && openingTarget ? unitOf(openingTarget[0]) : undefined;
        const shootingTarget = pressureScore > 0 && shootingGain > Math.max(0, chargeGain) ? shot?.target : undefined;
        const targetUnit = preparedTarget ?? shootingTarget ?? (assaultTarget && !guarding && !preferObjective && !usingObjective && (!assignment || commit)
          ? unitOf(assaultTarget) : undefined);
        const affected = policy.objectiveHoldReply && view ? projected.flatMap((entry, index) =>
          entry.contributing.length || ownBefore[index].contributing.length ? [index] : []) : undefined;
        options.push({ score, view, affected, primaryDelta, opponentDelta,
          decision: { movement: { fixed, features, score, intent: preparedTarget || shootingTarget ? 'attack' : intent,
          targetUnit, attackSetup: preparedTarget ? preparedAttack : undefined,
          ...(escortValue ? { escortValue } : {}),
          ...(tacticalMovement ? { replyExposure: exposure } : {}) }, ...describe(action, (edge ? 'Удержание · ' + anchor.unit + ' · ' + edge : guarding ? 'Гарнизон · ' + anchor.unit +
          ' · домашняя цель: ' + (defense.value.primary + defense.value.tactical).toFixed(0) + ' VP' :
          assignment && !commit && (assignment.card !== 'plunder' || reachedFormation && canAct) ?
            'Tactical · ' + assignment.card + ' · ' + anchor.unit :
          assaultTarget && !preferObjective && !usingObjective ? 'Подготовить чардж · ' + anchor.unit + ' → ' + assaultTarget.unit :
          'Позиция · ' + anchor.unit + ' · ' + (usingObjective && transit ? transit.objective.name : marker.objective.name)) +
          ` · оценка ΔVP: первичная ${primaryDelta.toFixed(1)}, Tactical ${secondaryDelta.toFixed(1)}, отнять у соперника ${opponentDelta.toFixed(1)}` +
          (edge ? ' · короткий заход с края цели' : '') + (turn ? ' · повернуть основания на ' + turn + '°' : '') +
          (pack ? ' · плотный строй' : '') +
          (sheltered ? (hiddenNow ? ' · Hidden и вне ответного огня' : ' · вне проверенных линий огня') : '') +
          (fireGain > 0 ? ' · выход на линию огня +' + fireGain.toFixed(1) : '') +
          (pressureScore > 0 ? ' · ожидаемый выигрыш атаки после ответного огня +' + pressureScore.toFixed(1) : '') +
          (preparedAttack > 0 && openingTarget ? ' · подготовка атаки на следующий ход: ' + openingTarget[0].unit : '') +
          (nextValue > 0 ? ' · следующий ход: ' + nextValue.toFixed(1) : '') +
          (exposure > 0 ? ' · риск ответного огня +' + exposure.toFixed(1) : '') +
          (futureAbility > 0 ? ' · следующий ход: эффект способности на контроль +' + futureAbility.toFixed(1) : '') +
          (screen > .01 ? ' · прикрытие от высадки +' + Math.round(screen * 100) + ' п.п.' : '') +
          (roleLabel(role) ? ' · роль: ' + roleLabel(role) : '')) } });
      }
    }
    options.sort((a, b) => b.score - a.score);
    rawOptions?.push(...options);
    if (exactPrimary && policy.reserveMissionMoveSlot) for (const option of options) {
      if (missionGain(option) < 1 || option.decision.action.type !== 'moveUnit' && option.decision.action.type !== 'reformUnit') continue;
      if (!missionChoice || missionGain(option) > missionGain(missionChoice)) missionChoice = option;
    }
    if (search === 'legacy') plans.push(...options.slice(0, 4));
    else {
      const distinct = new Map<MovementIntent | undefined, typeof options[number]>();
      for (const option of options) {
        const intent = option.decision.movement?.intent;
        if (!distinct.has(intent)) distinct.set(intent, option);
      }
      const preferred = options.slice(0, search === 'probe' ? 8 : 3);
      // The first three options can be variations of the same firing lane. Retain
      // one useful, meaningfully different landing for the live response checks.
      const lead = preferred[0]?.decision;
      const leadMove = lead?.movement;
      const leadPoint = lead?.action.type === 'moveUnit' ? lead.action.position : undefined;
      const alternative = tacticalMovement && leadMove && leadPoint
        ? options.find(option => {
          const { action, movement } = option.decision;
          if (preferred.includes(option) || action.type !== 'moveUnit' || !movement) return false;
          if (movement.features.mission < leadMove.features.mission - .05) return false;
          return (movement.replyExposure ?? 0) + 2 <= (leadMove.replyExposure ?? 0) ||
            movement.features.territory >= leadMove.features.territory + .5 &&
            preferred.every(({ decision }) => decision.action.type !== 'moveUnit' ||
              distance(decision.action.position, action.position) >= 1.5);
        }) : undefined;
      plans.push(...new Set([...preferred, ...distinct.values(), ...(alternative ? [alternative] : [])]));
    }
  }
  plans.sort((a, b) => b.score - a.score);
  if (exactPrimary && plans.length) {
    const checked = plans.slice(0, 8);
    if (missionChoice && checked.length === 8 && !checked.includes(missionChoice) &&
        missionGain(missionChoice) > Math.max(...checked.map(missionGain)) + .05) {
      // Preserve one meaningfully better mission route for exact evaluation.
      // This replaces a slot; it neither expands the live budget nor forces the move.
      if (!plans.includes(missionChoice)) plans.push(missionChoice);
      checked[7] = missionChoice;
    }
    const generatedMs = auditMovement ? performance.now() - started : 0;
    let exactMs = 0, replyMs = 0;
    const raw = rawOptions?.sort((a, b) => b.score - a.score);
    const ranks = auditMovement ? new Map(plans.map((plan, index) => [plan, index + 1])) : undefined;
    const corrected = auditMovement ? new Map<Entry, MovementAudit['rows'][number]>() : undefined;
    const rows: MovementAudit['rows'] = [];
    const examined = raw ?? checked;
    const scoreAtStart = auditMovement ? new Map(examined.map(plan => [plan, plan.score])) : undefined;
    const before = movementPrimaryForecast(frame, state);
    const affected = [...new Set(examined.flatMap(plan => plan.affected ?? []))];
    const baselineRiskByObjective = new Map(affected.map(index =>
      [index, movementHoldRisk(frame, state, controls, [index], before.hold)]));
    let polygonBudget = policy.polygonReplyProbe ? 1 : 0;
    let polygonReply: MovementAudit['polygonReply'];
    for (const [index, plan] of examined.entries()) {
      const startExact = auditMovement ? performance.now() : 0;
      if (!plan.view || !plan.decision.movement) continue;
      // Only the shortlist needs full-board, phase-specific OC (auras, timed
      // modifiers, etc.). The cheap candidate pass above proposes positions.
      const current = movementPrimaryForecast(frame, plan.view);
      const primary = current.now - before.now + .6 * (current.hold - before.hold);
      const denial = current.denial - before.denial;
      const startReply = auditMovement ? performance.now() : 0;
      const afterControl = current.hold && plan.affected?.length ? effectiveControl(plan.view) : undefined;
      let risk = afterControl
        ? movementHoldRisk(frame, plan.view, afterControl, plan.affected, current.hold) : 0;
      let baselineRisk = Math.max(0, ...(plan.affected ?? []).map(index => baselineRiskByObjective.get(index) ?? 0));
      if (polygonBudget && !risk && current.hold >= 5 && afterControl && checked.includes(plan)) {
        const marker = plan.affected?.find(i => afterControl[i]?.controller === actor &&
          layout.objectives[i] && objectiveAreas(layout.objectives[i]).length > 0 &&
          (controls[i]?.controller !== actor || controls[i].oc[actor] > afterControl[i].oc[actor]) &&
          new Set(afterControl[i].contributing.filter(id=>id.startsWith(actor + '-')).map(id=>id.split('-').slice(0,2).join('-'))).size === 1);
        if (marker !== undefined) {
          polygonBudget--;
          const startPolygon = auditMovement ? performance.now() : 0;
          const oldRisk = risk;
          risk = movementHoldRisk(frame, plan.view, afterControl, [marker], current.hold, true);
          baselineRisk = Math.max(baselineRisk, movementHoldRisk(frame, state, controls, [marker], before.hold, true));
          if (auditMovement) polygonReply = { marker, oldRisk, newRisk: risk, baseRisk: baselineRisk, ms: performance.now() - startPolygon };
        }
      }
      const adjustment = Math.max(-3, Math.min(3, .6 * (baselineRisk - risk)));
      const movement = plan.decision.movement;
      const features = { ...movement.features, mission: movement.features.mission +
        2 * (primary - plan.primaryDelta + adjustment) + (denial - plan.opponentDelta) * (lead < -4 ? 2.4 : 1.6) };
      const checkedScore = scoreMovement(movement.fixed, features, policy.movementWeights);
      const reason = plan.decision.reason?.replace(/первичная -?[\d.]+/, 'первичная ' + primary.toFixed(1))
        .replace(/отнять у соперника -?[\d.]+/, 'отнять у соперника ' + denial.toFixed(1));
      const decision = { ...plan.decision, movement: { ...movement, score: checkedScore, features },
        reason: reason + (adjustment ? ' · проверка удержания после ответа: ' +
          (adjustment >= 0 ? '+' : '') + adjustment.toFixed(1) + ' VP' : '') };
      if (auditMovement) {
        const end = performance.now();
        exactMs += startReply - startExact;
        replyMs += end - startReply;
        const row = { rawRank: index + 1, retainedRank: ranks?.get(plan), checkedInEight: checked.includes(plan), score: scoreAtStart!.get(plan)!,
          checkedScore, decision, currentVP: current.now, heldVP: current.hold, lostOnReply: risk, checkedMs: end - startExact };
        rows.push(row);
        corrected!.set(plan, row);
      } else {
        plan.score = checkedScore;
        plan.decision = decision;
      }
    }
    auditMovement?.({ generated: raw!.length, retained: plans.length, edges: edgeAudit, polygonReply, timings: { generateMs: generatedMs, exactMs, replyMs }, rows });
    if (auditMovement) {
      for (const plan of checked) {
        const row = corrected?.get(plan);
        if (row) { plan.score = row.checkedScore; plan.decision = row.decision; }
      }
    }
    // Do not let one unchecked sample leapfrog a checked candidate because it
    // did not pay the response discount.
    const checkedSet = new Set(checked);
    plans.splice(0, plans.length, ...checked.sort((a, b) => b.score - a.score), ...plans.filter(plan => !checkedSet.has(plan)));
  }
  if (frame.movementSearch === 'legacy') return plans.slice(0, 18).map(plan => plan.decision);
  const representatives = new Map<MovementIntent, typeof plans[number]>();
  for (const plan of plans) {
    const intent = plan.decision.movement?.intent;
    if (intent && intent !== 'position' && !representatives.has(intent)) representatives.set(intent, plan);
  }
  const limit = frame.movementSearch === 'probe' ? 48 : 18;
  const shortlist = new Set([...plans.slice(0, limit - representatives.size), ...representatives.values()]);
  return plans.filter(plan => shortlist.has(plan)).map(plan => plan.decision);
}

function repairCoherence(state: Snapshot, own: Map<string, Unit>) {
  if (!state.layout) return [];
  const layout = state.layout;
  const phase = movementPhaseKey(state);
  const choices: { remaining: number; travel: number; decision: Decision }[] = [];
  for (const members of own.values()) {
    const violations = coherenceViolations(members);
    if (!violations.size) continue;
    for (const model of members.filter(member => violations.has(member.id))) {
      const remaining = movementCharacteristic(state, model) + (advanceFor(state, model.id) ?? 0) - movementSpent(model, phase);
      if (remaining <= .1) continue;
      const neighbor = members.filter(member => member.id !== model.id)
        .sort((a, b) => distance(model.position, a.position) - distance(model.position, b.position))[0];
      if (!neighbor) continue;
      for (const position of sampleDestinations(model.position, remaining - .05, neighbor.position)) {
        if (!fitsBattlefield(model, position, model.angle ?? 0) ||
            overlapsAt(model, position, model.angle ?? 0, state.models ?? []) ||
            validateTerrain(layout, model, position, model.angle ?? 0, []).length ||
            normalMoveCrossesEnemy(state, model, position, model.angle ?? 0)) continue;
        const count = coherenceViolations(members.map(member => member.id === model.id ? { ...member, position } : member)).size;
        if (count >= violations.size || count > 0 && state.casualtyCoherence?.includes(unitOf(model))) continue;
        choices.push({ remaining: count, travel: distance(model.position, position), decision: describe({
          type: 'reformUnit', id: model.id, moves: [{ id: model.id, position }],
        }, 'Восстановить когеренцию · ' + model.unit) });
      }
    }
  }
  return choices.sort((a, b) => a.remaining - b.remaining || a.travel - b.travel).slice(0, 12).map(option => option.decision);
}

function repairMovementPositions(state: Snapshot) {
  const layout = state.layout;
  if (!layout) return [];
  const models = state.models ?? [];
  const phase = movementPhaseKey(state);
  return invalidMovementPositions(state).flatMap(({ model }) => {
    const remaining = movementCharacteristic(state, model, true) + (advanceFor(state, model.id) ?? 0) - movementSpent(model, phase);
    if (!model.position || remaining <= .01) return [];
    const angle = model.angle ?? 0;
    const traversal = unrestrictedModelMovement(state, model, 'move');
    const bypass = fliesForMove(state, model) ? 'flight' : canScuttle(state, model) ||
      (translocationShroud(state, model.id) ? 'horizontal' : terrainBypassMode(traversal));
    const origin = model.position;
    // A legal incremental draft can overlap friendly bases. Moving one of
    // those bases aside must not introduce a new cohesion defect.
    const members = models.filter(piece => onField(piece) && unitOf(piece) === unitOf(model));
    const before = coherenceViolations(members);
    const legalPositions = [...sampleDestinations(origin, remaining - .01, undefined, 24),
      ...sampleDestinations(origin, (remaining - .01) * .75, undefined, 24),
      ...[.25, .5, 1, 1.5, 2].filter(step => step < remaining - .01)
        .flatMap(step => sampleDestinations(origin, step, undefined, 24).slice(0, 24))]
      .sort((a, b) => distance(origin, a) - distance(origin, b)).filter(position =>
      fitsBattlefield(model, position, angle) && !overlapsAt(model, position, angle, models) &&
      !validateTerrain(layout, { ...model, position: null }, position, angle, []).length &&
      !traceTemporaryMovement(layout, model, position, angle, [], bypass).issues.length &&
      !normalMoveCrossesEnemy(state, model, position, angle, [], traversal) &&
      [...coherenceViolations(members.map(member => member.id === model.id ? { ...member, position } : member))]
        .every(id => before.has(id)));
    return legalPositions.slice(0, 12).map(position => describe({
      type: 'reformUnit', id: model.id, moves: [{ id: model.id, position }],
    }, 'Освободить конечную позицию · ' + model.unit));
  });
}

function chooseDaemonicPatrons(state: Snapshot, action: Extract<Action, { type: 'proposeShot' }>, members: Unit, targets: Unit[]) {
  if (action.mode !== 'melee' || !members.length) return false;
  const owner = members[0].owner;
  const unit = daemonicPatronsUnit(state, owner, action.attacker);
  if (!unit) return false;
  const previous = state.daemonicPatrons?.[unit];
  const current = previous?.phase === movementPhaseKey(state) ? previous : undefined;
  if (current?.invoked) return false;
  const synapseStrength = Number(unitInSynapseRange(state, owner, unit));
  const stratagem = action.detachmentStratagem ? attackStratagems[action.detachmentStratagem] : undefined;
  const weapons = [action, ...(action.additionalWeapons ?? [])];
  const estimates = targets.flatMap(group => {
    const declarations = weapons.flatMap(declaration => {
      const target = group.find(model => model.id === (declaration.target ?? action.target));
      const model = members.find(model => model.id === declaration.attacker);
      const weapon = model && boardModelProfile(state, model)?.weapons?.[declaration.weapon];
      return model && weapon && target ? [{ model, weapon, target }] : [];
    });
    if (!declarations.length) return [];
    const damage = (patrons: boolean) => declarations.reduce((sum, { model, weapon, target }) => sum +
      expectedWeaponDamage(state, model, target, group, weapon, false, synapseStrength, stratagem, false, patrons), 0);
    return [{ base: damage(false), boosted: damage(true), firstCasualty: Math.min(...group.map(model => model.wounds)),
      total: group.reduce((sum, model) => sum + model.wounds, 0) }];
  });
  const gain = estimates.reduce((sum, { base, boosted, total }) => sum + Math.min(total, boosted) - Math.min(total, base), 0);
  const kill = Math.max(0, ...estimates.map(({ boosted, firstCasualty }) => boosted / firstCasualty));
  const loss = Math.min(...members.map(model => model.wounds)) * Math.max(0, 1 - kill);
  return gain > .25 + (current?.killed ? 0 : loss) && (current?.killed || kill >= .75);
}

function primaryKillVP({ state, actor, turnStart, previousTurnLosses, destroyedFromObjective }: DecisionFrame) {
  const mission = state.missions?.players?.[actor]?.primary;
  if (mission === 'Punishment') {
    const mark = state.punishmentMarks?.[actor];
    const turn = battleTurnIndex(state);
    if (!mark || turn < mark.turn || turn > mark.turn + 1 || punishmentDeparturePoints(state, actor)) return 0;
    const scoring = state.missions?.pack.scoring;
    const points = Math.max(0, Math.min(5, (scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0),
      (scoring?.primaryPerRound ?? 15) - (state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0)));
    return (_attackers: Unit, target: Positioned) => mark.units.includes(unitOf(target)) ? points : 0;
  }
  if (state.active !== actor || !['Meatgrinder', "Destroyer's Wrath", 'Unstoppable Force', 'Reconnaissance Sweep', 'Purge and Secure', 'Delaying Action'].includes(mission ?? '')) return 0;
  const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
  const scoring = state.missions?.pack.scoring;
  const totalLeft = (scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0);
  const roundLeft = (scoring?.primaryPerRound ?? 15) - (state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0);
  if (mission === 'Purge and Secure') {
    if (!state.layout || destroyedFromObjective || state.primaryObjectiveKillTurn === state.round * 2 + actor) return 0;
    const objectives = state.layout.objectives;
    const openingTargets = new Set((turnStart.models ?? []).filter(model => model.owner !== actor && onField(model) &&
      objectives.some(objective => onObjective(model, objective))).map(unitOf));
    if ([...destroyed].some(id => openingTargets.has(id))) return 0;
    const points = Math.max(0, Math.min(totalLeft, roundLeft, 3));
    return (attackers: Unit, target: Positioned) => openingTargets.has(unitOf(target)) ||
      attackers.some(model => objectives.some(objective => onObjective(model, objective))) ? points : 0;
  }
  const nextKill = (mission === 'Reconnaissance Sweep' ? 1 : mission === 'Delaying Action' ? 2 : Number(destroyed.size === 0) * 3) +
    Number(previousTurnLosses !== undefined && destroyed.size === previousTurnLosses) *
      (mission === 'Meatgrinder' ? 5 : mission === "Destroyer's Wrath" ? 4 : 0);
  return Math.max(0, Math.min(totalLeft, roundLeft, nextKill));
}

function shots(state: Snapshot, own: Unit[], targets: Unit[], melee: boolean, overwatch = false, reprisal = false,
  lastTurnShots = false, primaryKill: number | ((attackers: Unit, target: Positioned) => number) = 0, aggressive = false,
  missionFrame?: DecisionFrame, missionExecution = false, planDenial = false, counterLoss = false) {
  const futureAction = planDenial && !melee && own.length && targets.length ?
    uniqueAssetActionTargets(state, own[0][0].owner) : new Set<string>();
  const missionEffect = aggressive && missionFrame && !overwatch && !reprisal ? missionTradeForecast(missionFrame) : undefined;
  const targetEffects = new Map<string, MissionTradeEffect>();
  const proposals: { score: number; decision: Decision }[] = [];
  const geometries = new Map<string, ReturnType<typeof sightGeometry>>();
  const selections = own.flatMap(unit => {
    const first = unit[0];
    const synapseStrength = Number(melee && unitInSynapseRange(state, first.owner, unitOf(first)));
    const stratagems = overwatch || reprisal ? [] : detachmentAttackOptions(state, first.owner, first.id, melee);
    return [undefined, ...stratagems].map(detachmentStratagem => ({ unit, synapseStrength, detachmentStratagem }));
  });
  for (const { unit, synapseStrength, detachmentStratagem } of selections) {
    const role = rosterRoles(state).get(unitOf(unit[0]));
    const stratagem = detachmentStratagem ? attackStratagems[detachmentStratagem] : undefined;
    const spareCp = state.scores?.[unit[0].owner]?.cp ?? 0;
    const cpPenalty = stratagem ? 3 / spareCp : 0;
    const attacks = targets.flatMap(opponents => {
      if (overwatch && !unit.some(a => opponents.some(b => closeEnough(a, b, 24) && baseDistance(a, b) <= 24))) return [];
      const target = opponents[0];
      if (overwatch && overwatchTargetProtection(state, target.id)) return [];
      const detection = melee ? Infinity : loneOperativeDistance(state, opponents) ?? Infinity;
      const weapons = unit.flatMap(model => {
        if (detection !== Infinity && opponents.every(other => baseDistance(model, other) > detection)) return [];
        if (melee && rosterStratagemAttackTargetIssue(state, model, opponents)) return [];
        if (!melee && !geometries.has(model.id)) geometries.set(model.id, sightGeometry(state.layout, state.models ?? [], model, model.id));
        const geometry = geometries.get(model.id);
        const equipped = boardModelProfile(state, model)?.weapons ?? [];
        const mainMelee = melee && equipped.some((profile, index) => supportsAutomaticMelee(profile) &&
          !hasExtraAttacks(profile) && !state.spentWeapons?.includes(model.id + ':' + index));
        if (melee && equipped.some((profile, index) => profile.range === null && hasExtraAttacks(profile) &&
          !supportsAutomaticMelee(profile) && !state.spentWeapons?.includes(model.id + ':' + index))) return [];
        return equipped.flatMap((profile, weapon) => {
          const legal = melee ? supportsAutomaticMelee(profile) && (engaged(model, opponents) || extendedMeleeTarget(state, model, opponents))
            : supportsAutomaticShooting(profile) && opponents.some(other =>
              closeEnough(model, other, profile.range ?? 0) && baseDistance(model, other) <= (profile.range ?? 0) &&
                !hiddenBeyondDetection(state, model, other, geometry) && visibleToShooter(state, model, other, geometry));
          if (!legal || weaponTargetIssue(profile, opponents) || state.spentWeapons?.includes(model.id + ':' + weapon)) return [];
          const abilities = automaticWeaponAbilities(profile);
          if (mainMelee && abilities?.extraAttacks) return [];
          const closeRule = !overwatch && !melee && !reprisal && closeQuartersFireRule(state, model);
          const ignoreModifiers = closeRule && opponents.some(target => engaged(target, unit)) ? true as const : undefined;
          const noBlast = abilities?.blast && ignoreModifiers && !closeQuartersNoBlastIssue(state, model, opponents) ? true as const : undefined;
          const closeQuartersOverride = noBlast || ignoreModifiers ? { noBlast, ignoreModifiers } : undefined;
          const legacy = !melee && legacyDemolisherFire(state, model, profile.name, opponents);
          if (!melee && rangedEngagementIssue(state, model, !!abilities?.closeQuarters, false, opponents,
            !!abilities?.blast && !noBlast && !(legacy && legacy.allowBlast))) return [];
          if (!melee && !overwatch && !reprisal && thrillSeekersTargetIssue(state, model, target.id)) return [];
          if (!melee && !overwatch && advanceFor(state, model.id) && !abilities?.assault && !unitRangedAssault(state, model) && !canShootAfterRetreat(state, model)) return [];
          const weaponProfile = reprisal && state.proximityMove?.options[0]?.rule === 'Inflamed Reprisal' && profile.hit !== null
            ? { ...profile, hit: profile.hit + 1 } : profile;
          const effectiveProfile = noBlast ? { ...weaponProfile, keywords: weaponProfile.keywords?.filter(keyword => !normalizeKeyword(keyword).startsWith('blast')) } : weaponProfile;
          const quality = expectedWeaponDamage(state, model, target, opponents, effectiveProfile, overwatch, synapseStrength, stratagem);
          const normalQuality = stratagem ? expectedWeaponDamage(state, model, target, opponents, effectiveProfile, overwatch, synapseStrength) : quality;
          const family = weaponProfileGroup(profile);
          const fireMode = melee || hasKeyword(model.keywords, 'MONSTER', 'VEHICLE') ? undefined : !!abilities?.closeQuarters;
          return [{ attacker: model.id, weapon, family, quality, normalQuality, closeQuartersOverride, fireMode }];
        });
      }).sort((a, b) => b.quality - a.quality);
      // Infantry must choose Pistol/Close-quarters or ordinary profiles per model,
      // not per unit. Score only profiles that can be fired together.
      const fireModes = new Map<string, Map<boolean, { value: number; families: Set<string> }>>();
      for (const weapon of weapons) if (weapon.fireMode !== undefined) {
        const modes = fireModes.get(weapon.attacker) ?? new Map<boolean, { value: number; families: Set<string> }>();
        const entry = modes.get(weapon.fireMode) ?? { value: 0, families: new Set<string>() };
        if (!entry.families.has(weapon.family)) entry.value += weapon.quality;
        entry.families.add(weapon.family);
        modes.set(weapon.fireMode, entry);
        fireModes.set(weapon.attacker, modes);
      }
      const pickedModes = new Map([...fireModes].map(([id, modes]) => {
        const [best] = [...modes].sort((a, b) => b[1].value - a[1].value);
        return [id, best[0]] as const;
      }));
      const compatible = weapons.filter(w => w.fireMode === undefined || pickedModes.get(w.attacker) === w.fireMode);
      const main = compatible[0];
      if (!main) return [];
      const additionalWeapons = compatible.filter((w, i) => i > 0 &&
        compatible.findIndex(other => other.attacker === w.attacker && (melee || other.family === w.family)) === i);
      return [{ opponents, target, main, additionalWeapons }];
    });
    for (const first of attacks) {
      const { opponents, target, main, additionalWeapons } = first;
      const primaryKillValue = typeof primaryKill === 'number' ? primaryKill : primaryKill(unit, target);
      const bodies = opponents.reduce((sum, model) => sum + model.wounds, 0);
      const quality = [main, ...additionalWeapons].reduce((sum, weapon) => sum + weapon.quality, 0);
      const normalQuality = [main, ...additionalWeapons].reduce((sum, weapon) => sum + weapon.normalQuality, 0);
      const addedDamage = Math.min(bodies, quality) - Math.min(bodies, normalQuality);
      if (stratagem && addedDamage < Math.max(.2, cpPenalty / 3)) continue;
      const kill = Math.min(1, quality / bodies);
      const theirValue = unitPoints(state, target) ?? bodies * 12;
      const ownValue = unitPoints(state, unit[0]) ?? unit.reduce((sum, model) => sum + model.wounds, 0) * 12;
      const exposed = !melee && opponents.some(other => closeEnough(unit[0], other, movementCharacteristic(state, other) + 12));
      const mission = actionableTacticalCards(state, unit[0].owner);
      const objectiveThreat = !!state.layout?.objectives.some(objective => opponents.some(model => onObjective(model, objective)));
      const kind = targetClass(opponents);
      const fit = role ? role.matchup[kind] / Math.max(1, ...Object.values(role.matchup)) : 0;
      const specialist = fit >= .85;
      const missionValue = Number(mission.includes('no-prisoners')) * 2 +
        Number(mission.includes('bring-it-down') && opponents.some(model => model.maxWounds >= 10)) * 5 +
        Number(mission.includes('assassination') && opponents.every(model => hasKeyword(model.keywords, 'CHARACTER'))) * 5 +
        Number(mission.includes('overwhelming-force') && objectiveThreat) * 3;
      const legacyDisruption = Number(objectiveThreat) * 3 + missionValue + primaryKillValue;
      const deathReply = counterLoss && melee && !state.fightOnDeath?.length ? opponents.reduce((total, member) => {
        if (!engaged(member, unit)) return total;
        const effect = attackDefenceFightOnDeath(state, member) ?? datasheetFightOnDeathOption(state, member, true);
        if (!effect) return total;
        return total + Math.min(1, Math.max(0, (7 - effect.threshold) / 6)) * meleePotential(state, [member], unit);
      }, 0) : 0;
      const reply = Number(exposed) * (1 - kill) * ownValue + kill *
        Math.min(1, deathReply / unit.reduce((sum, member) => sum + member.wounds, 0)) * ownValue;
      const exchange = kill * theirValue - reply;
      const targetUnit = unitOf(target);
      if (missionEffect && !targetEffects.has(targetUnit)) targetEffects.set(targetUnit, missionEffect(withoutTradeUnit(state, targetUnit)));
      const effect = targetEffects.get(targetUnit);
      const vp = effect ? kill * effect.vp : 0;
      const disruption = missionEffect ? Math.max(0, vp) : legacyDisruption;
      // Before the action exists, this is pressure on a role, not guaranteed VP.
      const actionPressure = !overwatch && !reprisal && futureAction.has(targetUnit) ? 4 * kill : 0;
      // A documented scoring action in progress is a narrower signal than
      // board position or an assumed later objective. Prefer it when otherwise
      // similar attacks differ in whether they break that action.
      const immediateDenial = missionExecution && melee && effect?.denied.length &&
        target.owner === state.active && unitStartedAction(state, target.id)
        ? kill * Math.min(5, Math.max(0, effect.deniedVP)) : 0;
      const trade = aggressive && !overwatch && !reprisal ? strategicTrade(exchange - cpPenalty * 4, vp) : undefined;
      const freeLastShot = lastTurnShots && !stratagem && state.round === 5 && state.active !== state.firstPlayer &&
        unit[0].owner === state.active && quality > 0;
      if (!melee && !overwatch && !reprisal && !freeLastShot &&
          kill < (vp >= 1 && (trade ?? 0) >= 12 ? .25 : exposed && ownValue > theirValue && !missionValue && !primaryKillValue ? .55 : .3)) continue;
      if (overwatch) {
        const abilities = availableOverwatchAbilities(state, unit[0].owner, unitOf(unit[0]));
        const free = abilities.some(ability => overwatchAbilityRules[ability].cost === 0) ||
          stratagemDiscounts(state, unit[0].owner, unitOf(unit[0]), 'fireOverwatch').size > 0;
        const reserve = state.round < 5 ? Number(hasKeyword(state.rosterDetachments?.[unit[0].owner], 'Invasion Fleet')) + 2 : 0;
        const swing = kill * theirValue + (objectiveThreat ? Math.min(25, quality * 7) : 0) + missionValue * 5;
        if (quality < Math.min(bodies, objectiveThreat ? 2 : 3) ||
            !free && (!objectiveThreat && kill < .35 || swing < (spareCp <= reserve ? 85 : state.round === 5 ? 28 : 50))) continue;
      }
      const roleScore = Math.min(bodies, quality) * fit * .35 +
        (role?.trade ? disruption * .65 : 0) + exchange / 35 -
        (role?.action && disruption < 2 ? reply / 30 : 0);
      const why = (roleLabel(role) ? ' · роль: ' + roleLabel(role) : '') +
        (specialist ? ' · подходящая цель' : '') + (exposed ? ' · оценка размена ' + exchange.toFixed(0) + ' очков ростера' : '') +
        (effect && Math.abs(vp) >= .25 ? ' · к начислению ΔVP ' + vp.toFixed(1) +
          (effect.denied.length ? ' · сорвать: ' + effect.denied.join(', ') : '') : '') +
        (actionPressure >= .25 ? ' · убрать единственного текущего исполнителя Secure Asset' : '');
      proposals.push({
        score: (trade === undefined ? 0 : trade / 5) + Math.min(bodies, quality) + kill * (theirValue / 12 + (missionEffect ? 0 : (missionValue + primaryKillValue) * (aggressive ? 1 : 3))) +
          (missionEffect ? 0 : Number(objectiveThreat) * 3 + target.oc) - reply / 30 - cpPenalty + roleScore + 3 * immediateDenial + actionPressure,
        decision: { ...(!melee && !overwatch && !reprisal ? { aim: {
          damage: Math.min(1, Math.min(quality, bodies) / 10), elimination: kill,
          value: Math.min(1, kill * theirValue / 250), objective: Number(!!objectiveThreat),
        } } : {}), ...describe({
          type: 'proposeShot', attacker: main.attacker, weapon: main.weapon, target: target.id,
          mode: melee ? 'melee' : undefined, overwatch: overwatch || undefined,
          closeQuartersOverride: main.closeQuartersOverride,
          detachmentStratagem,
          additionalWeapons: additionalWeapons.length ? additionalWeapons.map(({ attacker, weapon, closeQuartersOverride }) => ({ attacker, weapon, closeQuartersOverride })) : undefined,
        }, (overwatch ? 'Fire Overwatch за 1 CP · ' : '') + 'Цель · ' + target.unit +
          ' · ожидаемый урон ' + quality.toFixed(1) + (missionValue ? ' · приоритет Tactical' : '') +
          (primaryKillValue ? ' · потенциал основной миссии: ' + primaryKillValue + ' VP' : '') +
          (stratagem ? ' · ' + stratagem.title + ' · 1 CP · прирост ожидаемого урона ' + addedDamage.toFixed(1) : '') + why), ...(trade === undefined ? {} : { trade }), ...(missionEffect ? { missionSwing: vp } : {}) },
      });
      if (!stratagem && !overwatch && main.quality >= bodies * .7 && attacks.length > 1) {
        let assigned = main.quality;
        const spreadDamage = new Map<string, number>();
        const seen = new Set([main.attacker + ':' + (melee ? '' : main.family)]);
        const spreadModes = new Map<string, boolean>();
        if (main.fireMode !== undefined) spreadModes.set(main.attacker, main.fireMode);
        const spread: NonNullable<Extract<Action, { type: 'proposeShot' }>['additionalWeapons']> = [];
        for (const choice of [first, ...attacks.filter(entry => entry !== first)]) {
          for (const weapon of [choice.main, ...choice.additionalWeapons]) {
            const key = weapon.attacker + ':' + (melee ? '' : weapon.family);
            if (seen.has(key) || choice.target.id === target.id && assigned >= bodies * 1.15) continue;
            const mode = spreadModes.get(weapon.attacker);
            if (mode !== undefined && weapon.fireMode !== undefined && mode !== weapon.fireMode) continue;
            if (choice.target.id !== target.id && weapon.quality < 1) continue;
            spread.push({ attacker: weapon.attacker, weapon: weapon.weapon, target: choice.target.id, closeQuartersOverride: weapon.closeQuartersOverride });
            seen.add(key);
            if (weapon.fireMode !== undefined) spreadModes.set(weapon.attacker, weapon.fireMode);
            if (choice.target.id === target.id) assigned += weapon.quality;
            else spreadDamage.set(choice.target.id, (spreadDamage.get(choice.target.id) ?? 0) + weapon.quality);
          }
        }
        let chanceNoKill = 1 - Math.min(1, assigned / bodies);
        let chanceNoQualifyingKill = primaryKillValue ? chanceNoKill : 1;
        let qualifyingValue = primaryKillValue;
        let spreadValue = 0;
        for (const other of attacks) {
          const damage = spreadDamage.get(other.target.id);
          if (damage === undefined) continue;
          const wounds = other.opponents.reduce((sum, model) => sum + model.wounds, 0);
          spreadValue += Math.min(damage, wounds);
          const chanceTargetSurvives = 1 - Math.min(1, damage / wounds);
          chanceNoKill *= chanceTargetSurvives;
          if (typeof primaryKill !== 'number') {
            const value = primaryKill(unit, other.target);
            qualifyingValue = Math.max(qualifyingValue, value);
            if (value) chanceNoQualifyingKill *= chanceTargetSurvives;
          }
        }
        if (spreadValue >= 2) proposals.push({
          score: Math.min(bodies, assigned) + spreadValue + kill * theirValue / 12 + target.oc + roleScore +
            (typeof primaryKill === 'number' ? (1 - chanceNoKill) * primaryKillValue :
              (1 - chanceNoQualifyingKill) * qualifyingValue) * 3,
          decision: describe({ type: 'proposeShot', attacker: main.attacker, weapon: main.weapon, target: target.id,
            mode: melee ? 'melee' : undefined, closeQuartersOverride: main.closeQuartersOverride, additionalWeapons: spread }, 'Распределить профили между уязвимыми целями' + why),
        });
      }
      if (!stratagem && additionalWeapons.length) proposals.push({ score: main.quality * .6, decision: describe({
        type: 'proposeShot', attacker: main.attacker, weapon: main.weapon, target: target.id,
        mode: melee ? 'melee' : undefined, overwatch: overwatch || undefined, closeQuartersOverride: main.closeQuartersOverride,
      }, 'Выбран доступный профиль · ' + target.unit) });
    }
  }
  return proposals.sort((a, b) => b.score - a.score).slice(0, 24).map(({ decision }): Decision => {
    const action = decision.action;
    if (action.type !== 'proposeShot' || overwatch || reprisal || state.fightOnDeath?.length) return decision;
    const source = state.models?.find(model => model.id === action.attacker);
    if (!source) return decision;
    const models = own.find(group => group.some(model => model.id === source.id)) ?? [];
    const daemonicPatrons = chooseDaemonicPatrons(state, action, models, targets);
    const declarations = [action, ...(action.additionalWeapons ?? [])];
    const resourceTransmutation = !melee && (state.yieldPoints?.[source.owner] ?? 0) >= 2 ?
      declarations.find(declaration => !declaration.passenger && resourceTransmutationAvailable(state, source.owner, declaration.attacker))?.attacker : undefined;
    const choices = weaponModeOptions(state, source.owner, source.id, melee).flatMap(option => {
      if (option.existing || option.modes.length < 2 || !declarations.some(declaration => {
        const model = models.find(model => model.id === declaration.attacker);
        const weapon = model && boardModelProfile(state, model)?.weapons?.[declaration.weapon];
        return weapon && weaponModeApplies(option, declaration.attacker, weapon.name);
      })) return [];
      if (option.rule.rule === 'Technosorcerous Augmentations') {
        if (advanceFor(state, source.id) && declarations.some(declaration => {
          const model = models.find(entry => entry.id === declaration.attacker);
          const weapon = model && boardModelProfile(state, model)?.weapons?.[declaration.weapon];
          return weapon && !automaticWeaponAbilities(weapon)?.assault;
        })) return [{ source: option.source, mode: 'assault' as const }];
        const target = targets.find(group => group.some(model => model.id === action.target));
        const preferred = option.modes.find(mode => mode.startsWith('anti') && target?.some(model =>
          hasKeyword(model.keywords, mode.slice(4, -1))));
        return [{ source: option.source, mode: preferred ?? 'ignoresCover' }];
      }
      if (option.rule.rule === 'Martial Mastery') {
        const target = targets.find(group => group.some(model => model.id === action.target))?.[0];
        const toughness = target && boardModelProfile(state, target)?.toughness;
        const weapon = boardModelProfile(state, source)?.weapons?.[action.weapon];
        if (weapon && toughness) {
          const abilities = automaticWeaponAbilities(weapon);
          const lethal = !abilities?.lethalHits && (!!abilities?.sustainedHits || !!abilities?.sustainedHitsD3 || weapon.strength < toughness);
          return [{ source: option.source, mode: lethal ? 'lethal' as const : 'sustained1' as const }];
        }
      }
      const mode = option.modes.find(mode => mode.startsWith('sustained')) ?? option.modes[0];
      return [{ source: option.source, mode }];
    });
    return choices.length || resourceTransmutation || daemonicPatrons ? { ...decision,
      reason: decision.reason + (daemonicPatrons ? ' · Daemonic Patrons' : ''), action: {
      ...action, weaponModes: choices.length ? choices : undefined, resourceTransmutation, daemonicPatrons: daemonicPatrons ? true : undefined,
    } } : decision;
  });
}

export function tacticalDoctrineCommit(benefitingUnits: number, round: number) {
  // A limited army-wide effect has opportunity cost. The final round has no
  // later turn to preserve it for.
  return benefitingUnits >= (round === 5 ? 1 : 2);
}

function fightMoves(state: Snapshot, actor: Seat, own: Map<string, Unit>,
    fight: NonNullable<ReturnType<typeof currentFightMovement>>, missionPosition?: DecisionFrame) {
  if (fight.next !== actor) return [];
  const choices: { value: number; decision: Decision }[] = [];
  const consolidate = fight.step === 'consolidate';
  let mission: ReturnType<typeof missionTradeForecast>;
  let evaluated = false;
  for (const [unit, members] of own) {
    if (!fight.eligible.includes(unit) || fight.moved.includes(unit)) continue;
    const anchor = members[0];
    const limits = members.map(model => fightMoveDistance(state, model));
    const selection = pileInTargets(state, members, consolidate);
    const groups = [...selection.groups];
    const occupied = (state.models ?? []).filter(model => model.position && model.wounds > 0 && unitOf(model) !== unit);
    const opponents = groups.flatMap(([, group]) => group.filter(onField));
    const strength = new Map(members.map(model => [model.id, opponents.length ?
      Math.max(.25, meleePotential(state, [model], opponents)) : 1]));
    const fightingValue = (group: Unit) => group.reduce((sum, model) => sum +
      (engaged(model, opponents) ? 1 + Math.min(5, strength.get(model.id)!) : 0), 0);
    const destinations = groups.flatMap(([target, group]) => {
      const near = group.filter(onField).sort((a, b) => distance(anchor.position, a.position) - distance(anchor.position, b.position))[0];
      return near ? [{ point: near.position, target, objective: undefined }] : [];
    });
    const normalOverrun = consolidate && rosterStratagemActive(state, 'Overrun', unit) &&
      unitInSynapseRange(state, actor, unit) && !selection.mandatory;
    const markers = normalOverrun ? (state.layout?.objectives ?? []).flatMap((objective, index) => {
      const point = objectivePoint(objective);
      return point ? [{ point, target: undefined, objective: index }] : [];
    }) : fight.step === 'consolidate' ? consolidationObjectives(state, members).flatMap(({ objective, index }) => {
      const point = objectivePoint(objective);
      return point ? [{ point, target: undefined, objective: index }] : [];
    }) : [];
    for (const destination of [...markers, ...destinations]) {
      const targets = selection.mandatory ? [...selection.groups.keys()] : destination.target ? [destination.target] : undefined;
      const add = (after: Unit) => {
        const moves = after.flatMap((model, i) => distance(model.position, members[i].position) > .01 ?
          [{ id: model.id, position: model.position }] : []);
        if (!moves.length) return false;
        const assessed = pileInAssessment(state, members, after, targets, consolidate, destination.objective);
        if (assessed.error || assessed.issues.size || coherenceViolations(after).size) return false;
        const gained = after.filter(model => engaged(model, opponents)).length - members.filter(model => engaged(model, opponents)).length;
        const initiative = fightingValue(after) - fightingValue(members);
        const objective = destination.objective === undefined ? undefined : state.layout?.objectives[destination.objective];
        const control = objective ? after.reduce((sum, model) => sum +
          (onObjective(model, objective) ? model.oc : 0), 0) : 0;
        let vp = 0;
        if (consolidate && missionPosition && state.layout?.objectives.length) {
          if (!evaluated) { mission = missionTradeForecast(missionPosition); evaluated = true; }
          vp = mission?.({ ...state, models: (state.models ?? []).map(model =>
            after.find(entry => entry.id === model.id) ?? model) }).vp ?? 0;
        }
        // A spare consolidation is optional. Do not give up a proven scoring
        // window just to touch a new marker or put one more model in contact.
        if (vp <= -1) return false;
        const value = initiative + (consolidate ? control * 2 : 0) + (moves.length / members.length) * .05 + vp * 3;
        if (value <= 0) return false;
        const position = 'Занять позицию после боя' + (vp > .25 ? ' · ближайшее окно ΔVP: ' + vp.toFixed(1) : '');
        choices.push({ value, decision: describe({ type: 'reformUnit', id: anchor.id, moves, fightMove: fight.step,
          pileInTargets: targets, consolidationObjective: destination.objective }, consolidate ? position :
          'Pile In · дополнительных моделей в зоне боя: ' + gained + ' · прирост боевого вклада: ' + initiative.toFixed(1)) });
        return true;
      };
      const targetsOnBoard = opponents.filter(model => targets?.includes(unitOf(model)));
      if (targetsOnBoard.length && members.length > 1) {
        for (const direction of [1, -1]) {
          const after = [...members];
          const order = members.map((model, index) => ({ model, index, priority: strength.get(model.id)! }))
            .sort((a, b) => direction * (b.priority - a.priority));
          for (const { model, index } of order) {
            const closest = [...targetsOnBoard].sort((a, b) => baseDistance(model, a) - baseDistance(model, b))[0];
            const current = baseDistance(model, closest);
            const candidates = sampleDestinations(model.position, Math.max(0, limits[index] - .025), closest.position, 8)
              .map(position => ({ ...model, position })).sort((a, b) => baseDistance(a, closest) - baseDistance(b, closest));
            const next = candidates.find(candidate =>
              baseDistance(candidate, closest) < current - .01 &&
              fitsBattlefield(candidate, candidate.position, model.angle ?? 0) &&
              !overlapsAt(candidate, candidate.position, model.angle ?? 0, [...occupied, ...after]) &&
              (!state.layout || !validateTerrain(state.layout, model, candidate.position, model.angle ?? 0, []).length) &&
              !coherenceViolations(after.map((other, i) => index === i ? candidate : other)).size);
            if (next) after[index] = next;
          }
          add(after);
        }
      }
      let accepted = 0;
      for (const target of sampleDestinations(anchor.position, Math.max(0, Math.min(...limits) - .05), destination.point, 12)) {
        if (distance(target, destination.point) >= distance(anchor.position, destination.point)) continue;
        const moves = translation(members, target);
        if (moves.some((move, index) => !fitsBattlefield(members[index], move.position, members[index].angle ?? 0) ||
            overlapsAt(members[index], move.position, members[index].angle ?? 0,
              state.models?.filter(model => unitOf(model) !== unit) ?? []) ||
            state.layout && validateTerrain(state.layout, members[index], move.position, members[index].angle ?? 0, []).length)) continue;
        const after = members.map((model, index) => ({ ...model, position: moves[index].position }));
        if (add(after) && ++accepted >= 5) break;
      }
    }
  }
  return [...choices.sort((a, b) => b.value - a.value).slice(0, 16).map(option => option.decision),
    describe({ type: 'passFightMovement', step: fight.step })];
}

function primaryVP(frame: DecisionFrame, controls = effectiveControl(frame.state)) {
  const { state, actor, turnStart } = frame;
  const mission = state.missions?.players?.[actor]?.primary;
  if (frame.primaryScored || !state.layout || !mission || state.phase !== 0 && state.phase !== 4 || state.phase === 0 && state.round < 2) return;
  const own = controls.filter(goal => goal.controller === actor).length;
  const opposing = controls.filter(goal => goal.controller === enemySeat(actor)).length;
  const home = homeObjective(state, actor);
  const homeHeld = controls[home]?.controller === actor;
  const regular = state.round >= 2 && (state.round === 5 ? state.phase === 4 : state.phase === 0);
  const endTurn = state.phase === 4;
  const tokens = (state.missionObjectiveTokens ?? []).filter(token => token.owner === actor);
  const completed = (state.primaryObjectiveActions ?? []).filter(action => action.owner === actor &&
    action.turn === cpTurn(state) && action.completed && action.mission === mission);
  const nonHome = own > Number(homeHeld);
  const centreHeld = state.layout.objectives.some((goal, index) =>
    goal.name.startsWith('Центральная') && controls[index]?.controller === actor);
  const hostileHome = controls[homeObjective(state, enemySeat(actor))]?.controller === actor;
  const details: string[] = [];
  let amount = 0;
  if (mission === 'Battlefield Dominance') {
    amount = (regular ? own * 3 + (homeHeld ? Math.max(0, own - 1) * 2 : 0) : 0) +
      (state.phase === 4 && state.round <= 2 && own > opposing ? 2 : 0);
  }
  if (mission === 'Inescapable Dominion') {
    amount = (regular ? Number(own >= 2) * 5 + Number(own > opposing) * 4 : 0) +
      (state.phase === 4 && own >= 3 ? 4 : 0);
  }
  if (mission === 'Determined Acquisition') {
    const enemyTerritory = outflankTerritoryDistance(state, actor);
    const opening = effectiveControl(turnStart);
    const capturedObjective = controls.some((goal, index) => index !== home && goal.controller === actor &&
      opening[index]?.controller !== actor);
    const forward = controls.filter((goal, index) =>
      index !== home && goal.controller === actor && !!enemyTerritory &&
      objectiveInTerritory(state.layout!.objectives[index], enemyTerritory)).length;
    amount = (regular ? 3 * (own - Number(homeHeld) + forward) : 0) + (endTurn && capturedObjective ? 2 : 0);
  }
  if (['Punishment', 'Consecrate', 'Surveil the Foe', 'Vital Link', 'Death Trap', 'Smoke and Mirrors',
    'Locate and Deny', 'Triangulation', 'Gather Intel', 'Extract Relic'].includes(mission)) {
    amount = regular && nonHome ? 4 : 0;
    if (regular && own > opposing) {
      if (mission === 'Punishment') amount += 5;
      if (mission === 'Consecrate' || mission === 'Surveil the Foe') amount += 4;
    }
    if (regular && centreHeld && mission === 'Vital Link') amount += 4;
    if (endTurn && centreHeld && mission === 'Vital Link') amount += 2;
    if (endTurn && mission === 'Vital Link') amount += tokens.filter(token => token.kind === 'link' &&
      controls[token.objective]?.controller === actor && state.layout?.objectives[token.objective]?.name.startsWith('Центральная')).length;
    if (endTurn && mission === 'Triangulation' && state.round >= 2) {
      const count = tokens.filter(token => token.kind === 'triangulated').length;
      amount += [0, 3, 6, 10][Math.min(3, count)];
    }
    if (endTurn && mission === 'Smoke and Mirrors') {
      // Like Determined Acquisition, the card scores the objective itself,
      // not its operation marker, control centroid or UI display point.
      const enemyTerritory = outflankTerritoryDistance(state, actor);
      amount += tokens.filter(token => token.kind === 'decoy').reduce((sum, token) => {
        const objective = state.layout?.objectives[token.objective];
        return sum + 2 + 2 * Number(!!objective && !!enemyTerritory && objectiveInTerritory(objective, enemyTerritory));
      }, 0);
    }
    if (endTurn && mission === 'Punishment') amount += punishmentDeparturePoints(state, actor);
    if (endTurn && mission === 'Consecrate') {
      const count = tokens.filter(token => token.kind === 'consecrated').length;
      amount += count >= 3 ? 6 : count > 0 ? 3 : 0;
    }
    if (endTurn && mission === 'Gather Intel' && state.round >= 2) amount += 7 * completed.length;
    if (endTurn && mission === 'Death Trap') {
      const traps = tokens.filter(token => token.kind === 'trap');
      amount += 5 * traps.filter(token => token.turn === cpTurn(state)).length;
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      const trappedAreas = traps.flatMap(token => {
        const objective = state.layout!.objectives[token.objective];
        return objective ? objectiveAreas(objective) : [];
      });
      const areas = deathTrapAreas(state.layout);
      const claimed = new Set<number>();
      for (const trap of state.deathTraps ?? []) {
        if (trap.owner !== actor || claimed.has(trap.area)) continue;
        const entry = areas[trap.area];
        if (!entry) continue;
        claimed.add(trap.area);
        trappedAreas.push(entry.area);
        if (trap.turn === cpTurn(state)) amount += entry.objective === undefined ? 2 : 5;
      }
      if ((turnStart.models ?? []).some(model => onField(model) && destroyed.has(unitOf(model)) &&
          trappedAreas.some(area => touchesZone(model, model.position, model.angle ?? 0, area)))) amount += 3;
    }
    if (endTurn && mission === 'Surveil the Foe') amount += surveilTheFoePoints(state, actor);
    if (endTurn && state.round >= 2 && mission === 'Surveil the Foe' &&
        !state.missionObjectiveTokens?.some(token => token.owner === enemySeat(actor)) &&
        !state.deathTraps?.some(trap => trap.owner === enemySeat(actor))) amount += 5;
    if (endTurn && centreHeld && state.round === 1 && mission === 'Gather Intel') amount += 6;
    if (endTurn && (mission === 'Locate and Deny' || mission === 'Extract Relic')) {
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      const onMarker = (turnStart.models ?? []).some(model => onField(model) && destroyed.has(unitOf(model)) &&
        state.layout!.objectives.some(objective => onObjective(model, objective)));
      if (onMarker) amount += mission === 'Locate and Deny' ? 4 : 3;
      if (mission === 'Extract Relic' && completed.length) amount += 4;
      if (sensorRelicSecured(state, actor)) amount += 4;
    }
  }
  if (mission === 'Outmanoeuvre') {
    const objectivePoints = state.round === 1 ? (endTurn ? 4 : 0) :
      state.round < 4 ? (state.phase === 0 ? 5 : 0) : (endTurn ? 6 : 0);
    amount = (own - Number(homeHeld)) * objectivePoints + (endTurn && hostileHome ? 10 : 0);
  }
  if (mission === 'Delaying Action') {
    const holds = (prefix: string) => state.layout!.objectives.some((goal, index) =>
      goal.name.startsWith(prefix) && controls[index]?.controller === actor);
    const forwardHeld = state.layout.objectives.some((goal, index) =>
      !goal.name.startsWith('Домашняя цель') && controls[index]?.controller === actor);
    amount = regular && forwardHeld ? 4 : 0;
    if (state.phase === 4) {
      amount += 2 * destroyedUnitKeys(turnStart, state, enemySeat(actor)).size;
      if (state.round >= 2 && holds('Центральная') && holds('Цель расширения')) amount += 3;
    }
  }
  if (mission === 'Immovable Object' || mission === 'Unstoppable Force') {
    amount = regular ? (own - Number(homeHeld)) * (mission === 'Immovable Object' ? 5 : 4) : 0;
    if (state.phase === 4 && mission === 'Immovable Object' && state.layout.objectives.some((objective, index) =>
      objective.name.startsWith('Центральная') && controls[index]?.controller === actor)) amount += 3;
    if (state.phase === 4 && mission === 'Unstoppable Force') {
      if (destroyedUnitKeys(turnStart, state, enemySeat(actor)).size) amount += 3;
      if (state.round >= 2) {
        const opening = effectiveControl(turnStart);
        if (controls.some((goal, index) => index !== home && goal.controller === actor &&
            opening[index]?.controller !== actor)) amount += 3;
      }
    }
  }
  if (mission === 'Reconnaissance Sweep') {
    amount = regular && own > Number(homeHeld) ? 3 : 0;
    if (state.phase === 4) {
      const quarters = new Set([...unitsOf((state.models ?? []).filter(onField), actor).values()]
        .map(unit => unitQuarter(unit, false)).filter(quarter => quarter >= 0));
      amount += quarters.size >= 3 ? (quarters.size - 2) * 3 : 0;
      amount += destroyedUnitKeys(turnStart, state, enemySeat(actor)).size;
    }
  }
  if (mission === 'Purge and Secure') {
    amount = regular ? (own - Number(homeHeld)) * 4 : 0;
    if (state.phase === 4) {
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      if (state.primaryObjectiveKillTurn === state.round * 2 + actor || frame.destroyedFromObjective ||
          (turnStart.models ?? []).some(model => onField(model) &&
          destroyed.has(unitOf(model)) && state.layout!.objectives.some(objective => onObjective(model, objective)))) amount += 3;
      if (state.round >= 2) {
        const opening = effectiveControl(turnStart);
        if (controls.some((goal, index) => index !== home && goal.controller === actor && opening[index]?.controller !== actor)) amount += 3;
      }
    }
  }
  if (mission === 'Secure Asset') {
    amount = regular ? Number(own > Number(homeHeld)) * 4 + Number(own >= 3) * 4 : 0;
    if (state.phase === 4) {
      const explicit = (state.primaryObjectiveActions ?? []).some(entry =>
        entry.owner === actor && entry.turn === cpTurn(state) && entry.mission === 'Secure Asset');
      const legacyUnit = frame.secureAssetUnit, legacyIndex = frame.secureAssetObjective;
      const legacyControl = legacyIndex === undefined ? undefined : controls[legacyIndex];
      const legacyCompleted = !explicit && legacyUnit && legacyUnit.startsWith(actor + '-') &&
        legacyIndex !== home && legacyControl?.controller === actor &&
        legacyControl.contributing.some(id => id.split('-').slice(0, 2).join('-') === legacyUnit) &&
        state.unitActions?.[legacyUnit] === cpTurn(state) && state.interruptedUnitActions?.[legacyUnit] !== cpTurn(state);
      if (completed.length || legacyCompleted) amount += 4;
      const centralMarkers = state.layout.objectives.filter(goal => goal.name.startsWith('Центральная'));
      const central = new Set((turnStart.models ?? []).filter(model => model.position && model.wounds > 0 &&
        centralMarkers.some(marker => modelInObjectiveRange(model, marker)))
        .map(unitOf));
      if ([...central].some(unit => unit.startsWith(enemySeat(actor) + '-') &&
          state.models?.filter(model => unitOf(model) === unit).every(model => model.wounds <= 0))) amount += 2;
    }
  }
  if (mission === 'Sabotage') {
    amount = regular && own > Number(homeHeld) ? 4 : 0;
    if (state.phase === 4) {
      const creditedUnits = new Set<string>(), creditedObjectives = new Set<number>();
      for (const action of completed) {
        if (creditedUnits.has(action.unit) || creditedObjectives.has(action.objective)) continue;
        amount += 3 + sabotageBonus(state, actor, action.unit);
        creditedUnits.add(action.unit);
        creditedObjectives.add(action.objective);
      }
      // Only real legacy bot actions from before explicit mission actions
      // existed. Do not double-count units or objectives with explicit records.
      const explicit = (state.primaryObjectiveActions ?? []).filter(entry =>
        entry.owner === actor && entry.turn === cpTurn(state) && entry.mission === 'Sabotage');
      for (const [unit, index] of Object.entries(frame.sabotageObjectives ?? {})) {
        if (!unit.startsWith(actor + '-') || index === home || creditedUnits.has(unit) || creditedObjectives.has(index) ||
            explicit.some(entry => entry.unit === unit || entry.objective === index) ||
            state.unitActions?.[unit] !== cpTurn(state) || state.interruptedUnitActions?.[unit] === cpTurn(state) ||
            controls[index]?.controller !== actor ||
            !controls[index].contributing.some(id => id.startsWith(unit + '-'))) continue;
        amount += 3 + sabotageBonus(state, actor, unit);
        creditedUnits.add(unit); creditedObjectives.add(index);
      }
    }
  }
  if (mission === 'Search and Scour' || mission === 'Vanguard Operation') {
    const terrain = state.layout.terrainAreas ?? [];
    const within = (model: Positioned, area: Point[]) => touchesZone(model, model.position, model.angle ?? 0, area);
    const rival = enemySeat(actor);
    const fallen = destroyedUnitKeys(turnStart, state, rival);
    const destroyed = (turnStart.models ?? []).some(model => model.owner === rival && model.wounds > 0 && fallen.has(unitOf(model)) &&
      (mission === 'Vanguard Operation' || onField(model) && terrain.some(area => within(model, area))));
    const nonHome = own - Number(homeHeld);
    amount = regular ? 4 * (mission === 'Search and Scour' ? nonHome : Number(nonHome > 0)) : 0;
    if (state.phase === 4) {
      amount += Number(destroyed) * 2;
      if (mission === 'Search and Scour') amount += Number(state.layout.objectives.some((goal, index) =>
        goal.name.startsWith('Центральная') && controls[index]?.controller === actor)) * 3;
      const action = frame.vanguardAction;
      const registered = state.vanguardOperations?.find(entry => entry.owner === actor && entry.turn === state.round * 2 + actor);
      const performed = registered ? registered.completed === true : !!(action &&
        vanguardOperationCompleted(state, actor, action));
      if (mission === 'Vanguard Operation' && performed) {
        amount += 4;
        details.push('Vanguard Operation · действие выполнено: +4 VP');
      }
    }
  }
  if (mission === 'Meatgrinder' || mission === "Destroyer's Wrath") {
    const wrath = mission === "Destroyer's Wrath";
    amount = regular && own > Number(homeHeld) ? 4 : 0;
    if (wrath && amount) details.push('Контроль цели вне домашней: +4 VP');
    if (wrath && regular && own > opposing) {
      amount += 6;
      details.push('Больше целей, чем у соперника: +6 VP');
    }
    if (state.phase === 4) {
      const rival = enemySeat(actor);
      const destroyed = destroyedUnitKeys(turnStart, state, rival).size;
      if (destroyed) {
        amount += 3;
        if (wrath) details.push('Уничтожено отрядов: ' + destroyed + ' · +3 VP');
      }
      if (state.round >= 2) {
        if (frame.previousTurnLosses !== undefined && destroyed > frame.previousTurnLosses) {
          amount += wrath ? 4 : 5;
          if (wrath) details.push('Уничтожено больше отрядов, чем потеряно в предыдущем ходу: +4 VP');
        }
        if (!wrath && controls[homeObjective(state, rival)]?.controller === actor) amount += 5;
      }
    }
  }
  const previous = state.scores?.[actor]?.primary ?? 0;
  const pack = state.missions?.pack.scoring;
  const spent = state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0;
  const attainable = Math.min(amount, (pack?.primaryMax ?? 45) - previous, (pack?.primaryPerRound ?? 15) - spent);
  if (attainable <= 0) return;
  const calculation = details.length ? details.join(' · ') + (attainable < amount ? ' · лимит: +' + attainable + ' VP' : '') :
    'контролирует целей: ' + own + ', соперник: ' + opposing;
  return describe({ type: 'proposeScore', category: 'primary', value: previous + attainable,
    reason: mission + ' · ' + calculation + ' · окно ' + movementPhaseKey(state) });
}

export function primaryScoringOption(state: Snapshot, actor: Seat, turnStart: Snapshot,
  history: Partial<ReturnType<typeof decisionHistory>> = {}, previousTurnStart?: Snapshot) {
  const action = primaryVP({ state, actor, turnStart, layouts: [], ...history,
    previousTurnLosses: previousTurnStart ? destroyedUnitKeys(previousTurnStart, turnStart, actor).size : history.previousTurnLosses })?.action;
  return action?.type === 'proposeScore' ? action : undefined;
}

// Search and Scour checks whole enemy units. The dividing line belongs
// to each closed territory for containment: a base tangent to the line is
// wholly inside, but a base which crosses it is not. Use the exact footprint
// projection (including rotating ovals and multi-part hulls), not a sampled outline.
function searchTerritoryClear(state: Snapshot, actor: Seat) {
  const measure = missionTerritory(state, actor)?.signedDistance ??
    outflankTerritoryDistance(state, enemySeat(actor))?.measure;
  if (!measure) return false;
  return ![...unitsOf((state.models ?? []).filter(onField), enemySeat(actor)).values()].some(unit =>
    unit.every(model => minimumFootprintProjection(model, measure) >= -1e-7));
}

export function endOfBattlePrimaryOption(state: Snapshot, actor: Seat, controls = effectiveControl(state)) {
  const mission = state.missions?.players?.[actor]?.primary;
  if (!mission || !state.layout) return;
  const ownsEnemyHome = controls[homeObjective(state, enemySeat(actor))]?.controller === actor;
  const ownsCentre = state.layout.objectives.some((goal, index) =>
    goal.name.startsWith('Центральная') && controls[index]?.controller === actor);
  const clearTerritory = mission === 'Search and Scour' && searchTerritoryClear(state, actor);
  const objectives = controls.filter(goal => goal.controller === actor).length;
  const tokens = (state.missionObjectiveTokens ?? []).filter(token => token.owner === actor);
  const enemyHome = homeObjective(state, enemySeat(actor));
  const intel = tokens.filter(token => token.kind === 'intel');
  const intelBonus = 5 * (Number(intel.length >= 3) + Number(intel.some(token => token.objective === enemyHome)));
  const rule = sensorRelicSecured(state,actor) ? [5, 'Единственный маркер операции и область без соперника'] as const :
    mission === 'Inescapable Dominion' && ownsEnemyHome ? [5, 'Контроль домашней цели соперника'] as const :
    mission === 'Punishment' && ownsEnemyHome ? [8, 'Контроль домашней цели соперника'] as const :
    (mission === 'Vital Link' || mission === 'Vanguard Operation') && ownsEnemyHome ? [10, 'Контроль домашней цели соперника'] as const :
    mission === 'Unstoppable Force' && ownsCentre ? [5, 'Контроль центральной цели'] as const :
    mission === 'Triangulation' && objectives >= 4 ? [10, 'Контроль четырёх или более целей'] as const :
    mission === 'Smoke and Mirrors' && tokens.filter(token => token.kind === 'decoy').length >= 4 ? [10, 'Четыре точки с Decoy'] as const :
    mission === 'Consecrate' && tokens.some(token => token.kind === 'consecrated' && token.objective === enemyHome) ? [5, 'Освящена домашняя цель соперника'] as const :
    mission === 'Gather Intel' && intelBonus ? [intelBonus, 'Токены Intelligence'] as const :
    mission === 'Search and Scour' && clearTerritory ? [5, 'На вашей территории нет полностью вошедших в неё отрядов противника'] as const : undefined;
  if (!rule) return;
  const points = Math.min(rule[0], (state.missions?.pack.scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0));
  if (points > 0) return { mission, points, reason: rule[1] };
}

export function objectiveMissionValues(state: Snapshot, actor: Seat) {
  const rival = enemySeat(actor);
  const controls = effectiveControl(state);
  const ownHome = homeObjective(state, actor), rivalHome = homeObjective(state, rival);
  const forecast = { ...state, round: Math.max(2, state.round), phase: state.round === 5 ? 4 : 0 } as Snapshot;
  const points = (seat: Seat, control: typeof controls) => {
    const turn = primaryVP({ state: forecast, turnStart: state, actor: seat, layouts: [] }, control)?.action;
    const regular = turn?.type === 'proposeScore' ? turn.value - (state.scores?.[seat]?.primary ?? 0) : 0;
    const final = endOfBattlePrimaryOption(state, seat, control)?.points ?? 0;
    return regular + final * (state.round >= 4 ? 1 : .25);
  };
  return controls.map((_, target) => {
    const neutral = controls.map(entry => entry.controller);
    const projected = neutral.map((owner, index) => owner ?? (index === ownHome ? actor : index === rivalHome ? rival : null));
    const open = projected.flatMap((owner, index) => owner === null && index !== target ? [index] : []);
    const scenarios = [neutral, projected, ...[actor, rival].map(first => projected.map((owner, index) => {
      const order = open.indexOf(index);
      return order < 0 ? owner : order % 2 ? enemySeat(first) : first;
    }))];
    const total = scenarios.reduce((sum, owners) => {
      const withTarget = controls.map((entry, index) => ({ ...entry, controller: index === target ? actor : owners[index] }));
      const withoutTarget = withTarget.map((entry, index) => index === target ? { ...entry, controller: null } : entry);
      const enemyTarget = withTarget.map((entry, index) => index === target ? { ...entry, controller: rival } : entry);
      return sum + points(actor, withTarget) - points(actor, withoutTarget) +
        (points(rival, enemyTarget) - points(rival, withoutTarget)) * .5;
    }, 0);
    return total / scenarios.length;
  });
}

function secondaryAward(state: Snapshot, actor: Seat, award: number, allowPartial = false) {
  const limits = state.missions?.pack.scoring;
  const remaining = (limits?.secondaryMax ?? 45) - (state.scores?.[actor]?.secondary ?? 0);
  const roundRemaining = state.finalScoring ? Infinity :
    (limits?.secondaryPerRound ?? Infinity) - (state.scoringByRound?.[actor]?.[String(state.round)]?.secondary ?? 0);
  const value = Math.min(award, remaining);
  // Automatic scoring may keep a Tactical card rather than spend it for a reduced award.
  if (!allowPartial && state.missions?.players?.[actor]?.mode === 'tactical' && state.round < 5 && value > roundRemaining) return 0;
  return Math.max(0, Math.min(value, roundRemaining));
}

function beaconDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const award = beaconSecondaryPoints(state, actor);
  const points = secondaryAward(state, actor, award, allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'beacon', points,
    reason: award === 5 ? 'Назначенный отряд вне своей территории' : 'Назначенный отряд вне своей зоны развёртывания' });
}

function cleanseDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const cleansed = cleansedObjectives(state, actor);
  if (!cleansed.length) return;
  const points = secondaryAward(state, actor, cleansed.length >= 2 ? 5 : 2, allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'cleanse', points,
    reason: 'Очищены цели: ' + cleansed.map(entry => state.layout!.objectives[entry.objective].name).join(', ') });
}

function plunderDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const points = secondaryAward(state, actor, plunderSecondaryPoints(state, actor), allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'plunder', points,
    reason: 'Plunder · действие выполнено на подложке вне своей территории' });
}

function secondaries(frame: Pick<DecisionFrame, 'state' | 'turnStart' | 'actor'>, own: Map<string, Unit>, sharedControl?: () => ReturnType<typeof effectiveControl>,
  allowPartial = false) {
  const { state, turnStart, actor } = frame;
  const mission = state.missions?.players?.[actor];
  if (!mission || state.phase !== 4) return [];
  const turn = state.round * 2 + state.active;
  const fixed = mission.mode === 'fixed';
  if (!secondaryAward(state, actor, 1, allowPartial)) return [];
  const out: Decision[] = [];
  const beacon = beaconDecision(state, actor, allowPartial);
  if (beacon) out.push(beacon);
  const cleanse = cleanseDecision(state, actor, allowPartial);
  if (cleanse) out.push(cleanse);
  const plunder = plunderDecision(state, actor, allowPartial);
  if (plunder) out.push(plunder);
  const add = (card: string, points: number, reason: string) => {
    if (points > 0 && mission.active.includes(card) && !mission.earned[card] && mission.scoredAt?.[card] !== turn) {
      const value = secondaryAward(state, actor, points, allowPartial);
      if (value) out.push(describe({ type: 'scoreSecondary', card, points: value, reason }));
    }
  };
  if (!fixed && state.layout) {
    const controls = sharedControl?.() ?? effectiveControl(state);
    if (mission.active.includes('display-of-might')) add('display-of-might', displayOfMightPoints(state, actor),
      'Больше отрядов целиком в нейтральной зоне');
    if (state.active !== actor || (state.round === 5 && state.active !== state.firstPlayer)) {
      const guarded = burdenGuardedObjectives(state, actor);
      add('burden-of-trust', burdenOfTrustPoints(state, actor), 'Охраняемые цели: ' +
        guarded.map(guard => state.layout!.objectives[guard.objective].name).join(', '));
      const stronghold = defendStrongholdPoints(state, actor, controls);
      add('defend-stronghold', stronghold, stronghold === 5 ? 'Домашняя цель удержана, врагов в деплое нет' : 'Домашняя цель удержана');
    }
    if (state.active === actor) {
      const tempting = mission.temptingTarget;
      if (mission.active.includes('a-tempting-target') && tempting !== undefined && state.layout.objectives[tempting]) {
        add('a-tempting-target', temptingTargetPoints(state, actor, controls),
          'Под контролем назначенная цель «' + state.layout.objectives[tempting].name + '»');
      }
      add('forward-position', forwardPositionPoints(state, actor, controls),
        'Взята домашняя цель противника или все цели расширения');
      add('secure-no-man-s-land', secureNoMansLandPoints(state, actor, controls),
        'Под контролем две цели в нейтральной зоне');
      const flank = outflankStatus(state, actor, own);
      if (flank.some(entry => entry.outside)) {
        const opposite = flank.some(a => a.outside && flank.some(b => a.unit !== b.unit && (a.edge ^ 1) === b.edge));
        add('outflank', opposite ? 5 : 3, opposite ? 'Отряды у противоположных краёв' : 'Отряд у края вне своей территории');
      }
    }
  }
  if (!fixed && state.active === actor && state.layout) {
    const centre = { x: 30, y: 22 };
    const eligible = (model: Positioned) => !model.battleShocked && !hasKeyword(model.keywords, 'AIRCRAFT');
    const enemy = (state.models ?? []).filter((model): model is Positioned => model.owner !== actor && onField(model));
    const nearCentre = (model: Positioned, range: number) =>
      exactFootprintPointDistance(model, centre) <= range + 1e-7;
    if (mission.active.includes('centre-ground') &&
        [...own.values()].some(unit => unit.every(eligible) && unit.some(model => nearCentre(model, 3))) &&
        !enemy.some(model => nearCentre(model, 3))) {
      add('centre-ground', enemy.some(model => nearCentre(model, 6)) ? 3 : 5, 'Центр прикрыт, вражеских моделей в центре нет');
    }
    const zone = state.layout.zones?.[state.setup?.defender === actor ? 'attacker' : 'defender'];
    if (zone) {
      const infiltrated = [...own.values()].filter(unit => unit.every(model =>
        eligible(model) && fitsZone(model, model.position, model.angle ?? 0, zone))).length;
      add('behind-enemy-lines', Math.min(5, infiltrated * 3), 'Отряды целиком в зоне развёртывания противника: ' + infiltrated);
    }
  }
  const enemyStarts = new Map<string, Model[]>();
  for (const model of turnStart.models ?? []) {
    if (model.owner !== actor) {
      const key = unitOf(model), group = enemyStarts.get(key) ?? [];
      group.push(model);
      enemyStarts.set(key, group);
    }
  }
  const enemyNow = new Map((state.models ?? []).filter(model => model.owner !== actor).map(model => [model.id, model.wounds]));
  const destroyedUnits = [...enemyStarts.values()].filter(unit => unit.some(model => model.wounds > 0) &&
    unit.every(model => enemyNow.get(model.id) === 0));
  if (!fixed) {
    const prisoners = destroyedEnemyUnitsThisTurn(state, actor, turnStart);
    add('no-prisoners', noPrisonersPoints(state, actor, turnStart),
      'Уничтожены отряды: ' + prisoners.map(unit => unit[0].unit).join(', ').slice(0, 175));
  }
  if (!fixed) {
    const onObjectives = overwhelmingForceDestroyedUnits(state, actor, turnStart);
    add('overwhelming-force', overwhelmingForcePoints(state, actor, turnStart),
      'Уничтожены отряды, начавшие ход у целей: ' + onObjectives.length);
  }
  const largeUnits = destroyedUnits.filter(unit => unit.filter(model => !turnStart.horrorSplitAdded?.includes(model.id)).length >= 13);
  if (largeUnits.length) {
    const reason = 'Уничтожены отряды с исходной численностью 13+ · ' + largeUnits.map(unit => unit[0].unit).join(', ');
    if (fixed && mission.active.includes('a-grievous-blow') && mission.scoredAt?.['a-grievous-blow'] !== turn) {
      const points = secondaryAward(state, actor, Math.min(largeUnits.length * 4,
        (state.missions?.pack.scoring?.fixedCardMax ?? 20) - (mission.earned['a-grievous-blow'] ?? 0)), allowPartial);
      if (points > 0) out.push(describe({ type: 'scoreSecondary', card: 'a-grievous-blow', points, reason }));
    } else if (!fixed) add('a-grievous-blow', 5, reason);
  }
  const characters = (turnStart.models ?? []).filter(model => model.owner !== actor && hasKeyword(model.keywords, 'CHARACTER'));
  const killedCharacters = characters.filter(model => model.wounds > 0 &&
    state.models?.some(current => current.id === model.id && current.wounds <= 0));
  if (!fixed && characters.length && (killedCharacters.length ||
      characters.every(model => state.models?.some(current => current.id === model.id && current.wounds <= 0)))) {
    add('assassination', 5, 'Уничтожены вражеские CHARACTER');
  }
  if (fixed && killedCharacters.length && mission.active.includes('assassination') && mission.scoredAt?.assassination !== turn &&
      (mission.earned.assassination ?? 0) < (state.missions?.pack.scoring?.fixedCardMax ?? 20)) {
    out.push(describe({ type: 'scoreSecondary', card: 'assassination',
      points: killedCharacters.reduce((total, model) => total + 3 + Number(model.maxWounds >= 4), 0),
      reason: 'Уничтожены CHARACTER · ' + killedCharacters.map(model => model.name).join(', ') }));
  }
  const destroyed = (turnStart.models ?? []).filter(model =>
    model.owner !== actor && model.maxWounds >= 10 && model.wounds > 0 &&
    state.models?.some(current => current.id === model.id && current.wounds <= 0));
  if (destroyed.length && mission.active.includes('bring-it-down') && mission.scoredAt?.['bring-it-down'] !== turn &&
    (!fixed || (mission.earned['bring-it-down'] ?? 0) < (state.missions?.pack.scoring?.fixedCardMax ?? 20))) {
    out.push(describe({ type: 'scoreSecondary', card: 'bring-it-down', points: fixed ? destroyed.length * 4 : 5,
      reason: 'Уничтожены модели с W10+ · ' + destroyed.map(model => model.name).join(', ') }));
  }
  if (state.active !== actor || !mission.active.includes('engage-on-all-fronts') ||
      mission.scoredAt?.['engage-on-all-fronts'] === turn ||
      (fixed && (mission.earned['engage-on-all-fronts'] ?? 0) >= (state.missions?.pack.scoring?.fixedCardMax ?? 20))) return out;
  const quarters = new Set<number>();
  for (const members of own.values()) {
    const quarter = unitQuarter(members);
    if (quarter >= 0) quarters.add(quarter);
  }
  if (quarters.size >= 3) out.push(describe({ type: 'scoreSecondary', card: 'engage-on-all-fronts',
    points: (quarters.size === 4 ? 4 : 2) + Number(!fixed), reason: 'Присутствие в четвертях · ' + quarters.size }));
  return out;
}

export function secondaryScoringOptions(state: Snapshot, actor: Seat, turnStart: Snapshot, sharedControl?: () => ReturnType<typeof effectiveControl>,
  { allowPartial = false } = {}) {
  return secondaries({ state, actor, turnStart }, unitsOf((state.models ?? []).filter(onField), actor), sharedControl, allowPartial)
    .flatMap(({ action }) => {
      if (action.type !== 'scoreSecondary') return [];
      const mission = state.missions?.players?.[actor];
      const cap = mission ? (secondaryCardMaximum(state.missions?.pack, mission.mode) ?? (mission.mode === 'fixed' ? 20 : Infinity)) - (mission.earned[action.card] ?? 0) : Infinity;
      const points = secondaryAward(state, actor, Math.min(action.points, cap), allowPartial);
      return points > 0 ? [{ ...action, points, reason: action.reason?.slice(0, 240) }] : [];
    });
}

export type MissionTradeEffect = { vp: number; own: number; deniedVP: number; denied: string[] };

export function withoutTradeUnit(state: Snapshot, unit: string): Snapshot {
  // This projection represents a destroyed unit leaving the field. Preserve
  // the actual snapshot; only simulate the qualifying Punishment exit.
  const turn = battleTurnIndex(state);
  let marks = state.punishmentMarks;
  for (const owner of [1, 2] as const) {
    const mark = marks?.[owner];
    if (!mark || turn < mark.turn || turn > mark.turn + 1 || !mark.present.includes(unit)) continue;
    marks = { ...marks, [owner]: { ...mark, present: mark.present.filter(id => id !== unit),
      departures: { ...mark.departures, [unit]: turn } } };
  }
  return { ...state, ...(marks !== state.punishmentMarks ? { punishmentMarks: marks } : {}),
    models: state.models?.map(model => unitOf(model) === unit ? { ...model, wounds: 0 } : model) };
}

// Compare the intact and projected boards through the same scoring windows.
// This is a conditional forecast: it doesn't assume another unobserved kill,
// unrevealed cards, or that the opponent actually leaves the board unchanged.
export function missionTradeForecast(frame: DecisionFrame): ((projected: Snapshot) => MissionTradeEffect) | undefined {
  const { state, actor, turnStart } = frame;
  if (!state.firstPlayer || !state.missions?.players || !state.layout || state.preBattle || state.finished || state.finalScoring) return;
  const opponent = enemySeat(actor);
  const nextSeat = enemySeat(state.active);
  const nextRound = state.round + Number(state.active !== state.firstPlayer);
  const scoreEnd = !(state.pending?.type === 'transition' && state.pending.missionsSettled);
  const futureCommand = nextSeat === opponent && nextRound >= 2 && nextRound < 5;
  if (!scoreEnd && !futureCommand) return;
  const total = (projected: Snapshot, end: Snapshot, seat: Seat, sharedControl: () => ReturnType<typeof effectiveControl>) => {
    const available = scoreEnd ? secondaryScoringOptions(end, seat, turnStart, sharedControl) : [];
    const cards = new Map<string, number>();
    let secondary = 0;
    const limit = Math.max(0, Math.min(
      (end.missions?.pack.scoring?.secondaryMax ?? 45) - (end.scores?.[seat]?.secondary ?? 0),
      (end.missions?.pack.scoring?.secondaryPerRound ?? Infinity) -
        (end.scoringByRound?.[seat]?.[String(end.round)]?.secondary ?? 0)));
    for (const option of available) {
      if (cards.has(option.card)) continue;
      const points = Math.min(option.points, limit - secondary);
      if (points <= 0) continue;
      cards.set(option.card, points);
      secondary += points;
    }
    const old = projected.scores?.[seat]?.primary ?? 0;
    const atEnd = scoreEnd && seat === end.active
      ? primaryVP({ ...frame, state: end, actor: seat, turnStart, ...(seat === actor ? {} : {
          primaryScored: false, previousTurnLosses: undefined, destroyedFromObjective: undefined,
          secureAssetObjective: undefined, secureAssetUnit: undefined, sabotageObjectives: undefined, vanguardAction: undefined,
        }) }, sharedControl())?.action : undefined;
    const offTurnPunishment = scoreEnd && seat !== end.active ? Math.max(0, Math.min(punishmentDeparturePoints(end, seat),
      (end.missions?.pack.scoring?.primaryMax ?? 45) - old,
      (end.missions?.pack.scoring?.primaryPerRound ?? 15) - (end.scoringByRound?.[seat]?.[String(end.round)]?.primary ?? 0))) : 0;
    const endPrimary = atEnd?.type === 'proposeScore' ? atEnd.value - old : offTurnPunishment;
    // The enemy's next Command starts before their next move. Don't credit
    // their end-of-turn scoring as if it could be awarded a second time.
    const command = futureCommand && seat === opponent
      ? { ...projected, active: seat, phase: 0, pending: null, round: nextRound } satisfies Snapshot : undefined;
    const deniedBeforeMove = command ? (primaryScoringOption(command, seat, command)?.value ?? old) - old : 0;
    return { current: endPrimary + secondary, next: deniedBeforeMove, cards };
  };
  const forBoth = (projected: Snapshot) => {
    // Both actors score over the identical immutable end-of-fight board.
    // Command uses a different board/time and must not reuse this cache.
    const end: Snapshot = { ...projected, phase: 4, pending: null };
    let control: ReturnType<typeof effectiveControl> | undefined;
    const sharedControl = () => control ??= effectiveControl(end);
    return [total(projected, end, actor, sharedControl), total(projected, end, opponent, sharedControl)] as const;
  };
  const [mine, enemy] = forBoth(state);
  return projected => {
    const [afterMine, afterEnemy] = forBoth(projected);
    const own = afterMine.current - mine.current;
    const deniedVP = enemy.current - afterEnemy.current + .75 * (enemy.next - afterEnemy.next);
    const denied = [...enemy.cards].filter(([card, points]) => points > (afterEnemy.cards.get(card) ?? 0)).map(([card]) => card);
    return { vp: own + deniedVP, own, deniedVP, denied };
  };
}

// Detect the only currently legal mission actor at useful held markers. A
// later move/reinforcement can replace it, so this is a small ordering bonus.
export function uniqueAssetActionTargets(state: Snapshot, actor: Seat) {
  const enemy = enemySeat(actor);
  const round = state.round + Number(state.active !== state.firstPlayer);
  const result = new Set<string>();
  if (state.active !== actor || !state.firstPlayer || round > 5 ||
      state.missions?.players?.[enemy]?.primary !== 'Secure Asset' ||
      (state.scores?.[enemy]?.primary ?? 0) >= (state.missions?.pack.scoring?.primaryMax ?? 45)) return result;
  const upcoming: Snapshot = { ...state, round, active: enemy, phase: 2, pending: null };
  const legal = objectiveMissionActions(upcoming, enemy);
  if (!legal.length) return result;
  const control = effectiveControl(upcoming);
  const performers = new Set(legal.filter(action => control[action.objective]?.controller === enemy)
    .map(action => action.unit));
  if (performers.size === 1) result.add([...performers][0]);
  return result;
}

export function tacticalCardsWithoutFutureTarget(state: Snapshot, actor: Seat, geometry = false) {
  const mission = state.missions?.players?.[actor];
  if (!mission) return [];
  const models = state.models ?? [];
  const enemy = models.filter(model => model.owner !== actor);
  const strength = new Map<string, number>();
  for (const model of enemy) {
    if (state.horrorSplitAdded?.includes(model.id)) continue;
    const unit = unitOf(model);
    strength.set(unit, (strength.get(unit) ?? 0) + 1);
  }
  return mission.active.filter(card => {
    if (mission.earned[card]) return false;
    if (card === 'beacon' && mission.beaconUnit) {
      return !models.some(model => model.owner === actor && unitOf(model) === mission.beaconUnit && model.wounds > 0);
    }
    if (geometry && card === 'plunder' && state.layout) return !plunderTerrainAreas(state, actor).length;
    if (card === 'bring-it-down') return !enemy.some(model => model.wounds > 0 && model.maxWounds >= 10);
    if (card === 'a-grievous-blow') return !enemy.some(model => model.wounds > 0 && (strength.get(unitOf(model)) ?? 0) >= 13);
    return false;
  });
}

// Compare compact legal follow-up arrivals before committing a tunnel position.
function tunnelFollowupPlacement(state: Snapshot, actor: Seat, choices: Point[]) {
  if (choices.length < 2 || !state.layout || !state.pendingTunnelMarker) return choices[0];
  const formation = state.setup?.formations?.[actor];
  if (!formation?.reserves.length) return choices[0];
  const board = (state.models ?? []).filter(onField);
  const controls = effectiveControl(state);
  const objectives = state.layout.objectives.flatMap((objective, index) => {
    const point = objectivePoint(objective);
    return point && controls[index]?.controller !== actor ? [{ objective, index, point }] : [];
  }).sort((a, b) => distance(a.point, choices[0]) - distance(b.point, choices[0])).slice(0, 3);
  const reserves = formation.reserves.filter(index => !state.arrivals?.[actor + '-' + index]).flatMap(index => {
    const unit = actor + '-' + index;
    const members = (state.models ?? []).filter(model => unitOf(model) === unit && model.owner === actor && model.wounds > 0);
    return members.length && members.every(model => !model.position) ? [{ index, members }] : [];
  }).slice(0, 2);
  if (!reserves.length || !objectives.length) return choices[0];

  const score = choices.map(() => 0);
  const ready = { ...state, pendingTunnelMarker: undefined };
  const previous = Object.values(state.tunnelMarkers ?? {}).filter(marker => marker.owner === actor);
  const enemyZone = state.layout.zones?.[state.setup?.defender === actor ? 'attacker' : 'defender'];
  const bounds = (n: number, high: number) => Math.max(2, Math.min(high - 2, Math.round(n / 2) * 2));
  const bestWithoutNew = new Map<number, number>();
  const seenByGoal = choices.map(() => new Map<number, number>());
  for (const { index, members } of reserves) for (const goal of objectives) {
    // Match the ordinary arrival evaluator’s grid. Negative offsets allow for
    // multiple rows expanding from the first base, not only a model at the marker.
    const aim = new Map<string, Point>();
    for (let dx = -6; dx <= 2; dx += 2) for (let dy = -6; dy <= 2; dy += 2) {
      const point = { x: bounds(goal.point.x + dx, 60), y: bounds(goal.point.y + dy, 44) };
      aim.set(point.x + ':' + point.y, point);
    }
    for (const point of aim.values()) {
      const positions = gridPositions(members, point);
      const projected = members.map((model, i) => ({ ...model, position: positions[i] }));
      if (!projected.some(model => onObjective(model, goal.objective))) continue;
      if (projected.some(model => {
        const angle = model.angle ?? 0;
        return !fitsBattlefield(model, model.position, angle) || overlapsAt(model, model.position, angle, board) ||
          validateTerrain(state.layout!, model, model.position, angle, []).length > 0 || !!reservePlacementDenial(state, model, model.position, angle);
      }) || coherenceViolations(projected).size) continue;
      const outsideTunnelScreen = projected.every(model => !enemyWithin(model, model.position, model.angle ?? 0, board, 6));
      const through = (marker: NonNullable<Snapshot['tunnelMarkers']>[string]) => outsideTunnelScreen &&
        projected.every(model => distance(model.position, marker.position) <= 10 &&
          !tunnelIngressPlacementIssue(ready, model, model.position, model.angle ?? 0, marker));
      const markerIndexes = choices.flatMap((position, i) => through({ owner: actor, position }) ? [i] : []);
      const regular = projected.every(model => {
        const angle = model.angle ?? 0;
        return !enemyWithin(model, model.position, angle, board, 8) && (formation.deepStrike?.includes(index) ||
          withinTableEdgeUnion(model, model.position, angle, 6) && (state.round >= 3 || !enemyZone ||
            canOutflankIntoEnemyZone(state, model.id) || !touchesZone(model, model.position, angle, enemyZone)));
      });
      const existing = regular || previous.some(through);
      if (!existing && !markerIndexes.length) continue;
      const placed = new Map(projected.map(model => [model.id, model]));
      const after = effectiveControl({ ...ready, models: (state.models ?? []).map(model => placed.get(model.id) ?? model) })[goal.index];
      if (after?.controller !== actor) continue;
      const gain = 3 + Math.min(5, after.oc[actor] - (controls[goal.index]?.oc[actor] ?? 0));
      if (existing) bestWithoutNew.set(goal.index, Math.max(bestWithoutNew.get(goal.index) ?? 0, gain));
      for (const i of markerIndexes) seenByGoal[i].set(goal.index, Math.max(seenByGoal[i].get(goal.index) ?? 0, gain));
    }
  }
  for (let i = 0; i < choices.length; i++) score[i] = Math.max(0, ...[...seenByGoal[i]].map(([goal, gain]) =>
    gain - (bestWithoutNew.get(goal) ?? 0)));
  const winner = score.indexOf(Math.max(...score));
  return score[winner] > score[0] ? choices[winner] : choices[0];
}

// A narrow, conservative use of Death From Below. A pickup is valuable
// when a free Deep Strike can reach a currently unheld objective that is
// beyond a normal move, without abandoning any physically held objective.
// This is a feasible next-turn landing witness, not pre-awarded VP.
function ravenerMissionLanding(state: Snapshot, actor: Seat, members: Unit) {
  if (!state.layout || state.round >= 5 || !members.length ||
      !members.some(model => hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Death From Below')) ||
      unitStartedAction(state, unitOf(members[0])) ||
      members.some(model => engaged(model, (state.models ?? []).filter(onField).filter(piece => piece.owner !== actor)))) return false;
  const key = unitOf(members[0]);
  const rest = (state.models ?? []).filter(onField).filter(model => unitOf(model) !== key);
  const enemies = rest.filter(model => model.owner !== actor);
  const before = effectiveControl(state);
  const projected = withoutTradeUnit(state, key);
  const after = effectiveControl(projected);
  // Sticky control alone is not proof that the remaining army can hold.
  if (before.some((goal, i) => goal.controller === actor && goal.contributing.some(id => id.startsWith(key + '-')) &&
      (after[i].controller !== actor || !after[i].contributing.some(id => id.startsWith(actor + '-')) ||
       after[i].oc[actor] <= after[i].oc[enemySeat(actor)]))) return false;
  const reachable = Math.max(...members.map(model => movementCharacteristic(state, model, true)));
  return state.layout.objectives.some((objective, index) => {
    if (before[index].controller === actor || members.some(model => distanceToObjective(model, objective) <= reachable + 1)) return false;
    const center = objectivePoint(objective);
    if (!center) return false;
    for (const dx of [0, -2, 2, -4, 4]) for (const dy of [0, -2, 2, -4, 4]) {
      const positions = gridPositions(members, { x: center.x + dx, y: center.y + dy });
      const placed = members.map((model, i) => ({ ...model, position: positions[i] }));
      if (!placed.some(model => onObjective(model, objective)) || coherenceViolations(placed).size ||
          placed.some(model => !fitsBattlefield(model, model.position, model.angle ?? 0) ||
            overlapsAt(model, model.position, model.angle ?? 0, rest) ||
            overlapsAt(model, model.position, model.angle ?? 0, placed) ||
            enemyWithin(model, model.position, model.angle ?? 0, rest, 8) ||
            validateTerrain(state.layout!, model, model.position, model.angle ?? 0, []).length ||
            reservePlacementDenial(state, model, model.position, model.angle ?? 0))) continue;
      const landed = { ...state, models: (state.models ?? []).map(model => placed.find(piece => piece.id === model.id) ?? model) };
      const goal = effectiveControl(landed)[index];
      if (goal.controller === actor && goal.oc[actor] > goal.oc[enemySeat(actor)] &&
          !rangedThreat(state, { members: placed }, enemies, rest, false).direct) return true;
    }
    return false;
  });
}

function arrivals(frame: DecisionFrame, deffFromShadows?: ReturnType<typeof deffFromShadowsOptions>, ingress = false): Decision[] {
  const { state, actor } = frame;
  const formation = state.setup?.formations?.[actor];
  const layout = state.layout;
  if (!formation || !layout) return [];
  const models = state.models ?? [];
  const onBoard = models.filter(onField);
  const controls = effectiveControl(state);
  const home = homeObjective(state, actor);
  const homeValue = homeDefenseValue(state, actor);
  const enemy = onBoard.filter(model => model.owner !== actor);
  const rivals = [...unitsOf(enemy, enemySeat(actor)).values()];
  const learned = (frame.tacticalPolicy ?? activeTacticalPolicy).aowPositioning && !ingress;
  const guard = learned ? rearDefense(state, actor, unitsOf(onBoard, actor), enemy, true) : undefined;
  const arrivalCards = learned ? actionableTacticalCards(state, actor)
    .filter(card => ['centre-ground', 'outflank', 'behind-enemy-lines', 'engage-on-all-fronts'].includes(card)) : [];
  const placementVP = (board: Snapshot) => secondaryScoringOptions({ ...board, phase: 4 }, actor, frame.turnStart)
    .filter(card => arrivalCards.includes(card.card)).reduce((sum, card) => sum + card.points, 0);
  const beforeArrival = arrivalCards.length ? placementVP(state) : 0;
  const out: { value: number; decision: Decision }[] = [];
  for (const index of formation.reserves) {
    const unit = actor + '-' + index;
    if (state.arrivals?.[unit] || deffFromShadows && !deffFromShadows.has(unit)) continue;
    const members = models.filter(model => unitOf(model) === unit && model.wounds > 0);
    if (!members.length || members.some(model => model.position)) continue;
    if (state.round < 2 && !deffFromShadows && !mayEnterReserveInFirstRound(state, unit)) continue;
    const option = ingress ? rapidIngressOptions(state, actor, members[0].id).filter(entry => !entry.beacon)
      .sort((a, b) => a.cost - b.cost)[0] : undefined;
    if (ingress && (!option || option.cost && (state.scores?.[actor]?.cp ?? 0) < 2 && state.round < 3)) continue;
    const deep = formation.deepStrike?.includes(index);
    const tunnels = !ingress && !deffFromShadows ? tunnelIngressOptions(state, actor, unit) : [];
    const zone = layout.zones?.[state.setup?.defender === actor ? 'attacker' : 'defender'];
    const points = Array.from({ length: 29 }, (_, x) =>
      Array.from({ length: 21 }, (_, y) => ({ x: 2 + x * 2, y: 2 + y * 2 }))).flat();
    const role = rosterRoles(state).get(unit);
    const mobileHunter = members.some(model => hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Subterranean Hunter'));
    const markers = layout.objectives.flatMap((objective, number) => {
      if (number === home && homeValue.primary + homeValue.tactical + homeValue.denial === 0) return [];
      const point = objectivePoint(objective);
      if (!point) return [];
      const staffed = controls[number]?.controller === actor && controls[number]?.contributing.some(id => {
        const model = onBoard.find(piece => piece.id === id);
        return model && model.owner === actor && !model.battleShocked && !engaged(model, enemy) &&
          !advanceFor(state, model.id) && !fallBackFor(state, model.id);
      });
      return [{ point, objective, staffed }];
    });
    const assaultTargets = role?.melee || mobileHunter ? rivals.filter(group => !mobileHunter ||
      group.length <= 3 && !hasKeyword(group[0].keywords, 'VEHICLE', 'MONSTER', 'SPORE MINES'))
      .map(group => ({ group, value: Math.min(1, meleePotential(state,
        members.map(model => ({ ...model, position: group[0].position })), group) /
        group.reduce((sum, model) => sum + model.wounds, 0)) * (unitPoints(state, group[0]) ?? 100) })) : [];
    const budget = Math.min(...members.map(model => movementCharacteristic(state, model)));
    const priority = (point: Point) => Math.max(0, ...markers.filter(marker => !mobileHunter || !marker.staffed)
      .map(marker => (marker.staffed ? 1 : 5) - distance(marker.point, point) * .32),
      ...assaultTargets.map(({ group, value }) => Math.min(value / 16, 7) -
        Math.min(...group.map(target => distance(target.position, point))) * .33));
    points.sort((a, b) => priority(b) - priority(a));
    let accepted = 0;
    for (const point of points) {
      const positions = gridPositions(members, point);
      if (members.some((model, i) => {
        const position = positions[i];
        const angle = model.angle ?? 0;
        return !fitsBattlefield(model, position, angle) || overlapsAt(model, position, angle, onBoard) ||
          validateTerrain(layout, model, position, angle, []).length > 0 ||
          !!reservePlacementDenial(state, model, position, angle);
      })) continue;
      const regular = members.every((model, i) => {
        const position = positions[i], angle = model.angle ?? 0;
        return !enemyWithin(model, position, angle, onBoard, 8) && (deep ||
          withinTableEdgeUnion(model, position, angle, 6) && (state.round >= 3 || !zone ||
            canOutflankIntoEnemyZone(state, model.id) || !touchesZone(model, position, angle, zone)));
      });
      const tunnelMarker = !regular && tunnels.find(([, marker]) => members.every((model, i) =>
        !tunnelIngressPlacementIssue(state, model, positions[i], model.angle ?? 0, marker)));
      if (!regular && !tunnelMarker) continue;
      const projected = members.map((model, i) => ({ ...model, position: positions[i] }));
      const mission = Math.max(0, ...markers.filter(marker => !mobileHunter || !marker.staffed).map(marker =>
        projected.some(model => onObjective(model, marker.objective)) ? (marker.staffed ? 1 : 5) : 0));
      const attack = Math.max(0, ...assaultTargets.map(({ group, value }) => {
        const gap = Math.min(...projected.flatMap(model => group.map(target => baseDistance(model, target))));
        const chance = chargeChance(gap - 2);
        return value / 15 * (mobileHunter && !ingress ? chance : Math.max(chance, .6 * chargeChance(gap - budget - 2)));
      }));
      if (mobileHunter && state.round < 5 && !mission && attack < 2.5) continue;
      const risk = rangedThreat(state, { members: projected }, enemy, onBoard, false);
      if (ingress && (risk.direct || attack + mission < 2.5)) continue;
      if (mobileHunter && state.round < 5 && (risk.direct >= 2 || !mission && risk.direct >= 1 && attack < 6)) continue;
      const payoff = arrivalCards.length ? Math.max(0, placementVP({ ...state, models: models.map(model =>
        projected.find(member => member.id === model.id) ?? model) }) - beforeArrival) : 0;
      const screening = guard?.samples && role?.action ? guard.screenDelta(unit, [], projected) : 0;
      const value = mission + attack - risk.direct * 1.1 - risk.afterMove * .4 + priority(point) * .25 +
        Math.min(5, payoff) * 1.3 + screening * 3;
      out.push({ value, decision: describe({ type: 'arriveUnit', id: members[0].id,
        deffFromShadows: deffFromShadows ? true : undefined,
        tunnelMarker: tunnelMarker ? tunnelMarker[0] : undefined,
        rapidIngress: option ? { rule: option.rule, discount: option.discount } : undefined,
        placements: members.map((model, i) => ({ id: model.id, position: positions[i], angle: model.angle })) },
      (option?.label ?? (tunnelMarker ? 'Выход через Tunnel Marker' : 'Выход из резерва')) + ' · ' + members[0].unit + ' · ' +
        (payoff ? 'открывает начисление Tactical: ' + payoff + ' VP' : attack > mission ? 'позиция для атаки' :
        mission ? 'свободная задача миссии' : 'позиция для следующего хода')) });
      if (++accepted >= 12) break;
    }
    // Starting reserves expire after round three. If the normal two-inch grid and
    // roughly square formation find no placement, search compact edge formations
    // rather than losing a live unit to a sampling artefact. All results still
    // pass the ordinary engine's action validation.
    if (accepted || ingress || deffFromShadows || state.round !== 3 ||
        !state.startingReserves?.includes(unit)) continue;
    const edgePoints = new Map<string, Point>();
    for (let inward = 1; inward < 6; inward++) {
      for (let along = 1; along < 60; along++) for (const y of [inward, 44 - inward]) {
        edgePoints.set(along + ':' + y, { x: along, y });
      }
      for (let along = 1; along < 44; along++) for (const x of [inward, 60 - inward]) {
        edgePoints.set(x + ':' + along, { x, y: along });
      }
    }
    const pointsNearMission = [...edgePoints.values()].sort((a, b) => priority(b) - priority(a));
    const columns = [...new Set([Math.ceil(Math.sqrt(members.length)), Math.min(2, members.length), members.length])];
    let rescues = 0;
    rescue: for (const heading of [0, 90, 180, 270]) for (const width of columns) for (const point of pointsNearMission) {
      const places = gridPositions(members, point, width, heading);
      const projected = members.map((model, i) => ({
        ...model, position: places[i], angle: ((model.angle ?? 0) + heading) % 360,
      }));
      if (projected.some(model => !fitsBattlefield(model, model.position, model.angle) ||
          !deep && !withinTableEdgeUnion(model, model.position, model.angle, 6) ||
          overlapsAt(model, model.position, model.angle, onBoard) ||
          enemyWithin(model, model.position, model.angle, onBoard, 8) ||
          validateTerrain(layout, model, model.position, model.angle, []).length ||
          reservePlacementDenial(state, model, model.position, model.angle))) continue;
      if (coherenceViolations(projected).size ||
          projected.some(model => overlapsAt(model, model.position, model.angle, projected))) continue;
      const risk = rangedThreat(state, { members: projected }, enemy, onBoard, false);
      out.push({ value: 12 + (role?.points ?? 100) / 80 + priority(point) * .4 - risk.direct * .6 - risk.afterMove * .2,
        decision: describe({ type: 'arriveUnit', id: members[0].id,
          placements: projected.map(model => ({ id: model.id, position: model.position, angle: model.angle })) },
        'Последнее окно резерва · ' + members[0].unit + ' · компактное размещение') });
      if (++rescues >= 5) break rescue;
    }
  }
  return out.sort((a, b) => b.value - a.value).slice(0, 24).map(option => option.decision);
}

function transportPlans(state: Snapshot, actor: Seat, rivals: Map<string, Unit>, scouting = false,
  movementOptions: Decision[] = [], actionPassengerDelivery = false, protectiveEscorts = false): Decision[] {
  const formation = state.setup?.formations?.[actor];
  if (!formation?.passengers.length || !state.layout) return [];
  const layout = state.layout;
  const models = state.models ?? [];
  const onBoard = models.filter(onField);
  const enemies = [...rivals.values()].flat();
  const roles = rosterRoles(state);
  const escortEvaluator = protectiveEscorts && !scouting ? rangedThreatEvaluator(state, enemies, false) : undefined;
  const bosses = escortEvaluator ? onBoard.filter(model => model.owner === actor && isBossOfDaHunt(state, model)) : [];
  const orders: { value: number; decision: Decision }[] = [];
  for (const { unit: index, transport } of formation.passengers) {
    const unit = actor + '-' + index;
    const carrier = onBoard.find(model => model.id === transport);
    const cargo = models.filter(model => unitOf(model) === unit && model.wounds > 0);
    if (!carrier || !cargo.length || cargo.some(model => model.position) || state.arrivals?.[unit] ||
        advancedTransportDisembarkIssue(state, carrier, unit) || engaged(carrier, enemies)) continue;
    const combat = !scouting && cargo.length === 1 ? combatDisembarkOption(state, actor, cargo[0].id) : undefined;
    if (combat?.tactical === null) {
      const available = emergencyCircularLanding(state, cargo[0], carrier);
      if (available && !available.engaged) {
        const action = combat.rolled ? { type: 'arriveUnit' as const, id: cargo[0].id, mode: 'combat' as const,
          placements: [{ id: cargo[0].id, position: available.position, angle: available.angle }] } : { type: 'rollCombatDisembark' as const, id: cargo[0].id };
        if (combat.rolled) return [describe(action, 'Завершить Combat Disembark')];
        orders.push({ value: 2.5, decision: describe(action, 'Tactical Disembark невозможна · Combat Disembark') });
      }
    }
    const role = roles.get(unit);
    const mandatory = !scouting && assaultIngressCarrier(state, carrier);
    const objectives = layout.objectives.flatMap((objective, i) => {
      const point = objectivePoint(objective);
      return point && i !== homeObjective(state, actor) ? [{ point, objective }] : [];
    });
    const deliverAction = actionPassengerDelivery && !scouting && !!role?.action &&
      state.missions?.players?.[actor]?.primary === 'Secure Asset';
    const controlBefore = deliverAction ? effectiveControl(state) : [];
    const delivery = deliverAction ? objectives.filter(({ objective }) => {
      const current = controlBefore[layout.objectives.indexOf(objective)];
      // Do not divert the passenger from a genuinely defended marker or duplicate an existing performer.
      return current?.controller !== enemySeat(actor) && !current?.contributing.some(id => id.startsWith(actor + '-') &&
        id !== carrier.id && rosterRoles(state).get(id.split('-').slice(0, 2).join('-'))?.action);
    }).sort((a,b) => distance(a.point, carrier.position) - distance(b.point, carrier.position)).slice(0,2) : [];
    const goals = [...rivals.values()].map(group => {
      const victim = group[0];
      const damage = cargo.some(model => canFightAircraft(model, victim)) ?
        meleePotential(state, cargo.map(model => ({ ...model, position: carrier.position })), group) : 0;
      const points = unitPoints(state, victim) ?? 100;
      const value = Math.min(1, damage / group.reduce((sum, model) => sum + model.wounds, 0)) * points / 10 *
        (role?.specialist === targetClass(group) ? 1.25 : 1);
      return { group, victim, value };
    }).filter(goal => goal.value >= 1.5).sort((a, b) =>
      b.value - a.value + (distance(carrier.position, a.victim.position) - distance(carrier.position, b.victim.position)) / 8).slice(0, 3);
    const focus = goals[0]?.victim.position ?? objectives.sort((a, b) =>
      distance(a.point, carrier.position) - distance(b.point, carrier.position))[0]?.point ?? (mandatory ? carrier.position : undefined);
    if (!focus) continue;
    const budget = Math.min(...cargo.map(model => movementCharacteristic(state, model)));
    const moved = transportArrival(state, carrier).moved;
    const others = onBoard.filter(model => model.id !== carrier.id);
    function landingAt(hull: Positioned, rapid: boolean) {
      const board = [...others, hull];
      let best: { value: number; label: string; members: Unit } | undefined;
      const corners = outline(hull, hull.position);
      const bearing = Math.atan2(focus.y - hull.position.y, focus.x - hull.position.x);
      const widths = [...new Set([Math.ceil(Math.sqrt(cargo.length)), Math.min(8, cargo.length)])];
      const headings = [...Array.from({ length: 8 }, (_, i) => bearing + i * Math.PI / 4),
        ...Array.from({ length: 4 }, (_, i) => ((hull.angle ?? 0) + i * 90) * Math.PI / 180)];
      const embarkBoard = { ...state, models: board };
      const escortRisks = escortEvaluator ? bosses.filter(boss => baseDistance(hull, boss) <= 9 &&
        !loneOperativeDistance(embarkBoard, [boss])).map(boss => ({
          boss, models: board.filter(member => member.id !== boss.id),
        })).map(entry => ({...entry, before: escortEvaluator({members:[entry.boss]},entry.models)}))
        .filter(({ before }) => before.direct > 0 || before.afterMove > 0) : [];
      const placements = headings.flatMap(direction => {
        const x = Math.cos(direction), y = Math.sin(direction);
        const edge = Math.max(...corners.map(point => (point.x - hull.position.x) * x + (point.y - hull.position.y) * y));
        const facing = direction * 180 / Math.PI - 90;
        return widths.flatMap(columns => [.025, .6].map(offset => {
          const firstRow = Math.max(...cargo.slice(0, columns).map(model =>
            model.shape === 'round' ? model.width / 50.8 : radius(model)));
          const depth = edge + firstRow + offset;
          const point = { ...hull.position, x: hull.position.x + x * depth, y: hull.position.y + y * depth };
          const grid = gridPositions(cargo, point, columns, facing);
          const edgeModel = grid[columns - 1];
          return grid.map(position => ({ ...position,
            x: position.x - (edgeModel.x - point.x) / 2, y: position.y - (edgeModel.y - point.y) / 2 }));
        }));
      });
      const rectangularPlacements = placements.length;
      if (escortRisks.length && cargo.length >= 6 && cargo.length <= 14) {
        // A rectangular block cannot always keep ten bases close enough to the hull.
        // Search arcs along its perimeter, then apply the same geometry and coherence rules.
        const directions = headings.slice(0, 8);
        for (const direction of directions) for (const span of [Math.PI, 1.45 * Math.PI, 2 * Math.PI]) {
          const divisor = span === 2 * Math.PI ? cargo.length : cargo.length - 1;
          for (const offset of [.12, .45]) placements.push(cargo.map((model, i) => {
            const theta = direction - span / 2 + span * i / divisor;
            const x = Math.cos(theta), y = Math.sin(theta);
            const edge = Math.max(...corners.map(point => (point.x - hull.position.x) * x + (point.y - hull.position.y) * y));
            const piece = model.shape === 'round' ? model.width / 50.8 : radius(model);
            return { ...hull.position, x: hull.position.x + x * (edge + piece + offset),
              y: hull.position.y + y * (edge + piece + offset) };
          }));
        }
      }
      for (const [index, positions] of placements.entries()) {
        const perimeter = index >= rectangularPlacements;
        const members = cargo.map((model, i) => ({ ...model, position: positions[i] }));
        if (perimeter && members.some(model => overlapsAt(model, model.position, model.angle ?? 0, members))) continue;
        if (coherenceViolations(members).size || members.some(model =>
          !fitsBattlefield(model, model.position, model.angle ?? 0) ||
          overlapsAt(model, model.position, model.angle ?? 0, board) ||
          mandatory && enemyWithin(model, model.position, model.angle ?? 0, board, 8) ||
          disembarkIssues(model, model.position, model.angle ?? 0, hull, rapid ? 'rapid' : 'tactical', board,
            raiderDisembarkDistance(state, hull.id, unit)).length ||
          validateTerrain(layout, model, model.position, model.angle ?? 0, []).length)) continue;
        const projected: Snapshot = { ...state, models: [...board, ...members], preBattle: undefined, active: actor, phase: 3 };
        const canCharge = !rapid && !declareChargeIssue(projected, actor, members);
        const canAdvance = canCharge && !advanceIssue({ ...projected, phase: 1 }, actor, members[0].id) &&
          !declareChargeIssue({ ...projected, advances: { ...state.advances, [unit]: { roll: 3, turn: cpTurn(projected) } } }, actor, members);
        const targetOptions = canCharge ? goals.flatMap(({ group, victim, value }) => {
          if (thrillSeekersTargetIssue(projected, members[0], unitOf(victim))) return [];
          const lead = members.reduce((a, b) => baseDistance(a, victim) < baseDistance(b, victim) ? a : b);
          const gap = Math.min(...group.map(target => baseDistance(lead, target)));
          const travel = (allowance: number) => {
            const usable = Math.min(allowance, Math.max(0, gap - 2.1));
            const bearing = Math.atan2(victim.position.y - lead.position.y, victim.position.x - lead.position.x);
            const point = { ...lead.position, x: lead.position.x + usable * Math.cos(bearing),
              y: lead.position.y + usable * Math.sin(bearing) };
            return fitsBattlefield(lead, point, lead.angle ?? 0) &&
              !overlapsAt(lead, point, lead.angle ?? 0, board) &&
              !validateTerrain(layout, lead, point, lead.angle ?? 0, []).length ? usable : 0;
          };
          const normal = chargeChance(gap - travel(budget) - 2);
          const advanced = canAdvance ? [1, 2, 3, 4, 5, 6].reduce((sum, roll) =>
            sum + chargeChance(gap - travel(budget + roll) - 2), 0) / 6 : 0;
          const chance = Math.max(normal, advanced);
          return [{ value: value * chance, label: victim.unit + ' · чардж ' +
            Math.round(chance * 100) + '%' + (advanced > normal ? ' с Advance' : '') }];
        }) : [];
        const objectiveOptions = objectives.map(({ objective }) => {
          const gap = Math.min(...members.map(model => distanceToObjective(model, objective)));
          return { value: gap <= .01 ? (role?.action ? 4 : 2) :
            !rapid && gap <= budget ? (role?.action ? 2.6 : 1.5) : 0,
          label: 'цель миссии' };
        });
        const ranged = role && !role.melee ? Math.min(4, firingOpportunity(projected, members[0], [...rivals.values()])) : 0;
        const landingAction = delivery.length ? objectiveMissionActions({ ...projected, phase: 2 }, actor, unit)
          .find(({ objective }) => delivery.some(entry => entry.objective === layout.objectives[objective]) &&
            effectiveControl(projected)[objective]?.controller === actor) : undefined;
        const actionOption = landingAction ? [{ value: 7.5,
          label: 'доставить исполнителя Secure Asset · ' + layout.objectives[landingAction.objective].name }] : [];
        const option = [...targetOptions, ...objectiveOptions, ...actionOption, { value: ranged, label: 'позиция для стрельбы' }]
          .sort((a, b) => b.value - a.value)[0];
        const escort = escortEvaluator ? Math.min(5, escortRisks.reduce((sum, { boss, models, before }) => {
          if (!loneOperativeDistance(projected, [boss])) return sum;
          const after = escortEvaluator({ members: [boss] }, [...models, ...members]);
          return sum + Math.max(0, 2.1 * (before.direct - after.direct) + .8 * (before.afterMove - after.afterMove));
        }, 0)) : 0;
        // Additional formations belong to the escort tactic only. Do not silently change ordinary
        // attack-first landing choices when the alternative formation does not protect the boss.
        if (perimeter && escort < 1) continue;
        if (!option?.value && !mandatory && !escort || (best && best.value >= option.value + escort)) continue;
        const exposed = rangedThreat(state, { members }, enemies, board, false);
        const value = option.value + escort - exposed.direct * (canCharge ? .55 : .95) - exposed.afterMove * .18;
        const label = escort >= 1 ? (option.value > 0 ? option.label + ' · ' : '') + 'прикрывает Beastboss от дальнего огня' : option.label;
        if (!best || value > best.value) best = { value, label, members };
      }
      return best;
    }
    const landing = landingAt(carrier, moved && !scouting);
    const hullRisk = (hull: Positioned) => {
      const risk = rangedThreat(state, { members: [hull] }, enemies, others, false);
      const chargeExposure = Math.max(0, ...enemies.filter(model =>
        rosterRoles(state).get(unitOf(model))?.melee).map(model =>
        chargeChance(baseDistance(hull, model) - movementCharacteristic(state, model) - 2)));
      return risk.direct * .85 + risk.afterMove * .22 + chargeExposure * (scouting && state.firstPlayer === actor ? .55 : 1.2);
    };
    if (!scouting && landing && (mandatory || landing.value >= (moved ? 3 : 1.7))) {
      const rapidDeployment = hasModelRule(boardModelProfile(state, carrier) ?? { keywords: [] }, 'Rapid Deployment') &&
        assaultVehicleMode(state, carrier, unitOf(cargo[0])) === 'shock';
      orders.push({ value: landing.value + (moved ? 0 : 2), decision: { transportIntent: { carrier: unitOf(carrier), passenger: unit },
        ...describe({
        type: 'arriveUnit', id: cargo[0].id, mode: mandatory && mandatory !== 'Aerial Seeding' ? 'assault' :
          rapidDeployment ? 'shock' : moved ? 'rapid' : 'tactical',
        placements: landing.members.map(model => ({ id: model.id, position: model.position, angle: model.angle })),
      }, 'Высадить ' + cargo[0].unit + ' из ' + carrier.unit + ' → ' + landing.label) } });
    }
    if (moved || arrivalBlocksMovement(state, unitOf(carrier))) continue;
    const range = scouting ? scoutRange(state, actor, [carrier]) : movementCharacteristic(state, carrier) + (advanceFor(state, carrier.id) ?? 0);
    if (!range) continue;
    const baseline = landing?.value ?? 0;
    const currentRisk = hullRisk(carrier);
    const routes = movementOptions.flatMap<{ action: Action; position: Point; angle?: number; waypoints: Point[] }>(({ action }) => {
      if (action.type === 'moveUnit' && action.id === carrier.id) {
        return [{ action, position: action.position, angle: carrier.angle, waypoints: action.waypoints ?? [] }];
      }
      if (action.type !== 'reformUnit' || action.id !== carrier.id || action.moves.length !== 1) return [];
      const move = action.moves[0];
      return [{ action, position: move.position, angle: move.angle ?? carrier.angle, waypoints: move.waypoints ?? [] }];
    });
    const translations = [focus, ...delivery.map(goal => goal.point)].flatMap(point =>
      sampleDestinations(carrier.position, range - .05, point, 8)).map(position => ({
      action: { type: 'moveUnit', id: carrier.id, position } satisfies Action, position, angle: carrier.angle, waypoints: [],
    }));
    for (const { action, position, angle, waypoints } of [...routes, ...translations]) {
      const hull = { ...carrier, position, angle };
      if (!fitsBattlefield(hull, position, angle ?? 0) || overlapsAt(hull, position, angle ?? 0, others) ||
          engaged(hull, enemies) || advanceFor(state, carrier.id) && bioMinefieldBlocksAdvance(state, hull) ||
          validateTerrain(layout, carrier, position, angle ?? 0, waypoints).length ||
          !scouting && normalMoveCrossesEnemy(state, carrier, position, angle ?? 0, waypoints) ||
          scouting && scoutDraftIssues(state, [carrier], range, { [carrier.id]: { position } }).issues.size) continue;
      const forecast = landingAt(hull, false);
      const gain = (forecast?.value ?? 0) - baseline;
      const progress = (distance(carrier.position, focus) - distance(position, focus)) / range;
      const missionApproach = forecast && delivery.length ? Math.max(0, ...delivery.map(({ point, objective }) => {
        const before = distance(carrier.position, point), after = distance(hull.position, point);
        const passengerGap = Math.min(...forecast.members.map(model => distanceToObjective(model, objective)));
        if (before - after < 2 || passengerGap > budget + range || state.round >= 5) return 0;
        const enemyNear = enemies.some(enemy => distanceToObjective(enemy, objective) <= 8);
        return enemyNear ? 0 : Math.min(4, (before - after) * .3 + (passengerGap <= budget ? 1 : 0));
      })) : 0;
      const value = gain * (scouting ? 1.25 : .65) + progress + missionApproach + currentRisk - hullRisk(hull);
      if (value < .1 || !scouting && landing && landing.value >= 3 && value < landing.value + 2) continue;
      orders.push({ value, decision: { transportIntent: { carrier: unitOf(carrier), passenger: unit },
        ...describe(scouting ? {
        type: 'scoutMove', id: carrier.id, moves: [{ id: carrier.id, position }],
      } : action,
      (scouting ? 'Scout · ' : 'Подготовить высадку · ') + carrier.unit + ' с ' + cargo[0].unit +
        ' → ' + (missionApproach > 0 ? 'подвезти исполнителя Secure Asset' : forecast?.label ?? 'подготовка высадки')) } });
    }
  }
  return orders.sort((a, b) => b.value - a.value).slice(0, 10).map(order => order.decision);
}

function emergencyDisembark(state: Snapshot, carrier: Positioned, unit: string) {
  const models = state.models ?? [];
  const members = models.filter(model => unitOf(model) === unit && !model.position && model.wounds > 0);
  if (!members.length) return [];
  const noPlacement = () => casualtyOrder(state, members).map(model =>
    describe({ type: 'destroyUnplacedPassenger', id: model.id }, 'Аварийная высадка · нет допустимого размещения'));
  if (members.length === 1) {
    const certain = emergencyCircularLanding(state, members[0], carrier);
    if (certain === null) return noPlacement();
    if (certain) return [describe({ type: 'arriveUnit', id: members[0].id, mode: 'combat',
      placements: [{ id: members[0].id, position: certain.position, angle: certain.angle }] },
    'Аварийно высадить ' + members[0].unit + ' из уничтоженного ' + carrier.unit + ' перед Deadly Demise')];
  }
  const out: Decision[] = [];
  let best = Infinity;
  for (const { placements, engaged } of transportDisembarkFormations(state, carrier, members)) {
    const rank = emergencyLandingRank(state, carrier, members.map((model, index) => ({ ...model, ...placements[index] }))).score;
    if (rank > best) continue;
    if (rank < best) { out.length = 0; best = rank; }
    if (out.length < 16) out.push(describe({ type: 'arriveUnit', id: members[0].id, placements, mode: 'combat' },
      'Аварийно высадить ' + members[0].unit + ' из уничтоженного ' + carrier.unit + ' перед Deadly Demise' +
      (engaged ? ' · места вне боя не хватает' : '')));
    if (best === 0 && out.length >= 16) break;
  }
  return out.length ? out : noPlacement();
}

// Endpoint duties are not monotone in the charge roll. A legal
// lower-budget witness can become illegal when a roll makes an endpoint
// nearer than 1″ reachable. Recheck every recovered route under the actual
// budget and repair reachable obligations without moving other models by fiat.
function actualChargeWitness(state: Snapshot, members: Unit, targets: string[], limit: number,
  witness: Decision | undefined): Decision | undefined {
  if (witness?.action.type !== 'reformUnit') return;
  const action = witness.action;
  type Move = typeof action.moves[number];
  const queue: Record<string, Move>[] = [Object.fromEntries(action.moves.map(move => [move.id, move]))];
  const seen = new Set<string>();
  for (let attempt = 0; queue.length && attempt < 32; attempt++) {
    const draft = queue.shift()!;
    const signature = JSON.stringify(Object.values(draft));
    if (seen.has(signature)) continue;
    seen.add(signature);
    const assessment = chargeDraftIssues(state, members, targets, limit, draft);
    if (!assessment.issues.size) return { ...witness, action: { ...action, moves: Object.values(draft) } };
    if (!assessment.endpointFixes.length) continue;
    const next = assessment.endpointFixes.map(({ model, move }) => ({
      ...draft, [model.id]: { id: model.id, ...move },
    }));
    // Try successive fixes first; leave alternatives available if one
    // adjustment creates a different endpoint duty for a neighbouring model.
    queue.unshift(...next);
  }
}

function chargeMovement(state: Snapshot, members: Unit, roll: NonNullable<ReturnType<typeof chargeFor>>, rival: Map<string, Unit>,
  assess?: (projected: Unit) => number, forecast = false, searchLimit?: number): Decision[] {
  const anchor = members[0];
  const targets = chargeTargetUnits(roll);
  const groups = [...rival].filter(([key]) => targets.includes(key)).map(([, group]) => group);
  const finish = describe({ type: 'finishCharge', id: anchor.id });
  const limit = chargeLimit(roll);
  // Sampling may use a wider geometry grid for partial formations; the
  // actual roll remains the sole budget passed to chargeDraftIssues.
  const budget = (searchLimit ?? limit) - .05;
  if (!groups.length || budget <= 0) return [finish];
  const enemies = [...rival.values()].flat();
  const goal = groups.map(group => [...group].sort((a, b) => baseDistance(anchor, a) - baseDistance(anchor, b))[0]);
  const centre = { x: goal.reduce((sum, model) => sum + model.position.x, 0) / goal.length,
    y: goal.reduce((sum, model) => sum + model.position.y, 0) / goal.length };
  const gap = (point: Point) => Math.max(...goal.map(target => distance(point, target.position)));
  const plans: { decision: Decision; value: number }[] = [];
  const result = () => [...plans.sort((a, b) => b.value - a.value).map(plan => plan.decision), finish];
  type Move = Extract<Action, { type: 'reformUnit' }>['moves'][number];
  const reason = 'Войти в бой · ' + goal.map(model => model.unit).join(', ');
  function consider(moves: Move[], detour = false) {
    let byId = Object.fromEntries(moves.map(move => [move.id, move]));
    let draft = chargeDraftIssues(state, members, targets, limit, byId);
    // The shared validator can give a legal one-model replacement when the
    // current endpoint stops short. Apply them one at a time: replacing two
    // positions simultaneously could break coherence or introduce overlap.
    for (let step = 0; step < members.length && draft.endpointFixes.length; step++) {
      const { model, move } = draft.endpointFixes[0];
      byId = { ...byId, [model.id]: { id: model.id, ...move } };
      draft = chargeDraftIssues(state, members, targets, limit, byId);
    }
    if (draft.issues.size) return false;
    moves = Object.values(byId);
    const projected = members.map(model => byId[model.id] ? {
      ...model, position: byId[model.id].position, angle: byId[model.id].angle ?? model.angle,
    } : model);
    const contacts = chargeContacts(targets, enemies, members, projected);
    if (contacts.missed.length || contacts.unwanted.length || contacts.noApproach.length) return false;
    const value = (assess?.(projected) ?? 0) + (forecast ? 0 : projected.reduce((sum, model) =>
      sum + (engaged(model, enemies) ? 1 + Math.min(4, meleePotential(state, [model], enemies)) : 0), 0));
    plans.push({ value, decision: describe({ type: 'reformUnit', id: anchor.id, moves },
      reason + (detour ? ' · обход препятствия' : '') + (value > 0 ? ' · выгода контроля ' + value.toFixed(1) : '')) });
    return true;
  }
  const destinations = sampleDestinations(anchor.position, budget, centre, forecast ? 10 : 20)
    .sort((a, b) => gap(a) - gap(b));
  const detours: { position: Point; moves: Move[] }[] = [];
  const turns = members.some(model => model.shape !== 'round') ? [0, 45, -45, 90] : [0];
  const wanted = forecast ? 2 : 6;
  for (const position of destinations) {
    for (const turn of turns) {
      const moves: Move[] = translation(members, position).map((move, index) => ({
        ...move, ...(turn && members[index].shape !== 'round' ? { angle: ((members[index].angle ?? 0) + turn + 360) % 360 } : {}),
      }));
      if (!consider(moves) && !turn && detours.length < (forecast ? 4 : 12) && distance(anchor.position, position) < budget - .5) {
        detours.push({ position, moves });
      }
      if (plans.length >= wanted) return result();
    }
  }
  if (plans.length) return result();
  if (members.length >= 5) {
    for (const position of destinations) {
      const dx = position.x - anchor.position.x, dy = position.y - anchor.position.y;
      const length = Math.hypot(dx, dy);
      const depths = members.map(model => (model.position.x * dx + model.position.y * dy) / length);
      const front = Math.max(...depths);
      for (const spread of [6, 9]) {
        const moves = members.flatMap((model, index) => {
          const fraction = Math.max(0, 1 - (front - depths[index]) / spread);
          return fraction > .01 ? [{ id: model.id, position: { ...model.position,
            x: model.position.x + fraction * dx, y: model.position.y + fraction * dy } }] : [];
        });
        if (consider(moves) && plans.length >= Math.min(4, wanted)) return result();
      }
    }
  }
  if (plans.length) return result();
  for (const { position, moves } of detours) {
    const dx = position.x - anchor.position.x, dy = position.y - anchor.position.y;
    const length = Math.hypot(dx, dy);
    for (const offset of [1.5, -1.5, 3, -3]) {
      const x = dx / 2 - dy / length * offset, y = dy / 2 + dx / length * offset;
      if (Math.hypot(x, y) + Math.hypot(dx - x, dy - y) > budget) continue;
      if (consider(moves.map((move, index) => ({
        ...move, waypoints: [{ ...members[index].position, x: members[index].position.x + x, y: members[index].position.y + y }],
      })), true)) break;
    }
    if (plans.length >= Math.min(4, wanted)) return result();
  }
  if (!plans.length && members.length > 1 && groups.length === 1) {
    const nearest = members.map(model => ({ model, target: [...groups[0]].sort((a, b) =>
      baseDistance(model, a) - baseDistance(model, b))[0] }))
      .sort((a, b) => baseDistance(a.model, a.target) - baseDistance(b.model, b.target)).slice(0, forecast ? 3 : 6);
    for (const { model, target } of nearest) {
      for (const position of sampleDestinations(model.position, budget, target.position, 12)) {
        if (consider([{ id: model.id, position }]) && plans.length >= Math.min(4, wanted)) return result();
      }
    }
  }
  // With a high roll, every sampled arc can overshoot a small legal
  // window. Only expand a failed execution search for single-base units.
  // Keep the real roll for every reducer-equivalent draft validation.
  if (!plans.length && !forecast && searchLimit === undefined && members.length === 1 && limit >= 7) {
    const shortRadii = [...new Set([Math.round(limit * .62), Math.floor(limit * .5), Math.floor(limit * .75)])];
    for (const radius of shortRadii) {
      if (radius < 2 || radius >= limit) continue;
      const shorter = chargeMovement(state, members, roll, rival, assess, false, radius);
      if (shorter.some(option => option.action.type === 'reformUnit')) return shorter;
    }
  }
  return result();
}

function chargeControl(state: Snapshot, actor: Seat, members: Unit) {
  const key = unitOf(members[0]);
  if (!state.layout?.objectives.length) return () => 0;
  const others = state.models?.filter(model => unitOf(model) !== key) ?? [];
  // The pre-move snapshot never changes across route probes.
  let before: ReturnType<typeof effectiveControl> | undefined;
  return (projected: Unit) => {
    before ??= effectiveControl(state);
    const effect = controlEffect(state, actor, { ...state, models: [...others, ...projected] }, before);
    return effect.vp + effect.objectives * .5;
  };
}

// Use the same scoring windows for the actual legal endpoint that were used
// when deciding whether the charge was worth attempting. This is not credit
// for a presumed kill or for points that might be scored after the enemy moves.
function chargeEndpointScore(frame: DecisionFrame, members: Unit, targets: Unit[]) {
  const { state, actor } = frame;
  if (state.active !== actor || !state.layout?.objectives.some(objective =>
    members.some(model => model.oc > 0 && distanceToObjective(model, objective) <= 15) &&
    targets.some(group => group.some(model => distanceToObjective(model, objective) <= 5)))) return;
  return missionTradeForecast(frame);
}

function chargeForecast(state: Snapshot, members: Unit, targets: string[], gap: number, rival: Map<string, Unit>,
    missionEffect?: (projected: Snapshot) => MissionTradeEffect) {
  const others = missionEffect ? state.models?.filter(model => unitOf(model) !== unitOf(members[0])) ?? [] : [];
  const assess = chargeControl(state, members[0].owner, members);
  let firstLegal = 0;
  let control = 0;
  let controlRoll = 0;
  let bestMission = 0;
  for (const total of [...new Set([Math.max(2, Math.ceil(gap - 1)), 8, 12])].sort((a, b) => a - b)) {
    const dice: [number, number] = [Math.floor(total / 2), Math.ceil(total / 2)];
    let best = 0;
    const options = chargeMovement(state, members, { phase: movementPhaseKey(state), targets, dice, moved: false,
      runesOfFortune: chargeRunesOfFortune(state, targets) }, rival, projected => {
      const value = assess(projected);
      best = Math.max(best, value);
      const vp = missionEffect?.({ ...state, models: [...others, ...projected] }).vp ?? 0;
      bestMission = Math.max(bestMission, vp * chargeChance(total));
      return missionEffect ? value + vp * 3 : value;
    }, true);
    if (options[0]?.action.type === 'reformUnit' && !firstLegal) firstLegal = total;
    if (best > 0 && best * chargeChance(total) > control * chargeChance(controlRoll)) {
      control = best;
      controlRoll = total;
    }
    if (firstLegal && controlRoll && !missionEffect) break;
  }
  return { firstLegal, control, controlRoll, expectedVP: bestMission };
}

type ChargeRoll = NonNullable<ReturnType<typeof chargeFor>>;
type ChargeReach = Pick<ChargeRoll, 'penalty' | 'bonus' | 'gravitic' | 'runesOfFortune' | 'countercharge'>;

// A successful declaration only checks reach to the target(s); it does not
// establish a legal formation/path. Estimate from routes we can actually play.
export function verifiedChargeRoute(state: Snapshot, members: Unit, targets: string[], rival: Map<string, Unit>,
    missionEffect?: (projected: Snapshot) => MissionTradeEffect, previousRoll?: ChargeReach, maximumRaw = 12) {
  const actor = members[0].owner;
  const targetGroups = targets.map(key => rival.get(key) ?? []);
  if (targetGroups.some(group => !group.length) || !targets.length) return;
  const { penalty, bonus, gravitic, runesOfFortune, countercharge } =
    previousRoll ?? { ...declaredChargeModifiers(state, actor, members, targets), countercharge: undefined };
  const modifier = { penalty, bonus, gravitic, runesOfFortune, countercharge };
  const phase = movementPhaseKey(state);
  const roll = (total: number): ChargeRoll => ({
    ...modifier, phase, targets, dice: [Math.floor(total / 2), Math.ceil(total / 2)], moved: false,
  });
  // Same reach test as the engine, including vertical movement and the natural
  // double-one failure for countercharges. Monotone in the raw sum.
  const canReach = (total: number) => {
    if (countercharge && total === 2) return false;
    const limit = chargeLimit(roll(total));
    const eligible = countercharge ? counterchargeTargets(state, actor, members, countercharge, limit) :
      eligibleChargeTargets(state, actor, members, limit);
    return targets.every(key => eligible.has(key));
  };
  const totals = Array.from({ length: maximumRaw - 1 }, (_, i) => i + 2);
  let lower = 0, upper = totals.length;
  while (lower < upper) {
    const mid = (lower + upper) >>> 1;
    if (canReach(totals[mid])) upper = mid;
    else lower = mid + 1;
  }
  if (lower === totals.length) return;
  const reachable = totals.slice(lower);
  const samples = [...new Set([reachable[0], reachable[1] ?? maximumRaw,
    Math.min(maximumRaw, Math.max(reachable[0], 8)), Math.min(maximumRaw, Math.max(reachable[0], 10)), maximumRaw])];
  const key = unitOf(members[0]);
  const others = state.models?.filter(model => unitOf(model) !== key) ?? [];
  const ready = chargeControl(state, actor, members);
  let firstLegal = 0;
  let control = 0, controlRoll = 0, expectedVP = 0;
  let directFighters = 0, bestContact = 0;
  let route: Decision | undefined;
  const values = new Map<string, { control: number; vp: number }>();
  const valueAt = (projected: Unit) => {
    const key = JSON.stringify(projected.map(({ position, angle }) => [position.x, position.y, position.z, angle]));
    let value = values.get(key);
    if (!value) {
      value = { control: ready(projected), vp: missionEffect?.({ ...state, models: [...others, ...projected] }).vp ?? 0 };
      values.set(key, value);
    }
    return value;
  };
  const witnesses = new Set<string>();
  for (const sum of samples) {
    // One extra search after finding a cheap route can reveal a better endpoint
    // at an ordinary roll; no reason to repeat the same search on open ground.
    if (firstLegal && !missionEffect && sum > Math.max(8, firstLegal)) break;
    const solutions = chargeMovement(state, members, roll(sum), rival, projected => {
      const value = valueAt(projected);
      return value.control + value.vp * 3;
    }, true);
    for (const solution of solutions) {
      const { action } = solution;
      if (action.type !== 'reformUnit') continue;
      const signature = JSON.stringify(action.moves);
      if (witnesses.has(signature)) continue;
      witnesses.add(signature);
      const draft = Object.fromEntries(action.moves.map(move => [move.id, move]));
      // Revalidate this exact witness at lower budgets. A route found with 8
      // can be legal with a 5; don't score it as needing 8 if it doesn't.
      let from = 0, to = reachable.indexOf(sum);
      while (from < to) {
        const mid = (from + to) >>> 1;
        if (chargeDraftIssues(state, members, targets, chargeLimit(roll(reachable[mid])), draft).issues.size) from = mid + 1;
        else to = mid;
      }
      const needed = reachable[from];
      const chance = chargeChance(needed);
      if (!firstLegal || needed < firstLegal) {
        firstLegal = needed;
        route = solution;
      }
      const projected = members.map(model => draft[model.id] ? { ...model,
        position: draft[model.id].position, angle: draft[model.id].angle ?? model.angle } : model);
      const { control: score, vp } = valueAt(projected);
      if (score > 0 && (!controlRoll || score * chance > control * chargeChance(controlRoll))) {
        control = score;
        controlRoll = needed;
      }
      expectedVP = Math.max(expectedVP, vp * chance);
      const engagedCount = projected.filter(model => targetGroups.some(group => engaged(model, group))).length;
      if (engagedCount * chance > bestContact) {
        bestContact = engagedCount * chance;
        directFighters = engagedCount;
      }
    }
  }
  return firstLegal ? { firstLegal, chance: chargeChance(firstLegal), control, controlRoll,
    controlChance: controlRoll ? chargeChance(controlRoll) : 0, expectedVP, directFighters, route } : undefined;
}

// A free reroll is optional and also commits the unit to the marked enemy.
function lethalObsessionChoice(state: Snapshot, actor: Seat, members: Unit, rival: Map<string, Unit>, hit: string[]) {
  if (!members.length || state.active !== actor) return;
  const charge = { ...state, phase: 3, pending: null, postShotChoice: undefined } satisfies Snapshot;
  if (declareChargeIssue(charge, actor, members)) return;
  const legal = eligibleChargeTargets(charge, actor, members);
  const targets = [...rival].flatMap(([key, group]) => {
    if (!group.length || !legal.has(key) || attackBoostChargeTargetIssue(charge, members[0], [key])) return [];
    const point = Number(charge.layout?.objectives.some(objective => group.some(model => onObjective(model, objective))) ?? false);
    const gap = Math.min(...group.flatMap(target => members.map(model => baseDistance(model, target))));
    return [{ key, group, point, gap }];
  }).sort((a, b) => b.point - a.point || a.gap - b.gap || a.key.localeCompare(b.key));
  if (!targets.some(target => hit.includes(target.key))) return;
  // Small exact search; decline if broader consideration is needed.
  if (targets.length > 6) return;
  const ranked = targets.flatMap(({ key, group, point }) => {
    const route = verifiedChargeRoute(charge, members, [key], rival);
    if (!route) return [];
    const wounds = group.reduce((sum, model) => sum + model.wounds, 0);
    const ownWounds = members.reduce((sum, model) => sum + model.wounds, 0);
    const damage = Math.min(1, meleePotential(charge, members, group) / wounds);
    const reply = Math.min(1, meleePotential(charge, group, members) / ownWounds);
    const actionBlocked = group.some(model => unitStartedAction(charge, model.id));
    const fight = Math.max(0, damage * (unitPoints(charge, group[0]) ?? 100) -
      (1 - damage) * reply * (unitPoints(charge, members[0]) ?? 100)) / 30 + Number(actionBlocked) * 2 + point * .5;
    const reroll = (p: number) => p * (2 - p);
    const control = Math.max(0, route.control);
    return [{ key, base: fight * route.chance + control * route.controlChance,
      marked: fight * reroll(route.chance) + control * reroll(route.controlChance) }];
  });
  const free = Math.max(0, ...ranked.map(option => option.base));
  return ranked.filter(option => hit.includes(option.key) && option.marked > 0 && option.marked + 1e-7 >= free)
    .sort((a, b) => b.marked - a.marked || a.key.localeCompare(b.key))[0]?.key;
}

// Value only actual changes in who controls the marker, never raw OC movement.
export function defensiveControlChange(before: ReportedControl[], after: ReportedControl[], actor: Seat) {
  return before.reduce((change, objective, index) => {
    const next = after[index]?.controller;
    if (objective.controller === actor && next !== actor) change.lost++;
    if (objective.controller !== actor && next === actor) change.gained++;
    return change;
  }, { lost: 0, gained: 0 });
}

type ReportedControl = Pick<ReturnType<typeof effectiveControl>[number], 'controller'>;

function counterchargePositionValue(state: Snapshot, actor: Seat, members: Unit, before = effectiveControl(state)) {
  const id = unitOf(members[0]);
  const others = state.models?.filter(model => unitOf(model) !== id) ?? [];
  return (projected: Unit) => {
    const after = effectiveControl({ ...state, models: [...others, ...projected] });
    const change = defensiveControlChange(before, after, actor);
    return 18 * (change.gained - change.lost);
  };
}

function defensiveCharge(state: Snapshot, actor: Seat, own: Map<string, Unit>, rival: Map<string, Unit>, positionAware: boolean) {
  const roles = rosterRoles(state);
  const opportunities = [...own.values()].flatMap(group => {
    const anchor = group[0];
    const role = roles.get(unitOf(anchor));
    const discounts = stratagemDiscounts(state, actor, anchor.id, 'heroicIntervention');
    const selected = [...discounts.keys(), undefined].filter(discount => !counterchargeIssue(state, actor, group, 'defend', discount));
    if (!selected.length) return [];
    const [discount] = selected;
    const targets = counterchargeTargets(state, actor, group, 'defend');
    return [...targets.values()].flatMap(target => {
      if (!target.every(onField)) return [];
      const gap = Math.min(...group.flatMap(model => target.map(enemy => baseDistance(model, enemy))));
      const chance = chargeChance(Math.max(2, gap - 2));
      const pressure = state.layout?.objectives.some(objective => target.some(model => onObjective(model, objective)));
      if (role?.support && !pressure) return [];
      if (chance < .55 || !pressure && (chance < .8 || role?.action)) return [];
      return [{ group, anchor, target, role, discount, pressure, gap, chance,
        value: chance + Number(pressure) + (role?.trade ? .25 : 0) - (role?.action ? .2 : 0) }];
    });
  }).sort((a, b) => b.value - a.value);
  if (!positionAware || !state.layout) return opportunities.map(({ anchor, target, discount, role, pressure }) => describe({
    type: 'rollCountercharge', id: anchor.id, mode: 'defend', targets: [target[0].id], discount,
  }, 'Heroic Intervention · ' + anchor.unit + ' защищает ' + (pressure ? 'точку' : 'связанный отряд') +
    (roleLabel(role) ? ' · роль: ' + roleLabel(role) : '')));
  const before = effectiveControl(state);
  const cp = state.scores?.[actor]?.cp ?? 0;
  return opportunities.slice(0, 5).flatMap(({ group, anchor, target, discount, pressure, gap }) => {
    const targetUnits = [unitOf(target[0])];
    const cost = Math.max(0, counterchargeBaseCost(state, anchor.id, 'defend') - Number(!!discount));
    const positionValue = counterchargePositionValue(state, actor, group, before);
    const dealt = Math.min(1, meleePotential(state, group, target) / target.reduce((sum, model) => sum + model.wounds, 0));
    const suffered = Math.min(1, meleePotential(state, target, group) / group.reduce((sum, model) => sum + model.wounds, 0));
    const material = dealt * (unitPoints(state, target[0]) ?? 90) - suffered * (unitPoints(state, anchor) ?? 90);
    const values = [...new Set([Math.max(3, Math.ceil(gap - 1 + .05)), 7, 10, 12])]
      .filter(total => total <= 12).flatMap(total => {
        const dice: [number, number] = [Math.floor(total / 2), Math.ceil(total / 2)];
        const roll = { phase: movementPhaseKey(state), targets: targetUnits, dice,
          countercharge: 'defend' as const, moved: false, runesOfFortune: chargeRunesOfFortune(state, targetUnits) };
        if (!counterchargeTargets(state, actor, group, 'defend', chargeLimit(roll)).has(targetUnits[0])) return [];
        let position = -Infinity;
        chargeMovement(state, group, roll, rival, projected => {
          const score = positionValue(projected);
          position = Math.max(position, score);
          return score;
        }, true);
        if (!Number.isFinite(position)) return [];
        const chance = chargeChance(total);
        const gain = chance * (position + material * .14 + (pressure ? 4 : 0)) - cost * (cp <= cost ? 4 : 2.5);
        return [{ chance, gain, position }];
      }).sort((a, b) => b.gain - a.gain);
    const best = values[0];
    // The zero alternative is holding position and keeping the CP.
    if (!best || best.gain <= 0) return [];
    return [{ value: best.gain, decision: describe({
      type: 'rollCountercharge', id: anchor.id, mode: 'defend', targets: [target[0].id], discount,
    }, 'Heroic Intervention · ' + anchor.unit + ' → ' + target[0].unit + ' · ' + cost + ' CP · ' +
      'оценка достижения ' + Math.round(best.chance * 100) + '% · ' +
      (best.position < 0 ? 'риск потерять контроль' : best.position > 0 ? 'усилит контроль' : 'контроль останется прежним')) }];
  }).sort((a, b) => b.value - a.value).map(option => option.decision);
}

// An empty list means the other seat must act. Undefined leaves earlier effects in control.
function reanimationChoices(state: Snapshot, actor: Seat): Decision[] | undefined {
  const admin = (action: Action) => [describe(action)];
  const reanimation = state.reanimation;
  const recovery = reanimation?.queue[0];
  if (recovery && !state.floatingDeath?.length && !state.floatingDeathDamage && !state.deadlyDemise?.length &&
      !state.deadlyDemiseDamage?.length && !state.burningSpray && !state.cystMines && !state.cystDamage) {
    if (reanimation.owner !== actor) return [];
    const { unit } = recovery;
    if (recovery.reroll) {
      const { sides, base, bonus } = recovery.reroll;
      // Prefer useful wounds over the raw sum: a roll already sufficient to
      // restore the eligible unit should never risk a smaller result.
      const group = (state.models ?? []).filter(model => unitOf(model) === unit);
      const living = group.filter(model => model.wounds > 0 && (model.position || recovery.offboard));
      const dead = group.filter(model => model.wounds === 0 && !hasKeyword(model.keywords, 'CHARACTER'));
      const heal = living.reduce((sum, model) => sum + model.maxWounds - model.wounds, 0);
      const canPlace = recovery.offboard || dead.some(model => living.some(member => member.position &&
        sampleDestinations(member.position, 3, undefined, 16).some(point => !revivalPlacementIssue(state, model, point))));
      const cap = heal + (canPlace ? dead.reduce((sum, model) => sum + model.maxWounds, 0) : 0);
      const fixed = recovery.remaining - base - bonus;
      const bonusSides = bonus ? 3 : 1;
      let total = 0;
      for (let a = 1; a <= sides; a++) for (let b = 1; b <= bonusSides; b++)
        total += Math.min(cap, a + (bonus ? b : 0) + fixed);
      const expected = total / (sides * bonusSides);
      return admin({ type: 'resolveReanimation', unit, reroll: expected > Math.min(cap, recovery.remaining) + 1e-7 });
    }
    if (recovery.projectors?.length) return admin({ type: 'useNanoscarabProjector', unit, id: recovery.projectors[0] });
    const members = (state.models ?? []).filter(model => unitOf(model) === unit && onField(model));
    for (const { model, revive } of reanimationTargets(state, unit).values()) {
      if (!revive || recovery.offboard) return admin({ type: 'resolveReanimation', unit, target: model.id });
      for (const member of members) {
        const point = sampleDestinations(member.position!, 3, undefined, 16)
          .find(destination => !revivalPlacementIssue(state, model, destination));
        if (point) return admin({ type: 'resolveReanimation', unit, target: model.id, position: point });
      }
    }
    return admin({ type: 'resolveReanimation', unit });
  }
}

// Before the roll these are scheduled effects. After it, the transition waits for placement.
export function pendingModelReturns(state: Snapshot) {
  return state.willOfIron?.filter(entry => entry.roll && entry.phase === movementPhaseKey(state)) ?? [];
}

export function candidates(frame: DecisionFrame): Decision[] {
  const { state, actor } = frame;
  if (state.finished) return [];
  const punishment = punishmentTargetOptions(state, state.active);
  if (punishment && actor !== state.active) return [];
  if (punishment) {
    // Prefer reachable damaged units; designate all available slots because
    // one departure is enough, rather than pinning the plan to a single kill.
    const targets = punishment.targets.map(option => ({
      unit: option.unit,
      score: Math.min(...option.models.flatMap(model => (state.models ?? []).filter(onField).filter(friendly => friendly.owner === actor)
        .map(friendly => baseDistance(friendly, model)))) +
        option.models.reduce((sum, model) => sum + model.wounds, 0) * 0.35,
    })).sort((a, b) => a.score - b.score).slice(0, punishment.max);
    return [describe({ type: 'choosePunishmentTargets', units: targets.map(target => target.unit) })];
  }
  // The engine suspends other commands until the owning seat resolves the tax.
  // In particular, don't surface a new Tactical card choice over this window.
  const tax = state.stratagemTaxWindow;
  if (tax && state.pending?.type !== 'rollback') return tax.owner === actor
    ? [describe({ type: 'resolveStratagemTax', source: tax.sources[0]?.id })] : [];
  const revivals = pendingModelReturns(state);
  if (revivals.length) return revivals.flatMap(entry => {
    const model = state.models?.find(piece => piece.id === entry.id && piece.owner === actor && !piece.wounds && !piece.position);
    return model ? [describe({ type: 'placeWillOfIron', id: model.id, position: entry.nearest }, entry.rule)] : [];
  });
  // Warrior Elite survives the Brood Brothers removal of Voice of Command.
  // Make the once-per-round choice while the phase-opening window is live.
  if (state.active === actor && (state.phase === 0 || state.phase === 1 || state.phase === 2 || state.phase === 4) ||
      state.active !== actor && (state.phase === 2 || state.phase === 4)) {
    const kasrkin = (state.models ?? []).find(model => model.owner === actor && guardOrderOptions(state, actor, model.id, 'warriorElite'));
    if (kasrkin) {
      const order = state.active !== actor ? 'Take Cover!' : state.phase === 2 ? 'Take Aim!' :
        state.phase === 4 ? 'Fix Bayonets!' : 'Move! Move! Move!';
      return [describe({ type: 'issueGuardOrder', id: kasrkin.id, target: unitOf(kasrkin), source: 'warriorElite', order },
        'Warrior Elite · ' + order + ' · ' + kasrkin.unit)];
    }
  }
  if (state.firstPlayer && canSelectChivalricOath(state, actor)) {
    const { deeds, qualities } = currentChivalricChoices(state, actor);
    return deeds.flatMap(deed => qualities.map(quality => describe({ type: 'selectChivalricOath', deed, quality },
      'Code Chivalric · ' + deed + ' · ' + quality)));
  }
  const foundations = knightFoundationOptions(state, actor);
  if (foundations.length) {
    const pairs = foundations.flatMap((first, index) => foundations.slice(index + 1).map(second => {
      const objectives: [number, number] = [first.index, second.index];
      const line = knightDefensiveLine({ ...state, knightFoundations: { ...state.knightFoundations, [actor]: objectives } }, actor);
      const score = (state.models ?? []).filter(model => model.owner === actor && model.wounds > 0 &&
        hasKeyword(model.keywords, 'IMPERIAL KNIGHTS') && onKnightDefensiveLine(model, line)).length;
      return { objectives, score };
    })).sort((a, b) => b.score - a.score);
    return pairs.map(({ objectives, score }) => describe({ type: 'chooseKnightFoundations', objectives },
      'Dauntless Defenders · ' + score + ' на линии'));
  }
  if (knightFoundationOptions(state, enemySeat(actor)).length) return [];
  const admin = (action: Action) => [describe(action)];
  if (adamantineAvalancheWindow(state, actor)) {
    const roll = state.adamantineAvalanche?.[actor];
    const active = state.khorneBlessings?.[actor];
    const choices = roll && roll.phase === state.phaseOpening ? khorneBlessingOptions(roll.dice, active?.round === state.round ? active.active : []) : [];
    const choice = choices.find(option => option.name === 'Total Carnage') ?? choices.find(option => option.name === 'Warp Blades') ?? choices[0];
    return admin({ type: 'resolveAdamantineAvalanche', choice });
  }
  if (adamantineAvalancheWindow(state, enemySeat(actor))) return [];
  // Both owners must select Shadow Form at the opening of the battle round,
  // including the owner who is not the active player.
  if (state.phase === 0 && state.firstPlayer && !state.preBattle && !state.pending) {
    for (const model of state.models ?? []) {
      if (model.owner !== actor || !model.position || model.wounds <= 0 ||
          !/^be['’]lakor$/i.test(model.name)) continue;
      const option = commanderModeOptions(state, actor, model.id);
      if (option?.config.rule === 'Shadow Form Abilities' &&
          option.config.modes.some(mode => mode === 'Wreathed in Shadows')) {
        return admin({ type: 'selectCommanderMode', id: model.id, mode: 'Wreathed in Shadows' });
      }
    }
  }
  if (khorneBlessingWindow(state, actor)) {
    const angron = state.models?.find(model => commanderModeOptions(state, actor, model.id)?.config.rule === 'Wrathful Presence');
    if (angron) return admin({ type: 'selectCommanderMode', id: angron.id,
      mode: state.round === 1 ? 'The Blood God’s Favour' : 'Driven by Ultimate Rage' });
    const roll = state.khorneBlessings?.[actor];
    if (!roll || roll.round !== state.round) return admin({ type: 'rollKhorneBlessings' });
    const reroll = khorneBlessingRerollOptions(state, actor)[0];
    const indices = reroll?.indices.filter(index => roll.dice[index] <= 2 &&
      roll.dice.filter(value => value === roll.dice[index]).length < 2).slice(0, reroll.limit);
    if (reroll && indices?.length) return admin({ type: 'rerollKhorneBlessings', indices, source: reroll.source });
    const choices = khorneBlessingOptions(roll.dice, roll.active);
    const priority = ['Unbridled Bloodlust', 'Warp Blades', 'Total Carnage', 'Martial Excellence'];
    return admin({ type: 'chooseKhorneBlessing', choice: priority.flatMap(name => choices.filter(choice => choice.name === name))[0] ?? choices[0] });
  }
  const plague = plagueMiasmaOptions(state, actor);
  if (plague) {
    const target = [...plague.targets].sort((a, b) => {
      const units = state.armies?.[enemySeat(actor)];
      return (units?.[Number(b.unit.split('-')[1])]?.points ?? 0) - (units?.[Number(a.unit.split('-')[1])]?.points ?? 0);
    })[0];
    return admin({ type: 'resolvePlagueMiasma', unit: target.unit });
  }
  if (plagueMiasmaOptions(state, enemySeat(actor))) return [];
  const bombard = miasmicBombardmentOptions(state, actor);
  if (bombard) {
    const priorities = [...bombard.targets.keys()].map(unit => ({ unit, points: state.armies?.[enemySeat(actor)]?.[Number(unit.split('-')[1])]?.points ?? 0 }))
      .sort((a, b) => b.points - a.points).slice(0, bombard.limit).map(entry => entry.unit);
    return admin({ type: 'selectMiasmicTargets', targets: priorities });
  }
  if (miasmicBombardmentOptions(state, enemySeat(actor))) return [];
  if (deathGuardPlagueChoice(state, actor) === 'Manifold Maladies') return admin({ type: 'chooseDeathGuardPlague', rule: 'Manifold Maladies',
    plague: state.round >= 3 ? 'Rattlejoint Ague' : 'Scabrous Soulrot' });
  if (deathGuardPlagueChoice(state, enemySeat(actor)) === 'Manifold Maladies') return [];
  for (const model of state.models ?? []) {
    if (model.owner !== actor) continue;
    const rule = deathGuardPlagueChoice(state, actor, model.id);
    if (rule === 'Cornucophagus' || rule === 'Final Ingredient' || rule === 'Host of the Hybridised Pox' && state.round >= 2) {
      const current = state.deathGuardPlagues?.[actor + ':Manifold Maladies']?.plague ?? state.setup?.formations?.[actor]?.plague;
      return admin({ type: 'chooseDeathGuardPlague', rule, id: model.id, plague: current === 'Rattlejoint Ague' ? 'Scabrous Soulrot' : 'Rattlejoint Ague' });
    }
  }
  if (dreadChoiceWindow(state, actor)) {
    const standing = state.harbingersOfDread?.[actor];
    if (standing?.reroll) {
      const reroll = ([0, 1] as const).filter(index => standing.active.includes(dreadAbilities[standing.reroll![index] - 1]) ||
        index === 1 && standing.reroll![0] === standing.reroll![1]);
      return admin({ type: 'selectDread', reroll });
    }
    return admin({ type: 'selectDread', choice: standing?.extra ? dreadAbilities.find(choice => !standing.active.includes(choice)) : 'random' });
  }
  if (dreadChoiceWindow(state, enemySeat(actor))) return [];
  const tyrantsShadow = state.models?.flatMap(model => model.owner === actor ?
    tyrantsShadowOptions(state, actor, model.id).map(option => ({ id: model.id, objective: option.index })) : [])[0];
  if (tyrantsShadow) return admin({ type: 'useTyrantsShadow', ...tyrantsShadow });
  const dreadAspect = state.models?.flatMap(model => {
    if (model.owner !== actor) return [];
    const option = dreadAspectOptions(state, actor, model.id);
    return option ? [{ id: model.id, choice: option.choices.includes('Doom') ? 'Doom' as const : option.choices[0] }] : [];
  })[0];
  if (dreadAspect) return admin({ type: 'chooseDreadAspect', ...dreadAspect });
  const lord = state.models?.flatMap(model => model.owner === actor ? dreadLordEnhancementOptions(state, actor, model.id)
    .filter(rule => state.models?.some(enemy => enemy.owner !== actor && enemy.position && enemy.wounds > 0 &&
      (rule === 'Blade of Celerity' ? !chargeFor(state, model.id)?.successful && inMeleeRange(model, [enemy]) : baseDistance(model, enemy) <= 9)))
    .map(rule => ({ id: model.id, rule })) : [])[0];
  if (lord) return admin({ type: 'useDreadLordEnhancement', ...lord });
  for (const model of state.models ?? []) {
    if (model.owner !== actor || !model.position || model.wounds <= 0) continue;
    const options = maleficSurgeOptions(state, actor, model.id);
    const balance = state.maleficSurges?.[unitOf(model)];
    if (balance?.dice && options.some(mode => mode === 'reroll')) {
      const leadership = boardModelProfile(state, model)?.leadership ?? 7;
      return admin({ type: 'advanceMaleficSurge', id: model.id, mode: balance.dice[0] + balance.dice[1] < leadership ? 'reroll' : 'keep' });
    }
    if (options.some(mode => mode === 'Fortitude Feel No Pain')) {
      return admin({ type: 'advanceMaleficSurge', id: model.id,
        mode: (boardModelProfile(state, model)?.invulnerable ?? 7) > 5 ? 'Fortitude Invulnerable' : 'Fortitude Feel No Pain' });
    }
    if (options.some(mode => mode === 'Diabolic Sustained')) return admin({ type: 'advanceMaleficSurge', id: model.id, mode: 'Diabolic Sustained' });
    if (options.some(mode => mode === 'empower') && model.wounds >= 5 && (boardModelProfile(state, model)?.leadership ?? 7) <= 7) {
      return admin({ type: 'advanceMaleficSurge', id: model.id, mode: 'empower' });
    }
    if (options.some(mode => mode === 'Unholy Hunger') && state.models?.some(enemy => enemy.owner !== actor && enemy.position &&
        enemy.wounds > 0 && baseDistance(model, enemy) > model.movement + 3 && baseDistance(model, enemy) < model.movement + 12)) {
      return admin({ type: 'advanceMaleficSurge', id: model.id, mode: 'Unholy Hunger' });
    }
  }
  const questoris = state.models?.flatMap(model => model.owner === actor ? questorisEnhancementOptions(state, actor, model.id) : [])[0];
  if (questoris) {
    const target = questoris.rule === 'Crushing Condemnation' ? questoris.targets.keys().next().value : undefined;
    const skip = questoris.rule === 'Wyrmslayer Divination' && !state.models?.some(model => model.owner !== actor &&
      model.wounds > 0 && model.position && hasKeyword(model.keywords, 'FLY') && visibleToShooter(state, questoris.source, model));
    return [describe({ type: 'useQuestorisEnhancement', id: questoris.source.id, rule: questoris.rule, target, skip: skip ? true : undefined },
      questoris.rule + ' · ' + questoris.source.unit)];
  }
  const artillery = artillerySupportOptions(state, actor);
  if (artillery) {
    const exposed = [...artillery.friendly.keys()].map(unit => ({
      unit, value: (state.models ?? []).filter(model => model.wounds > 0 && unitOf(model) === unit)
        .reduce((wounds, model) => wounds + model.wounds, 0),
    })).sort((a, b) => b.value - a.value).slice(0, artillery.limit).map(entry => entry.unit);
    return [describe({ type: 'chooseArtillerySupport', mode: 'Smoke Shells', targets: exposed }, 'Artillery Support · Smoke Shells'),
      describe({ type: 'chooseArtillerySupport', mode: 'Creeping Barrage', targets: [] }, 'Artillery Support · Creeping Barrage'),
      describe({ type: 'chooseArtillerySupport', mode: 'Incendiary Bombardment', targets: [...artillery.enemy.keys()].slice(0, artillery.limit) },
        'Artillery Support · Incendiary Bombardment')];
  }
  if (artillerySupportOptions(state, enemySeat(actor))) return [];
  const brandfast = state.models?.flatMap(model => model.owner === actor && model.position && model.wounds > 0 ?
    votannYieldOptions(state, actor, model.id) : [])[0];
  if (brandfast) return [describe({ type: 'useVotannYieldRule', rule: brandfast.rule, id: brandfast.source.id, amount: brandfast.max },
    brandfast.rule + ' · ' + brandfast.cost + ' YP')];
  const [masterManoeuvre] = masterManoeuvristOptions(state, actor);
  if (masterManoeuvre) return [describe({ type: 'embarkUnit', id: masterManoeuvre.model.id, transport: masterManoeuvre.id },
    'Master Manoeuvrist · ' + masterManoeuvre.model.unit)];
  const votannDeployment = state.models?.flatMap(model => model.owner === actor && model.position ?
    votannDeploymentOptions(state, actor, model.id) : []).find(option => option.rule === 'Dêlvewerke Navigator' ||
    option.rule === 'Multiwave System Jammer' && state.round < 3);
  if (votannDeployment) {
    const target = [...votannDeployment.targets].sort(([, a], [, b]) => b.available - a.available)[0];
    return [describe({ type: 'useVotannDeploymentRule', rule: votannDeployment.rule, id: votannDeployment.source.id,
      targets: [target[0]], amount: votannDeployment.rule === 'Dêlvewerke Navigator' ? (target[1].available - 1) * 2 : undefined },
    votannDeployment.rule + ' · ' + target[1].name)];
  }
  const combatBoarding = state.combatEmbarkation?.options[0];
  if (combatBoarding?.rule === 'Hasty Extraction' && !state.stratagemTaxWindow) {
    const response = state.combatEmbarkation!;
    if (response.owner !== actor) return [];
    const option = mechanisedAssaultEmbarkOptions(state, actor, combatBoarding.rule, response.targets)
      .find(entry => entry.carrier.id === combatBoarding.transport);
    return [...(option?.targets ?? []).flatMap(target => target.payments.map(payment => describe(
      { type: 'resolveCombatEmbarkation', transport: combatBoarding.transport, unit: target.unit, discount: payment.discount },
      'Hasty Extraction · ' + target.model.unit))),
    describe({ type: 'resolveCombatEmbarkation', transport: combatBoarding.transport }, 'Hasty Extraction · пропуск')];
  }
  if (!state.stratagemTaxWindow && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length) {
    if (summonedSlaughterOptions(state, actor).length) return [describe({ type: 'declineSummonedSlaughter' }, 'Summoned by Slaughter · пропуск')];
    if (summonedSlaughterOptions(state, enemySeat(actor)).length) return [];
  }
  const worthySkull = state.worthySkullOffer;
  if (worthySkull && !state.stratagemTaxWindow && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length) {
    if (worthySkull.owner !== actor) return [];
    const rule = 'A Worthy Skull';
    const choices = worthySkull.paid
      ? bloodTitheOptions(state, actor).map(blessing => describe({ type: 'chooseBloodTithe', blessing }, blessing))
      : bloodTitheStratagemOptions(state, actor, rule).flatMap(option => option.payments.map(payment => describe(
        { type: 'useBloodTitheStratagem', rule, source: option.source, discount: payment.discount }, rule)));
    return [...choices, describe({ type: 'chooseBloodTithe' }, rule + ' · пропуск')];
  }
  const idols = khorneIdolOptions(state, actor);
  if (idols.length) {
    return [...idols.map(idol => describe({ type: 'selectKhorneIdol', idol }, idol)),
      describe({ type: 'selectKhorneIdol' }, 'Idols of Khorne · пропуск')];
  }
  const tithe = bloodTitheOptions(state, actor);
  if (tithe.length) return [...tithe.map(blessing => describe({ type: 'chooseBloodTithe', blessing }, blessing)),
    describe({ type: 'chooseBloodTithe' }, 'Blood Tithe · пропуск')];
  const skullBlessing = skullThroneBlessingReady(state);
  if (skullBlessing && !state.stratagemTaxWindow) {
    if (skullBlessing.owner !== actor) return [];
    const rule = 'Skulls for the Skull Throne!';
    const selected = state.khorneBlessings?.[actor];
    const active = selected?.round === state.round ? selected.active : [];
    const options = skullBlessing.dice
      ? khorneBlessingOptions(skullBlessing.dice, active).map(choice => describe({ type: 'chooseKhorneBlessing', choice }, choice.name))
      : rosterStratagemPayments(state, actor, [skullBlessing.unit], rule).map(payment => describe(
        { type: 'useRosterStratagem', rule, units: [skullBlessing.unit], discount: payment.discount }, rule));
    return [...options, describe({ type: 'chooseKhorneBlessing' }, rule + ' · пропуск')];
  }
  const replenishJakhals = drawnToTheSlaughterOptions(state, actor);
  if (replenishJakhals.length && state.round <= 3 && !state.stratagemTaxWindow) {
    return replenishJakhals.flatMap(option => option.payments.map(payment => describe(
      { type: 'useDrawnToTheSlaughter', unit: option.unit, discount: payment.discount }, 'Drawn to the Slaughter · ' + option.name)));
  }
  const replenishRegiment = drawnToTheSlaughterOptions(state, actor, 'Reinforcements!');
  if (replenishRegiment.length && state.round <= 3 && !state.stratagemTaxWindow) {
    return replenishRegiment.flatMap(option => option.payments.map(payment => describe(
      { type: 'useDrawnToTheSlaughter', rule: 'Reinforcements!', unit: option.unit, discount: payment.discount },
      'Reinforcements! · ' + option.name)));
  }
  const daemontide = daemontideOptions(state, actor);
  if (daemontide.length && !state.stratagemTaxWindow && !(state.scores?.[actor]?.cp === 1 && daemontide.every(option =>
    option.eligible.length === 1 && !option.payments.some(payment => payment.discount)))) {
    return daemontide.flatMap(option => option.payments.map(payment => describe(
      { type: 'useDaemontide', source: option.source, unit: option.unit, kind: option.kind, discount: payment.discount }, 'Daemontide · ' + option.name)));
  }
  const completionStratagems = shootingCompletionStratagemOptions(state, actor);
  if (completionStratagems.length && !state.stratagemTaxWindow) {
    const protectsHidden = (unit: string) => (state.models ?? []).some(model => model.wounds > 0 && unitOf(model) === unit &&
      !isHidden(state, model) && isHidden({ ...state, rosterStratagemEffects: { ...state.rosterStratagemEffects,
        ['Shadows’ Reach Hidden:' + unit]: String(cpTurn(state)) } }, model));
    return [...completionStratagems.filter(({ rule, target }) => rule !== 'Shadows’ Reach' || protectsHidden(target.unit)).flatMap(({ rule, target, payment }) =>
      (target.enemyTargets ?? [undefined]).map(enemy => describe({ type: 'useRosterStratagem', rule, units: [target.unit],
        enemyTarget: enemy?.unit, beneficiaries: isBondsmanStratagem(rule) ? bondsmanStratagemPartners(state, actor, target.unit, rule)?.map(partner => partner.unit) : undefined,
        discount: payment.discount }, rule + ' · ' + target.name))),
    describe({ type: 'declineShootingCompletionStratagem' }, 'Стрельба без завершающей стратагемы')];
  }
  const disembarkStratagems = recentDisembarkStratagemOptions(state, actor);
  if (disembarkStratagems.length && !state.stratagemTaxWindow) {
    return [...disembarkStratagems.map(({ rule, target, payment }) =>
      describe({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount }, rule + ' · ' + target.name)),
    describe({ type: 'declineDisembarkStratagem' }, 'Высадка без стратагемы')];
  }
  // A suspended charge can still have its own mandatory decision.
  if (state.pendingChargeDeclaration && !state.stratagemTaxWindow) {
    if (state.reanimation?.queue[0]?.rule === 'Suboptimal Facade') {
      return reanimationChoices(state, actor) ?? rankedCandidates(frame);
    }
    if (state.forcedMoraleWindow) return rankedCandidates(frame);
    const defender = enemySeat(state.active);
    const hostile = chargeDeclarationStratagemOptions(state, defender);
    if ((hostile.length ? defender : state.active) !== actor) return [];
    const skip = describe({ type: 'declineChargeDeclarationStratagem' }, 'Чардж без стратагемы');
    return [...chargeDeclarationStratagemOptions(state, actor).map(({ rule, target, payment }) =>
      describe({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount }, rule + ' · ' + target.name)), skip];
  }
  if (state.fallBackStratagemStart && !state.stratagemTaxWindow) {
    if (state.active !== actor) return [];
    const fallback = describe({ type: 'declineFallBackStratagem' }, 'Продолжить Fall Back без предварительной стратагемы');
    return [...recentFallBackStratagemOptions(state, actor).map(({ rule, units, payment, target }) =>
      describe({ type: 'useRosterStratagem', rule, units, discount: payment.discount }, rule + ' · ' + target.name)), fallback];
  }
  if (state.pendingAdvanceRoll && !state.pending && !state.stratagemTaxWindow) {
    return state.active === actor ? [describe({ type: 'declineAdvanceStratagem' }, 'Продолжить Advance без предварительной стратагемы')] : [];
  }
  const tunnel = state.pendingTunnelMarker;
  if (tunnel) {
    if (tunnel.owner !== actor) return [];
    const legal = new Map<string, Point>();
    for (const model of state.models ?? []) {
      if (model.owner !== actor || !onField(model) || unitOf(model) !== tunnel.unit) continue;
      const destinations = sampleDestinations(model.position, Math.min(model.width, model.length) / 50.8 + 1, { x: 30, y: 22 });
      for (const point of [model.position, ...destinations]) {
        const position = { x: Math.max(.8, Math.min(59.2, point.x)), y: Math.max(.8, Math.min(43.2, point.y)) };
        if (!tunnelMarkerPlacementIssue(state, actor, position)) legal.set(position.x + ':' + position.y, position);
      }
    }
    const choices = [...legal.values()].slice(0, 25);
    const position = tunnelFollowupPlacement(state, actor, choices);
    return position ? [describe({ type: 'placeTunnelMarker', position })] : [];
  }
  const warlord = factionWarlordOptions(state, actor).find(model => roundCpWarlordRule(state, model));
  if (warlord) return [describe({ type: 'selectFactionWarlord', id: warlord.id }, 'Назначить Warlord с дополнительным CP')];
  if (!state.pending && !state.reanimation && !state.attackRollWindow) {
    const choices = temptingTargetChoices(state, actor);
    if (choices.length) {
      const controls = effectiveControl(state);
      const enemies = state.models?.filter(model => model.owner !== actor && onField(model)) ?? [];
      const difficulty = ({ index, objective }: typeof choices[number]) =>
        (controls[index]?.controller === actor ? 10 : controls[index]?.controller === enemySeat(actor) ? -20 : 0) +
        Math.min(60, ...enemies.map(model => distanceToObjective(model, objective)));
      choices.sort((a, b) => difficulty(b) - difficulty(a));
      return [describe({ type: 'selectTemptingTarget', objective: choices[0].index }, 'Выбрать наиболее трудную цель для соперника')];
    }
  }
  const options = rankedCandidates(frame);
  if (!options.some(({ action }) => action.type === 'request')) return options;
  const opponent = enemySeat(frame.actor);
  if (temptingTargetChoices(state, opponent).length || canSelectHyperAdaptation(state, opponent) ||
      state.models?.some(model => model.owner === opponent &&
        (huntedUnitOptions(state, opponent, model.id) || canSelectSingularPurpose(state, opponent, model.id)))) {
    return options.filter(({ action }) => action.type !== 'request');
  }
  return options;
}

function rankedCandidates(frame: DecisionFrame): Decision[] {
  const { state, turnStart, actor, roster, layouts } = frame;
  if (state.finished) return [];
  const bile = bileAugmentationOptions(state, actor);
  if (bile) return [bile.reroll ? describe({ type: 'rerollBileAugmentations', indices: bile.dice?.[0] === bile.dice?.[1] ? [1] : [] }) :
    describe({ type: 'chooseBileAugmentations', mode: bile.fabius ? 'random' : 'Hyperadrenal Infusion' })];
  if (bileAugmentationOptions(state, enemySeat(actor))) return [];
  const mutation = delayedMutationOptions(state);
  if (mutation) return mutation.owner === actor ? [describe({ type: 'selectDelayedMutation', mode:
    state.bileAugmentations?.[actor]?.modes.includes('Hyperadrenal Infusion') ? 'Supracutaneous Chitination' : 'Hyperadrenal Infusion' })] : [];
  if (state.fluxFlicker?.owner === actor) {
    return [describe({ type: 'resolveFlickeringReality', reroll: state.fluxFlicker.die < 3 ? true : undefined }, 'Flickering Reality')];
  }
  if (state.scintillatingTempoWindow?.owner === actor) {
    return [...rosterStratagemTargets(state, actor, 'Scintillating Tempo', true).flatMap(target =>
      rosterStratagemPayments(state, actor, [target.unit], 'Scintillating Tempo').map(payment => describe({
        type: 'useRosterStratagem', rule: 'Scintillating Tempo', units: [target.unit], discount: payment.discount,
      }, 'Scintillating Tempo'))), describe({ type: 'declineScintillatingTempo' }, 'Пропустить Scintillating Tempo')];
  }
  const screamingTargets = screamingDescentTargets(state);
  if (screamingTargets.size) return state.screamingDescent?.owner !== actor ? [] :
    [...screamingTargets.keys()].map(target => describe({ type: 'resolveScreamingDescent', target }, 'Screaming Descent'));
  const spiderTargets = spiderSpecimensTargets(state);
  if (spiderTargets.size) return state.spiderSpecimens?.owner !== actor ? [] :
    [...spiderTargets.keys()].map(target => describe({ type: 'resolveSpiderSpecimens', target }, 'Specimens For The Spider'));
  const policy = frame.tacticalPolicy ?? activeTacticalPolicy;
  const models = (state.models ?? []).filter(onField);
  const own = unitsOf(models, actor);
  const rival = unitsOf(models, enemySeat(actor));
  const reactiveCharges = outOfPhaseChargeOptions(state);
  if (reactiveCharges.length) {
    if (state.outOfPhaseCharge?.owner !== actor) return [];
    const choices = reactiveCharges.flatMap(({ unit, enemies, payments }) => enemies.flatMap(enemy => payments.map(payment => {
      const members = own.get(unit), target = rival.get(enemy.unit);
      const edge = members && target ? Math.min(...members.flatMap(model => target.map(victim => baseDistance(model, victim)))) : Infinity;
      const value = policy.aowPressure && members && target ? chargeChance(edge - 1) *
        (Math.min(6, meleePotential(state, members, target)) + Number(unitStartedAction(state, enemy.unit)) * 2) : 0;
      return { value, choice: describe({ type: 'resolveOutOfPhaseCharge', unit, targets: [enemy.unit], discount: payment.discount },
        state.outOfPhaseCharge!.rule) };
    })));
    return [...choices.sort((a, b) => b.value - a.value).map(row => row.choice),
      describe({ type: 'resolveOutOfPhaseCharge' }, 'Пропустить реактивный чардж')];
  }
  const divine = divineInterventionOption(state);
  if (divine) {
    if (divine.model.owner !== actor) return [];
    const action = { type: 'resolveDivineIntervention' as const, id: divine.model.id };
    const lowDice = [...divine.miracles].sort((first, second) => first.value - second.value)
      .filter(die => die.value <= 3).slice(0, Math.max(0, Math.min(3, divine.model.maxWounds - 2))).map(die => die.id);
    const payment = divine.payments.find(offer => offer.discount) ?? divine.payments[0];
    return [payment && stratagemTargetAvailable(state, divine.model.id)
      ? describe({ ...action, discard: lowDice, discount: payment.discount }, 'Divine Intervention') :
      describe(action, 'Пропустить Divine Intervention')];
  }
  const postmortality = divineInterventionOption(state, true);
  const stagedDeath = divineInterventionOption(state, 'Staged Death');
  if (stagedDeath) {
    if (stagedDeath.model.owner !== actor) return [];
    const payment = stagedDeath.payments[0];
    return [describe({ type: 'resolveStagedDeath', id: stagedDeath.model.id,
      accept: payment ? true : undefined, discount: payment?.discount }, 'Staged Death')];
  }
  if (postmortality) {
    if (postmortality.model.owner !== actor) return [];
    const payment = postmortality.payments.find(offer => offer.discount) ?? postmortality.payments[0];
    return [describe({ type: 'resolvePostmortality', id: postmortality.model.id,
      tokens: payment && postmortality.tokens ? Math.min(postmortality.model.maxWounds, postmortality.tokens) : undefined,
      discount: payment?.discount }, 'Postmortality')];
  }
  const pending = state.pending;
  const ritual = state.cabalRitual;
  if (ritual && !state.floatingDeathDamage && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length &&
      !state.collateralDamageQueue?.length && !pending) {
    if (ritual.owner !== actor) return [];
    const difficulty = cabalRituals.find(rule => rule.name === ritual.rule)!;
    if (ritual.focusPending) {
      const payment = arcaneFocusPayments(state, actor)[0];
      return [describe(payment && ritual.dice.reduce((sum, die) => sum + die, 0) < difficulty.warp ?
        { type: 'resolveArcaneFocus', reroll: true, discount: payment.discount } : { type: 'resolveArcaneFocus' })];
    }
    if (ritual.daggerPending) {
      const missing = difficulty.warp - ritual.dice.reduce((sum, die) => sum + die, 0);
      const wounds = state.models?.find(model => model.id === ritual.source)?.wounds ?? 0;
      return [describe({ type: 'resolveWarpmeldDagger', use: missing > 0 && missing <= 3 && wounds > 3 })];
    }
    if (ritual.syphonPending) {
      const [first, second, rolled] = ritual.dice;
      const legal = [...warpSyphonTargets(state, actor).keys()];
      return [describe({ type: 'resolveWarpSyphon', target: first !== second &&
        (rolled === first || rolled === second || first + second + rolled < difficulty.warp) ? legal[0] : undefined })];
    }
    if (ritual.total === undefined) {
      return [describe({ type: 'resolveCabalTest', channel: ritual.dice[0] !== ritual.dice[1] &&
        ritual.dice.reduce((sum, die) => sum + die, 0) < difficulty.warp })];
    }
    const target = [...cabalRitualTargets(state, actor).keys()][0];
    return [describe({ type: 'chooseCabalTarget', target, visible: target ? true : undefined })];
  }
  const shield = shieldOfFaithOptions(state);
  if (shield.length) {
    if (shield[0].source.owner !== actor) return [];
    const beneficiary = shield.find(option => hasKeyword(option.source.keywords, 'JUMP PACK')) ?? shield[0];
    const payment = beneficiary.payments.find(offer => offer.discount) ?? beneficiary.payments[0];
    return [describe({ type: 'resolveShieldOfFaith', unit: beneficiary.unit, discount: payment.discount }, 'Shield of Faith')];
  }
  const coherenceLosses = coherenceCasualtyUnits(state);
  const resolveCoherence = coherenceLosses.length && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length &&
    !state.floatingDeathDamage && !state.floatingDeath?.length && !state.postShotChoice?.length;
  function coherenceChoice() {
    const members = coherenceLosses.find(group => group[0].owner === actor);
    if (!members) return [];
    const [best] = casualtyOrder(state, members);
    return [describe({ type: 'removeCoherenceCasualty', id: best.id },
      'Восстановить когеренцию, сохранив контроль и боевой вклад · ' + best.unit)];
  }
  if (resolveCoherence && !state.phaseOpening) return coherenceChoice();
  const opponent = [...rival.values()].flat();
  const admin = (action: Action) => [describe(action)];
  if ([2, 4].includes(state.phase) && hasKeyword(state.rosterDetachments?.[actor], 'Warpmeld Pact')) {
    for (const members of own.values()) {
      if (members.reduce((sum, model) => sum + model.wounds, 0) < 5) continue;
      const mode = warpmeldSacrificeOptions(state, actor, members[0].id)[0];
      if (mode && (mode === 'offence' || pending?.type === 'shot' && (pending.additionalWeapons?.length ?? 0) >= 2)) {
        return admin({ type: 'useWarpmeldSacrifice', id: members[0].id, mode });
      }
    }
  }
  const repeat = riseToChallengeOptions(state)[0];
  if (repeat) return repeat.owner === actor ? admin({ type: 'useRiseToChallenge', id: repeat.id, mode: 'sustained' }) : [];
  for (const model of state.models ?? []) {
    for (const option of worldEatersEnhancementOptions(state, actor, model.id)) {
      if (option.rule === 'Infernal Infusion' && (!onField(model) || !engaged(model, opponent))) continue;
      if (option.rule === 'Archslaughterer' && state.round === 1) continue;
      const target = option.targets?.sort((a, b) => b.wounds - a.wounds)[0]?.id;
      return admin({ type: 'useWorldEatersEnhancement', id: model.id, rule: option.rule, target });
    }
    const wrath = wrathOfKhorneOptions(state, actor, model.id);
    if (wrath.length) {
      const group = own.get(model.id.split('-').slice(0, 2).join('-')) ?? [];
      const facesMassedUnits = [...rival.values()].some(enemies => enemies.length >= 5 && group.some(member => engaged(member, enemies)));
      return admin({ type: 'selectWrathOfKhorne', id: model.id, mode: facesMassedUnits ? 'cleave' : 'ap' });
    }
  }
  if (pending?.type === 'shot' && hasKeyword(state.rosterDetachments?.[enemySeat(pending.player)], 'Carnival of Excess')) {
    const darkBlessings = models.map(model => phaseDefenceOption(state, model.owner, model.id))
      .find(option => option?.rule.name === 'Dark Blessings');
    if (darkBlessings) return darkBlessings.source.owner === actor ? admin({ type: 'resolvePhaseDefence', id: darkBlessings.source.id,
      use: (boardModelProfile(state, darkBlessings.source)?.invulnerable ?? 7) > 3 }) : [];
  }
  if (state.phase === 4 && state.phaseOpening && hasKeyword(state.rosterDetachments?.[actor], 'Peerless Bladesmen')) {
    const source = models.find(model => model.owner === actor && blindingSpeedOption(state, actor, model.id) &&
      (own.get(unitOf(model)) ?? []).some(member => inMeleeRange(member, opponent)));
    if (source) return admin({ type: 'useBlindingSpeed', id: source.id });
  }
  const tactician = accomplishedTacticianWindow(state);
  if (tactician) {
    if (tactician.owner !== actor) return [];
    const choice = accomplishedTacticianOptions(state, actor, tactician.hits).find(option =>
      !state.layout?.objectives.some(objective => (own.get(option.unit) ?? []).some(model => modelInObjectiveRange(model, objective))) &&
      opponent.some(enemy => baseDistance(option.target, enemy) <= 17));
    return admin(choice ? { type: 'resolveAccomplishedTactician', id: choice.source.id, unit: choice.unit,
      transport: choice.carrier.id } : { type: 'resolveAccomplishedTactician' });
  }
  if (state.round < 3 && state.phase === 1 && hasKeyword(state.rosterDetachments?.[actor], 'Rapid Evisceration')) {
    for (const model of models) {
      if (model.owner !== actor) continue;
      const target = sublimePrescienceTargets(state, actor, model.id).keys().next().value;
      if (target) return admin({ type: 'selectSublimePrescience', id: model.id, target });
    }
  }
  const advanceOrder = state.leaderAdvanceWindow;
  if (state.active === actor && advanceOrder && (state.advances?.[advanceOrder]?.roll ?? 6) <= 2 &&
      ['Order the Advance', 'Quicksilver Grace', 'Unquestioning Fanaticism'].includes(leaderAdvanceReroll(state, advanceOrder) ?? '')) {
    return admin({ type: 'rerollLeaderAdvance', id: advanceOrder });
  }
  if (state.rosterStratagemEffects?.['Scramble Field offer'] === movementPhaseKey(state)) {
    const scramble = openingRosterStratagemOptions(state, actor).find(option => isReserveDenialStratagem(option.rule));
    if (scramble) {
      const target = scramble.targets.find(option => rosterStratagemPayments(state, actor, [option.unit], scramble.rule).length);
      const payment = target && rosterStratagemPayments(state, actor, [target.unit], scramble.rule)[0];
      return target && payment && (state.scores?.[actor]?.cp ?? 0) >= 2
        ? admin({ type: 'useRosterStratagem', rule: scramble.rule, units: [target.unit], discount: payment.discount })
        : admin({ type: 'declineOpeningRosterStratagem', rule: scramble.rule });
    }
    if (openingRosterStratagemOptions(state, enemySeat(actor)).some(option => isReserveDenialStratagem(option.rule))) return [];
  }
  const priority = agentsPriorityOptions(state, actor);
  if (huronMotivationOptions(state, actor).length) return admin({ type: 'chooseHuronMotivation', mode: 'Huron’s Elite' });
  const chaosMark = chaosMarkedEnemyOptions(state, actor);
  if (chaosMark) {
    const modelsInPlay = models.filter(model => model.owner === actor && hasKeyword(model.keywords, 'HERETIC ASTARTES') &&
      !hasKeyword(model.keywords, 'DAMNED') && model.wounds > 0 && model.position);
    const targets = [...chaosMark.targets.keys()].map(unit => ({ unit,
      opportunity: modelsInPlay.filter(model => (rival.get(unit) ?? []).some(target =>
        baseDistance(model, target) <= 24 && visibleToShooter(state, model, target))).length }));
    const best = targets.sort((a, b) => b.opportunity - a.opportunity)[0];
    if (best) return admin({ type: 'chooseChaosMarkedEnemy', unit: best.unit });
  }
  if (priority) {
    const objective = priority.objectives.findIndex(entry => {
      const nearby = models.filter(model => modelInObjectiveRange(model, entry));
      return nearby.some(model => model.owner === actor && hasKeyword(model.keywords, 'AGENTS OF THE IMPERIUM')) &&
        nearby.some(model => model.owner !== actor);
    });
    const targets = [...priority.targets.keys()].map(target => ({ target, members: rival.get(target) ?? [] }))
      .map(({ target, members }) => ({ target, opportunities: models.filter(model => model.owner === actor &&
        hasKeyword(model.keywords, 'AGENTS OF THE IMPERIUM') && members.some(enemy => baseDistance(model, enemy) <= 18)).length }));
    const best = targets.sort((a, b) => b.opportunities - a.opportunities)[0];
    return admin(objective >= 0 ? { type: 'chooseAgentsPriority', objective } :
      { type: 'chooseAgentsPriority', target: best?.opportunities ? best.target : undefined });
  }
  const sorcery = kindredSorceryOptions(state, actor);
  if (sorcery.length) {
    const preferred = state.round === 1 ? 'Imbued Manifestation' : state.round === 2 ? 'Psychic Maelstrom' : 'Wrath of the Immaterium';
    return admin({ type: 'selectKindredSorcery', mode: sorcery.includes(preferred) ? preferred : sorcery[0] });
  }
  if (state.phase === 1 && state.active === actor && hasKeyword(state.rosterDetachments?.[actor], 'Servants of Change')) {
    for (const model of models) {
      if (model.owner !== actor) continue;
      const target = unravelledFatesTargets(state, actor, model.id).keys().next().value;
      if (target) return admin({ type: 'useUnravelledFates', id: model.id, target });
    }
  }
  if (state.phase === 1 && state.active === actor && hasKeyword(state.rosterDetachments?.[actor], 'Sekhetar Cohort')) {
    for (const model of models) {
      if (model.owner !== actor) continue;
      const option = sekhetarSupportOptions(state, actor, model.id)[0];
      const target = option?.targets.keys().next().value;
      if (option && target) return admin({ type: 'useSekhetarSupport', id: model.id, target, rule: option.rule });
    }
  }
  const xenosDoctrine = hasKeyword(state.rosterDetachments?.[actor], 'Ordo Xenos, Alien Hunters');
  if (xenosDoctrine || policy.aowPressure) {
    const tactics = combatDoctrineOptions(state, actor);
    if (tactics.length && !policy.aowPressure) return admin({ type: 'selectCombatDoctrine', mode: state.round > 1 ? tactics[0] : undefined });
    if (tactics.length && policy.aowPressure) {
      const freed = [...own.values()].filter(group => !retreatShootingForecast(state, group[0].id).canShootAfterRetreat &&
        group.some(model => engaged(model, opponent)) &&
        group.some(model => (boardModelProfile(state, model)?.weapons ?? []).some(weapon =>
          weapon.range !== null && weapon.range >= 9 || weapon.range === null && meanCharacteristic(weapon.damage) >= 2))).length;
      if (tactics.includes('tactical') && tacticalDoctrineCommit(freed, state.round)) {
        return [describe({ type: 'selectCombatDoctrine', mode: 'tactical' }, 'Tactical Doctrine · освобождает несколько значимых отрядов')];
      }
      return admin({ type: 'selectCombatDoctrine' });
    }
  }
  if (hasKeyword(state.rosterDetachments?.[actor], 'Ordo Malleus, Daemon Hunters') && state.phaseOpening) {
    for (const model of models) {
      if (model.owner !== actor) continue;
      const target = [...formidableResolveTargets(state, actor, model.id).keys()]
        .find(unit => own.get(unit)?.some(member => state.layout?.objectives.some(objective => modelInObjectiveRange(member, objective))));
      if (target) return admin({ type: 'useFormidableResolve', id: model.id, target });
    }
  }
  const sigil = sigilOfExigenceOptions(state, actor)[0];
  if (sigil && pending?.type === 'shot') {
    const group = own.get(sigil.unit) ?? [];
    const source = models.find(model => model.id === pending.attacker);
    const candidates = source && group.length ? [[6, 6], [6, 38], [54, 6], [54, 38]].map(([x, y]) => {
      const dx = x - group[0].position.x;
      const dy = y - group[0].position.y;
      const placements = group.map(model => ({ id: model.id,
        position: { x: model.position.x + dx, y: model.position.y + dy, z: 0 }, angle: model.angle }));
      return { placements, x, y, distance: Math.hypot(x - source.position.x, y - source.position.y) };
    }).filter(({ placements }) => placements.every(({ position, angle }, index) =>
      !sigilPlacementIssue(state, group[index], position, angle ?? 0, models.filter(model => unitOf(model) !== sigil.unit)))) : [];
    const safest = candidates.sort((a, b) => b.distance - a.distance)[0];
    const sourceWeapon = source && boardModelProfile(state, source)?.weapons?.[pending.weapon];
    return admin({ type: 'resolveSigilOfExigence', id: sigil.source.id, placements:
      safest && sourceWeapon?.range && safest.distance > sourceWeapon.range + 4 && (unitPoints(state, group[0]) ?? 85) >= 100 ?
        safest.placements : undefined });
  }
  if (!pending && state.firstPlayer && hasKeyword(state.rosterDetachments?.[actor], 'Augurium Task Force', 'Banishers', 'Warpbane Task Force')) {
    const ownModels = [...own.values()].flat();
    for (const model of ownModels) {
      const nearest = Math.min(...opponent.map(enemy => baseDistance(model, enemy)));
      for (const option of greyKnightEnhancementOptions(state, actor, model.id)) {
        if (option.rule === 'Grimoire of Conjunctions' && nearest <= 4 || option.rule === 'Shield of Prophecy' && state.round >= 2 && nearest <= 12) {
          return admin({ type: 'useGreyKnightEnhancement', id: model.id, rule: option.rule });
        }
        if (option.rule === 'Paragon of Sanctity' && state.phase === 4 && nearest <= 3 && option.targets.has(unitOf(model))) {
          return admin({ type: 'useGreyKnightEnhancement', id: model.id, rule: option.rule, target: unitOf(model) });
        }
      }
      const move = greyKnightMoveOptions(state, actor, model.id).find(candidate => nearest > 12 && nearest <= 23 && !rosterRoles(state).get(candidate.unit)?.melee);
      if (move) return admin({ type: 'useGreyKnightMove', id: model.id, rule: move.rule });
    }
  }
  const disruption = state.psychostaticDisruption;
  if (disruption) return disruption.arriving === actor ? [] :
    admin({ type: 'resolvePsychostaticDisruption', bearer: disruption.bearers[0] });
  const rosterUse = (rule: RosterStratagem, targets = rosterStratagemTargets(state, actor, rule)) => {
    const target = targets[0];
    if (!target) return;
    const pair = target.synapse && (rule === 'Predatory Imperative' || rule === 'Endless Swarm') ?
      targets.find(other => other.synapse && other.unit !== target.unit) : undefined;
    const mode = rule === 'Predatory Imperative' ? (state.hyperAdaptations?.[actor] === 'Hyper-aggression' ?
      'Swarming Instincts' as const : 'Hyper-aggression' as const) : undefined;
    return admin({ type: 'useRosterStratagem', rule, units: pair ? [target.unit, pair.unit] : [target.unit], mode });
  };
  const forcedMorale = forcedMoraleDecision(state);
  if (forcedMorale) {
    if (forcedMorale.owner !== actor) return [];
    const needed = forcedMorale.leadership + (forcedMorale.tests[0].penalty ?? 0);
    if (forcedMorale.reroll) {
      const total = forcedMorale.reroll.dice.reduce((sum, die) => sum + die, 0);
      return admin({ type: 'resolveForcedMorale', reroll: total < needed ? true : undefined });
    }
    const dice = miracleOptions(state, actor, forcedMorale.tests[0].unit);
    const best = dice.filter(die => die.value > 3 && die.value + 6 >= needed)
      .sort((a, b) => Math.min(b.value, needed - 1) - Math.min(a.value, needed - 1) || a.value - b.value)[0];
    return admin({ type: 'resolveForcedMorale', miracle: best?.id });
  }
  const attackRoll = state.attackRollWindow;
  if (attackRoll?.stage === 'lethalHits') {
    if (attackRoll.owner !== actor) return [];
    return admin({ type: 'resolveAttackRoll', choice: { lethalAutoWounds: attackRoll.lethalCriticalHits ?? 0 } });
  }
  if (attackRoll?.rule === 'Shield of Faith' && attackRoll.owner === actor) {
    const offer = attackRoll.saveDamageDiscounts?.at(-1);
    return admin({ type: 'resolveAttackRoll', choice: offer ? { saveDamageDiscount: offer.source } : 'pass' });
  }
  if (attackRoll && ['Heretek Adept', 'Blessing of the Dark Master'].includes(attackRoll.rule) && attackRoll.owner === actor) {
    const target = models.find(model => model.id === attackRoll.target);
    return admin({ type: 'resolveAttackRoll', choice: target && (target.wounds <= 4 || (unitPoints(state, target) ?? 0) >= 120) ? 'change' : 'pass' });
  }
  if (attackRoll?.rule === 'Protection of the Dark Prince' && attackRoll.owner === actor) {
    const target = models.find(model => model.id === attackRoll.target);
    return admin({ type: 'resolveAttackRoll', choice: attackRoll.stage === 'mortal' ||
      target && (unitPoints(state, target) ?? 0) >= 180 ? 'change' : 'pass' });
  }
  const freeHazardReroll = attackRoll?.stage === 'hazard' && (attackRoll.value ?? 6) - (attackRoll.hazardPenalty ?? 0) <= 2
    ? attackRoll.hazardRerolls?.find(option => option.cost === 0) : undefined;
  if (attackRoll?.commandRerolls && attackRoll.owner === actor) {
    const free = attackRoll.commandRerolls.find(offer => offer.cost === 0);
    const die = attackRoll.rerollDice?.find(option => option.failed);
    return admin({ type: 'resolveAttackRoll', choice: free && die ? { commandReroll: free.source, rerollIndex: die.index } : 'pass' });
  }
  if (attackRoll?.rerollDice && attackRoll.owner === actor) {
    if (choosesMultipleRerolls(attackRoll.rule)) {
      const rerollIndices = attackRoll.rerollDice.filter(die => die.failed).map(die => die.index);
      return admin({ type: 'resolveAttackRoll', choice: rerollIndices.length ? { rerollIndices } : 'keep' });
    }
    const stage = attackRoll.diceStage;
    const die = attackRoll.rerollDice.find(option => option.failed || attackRoll.stage === 'damage' && stage?.sides &&
      option.value < stage.rolls.length * (stage.sides + 1) / 2);
    return admin({ type: 'resolveAttackRoll', choice: die ? { rerollIndex: die.index } : 'keep' });
  }
  if (attackRoll) return attackRoll.owner === actor ? admin({ type: 'resolveAttackRoll',
    choice: attackRoll.stage === 'hazard' ? (freeHazardReroll ? { hazardReroll: freeHazardReroll.source } : 'pass') :
      attackRoll.stage === 'precision' ? 'pass' : (attackRoll.value ?? 0) <= 3 ? 'change' : 'keep' }) : [];
  const watcher = watcherDamageOption(state);
  if (watcher) return watcher.source.owner === actor ? admin({ type: 'resolveWatcher', use: true }) : [];
  const fatal = state.floatingDeathDamage;
  if (fatal && fatal.wounds >= 3) {
    const protection = rosterUse('Protection of the Dark Prince');
    if (protection) return protection;
  }
  if (fatal) return casualtyOrder(state, mortalWoundTargets(state, fatal.target, fatal.offboard).filter(model => model.owner === actor))
    .map(model => describe({ type: 'allocateFloatingDeath', id: model.id }));
  const regeneration = state.commandRegeneration?.[0];
  if (regeneration) {
    if (regeneration.owner !== actor) return [];
    const wounded = (state.models ?? []).filter(model => regeneration.options.includes(model.id))
      .sort((a, b) => Math.min(3, b.maxWounds - b.wounds) - Math.min(3, a.maxWounds - a.wounds))[0];
    return wounded ? admin({ type: 'chooseRegeneration', id: wounded.id }) : [];
  }
  const recovery = reanimationChoices(state, actor);
  if (recovery) return recovery;
  const warlord = coteriePledgeOptions(state, actor).sort((a, b) => b.maxWounds - a.maxWounds)[0];
  if (warlord) return admin({ type: 'pledgeToDarkPrince', pledge: warlord.position ? 1 : 0, warlord: warlord.id });
  const leech = spiritLeechChoice(state);
  if (leech) return leech.owner === actor ? leech.targets.map(model => describe({ type: 'resolveSpiritLeech', id: model.id })) : [];
  if (state.doctrineCopy) return state.doctrineCopy.owner === actor ?
    admin({ type: 'copyUnitDoctrine', id: state.doctrineCopy.targets[0], use: true }) : [];
  const horror = splitHorrorOption(state);
  if (horror) return horror.owner === actor ? admin({ type: 'placeSplitHorror' }) : [];
  if (state.summonTheCult?.length && !state.floatingDeath?.length && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length && !state.proximityMove) {
    const marker = state.summonTheCult.find(entry => entry.owner === actor);
    if (!marker) return [];
    const near = (sources: NonNullable<Snapshot['models']>, radii: number[]) => sources.flatMap(source => {
      const p = source.position!;
      return [{ x: p.x, y: p.y }, ...radii.flatMap(radius =>
        Array.from({ length: 16 }, (_, i) => ({ x: p.x + radius * Math.cos(i * Math.PI / 8),
          y: p.y + radius * Math.sin(i * Math.PI / 8) })))];
    });
    const free = near(summonTheCultSources(state, actor), [6, 3, 9, 12])
      .find(point => !summonTheCultPlacementIssue(state, actor, point));
    // With just one marker, preserve CP if the intrinsic replacement is legal.
    // A paid choice can preserve a second threatened marker before using it.
    if (marker.stratagem && free && state.summonTheCult.filter(entry => entry.owner === actor).length === 1) {
      return admin({ type: 'resolveSummonTheCult' });
    }
    const position = !marker.stratagem ? free : marker.stratagem === 'In the Shadow of Iron'
      ? near(cultMarkerIronSources(state, actor), [3, 6, 8, 9])
        .find(point => !summonTheCultPlacementIssue(state, actor, point, marker.id))
      : findCultAmbushMarkerPlacement(state, actor);
    return admin({ type: 'resolveSummonTheCult', relocation: position &&
      !summonTheCultPlacementIssue(state, actor, position, marker.id) ? { id: marker.id, position } : undefined });
  }
  const vulkan = models.find(model => canSelectVulkanObjective(state, model.owner, model.id));
  if (vulkan) {
    if (vulkan.owner !== actor) return [];
    const nearest = state.layout!.objectives.map((objective, index) => ({ index, distance: distanceToObjective(vulkan, objective) }))
      .sort((left, right) => left.distance - right.distance)[0];
    return admin({ type: 'selectVulkanObjective', id: vulkan.id, objective: nearest.index });
  }
  if (state.fallBackInterruption?.options.length && !state.deadlyDemise?.length && !state.deadlyDemiseDamage?.length) {
    if (state.fallBackInterruption.owner !== actor) return [];
    const response = state.fallBackInterruption.options[0];
    return admin(isFallBackInterruptionStratagem(response.rule)
      ? { type: 'resolveFallBackInterruption', id: response.id, rule: response.rule, skip: true }
      : { type: 'resolveFallBackInterruption', id: response.id });
  }
  const mine = state.floatingDeath?.[0];
  if (mine) {
    const source = models.find(model => model.id === mine);
    return source?.owner === actor ? [...floatingDeathTargets(state, source).keys()]
      .map(target => describe({ type: 'resolveFloatingDeath', mine, target })) : [];
  }
  // Older saved chains may already contain an in-progress emergency
  // allocation. Finish it first, matching the server/UI recovery order.
  const emergencyDamage = state.emergencyDisembarkDamage;
  if (emergencyDamage) return emergencyDamage.owner === actor
    ? mortalWoundTargets(state, emergencyDamage.target, true).map(model => describe({ type: 'allocateEmergencyDisembark', id: model.id }))
    : [];
  const damage = state.deadlyDemiseDamage?.[0];
  if (damage) return casualtyOrder(state, mortalWoundTargets(state, damage.target).filter(model => model.owner === actor))
    .map(model => describe({ type: 'allocateDeadlyDemise', id: model.id }));
  const demise = state.deadlyDemise?.[0];
  if (demise) {
    const carrier = state.models?.find(model => model.id === demise);
    const detonators = carrier ? detonatorOptions(state, carrier) : [];
    if (detonators.length && carrier) {
      if (detonators[0].owner !== actor) return [];
      const affected = (state.models ?? []).filter(model => model.position && model.wounds > 0 && baseDistance(carrier, model) <= 6);
      const allyUnits = new Set(affected.filter(model => model.owner === actor).map(model => model.id.split('-').slice(0, 2).join('-')));
      const enemyUnits = new Set(affected.filter(model => model.owner !== actor).map(model => model.id.split('-').slice(0, 2).join('-')));
      const use = enemyUnits.size > allyUnits.size && [...detonators].sort((a, b) => Number(!a.discount) - Number(!b.discount))[0];
      return admin({ type: 'resolveDeadlyDemise', id: demise, detonator: use ? use.unit : 'skip', discount: use ? use.discount : undefined });
    }
    if (!demise.startsWith(actor + '-')) return [];
    if (carrier?.position) {
      const passengers = trappedPassengerUnits(state, carrier);
      if (passengers.length) {
        const unit = passengers[0];
        if (!state.emergencyDisembarkHazards?.[carrier.id + ':' + unit]) return [
          describe({ type: 'rollEmergencyDisembark', id: unit }, 'Броски опасности за пассажиров перед аварийной высадкой')];
        return emergencyDisembark(state, { ...carrier, position: carrier.position }, unit);
      }
      const targets = new Map((state.models ?? []).filter(model => model.position && model.wounds > 0 && baseDistance(carrier, model) <= 6)
        .map(model => [unitOf(model), model.owner]));
      const value = [...targets.values()].reduce<number>((total, owner) => total + (owner === actor ? -1 : 1), 0);
      const clarity = value > 0 && cyberneticaReactionSources(state, carrier, 'Emotionless Clarity')[0];
      if (clarity) return admin({ type: 'resolveDeadlyDemise', id: demise, emotionlessClarity: clarity.id });
    }
    return admin({ type: 'resolveDeadlyDemise', id: demise });
  }
  if (state.yieldCommand) return state.yieldCommand.owner === actor ?
    admin({ type: 'resolveYieldCommand', objective: state.yieldCommand.objectives[0], change: 1 }) : [];
  const yieldReward = state.yieldRewards?.[0];
  if (yieldReward) return yieldReward.owner === actor ? admin({ type: 'resolveYieldReward', amount: yieldReward.max }) : [];
  const summons = reverberatingSummonsOptions(state);
  if (summons) return summons.owner === actor ? admin({ type: 'resolveReverberatingSummons', target: summons.targets.keys().next().value }) : [];
  const demolition = state.models?.find(model => model.id === state.demolitionCharges?.[0]);
  const demolitionTarget = demolition && [...demolitionChargeTargets(state, demolition).keys()][0];
  if (demolition && demolitionTarget) return demolition.owner === actor ?
    admin({ type: 'resolveDemolitionCharges', id: demolition.id, target: demolitionTarget }) : [];
  const mechanised = state.mechanisedOrders?.[0];
  const reactiveGuard = state.guardReactiveOrders?.[0];
  if (reactiveGuard && !state.proximityMove && !state.floatingDeathDamage && !state.floatingDeath?.length) {
    if (!reactiveGuard.startsWith(actor + '-')) return [];
    const order = guardOrderOptions(state, actor, reactiveGuard, 'reactiveCommand');
    const target = order?.targets.find(entry => !entry.current.includes('Take Aim!'));
    return target && order?.orderNames.includes('Take Aim!') ? admin({ type: 'issueGuardOrder', id: reactiveGuard,
      source: 'reactiveCommand', target: target.id, order: 'Take Aim!', replace: target.current.length >= target.slots ? target.current[0] : undefined }) :
      admin({ type: 'skipReactiveGuardOrder', id: reactiveGuard });
  }
  if (mechanised && !state.proximityMove && !state.drakolithe?.length) {
    const option = guardOrderOptions(state, actor, mechanised.source, 'mechanisedSpearhead');
    const target = option?.targets[0];
    const order = option?.orderNames.find(name => !target?.current.includes(name));
    if (order && target) return admin({ type: 'issueGuardOrder', id: mechanised.source, target: target.id, order,
      source: 'mechanisedSpearhead', replace: target.slots > 1 && target.current.length >= target.slots ? target.current[0] : undefined });
    if (option) return admin({ type: 'skipMechanisedOrder', id: mechanised.source });
  }
  const litany = state.litanyOfDeeds?.[0];
  if (litany) return litany.owner === actor ? admin({ type: 'resolveLitanyOfDeeds', reroll: litany.value <= 3 }) : [];
  const chaplet = chapletOfSacrificeChoice(state, state.active);
  if (chaplet) return state.active === actor ? admin({ type: 'resolveChapletOfSacrifice',
    miracles: chaplet.miracles.filter(die => die.value <= 3).sort((a, b) => a.value - b.value)
      .slice(0, chaplet.maximum).map(die => die.id) }) : [];
  const blockedOverwatch = state.overwatchBlockChoice;
  if (blockedOverwatch && state.active === actor) {
    const target = blockedOverwatch.targets.find(unit => rival.has(unit));
    if (target) return admin({ type: 'useOverwatchBlock', id: blockedOverwatch.source, target });
  }
  const shotEffect = state.postShotChoice?.[0];
  if (shotEffect) {
    if (shotEffect.owner !== actor) return [];
    if (shotEffect.rule === 'Lethal Obsession') {
      const members = own.get(shotEffect.source.split('-').slice(0, 2).join('-')) ?? [];
      const target = lethalObsessionChoice(state, actor, members, rival, shotEffect.targets);
      return admin({ type: 'resolvePostShotImpact', id: shotEffect.source, target });
    }
    const target = shotEffect.targets.find(unit => (shotEffect.rule === 'Prophet of Destruction' ? own : rival).has(unit));
    if (postShotStratagem(shotEffect.rule)) {
      const offers = postShotStratagemPayments(state, actor, shotEffect.source, shotEffect.rule);
      const payment = offers.find(offer => offer.discount || (state.scores?.[actor]?.cp ?? 0) >= 3);
      return admin({ type: 'resolvePostShotImpact', id: shotEffect.source, target: payment ? target : undefined, discount: target && payment?.discount || undefined });
    }
    if (target) return admin({ type: 'resolvePostShotImpact', id: shotEffect.source, target });
  }
  const infection = parasiticInfectionOption(state);
  if (infection) {
    if (infection.owner !== actor) return [];
    const skip = admin({ type: 'resolveParasiticInfection', choice: 'skip' });
    const source = models.find(model => model.id === infection.source);
    if (!source) return skip;
    if (!infection.count) return [...admin({ type: 'resolveParasiticInfection', choice: 'roll' }), ...skip];
    const parts = ripperSwarmTokens(state, actor, Array(infection.count).fill(null));
    const radiusLimit = radius(source) + radius(parts[0]) + 3;
    const points = sampleDestinations(source.position, radiusLimit, undefined, 24);
    for (const point of points) for (const angle of [0, 45, 90, 135]) {
      const positions = gridPositions(parts, point, Math.ceil(Math.sqrt(parts.length)), angle);
      const rippers = ripperSwarmTokens(state, actor, positions);
      if (!parasiticInfectionPlacementIssue(state, source, infection.victim, rippers, true)) {
        return [...admin({ type: 'resolveParasiticInfection', choice: 'place', positions }), ...skip];
      }
    }
    return skip;
  }
  const frenzy = helbruteFrenzyOptions(state);
  if (frenzy.length) {
    const helbrute = frenzy.find(model => model.owner === actor);
    return helbrute ? admin({ type: 'resolveHelbruteFrenzy', id: helbrute.id, use: inMeleeRange(helbrute, opponent) }) : [];
  }
  if (state.commanderBattleShock) {
    const test = state.commanderBattleShock;
    return test.owner === actor ? admin({ type: 'resolveCommanderBattleShock',
      reroll: test.dice.reduce((sum, die) => sum + die, 0) < test.leadership ? true : undefined }) : [];
  }
  const counterOwner = counteroffensiveOwner(state);
  const counter = counteroffensiveOptions(state, counterOwner);
  if (counter) {
    if (actor !== counterOwner) return [];
    if (fightOrder(state).next !== actor) {
      for (const target of counter.choices) {
        const source = target.costs.find(cost => cost.ability || cost.stratagem);
        if (source) return admin({ type: 'resolveCounteroffensive', id: target.source.id, ability: source.ability,
          stratagem: source.stratagem, discount: source.discount });
      }
    }
    return admin({ type: 'resolveCounteroffensive' });
  }
  const closingObjectiveCard = destroyedObjectiveStratagemOptions(state, actor)[0] ?? closingObjectiveStratagemOptions(state, actor)[0];
  if (closingObjectiveCard) return admin({ type: 'declineOpeningObjectiveStratagem', rule: closingObjectiveCard });
  if (closingObjectiveStratagemOptions(state, enemySeat(actor)).length || destroyedObjectiveStratagemOptions(state, enemySeat(actor)).length) return [];
  const closingCard = closingRosterStratagemOptions(state, actor)[0];
  if (closingCard) {
    const payment = closingCard.targets.flatMap(target => rosterStratagemPayments(state, actor, [target.unit], closingCard.rule)
      .map(cost => ({ target, cost })))[0];
    if (payment) return admin({ type: 'useRosterStratagem', rule: closingCard.rule,
      units: [payment.target.unit], beneficiaries: isBondsmanStratagem(closingCard.rule)
        ? bondsmanStratagemPartners(state, actor, payment.target.unit, closingCard.rule)?.map(partner => partner.unit) : undefined,
      discount: payment.cost.discount });
    return admin({ type: 'declineClosingRosterStratagem', rule: closingCard.rule });
  }
  if (closingRosterStratagemOptions(state, enemySeat(actor)).length) return [];
  if (!state.pending && state.sadisticFulcrum?.phase === movementPhaseKey(state) && state.sadisticFulcrum.source.startsWith(actor + '-')) {
    return admin({ type: 'selectSadisticFulcrum', target: sadisticFulcrumTargets(state, actor)[0]?.id });
  }
  if (state.phaseOpening) {
    const support = tauSupportOptions(state, actor)[0];
    if (support) return admin({ type: 'selectTauSupport', id: support.source.id, rule: support.rule,
      objective: support.objectives.length ? Math.floor(support.objectives.length / 2) : undefined,
      targets: [...support.targets.keys()].slice(0, 1) });
    const archraider = corsairArchraiderOptions(state, actor)[0];
    if (archraider) return admin({ type: 'selectArchraider', id: archraider.id });
    if (corsairArchraiderOptions(state, enemySeat(actor)).length) return [];
    const lucid = lucidEyeOptions(state, actor)[0];
    if (lucid) {
      const dice = state.fateDice?.[actor] ?? [];
      const spare = dice.findIndex(value => value < 6 && dice.filter(die => die === value).length > 1 && !dice.includes(value + 1));
      return admin({ type: 'useLucidEye', id: lucid.id, die: spare >= 0 ? spare : undefined, change: spare >= 0 ? 1 : undefined });
    }
    const reprisal = lethalReprisalOptions(state, actor)[0];
    if (reprisal) return admin({ type: 'selectLethalReprisal', target: reprisal[0] });
    if (lethalReprisalOptions(state, enemySeat(actor)).length) return [];
    const spiritGuide = spiritConclaveGuideOptions(state, actor)[0];
    if (spiritGuide) return admin({ type: 'selectSpiritConclaveGuide', id: spiritGuide.source.id, guide: spiritGuide.guide,
      target: spiritGuide.targets.keys().next().value });
    const guiding = guidingPresenceOptions(state, actor)[0];
    if (guiding) return admin({ type: 'selectGuidingPresence', id: guiding.source.id, target: guiding.targets.keys().next().value });
    const contractWounds = (unit: string) => (state.models ?? []).filter(model => model.id.startsWith(unit + '-'))
      .reduce((sum, model) => sum + model.wounds, 0);
    const contract = [...murderousAgendaOptions(state, actor)].sort((left, right) =>
      contractWounds(left.target) - contractWounds(right.target))[0];
    if (contract) return admin({ type: 'selectMurderousAgenda', mode: contract.mode, target: contract.target });
    const leechbite = leechbitePlateOptions(state, actor)[0];
    if (leechbite) return admin({ type: 'resolveLeechbitePlate', id: leechbite.id, use: leechbite.maxWounds - leechbite.wounds >= 2 });
    if (murderousAgendaOptions(state, enemySeat(actor)).length || leechbitePlateOptions(state, enemySeat(actor)).length) return [];
    const conductor = conductorOfTormentOption(state, actor);
    if (conductor) return admin({ type: 'resolveConductorOfTorment', use: conductor.gain });
    const cunning = labyrinthineCunningOption(state, actor);
    if (cunning) return admin({ type: 'resolveLabyrinthineCunning', mode: 'roll' });
    const drugs = combatDrugOptions(state, actor);
    if (drugs) return admin({ type: 'selectCombatDrugs', mode: state.round === 1 && drugs.includes('Hypex') ? 'Hypex' : 'random' });
    const chrono = models.find(model => model.owner === actor && chronoshardOption(state, actor, model.id) &&
      models.some(enemy => enemy.owner !== actor && inMeleeRange(model, [enemy])));
    if (chrono) return admin({ type: 'useChronoshard', id: chrono.id });
    const bombardment = radBombardmentOptions(state, actor);
    if (bombardment) {
      const cover = [...bombardment.targets.keys()].filter(unit => {
        const members = own.get(unit) ?? [];
        const wounds = members.reduce((sum, model) => sum + model.wounds, 0);
        const valuable = members.some(model => hasKeyword(model.keywords, 'CHARACTER') || model.oc === 0);
        return wounds <= 3 || valuable && state.active === actor;
      });
      return admin({ type: 'resolveRadBombardment', cover });
    }
    if (radBombardmentOptions(state, enemySeat(actor))) return [];
    const acquisition = acquisitionObjectiveOptions(state, actor);
    if (acquisition.length) {
      const marks = acquisition.map((objective, index) => ({
        index,
        score: models.filter(model => modelInObjectiveRange(model, objective)).reduce((sum, model) =>
          sum + (exploratorBearer(state, model, 'Magos') ? 5 : 1), 0) + opponent.filter(model => modelInObjectiveRange(model, objective)).length,
      })).sort((a, b) => b.score - a.score);
      return admin({ type: 'selectAcquisitionObjective', index: marks[0].index });
    }
    if (omnissiahBenedictionOptions(state, actor)) {
      const weapons = models.filter(model => hasKeyword(model.keywords, 'CULT MECHANICUS'))
        .flatMap(model => boardModelProfile(state, model)?.weapons ?? []);
      const melee = weapons.filter(weapon => weapon.range === null && weapon.strength >= 4).length;
      return admin({ type: 'selectOmnissiahBenediction', mode: melee > weapons.length / 2 ? 'Citation in Savagery' : 'Panegyric Procession' });
    }
    if (omnissiahBenedictionOptions(state, enemySeat(actor))) return [];
    const autosermon = models.find(model => omnissiahAutosermonSource(state, actor, model.id) &&
      opponent.some(enemy => baseDistance(model, enemy) <= 10));
    if (autosermon) return admin({ type: 'useOmnissiahAutosermon', id: autosermon.id });
    const cantic = canticThrallnetOptions(state, actor);
    if (cantic) {
      const target = [...cantic.targets.keys()].sort((a, b) =>
        (own.get(b)?.reduce((sum, model) => sum + model.oc + model.wounds, 0) ?? 0) -
        (own.get(a)?.reduce((sum, model) => sum + model.oc + model.wounds, 0) ?? 0))[0];
      return admin({ type: 'selectCanticThrallnet', target });
    }
    if (canticThrallnetOptions(state, enemySeat(actor))) return [];
    const caducatrix = state.models?.find(model => model.maxWounds - model.wounds >= 4 &&
      phaseHealingOption(state, actor, model.id));
    if (caducatrix) return admin({ type: 'useCommandHealing', id: caducatrix.id, rule: 'Pareldor’s Caducatrix' });
    const putrid = state.models?.find(model => model.maxWounds - model.wounds >= 3 && phaseHealingOption(state, actor, model.id, 'Putrid Carapace'));
    if (putrid) return admin({ type: 'useCommandHealing', id: putrid.id, rule: 'Putrid Carapace' });
    if (state.phase === 2) {
      const recipient = enemySeat(state.active);
      const animus = models.flatMap(model => [...animusDamperOptions(state, recipient, model.id)].map(([target]) => ({
        id: model.id, target, score: models.filter(enemy => unitOf(enemy) === target).reduce((sum, enemy) => sum + enemy.wounds, 0),
      }))).sort((a, b) => b.score - a.score)[0];
      if (animus) return actor === recipient ? admin({ type: 'resolveAnimusDamper', id: animus.id, target: animus.target }) : [];
      if (actor === state.active) {
        const source = distortionExpansionOptions(state, actor).find(model => model.wounds > 6 &&
          [...rival.values()].some(group => {
            const distance = Math.min(...group.map(enemy => baseDistance(model, enemy)));
            return distance > 6 && distance <= 9;
          }));
        if (source) return admin({ type: 'expandDistortionFields', id: source.id });
      }
    }
    const smokeOwner = enemySeat(state.active);
    const openingCard = openingRosterStratagemOptions(state, actor)[0];
    if (openingCard?.rule === 'Order the Advance') {
      const candidates = openingCard.targets.map(target => ({
        source: target.unit,
        beneficiaries: commandSupportTargets(state, actor, target.unit).map(entry => entry.unit),
        payment: rosterStratagemPayments(state, actor, [target.unit], openingCard.rule)[0],
      })).filter(option => option.payment && option.beneficiaries.length >= 2)
        .sort((a, b) => b.beneficiaries.length - a.beneficiaries.length);
      const choice = candidates[0];
      if (choice) return admin({ type: 'useRosterStratagem', rule: openingCard.rule, units: [choice.source],
        beneficiaries: choice.beneficiaries, discount: choice.payment.discount });
    }
    if (openingCard?.rule === 'Fleshy Curse') {
      const options = openingCard.targets.flatMap(source => {
        const payment = rosterStratagemPayments(state, actor, [source.unit], openingCard.rule)[0];
        return payment ? (source.enemyTargets ?? []).map(target => ({ source, target, payment,
          wounds: models.filter(model => model.id.startsWith(target.unit + '-') && model.wounds > 0)
            .reduce((total, model) => total + model.wounds, 0) })) : [];
      }).sort((a, b) => a.wounds - b.wounds);
      const best = options[0];
      if (best && (best.wounds <= 3 || best.payment.discount)) return admin({ type: 'useRosterStratagem',
        rule: openingCard.rule, units: [best.source.unit], enemyTarget: best.target.unit, discount: best.payment.discount });
    }
    if (openingCard) return admin({ type: 'declineOpeningRosterStratagem', rule: openingCard.rule });
    if (openingRosterStratagemOptions(state, enemySeat(actor)).length) return [];
    const objectiveCard = openingObjectiveStratagemOptions(state, actor)[0];
    if (objectiveCard === 'Claimed for the Dark Gods') {
      const free = objectiveStratagemTargets(state, actor, objectiveCard).filter(target => state.objectiveState?.[target.objective]?.secured !== actor)
        .flatMap(target => objectiveStratagemPayments(state, actor, objectiveCard, target.unit)
          .filter(payment => payment.discount?.startsWith('tyrannicalCourt:')).map(payment => ({ target, payment })))[0];
      if (free) return admin({ type: 'useObjectiveStratagem', rule: objectiveCard, unit: free.target.unit,
        objective: free.target.objective, discount: free.payment.discount });
    }
    if (objectiveCard) return admin({ type: 'declineOpeningObjectiveStratagem', rule: objectiveCard });
    if (openingObjectiveStratagemOptions(state, enemySeat(actor)).length) return [];
    const smoke = models.flatMap(model => smokescreenOptions(state, smokeOwner, model.id) ?? []);
    if (smoke.length) {
      if (actor !== smokeOwner) return [];
      for (const option of smoke) {
        const choice = option.choices.find(choice => choice.cost === 0);
        if (choice && option.members.some(receiver => opponent.some(enemy => boardModelProfile(state, enemy)?.weapons?.some(weapon =>
          weapon.range !== null && baseDistance(receiver, enemy) <= weapon.range && visibleToShooter(state, enemy, receiver))))) {
          return admin({ type: 'resolveSmokescreen', id: option.members[0].id, mode: choice.mode, discount: 'discount' in choice ? choice.discount : undefined });
        }
      }
      return admin({ type: 'resolveSmokescreen' });
    }
    const fated = models.find(model => canSelectFatedHero(state, actor, model.id));
    if (fated) {
      const targetCount = (keyword: typeof fatedHeroKeywords[number]) =>
        new Set(models.filter(model => model.owner !== actor && model.wounds > 0 && hasKeyword(model.keywords, keyword)).map(unitOf)).size;
      const [keyword] = [...fatedHeroKeywords].sort((a, b) => targetCount(b) - targetCount(a));
      return admin({ type: 'selectFatedHero', id: fated.id, keyword });
    }
    if (models.some(model => model.owner !== actor && canSelectFatedHero(state, model.owner, model.id))) return [];
    const relic = models.map(model => matriarchRelicOption(state, actor, model.id)).find(Boolean);
    if (relic) return admin({ type: 'selectMatriarchRelics', id: relic.source.id,
      relics: relic.limit === 1 ? ['Icon of the Valorous Heart'] : ['The Fiery Heart', 'Icon of the Valorous Heart'] });
    if (models.some(model => model.owner !== actor && matriarchRelicOption(state, model.owner, model.id))) return [];
    const defence = models.map(model => phaseDefenceOption(state, actor, model.id)).find(Boolean);
    if (defence) {
      const { source, rule } = defence;
      const receivers = 'unit' in rule ? own.get(unitOf(source)) ?? [source] : [source];
      const use = receivers.some(receiver => rule.save < (boardModelProfile(state, receiver)?.invulnerable ?? 7) &&
        (state.phase === 4 ? engaged(receiver, opponent) : state.phase === 2 && state.active !== actor &&
          opponent.some(enemy => boardModelProfile(state, enemy)?.weapons?.some(weapon => weapon.range !== null && weapon.ap < 0 &&
            baseDistance(receiver, enemy) <= weapon.range && visibleToShooter(state, enemy, receiver)))));
      return admin({ type: 'resolvePhaseDefence', id: source.id, use });
    }
    if (models.some(model => model.owner !== actor && phaseDefenceOption(state, model.owner, model.id))) return [];
    if (state.phase === 0) {
      const horror = models.flatMap(model => moraleAbilityOptions(state, model.owner, model.id)
        .filter(option => option.rule === 'Soulless Horror').map(option => ({ model, option })))[0];
      if (horror) return horror.model.owner === actor ? admin({ type: 'useMoraleAbility', id: horror.model.id,
        rule: horror.option.rule, target: horror.option.targets[0].units.length > 1 || state.round === 5 ? 'all' : 'skip' }) : [];
    }
    // Resolve mandatory marks before actions that would close the phase opening.
    const openingMark = models.flatMap(model => timedEnemyMarkOptions(state, model.owner, model.id))
      .find(({ rule }) => rule.timing === 'start' && ('required' in rule || 'opponent' in rule || rule.phase === 4));
    if (openingMark) return openingMark.source.owner === actor ? chooseTimedMark(openingMark) : [];
    // With no eligible fighters the end-of-phase check can be due as soon as
    // Fight opens. Both players must still finish their opening choices first.
    if (resolveCoherence) return coherenceChoice();
    const fullThrottle = models.find(model => commanderModeOptions(state, actor, model.id)?.config.rule === 'Full Throttle');
    if (fullThrottle) return admin({ type: 'selectCommanderMode', id: fullThrottle.id, mode: 'Turbo Engine' });
    const infiltration = models.map(model => cultInfiltrationOptions(state, actor, model.id)).find(Boolean);
    if (infiltration) {
      const threats = opponent.filter(model => !hasKeyword(model.keywords, 'AIRCRAFT'));
      const objectives = state.layout?.objectives.flatMap(objective => objective.marker ?? []) ?? [];
      const score = (position: Point) => {
        const token = cultAmbushMarkerToken(actor, position);
        const risk = Math.max(0, ...threats.map(model => 8 + movementCharacteristic(state, model) - baseDistance(token, model)));
        const progress = objectives.length ? Math.min(...objectives.map(marker => distance(position, marker))) : 0;
        return -risk - progress / 4;
      };
      let best: { gain: number; marker: string; position: Point } | undefined;
      for (const [marker, entry] of infiltration.markers) {
        const baseline = score(entry.position);
        for (const radius of [3, 6]) for (let direction = 0; direction < 16; direction++) {
          const angle = direction * Math.PI / 8;
          const position = { x: entry.position.x + radius * Math.cos(angle), y: entry.position.y + radius * Math.sin(angle) };
          if (cultInfiltrationIssue(actor, entry.position, position)) continue;
          const gain = score(position) - baseline;
          if (gain > (best?.gain ?? .25)) best = { marker, position, gain };
        }
      }
      return admin({ type: 'resolveCultInfiltration', id: infiltration.source.id,
        move: best ? { marker: best.marker, position: best.position } : undefined });
    }
    const recovery = models.filter(model => model.owner === actor).flatMap(model =>
      moraleAbilityOptions(state, actor, model.id).filter(option => option.recovery).map(option => ({ model, option })));
    for (const { model, option } of recovery) {
      const target = !option.visible && option.targets.find(target => !target.casualty && !target.test);
      if (target) return admin({ type: 'useMoraleAbility', id: model.id, rule: option.rule, target: target.key });
    }
    if (recovery.length) return admin({ type: 'skipPhaseMoraleRecovery' });
    // The other player's morale recovery is a real phase-opening window.
    // Ordinary movement would be rejected by the reducer until it resolves.
    if (state.active === actor && models.some(model => model.owner !== actor &&
        moraleAbilityOptions(state, model.owner, model.id).some(option => option.recovery))) return [];
  }
  const barriers = models.flatMap(model => psychicBarrierOption(state, model.owner, model.id) ?? []);
  if (barriers.length) {
    const choice = barriers[0];
    if (choice.source.owner !== actor) return [];
    const use = (own.get(choice.unit) ?? []).some(model => (boardModelProfile(state, model)?.invulnerable ?? 7) > 4);
    return admin({ type: 'resolvePsychicBarrier', id: choice.source.id, use });
  }
  const gaze = models.flatMap(model => mephistonPowerOption(state, model.owner, model.id, 'Transfixing Gaze') ?? [])[0];
  if (gaze) {
    if (gaze.source.owner !== actor) return [];
    const use = opponent.some(target => baseDistance(target, gaze.source) <= 6 && engaged(target, [...own.values()].flat()));
    return admin({ type: 'resolveMephistonPower', id: gaze.source.id, power: 'Transfixing Gaze', use });
  }
  for (const power of shootingPowerOptions(state, actor, true)) {
    const targets = power.rule.effect === 'stealth' ? own : rival;
    const target = [...power.targets.keys()].find(key => !power.rule.visible ||
      targets.get(key)?.some(model => visibleToShooter(state, power.source, model)));
    const familiarTarget = !target && power.familiarTargets.keys().next().value;
    return admin({ type: 'useShootingPower', id: power.source.id, rule: power.rule.name,
      ...(target && { target, ...(power.rule.visible && { visible: true }) }),
      ...(familiarTarget && { target: familiarTarget, familiar: true }) });
  }
  const mines = groundMineOptions(state, actor);
  const openingMine = mines.find(option => option.rule.opening);
  const rivalOpeningMine = groundMineOptions(state, enemySeat(actor)).some(option => option.rule.opening);
  const mineOrdering = openingMine && rivalOpeningMine ? simultaneousGroundMineOpening(state) : undefined;
  if (mineOrdering && mineOrdering.owner !== actor) {
    if (mineOrdering.owner === undefined && state.active === actor) return admin({ type: 'orderGroundMineOpening', owner: actor });
    return [];
  }
  const groundMine = openingMine ?? (!rivalOpeningMine ? mines[0] : undefined);
  if (groundMine) {
    const target = [...groundMine.targets.keys()].find(key => !groundMine.rule.visible ||
      rival.get(key)?.some(model => visibleToShooter(state, groundMine.source, model)));
    if (target) return admin({ type: 'resolveGroundMine', id: groundMine.source.id, target, rule: groundMine.rule.name,
      ...(groundMine.rule.visible && { visible: true }) });
    if (openingMine) return admin({ type: 'skipGroundMineOpening' });
  }
  if (rivalOpeningMine) return [];
  const airRaid = airRaidOptions(state, actor)[0];
  if (airRaid) {
    const geometry = sightGeometry(state.layout, state.models ?? [], airRaid.source, airRaid.source.id);
    const target = [...airRaid.targets].find(([key, model]) => airRaid.modelTarget ?
      visibleToShooter(state, airRaid.source, model, geometry) :
      rival.get(key)?.some(enemy => visibleToShooter(state, airRaid.source, enemy, geometry)))?.[0];
    return admin({ type: 'resolveAirRaid', id: airRaid.source.id, ...target && { target, visible: true } });
  }
  const arrivalReaction = state.proximityMove?.options.find(option => option.rule === 'Airborne Insertion' ||
    pending?.type === 'transition' && option.rule === 'Servo-sentry');
  if (arrivalReaction) return state.proximityMove?.owner === actor ?
    admin({ type: 'skipProximityMove', unit: arrivalReaction.unit }) : [];
  const transitionMove = pending?.type === 'transition' ? state.proximityMove : undefined;
  const move = transitionMove?.options[0];
  if (transitionMove && move && proximityChoiceDuringTransition(state, transitionMove.owner, move.rule)) {
    return transitionMove.owner === actor ? admin({ type: 'skipProximityMove', unit: move.unit }) : [];
  }
  if (state.deffFromShadowsIngress) return state.deffFromShadowsIngress === actor ?
    [...arrivals(frame, deffFromShadowsOptions(state, actor)), ...admin({ type: 'skipDeffFromShadows' })] : [];
  if (state.miraculousSaviourOwner) return state.miraculousSaviourOwner === actor ? admin({ type: 'skipMiraculousSaviour' }) : [];
  if (state.unleashWrathOwner) {
    if (state.unleashWrathOwner !== actor) return [];
    const options = models.flatMap(model => unleashWrathOptions(state, actor, model.id) ?? []);
    const skip = options[0];
    if (!skip) return [];
    const fire = options.flatMap(option => {
      const source = onField(option.source) ? [option.source] : [];
      if (!source.length) return [];
      return [...option.targets.keys()].flatMap(target => {
        const defenders = rival.get(target);
        return defenders && shots(state, [source], [defenders], false, false, true).length ?
          [describe({ type: 'useUnleashWrath', id: option.source.id, choice: { target, mode: 'shoot' } })] : [];
      });
    });
    const charges = options.flatMap(option => [...option.charge].filter(target => {
      const defenders = rival.get(target);
      return defenders && onField(option.source) && meleePotential(state, [option.source], defenders) > 0;
    }).map(target => describe({ type: 'useUnleashWrath', id: option.source.id, choice: { target, mode: 'charge' } })));
    return [...fire, ...charges, ...admin({ type: 'useUnleashWrath', id: skip.source.id })];
  }
  if (state.daemonicPatronsLoss) {
    const victim = [...(own.get(state.daemonicPatronsLoss) ?? [])].sort((a, b) =>
      Number(hasKeyword(a.keywords, 'CHARACTER')) - Number(hasKeyword(b.keywords, 'CHARACTER')) || a.wounds - b.wounds)[0];
    return victim ? admin({ type: 'resolveDaemonicPatronsLoss', id: victim.id }) : [];
  }
  if (state.callousSacrificeLoss) {
    const members = (own.get(state.callousSacrificeLoss.unit) ?? []).filter(model =>
      state.callousSacrificeLoss?.cause !== 'Sorrowsyphon' || hasKeyword(model.keywords, 'POXWALKER', 'POXWALKERS'));
    const victim = members.map(model => ({ model, violations: coherenceViolations(members.filter(member => member.id !== model.id)).size }))
      .sort((a, b) => a.violations - b.violations || Number(hasKeyword(a.model.keywords, 'CHARACTER')) -
        Number(hasKeyword(b.model.keywords, 'CHARACTER')) || a.model.wounds - b.model.wounds)[0]?.model;
    return victim ? admin({ type: 'resolveCallousSacrificeLoss', id: victim.id }) : [];
  }
  const manualDefence = manualDefenceOptions(state).find(({ model }) => model.owner === actor);
  if (manualDefence) {
    const { model, unit } = manualDefence;
    const stance = fightStanceOption(state, actor, model.id);
    const mode = stance?.defense && stance.modes.find(choice => choice === 'toughness' || choice === 'hitPenalty');
    if (mode) return admin({ type: 'selectFightStance', id: model.id, mode });
    const psychic = unitPsychicOptions(state, actor, model.id).find(option => option.rule.phase === 'targeted');
    return psychic && (psychic.rule.rule !== 'Storm Caller' || isHidden(state, model)) ?
      admin({ type: 'resolveUnitPsychic', id: model.id, rule: psychic.rule.rule }) :
      admin({ type: 'declineManualDefence', unit });
  }
  if (state.manualAttack && !pending) {
    const packmates = krootPackmatesOptions(state, actor);
    if (packmates.length) return admin({ type: 'resolveKrootPackmates', unit: packmates[0].unit });
    const mortarion = models.map(model => mortarionReactionOptions(state, actor, model.id)).find(option => !!option);
    return mortarion ? admin({ type: mortarion.rule === 'Boon of Death' ? 'resolveBoonOfDeath' : 'resolveInflamedReprisal',
      id: mortarion.source.id, target: mortarion.targets.keys().next().value }) : [];
  }
  const parasitism = psionicParasitismOptions(state, actor).flatMap(option => {
    const recipient = [...option.recipients].sort((a, b) => (b.maxWounds - b.wounds) - (a.maxWounds - a.wounds))[0];
    const sacrifice = [...option.sacrifices].sort((a, b) => (unitPoints(state, a) ?? 100) - (unitPoints(state, b) ?? 100))[0];
    const group = own.get(unitOf(sacrifice));
    return recipient.maxWounds - recipient.wounds >= 3 && (group?.reduce((sum, model) => sum + model.wounds, 0) ?? 0) > 4
      ? [{ option, recipient, sacrifice }] : [];
  })[0];
  if (parasitism) return admin({ type: 'usePsionicParasitism', id: parasitism.option.source.id,
    sacrifice: parasitism.sacrifice.id, recipient: parasitism.recipient.id });
  const timedMark = models.flatMap(model => timedEnemyMarkOptions(state, actor, model.id))[0];
  if (timedMark) return chooseTimedMark(timedMark);

  function chooseTimedMark(timedMark: ReturnType<typeof timedEnemyMarkOptions>[number]) {
    const visible = 'visible' in timedMark.rule;
    const eligible = [...timedMark.targets.keys()].filter(key =>
      (timedMark.rule.rule !== 'Enhanced Augurs' || !state.analysedUnits?.includes(key)) &&
      (!['Integrated Tactics', 'Guerrilla Adepts'].includes(timedMark.rule.rule) || timedMark.from.some(model => onField(model) &&
        firingOpportunity(state, model, [rival.get(key) ?? []]) > 0)) &&
      (!visible || ('friendKnight' in timedMark.rule ? models.filter(model => model.id === key) :
        'friendRegiment' in timedMark.rule ? own.get(key) : rival.get(key))
        ?.some(target => timedMark.from.some(source => visibleToShooter(state, source, target)))));
    const shootingBonus = ['hit', 'woundBonus', 'lethal', 'hitOnes', 'woundOnes', 'denyCover'].includes(timedMark.rule.effect);
    const shooters = 'sourceUnitOnly' in timedMark.rule ? models.filter(model => unitOf(model) === unitOf(timedMark.source)) : models;
    let target = eligible[0];
    if (timedMark.rule.rule === 'Baffling Data Screed') {
      target = eligible.find(key => rival.get(key)?.some(model => state.layout?.objectives.some(objective =>
        modelInObjectiveRange(model, objective)))) ?? 'hidden';
    }
    if (shootingBonus && eligible.length > 1) {
      const ranked = eligible.map(key => {
        const group = rival.get(key) ?? [];
        return { key, value: shooters.reduce((sum, model) => sum + firingOpportunity(state, model, [group]), 0) };
      });
      target = ranked.sort((left, right) => right.value - left.value)[0].key;
    }
    return admin({ type: 'markForTimedEffect', id: timedMark.source.id, rule: timedMark.rule.rule, target,
      visible: target && visible ? true : undefined,
      sacrifice: target ? timedMark.sacrifices.get(target)?.keys().next().value : undefined });
  }
  // Countercharges keep the transition open until all charge effects are resolved.
  // Match the reducer's pruning without changing the player's snapshot.
  if (pending?.type !== 'rollback' && (state.chargeBattleShock || state.chargeImpacts?.length) &&
      !state.cystMines && !state.cystDamage && !state.burningSpray) {
    const liveUnits = new Set(models.map(unitOf));
    const shock = state.chargeBattleShock;
    if (shock && (!state.drakolithe?.length || shock.owner === state.active)) {
      const target = shock.targets.find(unit => liveUnits.has(unit));
      if (target) return shock.owner === actor ? admin({ type: 'resolveChargeBattleShock', target }) : [];
    }
    if (!state.drakolithe?.length) for (const impact of state.chargeImpacts ?? []) {
      if (!models.some(model => model.id === impact.source)) continue;
      const target = impact.targets.find(unit => liveUnits.has(unit));
      if (target) return impact.owner === actor ? admin({ type: 'resolveChargeImpact', target }) : [];
    }
  }
  if (pending) {
    const disciplined = policy.aggressiveTrade === true;
    if (pending.type === 'shot') {
      const attackOptions = pendingAttackStratagemOptions(state);
      if (attackOptions.length) {
        if (pending.player !== actor) return [];
        const paid = (state.scores?.[actor]?.cp ?? 0) >= 3;
        const useful = attackOptions.find(option => option.payment.discount || paid);
        return useful ? admin({ type: 'useRosterStratagem', rule: useful.rule, units: [useful.target.unit],
          discount: useful.payment.discount }) : admin({ type: 'declineAttackStratagem' });
      }
      if (pending.player !== actor && !state.fightOnDeath?.length) {
        // Spend the reaction on a threatened holder, rather than on any targeted Monster.
        for (const target of rosterStratagemTargets(state, actor, 'Subdermal Cysts')) {
          const group = own.get(target.unit);
          if (!group?.length || !state.layout?.objectives.length) continue;
          const declared = [pending, ...(pending.additionalWeapons ?? [])];
          const relevant = declared.some(shot => {
            const matches = (id: string) => id.split('-').slice(0, 2).join('-') === target.unit;
            if (!(shot.target && matches(shot.target) || shot.splitTargets?.some(split => matches(split.target)))) return false;
            const shooter = models.find(model => model.id === shot.attacker);
            const weapon = shooter && boardModelProfile(state, shooter)?.weapons?.[shot.weapon];
            return weapon && meanCharacteristic(weapon.damage) > 1;
          });
          if (!relevant) continue;
          const current = effectiveControl(state);
          const withoutHolder = effectiveControl({ ...state, models: (state.models ?? []).filter(model => unitOf(model) !== target.unit) });
          if (!current.some((mark, index) => mark.controller === actor && withoutHolder[index]?.controller !== actor)) continue;
          const choice = rosterUse('Subdermal Cysts', [target]);
          if (choice) return choice;
        }
        const value = Number(pending.attacker.startsWith(enemySeat(actor) + '-')) * (unitPoints(state,
          models.find(model => model.id === pending.attacker)) ?? 95);
        for (const rule of ['Death Frenzy', 'Rapid Regeneration', 'Armour of Abhorrence'] as const) {
          const targets = rosterStratagemTargets(state, actor, rule).filter(target => {
            const group = own.get(target.unit);
            if (!group || value < 85) return false;
            if (rule === 'Death Frenzy') return group.length >= 5 && rosterRoles(state).get(target.unit)?.melee;
            return (unitPoints(state, group[0]) ?? 95) >= (rule === 'Rapid Regeneration' && target.synapse ? 95 : 145);
          });
          const choice = rosterUse(rule, targets);
          if (choice) return choice;
        }
      }
      const packmates = krootPackmatesOptions(state, enemySeat(pending.player));
      if (packmates.length) return pending.player === actor ? [] : admin({ type: 'resolveKrootPackmates', unit: packmates[0].unit });
    }
    const mortarion = models.map(model => mortarionReactionOptions(state, actor, model.id)).find(option => !!option);
    if (mortarion) return admin({ type: mortarion.rule === 'Boon of Death' ? 'resolveBoonOfDeath' : 'resolveInflamedReprisal',
      id: mortarion.source.id, target: mortarion.targets.keys().next().value });
    if (pending.type === 'transition' && pending.reaction) {
      if (pending.reaction !== actor) return [];
      if (state.outOfPhaseCharge?.unit) {
        const members = own.get(state.outOfPhaseCharge.unit);
        const charge = members && chargeFor(state, members[0].id);
        return charge && !charge.moved ? chargeMovement(state, members!, charge, rival) : admin({ type: 'finishReaction' });
      }
      if (state.phase === 1) for (const members of own.values()) {
        const charge = chargeFor(state, members[0].id);
        if (charge?.countercharge === 'unleashWrath' && !charge.moved) return chargeMovement(state, members, charge, rival);
      }
      const required = assaultIngressPassengers(state, actor);
      if (required.length) return transportPlans(state, actor, rival).filter(({ action }) =>
        action.type === 'arriveUnit' && required.some(entry => action.id.startsWith(entry.unit + '-')));
      if (state.phase === 3) {
        const anchor = [...own.values()].map(unit => unit[0]).find(model => {
          const charge = chargeFor(state, model.id);
          return charge?.countercharge && !charge.moved;
        });

        if (anchor) {
          const group = own.get(unitOf(anchor))!;
          const roll = chargeFor(state, anchor.id)!;
          return chargeMovement(state, group, roll, rival,
            disciplined && roll.countercharge === 'defend' && state.layout ? counterchargePositionValue(state, actor, group) : undefined);
        }
        return [...defensiveCharge(state, actor, own, rival, disciplined), describe({ type: 'finishReaction' })];
      }
      const cp = state.scores?.[actor]?.cp ?? 0;
      const standard = state.overwatchTurn !== cpTurn(state);
      const choices = new Map([...own].flatMap(([unit, group]) => {
        if (!canDeclareOverwatch(state, actor) || !stratagemTargetAvailable(state, unit) || overwatchBlocked(state, unit) ||
            stratagemBlockedByBattleShock(state, group) || group.some(model => hasKeyword(model.keywords, 'TITANIC') || engaged(model, opponent))) return [];
        const ability = availableOverwatchAbilities(state, actor, unit).find(key => overwatchAbilityRules[key].cost <= cp);
        const discount = standard ? stratagemDiscounts(state, actor, unit, 'fireOverwatch').entries().next().value : undefined;
        const casualty = ability === 'brutalExample' ? brutalExampleCasualties(state, actor, unit).sort((a, b) => a.wounds - b.wounds)[0]?.id : undefined;
        return ability || standard && (cp >= 1 || discount) ? [[unit, { group: group.filter(model => model.id !== casualty), ability, discount, casualty }] as const] : [];
      }));
      const shooting = shots(state, [...choices.values()].map(({ group }) => group), [...rival.values()], false, true).map(decision => {
        if (decision.action.type !== 'proposeShot') return decision;
        const choice = choices.get(decision.action.attacker.split('-').slice(0, 2).join('-'));
        if (!choice?.ability && !choice?.discount) return decision;
        const rule = choice.ability ? overwatchAbilityRules[choice.ability] : undefined;
        const discount = rule?.cost === 0 ? undefined : choice.discount;
        const label = [rule?.name ?? 'Fire Overwatch', discount?.[1].name, ((rule?.cost ?? 1) - Number(!!discount)) + ' CP'].filter(Boolean).join(' · ');
        return { action: { ...decision.action, overwatchAbility: choice.ability, overwatchCasualty: choice.casualty, discount: discount?.[0] },
          reason: decision.reason?.replace('Fire Overwatch за 1 CP', label) };
      });
      const ingress = state.phase === 1 && state.active !== actor ? arrivals(frame, undefined, true) : [];
      return [...ingress, ...shooting, describe({ type: 'finishReaction' })];
    }
    if (pending.type === 'transition' && state.phase === 1 && state.active === actor) {
      const repairs = repairCoherence(state, own);
      if (repairs.length) return repairs;
    }
    if (pending.type === 'transition') {
      if (pending.opponentSecondariesPending && actor !== state.active) {
        // A non-active bot may acknowledge the pending window, but cannot
        // score until the active decision is finalized. Its provisional
        // approval is reset for the actual opponent review.
        return pending.approvals.includes(actor) ? [] : admin({ type: 'approve' });
      }
      if (pending.endTurn && !pending.missionsSettled && state.active === actor) {
        const removals = sensorSweepRemovalOptions(state,actor);
        if (removals.length) {
          // If the sweep identifies the last area, retain the marker that
          // our own units can claim rather than handing it to the opponent.
          const value = (marker: typeof removals[number]) => {
            const area = state.layout?.terrainAreas?.[marker.area];
            if (!area) return 0;
            const centre = area.reduce((p,q)=>({x:p.x+q.x/area.length,y:p.y+q.y/area.length}),{x:0,y:0});
            const dist = (units: typeof own) => Math.min(80,...[...units.values()].flat().map(model=>distance(model.position,centre)));
            return dist(own) - dist(rival);
          };
          const selected=[...removals].sort((a,b)=>value(b)-value(a)||a.area-b.area)[0];
          return admin({type:'resolveSensorSweep',...selected});
        }
        const options = consecrateOptions(state, actor);
        const enemyHome = homeObjective(state, enemySeat(actor));
        const choice = options.sort((a, b) => Number(b.objective === enemyHome) - Number(a.objective === enemyHome) ||
          options.filter(c => c.unit === a.unit).length - options.filter(c => c.unit === b.unit).length ||
          a.objective - b.objective || a.unit.localeCompare(b.unit))[0];
        if (choice) return [describe({ type: 'consecrateObjective', unit: choice.unit, objective: choice.objective },
          'Consecrate · ' + choice.objectiveName)];
      }
      if (pending.endTurn && !pending.missionsSettled && state.active !== actor && !pending.approvals.includes(actor)) {
        for (const [key, group] of own) {
          const option = reserveReturnOptions(state, actor, group[0].id).find(entry => entry.rule === 'Death From Below');
          if (!option?.deepStrike || !ravenerMissionLanding(state, actor, group)) continue;
          const afterPickup = withoutTradeUnit(state, key);
          // Both cards can score in this same end-of-turn step. Never trade a
          // witnessed current award for a merely prospective landing.
          if (burdenOfTrustPoints(afterPickup, actor) < burdenOfTrustPoints(state, actor) ||
              beaconSecondaryPoints(afterPickup, actor) < beaconSecondaryPoints(state, actor)) continue;
          return [describe({ type: 'returnToReserves', id: group[0].id, mode: 'deepStrike',
            source: { kind: 'datasheet', rule: 'Death From Below' } },
          'Death From Below · охрана сохранена, свободная цель для следующего выхода'), describe({ type: 'approve' })];
        }
      }
      const storm = models.map(model => lordOfTheStormOption(state, model.owner, model.id)).find(Boolean);
      if (storm) return storm.source.owner === actor ? admin({ type: 'resolveLordOfTheStorm', id: storm.source.id,
        use: storm.targets.size > 1 || state.round === 5 || storm.source.wounds < 3 }) : [];
      const timely = !frame.automaticMissionScoring && !activeSecondaryReviewClosed(state, actor) && ((endTurnMissionScoringWindow(state) ? beaconDecision(state, actor) : undefined) ??
        cleanseDecision(state, actor) ?? (endTurnMissionScoringWindow(state) ? plunderDecision(state, actor) : undefined));
      if (timely) return [timely];
      const availableDiscard = discardableSecondaries(state, actor);
      if (availableDiscard.length && state.round < 5) {
        const mission = state.missions!.players![actor];
        const hasFutureDraw = tacticalPool(state.missions!.pack, mission.active, mission.spent, state.round + 1).length > 0;
        if (hasFutureDraw || canGainExtraCp(state, actor)) {
          const cards = tacticalCardsWithoutFutureTarget(state, actor, policy.aowActionPlanning).filter(card => availableDiscard.includes(card));
          if (cards.length) return [describe({ type: 'discardSecondaries', cards }, 'Сбросить Tactical без оставшихся подходящих целей')];
        }
      }
      if (!pending.endTurn && state.phase === 4 && !state.finalScoring && (state.round < 5 || state.firstPlayer === actor && state.active !== actor)) {
        const controlled = effectiveControl(state);
        for (const [key, group] of own) {
          if (!group.some(model => hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Subterranean Hunter')) ||
              group.some(model => engaged(model, opponent)) || unitStartedAction(state, key)) continue;
          const holding = controlled.some(goal => goal.controller === actor &&
            goal.contributing.some(id => id.startsWith(key + '-')) &&
            goal.contributing.every(id => id.startsWith(key + '-')));
          if (holding || state.active === actor && pending.approvals.includes(actor)) continue;
          const profitable = [...rival.values()].some(targets => targets.length <= 3 &&
            group.some(model => targets.some(target => baseDistance(model, target) <= movementCharacteristic(state, model) + 8)) &&
            meleePotential(state, group, targets) >= targets.reduce((sum, model) => sum + model.wounds, 0) * .65);
          if (!profitable || state.active === actor) return [describe({ type: 'returnToReserves', id: group[0].id, mode: 'deepStrike',
            source: { kind: 'subterraneanHunter' } }, 'Сохранить отряд для следующего выхода из резерва'), describe({ type: 'approve' })];
        }
      }
    }
    if (pending.approvals.includes(actor)) return [];
    if (pending.type === 'transition' && state.phase === 3 && state.active !== actor && !frame.reactionStarted &&
        defensiveCharge({ ...state, pending: { ...pending, reaction: actor } }, actor, own, rival, disciplined).length) {
      return [describe({ type: 'react' }, 'Реакция · окно ' + movementPhaseKey(state))];
    }
    if (pending.type === 'transition' && state.phase === 1 && state.active !== actor && !frame.reactionStarted &&
        arrivals({ ...frame, state: { ...state, pending: { ...pending, reaction: actor } } }, undefined, true).length) {
      return [describe({ type: 'react' }, 'Реакция · Rapid Ingress · окно ' + movementPhaseKey(state))];
    }
    if (pending.type === 'transition' && state.phase === 1 && state.active !== actor && !frame.reactionStarted &&
        (state.scores?.[actor]?.cp ?? 0) > 0 && state.overwatchTurn !== state.round * 2 + state.active) {
      const eligible = [...own.values()].filter(group => !stratagemBlockedByBattleShock(state, group) &&
        group.every(model => !hasKeyword(model.keywords, 'TITANIC')));
      if (shots(state, eligible, [...rival.values()], false, true).length) {
        return [describe({ type: 'react' }, 'Реакция · окно ' + movementPhaseKey(state))];
      }
    }
    return admin({ type: 'approve', preserveControl: pending.type === 'shot' && pending.player !== actor ? true : undefined });
  }
  const pack = state.missions?.pack ?? frame.missions;
  if (!state.firstPlayer) {
    if (!state.armies?.[actor] && roster) return admin(roster);
    const unmarked = state.armies?.[actor]?.findIndex(unit => canChooseDaemonicAllegiance(unit) && !unit.daemonicAllegiance) ?? -1;
    if (unmarked >= 0 && !state.setup?.declared?.includes(actor) && !state.models?.some(model =>
        model.owner === actor && unitOf(model) === actor + '-' + unmarked && model.position)) {
      return admin({ type: 'setDaemonicAllegiance', unit: unmarked, mark: 'NURGLE' });
    }
    if (!state.armies?.[enemySeat(actor)]) return [];
    const disposition = state.missions?.dispositions?.[actor] ?? state.armyDispositions?.[actor]?.[0] ?? pack?.dispositions[0];
    if (pack?.stagedSelection && !state.missions?.dispositions) {
      return !disposition || state.missions?.dispositionQueued?.includes(actor) ? [] : admin({ type: 'chooseDisposition', disposition });
    }
    if (pack && !state.missions?.players && (!pack.stagedSelection || state.setup?.defender)) {
      if (!disposition || state.missions?.queued.includes(actor)) return [];
      return admin({ type: 'chooseMissions', choice: { disposition, mode: 'tactical', fixed: [] } });
    }
    if (!state.layout && layouts.length) return layouts.filter(layout =>
      matchesMissionPair(layout.missionPair, primaryPair(state.missions))).map(layout => describe({ type: 'chooseLayout', id: layout.id }));
    if (!state.setup) return admin({ type: 'rollSides' });
    if (!state.setup.defender) return state.setup.sideWinner === actor ? admin({ type: 'chooseRole', role: 'defender' }) : [];
    if (canSelectChivalricOath(state, actor)) return admin({ type: 'selectChivalricOath', deed: 'realm', quality: 'legacy' });
    if (!state.setup.formations) {
      if (state.setup.declared?.includes(actor)) return [];
      const requested = frame.formation ?? { reserves: [], passengers: [] };
      const exact = frame.exactFormation && frame.formation;
      const split = exact ? undefined : plannedDedicatedTransportSplit(state, actor, requested);
      if (split) return [describe(split, 'Разделить пассажиров: одна половина начинает в Dedicated Transport')];
      const { formation: planned, reasons } = planDeploymentFormation(state, actor, requested);
      const formation = exact ? { ...planned, ...requested, reserves: requested.reserves,
        deepStrike: requested.deepStrike ?? [], passengers: requested.passengers } : planned;
      const informants = informantNetworkOptions(state, actor).filter(option => !formation.reserves.includes(option.index) &&
        !formation.passengers.some(passenger => passenger.unit === option.index));
      const clandestine = agentsFormationOptions(state, actor, 'Clandestine Operation').filter(option =>
        !formation.reserves.includes(option.index) && !formation.passengers.some(passenger => passenger.unit === option.index));
      const landers = exact ? (requested.agentsDeepStrike ?? []) : agentsFormationOptions(state, actor, 'Combat Landers').filter(option =>
        formation.reserves.includes(option.index) && !formation.deepStrike?.includes(option.index)).slice(0, 3).map(option => option.index);
      const rubricae = risenRubricaeOptions(state, actor).filter(option => !formation.reserves.includes(option.index) &&
        !formation.passengers.some(passenger => passenger.unit === option.index));
      const rubricaeBattleline = rubricae.filter(option => option.battleline);
      const deceivers = deceptorFormationOptions(state, actor, formation.pointLimit);
      return [describe({ type: 'declareFormation', formation: {
        ...formation,
        risenRubricae: (rubricaeBattleline.length >= 2 ? rubricaeBattleline.slice(0, 2) :
          rubricae.filter(option => !option.battleline).slice(0, 1)).map(option => option.index),
        flyblownMarines: flyblownFormationOptions(state, actor).filter(option =>
          !formation.reserves.includes(option.index) && !formation.passengers.some(passenger => passenger.unit === option.index)).slice(0, 2).map(option => option.index),
        deceptorInfiltrators: ['Legionaries', 'Cultist Mob'].flatMap(type => deceivers.options.filter(option => option.type === type &&
          !formation.reserves.includes(option.index) && !formation.passengers.some(passenger => passenger.unit === option.index))
          .slice(0, deceivers.limit).map(option => option.index)),
        plague: canChooseNurglePlague(state, actor) ? formation.plague ?? 'Rattlejoint Ague' : formation.plague,
        informantNetwork: informants.slice(0, 3).map(option => option.index),
        agentsInfiltrators: clandestine.slice(0, 3).map(option => option.index),
        agentsDeepStrike: landers,
        deepStrike: exact ? formation.deepStrike : [...(formation.deepStrike ?? []), ...landers],
        etherealPathway: etherealPathwayOptions(state, actor).filter(option =>
          !formation.reserves.includes(option.index) && !formation.passengers.some(passenger => passenger.unit === option.index))
          .slice(0, 2).map(option => option.index),
        tauStudent: tauStudentOptions(state, actor).filter(option => formation.reserves.includes(option.index)).slice(0, 3).map(option => option.index),
        tauPrototypes: Object.fromEntries(tauPrototypeOptions(state, actor).map(({ source, weapons }) => [source.id, weapons[0].index])),
        possessedBlades: Object.fromEntries(possessedBladeOptions(state, actor).map(({ source, weapons }) => [source.id, weapons[0].index])),
      } }, reasons.join(' · ') || undefined)];
    }
    if (state.setup.deployment?.next) {
      if (state.setup.deployment.next !== actor) return [];
      const placed = state.setup.deployment.drafting;
      if (placed) return admin({ type: 'completeDeployment', id: placed });
      const defense = rearDefense(state, actor, own, opponent, policy.aowPositioning);
      return deploymentOptions(state, actor, !!defense &&
        (defense.value.primary + defense.value.tactical > 0 || defense.pressure || defense.samples > 0),
        policy.deploymentPressure ?? policy.attackPressure, frame.deploymentTasks, frame.deploymentTasks || policy.aggressiveTrade ?
          (board, attacker, target, targets, weapon) => expectedWeaponDamage(board, attacker, target, targets, weapon, false, 0) : undefined, policy.aggressiveTrade)
        .map<Decision>(decision => {
        const { action } = decision;
        const model = state.models?.find(model => model.id === action.id);
        if (!model || normalizeKeyword(model.unit) !== 'aegis defence line') {
          return frame.deploymentTasks ? { ...decision, deployment: { protection: decision.protection,
            firstTurnThreats: decision.firstTurnThreats, shootingDamage: decision.shootingDamage,
            chargeDamage: decision.chargeDamage, response: decision.response, leavesRoom: decision.leavesRoom } } : decision;
        }
        return { ...decision, action: { type: 'deployAegis', id: model.id, sections: [{ kind: 'platform', position: action.position,
          angle: action.angle ?? 0, width: model.width, length: model.length }] } };
      });
    }
    if (state.setup.redeployment?.next) return state.setup.redeployment.next === actor ? admin({ type: 'passRedeploy' }) : [];
    return state.setup.ready.includes(actor) ? [] : admin({ type: 'readyForFirstTurn' });
  }
  if (state.preBattle) {
    if (state.preBattle.next !== actor) return [];
    const operation = sensorMarkerSetupOptions(state, actor);
    if(operation) {
      const goals = state.layout!.terrainAreas!;
      const near = (index:number) => Math.min(80,...[...own.values()].flat().map(model=>
        Math.min(...goals[index].map(point=>distance(model.position,point)))));
      return admin({type:'chooseSensorOperationMarkers',areas:[...operation.areas].sort((a,b)=>near(a)-near(b)||a-b).slice(0,operation.count)});
    }
    const swift = tauSupportOptions(state, actor).find(option => option.rule === 'Strike Swiftly');
    if (swift) return admin({ type: 'selectTauSupport', id: swift.source.id, rule: swift.rule, targets: [...swift.targets.keys()].slice(0, 2) });
    const loaded = new Set(state.setup?.formations?.[actor]?.passengers.map(entry => entry.transport));
    const scout = [...own.values()].flatMap(members => {
      const range = scoutRange(state, actor, members);
      if (!range) return [];
      const anchor = members[0];
      if (loaded.has(anchor.id)) return [];
      const centre = { x: 30, y: 22 };
      const position = sampleDestinations(anchor.position, range - .05, centre)
        .filter(point => distance(point, centre) < distance(anchor.position, centre))
        .find(point => {
          const moves = Object.fromEntries(translation(members, point).map(move => [move.id, move]));
          return !scoutDraftIssues(state, members, range, moves).issues.size;
        });
      return position ? [describe({ type: 'scoutMove', id: anchor.id, moves: translation(members, position) }, 'Подготовиться к выходу к центру')] : [];
    });
    return [...transportPlans(state, actor, rival, true), ...scout, describe({ type: 'passPreBattle' })];
  }
  if (state.phase === 4 && state.phaseOpening) {
    if (hasKeyword(state.rosterDetachments?.[actor], 'Shadowkeepers')) {
      for (const group of own.values()) {
        const id = group[0].id;
        const target = [...favouredKatahTargets(state, actor, id, 'Kaptaris')].sort((a, b) =>
          (rival.get(b[0])?.reduce((sum, model) => sum + model.oc, 0) ?? 0) -
          (rival.get(a[0])?.reduce((sum, model) => sum + model.oc, 0) ?? 0))[0];
        if (target) return admin({ type: 'selectMartialKatah', id, stance: 'Kaptaris', target: target[0] });
      }
    }
    if (hasKeyword(state.rosterDetachments?.[actor], 'Dread Host')) {
      const unit = [...own.values()].find(group => group.some(model => engaged(model, opponent)) &&
        martialKatahOptions(state, actor, group[0].id).includes('Dacatarai'));
      if (unit) return admin({ type: 'selectMartialKatah', id: unit[0].id, stance: 'Dacatarai' });
    }
    const embrace = rosterUse('Embrace the Pain', rosterStratagemTargets(state, actor, 'Embrace the Pain').filter(target =>
      own.get(target.unit)?.some(model => engaged(model, opponent) && model.wounds >= 3)));
    if (embrace) return embrace;
    const morale = models.flatMap(model => moraleAbilityOptions(state, actor, model.id).filter(option => !option.recovery).map(option => ({ model, option })))[0];
    if (morale) return admin({ type: 'useMoraleAbility', id: morale.model.id, rule: morale.option.rule, target: morale.option.targets[0].key });
    const support = models.map(model => fightSupportOptions(state, actor, model.id)).find(option => option &&
      (option.rule !== 'Blinding Spray' || own.get(option.source.id.split('-').slice(0, 2).join('-'))?.some(model => engaged(model, opponent))));
    if (support?.modes) return admin({ type: 'selectFightSupport', id: support.source.id, choice: { mode: 'Villain’s Doom' } });
    if (support?.targets) {
      const target = [...support.targets.keys()].find(id => own.get(id)?.some(model => engaged(model, opponent))) ?? support.targets.keys().next().value;
      if (target) return admin({ type: 'selectFightSupport', id: support.source.id, choice: { target } });
    }
  }
  const hunted = state.models?.flatMap(model => {
    const option = huntedUnitOptions(state, actor, model.id);
    const target = option && [...option.targets.keys()].sort((a, b) =>
      (rival.get(b)?.reduce((wounds, entry) => wounds + entry.wounds, 0) ?? 0) -
      (rival.get(a)?.reduce((wounds, entry) => wounds + entry.wounds, 0) ?? 0))[0];
    return target ? [{ id: model.id, target }] : [];
  })[0];
  // Finish any post-shot movement reaction before the next datasheet target choice.
  if (hunted && !state.proximityMove) return admin({ type: 'selectHuntedUnit', ...hunted });
  if (canWarCry(state, actor)) {
    const engagements = [...own.values()].filter(group => group.some(model => unitHasWaaagh(state, model.id) &&
      !waaaghRiledUp(state, model.id) && opponent.some(target => {
        const reach = (state.active === actor ? movementCharacteristic(state, model) :
          movementCharacteristic(state, target)) + 9;
        return closeEnough(model, target, reach) && baseDistance(model, target) <= reach;
      })));
    const use = engagements.length >= 2 || state.round >= 4 && engagements.length > 0 ||
      engagements.some(group => group.some(model => engaged(model, opponent)));
    return [describe({ type: 'warCry', use }, 'War Cry · отрядов в зоне угрозы: ' + engagements.length)];
  }
  if (canWarCry(state, enemySeat(actor))) return [];
  if (canSelectHyperAdaptation(state, actor)) {
    const army = state.armies?.[enemySeat(actor)] ?? [];
    const armour = army.reduce((sum, unit) => sum + (unit.models.some(model => hasKeyword(model.keywords, 'MONSTER', 'VEHICLE')) ?
      unit.points ?? 125 : 0), 0);
    const infantry = army.reduce((sum, unit) => sum +
      (unit.models.some(model => hasKeyword(model.keywords, 'INFANTRY', 'SWARM')) ? unit.points ?? 100 : 0), 0);
    return [describe({ type: 'selectHyperAdaptation', mode: armour >= infantry * .65 ? 'Hyper-aggression' : 'Swarming Instincts' },
      'Hyper-adaptations · оценить стоимость техники и пехоты соперника')];
  }
  if (canSelectChivalricTyrant(state, actor)) {
    const target = [...(state.models ?? [])].filter(model => model.owner !== actor && model.wounds &&
      hasKeyword(model.keywords, 'CHARACTER')).sort((a, b) => a.wounds - b.wounds)[0];
    return target ? admin({ type: 'selectChivalricTyrant', target: target.id }) : [];
  }
  const norn = state.models?.find(model => canSelectSingularPurpose(state, actor, model.id));
  if (norn) {
    // The opening choice also applies to models in reserve, which have no position.
    // Prefer a central assignment for those models, without duplicating a Norn's job.
    const position = norn.position ?? { x: 30, y: 22 };
    const home = norn.position ? -1 : homeObjective(state, actor);
    const assigned = new Set(Object.entries(state.singularPurpose ?? {}).flatMap(([id, purpose]) =>
      id.startsWith(actor + '-') && 'objective' in purpose ? [purpose.objective] : []));
    const selected = state.layout?.objectives.flatMap((goal, index) => {
      const point = objectivePoint(goal);
      return point ? [{ index, distance: distance(position, point) + (assigned.has(index) ? 8 : 0) +
        (home === index ? 12 : 0) }] : [];
    }).sort((a, b) => a.distance - b.distance)[0];
    if (selected && norn.position && state.layout &&
        (frame.tacticalPolicy ?? activeTacticalPolicy).missionPurposeAssignment) {
      const model = norn as Positioned;
      const objectiveHome = homeObjective(state, actor), objectiveAway = homeObjective(state, enemySeat(actor));
      const marker = state.layout.objectives[selected.index];
      const withoutNorn = { ...state, models: state.models?.filter(ally => unitOf(ally) !== unitOf(norn)) };
      const coverage = objectiveControlForState(withoutNorn)[selected.index];
      const threatened = opponent.some(hostile => eligibleForMission(hostile) &&
        distanceToObjective(hostile, marker) <= movementCharacteristic(state, hostile) + 3);
      const homeCovered = !!coverage && coverage.oc[actor] >= Math.max(3, coverage.oc[enemySeat(actor)] + 2) && !threatened;
      // Do not duplicate enough OC already on the home objective if the Norn
      // could pursue an unassigned midfield role instead. Leave isolated homes and
      // models held in reserve to the default planner.
      if (selected.index === objectiveHome && homeCovered) {
        const walking = movementCharacteristic(state, model);
        const alternatives = state.layout.objectives.flatMap((objective, index) => {
          if (index === objectiveHome || index === objectiveAway || assigned.has(index) || !objectivePoint(objective)) return [];
          const gap = Math.max(0, distanceToObjective(model, objective) - (objectiveAreas(objective).length ? 0 : 3));
          return gap <= 2 * walking ? [{ index, gap }] : [];
        }).sort((a, b) => a.gap - b.gap);
        if (alternatives.length) return [describe({ type: 'selectSingularPurpose', id: norn.id,
          purpose: { objective: alternatives[0].index } }, 'Singular Purpose · домашняя цель прикрыта; задача Norn — достичь цели вне деплоя')];
      }
    }
    if (selected) return admin({ type: 'selectSingularPurpose', id: norn.id, purpose: { objective: selected.index } });
    const target = opponent[0] ?? state.models?.find(model => model.owner !== actor && model.wounds > 0);
    if (target) return admin({ type: 'selectSingularPurpose', id: norn.id, purpose: { target: target.id } });
  }
  if (state.finalScoring) {
    const score = state.scores?.[actor]?.primary ?? 0;
    const maximum = state.missions?.pack.scoring?.primaryMax ?? 45;
    if (!state.scoringByRound?.[actor]?.final?.primary && score < maximum) {
      const primary = state.missions?.players?.[actor]?.primary;
      const control = effectiveControl(state);
      const hostileHomeHeld = control[homeObjective(state, enemySeat(actor))]?.controller === actor;
      const amount = primary === 'Search and Scour' && searchTerritoryClear(state, actor) ? 5 :
        primary === 'Vanguard Operation' && hostileHomeHeld ? 10 :
        primary === 'Inescapable Dominion' && hostileHomeHeld ? 5 :
        primary === 'Unstoppable Force' && state.layout?.objectives.some((objective, index) =>
          objective.name.startsWith('Центральная') && control[index]?.controller === actor) ? 5 : 0;
      if (amount) return admin({ type: 'proposeScore', category: 'primary', value: Math.min(maximum, score + amount),
        reason: primary + ' · условие конца партии' });
    }
    return frame.autoFinish && actor === state.active ? admin({ type: 'endMatch', reason: 'Завершены пять боевых раундов' }) : [];
  }
  const inevitable = inevitableDeathOption(state);
  if (inevitable) return inevitable.model.owner === actor ? admin({ type: 'resolveInevitableDeath', id: inevitable.model.id }) : [];
  if (state.fightOnDeath?.length) {
    const ids = activeFightOnDeath(state, actor);
    const fallen = (state.models ?? []).flatMap(model => ids.includes(model.id) && model.position ? [{ ...model, position: model.position }] : []);
    return fallen.length ? [...shots(state, [fallen], [...rival.values()], true).filter(decision =>
      decision.action.type === 'proposeShot' && !decision.action.detachmentStratagem), describe({ type: 'skipFightOnDeath', id: fallen[0].id })] : [];
  }
  const proximity = state.proximityMove;
  if (proximity) {
    if (proximity.owner !== actor) return [];
    const option = proximity.options[0];
    const skip = describe({ type: 'skipProximityMove', unit: option.unit });
    if (option.mine) return [describe({ type: 'acceptProximityMove', unit: option.unit }), skip];
    if (['One Foot in the Future', 'Ephemeral Tome', 'Echojump', 'Prowling Agitant'].includes(option.rule) || option.reactionRules?.includes('Echojump')) {
      if (option.limit === undefined) {
        const echo = option.reactionRules?.includes('Echojump');
        const target = echo ? surgeMoveTargets(state, actor, option.unit).keys().next().value : undefined;
        return echo && !target ? [skip] : [describe({ type: 'acceptProximityMove', unit: option.unit,
          reactionRule: echo ? 'Echojump' : undefined, surgeTarget: target }), skip];
      }
      const group = own.get(option.unit) ?? [];
      const anchor = group[0];
      if (!anchor) return [skip];
      const target = option.surgeTarget ? rival.get(option.surgeTarget)?.[0] :
        [...opponent].sort((a, b) => baseDistance(anchor, a) - baseDistance(anchor, b))[0];
      if (!target) return [skip];
      const theta = Math.atan2(target.position.y - anchor.position.y, target.position.x - anchor.position.x) +
        (option.rule === 'Prowling Agitant' ? Math.PI : 0);
      const limit = option.limit;
      const defensiveChoice = policy.aowPositioning && option.rule === 'Prowling Agitant' && !option.surgeTarget;
      const alternate = [] as { value: number; choice: Decision }[];
      const beforeControl = defensiveChoice ? effectiveControl(state) : undefined;
      const angles = defensiveChoice ? [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2] : [0, Math.PI / 4, -Math.PI / 4];
      for (const spread of angles) for (const fraction of [1, .75, .5, .25]) {
        const moves = group.map(model => ({ id: model.id, angle: model.angle, position: {
          x: model.position.x + Math.cos(theta + spread) * limit * fraction,
          y: model.position.y + Math.sin(theta + spread) * limit * fraction, z: model.position.z,
        } }));
        if (!proximityMoveIssues(state, group, limit, Object.fromEntries(moves.map(move => [move.id, move])), undefined, option.surgeTarget).issues.size) {
          const choice = describe({ type: 'finishProximityMove', unit: option.unit, moves });
          if (!defensiveChoice) return [choice, skip];
          const moved = group.map((model, index) => ({ ...model, position: moves[index].position }));
          const board: Snapshot = { ...state, models: (state.models ?? []).map(model =>
            moved.find(member => member.id === model.id) ?? model) };
          const effect = controlEffect(state, actor, board, beforeControl);
          const gap = (members: Unit) => Math.min(...members.flatMap(member => opponent.map(target => baseDistance(member, target))));
          const value = effect.vp * 2 + Math.min(3, gap(moved) - gap(group)) + effect.objectives;
          if (value > .05) alternate.push({ value, choice });
        }
      }
      return [...alternate.sort((a, b) => b.value - a.value).map(row => row.choice), skip];
    }
    if (!['Inflamed Reprisal', 'Death Befitting An Officer', 'Storm of Vengeance', 'Fiery Vengeance', 'Unleash Wrath'].includes(option.rule)) return [skip];
    const responders = option.source ? (state.models ?? []).flatMap(model =>
      model.id === option.source && model.position ? [{ ...model, position: model.position }] : []) : own.get(option.unit);
    const target = rival.get(proximity.trigger);
    const attacks = responders && target ? shots(state, [responders], [target], false, false, true) : [];
    if (option.shooting) return [...attacks, skip];
    return attacks.length ? [describe({ type: 'acceptProximityMove', unit: option.unit }), skip] : [skip];
  }
  const suppress = (source: string) => {
    const effect = overwatchBlockOptions(state, actor, source);
    if (!effect) return [];
    const ready = { ...state, phase: 1, pending: { type: 'transition' as const, approvals: [actor], reaction: enemySeat(actor) } };
    const couldOverwatch = canDeclareOverwatch(ready, enemySeat(actor));
    return [...effect.targets.keys()].flatMap(target => {
      const group = rival.get(target);
      const legal = couldOverwatch && group && !overwatchBlocked(ready, target) && stratagemTargetAvailable(ready, target) &&
        !stratagemBlockedByBattleShock(ready, group);
      const threat = legal && group ? shots(ready, [group], [...own.values()], false, true).length : 0;
      return !effect.visible || threat ? [{ target, threat, visible: effect.visible }] : [];
    }).sort((a, b) => b.threat - a.threat).map(({ target, threat, visible }) =>
      describe({ type: 'useOverwatchBlock', id: source, target, visible: visible ? true : undefined },
        effect.name + (threat ? ' · подавить доступный Fire Overwatch' : '')));
  };
  if (state.overwatchBlockChoice && state.active === actor) {
    const choices = suppress(state.overwatchBlockChoice.source);
    if (choices.length) return choices;
  }
  if (policy.aowPressure && state.phase === 1 && state.active === actor &&
      hasKeyword(state.rosterDetachments?.[actor], 'Kult of Speed')) {
    for (const group of own.values()) {
      const choices = suppress(group[0].id);
      if (choices.length) return choices;
    }
  }
  if (state.burningSpray) return state.burningSpray.player === actor ?
    admin({ type: 'resolveBurningSpray', target: state.burningSpray.targets[0] }) : [];
  const impact = state.moveImpacts?.[0];
  if (impact && !state.chargeImpacts && !state.chargeBattleShock) {
    if (impact.owner !== actor) return [];
    const source = models.find(model => model.id === impact.source);
    const rule = moveImpactRules.find(entry => entry.name === impact.rule);
    const crossed = !!rule && 'crossed' in rule;
    const geometry = source && !crossed ? sightGeometry(state.layout, state.models ?? [], source, source.id) : undefined;
    const targets = impact.targets.flatMap(unit => {
      const group = rival.get(unit);
      if (!group?.length || !source || !rule || !crossed && !group.some(model =>
        !hiddenBeyondDetection(state, source, model, geometry) && visibleToShooter(state, source, model, geometry))) return [];
      const wounds = group.reduce((sum, model) => sum + model.wounds, 0);
      const scoring = state.layout?.objectives.some(objective => group.some(model => onObjective(model, objective)));
      return [{ unit, score: Number(scoring) * 3 + (wounds <= 3 ? 3 : 0) + (unitPoints(state, group[0]) ?? 0) / 100 }];
    }).sort((a, b) => b.score - a.score);
    return [...targets.map(({ unit }) => describe({ type: 'resolveMoveImpact', target: unit, visible: crossed ? undefined : true },
      impact.rule + ' · цель ' + unit)), ...(impact.rule === 'Flying Horror' && targets.length ? [] : admin({ type: 'resolveMoveImpact' }))];
  }
  const fight = state.phase === 4 ? currentFightMovement(state) : undefined;
  const fightOwn = state.phase === 4 && state.retainedFighters ? unitsOf(fightGeometryModels(state).filter(onField), actor) : own;
  const pledgeState = state.coterie?.[actor];
  if (pledgeState && (state.phase === 2 || state.phase === 4) &&
      (pledgeState.destroyedEnemies?.length ?? 0) > pledgeState.pledge &&
      (state.scores?.[actor]?.cp ?? 0) > 1) {
    const arrogance = rosterUse('Unbound Arrogance');
    if (arrogance) return arrogance;
  }
  if (fight) {
    if (fight.step === 'consolidate' && fight.next === actor) {
      const overrun = rosterUse('Overrun', rosterStratagemTargets(state, actor, 'Overrun').filter(target =>
        target.synapse && fightOwn.get(target.unit)?.every(model => !engaged(model, opponent)) &&
        state.layout?.objectives.some(objective => fightOwn.get(target.unit)?.some(model => {
          const gap = distanceToObjective(model, objective);
          return gap > 3 && gap <= 6;
        }))));
      if (overrun) return overrun;
    }
    const repeat = state.riseToChallenge;
    const movers = repeat ? new Map([...fightOwn].map(([unit, group]) => [unit, group.filter(model => model.id === repeat.id)] as const)
      .filter(([, group]) => group.length)) : fightOwn;
    return fightMoves(state, actor, movers, fight, (policy.aowConsolidation ?? policy.aowPositioning) ? frame : undefined);
  }
  const order = state.phase === 4 ? fightOrder(state) : undefined;
  if (order?.next) {
    if (order.next !== actor) return [];
    if (canPassFight(state, actor)) return admin({ type: 'passFight' });
    const selectable = order.selectable.flatMap(entry => fightOwn.has(entry.id) ? [fightOwn.get(entry.id)!] : []);
    const performance = selectable.map(group => sensationalPerformanceOption(state, actor, group[0].id)).find(source => {
      if (!source) return false;
      const unit = unitOf(source);
      const engaged = opponent.filter(enemy => inMeleeRange(enemy, fightOwn.get(unit) ?? []));
      return engaged.length > 0 && engaged.every(enemy => !state.courtEngagements?.[unit]?.includes(unitOf(enemy)) &&
        state.targetedInFightPhase?.[unitOf(enemy)] !== movementPhaseKey(state));
    });
    if (performance) return admin({ type: 'useSensationalPerformance', id: performance.id });
    const swordsmanship = selectable.map(group => exquisiteSwordsmanshipOption(state, actor, group[0].id)).find(Boolean);
    if (swordsmanship) {
      const group = fightOwn.get(swordsmanship.unit) ?? [];
      const strength = Math.max(...group.flatMap(model => boardModelProfile(state, model)?.weapons?.filter(weapon =>
        weapon.range === null).map(weapon => weapon.strength) ?? []));
      const tough = opponent.some(model => inMeleeRange(model, group) && (boardModelProfile(state, model)?.toughness ?? 4) > strength);
      return admin({ type: 'chooseExquisiteSwordsmanship', id: swordsmanship.source.id, mode: tough ? 'lethal' : 'sustained' });
    }
    for (const model of selectable.flat()) {
      const strike = fightStrikeOption(state, actor, model.id);
      if (strike?.rule !== 'Digital Weapons') continue;
      const precision = [...strike.precision].sort((a, b) => a.wounds - b.wounds)[0];
      const target = precision ? unitOf(precision) : [...strike.targets.keys()][0];
      if (target) return admin({ type: 'resolveFightStrike', id: model.id, target, precision: precision?.id });
    }
    const channel = selectable.map(group => channelledForceOption(state, actor, group[0].id)).find(Boolean);
    if (channel) {
      const strength = Math.max(...channel.members.flatMap(model => boardModelProfile(state, model)?.weapons?.filter(weapon =>
        weapon.range === null && hasKeyword(weapon.keywords, 'PSYCHIC')).map(weapon => weapon.strength) ?? []));
      const tough = opponent.some(target => inMeleeRange(target, channel.members) &&
        (boardModelProfile(state, target)?.toughness ?? 4) > strength);
      return admin({ type: 'chooseChannelledForce', id: channel.members[0].id, mode: tough ? 'lethal' : 'sustained' });
    }
    const surge = adrenalSurgeTargets(state, actor).flatMap(entry => {
      const members = fightOwn.get(entry.unit);
      if (!members) return [];
      const gain = Math.max(0, ...[...rival.values()].map(target => {
        const ready = members.filter(model => engaged(model, target));
        if (!ready.length) return 0;
        const wounds = target.reduce((sum, model) => sum + model.wounds, 0);
        return Math.min(wounds, meleePotential(state, ready, target, true)) -
          Math.min(wounds, meleePotential(state, ready, target));
      }));
      return gain >= 1 ? [{ ...entry, gain }] : [];
    }).sort((a, b) => b.gain - a.gain);
    const start = surge.find(option => order.selectable.some(unit => unit.id === option.unit));
    const pair = start?.synapse ? surge.find(option => option.unit !== start.unit && option.synapse) : undefined;
    if (start && start.gain + (pair?.gain ?? 0) >= 1.75) {
      return [describe({ type: 'useAdrenalSurge', units: pair ? [start.unit, pair.unit] : [start.unit] },
        'Adrenal Surge · ожидаемые дополнительные раны: ' + (start.gain + (pair?.gain ?? 0)).toFixed(1))];
    }
    const perfection = rosterUse('Martial Perfection', rosterStratagemTargets(state, actor, 'Martial Perfection')
      .filter(target => (state.scores?.[actor]?.cp ?? 0) >= 2 && selectable.some(group => unitOf(group[0]) === target.unit &&
        group.some(model => engaged(model, opponent)) && (unitPoints(state, group[0]) ?? 100) >= 170)));
    if (perfection) return perfection;
    return [...shots(state, selectable, [...rival.values()], true, false, false, false, primaryKillVP(frame), policy.aggressiveTrade, policy.missionTrade ? frame : undefined, policy.missionExecution, false, policy.aowPressure), ...selectable.filter(group =>
      group.every(model => !engaged(model, opponent.filter(target => canFightAircraft(model, target)))))
      .map(group => describe({ type: 'recordFight', id: group[0].id, note: 'После предыдущих атак в зоне боя нет допустимых целей' }))];
  }
  const secondary = frame.automaticMissionScoring ? [] : secondaries(frame, own).filter(({ action }) =>
    action.type !== 'scoreSecondary' || !['beacon', 'plunder'].includes(action.card) || endTurnMissionScoringWindow(state));
  if (state.active !== actor) return secondary;
  if (state.phase === 0) {
    const halo = haloOverrideOptions(state, actor);
    if (halo) {
      const eligible = [...halo.targets.keys()].map(unit => {
        const group = own.get(unit) ?? [];
        const gap = Math.min(...group.flatMap(model => opponent.map(enemy => baseDistance(model, enemy))));
        const melee = group.some(model => boardModelProfile(state, model)?.weapons?.some(weapon =>
          weapon.range === null && (weapon.strength >= 6 || weapon.damage !== 1)));
        const charge = melee && gap > 8 && gap < 19;
        return { unit, gap, charge, priority: Number(charge) * 16 + group.length - Math.min(20, gap) };
      }).sort((a, b) => b.priority - a.priority).slice(0, halo.limit);
      return admin({ type: 'selectHaloOverride', mode: eligible.some(unit => unit.charge) ? 'Predation Protocols' :
        eligible.some(unit => unit.gap <= 10) ? 'Microactuator Bracing' : 'Electromotive Energisation',
        targets: eligible.map(unit => unit.unit) });
    }
    const dreadfulFoes = dreadfulFoeOptions(state, actor);
    if (dreadfulFoes.size) {
      const characters = models.filter(model => hasKeyword(model.keywords, 'ADEPTUS CUSTODES') && hasKeyword(model.keywords, 'CHARACTER'));
      const targets = [...dreadfulFoes.keys()].flatMap(unit => {
        const enemies = rival.get(unit);
        return enemies?.length && characters.length ?
          [{ unit, distance: Math.min(...characters.flatMap(model => enemies.map(enemy => baseDistance(model, enemy)))) }] : [];
      }).sort((a, b) => a.distance - b.distance);
      return admin({ type: 'selectDreadfulFoe', target: targets[0]?.unit });
    }
    const worthyFoes = [...worthyFoeOptions(state, actor).keys()];
    if (worthyFoes.length) {
      const eligible = [...own.values()].filter(group => group.some(model =>
        hasKeyword(boardModelProfile(state, model)?.keywords, 'NOBLE', 'LYCHGUARD', 'TRIARCH'))).flat();
      const distance = (target: string) => Math.min(...eligible.flatMap(model =>
        (rival.get(target) ?? []).map(enemy => baseDistance(model, enemy))));
      worthyFoes.sort((a, b) => distance(a) - distance(b));
      return admin({ type: 'selectWorthyFoe', target: worthyFoes[0] });
    }
    for (const source of models) {
      for (const option of starshatterCommandOptions(state, actor, source.id)) {
        const targets = [...option.targets.keys()].map(target => {
          const group = own.get(target) ?? [];
          const distance = Math.min(...group.flatMap(model => opponent.map(enemy => baseDistance(model, enemy))));
          const engagedThreat = option.rule === 'Demanding Leader' && group.some(model => engaged(model, opponent));
          return { target, score: distance - (engagedThreat ? 100 : 0) };
        }).sort((a, b) => a.score - b.score);
        if (targets[0]) return admin({ type: 'selectStarshatterCommand', id: source.id, target: targets[0].target, rule: option.rule });
      }
    }
    const swarm = rosterUse('Endless Swarm', rosterStratagemTargets(state, actor, 'Endless Swarm').filter(target =>
      (state.models ?? []).filter(model => unitOf(model) === target.unit && model.wounds <= 0 &&
        !boardModelProfile(state, model)?.sourceUnit).length >= 3));
    if (swarm) return swarm;
    const imperative = rosterUse('Predatory Imperative', rosterStratagemTargets(state, actor, 'Predatory Imperative').filter(target =>
      (state.scores?.[actor]?.cp ?? 0) >= 3 && rosterRoles(state).get(target.unit)?.melee && own.get(target.unit)?.some(model =>
        opponent.some(enemy => closeEnough(model, enemy, movementCharacteristic(state, model) + 10) &&
          (state.hyperAdaptations?.[actor] === 'Hyper-aggression' ? hasKeyword(enemy.keywords, 'INFANTRY', 'SWARM') :
            hasKeyword(enemy.keywords, 'MONSTER', 'VEHICLE'))))));
    if (imperative) return imperative;
    const unshakeable = rosterUse('Unshakeable Opponents', rosterStratagemTargets(state, actor, 'Unshakeable Opponents')
      .filter(target => (state.scores?.[actor]?.cp ?? 0) >= 2 && !!state.postShotEffects?.[target.unit]?.length));
    if (unshakeable) return unshakeable;
    const conviction = models.flatMap(model => fieryConvictionOption(state, actor, model.id) ?? [])[0];
    if (conviction) {
      const miracle = [...conviction.miracles].sort((a, b) => a.value - b.value)[0];
      return admin({ type: 'resolveFieryConviction', id: conviction.source.id,
        miracle: miracle && (miracle.value <= 2 || conviction.leadership === undefined) ? miracle.id : undefined });
    }
    const restoration = models.flatMap(model => commandModelRestorationOptions(state, actor, model.id))[0];
    const restorationTarget = restoration?.targets.keys().next().value;
    if (restoration && restorationTarget) return admin({
      type: 'restoreDestroyedModels', id: restoration.source.id, rule: restoration.rule, target: restorationTarget,
    });
    const mission = state.missions?.players?.[actor];
    const beacon = [...beaconDesignationOptions(state, actor)].map(([unit, model]) =>
      ({ unit, model, standing: beaconStanding(state, actor, unit) }))
      .sort((a, b) => b.standing - a.standing || Number(!!b.model.position) - Number(!!a.model.position) ||
        b.model.wounds / b.model.maxWounds - a.model.wounds / a.model.maxWounds || b.model.wounds - a.model.wounds)[0];
    if (beacon) return [describe({ type: 'designateBeacon', unit: beacon.unit }, 'Beacon · назначить ' + beacon.model.unit)];
    if (state.layout && mission?.active.includes('burden-of-trust') &&
        mission.burdenGuards?.turn !== 2 * state.round + actor) {
      const recycling = new Set([...own].filter(([, group]) => ravenerMissionLanding(state, actor, group)).map(([key]) => key));
      const guards = state.layout.objectives.flatMap((objective, index) => {
        const stationed = [...own].filter(([, members]) => members.some(model => onObjective(model, objective)));
        // Don't consume a mobile, safely replaceable Ravener unit as a guard.
        // If it is the only holder, its pickup is suppressed later.
        stationed.sort(([ak, a], [bk, b]) => Number(recycling.has(ak)) - Number(recycling.has(bk)) ||
          b.reduce((sum, model) => sum + model.wounds, 0) - a.reduce((sum, model) => sum + model.wounds, 0));
        return stationed.length ? [{ objective: index, unit: stationed[0][0] }] : [];
      });
      return [describe({ type: 'assignBurdenGuards', guards }, 'Burden of Trust · назначить охрану целей')];
    }
    if (pack && mission?.mode === 'tactical' && mission.lastDraw === state.round * 2 + actor) {
      const pool = tacticalPool(pack, mission.active, mission.spent, state.round);
      const cards = pack.secondary.filter(card => mission.drawn?.includes(card.id) && mission.active.includes(card.id));
      for (const card of cards) {
        if (pool.length && card.redrawWithoutTarget && !hasSecondaryTarget(state, actor, card.redrawWithoutTarget)) {
          return [describe({ type: 'redrawUnmatchedSecondary', card: card.id }, 'Tactical · бесплатная замена: подходящей цели нет'), request];
        }
      }
      const forwardRedraw = pack.secondary.find(card => card.id === 'forward-position' && card.roundOneRedraw);
      if (state.round === 1 && pool.length && state.layout && forwardRedraw && mission.active.includes(forwardRedraw.id) &&
          !frame.openingRedraws?.includes(forwardRedraw.id) &&
          !state.models?.some(model => model.owner === actor && model.wounds > 0 && !model.position)) {
        const hostileHome = homeObjective(state, enemySeat(actor));
        const expansions = forwardObjectives(state, actor).filter(index => index !== hostileHome);
        const controls = effectiveControl(state);
        const withinReach = (index: number) => {
          const objective = state.layout!.objectives[index];
          return objective && (controls[index]?.controller === actor || models.some(model => eligibleForMission(model) &&
            distanceToObjective(model, objective) <= movementCharacteristic(state, model) + 21));
        };
        if (!withinReach(hostileHome) && (!expansions.length || !expansions.every(withinReach))) {
          return [describe({ type: 'redrawRoundOne', card: forwardRedraw.id }, 'Tactical · opening redraw ' + forwardRedraw.id), request];
        }
      }
    }
    if (state.round >= 3 && opponent.filter(model => !model.battleShocked && model.oc > 0).length >= 3 &&
        canUnleashShadowInTheWarp(state, actor)) return admin({ type: 'unleashShadowInTheWarp' });
    const [shock] = commandBattleShockTests(state, actor);
    if (shock) {
      const unit = shock.unit;
      const holds = effectiveControl(state).some(goal => goal.controller === actor && goal.contributing.some(id => id.startsWith(unit + '-')));
      if (holds && canUseInsaneBravery(state, actor, shock.id)) {
        return [describe({ type: 'useInsaneBravery', id: shock.id }, 'Insane Bravery · сохранить контроль цели за 1 CP')];
      }
      return admin({ type: 'rollBattleShock', id: shock.id });
    }
    for (const model of (state.models ?? []).filter(model => model.owner === actor && model.wounds > 0)) {
      const bondsman = bondsmanOptions(state, actor, model.id);
      const [armiger, ...others] = bondsman?.targets.sort((a, b) => b.wounds - a.wounds).slice(0, bondsman.max) ?? [];
      if (armiger) return admin({ type: 'assignBondsman', id: model.id, target: armiger.id, additionalTargets: others.map(target => target.id) });
      const options = guardOrderOptions(state, actor, model.id);
      const order = options?.orderNames.find(name => name === 'Take Aim!') ?? options?.orderNames[0];
      const target = options?.targets.find(candidate => !candidate.current.length);
      if (order && target) return admin({ type: 'issueGuardOrder', id: model.id, target: target.id, order });
    }
    for (const group of own.values()) {
      const source = group[0];
      const neuroloids = [...neuroloidTargets(state, actor, source.id).keys()].filter(unit => !unitInSynapseRange(state, actor, unit));
      if (neuroloids.length) return [describe({ type: 'assignNeuroloids', id: source.id, targets: neuroloids.slice(0, 2) },
        'Поддержать отряды вне дальности Synapse')];
      const targets = neuralDisruptionTargets(state, actor, source.id);
      const [best] = battleShockPlans(state, actor, targets.keys(), rival);
      if (best) return [describe({ type: 'useNeuralDisruption', id: source.id, target: best.unit },
        'Battle-shock · ожидаемая польза для контроля: ' + best.value.toFixed(1) +
          ' · при провале теста ΔVP: ' + best.effect.vp.toFixed(1))];
      const fallback = targets.keys().next().value;
      if (fallback) return admin({ type: 'useNeuralDisruption', id: source.id, target: fallback });
    }
    // Paid replacement happens after Command-phase tests and unit abilities;
    // free draw-time redraws above retain their earlier window.
    if (pack && mission?.mode === 'tactical' && mission.lastDraw === state.round * 2 + actor) {
      const pool = tacticalPool(pack, mission.active, mission.spent, state.round);
      const cp = state.scores?.[actor]?.cp ?? 0;
      const reserve = opponent.length ? (state.round < 5 ? 1 : 0) : 0;
      const informedPool = pool.filter(card => tacticalCards.has(card)).length;
      const blocked = tacticalCardsWithoutFutureTarget(state, actor, policy.aowActionPlanning)[0];
      if (blocked && canReplaceTacticalSecondary(state, actor, blocked) && cp > reserve && informedPool > pool.length * .5) {
        return [describe({ type: 'replaceSecondary', card: blocked }, 'Tactical · 1 CP на замену ' + blocked + ' · резерв CP: ' + reserve), request];
      }
    }
  }
  if (state.phase === 1) {
    const repairs = repairMovementPositions(state);
    if (repairs.length) return repairs;
    const randomPending = pendingRandomMovementUnit(state,actor);
    if (!randomPending) {
      // Current catalogue has no random M profiles; a user-authored unit
      // still needs to roll its movement before the normal movement planner.
      const random = models.map(model=>({model,option:randomMovementRollOption(state,actor,model.id)}))
        .find(entry=>entry.option?.modes.includes('normal'));
      if (random) return [describe({type:'rollRandomMovement',id:random.model.id,mode:'normal'},'Случайное M · '+random.model.unit)];
    } else {
      const entry = models.find(model=>unitOf(model)===randomPending);
      const record = randomMovementRecord(state,randomPending);
      if(entry && record?.mode==='advance' && !advanceFor(state,randomPending))
        return [describe({type:'rollAdvance',id:entry.id},'Случайное M · объявить Advance')];
    }
    if (hasKeyword(state.rosterDetachments?.[actor], 'Null Maiden Vigil')) {
      const candidates = models.flatMap(model => moraleAbilityOptions(state, actor, model.id)
        .filter(option => option.rule === 'Huntress’ Eye')
        .flatMap(option => option.targets.flatMap(target => {
          const unit = rival.get(target.key);
          return unit?.some(member => !member.battleShocked) ?
            [{ id: model.id, target: target.key, control: unit.reduce((value, member) => value + member.oc, 0) }] : [];
        }))).sort((a, b) => b.control - a.control);
      const best = candidates[0];
      if (best) return admin({ type: 'useMoraleAbility', rule: 'Huntress’ Eye', id: best.id, target: best.target });
    }
    const defense = rearDefense(state, actor, own, opponent, policy.aowPositioning);
    const guardian = defense?.guardian && own.get(defense.guardian)?.[0]?.unit;
    const close = defense ? describe({ type: 'request' }, [
      'Домашняя цель · первичная +' + defense.value.primary + ' VP · Tactical +' + defense.value.tactical + ' VP',
      defense.pressure && 'риск отдачи сопернику ' + defense.value.denial + ' VP',
      guardian && 'предпочтительный гарнизон: ' + guardian,
      defense.samples > 0 && 'точек для проверки высадки: ' + defense.samples,
    ].filter(Boolean).join(' · ')) : request;
    const required = assaultIngressPassengers(state, actor);
    if (required.length) return transportPlans(state, actor, rival).filter(({ action }) =>
      action.type === 'arriveUnit' && required.some(entry => action.id.startsWith(entry.unit + '-')));
    const loaded = new Set(state.setup?.formations?.[actor]?.passengers.filter(entry =>
      state.models?.some(model => unitOf(model) === actor + '-' + entry.unit && model.wounds > 0 && !model.position) &&
      !state.arrivals?.[actor + '-' + entry.unit]).map(entry => entry.transport));
    const movementOptions = moves(frame, own, opponent, defense);
    const plans = transportPlans(state, actor, rival, false, movementOptions, !!policy.actionPassengerDelivery, !!policy.protectiveEscorts);
    const decisions = movementOptions.filter(decision => {
      const action = decision.action;
      return (action.type !== 'moveUnit' && action.type !== 'reformUnit' && action.type !== 'rollAdvance') || !loaded.has(action.id);
    }).map(decision => {
      const action = decision.action;
      if (action.type === 'moveUnit') {
        const blitz = solitaireBlitzOption(state, actor, action.id);
        if (blitz) {
          const destination = { ...blitz.source, position: action.position };
          const usable = opponent.some(target => canFightAircraft(blitz.source, target) &&
            baseDistance(destination, target) <= 8 && baseDistance(destination, target) < baseDistance(blitz.source, target));
          if (usable) return describe({ type: 'useSolitaireBlitz', id: blitz.source.id }, 'Blitz · подготовить движение и ближний бой');
        }
      }
      const source = action.type === 'moveUnit' || action.type === 'reformUnit' ? ramJetsSource(state, actor, action.id) : undefined;
      return source ? describe({ type: 'rollRamJets', id: source.id }, 'Ram Jets · подготовить обычное движение') : decision;
    });
    if(randomPending) {
      const selected = decisions.filter(({action})=>(action.type==='moveUnit'||action.type==='reformUnit') &&
        action.id.split('-').slice(0,2).join('-')===randomPending);
      if(selected.length)return selected;
      const entry = models.find(model=>unitOf(model)===randomPending);
      if(entry && !fallBackFor(state,randomPending))return [describe({type:'abandonRandomMovement',id:entry.id},'Случайное M · нет выгодного движения')];
    }
    return [...repairCoherence(state, own), ...plans, ...decisions, ...arrivals(frame), close];
  }
  if (state.phase === 2) {
    if (state.phaseOpening && hasKeyword(state.rosterDetachments?.[actor], 'Changehost of Deceit')) {
      const choices = models.flatMap(source => moraleAbilityOptions(state, actor, source.id)
        .filter(option => option.rule === 'Nethershriek Mind-Eater')
        .flatMap(option => option.targets.map(target => ({ id: source.id, target: target.key,
          value: rival.get(target.key)?.reduce((sum, member) => sum + member.oc, 0) ?? 0 }))));
      const best = choices.sort((a, b) => b.value - a.value)[0];
      if (best) return admin({ type: 'useMoraleAbility', id: best.id, rule: 'Nethershriek Mind-Eater', target: best.target, visible: true });
    }
    const vault = models.map(model => ctanPowerOption(state, actor, model.id)).find(Boolean);
    if (vault) return admin({ type: 'selectCtanPowers', id: vault.source.id, powers: vault.limit === 1 ? ['Antimatter Meteor'] :
      ['Antimatter Meteor', opponent.some(target => baseDistance(vault.source, target) <= 18) ? 'Cosmic Fire' : 'Time’s Arrow'] });
    for (const power of shootingPowerOptions(state, actor).filter(option => 'phasewide' in option.rule)) {
      const target = [...power.targets.keys()].find(key => rival.get(key)?.some(model => visibleToShooter(state, power.source, model)));
      if (target) return admin({ type: 'useShootingPower', id: power.source.id, rule: power.rule.name, target, visible: true });
    }
    const chargeState = { ...state, phase: 3 };
    const keepForCharge = new Set([...own].flatMap(([unit, members]) => {
      if (!rosterRoles(state).get(unit)?.melee || declareChargeIssue(chargeState, actor, members)) return [];
      const opportunity = [...eligibleChargeTargets(chargeState, actor, members).keys()].some(key => {
        const targets = rival.get(key);
        if (!targets?.length) return false;
        const gap = Math.min(...members.flatMap(member => targets.map(target => baseDistance(member, target))));
        const damage = meleePotential(state, members.filter(member =>
          targets.some(target => baseDistance(member, target) <= gap + 4)), targets, canPlanAdrenal(state, members));
        const wounds = targets.reduce((sum, target) => sum + target.wounds, 0);
        return chargeChance(gap - 1) * Math.min(1, damage / wounds) * (unitPoints(state, targets[0]) ?? 100) >= 35;
      });
      return opportunity ? [unit] : [];
    }));
    const plunderOptionsByUnit = [...own].flatMap(([unit, members]) => {
      const [area] = plunderOptions(state, actor, unit);
      return area === undefined ? [] : [{ unit, area, members }];
    });
    const action = (() => {
      const primary = state.missions?.players?.[actor]?.primary;
      if (primary === 'Surveil the Foe') {
        if (surveilTheFoePoints(state, actor)) return;
        const options = surveilActions(state, actor).filter(option => !keepForCharge.has(option.unit) && surveilTargetScores(state, option.target))
          .map(option => ({ ...option, cost: (own.get(option.unit) ?? []).reduce((sum, member) =>
            sum + firingOpportunity(state, member, [...rival.values()]), 0) }))
          .sort((a, b) => a.cost - b.cost || a.unit.localeCompare(b.unit) || a.target.localeCompare(b.target));
        const choice = options[0];
        if (choice) return describe({ type: 'beginSurveil', unit: choice.unit, target: choice.target }, 'Surveil the Foe · ' + choice.targetName);
        return;
      }
      // Triangulation pays for the first three tokens. A fourth cannot
      // improve that award or substitute for controlling four board objectives.
      const triangulationComplete = primary === 'Triangulation' &&
        (state.missionObjectiveTokens ?? []).filter(token => token.owner === actor && token.kind === 'triangulated').length >= 3;
      const intelControl = primary === 'Gather Intel' ? objectiveControlForState(state) : undefined;
      const rawMarkerActions = triangulationComplete ? [] : objectiveMissionActions(state, actor);
      const controlForReserve = policy.gatherIntelChargeAssignment ? intelControl : undefined;
      const eligibleIntel = controlForReserve ? rawMarkerActions.filter(option =>
        controlForReserve[option.objective]?.controller === actor &&
        controlForReserve[option.objective]?.contributing.some(id => id.split('-').slice(0, 2).join('-') === option.unit)) : [];
      // Only reconsider a complete plan failure, keeping other missions untouched.
      const reconsider = eligibleIntel.length > 0 && eligibleIntel.every(option => keepForCharge.has(option.unit));
      const claims = new Map<string, { key: string; weighted: number; fraction: number; chance: number; protected: boolean }[]>();
      if (reconsider) for(const choice of eligibleIntel){
        const unit = choice.unit;
        if(claims.has(unit)) continue;
        const group = own.get(unit);
        if(!group?.length) continue;
        const ranked = [...eligibleChargeTargets(chargeState, actor, group).values()].flatMap(targets => {
          if (!targets.every(onField)) return [];
          const first = targets[0];
          const gap = Math.min(...group.flatMap(model => targets.map(target => baseDistance(model,target))));
          const usable = group.filter(model => targets.some(target => baseDistance(model,target) <= Math.min(12,gap+4)));
          const strike = meleePotential(state, usable.length ? usable : group, targets, canPlanAdrenal(state,group));
          const reply = meleePotential(state,targets,group);
          const fraction = Math.min(1,strike / targets.reduce((sum, model) => sum+model.wounds,0));
          const ownLoss = Math.min(1,reply / group.reduce((sum, model) => sum+model.wounds,0))*(1-fraction);
          const chance = chargeChance(gap-1);
          const weighted = chance * (fraction * (unitPoints(state,first) ?? 100) - ownLoss * (rosterRoles(state).get(unit)?.points ?? 100));
          const special = !!unitStartedAction(state, first.id) || !!state.layout?.objectives.some((goal,index) =>
            controlForReserve?.[index]?.controller !== actor &&
            targets.some(model => distanceToObjective(model,goal) <= 3) &&
            group.some(model => model.oc > 0 && distanceToObjective(model,goal) <= 12));
          return special || weighted >= 35 ? [{key: unitOf(first),weighted,fraction,chance,protected:special}] : [];
        });
        claims.set(unit,ranked);
      }
      const stillReserved = (unit: string) => {
        if (!keepForCharge.has(unit)) return false;
        const ownClaims=claims.get(unit);
        if (!reconsider || !ownClaims?.length) return true;
        return !ownClaims.every(mine => !mine.protected && [...claims].some(([other,team]) => other!==unit &&
          team.some(t => t.key===mine.key && t.fraction>=.78 && t.chance>=.9 && t.weighted>=mine.weighted+10)));
      };
      const linkControl = policy.vitalLinkTeam && primary === 'Vital Link' ? objectiveControlForState(state) : undefined;
      const sensorControl = sensorMission(primary) ? objectiveControlForState(state) : undefined;
      const markerActions = rawMarkerActions
        .filter(option => !linkControl || linkControl[option.objective]?.controller === actor &&
          linkControl[option.objective]?.contributing.some(id => id.startsWith(option.unit + '-')))
        .filter(option => (objectiveMissionRules[option.mission].token || sensorMission(option.mission)) && !stillReserved(option.unit))
        .filter(option => !sensorMission(option.mission) || sensorControl?.[option.objective]?.controller === actor &&
          sensorControl[option.objective]?.contributing.some(id=>id.startsWith(option.unit+'-')))
        .filter(option => !objectiveMissionRules[option.mission].controlled || effectiveControl(state)[option.objective]?.controller === actor)
        // A legal start can still reserve the marker without being able to finish.
        // Match Gather Intel's actual end-turn controller/contributor test.
        .filter(option => option.mission !== 'Gather Intel' || intelControl?.[option.objective]?.controller === actor &&
          intelControl[option.objective].contributing
          .some(id => id.split('-').slice(0, 2).join('-') === option.unit))
        .sort((a, b) => (rosterRoles(state).get(a.unit)?.points ?? 100) - (rosterRoles(state).get(b.unit)?.points ?? 100));
      let markerAction = markerActions[0];
      if (markerAction?.mission === 'Vital Link' && (policy.missionActorContribution || policy.missionActorOpportunity)) {
        // Compare only actors for the same marker/window and do not change
        // the mission timing. Keep a useful legal firing lane available when
        // another eligible unit can lay that exact link.
        const marker = markerAction.objective;
        let same = markerActions.filter(option => option.objective === marker);
        if (policy.missionActorContribution) {
          same = preferContributingMissionActors(same, objectiveControlForState(state)[marker], actor);
          markerAction = same[0];
        }
        if (policy.missionActorOpportunity && same.length > 1) {
          const cost = (unit: string) => {
            const group = own.get(unit);
            if (!group?.length || unitShotThisPhase(state, unit)) return 0;
            const anchor = group[0];
            const nearest = [...rival.values()].map(targets => ({
              targets, distance: Math.min(...targets.map(target => baseDistance(anchor, target))),
            })).sort((a, b) => a.distance - b.distance).slice(0, 6).map(target => target.targets);
            return attackOpportunity(state, group, nearest).value;
          };
          const estimates = same.slice(0, 5).map(option => ({ option, lost: cost(option.unit) }));
          const best = [...estimates].sort((a, b) => a.lost - b.lost)[0];
          if (estimates[0].lost - best.lost >= 15) markerAction = best.option;
        }
      }
      if (primary === 'Death Trap' && state.layout) {
        const areas = deathTrapAreas(state.layout);
        const options = [...own.keys()].filter(unit => !keepForCharge.has(unit))
          .flatMap(unit => deathTrapOptions(state, actor, unit).map(area => ({ unit, area })));
        options.sort((a, b) => Number(areas[b.area].objective !== undefined) - Number(areas[a.area].objective !== undefined) ||
          (rosterRoles(state).get(a.unit)?.points ?? 100) - (rosterRoles(state).get(b.unit)?.points ?? 100));
        if (options[0]) return describe({ type: 'beginDeathTrap', ...options[0] }, 'Booby Trap');
      }
      if (markerAction) return describe({ type: 'beginObjectiveMissionAction', unit: markerAction.unit, objective: markerAction.objective }, markerAction.name);
      if (!state.layout || (primary !== 'Secure Asset' && primary !== 'Sabotage' && primary !== 'Vanguard Operation')) return;
      const turn = state.round * 2 + actor;
      if (primary === 'Secure Asset' && (frame.secureAssetUnit ||
          state.primaryObjectiveActions?.some(entry => entry.owner === actor && entry.turn === turn && entry.mission === primary))) return;
      const reserved = new Set(Object.values(frame.sabotageObjectives ?? {}));
      const objectiveLegal = primary === 'Sabotage' || primary === 'Secure Asset' ?
        new Set(rawMarkerActions.map(option => option.unit + ':' + option.objective)) : undefined;
      const homeLabel = 'Домашняя цель ' + (state.setup?.defender === actor ? 'защитника' : 'атакующего');
      const eligible = (id: string) => {
        const unit = id.split('-').slice(0, 2).join('-');
        const permissions = unitActionPermissions(state, unit);
        return !keepForCharge.has(unit) && !unitStartedAction(state, unit) && !unitShotThisPhase(state, unit) &&
          (permissions.retreated || !fallBackFor(state, unit)) && own.get(unit)?.every(model =>
          (!model.battleShocked || permissions.shocked) && !hasKeyword(model.keywords, 'AIRCRAFT') &&
          (permissions.advanced || !advanceFor(state, model.id)) && (permissions.engaged || !engaged(model, opponent)));
      };
      if (primary === 'Vanguard Operation') {
        if (frame.vanguardAction || state.vanguardOperations?.some(entry => entry.owner === actor && entry.turn === turn)) return;
        const areas = vanguardAreas(state, actor).sort((a, b) => a.defenders.length - b.defenders.length);
        for (const { index, within, defenders } of areas) {
          const group = [...own.values()].filter(members => members.some(within) && !keepForCharge.has(unitOf(members[0])) &&
              vanguardOperationOptions(state, actor, unitOf(members[0])).includes(index))
            .sort((a, b) => (unitPoints(state, a[0]) ?? 100) - (unitPoints(state, b[0]) ?? 100))[0];
          if (group && defenders.length) {
            const key = unitOf(defenders[0]);
            const target = rival.get(key);
            if (!target || defenders.some(model => unitOf(model) !== key)) continue;
            const damage = [...own].filter(([unit, members]) => unit !== unitOf(group[0]) &&
                !unitShotThisPhase(state, unit) && !unitStartedAction(state, unit) &&
                !members.some(model => engaged(model, opponent) || advanceFor(state, model.id)))
              .flatMap(([, members]) => members).reduce((sum, model) => sum + firingOpportunity(state, model, [target]), 0);
            if (damage < target.reduce((wounds, model) => wounds + model.wounds, 0) * 1.25) continue;
          }
          if (group) return describe({ type: 'beginVanguardOperation', unit: unitOf(group[0]), area: index },
            `Vanguard Operation · unit ${unitOf(group[0])} · area ${index} · turn ${state.round}:${actor}`);
        }
        return;
      }
      const matches = effectiveControl(state).flatMap((goal, index) => {
        const objective = state.layout!.objectives[index];
        if (goal.controller !== actor || objective.name.startsWith(homeLabel) || reserved.has(index)) return [];
        return goal.contributing.filter(id => eligible(id) &&
          (!objectiveLegal || objectiveLegal.has(id.split('-').slice(0, 2).join('-') + ':' + index))).map(id => ({ id, index,
          bonus: primary === 'Sabotage' ? sabotageBonus(state, actor, id.split('-').slice(0, 2).join('-')) : 0 }));
      });
      const actionCost = (id: string) => {
        const group = own.get(id.split('-').slice(0, 2).join('-'));
        const role = rosterRoles(state).get(id.split('-').slice(0, 2).join('-'));
        const cycling = group?.some(model => hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Subterranean Hunter'));
        const arrived = state.arrivals?.[id.split('-').slice(0, 2).join('-')]?.round === state.round;
        return (unitPoints(state, group?.[0]) ?? (group?.length ?? 0) * 12) - (role?.action ? 60 : 0) +
          (cycling && arrived ? 180 : 0);
      };
      const ranked = matches.map(match => ({ ...match, unit: match.id.split('-').slice(0, 2).join('-'), cost: actionCost(match.id) }));
      const remainingPlunder = (first: string, second?: string) =>
        plunderOptionsByUnit.some(option => option.unit !== first && option.unit !== second) ? 5 : 0;
      const selected = ranked.map(choice => {
        const reserve = remainingPlunder(choice.unit);
        const followUp = primary === 'Sabotage' ? ranked.reduce((best, option) =>
          option.index !== choice.index && option.unit !== choice.unit
            ? Math.max(best, 3 + option.bonus + remainingPlunder(choice.unit, option.unit)) : best, reserve) : reserve;
        return { ...choice, securedVP: choice.bonus + followUp };
      }).sort((a, b) => b.securedVP - a.securedVP || a.cost - b.cost)[0];
      return selected && describe(primary === 'Sabotage' || primary === 'Secure Asset' ?
        { type: 'beginObjectiveMissionAction', unit: selected.unit, objective: selected.index } :
        { type: 'setUnitAction', id: selected.id, performing: true },
        primary + (primary === 'Sabotage' || primary === 'Secure Asset' ? ' · отряд ' + selected.unit : '') +
          ' · цель ' + selected.index + ' · ход ' + state.round + ':' + actor);
    })();
    const cleansing = state.missions?.players?.[actor]?.cleanse;
    const started = cleansing?.turn === state.round * 2 + actor ? cleansing.actions.filter(entry => !entry.cancelled).length : 0;
    const control = started < 2 && state.missions?.players?.[actor]?.active.includes('cleanse') && effectiveControl(state);
    const cleanse = control ? [...own.entries()].flatMap(([unit, members]) => {
      if (keepForCharge.has(unit)) return [];
      const options = cleanseOptions(state, actor, unit).filter(index => control[index]?.controller === actor &&
        control[index].contributing.some(id => id.startsWith(unit + '-')));
      const role = rosterRoles(state).get(unit);
      return options.map(objective => ({ unit, objective, flexibility: options.length,
        cost: (unitPoints(state, members[0]) ?? members.length * 12) - (role?.action ? 60 : 0) }));
    }).sort((a, b) => a.flexibility - b.flexibility || a.cost - b.cost)[0] : undefined;
    const selectedShooter = selectedShootingUnit(state);
    const markedTarget = selectedShooter && (integratedTacticsTarget(state, selectedShooter) || guerrillaAdeptsTarget(state, selectedShooter));
    const shooting = shots(state, [...own].filter(([key, group]) =>
      (!selectedShooter || key === selectedShooter) &&
      (!unitStartedAction(state, key) || unitActionPermissions(state, key).shooting) &&
      !(state.shooting?.turn === state.round * 2 + actor && state.shooting.used.some(id => id === key || id.startsWith(key + '-'))))
      .map(([, group]) => group), markedTarget ? [rival.get(markedTarget) ?? []].filter(group => group.length) : [...rival.values()],
      false, false, false, policy.rules.lastTurnShots, primaryKillVP(frame), policy.aggressiveTrade,
      policy.missionTrade ? frame : undefined, policy.missionExecution, policy.aowActionPlanning);
    if (selectedShooter) {
      const source = own.get(selectedShooter)?.[0];
      return [...orderShots(shooting, policy.shootingWeights), ...(source ? admin({ type: 'selectShootingUnit', id: source.id, finish: true }) : [request])];
    }
    if (hasKeyword(state.rosterDetachments?.[actor], 'Brood Brothers Auxilia', 'Brood Brother Auxilia')) {
      for (const [index, decision] of shooting.entries()) {
        if (decision.action.type === 'proposeShot' && own.get(decision.action.attacker.split('-').slice(0, 2).join('-'))?.some(model =>
            hasKeyword(model.keywords, 'ASTRA MILITARUM'))) {
          shooting[index] = { ...decision, ...describe({ type: 'selectShootingUnit', id: decision.action.attacker }, 'Integrated Tactics · подготовить перекрёстный огонь') };
        }
      }
    }
    if (hasKeyword(state.rosterDetachments?.[actor], 'Persecution Prospect')) {
      for (const [index, decision] of shooting.entries()) {
        if (decision.action.type !== 'proposeShot' ||
            rival.get(decision.action.target.split('-').slice(0, 2).join('-'))?.some(model => hasKeyword(model.keywords, 'MONSTER', 'VEHICLE'))) continue;
        if (shootingSelectionOption(state, actor, decision.action.attacker)) {
          shooting[index] = { ...decision, ...describe({ type: 'selectShootingUnit', id: decision.action.attacker }, 'Guerrilla Adepts · выбрать цель') };
        }
      }
    }
    if ((state.yieldPoints?.[actor] ?? 0) > 0 && hasKeyword(state.rosterDetachments?.[actor], 'Hearthfyre Arsenal', 'Brandfast Oathband',
        'Mercenary Oathband', 'Needgaârd Oathband')) {
      for (const [index, decision] of shooting.entries()) {
        if (decision.action.type !== 'proposeShot') continue;
        const id = decision.action.attacker;
        if (!shootingSelectionOption(state, actor, id)) continue;
        const implant = votannDetachmentBearer(state, id, 'Brandfast Oathband', 'Trivärg Cyber Implant', 'CHARACTER');
        if (implant && ((state.yieldPoints?.[actor] ?? 0) < 2 || state.arrivals?.[unitOf(implant)]?.method === 'transport' &&
            unitSetUpThisTurn(state, unitOf(implant)))) continue;
        shooting[index] = { ...decision, ...describe({ type: 'selectShootingUnit', id }, 'Подготовить отряд Votann к стрельбе') };
      }
    }
    const vanguard = frame.vanguardAction;
    if (vanguard) {
      const area = state.layout?.terrainAreas?.[vanguard.area];
      const blockers = new Set(area ? opponent.filter(model => touchesZone(model, model.position, model.angle ?? 0, area))
        .map(unitOf) : []);
      const clearsArea = (decision: Decision) => decision.action.type === 'proposeShot' &&
        blockers.has(decision.action.target.split('-').slice(0, 2).join('-'));
      shooting.sort((a, b) => Number(clearsArea(b)) - Number(clearsArea(a)));
    }
    const mine = [...own.values()].flatMap(group => {
      const source = group[0];
      const sources = seedSporeMinesModels(state, actor, source.id);
      if (seedSporeMinesIssue(state, actor, sources)) return [];
      const plan = minePlacement(state, actor, sources, rival, policy.aowPressure);
      if (plan && shooting.some(option => option.action.type === 'proposeShot' && unitOf(source) ===
          option.action.attacker.split('-').slice(0, 2).join('-')) &&
          (plan.value < 2.5 || plan.value <= group.reduce((sum, model) => sum + firingOpportunity(state, model, [...rival.values()]), 0))) return [];
      return plan ? [describe({ type: 'seedSporeMines', id: source.id, positions: plan.positions },
        'Мины · маршруты к целям под угрозой: ' + plan.routes + ' · оценка прикрытия высадки: ' + plan.blocked)] : [];
    });
    const plunder = plunderOptionsByUnit.map(option => ({ ...option,
      cost: option.members.reduce((sum, model) => sum + firingOpportunity(state, model, [...rival.values()]), 0),
    })).sort((a, b) => a.cost - b.cost)[0];
    const options = [...(action ? [action] : []), ...(plunder ? [describe({ type: 'beginPlunder', unit: plunder.unit,
      area: plunder.area }, 'Plunder · подложка ' + (plunder.area + 1))] : []), ...(cleanse ? [describe({ type: 'beginCleanse', unit: cleanse.unit,
      objective: cleanse.objective }, 'Cleanse · цель ' + state.layout!.objectives[cleanse.objective].name)] : []), ...mine, ...shooting, request];
    return orderShots(policy.aggressiveTrade ? prioritizeFavorableTrades(options) : options, policy.shootingWeights);
  }
  if (state.phase === 3) {
    if (state.phaseOpening && hasKeyword(state.rosterDetachments?.[actor], 'Solar Watch')) {
      for (const model of models) {
        const targets = [...sallyForthOptions(state, actor, model.id).keys()].flatMap(unit => {
          const group = own.get(unit);
          if (!group || eligibleChargeTargets(state, actor, group).size === 0) return [];
          const gap = Math.min(...group.flatMap(member => opponent.map(enemy => baseDistance(member, enemy))));
          return [{ unit, gap }];
        }).sort((a, b) => a.gap - b.gap);
        if (targets.length) return admin({ type: 'selectSallyForth', id: model.id, target: targets[0].unit });
      }
    }
    for (const source of own.get(state.crushingImpactWindow ?? '') ?? []) {
      const impact = crushingImpactOptions(state, actor, source.id);
      if (!impact || source.wounds <= 1) continue;
      const target = [...impact.targets.keys()].sort((a, b) =>
        Number(rival.get(b)?.some(model => hasKeyword(model.keywords, 'VEHICLE', 'MONSTER'))) -
        Number(rival.get(a)?.some(model => hasKeyword(model.keywords, 'VEHICLE', 'MONSTER'))))[0];
      if (impact.free || impact.normal && impact.toughness >= 8 && (state.scores?.[actor]?.cp ?? 0) >= 2) {
        return admin({ type: 'useCrushingImpact', id: source.id, target, free: impact.free ? true : undefined });
      }
    }
    const verify = policy.verifiedCharges === true;
    const reroll = [...own.values()].flatMap(group => {
      const id = group[0].id;
      if (!chargeFor(state, id)?.failed) return [];
      const free = freeChargeRerollRule(state, actor, id);
      const discount = free ? undefined :
        [...stratagemDiscounts(state, actor, id, 'commandReroll').keys()].find(choice => canRerollCharge(state, actor, id, choice));
      return discount || canRerollCharge(state, actor, id) ? [{ group, discount, free }] : [];
    })[0];
    if (reroll) {
      const { group: failed, discount, free } = reroll;
      const targets = chargeTargetUnits(chargeFor(state, failed[0].id)!);
      const stored = chargeFor(state, failed[0].id)!;
      const plan = verify ? verifiedChargeRoute(state, failed, targets, rival, undefined, stored) : undefined;
      const guess = chargeChance(Math.max(2, ...targets.map(target =>
        Math.min(...failed.flatMap(model => (rival.get(target) ?? []).map(enemy => baseDistance(model, enemy)))) - 2)));
      const chance = verify && targets.length ? plan?.chance ?? 0 : guess;
      const cost = free || discount ? 0 : 1;
      const cp = state.scores?.[actor]?.cp ?? 0;
      const threshold = verify ? cost ? (cp <= 1 && !plan?.control ? .58 : .45) : .25 : .45;
      if (chance >= threshold) return [describe({ type: 'rerollCharge', id: failed[0].id, discount },
        (free ?? 'Command Re-roll') + ' · примерно ' + Math.round(chance * 100) + '% на вход в бой' +
        (verify && plan ? ' · маршрут подтверждён · ' + cost + ' CP' : ''))];
    }
    const charge = [...own.values()].find(group => chargeFor(state, group[0].id)?.moved === false);
    if (charge) {
      const rolled = chargeFor(state, charge[0].id)!;
      const targets = chargeTargetUnits(rolled);
      const control = chargeControl(state, actor, charge);
      const scoring = policy.missionExecution && policy.aggressiveTrade && policy.missionTrade
        ? chargeEndpointScore(frame, charge, targets.flatMap(key => rival.has(key) ? [rival.get(key)!] : [])) : undefined;
      const others = scoring ? (state.models ?? []).filter(model => unitOf(model) !== unitOf(charge[0])) : [];
      const options = chargeMovement(state, charge, rolled, rival, projected =>
        control(projected) + (scoring ? 3 * scoring({ ...state, models: [...others, ...projected] }).vp : 0));
      if (verify && options[0]?.action.type !== 'reformUnit' && !rolled.failed) {
        const total = rolled.dice[0] + rolled.dice[1];
        const exact = actualChargeWitness(state, charge, targets, chargeLimit(rolled),
          verifiedChargeRoute(state, charge, targets, rival, scoring, rolled, total)?.route);
        if (exact) return [exact, ...options];
        // The declaration checked a larger route portfolio and can find a
        // witness at 12 that revalidates at this roll. The tighter search can
        // miss that geometry. Reopen the original samples, never the budget.
        const witness = total < 12 ? verifiedChargeRoute(state, charge, targets, rival, scoring, rolled) : undefined;
        const route = actualChargeWitness(state, charge, targets, chargeLimit(rolled), witness?.route);
        if (witness && witness.firstLegal <= total && route?.action.type === 'reformUnit') {
          return [{ ...route, reason: ['Восстановлен подтверждённый маршрут чарджа',route.reason].filter(Boolean).join(' · ') }, ...options];
        }
        // With stronger endpoint obligations, a legal partial formation on
        // the wider sample grid may be lost when judged at that larger roll
        // first. Search that grid under the actual budget before giving up.
        if (charge.length >= 5 && total >= 8 && total < 12) {
          const recovered = chargeMovement(state, charge, rolled, rival, projected =>
            control(projected) + (scoring ? 3 * scoring({ ...state, models: [...others, ...projected] }).vp : 0),
          true, chargeLimit({ ...rolled, dice: [6, 6] })).find(option => option.action.type === 'reformUnit');
          if (recovered) return [{ ...recovered, reason: ['Восстановлен подтверждённый маршрут чарджа', recovered.reason]
            .filter(Boolean).join(' · ') }, ...options];
        }
      }
      return options;
    }
    const chargeMission = policy.aggressiveTrade && policy.missionTrade ? missionTradeForecast(frame) : undefined;
    const retreat = new Map<string, number>();
    const proposals = [...own.values()].filter(group => !declareChargeIssue(state, actor, group))
      .flatMap(group => {
      const legalTargets = eligibleChargeTargets(state, actor, group);
      return [...rival.values()].flatMap(targetGroup => {
      const anchor = group[0];
      if (!legalTargets.has(unitOf(targetGroup[0]))) return [];
      const obsession = lethalObsessionTarget(state, anchor.id);
      if (obsession && obsession !== unitOf(targetGroup[0]) ||
          verify && attackBoostChargeTargetIssue(state, anchor, [unitOf(targetGroup[0])])) return [];
      const ranked = targetGroup.map(model => ({ model, gap: Math.min(...group.map(member => baseDistance(member, model))) }))
        .sort((a, b) => a.gap - b.gap);
      const { model: target, gap } = ranked[0];
      const role = rosterRoles(state).get(unitOf(anchor));
      if (role?.control && !unitStartedAction(state, target.id)) return [];
      const mobileHunter = group.some(model => hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Subterranean Hunter'));
      if (mobileHunter && (targetGroup.length > 3 || hasKeyword(target.keywords, 'VEHICLE', 'MONSTER', 'SPORE MINES'))) return [];
      const fitsRole = role?.specialist === targetClass(targetGroup);
      const onPoint = !!state.layout?.objectives.some(objective => targetGroup.some(model => onObjective(model, objective)));
      const opposingAction = unitStartedAction(state, target.id);
      const alreadyEngaged = policy.rules.requireChargeDisruption && targetGroup.some(model => inMeleeRange(model, models));
      const mine = policy.rules.freeMinePoints && state.spawnedProfiles?.[unitOf(target)] &&
        hasKeyword(target.keywords, 'SPORE MINES');
      const enemyCost = mine ? 0 : unitPoints(state, target) ?? 100;
      const ownCost = role?.points ?? 100;
      const usable = group.filter(member => targetGroup.some(model => baseDistance(member, model) <= Math.min(12, gap + 4)));
      const strike = meleePotential(state, usable.length ? usable : group, targetGroup, canPlanAdrenal(state, group));
      const reply = meleePotential(state, targetGroup, group);
      const fraction = Math.min(1, strike / targetGroup.reduce((sum, model) => sum + model.wounds, 0));
      const loss = Math.min(1, reply / group.reduce((sum, model) => sum + model.wounds, 0)) * (1 - fraction);
      let swap = fraction * enemyCost - loss * ownCost;
      const positionMatters = state.layout?.objectives.some(objective =>
        group.some(model => model.oc > 0 && distanceToObjective(model, objective) <= 15) &&
        targetGroup.some(model => distanceToObjective(model, objective) <= 5));
      const projectedScore = chargeMission && (positionMatters || opposingAction || onPoint) && swap < 35 ? chargeMission : undefined;
      if (policy.rules.requireChargeDisruption && !positionMatters && !opposingAction && !projectedScore &&
          (mine || swap < -30 || role?.action && swap < 15)) return [];
      const requiresProof = mobileHunter || policy.rules.requireChargeDisruption && (onPoint || alreadyEngaged || swap < -30 || !!role?.action);
      const proof = verify ? verifiedChargeRoute(state, group, [unitOf(target)], rival, projectedScore) : undefined;
      if (verify && !proof) return [];
      const forecast = verify ? proof : requiresProof || mine || projectedScore ?
        chargeForecast(state, group, [unitOf(target)], gap, rival, projectedScore) : undefined;
      if (forecast && !forecast.firstLegal) return [];
      if (proof && group.length > 1) {
        // Don't charge as if a whole column could already fight. Keep partial
        // credit for a legal pile-in / second rank, but cap unconfirmed output.
        const contact = Math.min(1, (proof.directFighters + (group.length - proof.directFighters) * .45) /
          Math.max(1, usable.length || group.length));
        const realised = Math.min(1, strike * contact / targetGroup.reduce((sum, model) => sum + model.wounds, 0));
        swap = realised * enemyCost - Math.min(1, reply / group.reduce((sum, model) => sum + model.wounds, 0)) *
          (1 - realised) * ownCost;
      }
      const control = forecast?.control ?? 0;
      if (role?.support && control < 3) return [];
      if (mine && control <= 0) return [];
      const winChance = forecast && forecast.controlRoll ? chargeChance(forecast.controlRoll) / chargeChance(forecast.firstLegal) : 0;
      const disruption = (forecast ? Math.min(6, control) * winChance : onPoint ? 3 : 0) +
        (opposingAction && !alreadyEngaged ? 1 : 0);
      const vp = forecast?.expectedVP ?? 0;
      const sacrifice = vp >= .75 && strategicTrade(swap, vp) >= 12;
      if (!sacrifice && (role?.action && !disruption && swap < 15 || swap < -30 && !disruption)) return [];
      const targetUnit = unitOf(target);
      let suppression = 0;
      if (policy.aowPressure && !alreadyEngaged && !opposingAction && fraction < .85) {
        const rangedThreat = targetGroup.some(model => (boardModelProfile(state, model)?.weapons ?? [])
          .some(weapon => weapon.range !== null && weapon.range >= 16 && weapon.damage !== 0));
        if (rangedThreat) {
          if (!retreat.has(targetUnit)) retreat.set(targetUnit, retreatShootingForecast(state, targetUnit).suppressionMultiplier);
          suppression = 2 * (1 - fraction) * (retreat.get(targetUnit) ?? 0) * (swap < -15 && vp < .75 ? 0 : 1);
        }
      }
      const impact = 3 + targetGroup.reduce((sum, model) => sum + model.oc, 0) +
        disruption * (role?.trade ? 2 : 1) + (fitsRole ? 2 : 0) + swap / 30 + suppression;
      if (impact <= 0 && !sacrifice) return [];
      const required = forecast?.firstLegal ?? gap - 1;
      const boosted = chargeChance(Math.max(2, required - 2));
      const ourTimeIsNigh = ourTimeIsNighOption(state, anchor.id) && required >= 5 && impact >= 5 &&
        (!verify || boosted - chargeChance(required) >= .12) ? true as const : undefined;
      const chance = verify && ourTimeIsNigh ? boosted : chargeChance(ourTimeIsNigh ? Math.max(3, required - 2) : required);
      const witness = proof && { chance, firstLegal: Math.max(2, proof.firstLegal - (ourTimeIsNigh ? 2 : 0)),
        control: proof.control, controlChance: proof.controlRoll ? chargeChance(Math.max(2, proof.controlRoll - (ourTimeIsNigh ? 2 : 0))) : 0 };
      const options = [{ value: chance * impact + (projectedScore ? vp * 3 : 0),
        action: { ...describe({ type: 'rollCharge', id: anchor.id, targets: [target.id], ourTimeIsNigh },
          'Оспорить позицию · ' + target.unit + ' · ' + Math.round(chance * 100) + '%' +
          (roleLabel(role) ? ' · роль: ' + roleLabel(role) : '') + ' · оценка размена ' + swap.toFixed(0) +
          (control > 0 ? ' · легальная позиция меняет контроль при броске ' + forecast?.controlRoll + '+' : '') +
          (vp >= .25 ? ' · к начислению ΔVP ' + vp.toFixed(1) : '') +
          (witness ? ' · подтверждённый маршрут при ' + witness.firstLegal + '+ · сразу в контакте ' +
            proof!.directFighters + '/' + group.length : '')), ...(witness ? { verifiedCharge: witness } : {}) } }];
      if (group.length > 2 && chance >= .58) {
        const second = opponent.find(model => unitOf(model) !== unitOf(target) && distance(model.position, target.position) <= 3 &&
          closeEnough(anchor, model, 6) && baseDistance(anchor, model) <= gap + 1);
        const keys = second && [unitOf(target), unitOf(second)];
        if (second && keys && (!verify || !attackBoostChargeTargetIssue(state, anchor, keys))) {
          const combined = verify ? verifiedChargeRoute(state, group, keys, rival, projectedScore) :
            chargeForecast(state, group, keys, gap, rival);
          if (combined?.firstLegal && (!forecast || combined.control >= control)) {
            const combinedChance = chargeChance(ourTimeIsNigh ? Math.max(verify ? 2 : 3, combined.firstLegal - 2) : combined.firstLegal);
            const extraRisk = verify && !inMeleeRange(second, models) ? 1 : 0;
            if (!verify || combinedChance >= chance - .08 && (combined.control > control ||
                combined.expectedVP > vp + .25 || !extraRisk && opposingAction)) options.push({
              value: combinedChance * (impact + .5 - extraRisk),
              action: describe({ type: 'rollCharge', id: anchor.id, targets: [target.id, second.id], ourTimeIsNigh },
                'Мультичардж по соседним отрядам' + (verify ? ' · обе цели достижимы одним маршрутом' : '')),
            });
          }
        }
      }
      return options;
    }); });
    const optionsByUnit = new Map<string, Set<string>>();
    if (verify && policy.aowPressure) for (const option of proposals) {
      const { action, verifiedCharge } = option.action;
      if (action.type !== 'rollCharge' || !verifiedCharge || verifiedCharge.chance < .55) continue;
      const group = optionsByUnit.get(action.id) ?? new Set<string>();
      for (const target of action.targets ?? []) group.add(target.split('-').slice(0, 2).join('-'));
      optionsByUnit.set(action.id, group);
    }
    const scarcity = (decision: Decision) => decision.action.type === 'rollCharge' && decision.verifiedCharge &&
      decision.verifiedCharge.chance >= .55 && optionsByUnit.get(decision.action.id)?.size === 1 &&
      [...optionsByUnit].some(([id, alternatives]) => id !== (decision.action as { id: string }).id &&
        alternatives.size > 1 && [...optionsByUnit.get((decision.action as { id: string }).id)!].some(unit => alternatives.has(unit))) ? 1.25 : 0;
    proposals.sort((a, b) => (b.value + scarcity(b.action)) - (a.value + scarcity(a.action)));
    return [...proposals.slice(0, 10).map(option => option.action), request];
  }
  // The caller proposes a score only once per scoring window, using the committed journal.
  const score = !frame.automaticMissionScoring && primaryVP({ ...frame, turnStart });
  return [...(score ? [score] : []), ...secondary, request];
}
