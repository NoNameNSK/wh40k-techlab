import { roomApiPath, practiceMode } from './practice-path';
import { practiceBlightBombardmentOffer } from './practice-blight-bombardment';
import {randomMovementRollOption, randomMovementForUnit, randomMovementRecord, pendingRandomMovementUnit, canContinueManualMove} from '@techlab/protocol';
import { activeProximityShot } from '@techlab/protocol';
import { StrategyRoster, useStrategyLayout } from './strategy-workspace';
import { phases } from '@techlab/protocol';
import { BoardNote, BoardNotes } from './board-note';
import { attachImportedLeaders } from './imported-leaders';
import { RosterAttachment } from './roster-attachment';
import { fightMoveTargetRange } from '@techlab/protocol';
import { canPassFight } from '@techlab/protocol';
import { reserveArrivalMenuOptions } from './reserve-arrival-menu';
import { attackHudUnits, hudPresets, hudUnit, objectiveBadge, type HudPreset } from './battle-hud';
import type { MovementPreview, TemplateAction, TemplateToken } from '@techlab/protocol';
import { artillerySupportModes, artillerySupportOptions, canSelectChivalricOath, knightDefensiveLine, knightFoundationOptions,
  deathGuardPlagueChoice, dreadAspectOptions, dreadLordEnhancementOptions, maleficSurgeOptions, miasmicBombardmentOptions, nurglePlagues,
  fluxStratagemCanSpend, questorisEnhancementOptions, tyrantsShadowOptions, votannDeploymentOptions, votannStratagemYieldOptions, votannYieldOptions } from '@techlab/protocol';
import { channelledForceOption, greyKnightEnhancementOptions, greyKnightMoveOptions, ourTimeIsNighOption, psionicParasitismOptions,
  sigilOfExigenceOptions, sigilPlacementIssue } from '@techlab/protocol';
import { accomplishedTacticianOptions, accomplishedTacticianWindow, agentsPriorityOptions, blindingSpeedOption, chaosMarkedEnemyOptions, decoyTargetsOptions, desperatePactOption,
  exquisiteSwordsmanshipOption, formidableResolveTargets, sensationalPerformanceOption, sublimePrescienceTargets } from '@techlab/protocol';
import { chargeDeclarationStratagemOptions, closingRosterStratagemOptions, recentDisembarkStratagemOptions, shootingCompletionStratagemOptions } from '@techlab/protocol';
import { animalisticRageOption, arcaneFocusPayments, blessedTransmutationOptions, closeDeepStrikeClearance, darkSacrificeOptions, empGrenadeOptions, failSafeDetonatorPayments, giftOfChangeOptions, gildedChampionOptions, kindredSorceryModes, knightSpitefulDemisePayments, pterrorshadesOptions, thousandSonsChargeResponse } from '@techlab/protocol';
import { eternalRevenantOptions, hyperphasicRecallOptions, plagueMiasmaOptions, smearedWithFilthOptions, spitefulDemiseOptions, synergisticEmpowermentOptions } from '@techlab/protocol';
import { aspectShrineTokensRemaining, bondsmanStratagemPartners, chaosPackPartners, commandSupportTargets, isBondsmanStratagem, machineCultVengeanceOptions, overTheTopOfficers } from '@techlab/protocol';
import { embarkedReturnFireOptions, counteroffensiveOwner, dutyIsNeverDoneOptions, endFightMovePayments, endFightMoveRules } from '@techlab/protocol';
import { bileAugmentationNames, bileAugmentationOptions, delayedMutationOptions, divineInterventionOption, eyeOfTheGodsOptions, favouredChampionsStratagemOptions, outOfPhaseChargeOptions, screamingDescentTargets, shieldOfFaithOptions, spiderSpecimensTargets, sustainedByAgonyOptions } from '@techlab/protocol';
import { unitBelowHalfStrength } from '@techlab/protocol';
import { hagiomnifexModes, hagiomnifexOptions } from '@techlab/protocol';
import { naturalisedCamouflageOptions } from '@techlab/protocol';
import { orkDetachmentEnhancementOptions, orkEnhancement, tryDatButtonOption } from '@techlab/protocol';
import { daemonDetachmentAbilityOptions, deceptorEnhancementOptions, eyeOfOblivionTargets, forgeBlessingTargets, huronMotivationOptions, twistedDoctrineOption } from '@techlab/protocol';
import { closingObjectiveStratagemOptions, destroyedObjectiveStratagemOptions, objectiveStratagemNames, objectiveStratagemPayments, objectiveStratagemTargets, openingObjectiveStratagemOptions, type ObjectiveStratagem } from '@techlab/protocol';
import { activeFightOnDeath, automaticWeaponAbilities, engagedFightUnits, fightGeometryModels, fightOnDeathParticipants, fightOrder, hiddenBeyondDetection, sightGeometry, visibleToShooter } from '@techlab/protocol';
import { AttackArrows, type AttackPair } from './attack-arrows';
import { isRedoEvent, isRollbackEvent } from '@techlab/protocol';
import { PactPointBonuses } from './pact-point-bonuses';
import { chargeKillChance } from './charge-kill-chance';
import { adrenalSurgeTargets, attackBoostProfile, attackBoostStratagemNames, attackBoostWeaponModeLabels, canSelectHyperAdaptation, coteriePledgeOptions, rosterStratagemActive, rosterStratagemNames, rosterStratagemPayments, rosterStratagemTargets, unitInSynapseRange,
  attackDefenceProfile, attackDefenceStratagemNames, isReserveDenialStratagem, mortalDefenceStratagemNames, openingRosterStratagemOptions, recentAdvanceStratagemOptions, recentFallBackStratagemOptions,
  postShotStratagem, postShotStratagemPayments, type RosterStratagem } from '@techlab/protocol';
import { activePostShotEffects, aggressiveDisembarkationOptions, combatDisembarkOption, favouredKatahTargets, furyUnleashedPassengers, mantaDisembarkRequiresCombat, proximityChoiceDuringTransition, reactiveDisembarkOption, scoutReserveOption, scoutReservePlacementIssue, stratagemBlockedByBattleShock, superHeavyMobileOption, unitShotThisPhase } from '@techlab/protocol';
import { mechanisedAssaultEmbarkOptions, summonedSlaughterOptions, whollyNear } from '@techlab/protocol';
import { bondsmanOptions, canActAsFighter, canSelectFatedHero, canSelectVulkanObjective, commandHealingStratagemOptions, commandHealingToken, commandUnitHealingOption, counteroffensiveOptions, darkRitualOption, deathstrikeTargetOption, fatedHeroKeywords, fightEmpowermentOption, fightStanceOption, fightStrikeOption, inevitableDeathDestinationIssue, inevitableDeathOption, krootPackmatesOptions, leaderAdvanceReroll, lordOfTheStormOption, mekGunCrewTokens, phaseAttackAbilities, phaseAttackAbilityAvailable, phaseDefenceOption, plasmaWarheadOption, ramJetsSource, reverberatingSummonsOptions, smokescreenOptions, spiritLeechChoice, splitHorrorOption,
  kastelanProtocolOption, kastelanProtocols, manualDefenceOptions, martialHonourOption, momentShackleModes, momentShackleOption, righteousFuryOption, unitPsychicOptions, vengefulExhortationOption } from '@techlab/protocol';
import { battleFocusMovementOptions, battleFocusReactions, cabalRitualOptions, cabalRitualTargets, canOutflankIntoEnemyZone, canRerollBattleFocusReaction, combatDoctrines, deathApproachesIssue, eternityGateOrigin, eternityGatePlacementIssue, eternityGateTargets, hasModelRule, highKingOfFenrisTargets, masterOfShadowsTargets, reserveIngressRound, spiritMarkOptions, unitDoctrineOptions } from '@techlab/protocol';
import { drakolitheRemaining, hasUnspentReductusMine, isRiledUp, makariBannerTargets, proximityBattleline, proximityMoveIssues, proximityMoveRuleKey, proximityMoveRules, proximityPassengers,
  fallBackInterruptionStratagemPayments, hiddenAmongstTheDeadOptions, isFallBackInterruptionStratagem, reactiveMovementReserveAllowed, reactiveMovementStratagemPayments,
  reactiveMovementStratagems, rileMovementOptions, scoutDraftIssues, scoutRange, transportDisembarkBlocksCharge } from '@techlab/protocol';
import { canUnleashShadowInTheWarp, canUseInsaneBravery, commandBattleShockTest, cystTargets, eligibleCystModels, floatingDeathTargets, harbingerOfDespairTargets, mortalWoundTargets, neuralDisruptionTargets, neuroloidActive, neuroloidTargets, parasiticInfectionOption, parasiticInfectionPlacementIssue, ripperSwarmTokens, seedSporeMinesIssue, seedSporeMinesModels, sporeMinePlacementIssue, sporeMineTokens, trappedPassengerUnits, emergencyCircularLanding, emergencyDisembarkPlacementIssue } from '@techlab/protocol';
import { canRerollAdvance, sacredBannerReroll, selectedShootingUnit, shootingSelectionOption, unitHasNoAttackWeapons } from '@techlab/protocol';
import { choiceSamplesOptions, destructionRevivalWounds, nartheciumOptions, nartheciumVariant, neocapacitorTargets, reanimationTargets, repairOptions, resurrectionOrbLoadout, resurrectionOrbTargets, revivalPlacementIssue, tearsOfIshaOptions, willOfIronPlacementIssue } from '@techlab/protocol';
import { airRaidOptions, beastscentOption, canSelectArchonsWill, canSelectFulgrimMode, canSelectRaiderMode, closeDeepStrikeRegionIssue, closeDeepStrikeStopsCharge, crushingImpactOptions, datasheetRedeployTarget, embarkOptions, explosivesOptions, fallBackDraftIssues, fallBackFor, fallBackOptions, firingDeckSelections, fixedAdvance, fulgrimModeNames, goldenLightPayments, groundMineOptions, guardOrderOptions, paidCloseDeepStrikeStratagem, veilOfTimeOption,
  activePostShotChoice, advancedTransportDisembarkIssue, canEmpowerLitheCharge, canEmpowerPain, canEmpowerTalos, fleshcraftOptions, miracleOptions, movementCharacteristic, objectiveControlForState, overwatchBlocked, overwatchBlockOptions, painAdvanceRule, painChargeReroll, postShotImpactRules, raiderDisembarkDistance, raiderModes, raiderPassengerCount,
  adaptiveOptimisationActive, adaptiveOptimisationTargets, epicChallengeActive, epicChallengeTargets, reactiveEmbarkOptions, replenishingSwarmsTargets, reservePlacementDenial, reserveReturnOptions, retreatBelowTargets, shootingPowerOptions, simultaneousGroundMineOpening, stasisMovementOption, stratagemDiscounts, stratagemRefundLoadout, subterraneanArrivalEffect, subterraneanArrivalStratagems, subterraneanArrivalTargets,
  stratagemTargetAvailable, tauObserverSelection, tauObserverTargets, translocationShroud, whirlingAdvance, type CloseDeepStrikeRule, type GuardOrder } from '@techlab/protocol';
import { chargeDraftIssues, chargeLimit, chargePenaltyTotal, chargeTargetUnits, consolidationObjectives, counterchargeBaseCost, counterchargeIssue, counterchargeTargets, fightMoveDistance,
  declareChargeIssue, eligibleChargeTargets, movementDraftIssues, pileInAssessment, pileInTargets, piousFervourBonus, type CounterchargeMode } from '@techlab/protocol';
import { ThreatRange } from './threat-range';
import { LineOfSight } from './line-of-sight';
import { SingularPurpose } from './singular-purpose';
import { ChivalricOath, ChivalricTarget } from './chivalric-oath';
import { unitTitle } from './unit-title';
import { deploymentEdges, deploymentOrder } from './deployment-edges';
import { createPortal } from 'react-dom';
import { Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { secondaryAreas, SecondaryAreaOverlay, TemptingTargetOverlay, TerritoryControls, TerritoryOverlay,
  type SecondaryAreaSelection, type TerritorySelection } from './secondary-areas';
import { deathTrapOptions, objectiveMissionActions, surveilActions, vanguardOperationOptions } from '@techlab/protocol';
import { MissionObjectiveTokenOverlay, MissionObjectiveTokenToolbar } from './mission-objective-tokens';
import { punishmentTargetOptions, beaconDesignationOptions, cleanseOptions, plunderOptions, temptingTargetChoices, unitHasCurrentPositiveOC } from '@techlab/protocol';
import { ammoRuntsRule, attackAbilityKey, boardModelProfile, incoherentUnits, invalidMovementPositions, deploymentZoneIssue, disembarkDistance, disembarkIssues, fitsBattlefield, gridPositions,
  hasDeepStrike, hasInfiltrators, hasKeyword, infiltratorClearance, maximumCharge, nearestFootprintPoint, nearestFootprintSegment, overlapsAt, solidTerrainAt, transportArrival,
  touchesZone, withinChargeDistance, strategicReserveEdgePlacement, inheritedIngressPlacement } from '@techlab/protocol';
import { activeSpecialAdvance, advanceFor, advanceIssue, attackBoostChargeTargetIssue, availableOverwatchAbilities, boardMovementMode, brutalExampleCasualties, brutalExampleCasualtyLabel, canDeclareOverwatch, canOverrunFight, canRerollCharge, canScuttle, chargeFor, cpTurn, currentFightMovement, harpoonedChargeTargets, helbruteFrenzyOptions, movementCountercharge, movementPhaseKey, movementSpent, overwatchAbilityRules, overwatchHitThreshold, raidersDueChargeTargets, scuttlingMoveIssue, specialAdvanceOptions, unleashWrathOptions } from '@techlab/protocol';
import { canReadyMartialKatah, martialKatahOptions, sallyForthOptions } from '@techlab/protocol';
import { afterShootingMoves, canRerollBloodSurge, commanderModeOptions, counterstrategistOptions, cultChargeSupportTargets, freeChargeRerollRule, shootingReactionMoves,
  shootingReactionStratagem, shootingReactionStratagemPayments, snarlingProtectorOptions,
  surgeMoveTargets, treasonOfTzeentchTargets } from '@techlab/protocol';
import { blackRageStatus, chargeTargetsAfterRoll, commandModelRestorationOptions, demolitionChargeTargets, fightSupportOptions, flickerjumpOption, guardiansOfTheMachine, hasBloodyFury, huntedUnitOptions, lethalObsessionTarget, mayEnterReserveInFirstRound, mortarionReactionOptions,
  ctanPowerOption, ctanPowers, explodingHorrorsOptions, fieryConvictionOption, lionModeOption, lionModes, matriarchRelicOption, matriarchRelics, mephistonPowerOption, normalMoveCrossesEnemy, priorityTerrainOptions, psychicBarrierOption, psychicVeilOption, solitaireBlitzOption, supportTurretOption, surrogateHostsOptions, timedEnemyMarkOptions, unrestrictedModelMovement } from '@techlab/protocol';
import { assaultRampMode, assaultVehicleMode } from '@techlab/protocol';
import { assaultIngressCarrier, assaultIngressPassengers, battleTurnIndex, cultAmbushArrivalIssue, cultAmbushIngressMarkers, cultAmbushMarkerToken, cultAmbushPlacementIssue, cultInfiltrationIssue, cultInfiltrationOptions, cultIngressStratagemOptions, cultIngressStratagemPlacementIssue, findCultAmbushMarkerPlacement, miraculousSaviourOptions, miraculousSaviourPlacementIssue, rapidIngressOptions, summonTheCultPlacementIssue, summonTheCultSources } from '@techlab/protocol';
import { deffFromShadowsOptions, teleportHomerOptions, teleportHomerSetups, voxRelayBeaconPlacementIssue, voxRelayBeaconSetups } from '@techlab/protocol';
import { assimilationRegenerationOptions, assimilationRegenerationRules, bloodyVengeanceOptions, brazenIdolOptions, broodguardImpulseTargets, daemontideOptions, drawnToTheSlaughterOptions, endlessPursuitOptions, khorneIdolNames, masterManoeuvristOptions, vengeanceForTheMartyrOptions,
  activeDeadlyDemiseStratagem, ceramiteEntrenched, chargeMortalStratagemOptions, corrosiveVisceraAvailable, deadlyDemiseStratagemOptions, deadlyDemiseValue, detonatorActive, detonatorOptions, flyinHeadbuttOptions, hypersensoryAdaptationsOptions, hypersensoryScilliaTargets, imperativeDominanceTargets, irresistibleWillOptions,
  rangedLethalStratagemNames, rangedLethalStratagems, rangedLethalStratagemTargets, reserveExitStratagems,
  detachmentReserveExitRules, detachmentReserveExitOptions, canPairReserveExit, registeredReserveExitStratagemNames, registeredReserveExitTargets,
  reserveExitCard, type RegisteredReserveExitStratagem, type RangedLethalStratagem,
  seededBroodsTargets, smotheringShadowOptions, synapticGoadingOptions, synapticImperatives, tanglestrikeRoundsOptions, tunnelIngressOptions,
  tunnelIngressPlacementIssue, tunnelMarkerPlacementIssue, tunnelNetworkOptions, tunnelNetworkPlacementIssue, tyrannoformedTargets, unendingWavesTargets } from '@techlab/protocol';
import { eversorOverkillOption, fliesForMove, ignoresVerticalInMove, pulseJetOption, skyMoveFor, skyMoveOption } from '@techlab/protocol';
import { moveImpactRules } from '@techlab/protocol';
import { forcedFallBackRules } from '@techlab/protocol';
import { commandHealingOptions, phaseHealingOption } from '@techlab/protocol';
import { sekhetarSupportOptions, sorcerousInvigorationTargets, unravelledFatesTargets, warpmeldSacrificeOptions, warpSyphonTargets } from '@techlab/protocol';
import { wrathOfKhorneOptions } from '@techlab/protocol';
import { acquisitionObjectiveOptions, animusDamperOptions, canticThrallnetOptions, cyberneticaReactionSources, displacementClearance, distortionExpansionOptions, dreadfulFoeOptions, haloOverrideModes, haloOverrideOptions, omnissiahAutosermonSource, omnissiahBenedictionOptions, omnissiahBenedictions, radBombardmentOptions, starshatterCommandOptions, worthyFoeOptions } from '@techlab/protocol';
import { howlingOnslaughtOption, singularWillOption, vowedObjectiveOptions } from '@techlab/protocol';
import { canSelectTemplarVow, registeredReserveExitPayments, templarVows, untoDeathOption } from '@techlab/protocol';
import { manualAdeptOmnissiahOptions, targetAuguryOptions } from '@techlab/protocol';
import { chronoshardOption, combatDrugOptions, conductorOfTormentOption, crucibleOfMaledictionOption, eyeOfSpiteOption, labyrinthineCunningOption, sadisticFulcrumTargets } from '@techlab/protocol';
import { circleOfSanctuarySources, contractReplacementSource, guidingPresenceOptions, leechbitePlateOptions, murderousAgendaOptions, pathOfTheWarriorOption, seerCouncilTargetSources, spiritConclaveGuideOptions, spiritPsykerSources } from '@techlab/protocol';
import { lethalReprisalOptions, lethalSurgeOption } from '@techlab/protocol';
import { corsairArchraiderOptions, lucidEyeOptions } from '@techlab/protocol';
import { tauSupportOptions } from '@techlab/protocol';
import { moraleAbilityOptions } from '@techlab/protocol';
import { MovementGuides, type MovementGuide } from './movement-guides';
import { limitMovement } from './movement-limit';
import { AimRange, expandedOutline, expandedOutlinePoints, WeaponRanges } from './weapon-ranges';
import { ModelDice, SharedDice } from './model-dice';
import { FloatingDice } from './floating-dice';
import { TerrainMeasurements } from './terrain-measurements';
import { MatchJournal } from './match-journal';
import { TableDrawers } from './table-drawer';
import { ReserveTransfer } from './reserve-transfer';
import { unitActionMarkers } from './unit-action-markers';
import { formationPose, rotateAngle, type FormationMove } from './formation-pose';
import { daemonicPatronsUnit } from '@techlab/protocol';
import { DecisionError, DecisionPrompt, MapDecision } from './decision-prompt';
import { useGameError } from './game-errors';
import { atonementOptions, atonementVows, chapletOfSacrificeChoice, holyPietyBearers, manualOfSaintGriseldaOption, nexusImperativeOptions, righteousJudgementChoice, righteousPurposeOptions } from '@techlab/protocol';
import { armyFactionKeyword, detachmentNames, rosterFactionOptions } from '@techlab/protocol';
import { ArmySubtitle, playerLabel } from './player-label';
import { forceDisposition, rosterDispositions } from '@techlab/protocol';
import { baseDistance, enemyWithin, footprintPieces, isEmptyDedicatedTransport, objectiveAreas, retainedOnBattlefield, roster, routeLength, terrainBypassMode, translatePosition, traceTemporaryMovement, validateTerrain, type Command, type Layout, type ModelProfile, type Room, type Roster, type Seat, type Snapshot } from '@techlab/protocol';
import { watcherDamageOption } from '@techlab/protocol';

type Props = { packDispositions?: readonly string[]; strategy?: { mission?: string; select: (id: string) => void }; room: Room; me: Seat; connected: boolean; act: (action: Command['action']) => void;
  movementError?: { modelId: string; message: string };
  onPlanAttack?: (attacker: string, target: string, firingDeck?: boolean) => void;
  onPlanOverwatch?: (attacker: string, option: string) => void;
  attackDraft?: AttackPair[];
  coherenceRemoval?: { eligible: ReadonlySet<string>; marked: ReadonlySet<string>; onMark: (ids: string[]) => void; controls: ReactNode };
  templates?: TemplateToken[]; actOnTemplates?: (action: TemplateAction) => void;
  shareMovement?: (moves: MovementPreview['moves']) => void; remoteMovement?: MovementPreview;
  layouts?: Pick<Layout, 'id' | 'name' | 'missionPair' | 'variant'>[]; stagedSelection?: boolean;
  unitRequest?: { id: string; locate?: boolean }; onFocusUnit?: (id: string) => void; onToggleProfile?: (id: string) => void; referenceControls?: ReactNode; profileControls?: ReactNode;
  otherSettings?: ReactNode;
  undoLast?: { label: string; enabled: boolean; run: () => void };
  redoLast?: () => void;
  secondaryArea?: SecondaryAreaSelection; onClearSecondaryArea?: () => void;
  patronSelection?: string; onPatronSelection?: (unit?: string) => void };

export function ObjectiveStatus({ snapshot, me, act }: {
  snapshot: Snapshot; me?: Seat; act?: (action: Command['action']) => void;
}) {
  if (!snapshot.layout?.objectives.length) return null;
  return <div>
    <h3>Контроль целей</h3>
    {objectiveControlForState(snapshot, false).map((entry, index) => {
      const confirmed = snapshot.objectiveState?.[index];
      return <div key={index} className="objective-status">
        <p>{entry.name} · текущий OC {entry.oc[1]} : {entry.oc[2]} · {
          confirmed?.controller ? 'контроль — ' + playerLabel(confirmed.controller, me) : 'без подтверждённого контроля'
        }{confirmed?.secured ? ' · закреплена' : ''}{Object.values(snapshot.archonsWill ?? {}).includes(index) ? ' · Archon’s Will' : ''}</p>
        {confirmed?.override && <p>Поправка · {playerLabel(confirmed.override.actor, me)} · {
          confirmed.override.controller ? 'контроль — ' + playerLabel(confirmed.override.controller, me) : 'без контроля'
        } · {confirmed.override.reason}</p>}
        {act && snapshot.firstPlayer && !snapshot.finished && <details>
          <summary>Поправить контроль цели</summary>
          <form onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const reason = String(data.get('reason')).trim();
            const controller = data.get('controller');
            if (!reason) return;
            if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'secure') {
              act({ type: 'secureObjective', index, reason });
            } else act({ type: 'overrideObjective', index, reason, controller: controller === '1' ? 1 : controller === '2' ? 2 : null });
            event.currentTarget.reset();
          }}>
            <label>Контроль <select name="controller"><option value="">Без контроля</option><option value="1">{playerLabel(1, me)}</option>
              <option value="2">{playerLabel(2, me)}</option></select></label>
            <label>Основание <input name="reason" required maxLength={200} /></label>
            <button>Предложить поправку</button>
            {confirmed?.controller === me && !confirmed?.secured && <button value="secure">Закрепить цель</button>}
          </form>
        </details>}
      </div>;
    })}
  </div>;
}

type BoardPoint = { x: number; y: number; z?: number };
type BoardModels = NonNullable<Snapshot['models']>;
const rotationStep = 3;

type ModelAuras = Record<string, number>;

type RadialAction = { section?: 'tools'; label: string; run: () => void; pressed?: boolean; disabled?: boolean; title?: string };

const noTemplates: TemplateToken[] = [];
const boardZoomMin = 100;
const boardZoomMax = 500;
const boardZoomStep = 25;

type AegisSection = Extract<Command['action'], { type: 'deployAegis' }>['sections'][number];

function AegisSectionsEditor({ model, connected, act }: {
  model: NonNullable<Snapshot['models']>[number]; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [sections, setSections] = useState<AegisSection[]>(() => model.parts?.map(part => ({ ...part,
    position: { x: (model.position?.x ?? 0) + part.x, y: (model.position?.y ?? 0) + part.y },
  })) ?? [{ kind: 'platform', position: model.position ?? { x: 15, y: 25 }, angle: 0, width: model.width, length: model.length }]);
  const kinds: Record<AegisSection['kind'], string> = { platform: 'Платформа', shield: 'Щит', brokenShield: 'Повреждённый щит', end: 'Концевая секция' };
  function update(index: number, changes: Partial<AegisSection>) {
    setSections(current => current.map((section, key) => key === index ? { ...section, ...changes } : section));
  }
  return <form className="aegis-sections" onSubmit={event => {
    event.preventDefault();
    act({ type: 'deployAegis', id: model.id, sections });
  }}>
    <strong>Aegis Defence Line</strong>
    <p>Укажите размеры и координаты секций по порядку от одного края линии до другого.</p>
    {sections.map((section, index) => <fieldset key={index}>
      <legend>Секция {index + 1}</legend>
      <label>Тип<select value={section.kind} onChange={event => update(index, { kind: event.target.value as AegisSection['kind'] })}>
        {Object.entries(kinds).map(([kind, label]) => <option value={kind} key={kind}>{label}</option>)}
      </select></label>
      {(['x', 'y'] as const).map(key => <label key={key}>{key.toUpperCase()}, ″
        <input type="number" min={0} max={key === 'x' ? 60 : 44} step="any" required value={section.position[key]}
          onChange={event => update(index, { position: { ...section.position, [key]: Number(event.target.value) } })} />
      </label>)}
      {(['width', 'length', 'angle'] as const).map(key => <label key={key}>{key === 'width' ? 'Ширина, мм' : key === 'length' ? 'Глубина, мм' : 'Угол, °'}
        <input type="number" min={key === 'angle' ? 0 : 1} max={key === 'angle' ? 360 : 1000} step="any" required value={section[key]}
          onChange={event => update(index, { [key]: Number(event.target.value) })} />
      </label>)}
      <label>Высота для видимости, мм
        <input type="number" min={1} max={1000} step="any" value={section.height ?? ''}
          onChange={event => update(index, { height: event.target.value ? Number(event.target.value) : undefined })} />
      </label>
      <button type="button" disabled={sections.length < 2} onClick={() => setSections(current => current.filter((_, key) => key !== index))}>Удалить секцию</button>
    </fieldset>)}
    <div className="actions">
      <button type="button" disabled={sections.length >= 10} onClick={() => setSections(current => {
        const last = current[current.length - 1];
        const radians = last.angle * Math.PI / 180;
        return [...current, { ...last, kind: 'shield', position: { x: last.position.x + Math.cos(radians) * last.width / 25.4,
          y: last.position.y + Math.sin(radians) * last.width / 25.4 } }];
      })}>Добавить щит</button>
      <button disabled={!connected}>Установить секции</button>
    </div>
  </form>;
}

function AimLabel({ board, start, end, visible, children }: {
  board: HTMLElement; start: BoardPoint; end: BoardPoint; visible: boolean; children: ReactNode;
}) {
  const tip = useRef<HTMLDivElement>(null);
  const column = board.closest<HTMLElement>('.board-column');
  useLayoutEffect(() => {
    const node = tip.current;
    if (!node || !column) return;
    const scroll = board.closest('.board-scroll') ?? board;
    function position() {
      if (!node || !column) return;
      const frame = board.getBoundingClientRect();
      const clip = scroll.getBoundingClientRect();
      const parent = column.getBoundingClientRect();
      const { width, height } = node.getBoundingClientRect();
      const left = Math.max(0, clip.left, frame.left) + 4;
      const top = Math.max(0, clip.top, frame.top) + 4;
      const right = Math.min(innerWidth, clip.right, frame.right) - width - 4;
      const bottom = Math.min(innerHeight, clip.bottom, frame.bottom) - height - 4;
      const obstacles = Array.from(board.querySelectorAll('.model-token, .objective-marker, .unit-action-markers'),
        el => el.getBoundingClientRect()).filter(rect => rect.width && rect.height).sort((a, b) => a.left - b.left);
      const mx = frame.left + (start.x + end.x) * frame.width / 120 - width / 2;
      const my = frame.top + (start.y + end.y) * frame.height / 88 - height / 2;
      const dx = (end.x - start.x) * frame.width / 60;
      const dy = (end.y - start.y) * frame.height / 44;
      let best: { x: number; y: number; score: number } | undefined;
      // At each possible top edge, find the free horizontal spans between tokens.
      const rows = [top, bottom, my - height / 2 - 8, my + height / 2 + 8, my];
      for (const rect of obstacles) rows.push(rect.bottom + 4, rect.top - height - 4);
      for (const y of new Set(rows)) {
        if (y < top || y > bottom || right < left || best && Math.abs(y - my) >= best.score) continue;
        let x = left;
        const consider = (limit: number) => {
          if (limit < x) return;
          const clearance = Math.abs(dx) * (height / 2 + 3) + Math.abs(dy) * (width / 2 + 3);
          const rate = dx * (y - my);
          const test = (px: number) => {
            if (px < x || px > limit) return;
            const crosses = Math.abs(rate - dy * (px - mx)) <= clearance;
            const score = Math.hypot(px - mx, y - my) + (crosses ? 80 : 0);
            if (!best || score < best.score) best = { x: px, y, score };
          };
          test(Math.max(x, Math.min(mx, limit)));
          if (dy) {
            test(mx + (rate + clearance + 1) / dy);
            test(mx + (rate - clearance - 1) / dy);
          }
        };
        for (const rect of obstacles) {
          if (rect.bottom + 4 <= y || rect.top - 4 >= y + height) continue;
          consider(Math.min(right, rect.left - width - 4));
          x = Math.max(x, rect.right + 4);
          if (x > right) break;
        }
        consider(right);
      }
      node.style.position = best ? 'absolute' : 'static';
      node.style.left = best ? best.x - parent.left + 'px' : '';
      node.style.top = best ? best.y - parent.top + 'px' : '';
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(board);
    observer.observe(node);
    window.addEventListener('scroll', position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', position, true);
    };
  }, [board, column, start, end]);
  return column && createPortal(<div ref={tip} className="strategy-aim" role="status"
    data-visible={visible}>{children}</div>, column);
}

function ModelHoverName({ anchor, name, status }: { anchor: HTMLElement; name: string; status?: string }) {
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = tip.current!;
    function position() {
      const box = anchor.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const w = node.offsetWidth, h = node.offsetHeight, gap = 6;
      const x = box.left + (box.width - w) / 2, y = box.top + (box.height - h) / 2;
      const above = box.top - h - gap, below = box.bottom + gap;
      const left = box.left - w - gap, right = box.right + gap;
      const candidates = [[x, above], [x, below], [right, y], [left, y],
        [right, above], [left, above], [right, below], [left, below]];
      const board = anchor.closest('.battlefield');
      const obstacles = Array.from(board?.querySelectorAll('.model-token, .objective-marker, .unit-action-markers') ?? [],
        item => item.getBoundingClientRect());
      for (const [cx, cy] of candidates) {
        const px = Math.max(gap, Math.min(cx, width - w - gap));
        const py = Math.max(gap, Math.min(cy, height - h - gap));
        if (obstacles.some(rect => rect.left < px + w && rect.right > px && rect.top < py + h && rect.bottom > py)) continue;
        node.style.left = px + 'px';
        node.style.top = py + 'px';
        node.style.visibility = 'visible';
        return;
      }
      // The full name remains in the readout below the board.
      node.style.visibility = 'hidden';
    }
    position();
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [anchor, name, status]);
  return createPortal(<span ref={tip} className="model-hover-name" role="tooltip">{name}{status && <small> · {status}</small>}</span>, document.body);
}

export function Board({ models = [], templates = noTemplates, onPasteTemplates, onDeleteModels, layout, level, selected, inspected, waypoints, onSelect, onToggleProfile, onPlace, pointPlacement, dragOwner, arrivalDraft, destination, onDrop, onAttackDrop, attackOwner, onTrayDrop, draftMoves, zoom = 100,
  marked, onMark, onRotate, onRotateTemplate, placementPreview, disembarkGuide, movementAngle, movementGuide, movementGuideForDrag, placementDock, markOwner, weaponRanges, chargeGuide, snapshot,
  rotationGroup, followPivot, deploymentIssue, rosterHover, strategyView, radial, onZoom, auras, onEscape, threatIds, sight,
  chargeTargets, selectedChargeTargets, chargeNotice, chargeMoveUnit, chargeControls, chargeDock, chargeDraft,
  onMovementPreview, remoteMoves, chargeIssues, movementError, legalPilePositions, fightReadyModels, readiness, showFightIssues, showChargeRoute, missionOverlay, coherenceRemoval, woundAllocation, attackDraft,
  placeOnSelectedToken, engagementGuide, showLastSight, viewer, hud = 'tactics', painted, limitDrag, previewFormation }: {
  viewer?: Seat;
  hud?: HudPreset;
  painted?: boolean;
  placeOnSelectedToken?: boolean;
  showLastSight?: boolean;
  engagementGuide?: { owner: Seat; mode: 'movement' | 'combat' };
  missionOverlay?: ReactNode;
  attackDraft?: AttackPair[];
  coherenceRemoval?: Pick<NonNullable<Props['coherenceRemoval']>, 'eligible' | 'marked'>;
  woundAllocation?: { eligible: ReadonlySet<string>; resolved: ReadonlySet<string>; select: (id: string) => void };
  rosterHover?: string; strategyView?: boolean;
  radial?: { id: string; actions: RadialAction[]; unavailable?: string; dock?: HTMLDivElement | null };
  auras?: ModelAuras;
  templates?: TemplateToken[];
  onDeleteModels?: (hoveredId?: string) => boolean;
  onPasteTemplates?: (entries: Extract<TemplateAction, { type: 'paste' }>['entries']) => void;
  threatIds?: string[];
  sight?: { id: string; roomCode: string };
  onEscape?: (clearAnnotations: boolean) => void;
  chargeTargets?: ReadonlySet<string>;
  selectedChargeTargets?: ReadonlySet<string>;
  chargeNotice?: string;
  chargeMoveUnit?: string;
  chargeControls?: ReactNode;
  chargeDock?: HTMLDivElement | null;
  chargeDraft?: Record<string, FormationMove>;
  showChargeRoute?: boolean;
  onMovementPreview?: (moves: MovementPreview['moves']) => void;
  remoteMoves?: MovementPreview['moves'];
  chargeIssues?: ReadonlyMap<string, string[]>;
  movementError?: Props['movementError'];
  legalPilePositions?: ReadonlySet<string>;
  fightReadyModels?: ReadonlySet<string>;
  readiness?: ReadonlyMap<string, string>;
  showFightIssues?: boolean;
  models?: Snapshot['models']; selected?: string; onSelect?: (id: string) => void;
  snapshot?: Snapshot;
  inspected?: string;
  onToggleProfile?: (id: string) => void;
  layout?: Layout; level?: number; waypoints?: BoardPoint[];
  onPlace?: (position: BoardPoint) => void;
  pointPlacement?: boolean;
  dragOwner?: Seat; arrivalDraft?: Record<string, FormationMove>; destination?: BoardPoint;
  onDrop?: (id: string, position: BoardPoint, degrees: number) => void;
  attackOwner?: Seat;
  onAttackDrop?: (attacker: string, target: string) => void;
  onTrayDrop?: (id: string, position: BoardPoint, wholeUnit?: boolean) => void;
  draftMoves?: Record<string, FormationMove>;
  zoom?: number;
  onZoom?: Dispatch<SetStateAction<number>>;
  marked?: string[];
  onMark?: (ids: string[], add: boolean, toggle?: boolean) => void;
  onRotate?: (id: string, degrees: number, held?: BoardPoint) => void;
  onRotateTemplate?: (id: string, degrees: number) => void;
  rotationGroup?: BoardModels;
  followPivot?: string;
  placementDock?: HTMLDivElement | null;
  placementPreview?: { models: NonNullable<Snapshot['models']>; angle: number; modelsPerRow?: number };
  deploymentIssue?: (moves: FormationMove[], grid?: boolean) => string | undefined;
  disembarkGuide?: { carrier: BoardModels[number]; distance: number; issue: (position: BoardPoint) => string | undefined };
  movementAngle?: number;
  movementGuide?: MovementGuide;
  movementGuideForDrag?: (model: BoardModels[number]) => MovementGuide;
  limitDrag?: (id: string, position: BoardPoint, degrees: number) => BoardPoint;
  previewFormation?: (id: string, position: BoardPoint, degrees: number) => FormationMove[] | undefined;
  markOwner?: Seat;
  weaponRanges?: { snapshot: Snapshot; models: NonNullable<Snapshot['models']>; roomCode: string };
  chargeGuide?: { models: BoardModels; unitMembers: BoardModels; owner: Seat };
}) {
  const field = useRef<HTMLDivElement>(null);
  const zoomAnchor = useRef<{ x: number; y: number; fractionX: number; fractionY: number }>(undefined);
  const lastZoom = useRef<{ anchor: NonNullable<typeof zoomAnchor.current>; zoom: number; left: number; top: number }>(undefined);
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    zoomAnchor.current = undefined;
    const board = field.current;
    const viewport = board?.closest('.board-scroll');
    if (!anchor || !board || !viewport) return;
    const rect = board.getBoundingClientRect();
    viewport.scrollLeft = Math.round(viewport.scrollLeft + rect.left + anchor.fractionX * rect.width - anchor.x);
    viewport.scrollTop = Math.round(viewport.scrollTop + rect.top + anchor.fractionY * rect.height - anchor.y);
    lastZoom.current = { anchor, zoom, left: viewport.scrollLeft, top: viewport.scrollTop };
  }, [zoom]);

  useEffect(() => {
    const board = field.current;
    if (!board || !onZoom) return;
    function zoomWithWheel(event: WheelEvent) {
      if (!event.ctrlKey || !event.deltaY || !board) return;
      event.preventDefault();
      const step = -Math.sign(event.deltaY) * boardZoomStep;
      if ((zoom <= boardZoomMin && step < 0) || (zoom >= boardZoomMax && step > 0)) return;
      const rect = board.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const previous = lastZoom.current;
      const viewport = board.closest('.board-scroll');
      const sameAnchor = previous?.zoom === zoom && previous.anchor.x === event.clientX && previous.anchor.y === event.clientY &&
        previous.left === viewport?.scrollLeft && previous.top === viewport?.scrollTop;
      zoomAnchor.current = sameAnchor ? previous.anchor : { x: event.clientX, y: event.clientY,
        fractionX: (event.clientX - rect.left) / rect.width,
        fractionY: (event.clientY - rect.top) / rect.height };
      onZoom?.(current => Math.max(boardZoomMin, Math.min(boardZoomMax, current + step)));
    }
    board.addEventListener('wheel', zoomWithWheel, { passive: false });
    return () => board.removeEventListener('wheel', zoomWithWheel);
  }, [zoom, onZoom]);
  const gesture = useRef<{ id: string; startX: number; startY: number; x: number; y: number; degrees: number; moved: boolean; attack?: boolean } | null>(null);
  const [attackLine, setAttackLine] = useState<{ start: BoardPoint; end: BoardPoint; source: string; target?: string }>();
  function attackTargetAt(x: number, y: number, owner: Seat) {
    const id = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-board-model]')?.dataset.boardModel;
    if (!id || id.startsWith('template-')) return;
    return models.find(candidate => candidate.id === id && candidate.owner !== owner && candidate.wounds > 0 && candidate.position);
  }
  const sourceId = attackLine?.source;
  const targetId = attackLine?.target;
  const aim = useMemo(() => {
    if (!strategyView || !targetId || !snapshot || snapshot.phase !== 2) return;
    const source = models.find(m => m.id === sourceId);
    const target = models.find(m => m.id === targetId);
    if (!source?.position || !target?.position) return;
    return { ...nearestFootprintSegment(source, source.position, target, target.position),
      source, target, distance: baseDistance(source, target), visible: visibleToShooter(snapshot, source, target) };
  }, [strategyView, sourceId, targetId, models, snapshot]);
  const [holdingToken, setHoldingToken] = useState(false);
  const [draggingToken, setDraggingToken] = useState(false);
  const pointer = useRef<{ x: number; y: number }>(undefined);
  const remoteById = useMemo(() => new Map(remoteMoves?.map(move => [move.id, move])), [remoteMoves]);
  const shownModels = useMemo(() => {
    const displayed = !remoteById.size ? models : models.map(model => {
      const move = remoteById.get(model.id);
      return move && model.wounds > 0 ? { ...model, position: move.position, angle: move.angle ?? model.angle } : model;
    });
    return templates.length ? [...displayed, ...templates] : displayed;
  }, [models, templates, remoteById]);
  const boardModels = useRef(shownModels);
  boardModels.current = shownModels;
  const clipboard = useRef<Extract<TemplateAction, { type: 'paste' }>['entries']>(undefined);
  const clipboardContext = useRef({ marked, selected, inspected, level, templates, onPasteTemplates });
  clipboardContext.current = { marked, selected, inspected, level, templates, onPasteTemplates };
  const tabGesture = useRef<{ start: BoardPoint; line?: { start: BoardPoint; end: BoardPoint }; model?: BoardModels[number]; cursor: { x: number; y: number }; timer: number; measuring: boolean }>(undefined);
  const [tabRuler, setTabRuler] = useState<{ start: BoardPoint; end: BoardPoint }>();
  const [mapLines, setMapLines] = useState<{ start: BoardPoint; end: BoardPoint }[]>([]);
  const drawnLines = tabRuler ? [...mapLines, tabRuler] : mapLines;
  const [mapDots, setMapDots] = useState<BoardPoint[]>([]);
  const deleteHandler = useRef(onDeleteModels);
  deleteHandler.current = onDeleteModels;
  const escapeHandler = useRef(onEscape);
  escapeHandler.current = onEscape;
  useEffect(() => {
    function cancelTab() {
      window.clearTimeout(tabGesture.current?.timer);
      tabGesture.current = undefined;
      setTabRuler(undefined);
    }
    let lastEscape: number | undefined;
    function keydown(event: KeyboardEvent) {
      const target = event.target;
      if (event.key === 'Delete' && !event.repeat && !event.defaultPrevented && !event.ctrlKey && !event.altKey && !event.metaKey &&
          !document.querySelector('dialog:modal') &&
          !(target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select')))) {
        const cursor = pointer.current;
        const element = cursor && document.elementFromPoint(cursor.x, cursor.y);
        const hoveredId = element && field.current?.contains(element)
          ? element.closest('[data-board-model]')?.getAttribute('data-board-model') ?? undefined : undefined;
        if (deleteHandler.current?.(hoveredId)) event.preventDefault();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.repeat &&
          (event.code === 'KeyC' || event.code === 'KeyV') &&
          !(target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, dialog'))) &&
          !document.getSelection()?.toString()) {
        const ctx = clipboardContext.current;
        if (!ctx.onPasteTemplates) return;
        if (event.code === 'KeyC') {
          const ids = ctx.marked?.length ? ctx.marked : [ctx.inspected ?? ctx.selected];
          const entries = boardModels.current.flatMap(model => model.position && ids.includes(model.id)
            ? [{ source: ctx.templates.find(token => token.id === model.id)?.source ?? model.id,
              position: model.position, angle: model.angle }] : []);
          if (!entries.length) return;
          event.preventDefault();
          clipboard.current = entries.slice(0, 150);
        } else if (clipboard.current && field.current) {
          event.preventDefault();
          const rect = field.current.getBoundingClientRect();
          const cursor = pointer.current;
          const x = cursor ? (cursor.x - rect.left) / rect.width * 60 : 30;
          const y = cursor ? (cursor.y - rect.top) / rect.height * 44 : 22;
          const anchor = clipboard.current[0].position;
          ctx.onPasteTemplates(clipboard.current.map(entry => ({ ...entry,
            position: { x: x + entry.position.x - anchor.x, y: y + entry.position.y - anchor.y,
              z: (ctx.level ?? 0) + (entry.position.z ?? 0) - (anchor.z ?? 0) } })));
        }
        return;
      }
      if (event.key === 'Escape') {
        if (event.repeat || event.defaultPrevented || document.querySelector('dialog:modal, .table-drawer:not([hidden])')) {
          lastEscape = undefined;
          return;
        }
        const now = performance.now();
        const clear = lastEscape !== undefined && now - lastEscape <= 350;
        lastEscape = clear ? undefined : now;
        cancelTab();
        gesture.current = null;
        setHoldingToken(false);
        setDraggingToken(false);
        setPreview(undefined);
        setAttackLine(undefined);
        if (clear) {
          setMapDots([]);
          setMapLines([]);
        }
        escapeHandler.current?.(clear);
        return;
      }
      if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (tabGesture.current) { event.preventDefault(); return; }
      const board = field.current;
      const cursor = pointer.current;
      const hoveredElement = cursor && document.elementFromPoint(cursor.x, cursor.y);
      if (event.repeat || !board || !cursor || gesture.current ||
        (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], dialog'))) ||
        !hoveredElement || !board.contains(hoveredElement)) return;
      const rect = board.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      event.preventDefault();
      const start = { x: (cursor.x - rect.left) / rect.width * 60, y: (cursor.y - rect.top) / rect.height * 44 };
      const timer = window.setTimeout(() => {
        const held = tabGesture.current;
        if (!held || held.measuring) return;
        held.measuring = true;
        setTabRuler({ start, end: start });
      }, 240);
      const id = hoveredElement.closest('[data-board-model]')?.getAttribute('data-board-model');
      const model = id ? boardModels.current.find(entry => entry.id === id) : undefined;
      tabGesture.current = { start, model, cursor, timer, measuring: false };
    }
    function keyup(event: KeyboardEvent) {
      const held = tabGesture.current;
      if (event.key !== 'Tab' || !held) return;
      event.preventDefault();
      const { start, line } = held;
      if (!held.measuring) setMapDots(previous => [...previous, start]);
      else if (line && (line.start.x !== line.end.x || line.start.y !== line.end.y)) {
        setMapLines(previous => [...previous, line]);
      }
      cancelTab();
    }
    function move(event: PointerEvent) {
      const held = tabGesture.current;
      const board = field.current;
      if (!held || !board) return;
      if (!held.measuring && Math.hypot(event.clientX - held.cursor.x, event.clientY - held.cursor.y) < 5) return;
      held.measuring = true;
      const rect = board.getBoundingClientRect();
      const end = {
        x: Math.max(0, Math.min(60, (event.clientX - rect.left) / rect.width * 60)),
        y: Math.max(0, Math.min(44, (event.clientY - rect.top) / rect.height * 44)),
      };
      const id = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-board-model]')?.getAttribute('data-board-model');
      const target = id ? boardModels.current.find(model => model.id === id) : undefined;
      const model = held.model;
      held.line = model?.position && target?.position
        ? nearestFootprintSegment(model, model.position, target, target.position)
        : { start: model?.position ? nearestFootprintPoint(model, model.position, end) : held.start, end };
      setTabRuler(held.line);
    }
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('pointermove', move);
    window.addEventListener('blur', cancelTab);
    return () => {
      window.clearTimeout(tabGesture.current?.timer);
      tabGesture.current = undefined;
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('blur', cancelTab);
    };
  }, []);

  const dragFrame = useRef<number>(undefined);
  const ignoreClick = useRef(false);
  const [preview, setPreview] = useState<{ id: string; position: BoardPoint; degrees: number }>();
  const [placementPoint, setPlacementPoint] = useState<BoardPoint>();
  const hovered = useRef<string>(undefined);
  const [hoverAnchor, setHoverAnchor] = useState<HTMLElement>();
  const [namedModel, setNamedModel] = useState<string>();
  const hoverModel = strategyView && namedModel && namedModel === hovered.current
    ? models.find(model => model.id === namedModel && model.wounds > 0 && model.position &&
      (level === undefined || (model.position.z ?? 0) === level)) : undefined;
  // A hover-only note would resize the page and move the token away from the pointer.
  const nameplateId = strategyView && hoverModel && !chargeGuide && !chargeIssues?.has(hoverModel.id)
    ? inspected ?? selected : namedModel ?? (strategyView ? inspected ?? selected : undefined);
  const nameplate = models.find(model => model.id === nameplateId && model.wounds > 0 &&
    model.position && (level === undefined || (model.position.z ?? 0) === level));
  const nameplatePassengers = snapshot && nameplate ? proximityPassengers(snapshot, nameplate.owner, nameplate.id)
    .flatMap(unit => {
      const index = Number(unit.split('-')[1]);
      const name = snapshot.armies?.[nameplate.owner]?.[index]?.name ??
        snapshot.models?.find(model => model.id.startsWith(unit + '-'))?.unit;
      return name ? [name] : [];
    }) : [];
  const invalidPositions = useMemo(() => snapshot ? invalidMovementPositions(snapshot) : [], [snapshot]);
  const sightModels = useMemo(() => snapshot?.fightOnDeath?.length || snapshot?.retainedFighters ? models.map(model =>
    model.wounds <= 0 && retainedOnBattlefield(snapshot, model) ? { ...model, wounds: 1 } : model) : models, [models, snapshot]);
  const brokenCoherence = useMemo(() => snapshot?.firstPlayer && snapshot.phase === 1
    ? incoherentUnits(snapshot.models ?? []).flat() : [], [snapshot]);
  const unitBorders = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const model of models) {
      const unit = model.id.split('-').slice(0, 2).join('-');
      sizes.set(unit, (sizes.get(unit) ?? 0) + 1);
    }
    const units = [...sizes.keys()].filter(unit => sizes.get(unit)! > 1).sort();
    return new Map(units.map((unit, index) => [
      unit, `hsl(${(index * 137.508 + 265) % 360} 85% ${index % 2 === 0 ? 32 : 39}%)`,
    ]));
  }, [models]);
  const hoveredUnit = rosterHover ?? (hoverModel ?? nameplate)?.id.split('-').slice(0, 2).join('-');
  const highlightedUnit = hoveredUnit && (rosterHover || unitBorders.has(hoveredUnit)) ? hoveredUnit + '-' : undefined;
  const markers = useMemo(() => snapshot ? unitActionMarkers(snapshot, level) : [], [snapshot, level]);
  const markerLabels = useMemo(() => new Map(markers.map(marker =>
    [marker.id, marker.icons.map(icon => icon.label).join(' · ')])), [markers]);
  const actionLabels = (id: string) => holdingToken ? undefined : markerLabels.get(id.split('-').slice(0, 2).join('-'));
  const chargeTarget = nameplate && chargeGuide && nameplate.owner !== chargeGuide.owner ? nameplate : undefined;
  const chargeDistance = chargeTarget && chargeGuide
    ? Math.min(...chargeGuide.unitMembers.map(model => baseDistance(model, chargeTarget))) : undefined;
  const hoveredChargeUnit = chargeTarget?.id.split('-').slice(0, 2).join('-');
  const chargeKill = useMemo(() => snapshot && chargeGuide && hoveredChargeUnit && !holdingToken
    ? chargeKillChance(snapshot, chargeGuide.unitMembers, hoveredChargeUnit) : undefined,
  [snapshot, chargeGuide, hoveredChargeUnit, holdingToken]);
  const chargeEngaged = chargeTarget?.position && chargeGuide &&
    enemyWithin(chargeTarget, chargeTarget.position, chargeTarget.angle ?? 0, chargeGuide.unitMembers, 2, 5);
  const box = useRef<{ start: BoardPoint; x: number; y: number; id: number; add: boolean; active: boolean }>(undefined);
  const [rectangle, setRectangle] = useState<{ start: BoardPoint; end: BoardPoint }>();
  function boardPoint(clientX: number, clientY: number) {
    const bounds = field.current?.getBoundingClientRect();
    return bounds && { x: (clientX - bounds.left) / bounds.width * 60, y: (clientY - bounds.top) / bounds.height * 44, z: level };
  }
  function paintDrag() {
    if (dragFrame.current !== undefined) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = undefined;
      const held = gesture.current;
      const center = held && boardPoint(held.x, held.y);
      if (held && center) setPreview({ id: held.id, position: center, degrees: held.degrees });
    });
  }
  const rotation = useRef({ onRotate, onRotateTemplate, marked, selected, followPivot, boardPoint, paintDrag });
  rotation.current = { onRotate, onRotateTemplate, marked, selected, followPivot, boardPoint, paintDrag };
  useEffect(() => {
    let heldKey: 'KeyQ' | 'KeyE' | undefined;
    let nextStep = 0;
    let frame: number | undefined;
    let startedDragging = false;
    function turn(degrees: number) {
      const context = rotation.current;
      const held = gesture.current;
      if (held) {
        if (held.attack) return;
        if (!(held.id.startsWith('template-') ? context.onRotateTemplate : context.onRotate)) return;
        held.degrees += degrees;
        held.moved = true;
        ignoreClick.current = true;
        context.paintDrag();
        return;
      }
      const underPointer = hovered.current;
      const templateId = [underPointer, context.selected].find(id => id?.startsWith('template-'));
      if (templateId && context.onRotateTemplate) {
        context.onRotateTemplate(templateId, degrees);
        return;
      }
      const id = context.followPivot ?? (underPointer && context.marked?.includes(underPointer) ? underPointer : context.selected);
      if (!id) return;
      const point = pointer.current;
      context.onRotate?.(id, degrees, point && context.boardPoint(point.x, point.y));
    }
    function repeat(now: number) {
      if (!heldKey) return;
      if (startedDragging && !gesture.current) { stop(); return; }
      if (now >= nextStep) {
        turn(heldKey === 'KeyQ' ? -rotationStep : rotationStep);
        nextStep = now + 32;
      }
      frame = requestAnimationFrame(repeat);
    }
    function stop() {
      heldKey = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }
    const keydown = (event: KeyboardEvent) => {
      if ((!rotation.current.onRotate && !rotation.current.onRotateTemplate) || event.ctrlKey || event.altKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      if (event.code !== 'KeyQ' && event.code !== 'KeyE') return;
      event.preventDefault();
      if (event.repeat) return;
      stop();
      heldKey = event.code;
      startedDragging = !!gesture.current;
      turn(event.code === 'KeyQ' ? -rotationStep : rotationStep);
      nextStep = performance.now() + 160;
      frame = requestAnimationFrame(repeat);
    };
    const keyup = (event: KeyboardEvent) => { if (event.code === heldKey) stop(); };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      if (dragFrame.current !== undefined) cancelAnimationFrame(dragFrame.current);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', stop);
    };
  }, []);
  const polygon = (points: { x: number; y: number }[]) =>
    'polygon(' + points.map(({ x, y }) => x / 60 * 100 + '% ' + y / 44 * 100 + '%').join(',') + ')';
  const control = useMemo(() => objectiveControlForState({ ...snapshot, layout, models }, false), [layout, models, snapshot]);
  const occupants = new Set(control.flatMap(entry => entry.contributing));
  const hudStyle = hudPresets[hud];
  const attackRoles = useMemo(() => snapshot?.pending?.type === 'shot' ? attackHudUnits(snapshot.pending) : undefined, [snapshot?.pending]);
  const following = followPivot && placementPoint ? { id: followPivot, position: placementPoint, degrees: 0 } : undefined;
  const rawPose = preview ?? following;
  const cappedFormation = rawPose && previewFormation?.(rawPose.id, rawPose.position, rawPose.degrees);
  const pointerPose = rawPose && { ...rawPose, position: cappedFormation?.find(move => move.id === rawPose.id)?.position ??
    limitDrag?.(rawPose.id, rawPose.position, rawPose.degrees) ?? rawPose.position };
  const ghost = pointerPose ?? (destination && selected ? { id: selected, position: destination } : undefined);
  const dragged = shownModels.find(model => model.id === ghost?.id);
  const draggedTemplate = templates.find(token => token.id === dragged?.id);
  const movingGroup = draggedTemplate ? templates.filter(token => token.group === draggedTemplate.group) : rotationGroup;
  const liveFormation = cappedFormation ?? (pointerPose && dragged && movingGroup?.some(model => model.id === dragged.id) ?
    formationPose(movingGroup, dragged, pointerPose.position, pointerPose.degrees, chargeDraft ?? draftMoves) : undefined);
  const liveMoves = new Map(liveFormation?.map(move => [move.id, move]));
  const optionalGuideUnit = (inspected ?? selected) && hudUnit((inspected ?? selected)!);
  const focused = models.find(model => model.id === (inspected ?? selected) && model.position && model.wounds > 0 &&
    (level === undefined || (model.position.z ?? 0) === level));
  const trace = dragged?.position && ghost ?
    [dragged.position, ...(selected === dragged.id ? waypoints ?? [] : []), ghost.position] : [];
  const placementPositions = placementPoint && placementPreview && !gesture.current && !box.current
    ? gridPositions(placementPreview.models, { ...placementPoint, z: level }, placementPreview.modelsPerRow, placementPreview.angle) : [];
  const disembarkIssue = placementPositions.length ? disembarkGuide?.issue(placementPositions[0]) : undefined;
  const ghostAngle = dragged ? rotateAngle(draggedTemplate ? draggedTemplate.angle ?? 0 :
    chargeDraft?.[dragged.id]?.angle ?? draftMoves?.[dragged.id]?.angle ??
    (selected === dragged.id ? movementAngle : undefined) ?? dragged.angle ?? 0, preview?.degrees ?? 0) : 0;
  const sightModel = sight && !holdingToken && !preview &&
    shownModels.find(model => model.id === sight.id && model.position && model.wounds > 0);
  const sightPose = sightModel && (chargeDraft?.[sightModel.id] ?? draftMoves?.[sightModel.id]);
  const observer = sightModel && (sightPose ? { ...sightModel, ...sightPose } : sightModel);
  const sightSource = sightModel && (templates.find(token => token.id === sightModel.id)?.source ?? sightModel.id);
  const movementPreviewCallback = useRef(onMovementPreview);
  movementPreviewCallback.current = onMovementPreview;
  useEffect(() => {
    if (!onMovementPreview) return;
    const moves = new Map<string, FormationMove>();
    for (const draft of [arrivalDraft, draftMoves, chargeDraft]) {
      for (const move of Object.values(draft ?? {})) moves.set(move.id, move);
    }
    if (pointerPose && dragged && !draggedTemplate) {
      for (const move of liveFormation ?? [{ id: dragged.id, position: pointerPose.position, angle: ghostAngle }]) {
        moves.set(move.id, move);
      }
    }
    onMovementPreview([...moves.values()].flatMap(({ id, position, angle }) =>
      position.x >= 0 && position.x <= 60 && position.y >= 0 && position.y <= 44 ? [{ id, position, angle }] : []));
  });
  useEffect(() => () => movementPreviewCallback.current?.([]), []);
  const deploymentPreviewIssue = deploymentIssue && placementPositions.length && placementPreview
    ? deploymentIssue(placementPositions.map((position, index) =>
      ({ id: placementPreview.models[index].id, position, angle: placementPreview.angle })), placementPositions.length > 1)
    : undefined;
  const deploymentDraft = liveFormation ?? (ghost && dragged ? [{ id: dragged.id, position: ghost.position, angle: ghostAngle, waypoints }] :
    Object.values(draftMoves ?? {}));
  const deploymentDraftIssue = deploymentDraft.length ? deploymentIssue?.(deploymentDraft) : undefined;
  const placementWarning = disembarkIssue || deploymentPreviewIssue || deploymentDraftIssue;
  const holdingOwnModel = holdingToken && !!gesture.current && !gesture.current.attack &&
    !gesture.current.id.startsWith('template-');
  const engagementMode = engagementGuide?.mode === 'combat' || holdingOwnModel ? engagementGuide?.mode : undefined;
  const engagementOwner = engagementGuide?.owner;
  const auraShapes = useMemo(() => shownModels.flatMap(model => {
    const manual = auras?.[model.id];
    const automatic = engagementMode && engagementOwner !== model.owner && !model.id.startsWith('template-') &&
      model.position && model.wounds > 0 ? engagementMode : undefined;
    const distances = new Set([manual, automatic ? 2 : undefined]);
    return [...distances].flatMap(distance => {
      if (!distance) return [];
      const radius = distance + model.width / 50.8;
      const outline = model.shape === 'round' ? undefined : expandedOutlinePoints({ ...model, angle: 0 }, { x: 0, y: 0 }, distance);
      return [{ model, distance, radius, outline, points: outline?.map(({ x, y }) => x + ',' + y).join(' '),
        engagement: distance === 2 ? automatic : undefined, label: distance === manual }];
    });
  }), [auras, shownModels, engagementMode, engagementOwner]);
  const activeGuide = draggedTemplate ? undefined : movementGuide && pointerPose && movementGuide.entries.some(entry => entry.model.id === pointerPose.id)
    ? { ...movementGuide, anchorId: pointerPose.id, waypoints: pointerPose.id === movementGuide.anchorId ? movementGuide.waypoints : [],
      angle: ghostAngle } : preview && dragged && !draggedTemplate && movementGuideForDrag
        ? { ...movementGuideForDrag(dragged), angle: ghostAngle } : movementGuide;
  const guideCandidate = activeGuide && (pointerPose?.id === activeGuide.anchorId ? pointerPose.position : destination ??
    (!box.current && !draftMoves?.[activeGuide.anchorId] && placementPoint
      ? limitDrag?.(activeGuide.anchorId, placementPoint, 0) ?? placementPoint : undefined));
  const rejectedModel = movementError && shownModels.find(model => model.id === movementError.modelId && model.position);
  const radialModel = radial && !holdingToken && !preview && !following && !rectangle && shownModels.find(model =>
    model.id === radial.id && model.position && (model.wounds > 0 || snapshot && canActAsFighter(snapshot, model) ||
      snapshot?.officersAwaitingDemise?.includes(model.id)) &&
    (level === undefined || (model.position.z ?? 0) === level));
  const renderCommand = ({ label, run, pressed, disabled, title }: RadialAction, index: number) =>
    <button key={label + ':' + index} type="button" aria-pressed={pressed}
      disabled={disabled} title={disabled ? radial?.unavailable ?? title ?? 'Завершите текущее действие отряда' : title}
      onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); run(); }}>{label}</button>;
  const commands = radial && radialModel && radialModel.position && <div className={radial.dock ? 'strategy-commands' : 'unit-radial'} role="group"
      aria-label={'Действия · ' + radialModel.name}
      style={radial.dock ? undefined : { left: `clamp(var(--radial-half), ${radialModel.position.x / 60 * 100}%, 100% - var(--radial-half))`,
        top: `clamp(4rem, ${radialModel.position.y / 44 * 100}%, 100% - 4rem)` }}>
      {radial.dock ? (['phase', 'tools'] as const).map(section => {
        const actions = radial.actions.filter(action => (action.section ?? 'phase') === section);
        if (!actions.length) return null;
        const heading = { phase: 'Действия фазы', tools: 'Профиль и измерения' }[section];
        return <div key={section} className="strategy-action-group" data-section={section} role="group" aria-label={heading}>
          <small>{heading}</small>
          <div>{actions.map(renderCommand)}</div>
        </div>;
      }) : radial.actions.map(renderCommand)}
      {radial.dock && radial.actions.some(action => action.disabled) && radial.unavailable &&
        <small role="status">{radial.unavailable}</small>}
    </div>;
  return <div ref={field} className={'battlefield hud-' + hud + (painted ? ' board-painted' : '') + (onMark ? ' has-marquee' : '') + (draggingToken || rectangle ? ' is-dragging' : '')} style={{ width: zoom + '%' }} aria-label="Игровое поле"
    onPointerDown={event => {
      if (!onMark || event.button !== 0 || !event.isPrimary || gesture.current) return;
      const start = boardPoint(event.clientX, event.clientY);
      if (!start) return;
      ignoreClick.current = false;
      box.current = { start, x: event.clientX, y: event.clientY, id: event.pointerId, add: event.shiftKey, active: false };
    }} onPointerMove={event => {
      pointer.current = { x: event.clientX, y: event.clientY };
      if (gesture.current) return;
      const selection = box.current;
      if (!selection && !placementPreview && !movementGuide && !followPivot) return;
      const end = boardPoint(event.clientX, event.clientY);
      if (!end) return;
      if (selection?.id === event.pointerId && (event.buttons & 1)) {
        if (!selection.active) {
          if (Math.hypot(event.clientX - selection.x, event.clientY - selection.y) < 5) return;
          selection.active = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        setRectangle({ start: selection.start, end });
      } else setPlacementPoint(end);
    }} onPointerLeave={() => {
      pointer.current = undefined;
      setPlacementPoint(undefined);
      if (!box.current?.active) box.current = undefined;
    }} onPointerUp={event => {
      if (box.current?.id !== event.pointerId) return;
      const { start, add, active } = box.current;
      box.current = undefined;
      if (!active) return;
      setRectangle(undefined);
      ignoreClick.current = true;
      const end = boardPoint(event.clientX, event.clientY);
      if (!end) return;
      const inside = models.filter(model => {
        const position = draftMoves?.[model.id]?.position ?? model.position;
        return (markOwner === undefined || model.owner === markOwner) && model.wounds > 0 && position && (position.z ?? 0) === level &&
          position.x >= Math.min(start.x, end.x) && position.x <= Math.max(start.x, end.x) &&
          position.y >= Math.min(start.y, end.y) && position.y <= Math.max(start.y, end.y);
      });
      onMark?.(inside.map(model => model.id), add);
    }} onPointerCancel={() => { box.current = undefined; setRectangle(undefined); }}
    onDragOver={event => {
      const types = Array.from(event.dataTransfer.types);
      if (onTrayDrop && (types.includes('application/techlab-model') || types.includes('application/techlab-unit-deploy'))) {
        event.preventDefault();
        if (disembarkGuide) setPlacementPoint(boardPoint(event.clientX, event.clientY));
      }
    }} onDrop={event => {
      const wholeUnit = event.dataTransfer.getData('application/techlab-unit-deploy');
      const id = wholeUnit || event.dataTransfer.getData('application/techlab-model');
      if (!onTrayDrop || !id) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      onTrayDrop(id, { x: (event.clientX - bounds.left) / bounds.width * 60,
        y: (event.clientY - bounds.top) / bounds.height * 44, z: level }, !!wholeUnit);
    }} onClick={event => {
      if (ignoreClick.current) { ignoreClick.current = false; return; }
      if (event.detail > 1) return;
      const position = boardPoint(event.clientX, event.clientY);
      if (!position) return;
      if (deploymentIssue) setPlacementPoint(position);
      onPlace?.(position);
    }}>
    {missionOverlay}
    <MissionObjectiveTokenOverlay snapshot={snapshot} />
    {snapshot && <TemptingTargetOverlay snapshot={snapshot} />}
    {showChargeRoute && chargeDraft && <svg className="charge-draft-route" viewBox="0 0 60 44" aria-hidden="true">
      {Object.values(chargeDraft).map(move => {
        const origin = snapshot?.models?.find(model => model.id === move.id)?.position;
        if (!origin || level !== undefined && (move.position.z ?? 0) !== level) return null;
        const route = [origin, ...(move.waypoints ?? []), move.position];
        return <polyline key={move.id} data-invalid={chargeIssues?.has(move.id) || undefined}
          points={route.map(point => point.x + ',' + point.y).join(' ')} />;
      })}
    </svg>}
    {!!(mapDots.length || mapLines.length || templates.length || threatIds?.length || sight || auras || missionOverlay) && <>
      {mapDots.map((dot, index) => <span key={index} className="map-drawing-dot" aria-hidden="true"
        style={{ left: dot.x / 60 * 100 + '%', top: dot.y / 44 * 100 + '%' }} />)}
      <BoardNote order={1000}>
        <button type="button" className="map-clear-drawing"
          onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); setMapDots([]); setMapLines([]); onEscape?.(true); }}>Очистить отметки</button>
      </BoardNote>
    </>}
    {!!drawnLines.length && <div className="map-tab-ruler">
      <svg viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
        {drawnLines.map(({ start, end }, index) => <line key={index} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />)}
      </svg>
      {drawnLines.map(({ start, end }, index) => <span key={index} aria-label={'Линейка ' + (index + 1)} style={{
        left: 'clamp(1.6rem, ' + (start.x + end.x) / 120 * 100 + '%, 100% - 1.6rem)',
        top: 'clamp(.8rem, ' + (start.y + end.y) / 88 * 100 + '%, 100% - .8rem)',
      }}>{Math.hypot(end.x - start.x, end.y - start.y).toFixed(1)}″</span>)}
    </div>}
    {!!invalidPositions.length && <svg className="coherence-warnings" viewBox="0 0 60 44"
      preserveAspectRatio="none" role="img" aria-label="Недопустимые конечные позиции">
      {invalidPositions.map(({ model, issues }) => {
        const position = model.position;
        if (!position || (level !== undefined && (position.z ?? 0) !== level)) return null;
        return <polygon key={model.id} data-invalid-position={model.id}
          vectorEffect="non-scaling-stroke" points={expandedOutline(model, position, .25)}>
          <title>{issues.join(' · ')}</title>
        </polygon>;
      })}
    </svg>}
    {!!brokenCoherence.length && <svg className="coherence-warnings" viewBox="0 0 60 44"
      preserveAspectRatio="none" role="img" aria-label="Нарушена когеренция отрядов">
      {brokenCoherence.map(model => {
        const position = model.position;
        if (!position || (level !== undefined && (position.z ?? 0) !== level)) return null;
        return <polygon key={model.id} data-coherence-model={model.id}
          vectorEffect="non-scaling-stroke" points={expandedOutline(model, position, .25)} />;
      })}
    </svg>}
    {!!auraShapes.length && <svg className="model-auras" viewBox="0 0 60 44" preserveAspectRatio="none" aria-label="Ауры моделей">
      {auraShapes.map(({ model, distance, radius, outline, points, engagement, label: showLabel }) => {
        if (!hudStyle.fullAuras && !engagement && hudUnit(model.id) !== optionalGuideUnit) return null;
        const pose = liveMoves.get(model.id) ??
          (ghost?.id === model.id ? { position: ghost.position, angle: ghostAngle } : undefined) ??
          chargeDraft?.[model.id] ?? draftMoves?.[model.id] ?? model;
        const position = pose.position;
        if (!position || model.wounds <= 0 || (level !== undefined && (position.z ?? 0) !== level)) return null;
        const angle = pose.angle ?? model.angle ?? 0;
        const attrs = { 'data-aura-distance': distance, 'data-aura-model': model.id, 'data-engagement-guide': engagement,
          vectorEffect: 'non-scaling-stroke' as const };
        const radians = angle * Math.PI / 180;
        const cos = Math.cos(radians), sin = Math.sin(radians);
        const candidates = !showLabel ? [] : outline
          ? outline.map(({ x, y }) => ({ x: position.x + x * cos - y * sin, y: position.y + x * sin + y * cos }))
          : Array.from({ length: 16 }, (_, index) => {
            const direction = index * Math.PI / 8;
            return { x: position.x + radius * Math.cos(direction), y: position.y + radius * Math.sin(direction) };
          });
        const label = candidates.reduce<BoardPoint | undefined>((best, point) =>
          point.x >= 1.5 && point.x <= 58.5 && point.y >= 1 && point.y <= 43 && (!best || point.x > best.x)
            ? point : best, undefined);
        return <g key={model.id + ':' + distance}>
          {points
            ? <polygon {...attrs} points={points} transform={`translate(${position.x} ${position.y}) rotate(${angle})`} />
            : <circle {...attrs} cx={position.x} cy={position.y} r={radius} />}
          {label && <text className="aura-distance-label" x={label.x} y={label.y} textAnchor="middle"
            dominantBaseline="central">{distance}″</text>}
        </g>;
      })}
    </svg>}
    {!!threatIds?.length && snapshot && <ThreatRange snapshot={snapshot} templates={templates}
      ids={hudStyle.fullRanges ? threatIds : threatIds.filter(id => hudUnit(id) === optionalGuideUnit)}
      level={level ?? 0} />}
    {observer && sightSource && <LineOfSight key={observer.id} observer={observer} originalId={sightSource} models={sightModels} layout={layout}
      level={level ?? 0} hovered={namedModel} />}
    {observer && sightSource && sight && snapshot ? <WeaponRanges snapshot={snapshot}
      models={[{ ...observer, id: sightSource }]} level={level ?? 0} roomCode={sight.roomCode} /> :
      weaponRanges && <WeaponRanges {...weaponRanges} level={level ?? 0} />}
    {chargeGuide && <div className="weapon-range-overlay" aria-label="Максимальная дальность чарджа">
      <svg className="weapon-range-map" viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
        {chargeGuide.models.map(model => {
          if (!model.position) return null;
          const height = Math.abs((model.position.z ?? 0) - (level ?? 0));
          if (height > maximumCharge) return null;
          const horizontal = Math.sqrt(maximumCharge ** 2 - height ** 2);
          const attributes = { className: 'charge-range-ring', vectorEffect: 'non-scaling-stroke', 'data-charge-range': maximumCharge };
          return model.shape === 'round'
            ? <circle key={model.id} {...attributes} cx={model.position.x} cy={model.position.y} r={horizontal + model.width / 50.8} />
            : <polygon key={model.id} {...attributes} points={expandedOutline(model, model.position, horizontal)} />;
        })}
      </svg>
      <BoardNote><div className="weapon-range-legend"><span>Чардж · до <strong>{maximumCharge}″</strong></span></div></BoardNote>
    </div>}
    {chargeNotice && <BoardNote order={-5}>
      <div className="charge-map-notice" onPointerDown={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()}>
        <span role="status">{chargeNotice}</span>
        {chargeDock && chargeControls ? <BoardNote dock={chargeDock}>{chargeControls}</BoardNote> : chargeControls}
      </div>
    </BoardNote>}
    {activeGuide && <MovementGuides guide={activeGuide} boardModels={models} layout={layout} level={level} transforms={liveFormation}
      candidate={guideCandidate} showDistance={!!strategyView && !!pointerPose}
      committed={!!destination && !pointerPose} />}
    {rejectedModel?.position && <span className={'movement-limit-ring movement-limit-rejected ' + rejectedModel.shape}
      data-rejected-movement-model={rejectedModel.id}
      style={{ left: rejectedModel.position.x / 60 * 100 + '%', top: rejectedModel.position.y / 44 * 100 + '%',
        width: rejectedModel.width / 25.4 / 60 * 100 + '%', height: rejectedModel.length / 25.4 / 44 * 100 + '%' }}>
      <BoardNote order={-4}>
        <span className="movement-limit-tag">Лимит · {rejectedModel.name} ({rejectedModel.id.split('-').slice(1).join('·')})</span>
      </BoardNote>
    </span>}
    {level === 0 && Object.entries(snapshot?.cultAmbush?.markers ?? {}).map(([id, marker]) => <div key={id}
      className={'deployment-preview round side-' + marker.owner} title="Cult Ambush" aria-label="Маркер Cult Ambush" style={{
        left: marker.position.x / 60 * 100 + '%', top: marker.position.y / 44 * 100 + '%',
        width: 32 / 25.4 / 60 * 100 + '%', height: 32 / 25.4 / 44 * 100 + '%',
      }} />)}
    {(level ?? 0) === 0 && Object.entries(snapshot?.tunnelMarkers ?? {}).map(([id, marker]) => <div key={'tunnel-' + id}
      className={'deployment-preview round side-' + marker.owner} title="Tunnel Marker" aria-label={'Tunnel Marker · игрок ' + marker.owner} style={{
        left: marker.position.x / 60 * 100 + '%', top: marker.position.y / 44 * 100 + '%',
        width: 40 / 25.4 / 60 * 100 + '%', height: 40 / 25.4 / 44 * 100 + '%',
      }} />)}
    {level === 0 && Object.entries(snapshot?.teleportHomers ?? {}).flatMap(([id, marker]) => marker.position ? [<div key={id}
      className={'deployment-preview round side-' + marker.owner} title="Teleport Homer" aria-label="Маркер Teleport Homer" style={{
        left: marker.position.x / 60 * 100 + '%', top: marker.position.y / 44 * 100 + '%', width: '12px', height: '12px',
      }} />] : [])}
    {level === 0 && Object.entries(snapshot?.deathstrikeTargets ?? {}).flatMap(([id, marker]) => marker.spent ? [] : [<div key={'deathstrike-' + id}
      className={'deployment-preview round side-' + marker.owner} title="Deathstrike Target" aria-label="Маркер Deathstrike Target" style={{
        left: marker.position.x / 60 * 100 + '%', top: marker.position.y / 44 * 100 + '%', width: '18px', height: '18px',
      }} />])}
    {level === 0 && Object.entries(snapshot?.voxRelayBeacons ?? {}).flatMap(([id, marker]) => marker.position ? [<div key={id}
      className={'deployment-preview round side-' + marker.owner} title="Vox-relay Beacon" aria-label="Жетон Vox-relay Beacon" style={{
        left: marker.position.x / 60 * 100 + '%', top: marker.position.y / 44 * 100 + '%', width: '12px', height: '12px',
      }} />] : [])}
    {snapshot && models.map(model => {
      const position = model.position;
      const token = commandHealingToken(snapshot, model);
      if (!position || !token || Math.abs((position.z ?? 0) - (level ?? 0)) > 0.1) return null;
      return <div key={'heal-token-' + model.id} className={'deployment-preview round side-' + model.owner}
        title={token} aria-label={token} style={{ left: (position.x + model.width / 50.8 + 0.35) / 60 * 100 + '%',
          top: position.y / 44 * 100 + '%', width: '12px', height: '12px' }} />;
    })}
    {snapshot && models.map(model => {
      const position = model.position;
      if (!position || model.wounds <= 0 || Math.abs((position.z ?? 0) - (level ?? 0)) > 0.1 ||
          snapshot.psychicFamiliarUsed?.includes(model.id) ||
          !boardModelProfile(snapshot, model)?.rules?.some(rule => proximityMoveRuleKey(rule) === 'psychic familiar')) return null;
      return <div key={'psychic-familiar-' + model.id} className={'deployment-preview round side-' + model.owner}
        title="Psychic Familiar" aria-label="Жетон Psychic Familiar" style={{
          left: (position.x - model.width / 50.8 - 0.35) / 60 * 100 + '%', top: position.y / 44 * 100 + '%',
          width: '12px', height: '12px',
        }} />;
    })}
    {snapshot && Object.keys(snapshot.neuroloids ?? {}).map(unit => {
      const model = models.find(candidate => candidate.id.startsWith(unit + '-') && candidate.position && candidate.wounds > 0);
      const position = model?.position;
      if (!model || !position || !neuroloidActive(snapshot, model.owner, unit) || Math.abs((position.z ?? 0) - (level ?? 0)) > 0.1) return null;
      return <div key={'neuroloid-' + unit} className={'deployment-preview round side-' + model.owner}
        title={'Neuroloid · ' + model.unit} aria-label={'Жетон Neuroloid · ' + model.unit} style={{
          left: (position.x + model.width / 50.8 + 0.35) / 60 * 100 + '%', top: position.y / 44 * 100 + '%',
          width: '12px', height: '12px',
        }} />;
    })}
    {snapshot && Object.entries(snapshot.supportTurrets ?? {}).map(([id, turn]) => {
      const now = battleTurnIndex(snapshot);
      const model = models.find(candidate => candidate.id === id && candidate.wounds > 0);
      const position = model?.position;
      if (!model || !position || now < turn || now >= turn + 2 || Math.abs((position.z ?? 0) - (level ?? 0)) > 0.1) return null;
      return <div key={'support-turret-' + id} className={'deployment-preview round side-' + model.owner}
        title="DS8 Support Turret" aria-label="Жетон DS8 Support Turret" style={{
          left: (position.x + model.width / 50.8 + 0.35) / 60 * 100 + '%', top: position.y / 44 * 100 + '%',
          width: '12px', height: '12px',
        }} />;
    })}
    {snapshot && models.flatMap(model => {
      const position = model.position;
      if (!position || Math.abs((position.z ?? 0) - (level ?? 0)) > 0.1) return [];
      const count = mekGunCrewTokens(snapshot, model);
      return count ? [<div key={'crew-' + model.id} className={'deployment-preview round side-' + model.owner} title="Grot Crew"
        aria-label={'Grot Crew · ' + count} style={{ left: (position.x + model.width / 50.8 + 0.35) / 60 * 100 + '%',
          top: position.y / 44 * 100 + '%', minWidth: '14px', height: '14px', textAlign: 'center', fontSize: '10px' }}>{count}</div>] : [];
    })}
    {snapshot && (() => {
      const representatives = new Map<string, BoardModels[number]>();
      const bombSquigs = new Set<string>();
      const ammoRunts = new Set<string>();
      for (const model of models) {
        if (!model.position || model.wounds <= 0) continue;
        const unit = model.id.split('-').slice(0, 2).join('-');
        const rules = boardModelProfile(snapshot, model)?.rules;
        if (rules?.some(rule => proximityMoveRuleKey(rule) === 'bomb squig')) bombSquigs.add(unit);
        if (rules?.includes(ammoRuntsRule)) ammoRunts.add(unit);
        if (Math.abs((model.position.z ?? 0) - (level ?? 0)) > 0.1) continue;
        if (!representatives.has(unit)) representatives.set(unit, model);
      }
      const tokens: { unit: string; token: string; owner: Seat }[] = [];
      for (const [unit, model] of representatives) {
        if (!snapshot.moveImpactUses?.[unit + ':Bomb Squig'] && bombSquigs.has(unit)) {
          tokens.push({ unit, token: 'Bomb Squig', owner: model.owner });
        }
        if (ammoRunts.has(unit) && snapshot.attackAbilityUses?.[attackAbilityKey(ammoRuntsRule, unit)] === undefined) {
          tokens.push({ unit, token: 'Ammo Runts', owner: model.owner });
        }
      }
      for (const owner of [1, 2] as const) {
        const mark = snapshot.punishmentMarks?.[owner], turn = battleTurnIndex(snapshot);
        if (!mark || turn < mark.turn || turn > mark.turn + 1) continue;
        for (const unit of mark.units) if (representatives.has(unit)) {
          tokens.push({ unit, token: 'Punishment · condemned · ' + unit, owner });
        }
      }
      for (const mark of Object.values(snapshot.timedEnemyMarks ?? {})) {
        if (mark.target && mark.rule === 'Found ’Em!' && mark.turn === battleTurnIndex(snapshot) && representatives.has(mark.target)) {
          tokens.push({ unit: mark.target, token: 'Kommando Grot', owner: mark.owner });
        }
      }
      return tokens.map(({ unit, token, owner }, index) => {
        const model = representatives.get(unit)!;
        return <div key={`${unit}:${token}:${owner}:${index}`} className={'deployment-preview round side-' + owner}
          title={token} aria-label={token} style={{ left: model.position!.x / 60 * 100 + '%',
            top: (model.position!.y + model.length / 50.8 + 0.35) / 44 * 100 + '%', width: '12px', height: '12px' }} />;
      });
    })()}
    {disembarkGuide?.carrier.position && <svg className="weapon-range-map" viewBox="0 0 60 44" aria-hidden="true">
      <polygon className="disembark-area" vectorEffect="non-scaling-stroke"
        points={expandedOutline(disembarkGuide.carrier, disembarkGuide.carrier.position, disembarkGuide.distance)} />
    </svg>}
    {placementPositions.map((position, index) => {
      const model = placementPreview!.models[index];
      return <div key={model.id} className={'deployment-preview side-' + model.owner + ' ' + model.shape +
        (disembarkIssue || deploymentPreviewIssue ? ' placement-invalid' : '')}
        aria-hidden="true" style={{ left: position.x / 60 * 100 + '%', top: position.y / 44 * 100 + '%',
          width: model.width / 25.4 / 60 * 100 + '%', height: model.length / 25.4 / 44 * 100 + '%',
          transform: `translate(-50%, -50%) rotate(${placementPreview!.angle}deg)` }} />;
    })}
    {placementDock ? createPortal(<output className="deployment-feedback" data-invalid={!!placementWarning || undefined}>
      {placementWarning || (placementPreview ? placementPreview.models.length > 1
        ? 'Сетка · ' + placementPreview.models.length + ' моделей · Q/E для поворота'
        : placementPreview.models[0]?.name + ' · выберите место на поле' : null)}
    </output>, placementDock) :
      placementWarning && <BoardNote order={-5}><output className="placement-warning">{placementWarning}</output></BoardNote>}
    {rectangle && <div className="selection-box" style={{
      left: Math.min(rectangle.start.x, rectangle.end.x) / 60 * 100 + '%',
      top: Math.min(rectangle.start.y, rectangle.end.y) / 44 * 100 + '%',
      width: Math.abs(rectangle.start.x - rectangle.end.x) / 60 * 100 + '%',
      height: Math.abs(rectangle.start.y - rectangle.end.y) / 44 * 100 + '%',
    }} />}
    {(hud !== 'field' || !snapshot?.firstPlayer) && layout?.zones && Object.entries(layout.zones).map(([role, points]) =>
      <div key={role} className={'map-area zone ' + role}
        data-deployment-active={!snapshot?.firstPlayer && snapshot?.setup?.deployment?.next && snapshot.setup.defender ?
          (snapshot.setup.deployment.next === snapshot.setup.defender ? role === 'defender' : role === 'attacker') : undefined}
        style={{ clipPath: polygon(points) }} />)}
    {layout?.terrainAreas?.map((area, index) => <div key={index} className="map-area terrain-area"
      style={{ clipPath: polygon(area) }} aria-hidden="true" />)}
    {snapshot && ([1, 2] as const).map(owner => {
      const line = knightDefensiveLine(snapshot, owner);
      return line && <div key={'knight-line-' + owner} className="map-area" role="img" aria-label={'Линия обороны · игрок ' + owner}
        style={{ clipPath: polygon(line.corridor), backgroundColor: owner === 1 ? '#63afe844' : '#ed805d44', pointerEvents: 'none' }} />;
    })}
    {layout?.objectives.flatMap((objective, index) => objectiveAreas(objective).map((area, areaIndex) =>
      <div key={index + ':' + areaIndex} className="map-area objective-area" style={{ clipPath: polygon(area) }} />))}
    {layout?.terrain.flatMap((feature, index) => {
      const elevation = level ?? 0;
      const contours = feature.platforms.length ? [
        ...(feature.solids ?? []).filter(section => section.bottom <= elevation && elevation < section.top)
          .map(section => section.polygon),
        ...feature.platforms.filter(platform => platform.height === elevation).map(platform => platform.polygon),
      ] : [feature.polygon];
      return contours.map((contour, part) => <div key={index + ':' + part}
        className={'map-area terrain-' + feature.category} style={{ clipPath: polygon(contour) }} />);
    })}
    {snapshot && (level ?? 0) === 0 && Object.entries(snapshot.priorityTerrain ?? {}).flatMap(([unit, mark]) => {
      const feature = layout?.terrain[mark.feature];
      return feature && mark.turn === battleTurnIndex(snapshot) ? [<div key={unit} role="img"
        aria-label={'Priority Target Identified · ' + feature.name} className="map-area identified-terrain"
        style={{ clipPath: polygon(feature.polygon) }} />] : [];
    })}
    {layout?.objectives.map((objective, index) => {
      if (!objective.marker) return null;
      const status = snapshot?.objectiveState?.[index];
      const securedLabel = status?.secured ? 'Закреплена за игроком ' + status.secured : undefined;
      const entry = control[index];
      const badge = snapshot?.firstPlayer && entry ? objectiveBadge(entry.oc, entry.controller, status?.secured, viewer) : undefined;
      const label = [objective.name, badge?.description ?? securedLabel,
        status?.override && ('Ручная поправка: ' + (status.override.controller ?? 'без контроля')),
        status?.snaredBy && 'Mortis Snares'].filter(Boolean).join(' · ');
      return <span key={index} className="waypoint objective-marker" role="img" aria-label={label} title={label}
        style={{ left: objective.marker.x / 60 * 100 + '%', top: objective.marker.y / 44 * 100 + '%' }}>
        {index + 1}{status?.snaredBy && ' ⚠'}
        {securedLabel && <span className="objective-secured-icon" aria-hidden="true">🔒</span>}
        {badge && !strategyView && <BoardNote label={'Цель ' + (index + 1)} order={100 + index}>
          <span aria-hidden="true" className="objective-hud" data-control={entry.controller ?? 'none'}
            data-edge={objective.marker.x < 5 ? 'left' : objective.marker.x > 55 ? 'right' : undefined}
            data-above={objective.marker.y > 41.5 || undefined}><b>{badge.oc}</b><small>{badge.control}{status?.override ? ' · ✎' : ''}</small></span>
        </BoardNote>}
      </span>;
    })}
    {snapshot && shownModels.map(model => {
      const position = model.position;
      if (!position || level !== undefined && (position.z ?? 0) !== level || !hasUnspentReductusMine(snapshot, model)) return null;
      const offset = Math.max(model.width, model.length) / 50.8 + 0.45;
      const x = position.x + (position.x + offset > 59.5 ? -offset : offset);
      return <span key={model.id + '-reductus-mine'} role="img" aria-label={'Reductus Mine · ' + model.id}
        className="waypoint reductus-mine-marker" style={{ left: x / 60 * 100 + '%', top: position.y / 44 * 100 + '%' }}>M</span>;
    })}
    {snapshot && shownModels.map(model => {
      const position = model.position;
      if (!position || model.wounds <= 0 || level !== undefined && (position.z ?? 0) !== level ||
          !hasKeyword(model.keywords, 'T’AU EMPIRE')) return null;
      const profile = boardModelProfile(snapshot, model);
      const drones = [
        profile?.guardianDrone && 'Guardian Drone', profile?.markerDrone && 'Marker Drone',
        profile?.shieldDrones && ('Shield Drone ×' + profile.shieldDrones),
        profile?.gravInhibitorDrone && 'Grav-inhibitor Drone',
        profile?.kustomForceField && 'Kustom Force Field',
        ...profile?.weapons?.filter(weapon => /^(Gun|Missile) Drone \(/.test(weapon.name))
          .map(weapon => weapon.name.split(' (', 1)[0] + ' ×' + weapon.count) ?? [],
      ].filter(Boolean);
      if (!drones.length) return null;
      const offset = Math.max(model.width, model.length) / 50.8 + 0.42;
      const x = position.x + (position.x + offset > 59.5 ? -offset : offset);
      return <span key={model.id + '-drone'} role="img" aria-label={drones.join(', ') + ' · ' + model.name}
        className="waypoint drone-reminder" style={{ left: x / 60 * 100 + '%', top: position.y / 44 * 100 + '%' }}>D</span>;
    })}
    {trace.slice(1).map((end, index) => {
      const start = trace[index];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      if (dx === 0 && dy === 0) return null;
      return <span key={index} className="route-segment" aria-hidden="true" style={{
        left: start.x / 60 * 100 + '%', top: start.y / 44 * 100 + '%',
        width: Math.hypot(dx, dy) / 60 * 100 + '%',
        rotate: Math.atan2(dy, dx) * 180 / Math.PI + 'deg',
      }} />;
    })}
    {shownModels.flatMap(model => model.parts?.length && model.position && model.wounds > 0 &&
      (level === undefined || (model.position.z ?? 0) === level) ? footprintPieces(model).map((piece, index) =>
        <span key={model.id + '-section-' + index} className={'aegis-board-section side-' + model.owner} aria-hidden="true" style={{
          left: piece.position!.x / 60 * 100 + '%', top: piece.position!.y / 44 * 100 + '%',
          width: piece.width / 25.4 / 60 * 100 + '%', height: piece.length / 25.4 / 44 * 100 + '%',
          rotate: (piece.angle ?? 0) + 'deg',
        }} />) : [])}
    {snapshot && <AttackArrows snapshot={snapshot} models={shownModels} level={level} showLastSight={showLastSight} draft={attackDraft} />}
    {attackLine && <svg className="attack-drag-line" data-visible={aim?.visible}
      viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
      <line x1={(aim ?? attackLine).start.x} y1={(aim ?? attackLine).start.y}
        x2={(aim ?? attackLine).end.x} y2={(aim ?? attackLine).end.y} />
    </svg>}
    {aim && snapshot && field.current && <AimLabel board={field.current} start={aim.start} end={aim.end} visible={aim.visible}>
      <strong>{aim.target.name}</strong>
      <span>{aim.distance.toFixed(1)}″ · {aim.visible ? 'Цель видна' : 'Цель не видна'}</span>
      <AimRange snapshot={snapshot} source={aim.source} distance={aim.distance} roomCode={weaponRanges?.roomCode} />
    </AimLabel>}
    {shownModels.map(model => model.position && (model.wounds > 0 || snapshot && retainedOnBattlefield(snapshot, model) ||
      snapshot?.officersAwaitingDemise?.includes(model.id)) &&
      (level === undefined || (model.position.z ?? 0) === level) && <button key={model.id} type="button"
      data-board-model={model.id}
      data-fight-ready={snapshot?.phase === 4 && !fightReadyModels && readiness?.has(hudUnit(model.id)) || undefined}
      data-aim={aim?.target.id === model.id ? (aim.visible ? "visible" : "blocked") : undefined}
      data-attack-participant={attackRoles?.attackers.includes(hudUnit(model.id)) ? 'attacker' :
        attackRoles?.targets.includes(hudUnit(model.id)) ? 'target' : undefined}
      data-wound-target={woundAllocation?.eligible.has(model.id) || undefined}
      data-template={model.id.startsWith('template-') || undefined}
      aria-label={model.name + ' ' + model.id} aria-pressed={(inspected ?? selected) === model.id}
      data-movement-invalid={movementError?.modelId === model.id || undefined}
      aria-description={[strategyView ? 'Осталось ран: ' + model.wounds + '/' + model.maxWounds : undefined, model.maxWounds > model.wounds ? 'Потеряно ран: ' + (model.maxWounds - model.wounds) : undefined, model.battleShocked ? 'Боевой шок, 0 OC' : undefined, actionLabels(model.id), movementError?.modelId === model.id ? movementError.message : undefined, ...(chargeIssues?.get(model.id) ?? [])].filter(Boolean).join(' · ') || undefined}
      className={'model-token ' + (model.id.startsWith('template-') ? 'is-template' : 'side-' + model.owner) + ' ' + model.shape + (occupants.has(model.id) ? ' counts-oc' : '') +
        (model.parts?.length ? ' aegis-origin' : '') +
        (model.battleShocked ? ' battle-shocked' : '') + (marked?.includes(model.id) ? ' is-marked' : '') +
        (highlightedUnit && model.id.startsWith(highlightedUnit) ? ' is-unit-hovered' : '') +
        (chargeTargets?.has(model.id) ? ' is-charge-target' : '') +
        (selectedChargeTargets?.has(model.id) ? ' is-charge-target-selected' : '') +
        (chargeDraft?.[model.id] ? ' is-charge-draft' : '') +
        (remoteById.has(model.id) ? ' is-remote-move' : '') +
        (woundAllocation?.eligible.has(model.id) ? ' is-wound-target' :
          woundAllocation?.resolved.has(model.id) ? ' is-coherence-loss' : '') +
        (coherenceRemoval?.marked.has(model.id) ? ' is-coherence-loss' : coherenceRemoval?.eligible.has(model.id) ? ' is-coherence-candidate' : '') +
        (chargeIssues?.has(model.id) ? ' is-charge-invalid' : legalPilePositions?.has(model.id) ? ' is-pile-position-valid' :
          fightReadyModels?.has(model.id) ? ' is-fight-move-ready' : '')}
      style={{ left: model.position.x / 60 * 100 + '%', top: model.position.y / 44 * 100 + '%',
        borderColor: unitBorders.get(model.id.split('-').slice(0, 2).join('-')),
        width: model.width / 25.4 / 60 * 100 + '%', height: model.length / 25.4 / 44 * 100 + '%',
        transform: `translate(-50%, -50%) rotate(${model.angle ?? 0}deg)` }}
      onFocus={() => setNamedModel(model.id)}
      onBlur={() => setNamedModel(previous => previous === model.id ? undefined : previous)}
      onPointerEnter={event => {
        hovered.current = model.id;
        if (event.pointerType === 'mouse') {
          setNamedModel(model.id);
          if (strategyView && !event.buttons) setHoverAnchor(event.currentTarget);
        }
      }}
      onPointerLeave={() => {
        if (hovered.current === model.id) hovered.current = undefined;
        setHoverAnchor(undefined);
        setNamedModel(previous => previous === model.id ? undefined : previous);
      }}
      onPointerDown={event => {
        setHoverAnchor(undefined);
        ignoreClick.current = false;
        if (woundAllocation) return;
        if (event.button === 0 && event.isPrimary && event.shiftKey && onMark) {
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          return;
        }
        const template = model.id.startsWith('template-');
        const moving = !!onDrop && (template || dragOwner === model.owner && (!arrivalDraft || !!arrivalDraft[model.id]) &&
          (!chargeMoveUnit || model.id.startsWith(chargeMoveUnit + '-')));
        const reactiveShot = snapshot && activeProximityShot(snapshot, model.owner);
        const retainedSource = reactiveShot?.source && snapshot?.officersAwaitingDemise?.includes(reactiveShot.source)
          ? reactiveShot.source : undefined;
        const attack = !moving && !!onAttackDrop && !template && attackOwner === model.owner &&
          (!retainedSource || model.id === retainedSource) &&
          (!snapshot?.fightOnDeath?.length || fightOnDeathParticipants(snapshot, model.owner).includes(model.id));
        if (event.button !== 0 || !event.isPrimary || event.shiftKey || event.altKey || !model.position || !moving && !attack) return;
        event.stopPropagation();
        gesture.current = { id: model.id, startX: event.clientX, startY: event.clientY,
          x: event.clientX, y: event.clientY, degrees: 0, moved: false, attack };
        event.currentTarget.setPointerCapture(event.pointerId);
        setHoldingToken(true);
      }}
      onPointerMove={event => {
        const entry = gesture.current;
        if (!entry || entry.id !== model.id) return;
        entry.x = event.clientX;
        entry.y = event.clientY;
        if (!entry.moved && Math.hypot(event.clientX - entry.startX, event.clientY - entry.startY) < 5) return;
        if (!entry.moved) {
          entry.moved = true;
          setDraggingToken(true);
        }
        if (entry.attack) {
          const end = boardPoint(event.clientX, event.clientY);
          if (model.position && end) setAttackLine({ start: model.position, end, source: model.id,
            target: strategyView && snapshot?.phase === 2 ? attackTargetAt(event.clientX, event.clientY, model.owner)?.id : undefined });
        } else paintDrag();
      }}
      onPointerUp={event => {
        const entry = gesture.current;
        if (!entry || entry.id !== model.id) return;
        const position = boardPoint(event.clientX, event.clientY);
        gesture.current = null;
        setHoldingToken(false);
        setDraggingToken(false);
        setPreview(undefined);
        setAttackLine(undefined);
        if (!entry.moved || !position) return;
        ignoreClick.current = true;
        if (entry.attack) {
          const target = attackTargetAt(event.clientX, event.clientY, model.owner);
          if (target) onAttackDrop?.(model.id, target.id);
          return;
        }
        const endpoint = limitDrag?.(model.id, position, entry.degrees) ?? position;
        if (endpoint.x >= 0 && endpoint.x <= 60 && endpoint.y >= 0 && endpoint.y <= 44) {
          setPlacementPoint(endpoint);
          onDrop?.(model.id, position, entry.degrees);
        }
      }}
      onLostPointerCapture={() => {
        gesture.current = null;
        setHoldingToken(false);
        setDraggingToken(false);
        setPreview(undefined);
        setAttackLine(undefined);
      }}
      onClick={event => {
        event.stopPropagation();
        if (ignoreClick.current) { ignoreClick.current = false; return; }
        if (event.altKey && onToggleProfile && !model.id.startsWith('template-')) { event.preventDefault(); onToggleProfile(model.id); return; }
        if (woundAllocation) {
          if (woundAllocation.eligible.has(model.id)) woundAllocation.select(model.id);
          return;
        }
        const placingOnSelection = placeOnSelectedToken && model.id === selected &&
          !event.shiftKey && !event.altKey && event.detail > 0;
        if (event.detail > 1 && !placingOnSelection) return;
        if (disembarkGuide || pointPlacement) {
          const position = boardPoint(event.clientX, event.clientY);
          if (position) onPlace?.(position);
        }
        else if (event.shiftKey && (markOwner === undefined || model.owner === markOwner) && onMark) onMark([model.id], true, true);
        else if (placingOnSelection) {
          const position = boardPoint(event.clientX, event.clientY);
          if (position) onPlace?.(position);
        } else onSelect?.(model.id);
      }}>
      <span className={model.maxWounds > model.wounds ? 'token-wounds' : 'token-mark'} aria-hidden="true"
        style={{ rotate: `${-(model.angle ?? 0)}deg` }}>
        {model.maxWounds > model.wounds ? (strategyView ? <>
          {model.maxWounds - model.wounds}<span className={model.maxWounds >= 10 ? 'wound-limit wide' : 'wound-limit'}>/{model.maxWounds}</span>
        </> : model.maxWounds - model.wounds) :
          model.name.split(/[\s-]+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
      </span></button>)}
    {radial?.dock ? createPortal(commands, radial.dock) : commands}
    {!holdingToken && !pointerPose && markers.map(({ id, unit, owner, anchor, icons }) => <span key={id} role="group" aria-label={'Действия отряда ' + unit}
      className={'unit-action-markers side-' + owner} data-unit-actions={id}
      style={{ left: `clamp(${icons.length * 9 + 2}px, ${anchor.x / 60 * 100}%, calc(100% - ${icons.length * 9 + 2}px))`,
        top: (anchor.y < 3 ? anchor.bottom : anchor.y) / 44 * 100 + '%',
        translate: anchor.y < 3 ? '-50% 3px' : '-50% calc(-100% - 3px)' }}>
      {icons.map(({ symbol, label }) => <span key={label} role="img" aria-label={label}>{symbol}</span>)}
    </span>)}
    {hoverAnchor && hoverModel && !holdingToken && !preview &&
      <ModelHoverName anchor={hoverAnchor} name={hoverModel.name} status={
        movementError?.modelId === hoverModel.id || chargeIssues?.has(hoverModel.id) ? 'Недопустимое перемещение' :
        woundAllocation?.eligible.has(hoverModel.id) ? 'Можно назначить рану' :
        readiness?.has(hudUnit(hoverModel.id)) ? readiness.get(hudUnit(hoverModel.id)) :
        selectedChargeTargets?.has(hoverModel.id) ? 'Выбрано' :
        chargeTargets?.has(hoverModel.id) ? 'Доступно для выбора' : undefined
      } />}
    {nameplate?.position && !preview && <BoardNote order={-2}>
      <span className="model-nameplate" aria-hidden="true" style={{
        left: 'clamp(4px, calc(' + nameplate.position.x / 60 * 100 + '% - 5rem), 100% - 10rem)',
        top: nameplate.position.y / 44 * 100 + '%',
        translate: nameplate.position.y < 5 ? '0 13px' : '0 calc(-100% - 13px)',
      }}><span>{nameplate.name}{!nameplate.id.startsWith('template-') && ' · ' + nameplate.id.split('-').slice(0, 2).join('-')}
      {nameplatePassengers.length > 0 && <small className="model-nameplate-passengers">На борту: {nameplatePassengers.join(', ')}</small>}
      {!pointerPose && actionLabels(nameplate.id) && <small className="model-action-labels">{actionLabels(nameplate.id)}</small>}
      {chargeIssues?.get(nameplate.id)?.map(issue => <small className="charge-model-issue" key={issue}>{issue}</small>)}
      {chargeDistance !== undefined && <small className="charge-distance">
        До отряда {chargeDistance.toFixed(2)}″<br />
        {chargeEngaged ? 'Уже в бою' : !withinChargeDistance(chargeDistance) ? 'Вне ' + maximumCharge + '″' :
          'Чардж ' + Math.max(2, Math.ceil(chargeDistance - 1e-6)) + '+'}
        {chargeKill !== undefined && <><br /><span title="Оценка по профилям, если все модели смогут атаковать после чарджа.">Уничтожить весь отряд ≈ {chargeKill}%</span></>}
      </small>}</span></span>
    </BoardNote>}
    {(showFightIssues || showChargeRoute) && !!chargeIssues?.size && shownModels.map(model => {
      const issues = chargeIssues.get(model.id);
      const position = model.position;
      if (!issues?.length || !position || (level !== undefined && (position.z ?? 0) !== level) || ghost?.id === model.id) return null;
      const above = position.y > 38;
      const halfSize = (model.shape === 'round' ? model.length : Math.hypot(model.width, model.length)) / 50.8;
      return <BoardNote key={model.id} label={model.name} order={-3}>
        <span className="fight-issue-label" data-fight-issue-model={model.id} aria-hidden="true"
          style={{
            left: `clamp(4px, calc(${position.x / 60 * 100}% - 4.75rem), 100% - 9.75rem)`,
            top: Math.max(0, Math.min(44, position.y + (above ? -halfSize : halfSize))) / 44 * 100 + '%',
            translate: above ? '0 calc(-100% - .2rem)' : '0 .2rem',
          }}>
          {issues[0]}{issues.length > 1 && <small> +{issues.length - 1}</small>}
        </span>
      </BoardNote>;
    })}
    {dragged && ghost && !liveFormation && (!pointerPose || !activeGuide) && <div className={'model-token movement-ghost ' + dragged.shape +
      (deploymentDraftIssue ? ' placement-invalid' : '')} data-confirm-target={destination && !pointerPose ? '' : undefined}
      style={{ left: ghost.position.x / 60 * 100 + '%', top: ghost.position.y / 44 * 100 + '%',
        width: dragged.width / 25.4 / 60 * 100 + '%', height: dragged.length / 25.4 / 44 * 100 + '%',
        transform: `translate(-50%, -50%) rotate(${ghostAngle}deg)` }} />}
    {shownModels.map(model => {
      const live = liveMoves.has(model.id);
      const move = live ? !activeGuide && liveMoves.get(model.id) : draftMoves?.[model.id];
      if (!move || !live && ghost?.id === model.id || (level !== undefined && (move.position.z ?? 0) !== level)) return null;
      return <div className={'model-token movement-ghost ' + model.shape + (deploymentDraftIssue ? ' placement-invalid' : '')}
        key={model.id} data-draft-model={model.id} data-confirm-target={live ? undefined : ''}
        style={{ left: move.position.x / 60 * 100 + '%', top: move.position.y / 44 * 100 + '%',
          width: model.width / 25.4 / 60 * 100 + '%', height: model.length / 25.4 / 44 * 100 + '%',
          transform: `translate(-50%, -50%) rotate(${move.angle ?? model.angle ?? 0}deg)` }} />;
    })}
    {(focused || trace.length > 1 || !!level) && <BoardNote>
      <div className="board-readout">
        {!!level && <span className="route-distance" role="status">Уровень {level}″</span>}
        {focused && <span className="board-model" aria-label={inspected ? 'Модель соперника' : 'Выбранная модель'}>
          <strong>{focused.name}</strong><span>{focused.wounds}/{focused.maxWounds} ран · {focused.battleShocked ? 0 : focused.oc} OC</span>
        </span>}
        {trace.length > 1 && <output className="route-distance" aria-label="Длина маршрута">
          {routeLength(trace[0], trace.slice(1)).toFixed(2)}″
        </output>}
      </div>
    </BoardNote>}
    {waypoints?.map((point, index) => <span key={index} className="waypoint"
      style={{ left: point.x / 60 * 100 + '%', top: point.y / 44 * 100 + '%' }}>{index + 1}</span>)}
  </div>;
}

function MiracleDiceSelectionPrompt({ title, label, choice, resolve, required }: {
  title: string;
  label: string;
  choice: NonNullable<ReturnType<typeof chapletOfSacrificeChoice>>;
  resolve: (miracles: number[]) => void;
  required?: boolean;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  return <DecisionPrompt title={title} collapsedPriority={required ? 1 : 0}>
    {choice.miracles.map(die => <button key={die.id} type="button" aria-pressed={selected.includes(die.id)}
      disabled={selected.length === choice.maximum && !selected.includes(die.id)}
      onClick={() => setSelected(previous => previous.includes(die.id)
        ? previous.filter(id => id !== die.id) : [...previous, die.id])}>Miracle Die {die.value}</button>)}
    <button type="button" disabled={!selected.length} onClick={() => resolve(selected)}>{label}</button>
    {required && <button type="button" onClick={() => resolve([])}>Skip</button>}
  </DecisionPrompt>;
}

function ThreeUnitSelectionPrompt({ title, confirm, options, select, allowSkip }: {
  title: string; confirm: string; options: { unit: string; name: string }[]; select: (units: string[]) => void; allowSkip?: boolean;
}) {
  const [marked, setMarked] = useState<string[]>([]);
  const units = marked.filter(unit => options.some(option => option.unit === unit));
  return <DecisionPrompt title={title} collapsedPriority={0}>
    {options.map(({ unit, name }) => <label key={unit}>
      <input type="checkbox" checked={units.includes(unit)} disabled={units.length >= 3 && !units.includes(unit)}
        onChange={event => setMarked(event.target.checked ? [...units, unit] : units.filter(id => id !== unit))} />
      {name} · {unit}
    </label>)}
    <button type="button" disabled={!units.length} onClick={() => select(units)}>{confirm}</button>
    {allowSkip && <button type="button" onClick={() => select([])}>Skip</button>}
  </DecisionPrompt>;
}

function PunishmentChoice({ options, connected, submit }: {
  options: NonNullable<ReturnType<typeof punishmentTargetOptions>>;
  connected: boolean; submit: (units: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const valid = selected.filter(unit => options.targets.some(option => option.unit === unit));
  return <DecisionPrompt title="Punishment · выберите condemned отряды"
    detail={'Выберите от 1 до ' + options.max + ' допустимых вражеских отрядов.'} active={connected} priority={30}>
    {options.targets.map(option => <label key={option.unit} className="strategy-option">
      <input type="checkbox" checked={valid.includes(option.unit)} disabled={!connected || !valid.includes(option.unit) && valid.length >= options.max}
        onChange={event => setSelected(event.target.checked ? [...valid, option.unit] : valid.filter(unit => unit !== option.unit))}/>
      {option.name} ({option.unit}){option.objective ? ' · цель' : ''}{option.killer ? ' · уничтожил отряд' : ''}
    </label>)}
    <button type="button" disabled={!connected || valid.length === 0} onClick={() => submit(valid)}>Подтвердить Punishment</button>
  </DecisionPrompt>;
}

export function Battlefield({ room, me, strategy, packDispositions, templates = noTemplates, actOnTemplates, shareMovement, remoteMovement, onPlanAttack, onPlanOverwatch, movementError,
  connected: online, act, layouts: available, stagedSelection, unitRequest, onFocusUnit, onToggleProfile,
  referenceControls, profileControls, otherSettings, undoLast, redoLast, secondaryArea, onClearSecondaryArea, patronSelection, onPatronSelection, coherenceRemoval, attackDraft }: Props) {
  const rollWindow = room.snapshot.attackRollWindow;
  const allocation = rollWindow?.stage === 'casualty' ? rollWindow : undefined;
  const woundAllocation = allocation?.owner === me ? {
    eligible: new Set(allocation.casualtyTargets),
    resolved: new Set(allocation.casualtiesResolved),
    select: (id: string) => { if (connected) act({ type: 'resolveAttackRoll', choice: { casualtyTarget: id } }); },
  } : undefined;
  const connected = online && (!room.snapshot.preBattle || room.snapshot.preBattle.next === me);
  const [adaptiveWindow, setAdaptiveWindow] = useState<string>();
  const [decoyWindow, setDecoyWindow] = useState<string>();
  const adaptiveTargets = useMemo(() => adaptiveOptimisationTargets(room.snapshot, me), [room.snapshot, me]);
  const [epicChallengeWindow, setEpicChallengeWindow] = useState<string>();
  const epicTargets = useMemo(() => epicChallengeTargets(room.snapshot, me), [room.snapshot, me]);
  const [subterraneanDraft, setSubterraneanDraft] = useState<{ window: string; rule: typeof subterraneanArrivalStratagems[number] }>();
  const [swarmsDraft, setSwarmsDraft] = useState<{ window: string; unit?: string }>();
  const swarmsTargets = useMemo(() => replenishingSwarmsTargets(room.snapshot, me), [room.snapshot, me]);
  const subterraneanOptions = useMemo(() => subterraneanArrivalStratagems
    .map(rule => ({ rule, targets: subterraneanArrivalTargets(room.snapshot, me, rule) }))
    .filter(option => option.targets.length), [room.snapshot, me]);
  const [retreatDraft, setRetreatDraft] = useState<{ window: string; units: string[];
    rule: typeof reserveExitStratagems[number] | typeof detachmentReserveExitRules[number] | RegisteredReserveExitStratagem }>();
  const retreatWindow = room.code + ':' + movementPhaseKey(room.snapshot);
  const rangedGrants = useMemo(() => rangedLethalStratagemNames.map(rule => ({ rule, targets: rangedLethalStratagemTargets(room.snapshot, me, rule) }))
    .filter(entry => entry.targets.length), [room.snapshot, me]);
  const [rangedGrantDraft, setRangedGrantDraft] = useState<{ window: string; rule: RangedLethalStratagem; unit?: string }>();
  const rangedGrant = rangedGrantDraft?.window === retreatWindow ? rangedGrants.find(entry => entry.rule === rangedGrantDraft.rule) : undefined;
  const seededTargets = useMemo(() => seededBroodsTargets(room.snapshot, me), [room.snapshot, me]);
  const waveTargets = useMemo(() => unendingWavesTargets(room.snapshot, me), [room.snapshot, me]);
  const chargeMortal = chargeMortalStratagemOptions(room.snapshot, me);
  const [chargeMortalDraft, setChargeMortalDraft] = useState<{ rule: typeof chargeMortal[number]['rule']; window: string }>();
  const [seededDraft, setSeededDraft] = useState<{ window: string; units: string[] }>();
  const seededUnits = seededDraft?.window === retreatWindow ? seededDraft.units.filter(unit => seededTargets.some(target => target.unit === unit)) : [];
  const seededDiscounts = new Map(seededUnits.flatMap(unit => [...stratagemDiscounts(room.snapshot, me, unit, 'offBoardStratagem')]));
  const irresistibleOptions = useMemo(() => irresistibleWillOptions(room.snapshot, me), [room.snapshot, me]);
  const smotheringOptions = useMemo(() => smotheringShadowOptions(room.snapshot, me), [room.snapshot, me]);
  const detectionRule = hasKeyword(room.snapshot.rosterDetachments?.[me], 'Frenzied Host') ? 'Agonised Cacophony' : 'Hypersensory Adaptations';
  const detectionTargets = useMemo(() => hypersensoryAdaptationsOptions(room.snapshot, me, detectionRule), [room.snapshot, me, detectionRule]);
  const [detectionDraft, setDetectionDraft] = useState<{ window: string; unit?: string }>();
  const tanglestrike = useMemo(() => tanglestrikeRoundsOptions(room.snapshot, me), [room.snapshot, me]);
  const imperativeTargets = useMemo(() => imperativeDominanceTargets(room.snapshot, me), [room.snapshot, me]);
  const [imperativeDraft, setImperativeDraft] = useState<{ window: string; unit?: string }>();
  const assimilation = useMemo(() => assimilationRegenerationRules.map(rule => ({ rule, options: assimilationRegenerationOptions(room.snapshot, me, rule) }))
    .filter(entry => entry.options.length > 0), [room.snapshot, me]);
  const broodguard = useMemo(() => broodguardImpulseTargets(room.snapshot, me), [room.snapshot, me]);
  const drawnToTheSlaughter = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me), [room.snapshot, me]);
  const reinforcements = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me, 'Reinforcements!'), [room.snapshot, me]);
  const regimentalReinforcements = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me, 'Regimental Reinforcements'), [room.snapshot, me]);
  const martyrReprisals = vengeanceForTheMartyrOptions(room.snapshot, me);
  const infestedWarZone = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me, 'Infested War Zone'), [room.snapshot, me]);
  const persistentPests = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me, 'Persistent Pests'), [room.snapshot, me]);
  const joinTheHunt = useMemo(() => drawnToTheSlaughterOptions(room.snapshot, me, 'Join the Hunt'), [room.snapshot, me]);
  const [dismissedContamination, dismissContamination] = useState<string>();
  const [actionShootingRule, actionShootingTargets] = useMemo(() => {
    for (const rule of ['By Thought Alone', 'Simultaneous Contamination', 'Holy Avarice', 'Microdrone Support', 'Ectoplasmic Extrusion'] as const) {
      const targets = rosterStratagemTargets(room.snapshot, me, rule, true);
      if (targets.length) return [rule, targets] as const;
    }
    return [undefined, []] as const;
  }, [room.snapshot, me]);
  const contaminationKey = movementPhaseKey(room.snapshot) + ':' + actionShootingTargets[0]?.unit;
  const bloodyVengeance = useMemo(() => bloodyVengeanceOptions(room.snapshot, me), [room.snapshot, me]);
  const smearedWithFilth = useMemo(() => smearedWithFilthOptions(room.snapshot, me), [room.snapshot, me]);
  const [dismissedFilth, dismissFilth] = useState<string>();
  const [dismissedSpitefulDemise, dismissSpitefulDemise] = useState<string>();
  const [dismissedRevenant, dismissRevenant] = useState<string>();
  const [dismissedEmpowerment, dismissEmpowerment] = useState<string>();
  const [dismissedHyperphasic, dismissHyperphasic] = useState<string>();
  const filthKey = movementPhaseKey(room.snapshot) + ':' + smearedWithFilth.map(option => option.unit).join(',');
  const daemontide = useMemo(() => daemontideOptions(room.snapshot, me), [room.snapshot, me]);
  const [assimilationDraft, setAssimilationDraft] = useState<string>();
  const [irresistibleDraft, setIrresistibleDraft] = useState<{ window: string; unit?: string }>();
  const stickyRule = room.snapshot.phase === 0 ? 'Tyrannoformed' : 'Synaptic Micronodes';
  const stickyOptions = useMemo(() => tyrannoformedTargets(room.snapshot, me, stickyRule), [room.snapshot, me, stickyRule]);
  const [stickyDraft, setStickyDraft] = useState<{ window: string; unit?: string }>();
  const [objectiveDraft, setObjectiveDraft] = useState<{ rule: ObjectiveStratagem; window: string; unit?: string }>();
  const objectiveStratagems = useMemo(() => objectiveStratagemNames.flatMap(rule => {
    const targets = objectiveStratagemTargets(room.snapshot, me, rule).flatMap(target =>
      objectiveStratagemPayments(room.snapshot, me, rule, target.unit).map(payment => ({ ...target, payment })));
    return targets.length ? [{ rule, targets }] : [];
  }), [room.snapshot, me]);
  const objectiveChoice = objectiveDraft?.window === retreatWindow ?
    objectiveStratagems.find(entry => entry.rule === objectiveDraft.rule) : undefined;
  const [dismissedPlagueMarker, dismissPlagueMarker] = useState<string>();
  const plagueMarker = objectiveStratagems.find(({ rule }) =>
    rule === 'Signal Pox' || rule === 'Eyestinger Storm' || rule === 'Extinction Order' ||
    rule === 'Infoslave Skull' || rule === 'Auto-divinatory Targeting');
  const plagueMarkerKey = movementPhaseKey(room.snapshot) + ':' + plagueMarker?.rule;
  const networkOptions = useMemo(() => tunnelNetworkOptions(room.snapshot, me), [room.snapshot, me]);
  const [networkDraft, setNetworkDraft] = useState<{ window: string; unit?: string; origin?: string; destination?: string }>();
  const networkChoice = networkDraft?.window === retreatWindow
    ? networkOptions.find(option => option.unit === networkDraft.unit) : undefined;
  const networkExit = networkChoice?.exits.find(exit =>
    exit.origin === networkDraft?.origin && exit.destination === networkDraft?.destination);
  const retreatCards = useMemo(() => [
    ...reserveExitStratagems.map(rule => ({ rule, options: retreatBelowTargets(room.snapshot, me, rule), limit: 0, cost: 1 })),
    ...registeredReserveExitStratagemNames.map(rule => ({ rule, options: registeredReserveExitTargets(room.snapshot, me, rule), limit: 0, cost: reserveExitCard(rule)!.cost })),
    ...detachmentReserveExitRules.flatMap(rule => {
      const available = detachmentReserveExitOptions(room.snapshot, me, rule);
      return available ? [{ rule, options: available.targets.map(target => ({ ...target, pairEligible: false })),
        limit: available.limit, cost: 0 }] : [];
    }),
  ].filter(card => card.options.length), [room.snapshot, me]);
  const [dismissedClandestine, dismissClandestine] = useState<string>();
  const retreatRule = retreatDraft?.window === retreatWindow ? retreatDraft.rule : undefined;
  const retreatOptions = retreatCards.find(card => card.rule === retreatRule)?.options ?? [];
  const retreatSelecting = !!retreatOptions.length && retreatDraft?.window === retreatWindow;
  const retreatUnits = retreatSelecting ? retreatDraft.units.filter(unit => retreatOptions.some(target => target.unit === unit)) : [];
  function toggleRetreatUnit(unit: string, rule = retreatRule) {
    if (!rule) return;
    const card = retreatCards.find(entry => entry.rule === rule);
    if (!card) return;
    const { options, limit } = card;
    const target = options.find(option => option.unit === unit);
    if (!target) return;
    const selected = rule === retreatRule ? retreatUnits : [];
    const other = options.find(option => selected[0] === option.unit);
    const units = selected.includes(unit) ? selected.filter(id => id !== unit) :
      limit ? selected.length < limit ? [...selected, unit] : selected :
      selected.length === 1 && other && canPairReserveExit(other, target) ? [...selected, unit] : [unit];
    setRetreatDraft({ window: retreatWindow, units, rule });
  }
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState<Roster>();
  const [draftDetachments, setDraftDetachments] = useState('');
  const rosterSaveVersion = useRef<number | undefined>(undefined);
  useEffect(() => {
    const version = rosterSaveVersion.current;
    if (version === undefined || !room.events.some(event => !event.voided && event.version > version &&
        event.actor === me && event.label === 'Подтверждён ростер игрока ' + me)) return;
    rosterSaveVersion.current = undefined;
    setDraft(undefined);
  }, [room.events, me]);
  const [draftArmyFaction, setDraftArmyFaction] = useState('');
  const [draftDispositions, setDraftDispositions] = useState<(typeof forceDisposition.options)[number][]>([]);
  const [error, setError] = useGameError();
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState('');
  const [dock, setDock] = useState<'journal' | 'dice'>();
  const [placementDock, setPlacementDock] = useState<HTMLDivElement | null>(null);
  const [profiles, setProfiles] = useState<HTMLDivElement | null>(null);
  const [notes, setNotes] = useState<HTMLDivElement | null>(null);
  const [chargeDock, setChargeDock] = useState<HTMLDivElement | null>(null);
  const [commandDock, setCommandDock] = useState<HTMLDivElement | null>(null);
  const workspace = useStrategyLayout(!!strategy);
  const [hoveredSquad, highlightSquad] = useState<string>();
  const [firingDeckSource, setFiringDeckSource] = useState<string>();
  const firingDeckPhase = room.code + ':' + movementPhaseKey(room.snapshot);
  const [selectedTemplate, setSelectedTemplate] = useState<string>();
  const template = templates.find(entry => entry.id === selectedTemplate);
  const templateGroup = template ? templates.filter(entry => entry.group === template.group) : [];
  const [auras, setAuras] = useState<ModelAuras>({});
  const [threatIds, setThreatIds] = useState<string[]>([]);
  const [sightId, setSightId] = useState<string>();
  const overwatchAvailable = canDeclareOverwatch(room.snapshot, me);
  const movementReaction = room.snapshot.phase === 1 && room.snapshot.pending?.type === 'transition'
    ? room.snapshot.pending.reaction : undefined;
  const overwatchActive = !!movementReaction && (room.snapshot.overwatchTurn === cpTurn(room.snapshot) ||
    Object.values(room.snapshot.overwatchTargets ?? {}).includes(movementPhaseKey(room.snapshot)));
  const undoRef = useRef(undoLast);
  const redoRef = useRef(redoLast);
  redoRef.current = redoLast;
  useEffect(() => {
    function undoWithKeyboard(event: KeyboardEvent) {
      const target = event.target;
      if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey || event.code !== 'KeyZ' ||
          (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select')))) return;
      const run = event.shiftKey ? redoRef.current : undoRef.current?.enabled ? undoRef.current.run : undefined;
      if (!run) return;
      event.preventDefault();
      if (!event.repeat) run();
    }
    window.addEventListener('keydown', undoWithKeyboard);
    return () => window.removeEventListener('keydown', undoWithKeyboard);
  }, []);
  useEffect(() => { setAuras({}); setThreatIds([]); setSightId(undefined); }, [room.code]);
  useEffect(() => {
    const ids = new Set(templates.map(token => token.id));
    const remains = (id: string) => !id.startsWith('template-') || ids.has(id);
    setSelectedTemplate(previous => previous && ids.has(previous) ? previous : undefined);
    setAuras(previous => Object.keys(previous).every(remains) ? previous :
      Object.fromEntries(Object.entries(previous).filter(([id]) => remains(id))));
    setThreatIds(previous => previous.every(remains) ? previous : previous.filter(remains));
    setSightId(previous => previous && remains(previous) ? previous : undefined);
  }, [templates]);
  const [inspected, setInspected] = useState<string>();
  const [battleShockDraft, setBattleShockDraft] = useState<{ id: string; dice: number[] }>();
  const battleShockPhase = movementPhaseKey(room.snapshot);
  useEffect(() => setBattleShockDraft(undefined), [room.code, battleShockPhase]);
  const externalBattleShock = battleShockDraft && commandBattleShockTest(room.snapshot, me, battleShockDraft.id);
  const [override, setOverride] = useState('');
  const [freeEditEnabled, setFreeEditEnabled] = useState(false);
  const freeEdit = freeEditEnabled && online;
  const [angle, setAngle] = useState<number>();
  const [markRoute, setMarkRoute] = useState(false);
  const [moveTogether, setMoveTogether] = useState(false);
  const [waypoints, setWaypoints] = useState<BoardPoint[]>([]);
  const [destination, setDestination] = useState<BoardPoint>();
  const [submittedMove, setSubmittedMove] = useState<{ version: number; selected: string; label: string; keepSelection?:boolean }>();
  const [reforming, setReforming] = useState(false);
  const [formationHistory, setFormationHistory] = useState<Record<string, FormationMove>[]>([]);
  const [scouting, setScouting] = useState(false);
  const formationMoves = formationHistory.at(-1) ?? {};
  const [pileSelecting, setPileSelecting] = useState(false);
  const [pileChosen, setPileChosen] = useState<string[]>([]);
  const [piousFervourUnit, setPiousFervourUnit] = useState<string>();
  const [pileObjective, setPileObjective] = useState<number>();
  const [haloTargets, setHaloTargets] = useState<string[]>([]);
  const [bombardmentCover, setBombardmentCover] = useState<string[]>([]);
  const [tauSupportTargets, setTauSupportTargets] = useState<string[]>([]);
  const [haloMode, setHaloMode] = useState<(typeof haloOverrideModes)[number]>('Electromotive Energisation');
  const [selectedLevel, setLevel] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [hud, setHud] = useState<HudPreset>('tactics');
  const [painted, setPainted] = useState(false);
  const [adrenalSurgeUnit, setAdrenalSurgeUnit] = useState<string>();
  const [activeStratagemPicker, setActiveStratagemPicker] =
    useState<'Adrenal Surge' | RosterStratagem>();
  const [flexibleOrderUnits, setFlexibleOrderUnits] = useState<string[]>([]);
  const [advanceOrderUnits, setAdvanceOrderUnits] = useState<string[]>([]);
  const [packEnemy, setPackEnemy] = useState<string>();
  useEffect(() => {
    if (activeStratagemPicker !== 'Flexible Command' && activeStratagemPicker !== 'Devoted Duellists') {
      setFlexibleOrderUnits(previous => previous.length ? [] : previous);
    }
  }, [activeStratagemPicker]);
  const [pledge, setPledge] = useState(1);
  const [rosterStratagem, setRosterStratagem] = useState<{
    rule: RosterStratagem; unit: string; chooseEnemyOnMap?: true; enemyTarget?: string;
  }>();
  const warlordOptions = coteriePledgeOptions(room.snapshot, me);
  const stratagemTargets = rosterStratagem ? rosterStratagemTargets(room.snapshot, me, rosterStratagem.rule, true) : [];
  const firstStratagemTarget = stratagemTargets.find(target => target.unit === rosterStratagem?.unit);
  const stratagemMapTargets = rosterStratagem?.chooseEnemyOnMap ? firstStratagemTarget?.enemyTargets : undefined;
  const surgeTargets = adrenalSurgeTargets(room.snapshot, me);
  const surgeFirst = surgeTargets.find(target => target.unit === adrenalSurgeUnit);
  const [gridDeployment, setGridDeployment] = useState(false);
  const [rowCount, setRowCount] = useState('');
  const [marked, setMarked] = useState<string[]>([]);
  const [selectionMoves, setSelectionMoves] = useState<Record<string, FormationMove>>({});
  const [rotationPivot, setRotationPivot] = useState<string>();
  const [arriving, setArriving] = useState<Record<string, { id: string; position: { x: number; y: number; z: number }; angle?: number }>>({});
  const [minePose, setMineDraft] = useState<{ id: string; positions?: BoardPoint[]; mucolid?: true }>();
  const [ripperPositions, setRipperPositions] = useState<BoardPoint[]>([]);
  const [neuroloidDraft, setNeuroloidDraft] = useState<{ id: string; targets: string[] }>();
  const [shockSource, setShockSource] = useState<{ id: string; type: 'useHarbingerOfDespair' | 'useNeuralDisruption' | 'useNeocapacitorShields' }>();
  const [rileSource, setRileSource] = useState<string>();
  const [doctrineSource, setDoctrineSource] = useState<{ id: string; mode: typeof combatDoctrines[number] }>();
  const [starshatterDraft, setStarshatterDraft] = useState<
    Pick<Extract<Command['action'], { type: 'selectStarshatterCommand' }>, 'id' | 'rule'>>();
  const [bannerDraft, setBannerDraft] = useState<{ id: string; targets: string[] }>();
  const [startingRetreat, setStartingRetreat] = useState<{ unit: string; version: number }>();
  const [escapeRerolls, setEscapeRerolls] = useState<number[]>([]);
  const [repairSource, setRepairSource] = useState<string>();
  const [explosivesSource, setExplosivesSource] = useState<string>();
  const [guardOrderDraft, setGuardOrderDraft] = useState<{
    source: string; order?: GuardOrder; ability?: 'servoScribes' | 'mechanisedSpearhead' | 'reactiveCommand' | 'warriorElite' | 'Inspired Command' | 'Snap To It' | 'Over the Top';
    moreTargets?: string[];
    target?: string; replace?: GuardOrder; additionalReplacements?: Record<string, GuardOrder>;
  }>();
  const [skippedMasterManoeuvrist, skipMasterManoeuvrist] = useState<string>();
  const [artilleryDraft, setArtilleryDraft] = useState<{ mode: typeof artillerySupportModes[number]; targets: string[]; order?: string[] }>();
  const [bondsmanDraft, setBondsmanDraft] = useState<{ source: string; targets: string[] }>();
  const [knightFoundationDraft, setKnightFoundationDraft] = useState<number[]>([]);
  const [votannDeploymentDraft, setVotannDeploymentDraft] = useState<{ key: string; selected: string[] }>();
  const [skippedVotannDeployment, skipVotannDeployment] = useState<string[]>([]);
  const [counterstrategistDraft, setCounterstrategistDraft] = useState<{ id: string; enemy?: string; friendly?: string }>();
  const [explodingDraft, setExplodingDraft] = useState<{ id: string; target: string; models: string[] }>();
  const [spiritMarkDraft, setSpiritMarkDraft] = useState<{ id: string; friendly?: string }>();
  const [lionDraft, setLionDraft] = useState<{ id: string; modes: (typeof lionModes)[number][] }>();
  const [relicDraft, setRelicDraft] = useState<{ id: string; relics: (typeof matriarchRelics)[number][] }>();
  const [ctanDraft, setCtanDraft] = useState<{ id: string; powers: (typeof ctanPowers)[number][] }>();
  const [tauObserver, setTauObserver] = useState<string>();
  const [revivalDraft, setRevivalDraft] = useState<{
    source: string; ability: 'useTearsOfIsha' | 'useNarthecium' | 'useChoiceSamples' | 'resolveReanimation' | 'placeWillOfIron' | 'resolveInevitableDeath';
    name: string; target?: string; position?: BoardPoint;
  }>();
  const [pickedChargeTargets, setPickedChargeTargets] = useState<string[]>([]);
  const [chargeMiracle, setChargeMiracle] = useState<number>();
  const [bloodyFury, setBloodyFury] = useState(false);
  const [harpoonedTarget, setHarpoonedTarget] = useState<string>();
  const [raidersDue, setRaidersDue] = useState(false);
  const [cultChargeReroll, setCultChargeReroll] = useState<string>();
  const [ourTimeIsNigh, setOurTimeIsNigh] = useState(false);
  const [psionicChoice, setPsionicChoice] = useState<{ source: string; sacrifice?: string }>();
  const [dismissedPsionicPhase, setDismissedPsionicPhase] = useState('');
  const [sigilDraft, setSigilDraft] = useState<string>();
  const [declaringCharge, setDeclaringCharge] = useState(false);
  const [targetedChargeBonus, setTargetedChargeBonus] = useState(false);
  const [counterchargeMode, setCounterchargeMode] = useState<CounterchargeMode | 'choose'>();
  const [counterchargeDiscount, setCounterchargeDiscount] = useState<string>();
  const [protectorPsyker, setProtectorPsyker] = useState('');
  const [chargeHistory, setChargeHistory] = useState<Record<string, FormationMove>[]>([]);
  const chargeMoves = chargeHistory.at(-1) ?? {};
  const [chargeGroup, setChargeGroup] = useState(false);
  const serverError = useContext(DecisionError);
  const [beastscentUnit, setBeastscentUnit] = useState<string>();
  const submittedDisembark = useRef<string>(undefined);
  const [disembarkMode, setDisembarkMode] = useState<'rapid' | 'tactical' | 'combat' | 'assault' | 'shock' | 'aggressive'>();
  const [cultOfferUnit, setCultOfferUnit] = useState<string>();
  const [cultInfiltration, setCultInfiltration] = useState<{ id: string; marker: string }>();
  const [saviourTarget, setSaviourTarget] = useState<string>();
  const [summonedDraft, setSummonedDraft] = useState<{ unit: string; origin: string;
    discount?: NonNullable<Extract<Command['action'], { type: 'arriveUnit' }>['summonedSlaughter']>['discount'] }>();
  const [cultMarkerId, setCultMarkerId] = useState<string>();
  const [cultStratagem, setCultStratagem] = useState<{ rule: 'Lying in Wait' | 'The Downtrodden Rise'; unit: string }>();
  const [summonMarker, setSummonMarker] = useState<string>();
  const [deathstrikeMarker, setDeathstrikeMarker] = useState<string>();
  const [ingressChoice, setIngressChoice] = useState<{ unit: string; option: string }>();
  const [homerSetup, setHomerSetup] = useState<string>();
  const [voxBeacon, setVoxBeacon] = useState<string>();
  const [tunnelPlacement, setTunnelPlacement] = useState<string>();
  const [tunnelEntry, setTunnelEntry] = useState<{ unit: string; marker: string }>();
  const [homerUnit, setHomerUnit] = useState<string>();
  const [closeEntry, setCloseEntry] = useState<{ unit: number; rule: CloseDeepStrikeRule }>();
  const activeLayout = room.snapshot.layout;
  const [territory, setTerritory] = useState<TerritorySelection>();
  const [missionPick, setMissionPick] = useState<{ turn: number; kind: 'beacon' | 'burden' | 'cleanse' | 'plunder';
    unit?: string; objective?: number; guards?: Record<number, string> }>();
  const missionTurn = cpTurn(room.snapshot);
  const mission = room.snapshot.missions?.players?.[me];
  const punishmentChoices = punishmentTargetOptions(room.snapshot, me);
  const beaconChoices = beaconDesignationOptions(room.snapshot, me);
  const temptingObjectives = temptingTargetChoices(room.snapshot, me);
  const burdenOpen = connected && !!room.snapshot.firstPlayer && !room.snapshot.preBattle && !room.snapshot.finished &&
    !room.snapshot.finalScoring && !room.snapshot.pending && room.snapshot.phase === 0 && room.snapshot.active === me &&
    !!activeLayout?.objectives.length && mission?.active.includes('burden-of-trust') && mission.burdenGuards?.turn !== missionTurn;
  const pickingMission = missionPick?.turn === missionTurn && !room.snapshot.pending && connected &&
    (missionPick.kind === 'burden' ? burdenOpen : missionPick.kind === 'beacon' ? beaconChoices.size > 0 :
      room.snapshot.phase === 2 && room.snapshot.active === me && mission?.active.includes(missionPick.kind)) ? missionPick : undefined;
  const finishBurden = () => {
    act({ type: 'assignBurdenGuards', guards: Object.entries(pickingMission?.guards ?? {})
      .map(([objective, unit]) => ({ objective: Number(objective), unit })) });
    setMissionPick(undefined);
  };
  const guardOrdersAvailable = guardOrderDraft && guardOrderOptions(room.snapshot, me, guardOrderDraft.source, guardOrderDraft.ability);
  const reactiveGuard = room.snapshot.models?.find(model => model.id === room.snapshot.guardReactiveOrders?.[0] && model.owner === me);
  const guardOrderTarget = guardOrdersAvailable?.targets.find(target => target.id === guardOrderDraft?.target);
  const additionalOrderReplacements = guardOrderTarget?.additional.filter(target => guardOrderDraft?.order &&
    target.slots > 1 && target.current.length >= target.slots && !target.current.includes(guardOrderDraft.order)) ?? [];
  const tauSpots = useMemo(() => tauObserver ? tauObserverTargets(room.snapshot, me, tauObserver) : undefined,
    [room.snapshot, me, tauObserver]);
  const explosives = explosivesSource ? ([undefined, 'gheistskull', 'native'] as const).flatMap(option => {
    const selection = explosivesOptions(room.snapshot, me, explosivesSource, option);
    if (!selection?.targets.size) return [];
    const discounts = selection.cost ? stratagemDiscounts(room.snapshot, me, explosivesSource) : new Map<string, { name: string }>();
    return [[undefined, undefined] as const, ...discounts].flatMap(([discount, source]) => {
      const cost = selection.cost - Number(!!discount);
      return cost <= (room.snapshot.scores?.[me]?.cp ?? 0) ? [{ option, selection, discount, source, cost }] : [];
    });
  }) : [];
  const edges = deploymentEdges(room.snapshot);
  const [nearSeat, farSeat] = deploymentOrder(edges);
  const verticalDeployment = edges[nearSeat] === 'top';
  const levels = useMemo(() => [...new Set([0, ...(activeLayout?.terrain.flatMap(feature =>
    feature.platforms.map(platform => platform.height)) ?? [])])].sort((a, b) => a - b), [activeLayout]);
  const level = levels.includes(selectedLevel) ? selectedLevel : 0;
  const models = room.snapshot.models ?? [];
  const own = models.filter(model => model.owner === me);
  const offBoardUnits = room.snapshot.phase === 0 ? new Map(own.filter(model => !model.position && model.wounds > 0)
    .map(model => [model.id.split('-').slice(0, 2).join('-'), model])) : new Map<string, typeof own[number]>();
  const offBoardBattleShock = [...offBoardUnits.values()].flatMap(model => {
    const test = commandBattleShockTest(room.snapshot, me, model.id);
    return test?.members.every(member => !member.position) ? [{ model, test }] : [];
  });
  function braveryActions(id: string) {
    return [[undefined, undefined] as const, ...stratagemDiscounts(room.snapshot, me, id, 'insaneBravery')]
      .flatMap(([discount, source]) => canUseInsaneBravery(room.snapshot, me, id, discount) ? [{
        key: discount ?? 'standard',
        label: 'Insane Bravery · ' + (source ? '0 CP · ' + source.name : '1 CP'),
        run: () => act({ type: 'useInsaneBravery', id, discount }),
      }] : []);
  }
  const summonOffers = room.snapshot.summonTheCult?.filter(marker => marker.owner === me) ?? [];
  const summonStratagem = summonOffers.find(marker => marker.stratagem)?.stratagem;
  const huntedChoices = !room.snapshot.pending ? models.flatMap(model => {
    const option = huntedUnitOptions(room.snapshot, model.owner, model.id);
    return option ? [{ model, option }] : [];
  }) : [];
  const selectedShooter = selectedShootingUnit(room.snapshot);
  const selectedShooterName = selectedShooter && models.find(model => model.id.startsWith(selectedShooter + '-'))?.unit;
  const timedMarkNotices = [...new Map(models.flatMap(model => timedEnemyMarkOptions(room.snapshot, model.owner, model.id)
    .map(option => [option.key, option] as const))).values()];
  const machineLordChoices = timedMarkNotices.filter(option => option.rule.rule === 'Lord of Machines' && option.source.owner === me);
  const guardEnhancementChoices = timedMarkNotices.filter(option => option.source.owner === me &&
    ((practiceMode && option.rule.rule === 'Blight Bombardment') || option.rule.rule === 'Integrated Tactics' || option.rule.rule === 'Sacred Unguents' || option.rule.rule === 'Scare Gas Grenades' || option.rule.rule === 'Guerrilla Adepts' || option.rule.rule === 'Spotter' ||
      'friendKnight' in option.rule || 'friendChaosKnight' in option.rule));
  const artillery = artillerySupportOptions(room.snapshot, me);
  const miasmic = miasmicBombardmentOptions(room.snapshot, me);
  const plagueMiasma = plagueMiasmaOptions(room.snapshot, me);
  const [miasmicDraft, setMiasmicDraft] = useState<{ round: number; units: string[] }>();
  const miasmicUnits = miasmicDraft?.round === room.snapshot.round ? miasmicDraft.units : [];
  const knightFoundations = knightFoundationOptions(room.snapshot, me);
  const questorisChoice = models.flatMap(model => model.owner === me ? questorisEnhancementOptions(room.snapshot, me, model.id) : [])
    .find(option => option.rule !== 'Pennant of Silvered Fury' || !!room.snapshot.fightActivation);
  const bondsmanChoice = bondsmanDraft && bondsmanOptions(room.snapshot, me, bondsmanDraft.source);
  const brandfastChoice = models.flatMap(model => model.owner === me ? votannYieldOptions(room.snapshot, me, model.id) : [])
    .find(option => room.snapshot.phase !== 4 || option.rule === 'Dead Reckoning' || !!room.snapshot.fightActivation);
  const votannDeployment = models.flatMap(model => model.owner === me ? votannDeploymentOptions(room.snapshot, me, model.id) : [])
    .find(option => !skippedVotannDeployment.includes(movementPhaseKey(room.snapshot) + ':' + option.key));
  const votannSelected = votannDeployment?.key === votannDeploymentDraft?.key ? votannDeploymentDraft?.selected ?? [] : [];
  const psionicPhase = movementPhaseKey(room.snapshot);
  const psionicOptions = psionicParasitismOptions(room.snapshot, me);
  const agentsPriority = agentsPriorityOptions(room.snapshot, me);
  const chaosMark = chaosMarkedEnemyOptions(room.snapshot, me);
  const huronMotivation = huronMotivationOptions(room.snapshot, me);
  const doctrineChoice = room.snapshot.phase === 1 && room.snapshot.active === me
    ? room.snapshot.models?.find(model => model.owner === me && model.position && model.wounds > 0 &&
      twistedDoctrineOption(room.snapshot, me, model.id)?.choose)
    : undefined;
  const deceivers = (room.snapshot.models ?? []).flatMap(model => model.owner === me && !model.position ?
    deceptorEnhancementOptions(room.snapshot, me, model.id).map(option => ({ source: model, ...option })) : []);
  const bileAugmentations = bileAugmentationOptions(room.snapshot, me);
  const delayedMutation = delayedMutationOptions(room.snapshot);
  const tactician = accomplishedTacticianWindow(room.snapshot);
  const tacticianChoices = tactician?.owner === me ? accomplishedTacticianOptions(room.snapshot, me, tactician.hits) : [];
  const decoys = decoyWindow && decoyTargetsOptions(room.snapshot, me, decoyWindow);
  const fightSupportNotices = [...new Map(models.flatMap(model => {
    const option = fightSupportOptions(room.snapshot, model.owner, model.id);
    return option ? [[option.key, option] as const] : [];
  })).values()];
  const mortarionNotice = (room.snapshot.pending?.type === 'shot' || room.snapshot.manualAttack) && models
    .map(model => mortarionReactionOptions(room.snapshot, model.owner, model.id)).find(option => !!option);
  const manualPackmates = room.snapshot.manualAttack ?
    krootPackmatesOptions(room.snapshot, room.snapshot.manualAttack.owner === 1 ? 2 : 1) : [];
  const manualDefenders = manualDefenceOptions(room.snapshot);
  const manualAdept = manualAdeptOmnissiahOptions(room.snapshot).filter(option => option.source.owner === me);
  const commanderNotices = room.snapshot.phase === 0 ? models.flatMap(model => {
    const option = commanderModeOptions(room.snapshot, model.owner, model.id);
    return option ? [{ model, option }] : [];
  }) : [];
  const treasonOwner = room.snapshot.phase === 2 ? models.find(model =>
    treasonOfTzeentchTargets(room.snapshot, model.owner, model.id).size)?.owner : undefined;
  const barrierSources = models.filter(model => psychicBarrierOption(room.snapshot, model.owner, model.id));
  const barrierOwner = barrierSources[0]?.owner;
  const gazeOwner = models.find(model => mephistonPowerOption(room.snapshot, model.owner, model.id, 'Transfixing Gaze'))?.owner;
  const counterstrategistOwner = room.snapshot.phase === 1 && room.snapshot.pending?.type === 'transition' ? models.find(model =>
    counterstrategistOptions(room.snapshot, model.owner, model.id))?.owner : undefined;
  const counterstrategist = counterstrategistDraft && counterstrategistOptions(room.snapshot, me, counterstrategistDraft.id);
  const explodingOptions = explodingDraft && explodingHorrorsOptions(room.snapshot, me, explodingDraft.id);
  const moraleNotices = room.snapshot.phase <= 1 || room.snapshot.phaseOpening ? [...new Map(models.flatMap(model => {
    const profile = boardModelProfile(room.snapshot, model);
    if (!profile) return [];
    return moraleAbilityOptions(room.snapshot, model.owner, model.id).map(option => [option.key, {
      owner: model.owner, rule: option.rule, name: model.unit, recovery: option.recovery,
    }] as const);
  })).values()] : [];
  const archonChoices = room.snapshot.phase === 0 && room.snapshot.round === 1
    ? [...new Map(own.filter(model => canSelectArchonsWill(room.snapshot, me, model.id))
      .map(model => [model.id.split('-').slice(0, 2).join('-'), model])).values()] : [];
  // A retained casualty is still present (including outside Fight), but
  // canActAsFighter is deliberately narrower than battlefield presence.
  const destroyed = [...models, ...(room.snapshot.splitCasualties ?? [])].filter(model => model.wounds === 0 &&
    !retainedOnBattlefield(room.snapshot, model) && !room.snapshot.officersAwaitingDemise?.includes(model.id));
  const ownLosses = new Map<string, number>();
  for (const model of destroyed) {
    if (model.owner === me) ownLosses.set(model.name, (ownLosses.get(model.name) ?? 0) + 1);
  }
  const markedForThreat = models.filter(model => marked.includes(model.id) && model.position && model.wounds > 0);
  const markedModels = markedForThreat.every(model => model.owner === me) ? markedForThreat : [];
  const modelsPerRow = rowCount === '' ? undefined : Number(rowCount);
  const validRowCount = modelsPerRow === undefined || Number.isInteger(modelsPerRow) && modelsPerRow > 0 && modelsPerRow <= 600;
  const enemy = models.find(model => model.id === inspected && model.owner !== me && model.position && model.wounds > 0);
  const ownArmy = room.snapshot.armies?.[me];
  const selectable = own.filter(model => freeEdit || model.wounds > 0 || model.position ||
    !isEmptyDedicatedTransport(room.snapshot, model));
  const current = selectable.find(model => model.id === selected);
  const diceModel = enemy ?? (current && current.wounds > 0 ? current : undefined) ??
    models.find(model => model.id === room.snapshot.dicePools?.[me]?.model && model.wounds > 0);
  const deployment = room.snapshot.setup?.deployment;
  const deployingModel = deployment?.next === me && deployment.drafting
    ? own.find(model => model.id.startsWith(deployment.drafting + '-') && model.position)
    : undefined;
  const currentUnit = current?.id.split('-').slice(0, 2).join('-');
  const sigilOptions = sigilOfExigenceOptions(room.snapshot, me);
  const sigil = sigilOptions.find(option => option.source.id === sigilDraft && option.unit === currentUnit);
  const pendingTunnel = room.snapshot.pendingTunnelMarker;
  const placingTunnel = !!pendingTunnel && pendingTunnel.owner === me && tunnelPlacement === pendingTunnel.unit;
  const tunnelOptions = currentUnit ? tunnelIngressOptions(room.snapshot, me, currentUnit) : [];
  const selectedTunnel = tunnelEntry?.unit === currentUnit && tunnelOptions.find(([id]) => id === tunnelEntry?.marker);
  const firstDeployment = !room.snapshot.firstPlayer && deployment?.next === me;
  const canInfiltrate = firstDeployment && !!currentUnit && hasInfiltrators(room.snapshot,
    own.filter(model => model.id.startsWith(currentUnit + '-') && model.wounds > 0));
  const canDeployGrid = !!current && firstDeployment && !deployment?.completed.includes(currentUnit!) &&
    (!deployment?.drafting || deployment.drafting === currentUnit) &&
    own.filter(model => model.id.startsWith(currentUnit + '-') && model.wounds > 0).length > 1;
  const routeIssues = current && destination ? (() => {
    const issuesFor = (model: BoardModels[number], position: BoardPoint, facing: number, path: BoardPoint[]) => {
      const scuttling = canScuttle(room.snapshot, model);
      const temporary = !!room.snapshot.firstPlayer && !room.snapshot.preBattle && room.snapshot.phase === 1 && room.snapshot.active === me;
      const traversal = temporary ? unrestrictedModelMovement(room.snapshot, model, 'move') :
        room.snapshot.phase === 3 ? unrestrictedModelMovement(room.snapshot, model, 'charge') : undefined;
      const throughTerrain = translocationShroud(room.snapshot, model.id) ? 'horizontal' : terrainBypassMode(traversal) || scuttling;
      const terrain = !activeLayout ? [] : temporary
        ? [...traceTemporaryMovement(activeLayout, model, position, facing, path, throughTerrain).issues,
          ...validateTerrain(activeLayout, { ...model, position: null }, position, facing, [])]
        : validateTerrain(activeLayout, model, position, facing, path, throughTerrain);
      if (activeSpecialAdvance(room.snapshot, model.id) === 'Transdimensional Displacement') {
        const clearance = displacementClearance(room.snapshot, model);
        if (enemyWithin(model, position, facing, models, clearance)) {
          terrain.push('Transdimensional Displacement требует позицию дальше ' + clearance + '″ от врага');
        }
      }
      if (temporary && normalMoveCrossesEnemy(room.snapshot, model, position, facing, path, traversal)) {
        terrain.push('Normal и Advance не позволяют двигаться сквозь эту модель противника');
      }
      const issue = scuttling && scuttlingMoveIssue(model, position, facing, path, models);
      return issue ? [...terrain, issue] : terrain;
    };
    const origin = current.position;
    if (!moveTogether || !origin) return issuesFor(current, destination, angle ?? current.angle ?? 0, waypoints);
    return own.filter(model => model.id.startsWith(currentUnit + '-') && model.wounds > 0).flatMap(model => {
      const base = model.position;
      if (!base) return [model.name + ' · Сначала выставьте модель'];
      const translate = (point: BoardPoint) => translatePosition(point, origin, base);
      return issuesFor(model, translate(destination), model.angle ?? 0, waypoints.map(translate))
        .map(issue => model.name + ' · ' + issue);
    });
  })() : [];
  const currentIndex = Number(currentUnit?.split('-')[1]);
  const closeEntries = current ? reserveArrivalMenuOptions(room.snapshot, me, current.id, !!override.trim()) : [];
  const closeEntryRule = closeEntry?.unit === currentIndex && closeEntries.includes(closeEntry.rule) ? closeEntry.rule : undefined;
  const movementMode = boardMovementMode(room.snapshot, me);
  const advancePhase = !!room.snapshot.firstPlayer && !room.snapshot.preBattle && !room.snapshot.finished &&
    !room.snapshot.finalScoring && room.snapshot.phase === 1 && room.snapshot.active === me;
  const advance = advancePhase && current ? advanceFor(room.snapshot, current.id) : undefined;
  const advanceUnavailable = advancePhase && current ? advanceIssue(room.snapshot, me, current.id) : 'Выберите свой отряд';
  const fixedAdvanceOption = advancePhase && current ? fixedAdvance(room.snapshot, current.id) : undefined;
  const counterstrategyCharge = (room.snapshot.phase === 1 || room.snapshot.phase === 4 && !!room.snapshot.outOfPhaseCharge?.unit) &&
    room.snapshot.pending?.type === 'transition' &&
    room.snapshot.pending.reaction === me && Object.entries(room.snapshot.charges ?? {}).some(([id, entry]) =>
      id.startsWith(me + '-') && entry.phase === movementPhaseKey(room.snapshot) && !!movementCountercharge(entry) && !entry.moved);
  const charge = current && (room.snapshot.phase === 3 || counterstrategyCharge) ? chargeFor(room.snapshot, current.id) : undefined;
  const charging = charge?.moved === false;
  const chargeReaction = (room.snapshot.phase === 3 || counterstrategyCharge) && room.snapshot.pending?.type === 'transition' &&
    room.snapshot.pending.reaction === me;
  const movingCountercharge = chargeReaction && own.some(model => model.position && model.wounds > 0 &&
    chargeFor(room.snapshot, model.id)?.moved === false);
  const fightMovement = currentFightMovement(room.snapshot);
  const repeatFighter = room.snapshot.riseToChallenge?.id;
  const fightMove = currentUnit && fightMovement?.next === me && fightMovement.eligible.includes(currentUnit) &&
    (!repeatFighter || current?.id === repeatFighter) &&
    !fightMovement.moved.includes(currentUnit) && !override.trim() ? fightMovement.step :
    currentUnit && !override.trim() && canOverrunFight(room.snapshot, currentUnit, me) ? 'overrun' : undefined;
  const consolidating = fightMove === 'consolidate';
  const pileStep = !!fightMove;
  const scoutMembers = currentUnit ? own.filter(model => model.wounds > 0 && model.id.startsWith(currentUnit + '-')) : [];
  const scoutLimit = scoutRange(room.snapshot, me, scoutMembers);
  const scoutStaging = scouting && !!scoutLimit && reforming && connected && !room.snapshot.pending;
  const fallBack = currentUnit && room.snapshot.phase === 1 ? fallBackFor(room.snapshot, currentUnit) : undefined;
  const retreatStaging = !!fallBack && !fallBack.moved && reforming && connected;
  const escapeHazards = room.snapshot.escapeHazards;
  const proximity = room.snapshot.proximityMove;
  const reactiveShot = activeProximityShot(room.snapshot, me);
  const retainedShotReady = reactiveShot?.source && room.snapshot.officersAwaitingDemise?.includes(reactiveShot.source);

  const worthyFoes = worthyFoeOptions(room.snapshot, me);
  const dreadfulFoes = dreadfulFoeOptions(room.snapshot, me);
  const haloOptions = haloOverrideOptions(room.snapshot, me);
  const canticOptions = canticThrallnetOptions(room.snapshot, me);
  const benedictionRequired = omnissiahBenedictionOptions(room.snapshot, me);
  const acquisitionTargets = acquisitionObjectiveOptions(room.snapshot, me);
  const vowedTargets = vowedObjectiveOptions(room.snapshot, me);
  const bombardment = radBombardmentOptions(room.snapshot, me);
  const conductor = conductorOfTormentOption(room.snapshot, me);
  const cunning = labyrinthineCunningOption(room.snapshot, me);
  const drugs = combatDrugOptions(room.snapshot, me);
  const contracts = murderousAgendaOptions(room.snapshot, me);
  const replacementContracts = murderousAgendaOptions(room.snapshot, me, true);
  const contractArchon = replacementContracts.length ? contractReplacementSource(room.snapshot, me) : undefined;
  const contractWindow = movementPhaseKey(room.snapshot);
  const [dismissedContract, dismissContract] = useState<string>();
  const leechbite = leechbitePlateOptions(room.snapshot, me)[0];
  const guiding = guidingPresenceOptions(room.snapshot, me)[0];
  const spiritGuide = spiritConclaveGuideOptions(room.snapshot, me)[0];
  const reprisalChoices = lethalReprisalOptions(room.snapshot, me);
  const lucidEye = lucidEyeOptions(room.snapshot, me)[0];
  const archraiderChoices = corsairArchraiderOptions(room.snapshot, me);
  const tauSupport = tauSupportOptions(room.snapshot, me)[0];
  const fulcrum = !room.snapshot.pending && room.snapshot.sadisticFulcrum?.phase === movementPhaseKey(room.snapshot) &&
    room.snapshot.sadisticFulcrum.source.startsWith(me + '-') ? sadisticFulcrumTargets(room.snapshot, me) : undefined;
  const selectedHaloTargets = haloTargets.filter(target => haloOptions?.targets.has(target)).slice(0, haloOptions?.limit);
  const animus = (room.snapshot.models ?? []).filter(model => model.owner === me)
    .flatMap(model => [...animusDamperOptions(room.snapshot, me, model.id)].map(([target, name]) => ({ id: model.id, target, name })));
  const hypersensoryOptions = useMemo(() => proximity?.owner === me && proximity.hypersensoryPaid === false
    ? hypersensoryScilliaTargets(room.snapshot, me, proximity.trigger).filter(target =>
      proximity.options.some(option => option.unit === target.unit)) : [], [room.snapshot, proximity, me]);
  const [hypersensoryDraft, setHypersensoryDraft] = useState<{ trigger: string; units: string[] }>();
  const hypersensoryWindow = retreatWindow + ':' + proximity?.trigger;
  const hypersensoryUnits = hypersensoryDraft?.trigger === hypersensoryWindow
    ? hypersensoryDraft.units.filter(unit => hypersensoryOptions.some(target => target.unit === unit)) : [];
  const selectHypersensoryUnit = (target: typeof hypersensoryOptions[number]) => {
    const pair = target.vanguard && hypersensoryUnits.length === 1 && hypersensoryOptions.some(option =>
      option.unit === hypersensoryUnits[0] && option.vanguard);
    const units = hypersensoryUnits.includes(target.unit) ? hypersensoryUnits.filter(unit => unit !== target.unit) :
      pair ? [...hypersensoryUnits, target.unit] : [target.unit];
    setHypersensoryDraft({ trigger: hypersensoryWindow, units });
  };
  const firstReaction = proximity?.options[0];
  const relicOptions = models.flatMap(model => matriarchRelicOption(room.snapshot, model.owner, model.id) ?? []);
  const relicSelection = relicDraft && relicOptions.find(option => option.source.id === relicDraft.id && option.source.owner === me);
  const ctanSelection = ctanDraft && ctanPowerOption(room.snapshot, me, ctanDraft.id);
  const phaseDefences = models.flatMap(model => phaseDefenceOption(room.snapshot, model.owner, model.id) ?? [])
    .filter(option => option.rule.name !== 'Dark Blessings');
  const smokeOffers = useMemo(() => [...new Map((room.snapshot.models ?? []).flatMap(model => {
    const offer = smokescreenOptions(room.snapshot, model.owner, model.id);
    return offer ? [[offer.unit, offer] as const] : [];
  })).values()], [room.snapshot]);
  const smokeOwner = smokeOffers[0]?.members[0]?.owner;
  const smokeThreats = useMemo(() => {
    const state = room.snapshot;
    const threats = new Map<string, Set<string>>();
    if (smokeOwner !== me) return threats;
    const pieces = fightGeometryModels(state);
    for (const shooter of state.models ?? []) {
      if (shooter.owner === me || !shooter.position || shooter.wounds <= 0 || unitShotThisPhase(state, shooter.id)) continue;
      const weapons = boardModelProfile(state, shooter)?.weapons?.filter(weapon => weapon.range !== null) ?? [];
      let geometry: ReturnType<typeof sightGeometry>;
      for (const { unit, members } of smokeOffers) {
        const inRange = weapons.filter(weapon => members.some(target => baseDistance(shooter, target) <= (weapon.range ?? 0) + 1e-7));
        if (!inRange.length) continue;
        geometry ??= sightGeometry(state.layout, pieces, shooter, shooter.id);
        // The models satisfying visibility and weapon range may be different members of the target unit.
        const detected = members.filter(target => !hiddenBeyondDetection(state, shooter, target, geometry, shooter.id));
        if (!detected.length || !detected.some(target => visibleToShooter(state, shooter, target, geometry, shooter.id)) &&
            !inRange.some(weapon => automaticWeaponAbilities(weapon)?.indirectFire)) continue;
        const names = threats.get(unit) ?? new Set<string>();
        names.add(shooter.unit);
        threats.set(unit, names);
      }
    }
    return threats;
  }, [room.snapshot, me, smokeOwner, smokeOffers]);
  const counterOwner = counteroffensiveOwner(room.snapshot);
  const counter = counteroffensiveOptions(room.snapshot, counterOwner);
  const counterTitle = counter?.choices.every(choice => choice.costs.every(cost => cost.stratagem)) ?
    counter.choices[0]?.costs[0]?.stratagem ?? 'Counteroffensive' : 'Counteroffensive';
  const reverberatingSummons = reverberatingSummonsOptions(room.snapshot);
  const watcher = watcherDamageOption(room.snapshot);
  const lordOfTheStorm = models.flatMap(model => lordOfTheStormOption(room.snapshot, model.owner, model.id) ?? []);
  const vulkanObjective = models.find(model => canSelectVulkanObjective(room.snapshot, model.owner, model.id));
  const fatedHeroes = models.filter(model => canSelectFatedHero(room.snapshot, model.owner, model.id));
  const frenzyOptions = helbruteFrenzyOptions(room.snapshot);
  const reactionTitle = firstReaction?.endFight || firstReaction?.mine || firstReaction &&
    (Object.hasOwn(reactiveMovementStratagems, firstReaction.rule) || !!shootingReactionStratagem(firstReaction.rule)) ||
    ['Inflamed Reprisal', 'Meet Any Challenge', 'Tactical Disembark', 'Airborne Insertion', 'Unleash Wrath', 'Servo-sentry',
    'Storm of Vengeance', 'Fiery Vengeance', 'Kroot Packmates', 'Exploit their Cowardice'].includes(firstReaction?.rule ?? '')
    ? firstReaction?.rule :
    [...battleFocusReactions, 'Temporal Surge'].find(rule => rule === firstReaction?.rule);
  const cabal = room.snapshot.cabalRitual;
  const snare = room.snapshot.spiritSnare?.[0];
  const regeneration = room.snapshot.commandRegeneration?.[0];
  const reanimation = room.snapshot.reanimation?.queue[0];
  const reanimationOwner = room.snapshot.reanimation?.owner;
  const offBoardOrbs = room.snapshot.pending?.type === 'transition' ? own.filter(model => !model.position).flatMap(model =>
    [...resurrectionOrbTargets(room.snapshot, me, model.id)].map(([unit, name]) => ({ id: model.id, unit, name }))) : [];
  const offBoardMedics = room.snapshot.phase === 0 ? new Map(own.filter(model => !model.position && model.wounds > 0 &&
    commandHealingOptions(room.snapshot, me, model.id).includes('Narthecium'))
    .map(model => [model.id.split('-').slice(0, 2).join('-'), model])) : new Map<string, BoardModels[number]>();
  const offBoardRestorations = room.snapshot.phase === 0 ? [...new Map(own.filter(model => !model.position && model.wounds > 0)
    .flatMap(model => commandModelRestorationOptions(room.snapshot, me, model.id).map(option => [option.key, option] as const))).values()] : [];
  const damagePending = room.snapshot.floatingDeath?.length || room.snapshot.floatingDeathDamage ||
    room.snapshot.deadlyDemise?.length || room.snapshot.deadlyDemiseDamage?.length || room.snapshot.cystMines ||
    room.snapshot.cystDamage || room.snapshot.burningSpray;
  const callous = !damagePending ? room.snapshot.callousSacrificeLoss : undefined;
  const callousEligible = callous && new Set(own.filter(model => model.position && model.wounds > 0 &&
    model.id.startsWith(callous.unit + '-') && (callous.cause !== 'Sorrowsyphon' || hasKeyword(model.keywords, 'POXWALKER', 'POXWALKERS'))).map(model => model.id));
  const repairBarge = !damagePending && !reanimation ? room.snapshot.repairBarge : undefined;
  const spiritLeech = spiritLeechChoice(room.snapshot);
  const horror = splitHorrorOption(room.snapshot);
  const placingHorror = horror?.owner === me ? horror : undefined;
  const postShotChoice = activePostShotChoice(room.snapshot);
  const paidPostShot = postShotChoice && postShotStratagem(postShotChoice.rule);
  const faithBattleShock = postShotChoice?.rule === 'Righteous Blows' || postShotChoice?.rule === 'Rites of Fire';
  const viciousBlades = postShotChoice?.rule === 'Vicious Blades';
  const prepaidPostShot = postShotChoice?.rule === 'A Trap Well Laid' || postShotChoice?.rule === 'Fever Visions' ||
    faithBattleShock || viciousBlades;
  const reprisal = paidPostShot && 'reprisal' in paidPostShot;
  const postShotPayments = paidPostShot && postShotChoice ? postShotStratagemPayments(room.snapshot, me, postShotChoice.source, postShotChoice.rule) :
    prepaidPostShot ? [{ label: '', discount: undefined }] : [];
  function battlefieldUnitLabel(unit: string, fallback: string) {
    const model = [...models, ...(room.snapshot.splitCasualties ?? [])].find(member => member.id.startsWith(unit + '-'));
    if (!model) return fallback;
    // Match the roster's numbering, even when only one of the same-named squads is eligible.
    const copies = [...new Set([...models, ...(room.snapshot.splitCasualties ?? [])]
      .filter(other => other.owner === model.owner && other.unit === model.unit)
      .map(other => other.id.split('-').slice(0, 2).join('-')))];
    return copies.length > 1 ? model.unit + ' №' + (copies.indexOf(unit) + 1) : model.unit;
  }
  const postShotTargets = postShotChoice?.owner === me ? postShotChoice.targets.flatMap(target => {
    const model = models.find(model => model.id.startsWith(target + '-') && model.position && model.wounds > 0);
    if (!model) return [];
    return [{ target, name: battlefieldUnitLabel(target, model.unit) }];
  }) : [];
  const reprisalModes = (target: string) => {
    if (!paidPostShot || !('snapUnlessHalfStrength' in paidPostShot) || !postShotChoice) return [undefined];
    const unit = postShotChoice.source.split('-').slice(0, 2).join('-');
    const normal = unitBelowHalfStrength(room.snapshot, unit, true);
    const enemy = models.filter(model => model.id.startsWith(target + '-') && model.position && model.wounds > 0);
    const canSnap = models.some(model => model.id.startsWith(unit + '-') && model.position && model.wounds > 0 &&
      enemy.some(member => baseDistance(model, member) <= 24 && visibleToShooter(room.snapshot, model, member)));
    return [...(canSnap ? ['snap' as const] : []), ...(normal ? ['normal' as const] : [])];
  };
  const drakolitheOption = !damagePending && room.snapshot.chargeBattleShock?.owner !== room.snapshot.active
    ? room.snapshot.drakolithe?.[0] : undefined;
  const drakolitheOwner = drakolitheOption?.unit.startsWith('1-') ? 1 : 2;
  const chargedShock = !drakolitheOption && !damagePending ? room.snapshot.chargeBattleShock : undefined;
  const chargeImpacts = !damagePending && !chargedShock && !drakolitheOption ? room.snapshot.chargeImpacts ?? [] : [];
  const chargeImpact = chargeImpacts[0];
  const combatEmbarkation = room.snapshot.combatEmbarkation;
  const combatBoarding = combatEmbarkation?.options[0];
  const paidCombatEmbarkation = combatEmbarkation?.owner === me && combatBoarding?.rule
    ? mechanisedAssaultEmbarkOptions(room.snapshot, me, combatBoarding.rule, combatEmbarkation.targets)
      .find(option => option.carrier.id === combatBoarding.transport) : undefined;
  const moveOut = mechanisedAssaultEmbarkOptions(room.snapshot, me, 'Move Out');
  const onToNext = mechanisedAssaultEmbarkOptions(room.snapshot, me, 'On to the Next');
  const chargeImpactTargets = (targets: string[]) => targets.flatMap(target => {
    const model = models.find(model => model.id.startsWith(target + '-') && model.wounds > 0 && model.position);
    return model ? [{ target, name: model.unit }] : [];
  });
  const chargedShockTargets = chargedShock?.owner === me ? chargedShock.targets.flatMap(target => {
    const model = models.find(model => model.id.startsWith(target + '-') && model.position && model.wounds > 0);
    return model ? [{ target, name: model.unit }] : [];
  }) : [];
  const proximityReady = proximity && !postShotChoice && !drakolitheOption && !chargedShock && !damagePending && !repairBarge && !reanimation;
  const moveImpact = !damagePending && !chargedShock && !chargeImpact && !drakolitheOption && !proximityReady && !repairBarge &&
    !reanimation ? room.snapshot.moveImpacts?.[0] : undefined;
  const moveImpactRule = moveImpactRules.find(rule => rule.name === moveImpact?.rule);
  const crossedMove = !!moveImpactRule && 'crossed' in moveImpactRule;
  const moveImpactPayments = moveImpact?.rule === 'Crushed Like Vermin' ? rosterStratagemPayments(room.snapshot, me,
    [moveImpact.source.split('-').slice(0, 2).join('-')], 1) : [{ label: '', discount: undefined }];
  const moveImpactTargets = moveImpact?.owner === me ? moveImpact.targets.flatMap(target => {
    const model = models.find(model => model.id.startsWith(target + '-') && model.wounds > 0 && model.position);
    return model ? [{ target, name: model.unit }] : [];
  }) : [];
  const proximityOption = proximityReady && proximity.owner === me ? proximity.options.find(option => option.unit === currentUnit) : undefined;
  const proximityPending = !!room.snapshot.pending && (!proximityOption || !proximityChoiceDuringTransition(room.snapshot, me, proximityOption.rule));
  const proximityCarrier = proximityReady && proximity.owner === me ? proximity.options.find(option => option.disembarking && option.transport) : undefined;
  const reactivePassengers = proximityCarrier?.transport ? (proximityCarrier.passenger ? [proximityCarrier.passenger] : proximityCarrier.rule === 'Fury Unleashed'
    ? furyUnleashedPassengers(room.snapshot, me, proximityCarrier.transport)
    : proximityPassengers(room.snapshot, me, proximityCarrier.transport)) : [];
  const reactiveLanding = current && proximityReady ? reactiveDisembarkOption(room.snapshot, me, current.id) : undefined;
  const reactiveArrival = connected && !!reactiveLanding;
  const proximityStaging = !!proximityOption?.limit && reforming && connected;
  const pileStaging = (pileStep && reforming) || scoutStaging || proximityStaging || retreatStaging;
  const pileMembers = pileStep ? own.filter(model => model.position && model.id.startsWith(currentUnit + '-') &&
    (!repeatFighter || model.id === repeatFighter) &&
    canActAsFighter(room.snapshot, model)).map(model => model.wounds ? model : { ...model, wounds: 1 }) :
    scoutStaging ? scoutMembers : proximityStaging || retreatStaging ? scoutMembers.filter(model => model.position) : [];
  const piousMarshal = fightMove === 'pileIn' ? pileMembers.find(model =>
    hasModelRule(boardModelProfile(room.snapshot, model) ?? { keywords: [] }, 'Pious Fervour')) : undefined;
  const pileDistanceFor = (model: BoardModels[number]) => fightMoveDistance(room.snapshot, model, fightMove === 'overrun' ? 3 : undefined);
  const pileDistance = Math.max(0, ...pileMembers.map(pileDistanceFor));
  const pileOptions = pileStep ? pileInTargets(room.snapshot, pileMembers, consolidating) : undefined;
  const objectives = consolidating ? consolidationObjectives(room.snapshot, pileMembers) : [];
  const normalOverrun = consolidating && !!currentUnit && !pileOptions?.mandatory &&
    rosterStratagemActive(room.snapshot, 'Overrun', currentUnit) && unitInSynapseRange(room.snapshot, me, currentUnit);
  const fightReadyModels = fightMovement?.next === me && !pileSelecting && !pileStaging ? new Set(own.filter(model => {
    const unit = model.id.split('-').slice(0, 2).join('-');
    return model.position && canActAsFighter(room.snapshot, model) && (!repeatFighter || model.id === repeatFighter) &&
      fightMovement.eligible.includes(unit) && !fightMovement.moved.includes(unit);
  }).map(model => model.id)) : undefined;
  const pileSelectedModels = new Set(pileChosen.flatMap(unit => pileOptions?.groups.get(unit)?.map(model => model.id) ?? []));
  const pileCandidates = pileSelecting ? new Set([...pileOptions?.groups.values() ?? []].flatMap(group => group.map(model => model.id))) : undefined;
  const pileDraftBoard = pileStaging ? models.map(model => formationMoves[model.id] ? {
    ...model, position: formationMoves[model.id].position, angle: formationMoves[model.id].angle ?? model.angle,
  } : model) : undefined;
  const pileSpatial = scoutStaging ? scoutDraftIssues(room.snapshot, pileMembers, scoutLimit!, formationMoves)
    : retreatStaging ? fallBackDraftIssues(room.snapshot, pileMembers, fallBack.mode, formationMoves)
    : proximityStaging ? proximityMoveIssues(room.snapshot, pileMembers, proximityOption.limit!, formationMoves, proximityOption.mode,
      proximityOption.surgeTarget, proximityOption.endFight, proximityOption.retreat, proximityOption.useMoveCharacteristic, proximityOption.tacticalAdvance)
    : pileStaging ? movementDraftIssues(room.snapshot, pileMembers, pileDistanceFor, formationMoves,
    movementPhaseKey(room.snapshot) + ':' + fightMove) : undefined;
  const pileAssessment = pileSpatial && pileStep ? pileInAssessment(room.snapshot, pileMembers, pileSpatial.after,
    pileChosen.length ? pileChosen : undefined, consolidating, pileObjective, fightMove === 'overrun' ? 3 : undefined) : undefined;
  if (pileSpatial && pileAssessment) for (const [id, issues] of pileAssessment.issues) {
    for (const issue of issues) pileSpatial.add(id, issue);
  }
  const legalPilePositions = pileSpatial && new Set(pileMembers.filter(model => !pileSpatial.issues.has(model.id)).map(model => model.id));
  const summonedOptions = summonedSlaughterOptions(room.snapshot, me);
  const summonedOrigin = summonedDraft?.unit === currentUnit && summonedOptions.find(option => option.unit === currentUnit)
    ?.origins.find(origin => origin.id === summonedDraft?.origin);
  const hyperphasicIngress = room.snapshot.hyperphasicRecall?.owner === me && room.snapshot.hyperphasicRecall.unit === currentUnit;
  const nativeIngressReady = !!summonedOrigin || hyperphasicIngress ||
    !!current && !current.position && rapidIngressOptions(room.snapshot, me, current.id).length > 0;
  const mandatoryIngress = assaultIngressPassengers(room.snapshot, me);
  const mandatoryPassenger = mandatoryIngress.some(({ unit }) => unit === currentUnit);
  const movementOpen = connected && !combatBoarding && !chargedShock && !chargeImpact && !moveImpact && !drakolitheOption && !room.snapshot.floatingDeathDamage && !escapeHazards &&
    !room.snapshot.fallBackStratagemStart &&
    !reanimation && !repairBarge &&
    (retreatStaging || proximityStaging || reactiveArrival || mandatoryPassenger || !proximityReady && (nativeIngressReady || movingCountercharge || (room.snapshot.phase === 3 && movementMode === 'normal'
    ? charging || !!override.trim()
    : movementMode === 'normal' || (movementMode === 'exception' && (!!override.trim() || !!fightMove && reforming ||
      !!(current && datasheetRedeployTarget(room.snapshot, me, current.id)))))));
  const canMoveUnit = (movementOpen || connected && !!fightMove) &&
    (!!room.snapshot.firstPlayer || room.snapshot.setup?.redeployment?.next === me);
  const demise = models.find(model => model.id === room.snapshot.deadlyDemise?.[0]);
  const animalisticRage = demise && animalisticRageOption(room.snapshot, me, demise);
  const spitefulDemise = spitefulDemiseOptions(room.snapshot, me).filter(option => !demise || option.last.id === demise.id);
  const spitefulDemiseKey = movementPhaseKey(room.snapshot) + ':' + spitefulDemise.map(option => option.last.id).join(',');
  const revenants = eternalRevenantOptions(room.snapshot, me);
  const revenantKey = movementPhaseKey(room.snapshot) + ':' + revenants.map(option => option.model.id).join(',');
  const hyperphasic = hyperphasicRecallOptions(room.snapshot, me);
  const hyperphasicKey = movementPhaseKey(room.snapshot) + ':' + hyperphasic.map(option => option.unit).join(',');
  const detonators = demise && !room.snapshot.deadlyDemiseDamage?.length ? detonatorOptions(room.snapshot, demise) : [];
  const demiseStratagem = demise && activeDeadlyDemiseStratagem(room.snapshot, demise);
  const demolition = models.find(model => model.id === room.snapshot.demolitionCharges?.[0]);
  const demiseDamage = room.snapshot.deadlyDemiseDamage?.[0];
  const demiseRecipients = demiseDamage ? mortalWoundTargets(room.snapshot, demiseDamage.target) : [];
  const trapped = demise && !demiseDamage ? trappedPassengerUnits(room.snapshot, demise) : [];
  const emergencyDamage = room.snapshot.emergencyDisembarkDamage;
  const canArrive = movementOpen && !!room.snapshot.firstPlayer && !room.snapshot.preBattle && (nativeIngressReady || movementMode === 'normal' && room.snapshot.phase === 1 ||
    room.snapshot.pending?.type === 'transition' && room.snapshot.pending.reaction === me);
  const formation = room.snapshot.setup?.formations?.[me];
  const draftBoard = models.map(model => {
    const placement = arriving[model.id];
    return placement ? { ...model, position: placement.position, angle: placement.angle } : model;
  });
  function carrierFor(model: BoardModels[number]) {
    const entry = formation?.passengers.find(entry => entry.unit === Number(model.id.split('-')[1]));
    return own.find(carrier => carrier.id === entry?.transport);
  }
  const cultPool = room.snapshot.cultAmbush;
  const infiltrationNotices = room.snapshot.phase === 0 ? models.flatMap(model => cultInfiltrationOptions(room.snapshot, model.owner, model.id) ?? []) : [];
  const infiltrationMarker = cultInfiltration && cultInfiltrationOptions(room.snapshot, me, cultInfiltration.id)?.markers.get(cultInfiltration.marker);
  const homerSetups = teleportHomerSetups(room.snapshot, me);
  const voxBeaconSetups = voxRelayBeaconSetups(room.snapshot, me);
  const homerOptions = room.snapshot.teleportHomerIngress === me ? teleportHomerOptions(room.snapshot, me) : [];
  const deffOptions = room.snapshot.deffFromShadowsIngress === me ? deffFromShadowsOptions(room.snapshot, me) : new Map<string, BoardModels[number]>();
  const saviour = room.snapshot.miraculousSaviourOwner === me ? miraculousSaviourOptions(room.snapshot, me) : undefined;
  const cultOffer = cultPool?.offers.find(entry => entry.owner === me);
  const cultMarkerPlacement = useMemo(() => cultOffer && findCultAmbushMarkerPlacement(room.snapshot, me), [cultOffer, room.snapshot, me]);
  const cultMarkers = cultPool?.ingress === me && room.snapshot.pending?.type === 'transition' && room.snapshot.pending.reaction === me
    ? cultAmbushIngressMarkers(room.snapshot, me) : [];
  const cultMarker = cultMarkers.find(([id]) => id === cultMarkerId)?.[1];
  const cultUnits = new Map(own.filter(model => !model.position && model.wounds > 0 && !room.snapshot.arrivals?.[model.id.split('-').slice(0, 2).join('-')])
    .flatMap(model => {
      const unit = model.id.split('-').slice(0, 2).join('-');
      return cultPool?.units[unit] ? [[unit, model] as const] : [];
    }));
  const cultStratagemChoices = cultPool?.ingress === me && room.snapshot.pending?.type === 'transition' && room.snapshot.pending.reaction === me ?
    [...cultUnits].flatMap(([unit, model]) => cultIngressStratagemOptions(room.snapshot, me, unit).map(option => ({ ...option, unit, model }))) : [];
  const chosenCultStratagem = cultStratagemChoices.find(option => option.unit === currentUnit &&
    option.unit === cultStratagem?.unit && option.rule === cultStratagem.rule);
  function placementIssue(model: BoardModels[number], position: BoardPoint, facing = 0) {
    if (sigil && model.id.startsWith(sigil.unit + '-')) {
      return sigilPlacementIssue(room.snapshot, model, position, facing, draftBoard.filter(piece =>
        !piece.id.startsWith(sigil.unit + '-') || !!arriving[piece.id]));
    }
    const scout = scoutReserveOption(room.snapshot, me, model.id);
    if (scout) return scoutReservePlacementIssue(room.snapshot, model, position, facing, scout.zone, draftBoard);
    const index = Number(model.id.split('-')[1]);
    const ambush = cultPool?.units[me + '-' + index];
    const reserve = formation?.reserves.includes(index);
    const carrier = carrierFor(model);
    const reactingPassenger = reactivePassengers.includes(me + '-' + index);
    const deff = deffOptions.has(me + '-' + index);
    const summoning = summonedOrigin && summonedDraft?.unit === me + '-' + index;
    const rapidPlacement = index === currentIndex && !!rapidIngress;
    if (reserve && !hyperphasicIngress && !rapidPlacement && !cultMarker && !chosenCultStratagem && !deff && !summoning && !override.trim() && (ambush ? battleTurnIndex(room.snapshot) <= ambush.turn :
        room.snapshot.round < 2 && !mayEnterReserveInFirstRound(room.snapshot, model.id))) return 'Выход из резерва ещё недоступен';
    if (!fitsBattlefield(model, position, facing)) return 'Модель выходит за границы поля';
    const overlap = overlapsAt(model, position, facing, draftBoard);
    if (overlap) return 'Позиция пересекается с моделью ' + overlap.name;
    const terrain = activeLayout && (!reactingPassenger && !deff && override.trim()
      ? solidTerrainAt(activeLayout, model, position, facing).map(feature => 'Позиция пересекает стену · ' + feature.name)
      : validateTerrain(activeLayout, model, position, facing, []));
    if (terrain?.length) return terrain[0];
    if (summoning) {
      if (!whollyNear(model, position, facing, summonedOrigin, 9)) return 'Summoned by Slaughter · модель должна быть целиком в пределах 9″';
      if (enemyWithin(model, position, facing, models, 6)) return 'Summoned by Slaughter · до противника должно быть больше 6″';
      return reservePlacementDenial(room.snapshot, model, position, facing);
    }
    if (selectedTunnel && currentIndex === index && !override.trim()) {
      return tunnelIngressPlacementIssue(room.snapshot, model, position, facing, selectedTunnel[1]);
    }
    if (chosenCultStratagem && ambush) return cultIngressStratagemPlacementIssue(room.snapshot, model, position, facing,
      chosenCultStratagem.rule, cultMarker ? cultAmbushMarkerToken(me, cultMarker.position) : undefined);
    if (cultMarker && ambush) return cultAmbushArrivalIssue(room.snapshot, model, position, facing, cultAmbushMarkerToken(me, cultMarker.position));
    if (saviour?.source.id === model.id && saviourTarget) return miraculousSaviourPlacementIssue(room.snapshot, model, position, facing, saviourTarget);
    if (homerUnit === me + '-' + index && homerOptions.some(([key]) => key === homerUnit)) {
      return enemyWithin(model, position, facing, models, 8) ? 'Teleport Homer · до противника должно быть больше 8″' :
        reservePlacementDenial(room.snapshot, model, position, facing);
    }
    if (rapidIngress?.beacon && !override.trim()) {
      return enemyWithin(model, position, facing, models, 8) ? 'Homing Beacon · до противника должно быть больше 8″' :
        reservePlacementDenial(room.snapshot, model, position, facing);
    }
    if (!reactingPassenger && !deff && override.trim()) return undefined;
    const { setup } = room.snapshot;
    const round = reserveIngressRound(room.snapshot, model.id);
    const deepStrike = formation?.deepStrike?.includes(index) || index === currentIndex &&
      (closeEntryRule === 'Standard Deep Strike' || closeEntryRule === 'Dark Apparitions' || closeEntryRule === 'Screaming Descent' ||
        closeEntryRule === 'Daring Riders' || closeEntryRule === 'Cosmic Precision' || closeEntryRule === 'Through The Veil');
    const openIngress = index === currentIndex && (closeEntryRule === 'Twisted Mirage' ||
      closeEntryRule === 'Tunnel Crawlers' && !!ambush);
    const assaulting = carrier && assaultIngressCarrier(room.snapshot, carrier);
    if (assaulting && enemyWithin(model, position, facing, models, 8)) return assaulting + ' · до противника должно быть больше 8″';
    if (!assaulting && (reserve || carrier && transportArrival(room.snapshot, carrier).justArrived &&
        room.snapshot.arrivals?.[carrier.id.split('-').slice(0, 2).join('-')]?.method === 'reserve' &&
        (reactingPassenger || (disembarkMode ?? 'rapid') === 'rapid'))) {
      const denial = reservePlacementDenial(room.snapshot, model, position, facing);
      if (denial) return denial;
      const gate = reserve && eternityGateOrigin(room.snapshot, model.id);
      if (gate) return eternityGatePlacementIssue(room.snapshot, model, position, facing, gate);
      const prescient = index === currentIndex && rapidIngress?.rule === 'prescient';
      const imposing = index === currentIndex && closeEntryRule === 'Imposing Arrival';
      const inherited = !reserve && carrier ? inheritedIngressPlacement(room.snapshot, carrier) : undefined;
      const edgeLimit = inherited ? inherited.edge : imposing ? 8 : !deepStrike && !openIngress && !prescient ? 6 : undefined;
      if (edgeLimit !== undefined && !strategicReserveEdgePlacement(model, position, facing, edgeLimit)) {
        return 'Поставьте модель целиком в пределах ' + edgeLimit + '″ от края поля; крупная база должна касаться края';
      }
      const distance = inherited?.enemy ?? closeDeepStrikeClearance(room.snapshot, index === currentIndex ? closeEntryRule : undefined,
        index === currentIndex && (closeEntryRule === 'Through The Veil' || closeEntryRule === 'Twisted Mirage') ?
          models.filter(member => member.id.startsWith(me + '-' + index + '-') && member.wounds > 0) : [model], prescient);
      if (reserve && deepStrike && hasModelRule(boardModelProfile(room.snapshot, model) ?? { keywords: [] }, 'Death Approaches')) {
        const issue = deathApproachesIssue(room.snapshot, model, position, facing);
        if (issue) return issue;
      } else if (enemyWithin(model, position, facing, models, distance)) {
        return 'До противника должно быть больше ' + distance + '″ по горизонтали';
      }
      const enemyZone = setup?.defender === me ? activeLayout?.zones?.attacker : activeLayout?.zones?.defender;
      const outflank = reserve && canOutflankIntoEnemyZone(room.snapshot, model.id);
      if ((inherited?.avoidEnemyZone ?? (!deepStrike && !openIngress && !prescient && !imposing && !outflank && round < 3)) &&
          enemyZone && touchesZone(model, position, facing, enemyZone)) {
        return 'До третьего раунда нельзя выставляться в зоне противника';
      }
    }
    if (!carrier) return undefined;
    if (carrier.id === demise?.id && trapped.includes(model.id.split('-').slice(0, 2).join('-'))) {
      return emergencyDisembarkPlacementIssue(model, position, facing, carrier);
    }
    if (!carrier.position || carrier.wounds <= 0) return 'Транспорт должен быть на поле';
    const { moved } = transportArrival(room.snapshot, carrier);
    const landing = reactingPassenger ? reactiveDisembarkOption(room.snapshot, me, model.id) : undefined;
    const reactionMode = landing?.mode;
    const wide = disembarkMode === 'aggressive' && aggressiveDisembarkationOptions(room.snapshot, me, model.id)?.withinOnly;
    const selectedMode = mantaDisembarkRequiresCombat(room.snapshot, carrier) || combatDisembarkOption(room.snapshot, me, model.id)?.rolled ? 'combat' :
      reactionMode === 'tactical' && disembarkMode === 'combat' ? 'combat' : reactionMode ?? (wide ? undefined : disembarkMode);
    return disembarkIssues(model, position, facing, carrier, selectedMode === 'assault' || selectedMode === 'shock' ? 'rapid' :
      selectedMode ?? (moved ? 'rapid' : 'tactical'),
      models, landing?.distance ?? raiderDisembarkDistance(room.snapshot, carrier.id, model.id.split('-').slice(0, 2).join('-')), wide)[0];
  }
  function checkDeployment(moves: FormationMove[], grid = false) {
    const byId = new Map(moves.map(move => [move.id, move]));
    const placed = models.map(model => {
      const move = byId.get(model.id);
      return move ? { ...model, position: move.position, angle: move.angle ?? model.angle ?? 0 } : model;
    });
    const exception = !grid && !!override.trim();
    for (const model of models) {
      const move = byId.get(model.id);
      if (!move) continue;
      const facing = move.angle ?? model.angle ?? 0;
      if (!fitsBattlefield(model, move.position, facing)) return 'Модель выходит за границы поля';
      const overlap = !exception && overlapsAt(model, move.position, facing, placed);
      if (overlap) return 'Позиция пересекается с моделью ' + overlap.name;
      if (activeLayout) {
        if (exception) {
          const wall = solidTerrainAt(activeLayout, model, move.position, facing)[0];
          if (wall) return 'Конечная позиция пересекает твёрдую секцию · ' + wall.name;
        } else {
          const terrain = validateTerrain(activeLayout, grid ? { ...model, position: null } : model, move.position, facing,
            move.waypoints ?? [])[0];
          if (terrain) return terrain;
        }
      } else if (!exception && (move.position.z ?? 0) > 0) {
        return 'Выберите раскладку с площадками';
      }
    }
    if (exception) return;
    for (const unit of new Set(moves.map(move => move.id.split('-').slice(0, 2).join('-')))) {
      const zone = deploymentZoneIssue(room.snapshot, me, unit, placed);
      if (zone) return zone;
    }
  }
  function placeGrid(id: string, position: BoardPoint, facing = angle) {
    if (!validRowCount) {
      setError('Укажите целое число моделей в ряду');
      return;
    }
    const anchor = own.find(model => model.id === id && model.wounds > 0);
    if (!anchor) return;
    const unit = id.split('-').slice(0, 2).join('-') + '-';
    const members = [anchor, ...own.filter(model => model.id !== id && model.id.startsWith(unit) && model.wounds > 0)];
    const positions = gridPositions(members, position, modelsPerRow, facing);
    if (checkDeployment(members.map((model, index) => ({ id: model.id, position: positions[index], angle: facing })), true)) return;
    clearSelection();
    act({ type: 'deployGrid', id, position, modelsPerRow, angle: facing });
  }

  const droppedOnField = (id: string, position: BoardPoint, wholeUnit = false) => {
    const model = own.find(entry => entry.id === id && entry.wounds > 0 && !entry.position);
    const key = id.split('-').slice(0, 2).join('-');
    if (model && connected && trapped.includes(key)) { stageArrival(model, position); return; }
    if (!model || !movementOpen) return;
    if (scoutReserveOption(room.snapshot, me, id)) { stageArrival(model, { ...position, z: level }); return; }
    const index = Number(key.split('-')[1]);
    const offBoard = formation?.reserves.includes(index) || formation?.passengers.some(entry => entry.unit === index);
    const facing = selected === id ? angle : arriving[id]?.angle;
    if (offBoard) {
      if (canArrive && room.snapshot.firstPlayer && !room.snapshot.arrivals?.[key]) {
        stageArrival(model, { ...position, z: level }, facing);
      }
    } else {
      selectModel(id);
      const members = own.filter(entry => entry.id.startsWith(key + '-') && entry.wounds > 0);
      if (wholeUnit && firstDeployment && members.length > 1) placeGrid(id, position, facing ?? 0);
      else if (!firstDeployment || !checkDeployment([{ id, position, angle: facing }])) {
        act({ type: 'placeModel', id, position, angle: facing, override: override.trim() || undefined });
      }
    }
  };
  const focused = enemy ?? current;
  const selection = markedForThreat.length > 1 ? markedForThreat : focused ? [focused] : [];
  const showField = !!(activeLayout || room.snapshot.firstPlayer || (available?.length === 0 && room.snapshot.setup?.defender));
  useEffect(() => {
    if (!showField || levels.length < 2) return;
    function changeLevel(event: KeyboardEvent) {
      const direction = event.code === 'BracketLeft' ? -1 : event.code === 'BracketRight' ? 1 : 0;
      const target = event.target;
      if (!direction || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          document.querySelector('dialog:modal, .table-drawer:not([hidden])') ||
          (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select')))) return;
      event.preventDefault();
      setLevel(current => levels[Math.max(0, Math.min(levels.length - 1, Math.max(0, levels.indexOf(current)) + direction))]);
    }
    window.addEventListener('keydown', changeLevel);
    return () => window.removeEventListener('keydown', changeLevel);
  }, [showField, levels]);
  const activeSecondary = secondaryArea && room.snapshot.missions?.players?.[secondaryArea.player]?.active.includes(secondaryArea.card)
    ? secondaryArea : undefined;
  const secondaryGuide = activeSecondary && secondaryAreas(room.snapshot, activeSecondary.player, activeSecondary.card);
  const secondaryName = room.snapshot.missions?.pack.secondary.find(card => card.id === activeSecondary?.card)?.name;
  const reserve = formation?.reserves.includes(currentIndex);
  const scoutIngress = current && scoutReserveOption(room.snapshot, me, current.id);
  const combatLanding = current && combatDisembarkOption(room.snapshot, me, current.id);
  const aggressiveLanding = current && aggressiveDisembarkationOptions(room.snapshot, me, current.id);
  const aggressivePayment = aggressiveLanding?.payments.find(payment => payment.discount) ?? aggressiveLanding?.payments[0];
  const suggestedTactical = combatLanding?.tactical || undefined;
  const passenger = formation?.passengers.some(entry => entry.unit === currentIndex);
  const emergencyArrival = !!currentUnit && connected && trapped.includes(currentUnit);
  const cultIngress = (!!cultMarker || !!chosenCultStratagem) && !!currentUnit && cultUnits.has(currentUnit);
  const homerIngress = !!currentUnit && homerUnit === currentUnit && homerOptions.some(([key]) => key === currentUnit);
  const deffIngress = !!currentUnit && deffOptions.has(currentUnit);
  const saviourIngress = !!saviour && current?.id === saviour.source.id && !!saviourTarget;
  const specialIngress = cultIngress || homerIngress || deffIngress || saviourIngress || hyperphasicIngress || !!summonedOrigin;
  const rapidOptions = reserve && !specialIngress && current ? rapidIngressOptions(room.snapshot, me, current.id) : [];
  const rapidWindow = !!reserve && !specialIngress && (rapidOptions.length > 0 ||
    room.snapshot.phase === 1 && room.snapshot.active !== me &&
    room.snapshot.pending?.type === 'transition' && room.snapshot.pending.reaction === me);
  const rapidOptionKey = (option: typeof rapidOptions[number]) => option.rule + ':' + (option.beacon ?? option.discount ?? '');
  const rapidIngress = rapidOptions.find(option => ingressChoice?.unit === currentUnit && ingressChoice?.option === rapidOptionKey(option)) ?? rapidOptions[0];
  const cultReserve = currentUnit ? cultPool?.units[currentUnit] : undefined;
  const waiting = !!sigil || emergencyArrival || reactiveArrival || specialIngress || !!scoutIngress ||
    (canArrive && !!room.snapshot.firstPlayer && currentUnit && (reserve || passenger) && !room.snapshot.arrivals?.[currentUnit]);
  const unitModels = waiting ? own.filter(model => model.id.startsWith(currentUnit + '-') && model.wounds > 0) : [];
  const closestEmergencyLanding = emergencyArrival && demise && unitModels.length === 1 ?
    emergencyCircularLanding(room.snapshot, unitModels[0], demise) : undefined;
  const draftPlacements = unitModels.flatMap(model => arriving[model.id] ? [arriving[model.id]] : []);
  const carrier = waiting && !sigil && current ? carrierFor(current) : undefined;
  const carrierProfile = carrier && boardModelProfile(room.snapshot, carrier);
  const carrierMovement = carrier && transportArrival(room.snapshot, carrier);
  const assaultRamp = carrier && currentUnit && assaultRampMode(room.snapshot, carrier, currentUnit);
  const assaultVehicle = carrier && currentUnit && assaultVehicleMode(room.snapshot, carrier, currentUnit);
  const rapidDeployment = assaultVehicle === 'shock' && carrierProfile && hasModelRule(carrierProfile, 'Rapid Deployment');
  const assaultRule = carrierProfile && hasModelRule(carrierProfile, 'Aerial Assault') ? 'Aerial Assault' :
    carrierProfile && hasModelRule(carrierProfile, 'Gut Hatch') ? 'Gut Hatch' : 'Assault Ramp';
  const mantaCombat = carrier && mantaDisembarkRequiresCombat(room.snapshot, carrier) && !override.trim();
  const wideDisembarkation = disembarkMode === 'aggressive' && aggressiveLanding?.withinOnly;
  const selectedDisembarkMode = wideDisembarkation ? 'aggressive' : rapidDeployment && !override.trim() ? 'shock' : mantaCombat || combatLanding?.rolled ? 'combat' :
    reactiveLanding ? reactiveLanding.mode === 'tactical' && disembarkMode === 'combat' ? 'combat' : reactiveLanding.mode : disembarkMode;
  const mode = (wideDisembarkation ? reactiveLanding?.mode : selectedDisembarkMode) ?? (carrierMovement?.moved ? 'rapid' : 'tactical');
  const invalidDraft = unitModels.map(model => {
    const entry = arriving[model.id];
    return entry && placementIssue(model, entry.position, entry.angle);
  }).find(Boolean);
  const regionalIngressIssue = closeEntryRule && draftPlacements.length === unitModels.length
    ? closeDeepStrikeRegionIssue(room.snapshot, me, closeEntryRule, draftPlacements) : undefined;
  const arrivalReadiness = invalidDraft ?? regionalIngressIssue ?? (carrier && !emergencyArrival && !reactiveArrival && !override.trim()
    ? currentUnit && room.snapshot.embarkedAtPhase?.[currentUnit] === movementPhaseKey(room.snapshot)
      ? 'Нельзя высаживаться в фазу посадки в транспорт' : advancedTransportDisembarkIssue(room.snapshot, carrier, currentUnit) : undefined) ??
    (rapidWindow && !rapidIngress && !override.trim() ? 'Rapid Ingress недоступна для этого отряда' : undefined) ?? (reserve && !hyperphasicIngress && !rapidIngress && !scoutIngress && !cultIngress && !deffIngress && !summonedOrigin && !override.trim() &&
    (cultReserve ? battleTurnIndex(room.snapshot) <= cultReserve.turn :
      room.snapshot.round < 2 && (!current || !mayEnterReserveInFirstRound(room.snapshot, current.id)))
    ? 'Выход из резерва доступен со второго раунда' : undefined);
  const automaticDisembark = !!(waiting && current && !reserve && !sigil && !scoutIngress && !specialIngress &&
    (passenger || emergencyArrival || reactiveArrival));
  const beastscentAvailable = !!(automaticDisembark && current && passenger && !reactiveArrival && !emergencyArrival &&
    !override.trim() && beastscentOption(room.snapshot, me, current.id));
  const arrivalReady = !!(connected && current && unitModels.length && draftPlacements.length === unitModels.length &&
    !arrivalReadiness && !(combatLanding && selectedDisembarkMode === 'combat' && (!combatLanding.rolled || emergencyDamage)) &&
    !(emergencyArrival && (emergencyDamage || !room.snapshot.emergencyDisembarkHazards?.[demise?.id + ':' + currentUnit])));
  function arrivalAction(model: BoardModels[number], goldenLight?: { discount?: string }): Command['action'] {
    return sigil ? { type: 'resolveSigilOfExigence', id: sigil.source.id, placements: draftPlacements } :
      scoutIngress ? { type: 'scoutReserve', id: model.id, placements: draftPlacements } : { type: 'arriveUnit', id: model.id, placements: draftPlacements,
      mode: specialIngress || rapidWindow || selectedTunnel ? undefined : selectedDisembarkMode,
      disembarkDiscount: selectedDisembarkMode === 'aggressive' ? aggressivePayment?.discount : undefined,
      beastscent: beastscentAvailable && beastscentUnit === currentUnit ? true : undefined,
      goldenLight,
      closeDeepStrike: specialIngress || rapidWindow || selectedTunnel ? undefined : closeEntryRule,
      tunnelMarker: !override.trim() && selectedTunnel ? selectedTunnel[0] : undefined,
      rapidIngress: rapidIngress && !override.trim() ? { rule: rapidIngress.rule, beacon: rapidIngress.beacon, discount: rapidIngress.discount } : undefined,
      teleportHomer: homerIngress ? true : undefined, cultMarker: cultIngress ? cultMarkerId : undefined,
      cultIngressStratagem: chosenCultStratagem?.rule,
      deffFromShadows: deffIngress ? true : undefined,
      miraculousSaviour: saviourIngress ? saviourTarget : undefined,
      summonedSlaughter: summonedOrigin && summonedDraft ? { origin: summonedOrigin.id, discount: summonedDraft.discount } : undefined,
      override: reactiveArrival || specialIngress ? undefined : override.trim() || undefined };
  }

  useEffect(() => {
    if (!automaticDisembark || !arrivalReady || !current) {
      submittedDisembark.current = undefined;
      return;
    }
    const action = arrivalAction(current);
    const key = JSON.stringify([room.code, rollbackVersion, action]);
    if (submittedDisembark.current === key) return;
    submittedDisembark.current = key;
    act(action);
  });
  function stageArrival(model: BoardModels[number], position: BoardPoint, facing?: number) {
    const key = model.id.split('-').slice(0, 2).join('-');
    const issue = placementIssue(model, position, facing);
    if (issue) {
      if (selected !== model.id) selectModel(model.id);
      setError(issue);
      return;
    }
    const next = own.find(entry => entry.id !== model.id && entry.id.startsWith(key + '-') &&
      entry.wounds > 0 && (sigil || !entry.position) && !arriving[entry.id]);
    selectModel(next?.id ?? model.id);
    setError('');
    setArriving(previous => ({ ...previous, [model.id]: { id: model.id, position: { ...position, z: position.z ?? 0 }, angle: facing } }));
  }
  const cystMines = room.snapshot.cystMines;
  const neuroloidOptions = neuroloidDraft ? neuroloidTargets(room.snapshot, me, neuroloidDraft.id) : undefined;
  const shockSourceRules = {
    useHarbingerOfDespair: { title: 'Harbinger of Despair', targets: harbingerOfDespairTargets },
    useNeuralDisruption: { title: 'Neural Disruption', targets: neuralDisruptionTargets },
    useNeocapacitorShields: { title: 'Neocapacitor Shields', targets: neocapacitorTargets },
  };
  const shockRule = shockSource && shockSourceRules[shockSource.type];
  const shockOptions = shockSource && shockRule?.targets(room.snapshot, me, shockSource.id);
  const neuralSources = own.filter(model => neuralDisruptionTargets(room.snapshot, me, model.id).size);
  const rileOptions = rileSource ? rileMovementOptions(room.snapshot, me, rileSource) : undefined;
  const bannerOptions = bannerDraft ? makariBannerTargets(room.snapshot, me, bannerDraft.id) : undefined;
  const repairs = repairSource ? repairOptions(room.snapshot, me, repairSource) : undefined;
  const samples = revivalDraft?.ability === 'useChoiceSamples' ? choiceSamplesOptions(room.snapshot, me, revivalDraft.source) : undefined;
  const willOfIron = room.snapshot.willOfIron?.filter(entry => entry.roll) ?? [];
  const divineIntervention = divineInterventionOption(room.snapshot);
  const postmortality = divineInterventionOption(room.snapshot, true);
  const stagedDeath = divineInterventionOption(room.snapshot, 'Staged Death');
  const gildedChampion = gildedChampionOptions(room.snapshot, me)[0];
  const empGrenades = empGrenadeOptions(room.snapshot, me);
  const thousandSonsResponse = thousandSonsChargeResponse(room.snapshot, me);
  const transmutations = blessedTransmutationOptions(room.snapshot, me);
  const gifts = giftOfChangeOptions(room.snapshot, me);
  const faithShield = shieldOfFaithOptions(room.snapshot);
  const divineReturn = willOfIron.find(entry => entry.rule === 'Divine Intervention' || entry.rule === 'Postmortality');
  const [divineDice, setDivineDice] = useState<{ model: string; dice: number[] }>();
  const divineDiscard = divineIntervention && divineDice?.model === divineIntervention.model.id ? divineDice.dice : [];
  const inevitable = inevitableDeathOption(room.snapshot);
  const placeInevitableDeath = () => {
    if (inevitable?.model.owner !== me) return;
    setRevivalDraft({ source: inevitable.model.id, target: inevitable.model.id, ability: 'resolveInevitableDeath',
      name: 'Inevitable Death', position: inevitable.entry.nearest });
  };
  const relocation = revivalDraft?.ability === 'resolveInevitableDeath';
  const repositioningModel = relocation && inevitable?.model.id === revivalDraft.source ? inevitable.model :
    revivalDraft?.ability === 'placeWillOfIron' && willOfIron.some(entry => entry.id === revivalDraft.source)
    ? own.find(model => model.id === revivalDraft.source) : undefined;
  const revivalChoices = revivalDraft && (revivalDraft.ability === 'useTearsOfIsha' ? tearsOfIshaOptions(room.snapshot, me, revivalDraft.source)
    : revivalDraft.ability === 'useNarthecium' ? nartheciumOptions(room.snapshot, me, revivalDraft.source)
    : revivalDraft.ability === 'resolveReanimation' && reanimation?.unit === revivalDraft.source
      ? reanimationTargets(room.snapshot, revivalDraft.source) : repositioningModel ? new Map([[repositioningModel.id, { model: repositioningModel, revive: true }]]) :
        samples?.targets);
  const revivalTarget = revivalDraft?.target ? revivalChoices?.get(revivalDraft.target) : undefined;
  const revivalPosition = revivalDraft?.position;
  const placingRevived = revivalTarget?.revive;
  const revivalBoard = placingRevived && revivalPosition ? models.map(model => model.id === revivalTarget.model.id
    ? { ...model, position: revivalPosition, wounds: relocation ? model.wounds : revivalDraft?.ability === 'resolveReanimation' && !reanimation?.fullModels ? 1 :
      revivalDraft?.ability === 'placeWillOfIron' ? destructionRevivalWounds(room.snapshot, model) : model.maxWounds } : model) : undefined;
  const offboardNarthecia = own.filter(model => !model.position && nartheciumOptions(room.snapshot, me, model.id).size);
  const offboardFleshcraft = own.filter(model => !model.position && fleshcraftOptions(room.snapshot, me, model.id)?.source.id === model.id);
  const offboardDarkRitual = own.filter(model => !model.position && darkRitualOption(room.snapshot, me, model.id));
  const offboardDoctrines = own.filter(model => !model.position).flatMap(model => {
    const option = unitDoctrineOptions(room.snapshot, me, model.id);
    return option ? [{ model, rule: option.rule, targets: !!option.targets }] : [];
  });
  const offboardShadowTargets = own.filter(model => !model.position).flatMap(model => [...masterOfShadowsTargets(room.snapshot, me, model.id)]
    .map(([target, name]) => ({ model, target, name })));
  const offboardUnitHealing = own.filter(model => !model.position).flatMap(model => {
    const option = commandUnitHealingOption(room.snapshot, me, model.id);
    return option?.offboard ? [{ model, option }] : [];
  });
  const offboardDatasmiths = own.filter(model => !model.position && kastelanProtocolOption(room.snapshot, me, model.id));
  const offboardShackles = own.filter(model => !model.position && momentShackleOption(room.snapshot, me, model.id));
  const offboardPsychic = own.filter(model => !model.position).flatMap(model => unitPsychicOptions(room.snapshot, me, model.id)
    .map(option => ({ model, option })));
  const shackleLabels = { axe: 'Watcher’s Axe +3 A', invulnerable: '3+ Invulnerable Save' };
  const fightStanceLabels = { strength: '+1 Strength', toughness: '+1 Toughness', hitBonus: '+1 к попаданию', hitPenalty: 'Враг получает −1 к попаданию' };
  const shieldOwners = new Map(models.filter(model => neocapacitorTargets(room.snapshot, model.owner, model.id).size)
    .map(model => [model.id.split('-').slice(0, 2).join('-'), model]));
  const fulgrimChoices = models.filter(model => canSelectFulgrimMode(room.snapshot, model.owner, model.id));
  const cystSource = cystMines && models.find(model => model.id === cystMines.id && model.owner === me);
  const mineDraft = cystSource ? (minePose?.id === cystSource.id ? minePose : { id: cystSource.id }) : minePose;
  const mucolid = mineDraft?.mucolid;
  const mineRange = mucolid ? 18 : 48;
  const mineAbility = cystSource ? 'Spore Mine Cysts' : mucolid ? 'Seed Mucolids' : 'Seed Spore Mines';
  const mineSources = cystSource ? [cystSource] : mineDraft ? seedSporeMinesModels(room.snapshot, me, mineDraft.id, mucolid) : [];
  const cystDamage = room.snapshot.cystDamage;
  const cystRecipients = cystDamage ? mortalWoundTargets(room.snapshot, cystDamage.target) : [];
  const floatingMine = room.snapshot.models?.find(model => model.id === room.snapshot.floatingDeath?.[0]);
  const floatingDamage = room.snapshot.floatingDeathDamage;
  const floatingRecipients = floatingDamage ? mortalWoundTargets(room.snapshot, floatingDamage.target, floatingDamage.offboard) : [];
  const placingMines = !!mineDraft && (!!cystSource || !seedSporeMinesIssue(room.snapshot, me, mineSources, mucolid));
  const mineCount = cystSource && cystMines ? cystMines.count : mucolid ? 1 : mineSources.length;
  const minePreview = placingMines ? sporeMineTokens(room.snapshot, me, Array.from({ length: mineCount }, () => null), mucolid) : [];
  const stagedMines = placingMines && mineDraft.positions ? sporeMineTokens(room.snapshot, me, mineDraft.positions, mucolid) : [];
  const infection = parasiticInfectionOption(room.snapshot);
  const infectionSource = infection?.owner === me ? models.find(model => model.id === infection.source && model.position) : undefined;
  const ripperCount = infection?.count ?? 0;
  const placingRippers = !!infectionSource && ripperCount > 0;
  const rippers = placingRippers ? ripperSwarmTokens(room.snapshot, me, ripperPositions) : [];
  const ripperPreview = placingRippers && ripperPositions.length < ripperCount ?
    ripperSwarmTokens(room.snapshot, me, [...ripperPositions, null]).slice(-1) : [];
  const placementPreview = placingRevived && !revivalPosition ? { models: [{ ...revivalTarget.model, wounds: revivalTarget.model.maxWounds }],
    angle: revivalTarget.model.angle ?? 0 } : placingRippers ? { models: ripperPreview, angle: 0 } : placingMines ? { models: minePreview, angle: 0 } : movementOpen && current &&
    (waiting || firstDeployment && (!deployment?.drafting || deployment.drafting === currentUnit) &&
      !deployment?.completed.includes(currentUnit!) && (!current.position || canDeployGrid && gridDeployment))
    ? canDeployGrid && gridDeployment && validRowCount
      ? { models: [current, ...own.filter(model => model.id !== current.id && model.wounds > 0 &&
        model.id.startsWith(currentUnit + '-'))], angle: Number.isFinite(angle) ? angle! : 0, modelsPerRow }
      : { models: [current], angle: Number.isFinite(angle) ? angle! : current.angle ?? 0 }
    : undefined;
  const groupMarked = markedModels.length > 1;
  const guideAnchor = groupMarked ? markedModels.find(model => model.id === selected) ?? markedModels[0] : current;
  const guideMembers = groupMarked ? markedModels : own.filter(model => model.position && model.wounds > 0 &&
    model.id.startsWith(currentUnit + '-'));
  const rotationGroup = markedModels.length ? markedModels : moveTogether || charging && chargeGroup ? guideMembers : undefined;
  const movePhase = movementPhaseKey(room.snapshot);
  function movementEntries(members: BoardModels) {
    return members.map(model => {
      const key = model.id.split('-').slice(0, 2).join('-');
      const arrival = room.snapshot.arrivals?.[key];
      const thisTurn = arrival?.round === room.snapshot.round && arrival.active === room.snapshot.active;
      const phase = room.snapshot.phase;
      const blocked = thisTurn && (arrival.method === 'reserve' || arrival.rapid) && phase < 3 ||
        phase === 3 && transportDisembarkBlocksCharge(room.snapshot, key);
      const modelCharge = chargeFor(room.snapshot, model.id);
      const movement = movementCharacteristic(room.snapshot, model, !retreatStaging && !proximityStaging && !scoutStaging && !pileStaging);
      const displacement = activeSpecialAdvance(room.snapshot, model.id) === 'Transdimensional Displacement';
      const limit = displacement ? Infinity : retreatStaging ? movement : proximityStaging ?
        proximityOption.useMoveCharacteristic ? movement + (proximityOption.tacticalAdvance ?? 0) : proximityOption.limit! :
        scoutStaging ? scoutLimit! : pileStaging ? pileDistanceFor(model) : modelCharge && !modelCharge.moved ? chargeLimit(modelCharge) :
        movement + (advancePhase ? advanceFor(room.snapshot, model.id) ?? 0 : 0);
      const reactionCharge = movementCountercharge(modelCharge);
      const retreat = retreatStaging || proximityStaging && proximityOption.endFight === 'retreat' && !!proximityOption.retreat;
      const spentPhase = retreat ? 'fall-back' : proximityStaging ? 'proximity-reaction' :
        pileStaging && fightMove ? movePhase + ':' + fightMove : reactionCharge ? movePhase + ':' + reactionCharge : movePhase;
      const traversal = unrestrictedModelMovement(room.snapshot, model, room.snapshot.phase === 3 ? 'charge' : 'move');
      const bypass = (traversal?.rule === 'Aggressive Advance' || traversal?.rule === 'Fire Riders') &&
        (pileStaging || scoutStaging || proximityStaging && proximityOption.surge) ?
        false : terrainBypassMode(traversal);
      return { model, remaining: blocked ? 0 : Math.max(0, limit - movementSpent(model, spentPhase)),
        enemyClearance: displacement ? displacementClearance(room.snapshot, model) : undefined,
        scuttling: canScuttle(room.snapshot, model), terrainBypass: translocationShroud(room.snapshot, model.id) ? 'horizontal' : bypass,
        flying: fliesForMove(room.snapshot, model),
        ignoreVertical: ignoresVerticalInMove(room.snapshot, model, retreat || !!proximityStaging &&
          (!proximityOption.surgeTarget || proximityOption.surgeTarget.startsWith('objective:'))) ||
          advancePhase && whirlingAdvance(room.snapshot, model.id) };
    });
  }
  function capMoves(moves: FormationMove[]) {
    if (!room.snapshot.firstPlayer || waiting || freeEdit) return moves;
    const ids = new Set(moves.map(move => move.id));
    return limitMovement(moves, movementEntries(own.filter(model => ids.has(model.id) && model.position)));
  }

  function cappedPlacement(id: string, position: BoardPoint, path = id === selected ? waypoints : [], group = false) {
    const pivot = own.find(model => model.id === id)?.position;
    const unit = id.split('-').slice(0, 2).join('-') + '-';
    const moves = group && pivot ? own.flatMap(model => model.position && model.wounds > 0 && model.id.startsWith(unit) ? [{
      id: model.id, position: translatePosition(position, pivot, model.position),
      waypoints: path.map(point => translatePosition(point, pivot, model.position!)),
    }] : []) : [{ id, position, waypoints: path }];
    const capped = group ? moves.flatMap(move => capMoves([move])) : capMoves(moves);
    if (group && pivot && capped.length) {
      // The server translates the anchor's entire route to every model in the unit.
      const shortest = capped.reduce((best, move) => {
        const length = (entry: FormationMove) => routeLength(own.find(model => model.id === entry.id)!.position!,
          [...(entry.waypoints ?? []), entry.position]);
        return length(move) < length(best) - 1e-7 ? move : best;
      });
      const origin = own.find(model => model.id === shortest.id)!.position!;
      return { id, position: translatePosition(shortest.position, origin, pivot),
        waypoints: shortest.waypoints?.map(point => translatePosition(point, origin, pivot)) };
    }
    return capped.find(move => move.id === id) ?? { id, position, waypoints: path };
  }
  const movementGuide = current?.position && guideAnchor?.position && room.snapshot.firstPlayer &&
    guideAnchor.wounds > 0 && movementOpen && !reforming && !inspected
    ? { entries: movementEntries(guideMembers), anchorId: guideAnchor.id, group: groupMarked || moveTogether || charging && chargeGroup,
      waypoints: groupMarked ? [] : waypoints, angle, temporary: advancePhase }
    : undefined;
  const movementGuideForDrag = room.snapshot.firstPlayer && movementOpen && (!reforming || pileStaging) ? (model: BoardModels[number]): MovementGuide => {
    const unit = model.id.split('-').slice(0, 2).join('-') + '-';
    const markedGroup = groupMarked && markedModels.some(entry => entry.id === model.id);
    const members = markedGroup ? markedModels : own.filter(entry => entry.id.startsWith(unit) && entry.position && entry.wounds > 0);
    return { entries: movementEntries(members), anchorId: model.id,
      group: markedGroup || moveTogether && unit === currentUnit + '-' || (room.snapshot.phase === 3 || counterstrategyCharge) && chargeGroup,
      waypoints: [], temporary: advancePhase };
  } : undefined;
  const editable = !room.snapshot.firstPlayer && !room.snapshot.setup?.declared?.length && !own.some(model => model.position);
  const shootingSelection = !!room.snapshot.firstPlayer && room.snapshot.phase === 2 &&
    !room.snapshot.finished && !room.snapshot.finalScoring;
  const rangeModels = markedModels.length ? markedModels :
    [enemy ?? current].flatMap(model => model?.position && model.wounds > 0 ? [model] : []);
  const chargePhase = !!room.snapshot.firstPlayer && (room.snapshot.phase === 3 || counterstrategyCharge) &&
    !room.snapshot.finished && !room.snapshot.finalScoring;
  const chargeSelection = chargePhase;
  const openCharge = chargePhase && (room.snapshot.active === me || chargeReaction)
    ? own.find(model => model.position && model.wounds > 0 && chargeFor(room.snapshot, model.id)?.moved === false) : undefined;
  const openChargeRoll = openCharge && chargeFor(room.snapshot, openCharge.id);
  const lastChargeUnit = chargePhase && room.snapshot.chargeRerollWindow;
  const lastChargeModel = lastChargeUnit ? own.find(model =>
    model.id.startsWith(lastChargeUnit + '-') && model.position && model.wounds > 0) : undefined;
  const lastChargeRoll = lastChargeModel && chargeFor(room.snapshot, lastChargeModel.id);
  const freeChargeReroll = lastChargeModel && freeChargeRerollRule(room.snapshot, me, lastChargeModel.id);
  const rerollChargeButtons = lastChargeModel ? [[undefined, undefined] as const,
    ...stratagemDiscounts(room.snapshot, me, lastChargeModel.id, 'commandReroll')].flatMap(([discount, source]) =>
    canRerollCharge(room.snapshot, me, lastChargeModel.id, discount) ? [undefined, ...new Map(
      miracleOptions(room.snapshot, me, lastChargeModel.id).map(die => [die.value, die])).values()].map(die =>
      <button type="button" key={(discount ?? 'default') + ':' + (die?.id ?? 0)}
      disabled={!connected || !!Object.keys(chargeMoves).length}
      onClick={() => act({ type: 'rerollCharge', id: lastChargeModel.id, discount, miracle: die?.id })}>
      Перебросить 2D6 · {source ? '0 CP · ' + source.name : freeChargeReroll ?? '1 CP'}{die ? ' · Miracle Die ' + die.value : ''}
    </button>) : []) : [];
  if (lastChargeModel && canRerollCharge(room.snapshot, me, lastChargeModel.id, undefined, true)) {
    rerollChargeButtons.push(<button type="button" key="perfectly-adapted" disabled={!connected || !!Object.keys(chargeMoves).length}
      onClick={() => act({ type: 'rerollCharge', id: lastChargeModel.id, perfectlyAdapted: true })}>Perfectly Adapted · Charge</button>);
  }
  const confirmedChargeTargets = openChargeRoll ? chargeTargetUnits(openChargeRoll) : [];
  const choosingCounterchargeMode = chargeReaction && counterchargeMode === 'choose' && !!current && !charge;
  const counterMode = chargeReaction && counterchargeMode !== 'choose' ? counterchargeMode : undefined;
  const choosingBeforeRoll = (declaringCharge || !!counterMode) && chargeSelection && !!current && !charge;
  const targetsBeforeRoll = choosingBeforeRoll && (!!counterMode || !!combatEmbarkation || targetedChargeBonus);
  const choosingChargeTarget = targetsBeforeRoll || !!openChargeRoll && !confirmedChargeTargets.length;
  const offersTargetedChargeBonus = choosingBeforeRoll && !counterMode && current &&
    (hasBloodyFury(room.snapshot, current.id) || harpoonedChargeTargets(room.snapshot, me, current.id).size > 0 ||
      raidersDueChargeTargets(room.snapshot, me, current.id).size > 0 ||
      rosterStratagemActive(room.snapshot, 'Tireless Fervour', current.id) || rosterStratagemActive(room.snapshot, 'Divine Imperative reroll', current.id));
  const raidersDueAvailable = choosingBeforeRoll && current && pickedChargeTargets.some(target =>
    raidersDueChargeTargets(room.snapshot, me, current.id).has(target));
  const cultRerollAvailable = choosingBeforeRoll && current && rosterStratagemActive(room.snapshot, 'Tireless Fervour', current.id) &&
    pickedChargeTargets.some(target => cultChargeSupportTargets(room.snapshot, me, current.id, 'Tireless Fervour').includes(target));
  const ourTimeIsNighAvailable = choosingBeforeRoll && current && ourTimeIsNighOption(room.snapshot, current.id);
  const chargeSource = openCharge ?? current;
  const obsessionTarget = chargeSource && lethalObsessionTarget(room.snapshot, chargeSource.id);
  const openChargeUnit = openCharge?.id.split('-').slice(0, 2).join('-');
  const chargeMoveUnit = confirmedChargeTargets.length ? openChargeUnit : undefined;
  const chargeMembers = own.filter(model => model.position && model.wounds > 0 &&
    model.id.startsWith((choosingBeforeRoll ? currentUnit : openChargeUnit) + '-'));
  const chargeTargetStratagemIssue = choosingChargeTarget && chargeMembers[0] ?
    attackBoostChargeTargetIssue(room.snapshot, chargeMembers[0], pickedChargeTargets) : undefined;
  const protectorPsykers = counterMode ? [...snarlingProtectorOptions(room.snapshot, me, chargeMembers, counterchargeDiscount)]
    .filter(([, option]) => option.targets.some(target => pickedChargeTargets.includes(target))) : [];
  const eligibleTargets = choosingChargeTarget ? counterMode ? counterchargeTargets(room.snapshot, me, chargeMembers, counterMode) :
    openChargeRoll ? chargeTargetsAfterRoll(room.snapshot, me, chargeMembers, openChargeRoll) :
      eligibleChargeTargets(room.snapshot, me, chargeMembers) : undefined;
  const highlightedChargeTargets = eligibleTargets && new Set([...eligibleTargets.values()].flatMap(group => group.map(model => model.id)));
  const selectedTargetUnits = new Set(choosingChargeTarget ? pickedChargeTargets :
    openChargeRoll ? confirmedChargeTargets : chargeSelection && charge?.failed ? chargeTargetUnits(charge) : []);
  const highlightedSelectedTargets = selectedTargetUnits.size ? new Set(models.filter(model =>
    selectedTargetUnits.has(model.id.split('-').slice(0, 2).join('-'))).map(model => model.id)) : undefined;
  const readiness = new Map<string, string>();
  const fightTurn = room.snapshot.phase === 4 && !fightMovement && !room.snapshot.fightOnDeath?.length &&
    !room.snapshot.pending && !room.snapshot.finished && !room.snapshot.finalScoring ? fightOrder(room.snapshot) : undefined;
  if (strategy && choosingChargeTarget && eligibleTargets) {
    for (const [id, targets] of eligibleTargets) {
      let distance = Infinity;
      for (const source of chargeMembers) for (const target of targets) {
        distance = Math.min(distance, baseDistance(source, target));
      }
      const status = selectedTargetUnits.has(id) ? 'Цель выбрана' : 'Цель чарджа';
      readiness.set(id, Number.isFinite(distance) ? status + ' · ' + distance.toFixed(1) + '″' : status);
    }
  } else if (strategy && !room.snapshot.pending && !room.snapshot.finished && !room.snapshot.finalScoring) {
    if (fightMovement && fightReadyModels) {
      for (const id of fightReadyModels) readiness.set(hudUnit(id),
        fightMovement.step === 'pileIn' ? 'Сближение' : 'Консолидация');
    } else if (fightTurn) {
      for (const option of fightTurn.selectable) readiness.set(option.id,
        fightTurn.next === me ? 'Может сражаться' : 'Очередь соперника');
    }
  }
  const undoDraftStep = () => setChargeHistory(previous => previous.slice(0, -1));
  const undoAction = pileStaging
    ? { label: scoutStaging ? 'Последнее изменение позиции Scouts' : consolidating ? 'Последнее изменение позиции в консолидации' : 'Последнее изменение позиции в Pile In', enabled: formationHistory.length > 0,
      run: () => setFormationHistory(previous => previous.slice(0, -1)) }
    : openCharge && chargeHistory.length
    ? { label: 'Последнее изменение позиции в чардже', enabled: true, run: undoDraftStep }
    : openCharge && undoLast?.label.startsWith('Чардж · ') ? undefined : undoLast;
  undoRef.current = undoAction;
  const chargeDraft = openCharge ? models.map(model => {
    const move = model.id.startsWith(chargeMoveUnit + '-') && chargeMoves[model.id];
    return move ? { ...model, position: move.position, angle: move.angle } : model;
  }) : undefined;
  const chargeValidation = chargeMoveUnit && openChargeRoll && Object.keys(chargeMoves).length
    ? chargeDraftIssues(room.snapshot, chargeMembers, confirmedChargeTargets, chargeLimit(openChargeRoll), chargeMoves)
    : undefined;
  const chargeNotice = choosingCounterchargeMode ? 'Контрчардж · выберите режим Heroic Intervention' : choosingChargeTarget
    ? error || (openChargeRoll ? 'Чардж · ' + openChargeRoll.dice.join(' + ') + ' = ' + chargeLimit(openChargeRoll) + '″' :
      counterMode ? 'Контрчардж' : 'Чардж') + ' · выберите одну или несколько подсвеченных целей'
    : choosingBeforeRoll ? 'Чардж · ' + current?.unit + ' · бросьте 2D6' : openChargeRoll ? 'Чардж · ' + openCharge!.unit + ' · ' + openChargeRoll.dice.join(' + ') +
      (openChargeRoll.gravInhibitorTargets?.length ? ' · Grav-inhibitor Drone (−'+chargePenaltyTotal(openChargeRoll)+' total)' : openChargeRoll.runesOfFortune ? ' · Runes of Fortune −2' : '') +
      (openChargeRoll.countercharge || openChargeRoll.runesOfFortune || openChargeRoll.gravInhibitorTargets?.length ? ' = ' + chargeLimit(openChargeRoll) + '″' : '') +
      (chargeGroup ? ' · перетащите отряд' : ' · расставьте модели по одной') : lastChargeRoll?.failed
      ? 'Чардж · ' + lastChargeModel?.unit + ' · ' + lastChargeRoll.dice.join(' + ') + (lastChargeRoll.gravInhibitorTargets?.length ? ' · Grav-inhibitor Drone (−'+chargePenaltyTotal(lastChargeRoll)+' total)' : '') + ' · провален: недостаточная дальность'
      : chargeSelection && charge
      ? 'Чардж · ' + charge.dice.join(' + ') + (charge.gravInhibitorTargets?.length ? ' · Grav-inhibitor Drone (−'+chargePenaltyTotal(charge)+' total)' : charge.penalty ? ' − ' + charge.penalty : '') + (charge.failed ? ' · провален: недостаточная дальность' :
        charge.successful ? ' · отряд перемещён' : ' · без перемещения') : undefined;
  const chargeModels = chargeSelection ? rangeModels.filter(model => model.owner === me) : [];
  const chargeUnits = new Set(chargeModels.map(model => model.id.split('-').slice(0, 2).join('-')));
  const chargeGuide = chargeModels.length ? { models: chargeModels, owner: me,
    unitMembers: own.filter(model => model.position && model.wounds > 0 && chargeUnits.has(model.id.split('-').slice(0, 2).join('-'))) } : undefined;
  const selectionAvailable = movementOpen && !reforming && !waiting && !markRoute &&
    (!!room.snapshot.firstPlayer || room.snapshot.setup?.deployment?.next === me || room.snapshot.setup?.redeployment?.next === me);
  const showDeploymentCards = !room.snapshot.firstPlayer && !!deployment?.next && !!room.snapshot.setup?.formations;
  const confirmInCard = showDeploymentCards && deployingModel && !own.some(model =>
    model.id.startsWith(deployment?.drafting + '-') && model.wounds > 0 && !model.position);
  const confirmDeployment = <button type="button" className="deployment-confirm" disabled={!connected || !deployingModel} onClick={() => {
    if (deployingModel) act({ type: 'completeDeployment', id: deployingModel.id, override: override.trim() || undefined });
  }}>Завершить выставление отряда</button>;
  function deploymentCards(seat: Seat) {
    const plans = room.snapshot.setup?.formations?.[seat];
    const units = (room.snapshot.armies?.[seat] ?? []).flatMap((unit, index) => {
      if (plans?.reserves.includes(index) || plans?.passengers.some(entry => entry.unit === index)) return [];
      const key = seat + '-' + index;
      const members = models.filter(model => model.id.startsWith(key + '-') && model.wounds > 0);
      return members.length ? [{ key, unit, members, placed: members.filter(model => model.position).length }] : [];
    });
    const total = units.reduce((n, unit) => n + unit.members.length, 0);
    const onTable = units.reduce((n, unit) => n + unit.placed, 0);
    return <aside data-turn={deployment?.next === seat || undefined} className={'deployment-card-rail side-' + seat} data-deployment-edge={edges[seat]} aria-label={seat === me ? 'Модели вне поля' : 'Развёртывание соперника'}>
      <h3>{playerLabel(seat, me)} <ArmySubtitle snapshot={room.snapshot} player={seat} />
        <small>{deployment?.next === seat ? seat === me ? 'Ваш ход' : 'Ход соперника' : 'Ожидание'}</small>
        <small>На поле · {onTable}/{total}</small>
        {total > 0 && <progress aria-label="Выставлено моделей" max={total} value={onTable} />}
      </h3>
      {units.map(({ key, unit, members, placed }) => {
        const finished = deployment?.completed.includes(key);
        const available = seat === me && movementOpen && !finished &&
          (!deployment?.drafting || deployment.drafting === key);
        const anchor = members.find(model => !model.position);
        return <article key={key} data-complete={finished || undefined} data-drafting={deployment?.drafting === key || undefined}
          className={'deployment-unit-card' + (currentUnit === key ? ' is-selected' : '')}>
          <div className="deployment-unit-title"><strong>{unitTitle(unit)}</strong><span title="Моделей на поле">{placed}/{members.length}</span></div>
          {seat === me && !finished && <div className="deployment-models">
            {members.map((model, order) => <button key={model.id} type="button"
              aria-label={model.unit + ' · ' + model.name + ' · ' + model.id}
              title={model.name + (model.position ? ' · на поле' : '')}
              aria-pressed={selected === model.id && !gridDeployment}
              disabled={!available} draggable={available && !model.position}
              onDragStart={event => event.dataTransfer.setData('application/techlab-model', model.id)}
              onClick={() => selectModel(model.id)}>{order + 1}{model.position ? ' ✓' : ''}</button>)}
          </div>}
          {seat === me && !finished && anchor && members.length > 1 &&
            <button type="button" className="deployment-card-grid" aria-label={'Выставить весь отряд · ' + unit.name}
              aria-pressed={currentUnit === key && gridDeployment} disabled={!available} draggable={available}
              onDragStart={event => event.dataTransfer.setData('application/techlab-unit-deploy', anchor.id)}
              onClick={() => { selectModel(anchor.id); setGridDeployment(true); }}>Выставить сеткой</button>}
          {finished ? <small>Развёрнут</small> : deployment?.drafting === key &&
            (seat === me && confirmInCard ? confirmDeployment :
              <small className="deployment-remaining">{anchor ? 'Осталось выставить · ' + (members.length - placed) :
                'Ожидается подтверждение'}</small>)}
        </article>;
      })}
    </aside>;
  }
  useEffect(() => {
    setDestination(undefined);
    setSelectionMoves({});
    setFormationHistory([]);
    setPileSelecting(false);
    setPileChosen([]);
    setReforming(false);
    setMarked([]);
    setMarkRoute(false);
    setMoveTogether(false);
    setWaypoints([]);
    setArriving({});
    setOverride('');
  }, [movePhase, movementMode]);
  const rollbackVersion = useMemo(() => [...room.events].reverse().find(event => !event.voided &&
    (isRollbackEvent(event.label) || isRedoEvent(event.label)))?.version, [room.events]);
  useEffect(() => setFiringDeckSource(undefined), [firingDeckPhase, rollbackVersion]);
  useEffect(() => {
    setArriving(previous => Object.keys(previous).length ? {} : previous);
    setMineDraft(undefined);
    setDisembarkMode(undefined);
    if (rollbackVersion) {
      setReforming(false);
      setFormationHistory([]);
      setShockSource(undefined);
      setRileSource(undefined);
      setBannerDraft(undefined);
      setRepairSource(undefined);
      setRevivalDraft(undefined);
    }
  }, [room.code, rollbackVersion]);
  useEffect(() => {
    setChargeHistory([]);
    setChargeGroup(false);
  }, [room.code, movePhase, chargeMoveUnit, rollbackVersion]);
  useEffect(() => {
    setPickedChargeTargets([]);
    setDeclaringCharge(false);
  }, [room.code, movePhase, openChargeUnit, rollbackVersion]);
  useEffect(() => setCounterchargeMode(undefined), [room.code, chargeReaction, openChargeUnit, rollbackVersion]);
  useEffect(() => {
    setArriving(previous => {
      const stale = Object.keys(previous).filter(id => {
        const model = room.snapshot.models?.find(entry => entry.id === id);
        return !model || !!model.position || model.wounds <= 0;
      });
      if (!stale.length) return previous;
      const next = { ...previous };
      for (const id of stale) delete next[id];
      return next;
    });
  }, [room.snapshot.models]);
  useEffect(() => {
    if (!submittedMove || !room.events.some(event => event.version > submittedMove.version && !event.voided &&
        event.actor === me && event.label.startsWith(submittedMove.label))) return;
    setSubmittedMove(undefined);
    if (selected === submittedMove.selected) {
      if (!submittedMove.keepSelection) clearSelection();
      else {
        setDestination(undefined);setWaypoints([]);setAngle(undefined);setRotationPivot(undefined);setMarkRoute(false);
      }
    }
  }, [room.events, submittedMove, me, selected]);

  useEffect(() => {
    if (!startingRetreat || room.version <= startingRetreat.version) return;
    if (currentUnit === startingRetreat.unit && fallBack && !fallBack.moved) setReforming(true);
    setStartingRetreat(undefined);
  }, [startingRetreat, room.version, currentUnit, fallBack]);
  useEffect(() => setEscapeRerolls([]), [escapeHazards]);
  useEffect(() => {
    if (revivalDraft?.ability === 'resolveReanimation' && reanimation?.unit !== revivalDraft.source) setRevivalDraft(undefined);
    if (revivalDraft?.ability === 'resolveInevitableDeath' && !inevitable) setRevivalDraft(undefined);
  }, [revivalDraft, reanimation?.unit]);

  function clearSelection() {
    setSummonedDraft(undefined);
    setScouting(false);
    setPileSelecting(false);
    setPileChosen([]);
    setCounterchargeMode(undefined);
    setDeclaringCharge(false);
    setMineDraft(undefined);
    setArriving(previous => Object.keys(previous).length ? {} : previous);
    setDisembarkMode(undefined);
    setError('');
    setSelectedTemplate(undefined);
    setRotationPivot(undefined);
    setGridDeployment(false);
    setSelected('');
    onFocusUnit?.('');
    setInspected(undefined);
    setMarked([]);
    setSelectionMoves({});
    setFormationHistory([]);
    setReforming(false);
    setDestination(undefined);
    setWaypoints([]);
    setAngle(undefined);
    setMarkRoute(false);
    setMoveTogether(false);
  }

  function selectModel(id: string, keepMarked = false) {
    setCounterchargeMode(undefined);
    setDeclaringCharge(false);
    setMineDraft(undefined);
    setError('');
    setSelectedTemplate(undefined);
    setRotationPivot(undefined);
    setGridDeployment(false);
    setInspected(undefined);
    if (id.split('-').slice(0, 2).join('-') !== currentUnit) {
      setScouting(false);
      setPileSelecting(false);
      setPileChosen([]);
      setArriving({});
      setDisembarkMode(undefined);
      setBeastscentUnit(undefined);
      setReforming(false);
      setFormationHistory([]);
      if (!keepMarked && !marked.includes(id)) {
        setMarked([]);
        setSelectionMoves({});
      }
    }
    setSelected(id);
    onFocusUnit?.(id);
    setDestination(undefined);
    setAngle(undefined);
    setWaypoints([]);
    setMarkRoute(false);
    setMoveTogether(false);
  }

  useEffect(() => {
    if (!unitRequest) return;
    if (!unitRequest.id) { clearSelection(); return; }
    markModels([], false);
    const requested = models.find(model => model.id === unitRequest.id);
    if (requested?.owner === me) selectModel(requested.id);
    else if (requested) {
      clearSelection();
      setInspected(requested.id);
      onFocusUnit?.(requested.id);
    }
    setLevel(requested?.position?.z ?? 0);
    if (unitRequest.locate && requested) {
      const frame = requestAnimationFrame(() => {
        const token = document.querySelector<HTMLElement>('[data-board-model="' + CSS.escape(requested.id) + '"]');
        token?.scrollIntoView({ block: 'center', inline: 'center' });
        token?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [unitRequest]);

  function markModels(ids: string[], add: boolean, toggle = false) {
    setRotationPivot(undefined);
    setSelectedTemplate(undefined);
    const next = add ? [...new Set([
      ...marked.filter(id => !toggle || !ids.includes(id)),
      ...ids.filter(id => !toggle || !marked.includes(id)),
    ])] : ids;
    if (next.some(id => !id.startsWith(me + '-'))) {
      clearSelection();
      setMarked(next);
      return;
    }
    setMarked(next);
    setSelectionMoves({});
    setDestination(undefined);
    if (next.length && !next.includes(selected)) selectModel(next[0], true);
  }

  function transformSelection(id: string, destination?: BoardPoint, degrees = 0, arrange = false, rowSize = modelsPerRow) {
    const pivot = rotationGroup?.find(model => model.id === id);
    if (!pivot?.position) return;
    if (arrange && rowSize !== undefined && (!Number.isInteger(rowSize) || rowSize < 1 || rowSize > 600)) {
      setError('Укажите целое число моделей в ряду'); return;
    }
    setError('');
    setSelectionMoves(previous => {
      const origin = previous[id]?.position ?? pivot.position!;
      const target = destination ?? origin;
      const ordered = [pivot, ...rotationGroup!.filter(model => model.id !== id)];
      const rowPositions = arrange ? gridPositions(ordered, target, rowSize) : undefined;
      const moves = formationPose(ordered, pivot, target, degrees, previous).map((move, index) =>
        rowPositions ? { ...move, position: rowPositions[index], angle: 0 } : {
          ...move, waypoints: move.waypoints ?? (waypoints.length
            ? waypoints.map(point => translatePosition(point, pivot.position!, ordered[index].position!)) : undefined),
        });
      return Object.fromEntries(capMoves(moves).map(move => [move.id, move]));
    });
    setDestination(undefined);
  }

  function arrangeMarkedModels(rows = modelsPerRow) {
    if (!selectionAvailable || markedModels.length < 2) return false;
    const anchor = markedModels.find(model => model.id === selected) ?? markedModels[0];
    setRotationPivot(anchor.id);
    transformSelection(anchor.id, undefined, 0, true, rows);
    return true;
  }

  const arrangeShortcut = useRef<(rows: number) => boolean>(undefined);
  arrangeShortcut.current = rows => {
    if (!arrangeMarkedModels(rows)) return false;
    setRowCount(String(rows));
    return true;
  };
  useEffect(() => {
    function arrangeWithNumber(event: KeyboardEvent) {
      const target = event.target;
      if (event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          !/^[1-6]$/.test(event.key) || document.querySelector('dialog:modal, .table-drawer:not([hidden])') ||
          (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select')))) return;
      if (arrangeShortcut.current?.(Number(event.key))) event.preventDefault();
    }
    window.addEventListener('keydown', arrangeWithNumber);
    return () => window.removeEventListener('keydown', arrangeWithNumber);
  }, []);

  function rotateOnBoard(id: string, degrees: number, held?: BoardPoint) {
    if (rotationGroup?.some(model => model.id === id)) {
      transformSelection(id, held, degrees);
      setRotationPivot(id);
      return;
    }
    if (current?.id !== id) return;
    setAngle(previous => rotateAngle(previous ?? (gridDeployment ? 0 : current.angle ?? 0), degrees));
    if (current.position && !gridDeployment) {
      setRotationPivot(id);
      setDestination(previous => held ?? previous ?? current.position!);
    }
  }

  function manualStepAvailable(id:string) {
    const model=own.find(entry=>entry.id===id);
    return !!model && movementOpen && !freeEdit && !waiting && !reforming && !groupMarked && !override.trim() &&
      canContinueManualMove(room.snapshot,me,model);
  }
  function confirmMove(id: string, position: BoardPoint, facing = id === selected ? angle : undefined) {
    const path = id === selected ? waypoints : [];
    const sameUnit = !!currentUnit && id.startsWith(currentUnit + '-');
    if (facing !== undefined && (!Number.isFinite(facing) || facing < 0 || facing > 360)) {
      setError('Укажите угол от 0 до 360 градусов');
      return;
    }
    if (firstDeployment) {
      const issue = checkDeployment([{ id, position, angle: facing, waypoints: path }]);
      if (issue) { setError(issue); return; }
    }
    setError('');
    const continueMove = manualStepAvailable(id);
    const wholeUnit = sameUnit && moveTogether && !continueMove;
    const movement = { ...cappedPlacement(id, position, path, wholeUnit), override: override.trim() || undefined };
    if (continueMove) {
      if(id!==selected)selectModel(id);
      setSubmittedMove({version:room.version,selected:id,label:'Позиция: ',keepSelection:true});
    } else if (current?.position) setSubmittedMove({ version: room.version, selected, label: wholeUnit ? 'Перемещён отряд ' : 'Позиция: ' });
    act(wholeUnit ? { type: 'moveUnit', ...movement } : { type: 'placeModel', ...movement, angle: facing, continueMove:continueMove?true:undefined });
    if (!current?.position) {
      setDestination(undefined);
      setWaypoints([]);
    }
  }

  function chargeStep(id: string, position: BoardPoint, degrees: number, previous: Record<string, FormationMove>) {
    if (!openCharge || !id.startsWith(chargeMoveUnit + '-')) return [];
    const pivot = own.find(model => model.id === id && model.position && model.wounds > 0);
    if (!pivot) return [];
    const members = chargeGroup ? own.filter(model => model.id.startsWith(chargeMoveUnit + '-') &&
      model.position && model.wounds > 0) : [pivot];
    return capMoves(formationPose(members, pivot, position, degrees, previous).map(move => {
      const prior = previous[move.id];
      const path = [...(prior?.waypoints ?? [])];
      if (prior && routeLength(prior.position, [move.position]) > 1e-7) path.push(prior.position);
      if (!prior && move.id === selected) path.push(...waypoints);
      return { ...move, waypoints: path.length ? path : undefined };
    }));
  }

  function stageChargeMove(id: string, position: BoardPoint, degrees = 0) {
    setChargeHistory(history => {
      const previous = history.at(-1) ?? {};
      const moves = chargeStep(id, position, degrees, previous);
      if (!moves.length || moves.some(move => (move.waypoints?.length ?? 0) > 30)) return history;
      return [...history, { ...previous, ...Object.fromEntries(moves.map(move => [move.id, move])) }];
    });
  }

  function confirmCharge() {
    if (!openCharge) return;
    const moves = Object.values(chargeMoves).filter(move => {
      const origin = own.find(model => model.id === move.id);
      return origin?.position && (routeLength(origin.position, [...(move.waypoints ?? []), move.position]) > 1e-7 ||
        (origin.angle ?? 0) !== (move.angle ?? 0));
    });
    if (moves.length) act({ type: 'reformUnit', id: openCharge.id, moves });
  }

  function previewMove(id: string, position: BoardPoint, facing = angle) {
    const path = id === selected ? waypoints : [];
    const move = cappedPlacement(id, position, path);
    setFormationHistory(previous => [...previous, { ...previous.at(-1), [id]: { ...move, angle: facing } }]);
    setDestination(undefined);
    setWaypoints([]);
  }

  function startPileIn() {
    if (!normalOverrun && !pileOptions?.groups.size && !objectives.length) return;
    setError('');
    setFormationHistory([]);
    setMoveTogether(false);
    setPileObjective(undefined);
    if (normalOverrun) {
      setPileChosen([]);
      setReforming(true);
    } else if (pileOptions?.mandatory && !objectives.length) {
      setPileChosen([...pileOptions.groups.keys()]);
      setReforming(true);
    } else {
      setPileChosen(pileOptions?.mandatory ? [...pileOptions.groups.keys()] : []);
      setPileSelecting(true);
    }
  }

  function submitFormation(moves: FormationMove[]) {
    if (!moves.length || !movementOpen || waiting || markRoute) return;
    moves = capMoves(moves);
    if (retreatStaging && currentUnit) {
      setSubmittedMove({ version: room.version, selected, label: 'Fall Back ·' });
      act({ type: 'finishFallBack', unit: currentUnit, moves });
      return;
    }
    if (proximityStaging) {
      setSubmittedMove({ version: room.version, selected, label: proximityOption.rule + ' ·' });
      act({ type: 'finishProximityMove', unit: proximityOption.unit, moves });
      return;
    }
    if (scoutStaging && current) {
      setSubmittedMove({ version: room.version, selected, label: 'Scouts ' });
      act({ type: 'scoutMove', id: current.id, moves });
      return;
    }
    if (firstDeployment) {
      const issue = checkDeployment(moves);
      if (issue) { setError(issue); return; }
    }
    setError('');
    setSubmittedMove({ version: room.version, selected, label: fightMove ? (fightMove === 'overrun' ? 'Overrun' :
      fightMove === 'pileIn' ? 'Сближение' : 'Консолидация') :
      reforming ? 'Перемещён отряд ' : 'Перемещены выделенные модели' });
    const command = { id: moves[0].id, moves, override: override.trim() || undefined };
    act(reforming ? { type: 'reformUnit', ...command, fightMove, pileInTargets: pileStaging && pileChosen.length ? pileChosen : undefined,
      piousFervour: piousMarshal ? piousFervourUnit === currentUnit : undefined,
      consolidationObjective: consolidating ? pileObjective : undefined }
      : { type: 'positionSelection', ...command });
    setPiousFervourUnit(undefined);
  }

  function selectionStep(pivot: BoardModels[number], position: BoardPoint, degrees: number) {
    if (!rotationGroup || !pivot.position) return [];
    const members = [pivot, ...rotationGroup.filter(model => model.id !== pivot.id)];
    const moves = formationPose(members, pivot, position, degrees, selectionMoves);
    return capMoves(moves.map((move, index) => ({ ...move, waypoints: move.waypoints ?? (waypoints.length
      ? waypoints.map(point => translatePosition(point, pivot.position!, members[index].position!)) : undefined) })));
  }

  function submitSelection(pivot: BoardModels[number], position: BoardPoint, degrees = 0) {
    submitFormation(selectionStep(pivot, position, degrees));
  }

  function previewDraggedFormation(id: string, position: BoardPoint, degrees: number) {
    if (id.startsWith('template-') || freeEdit || waiting || !movementOpen) return;
    if (openCharge) return chargeStep(id, position, degrees, chargeMoves);
    const pivot = rotationGroup?.find(model => model.id === id);
    if (selectionAvailable && pivot && !manualStepAvailable(id) && (marked.includes(id) || degrees !== 0 || Object.keys(selectionMoves).length)) {
      return selectionStep(pivot, position, degrees);
    }
  }

  function limitDraggedPosition(id: string, position: BoardPoint, degrees: number) {
    if (id.startsWith('template-') || freeEdit || waiting || !movementOpen) return position;
    const moves = previewDraggedFormation(id, position, degrees);
    if (moves) return moves.find(move => move.id === id)?.position ?? position;
    return cappedPlacement(id, position, undefined, !reforming && moveTogether && id.startsWith(currentUnit + '-')).position;
  }

  async function lookup(file?: File) {
    setError('');
    if (file && file.size > 8_000_000) { setError('Файл ростера превышает 8 МБ'); return; }
    setLoading(true);
    try {
      const response = await fetch(roomApiPath(room.code) + (file ? '/roster-file' : '/roster-preview'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: file ?? JSON.stringify({ code }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      setDraftDispositions(rosterDispositions.safeParse(payload.dispositions).data ?? []);
      setDraftDetachments(detachmentNames.safeParse(payload.detachments).data?.join(', ') ?? '');
      setDraftArmyFaction(armyFactionKeyword.safeParse(payload.armyFaction).data ?? '');
      setDraft(attachImportedLeaders(roster.parse(payload.roster)).map(unit => ({ ...unit,
        models: unit.models.map(({ footprintHint, ...model }) => !model.footprint && footprintHint === 'hull'
          ? { ...model, footprint: { shape: 'hull', width: 0, length: 0 } } : model),
      })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось импортировать ростер');
    } finally { setLoading(false); }
  }

  function update(unitIndex: number, profileIndex: number, patch: Partial<ModelProfile>) {
    setDraft(previous => previous?.map((unit, index) => index === unitIndex
      ? { ...unit, models: unit.models.map((model, entry) => entry === profileIndex ?
        { ...model, ...(Object.hasOwn(patch, 'footprint') ? { footprintSource: undefined } : {}), ...patch } : model) }
      : unit));
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    const parsed = roster.safeParse(draft);
    const detachments = detachmentNames.safeParse(draftDetachments.split(',').map(name => name.trim()).filter(Boolean));
    if (!detachments.success) { setError('Проверьте названия детачментов'); return; }
    if (!parsed.success) { setError('Проверьте числовые параметры моделей'); return; }
    if (parsed.data.some(unit => unit.models.some(model => !model.footprint ||
      model.movement === null || model.wounds === null || model.oc === null))) {
      setError('Заполните пропуски в профилях перед подтверждением');
      return;
    }
    setError('');
    rosterSaveVersion.current = room.version;
    act({ type: 'setRoster', roster: parsed.data, dispositions: draftDispositions.length ? draftDispositions : undefined,
      detachments: detachments.data, armyFaction: armyFactionKeyword.safeParse(draftArmyFaction).data });
  }

  const draftFactions = draft ? rosterFactionOptions(draft) : [];
  const mustChooseArmyFaction = draftFactions.length > 1 && draft?.some(unit => unit.models.some(model =>
    ['Acts of Faith', 'Blessings of Khorne', 'Code Chivalric', 'Dark Pacts', 'Harbingers of Dread', 'Nurgle’s Gift (Aura)',
      'Battle Focus', 'Power from Pain', 'Reanimation Protocols', 'Shadow in the Warp', 'Synapse', 'The Shadow of Chaos', 'Thrill Seekers']
      .some(rule => hasModelRule(model, rule))));
  const downloadRoster = ownArmy && <button type="button" onClick={() => {
    const dispositions = room.snapshot.armyDispositions?.[me];
    const detachments = room.snapshot.rosterDetachments?.[me];
    const armyFaction = room.snapshot.armyFactions?.[me];
    const source = room.snapshot.rosterSources?.[me] ?? ownArmy;
    const url = URL.createObjectURL(new Blob([JSON.stringify(dispositions || detachments?.length || armyFaction ?
      { roster: source, dispositions, detachments, armyFaction } : source, null, 2)],
      { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'roster-' + me + '.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }}>Скачать свой ростер</button>;

  const radialTarget = template ?? (markedForThreat.length ? (markedModels.length ? guideAnchor : markedForThreat[0]) : enemy ?? current);
  const radialObserverId = radialTarget?.owner === me ? radialTarget.id : undefined;
  const radialTauSpots = useMemo(() => radialObserverId ? tauObserverTargets(room.snapshot, me, radialObserverId) : undefined,
    [room.snapshot, me, radialObserverId]);
  const doctrineOrder = doctrineSource && unitDoctrineOptions(room.snapshot, me, doctrineSource.id);
  const doctrineTargetOptions = doctrineOrder?.targets;
  const starshatterOption = starshatterDraft && starshatterCommandOptions(room.snapshot, me, starshatterDraft.id)
    .find(option => option.rule === starshatterDraft.rule);
  const doctrineCopy = room.snapshot.doctrineCopy;
  const radialActions: RadialAction[] = [];
  let woundControls: ReactNode;
  const airRaids = airRaidOptions(room.snapshot, room.snapshot.active === 1 ? 2 : 1);
  const groundMines = groundMineOptions(room.snapshot, me);
  const openingMines = groundMines.some(option => option.rule.opening);
  const rival = me === 1 ? 2 : 1;
  const rivalOpeningMines = groundMineOptions(room.snapshot, rival).some(option => option.rule.opening);
  const mineOrdering = openingMines && rivalOpeningMines ? simultaneousGroundMineOpening(room.snapshot) : undefined;
  const myMineOpening = openingMines && (!mineOrdering || mineOrdering.owner === me);
  const shootingPowers = [...shootingPowerOptions(room.snapshot, 1), ...shootingPowerOptions(room.snapshot, 2)];
  const openingShooting = shootingPowers.filter(({ rule }) => !('phasewide' in rule));
  const spiritMark = spiritMarkDraft && spiritMarkOptions(room.snapshot, me, spiritMarkDraft.id);
  if (radialTarget?.position && !destination && !gridDeployment && !reforming && !placingMines && !placingRippers &&
      !choosingChargeTarget && !choosingCounterchargeMode && !pileSelecting) {
    if (!template && onToggleProfile) radialActions.push({
      section: 'tools', label: 'Профиль', run: () => onToggleProfile(radialTarget.id),
    });
    if (!template && !damagePending && radialTarget.owner === me && room.snapshot.phase === 4 &&
        !room.snapshot.pending && !fightMovement) {
      const unit = radialTarget.id.split('-').slice(0, 2).join('-');
      const noWeapons = unitHasNoAttackWeapons(room.snapshot, unit, true);
      if (fightOrder(room.snapshot).selectable.some(option => option.id === unit) && (noWeapons || !engagedFightUnits(room.snapshot).has(unit))) {
        radialActions.push({
          label: 'Завершить бой без атак', disabled: !connected,
          run: () => act({ type: 'recordFight', id: radialTarget.id, note: noWeapons ?
            'Без атак · нет оружия ближнего боя' : 'Без атак · противников в Engagement Range нет' }),
        });
      }
    }
    const patrons = connected && !room.snapshot.pending && !fightMovement && !room.snapshot.fightOnDeath?.length
      ? daemonicPatronsUnit(room.snapshot, me, radialTarget.id) : undefined;
    if (patrons && onPatronSelection) {
      const order = fightOrder(room.snapshot);
      if (order.next === me && order.selectable.some(unit => unit.id === patrons)) {
        const chosen = patronSelection === patrons;
        radialActions.push({
          label: 'Daemonic Patrons', pressed: chosen,
          title: 'Включить для предстоящей атаки. Critical Wound на 3+. Если отряд никого не уничтожит, в конце фазы потеряет одну модель.',
          run: () => onPatronSelection(chosen ? undefined : patrons),
        });
      }
    }
    const ids = templateGroup.length ? templateGroup.map(model => model.id) : markedForThreat.length ? markedForThreat.map(model => model.id) : [radialTarget.id];
    const miracles = [...new Map(miracleOptions(room.snapshot, me, radialTarget.id).map(die => [die.value, die])).values()];
    if (!damagePending && room.snapshot.phase === 4 && !room.snapshot.fightActivation)
      for (const option of votannYieldOptions(room.snapshot, me, radialTarget.id).filter(entry => entry.rule !== 'Dead Reckoning')) {
        for (let index = 0; index < (option.max ?? 1); index++) {
          const amount = option.max ? index + 1 : undefined;
          radialActions.push({ label: option.rule + ' · ' + (amount ?? option.cost) + ' YP', disabled: !connected,
            run: () => act({ type: 'useVotannYieldRule', id: option.source.id, rule: option.rule, amount }) });
        }
      }
    if (!damagePending) for (const option of votannDeploymentOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: option.rule, disabled: !connected, run: () => skipVotannDeployment(skippedVotannDeployment.filter(key =>
        key !== movementPhaseKey(room.snapshot) + ':' + option.key)),
    });
    for (const option of questorisEnhancementOptions(room.snapshot, me, radialTarget.id)) {
      if (option.rule !== 'Pennant of Silvered Fury') continue;
      radialActions.push({ label: option.rule, disabled: !connected,
        run: () => act({ type: 'useQuestorisEnhancement', id: option.source.id, rule: option.rule }) });
    }
    if (!damagePending) for (const ritual of cabalRitualOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: ritual.name + ' · Warp Charge ' + ritual.warp, disabled: !connected,
      run: () => act({ type: 'startCabalRitual', id: radialTarget.id, rule: ritual.name }),
    });
    if (!damagePending) for (const rule of battleFocusMovementOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: rule + ' · 1 Battle Focus', disabled: !connected,
      run: () => rule === 'Star Engines' ? act({ type: 'rollAdvance', id: radialTarget.id, focus: rule }) :
        act({ type: 'useBattleFocusMovement', id: radialTarget.id, rule }),
    });
    const doctrine = unitDoctrineOptions(room.snapshot, me, radialTarget.id);
    const infiltration = cultInfiltrationOptions(room.snapshot, me, radialTarget.id);
    if (infiltration) {
      for (const [marker, token] of infiltration.markers) radialActions.push({ label: 'Cult Infiltration · ' + marker + ' · ' +
        token.position.x.toFixed(1) + ', ' + token.position.y.toFixed(1), disabled: !connected,
        run: () => { clearSelection(); setCultInfiltration({ id: radialTarget.id, marker }); setError(''); } });
      radialActions.push({ label: 'Cult Infiltration · пропустить', disabled: !connected,
        run: () => act({ type: 'resolveCultInfiltration', id: radialTarget.id }) });
    }
    const spiritMarkOption = spiritMarkOptions(room.snapshot, me, radialTarget.id);
    for (const target of targetAuguryOptions(room.snapshot, me, radialTarget.id)?.targets ?? []) radialActions.push({
      label: 'Target Augury Web · ' + target.name, disabled: !connected,
      run: () => act({ type: 'useTargetAuguryWeb', id: radialTarget.id, target: target.id }),
    });
    if (spiritMarkOption) radialActions.push({ label: 'Spirit Mark · ' + (spiritMarkOption.atEnd ? 'конец движения' : 'начало движения'),
      disabled: !connected, run: () => setSpiritMarkDraft({ id: radialTarget.id }) });
    for (const [target, name] of masterOfShadowsTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Master of Shadows · ' + name + ' · ' + target, disabled: !connected,
      run: () => act({ type: 'selectMasterOfShadows', id: radialTarget.id, target }),
    });
    for (const [target, name] of highKingOfFenrisTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'High King of Fenris · ' + name + ' · ' + target, disabled: !connected,
      run: () => act({ type: 'selectHighKingOfFenris', id: radialTarget.id, target }),
    });
    for (const [target, name] of sublimePrescienceTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Sublime Prescience · ' + name, disabled: !connected,
      run: () => act({ type: 'selectSublimePrescience', id: radialTarget.id, target }),
    });
    if (distortionExpansionOptions(room.snapshot, me).some(model => model.id === radialTarget.id)) radialActions.push({
      label: 'Distortion Fields · 9″ за 3 смертельные раны', disabled: !connected,
      run: () => act({ type: 'expandDistortionFields', id: radialTarget.id }),
    });
    for (const { rule } of starshatterCommandOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: rule, disabled: !connected, run: () => setStarshatterDraft({ id: radialTarget.id, rule }),
    });
    for (const [target, name] of eternityGateTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Eternity Gate · ' + name + ' · ' + target, disabled: !connected,
      run: () => act({ type: 'selectEternityGate', id: radialTarget.id, target }),
    });
    if (!damagePending && doctrine) for (const mode of doctrine.rule === 'The Tome of Ectoclades' ? [undefined] : doctrine.modes ?? combatDoctrines) radialActions.push({
      label: doctrine.rule + (mode ? ' · ' + mode[0].toUpperCase() + mode.slice(1) + ' Doctrine' : ''), disabled: !connected,
      run: () => doctrine.targets && mode ? setDoctrineSource({ id: radialTarget.id, mode }) :
        act({ type: 'selectUnitDoctrine', id: radialTarget.id, mode }),
    });
    if (!damagePending && canEmpowerTalos(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Mindless Killing Machines · 1 Pain token', disabled: !connected,
      run: () => act({ type: 'empowerTalos', id: radialTarget.id }),
    });
    const observer = tauObserverSelection(room.snapshot, me, radialTarget.id);
    if (!damagePending && observer) radialActions.push({
      label: observer.selected ? 'For the Greater Good · снять Observer' : 'For the Greater Good · назначить Observer',
      disabled: !connected, run: () => act({ type: 'setTauObserver', id: radialTarget.id, observe: !observer.selected }),
    });
    if (!damagePending && radialTauSpots?.targets.size) radialActions.push({
      label: 'For the Greater Good · отметить цель', disabled: !connected,
      run: () => setTauObserver(radialTarget.id),
    });
    const officer = guardOrderOptions(room.snapshot, me, radialTarget.id);
    if (!damagePending && guardOrderOptions(room.snapshot, me, radialTarget.id, 'Over the Top')) radialActions.push({
      label: 'Over the Top · Move! Move! Move!', disabled: !connected,
      run: () => setGuardOrderDraft({ source: radialTarget.id, ability: 'Over the Top' }),
    });
    if (!damagePending) for (const ability of ['Inspired Command', 'Snap To It'] as const) {
      if (guardOrderOptions(room.snapshot, me, radialTarget.id, ability)) radialActions.push({
        label: ability + ' · 1 CP', disabled: !connected,
        run: () => setGuardOrderDraft({ source: radialTarget.id, ability }),
      });
    }
    if (summonOffers.length && summonTheCultSources(room.snapshot, me).some(model => model.id === radialTarget.id)) {
      for (const marker of summonOffers.filter(offer => !offer.stratagem)) radialActions.push({ label: 'Summon the Cult · маркер ' + marker.id, disabled: !connected,
        run: () => { clearSelection(); setSummonMarker(marker.id); setError(''); } });
    }
    const servoScribes = guardOrderOptions(room.snapshot, me, radialTarget.id, 'servoScribes');
    const mechanisedOrder = guardOrderOptions(room.snapshot, me, radialTarget.id, 'mechanisedSpearhead');
    if (guardOrderOptions(room.snapshot, me, radialTarget.id, 'warriorElite')) radialActions.push({
      label: 'Warrior Elite', disabled: !connected,
      run: () => setGuardOrderDraft({ source: radialTarget.id, ability: 'warriorElite' }),
    });
    if (!damagePending && officer) radialActions.push({
      label: 'Voice of Command · ' + officer.available, disabled: !connected,
      run: () => setGuardOrderDraft({ source: radialTarget.id }),
    });
    if (!damagePending && radialTarget.owner === me) for (const model of own) {
      if (model.position) continue;
      const embarked = guardOrderOptions(room.snapshot, me, model.id);
      if (embarked && 'carrier' in embarked && embarked.carrier?.id === radialTarget.id) radialActions.push({
        label: (embarked.voxRelay ? 'Vox-relay' : 'Mobile Command Vehicle') + ' · ' + model.name, disabled: !connected,
        run: () => setGuardOrderDraft({ source: model.id }),
      });
    }
    if (!damagePending && servoScribes) radialActions.push({
      label: 'Servo-scribes · дополнительный приказ', disabled: !connected,
      run: () => setGuardOrderDraft({ source: radialTarget.id, ability: 'servoScribes' }),
    });
    if (!damagePending && mechanisedOrder) {
      radialActions.push({
        label: 'Mechanised Spearhead · приказ', disabled: !connected,
        run: () => setGuardOrderDraft({ source: radialTarget.id, ability: 'mechanisedSpearhead' }),
      });
      radialActions.push({ label: 'Mechanised Spearhead · пропустить', disabled: !connected,
        run: () => act({ type: 'skipMechanisedOrder', id: radialTarget.id }) });
    }
    const airRaid = !damagePending && airRaids.find(option => option.source.owner === me && option.source.id === radialTarget.id);
    if (airRaid) {
      for (const [target, model] of airRaid.targets) radialActions.push({
        label: airRaid.rule + ' · видимый ' + (airRaid.modelTarget ? model.name + ' · ' + model.id : model.unit), disabled: !connected,
        run: () => act({ type: 'resolveAirRaid', id: airRaid.source.id, target, visible: true }),
      });
      radialActions.push({ label: airRaid.rule + ' · нет видимой цели', disabled: !connected,
        run: () => act({ type: 'resolveAirRaid', id: airRaid.source.id }) });
    }
    if (!damagePending && stasisMovementOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Stasis Bomb · объявить движение', disabled: !connected,
      run: () => act({ type: 'declareStasisMovement', id: radialTarget.id }),
    });
    if (!damagePending) for (const { rule, deepStrike } of reserveReturnOptions(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: rule + ' · в стратегический резерв', disabled: !connected,
        run: () => act({ type: 'returnToReserves', id: radialTarget.id, mode: 'reserve', source: { kind: 'datasheet', rule } }) });
      if (deepStrike) radialActions.push({ label: rule + ' · в резерв с Deep Strike', disabled: !connected,
        run: () => act({ type: 'returnToReserves', id: radialTarget.id, mode: 'deepStrike', source: { kind: 'datasheet', rule } }) });
    }
    if (!damagePending) for (const { rule, options } of retreatCards) {
      const target = options.find(option => radialTarget.id.startsWith(option.unit + '-'));
      if (target) radialActions.push({ label: rule + ' · ' + (rule === retreatRule && retreatUnits.includes(target.unit) ? 'снять выбор' : 'выбрать отряд'),
        disabled: !connected, run: () => toggleRetreatUnit(target.unit, rule) });
    }
    const detectionTarget = detectionTargets.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending) for (const { rule, targets } of rangedGrants) {
      const target = targets.find(option => radialTarget.id.startsWith(option.unit + '-'));
      if (target) radialActions.push({ label: rule, disabled: !connected,
        run: () => setRangedGrantDraft({ window: retreatWindow, rule, unit: target.unit }) });
    }
    if (!damagePending && detectionTarget) radialActions.push({ label: detectionRule + ' · 1 CP', disabled: !connected,
      run: () => setDetectionDraft({ window: retreatWindow, unit: detectionTarget.unit }) });
    const adaptiveTarget = adaptiveTargets.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && adaptiveTarget) radialActions.push({
      label: 'Adaptive Optimisation · 1 CP', disabled: !connected,
      run: () => act({ type: 'useAdaptiveOptimisation', unit: adaptiveTarget.unit }),
    });
    if (!damagePending && epicTargets.some(option => option.model.id === radialTarget.id)) radialActions.push({
      label: 'Epic Challenge · 1 CP', disabled: !connected,
      run: () => act({ type: 'useEpicChallenge', id: radialTarget.id }),
    });
    const shadowSource = smotheringOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
    for (const { rule, options } of assimilation) {
      const harvest = options.find(option => radialTarget.id.startsWith(option.source + '-'));
      if (!damagePending && harvest) radialActions.push({ label: rule === 'Feed the Swarm' ? rule : rule + ' · 1 CP', disabled: !connected,
        run: () => setAssimilationDraft(harvest.source) });
    }
    const imperativeTarget = imperativeTargets.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && imperativeTarget) radialActions.push({ label: 'Imperative Dominance · 1 CP', disabled: !connected,
      run: () => setImperativeDraft({ window: retreatWindow, unit: imperativeTarget.unit }) });
    if (!damagePending && tanglestrike && radialTarget.id.startsWith(tanglestrike.unit + '-')) for (const target of tanglestrike.targets) {
      radialActions.push({ label: 'Tanglestrike Rounds · ' + target.name + ' · 1 CP', disabled: !connected,
        run: () => act({ type: 'useTanglestrikeRounds', target: target.unit }) });
    }
    if (!damagePending && shadowSource) for (const target of shadowSource.targets) radialActions.push({
      label: 'The Smothering Shadow · ' + target.name + ' · 1 CP', disabled: !connected,
      run: () => act({ type: 'useSmotheringShadow', unit: shadowSource.unit, target: target.id }),
    });
    const irresistibleTarget = irresistibleOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && irresistibleTarget) radialActions.push({ label: 'Irresistible Will · 1 CP', disabled: !connected,
      run: () => setIrresistibleDraft({ window: retreatWindow, unit: irresistibleTarget.unit }) });
    const stickyTarget = stickyOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && stickyTarget) radialActions.push({ label: stickyRule + ' · 1 CP', disabled: !connected,
      run: () => setStickyDraft({ window: retreatWindow, unit: stickyTarget.unit }) });
    if (!damagePending) for (const { rule, targets } of objectiveStratagems) {
      const target = targets.find(entry => radialTarget.id.startsWith(entry.unit + '-'));
      if (target) radialActions.push({ label: rule, disabled: !connected,
        run: () => setObjectiveDraft({ rule, window: retreatWindow, unit: target.unit }) });
    }
    const networkTarget = networkOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && networkTarget) radialActions.push({ label: 'Tunnel Network · 1 CP', disabled: !connected,
      run: () => setNetworkDraft({ window: retreatWindow, unit: networkTarget.unit }) });
    const swarmsTarget = swarmsTargets.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (!damagePending && swarmsTarget) radialActions.push({ label: 'Replenishing Swarms · 1 CP', disabled: !connected,
      run: () => setSwarmsDraft({ window: retreatWindow, unit: swarmsTarget.unit }) });
    if (!damagePending) for (const { rule, targets } of subterraneanOptions) {
      const target = targets.find(option => radialTarget.id.startsWith(option.unit + '-'));
      if (target) radialActions.push({ label: rule + ' · 1 CP', disabled: !connected,
        run: () => act({ type: 'useSubterraneanArrivalStratagem', rule, unit: target.unit }) });
    }
    const redeploy = datasheetRedeployTarget(room.snapshot, me, radialTarget.id);
    if (redeploy) {
      const unit = radialTarget.id.split('-').slice(0, 2).join('-');
      const group = own.filter(model => model.id.startsWith(unit + '-') && model.wounds > 0);
      if (!group.some(model => hasKeyword(model.keywords, 'FORTIFICATION'))) {
        radialActions.push({ label: redeploy.rule + ' · в стратегический резерв', disabled: !connected,
          run: () => act({ type: 'datasheetRedeployToReserves', id: radialTarget.id }) });
        if (hasDeepStrike({ models: group.map(model => boardModelProfile(room.snapshot, model) ?? { keywords: model.keywords ?? [] }) })) {
          radialActions.push({ label: redeploy.rule + ' · в резерв с Deep Strike', disabled: !connected,
            run: () => act({ type: 'datasheetRedeployToReserves', id: radialTarget.id, deepStrike: true }) });
        }
      }
    }
    if (!damagePending) for (const { source, targets, rule } of groundMines.filter(entry =>
      entry.source.id === radialTarget.id && (!entry.rule.opening || myMineOpening))) {
      for (const [target, model] of targets) radialActions.push({
        label: rule.name + ' · ' + (rule.visible ? 'видимый ' : '') + model.unit, disabled: !connected,
        run: () => act({ type: 'resolveGroundMine', id: source.id, target, rule: rule.name, ...(rule.visible && { visible: true }) }),
      });
    }
    if (!damagePending && radialTarget.owner === me) for (const { source, targets, familiarTargets, rule } of shootingPowers.filter(entry => entry.source.id === radialTarget.id)) {
      for (const [target, model] of targets) radialActions.push({
        label: rule.name + ' · ' + (rule.visible ? 'видимый ' : '') + model.unit, disabled: !connected,
        run: () => act({ type: 'useShootingPower', id: source.id, target, rule: rule.name, ...(rule.visible && { visible: true }) }),
      });
      for (const [target, model] of familiarTargets) radialActions.push({
        label: rule.name + ' · Psychic Familiar · ' + model.unit, disabled: !connected,
        run: () => act({ type: 'useShootingPower', id: source.id, target, rule: rule.name, familiar: true }),
      });
      if ('opponent' in rule || rule.visible && !('phasewide' in rule)) radialActions.push({
        label: rule.name + ('opponent' in rule ? ' · пропустить' : ' · нет видимой цели'), disabled: !connected,
        run: () => act({ type: 'useShootingPower', id: source.id, rule: rule.name }),
      });
    }
    if (drakolitheOption && drakolitheOwner === me && radialTarget.id.startsWith(drakolitheOption.unit + '-')) {
      radialActions.push({ label: 'Drakolithe · ' + drakolitheRemaining(room.snapshot, me, drakolitheOption.unit), disabled: !connected,
        run: () => act({ type: 'resolveDrakolithe', unit: drakolitheOption.unit }) });
    }
    if (chargedShock?.source === radialTarget.id) for (const { target, name } of chargedShockTargets) {
      radialActions.push({ label: 'Horrifying Visage · ' + name, disabled: !connected,
        run: () => act({ type: 'resolveChargeBattleShock', target }) });
      radialActions.push({ label: 'Horrifying Visage · внешние кубы · ' + name, disabled: !connected,
        run: () => act({ type: 'resolveChargeBattleShock', target, external: true }) });
    }
    for (const impact of chargeImpacts) if (impact.source === radialTarget.id && impact.owner === me) {
      const selection = { type: 'resolveChargeImpact' as const, impact: { source: impact.source, rule: impact.rule } };
      for (const { target, name } of chargeImpactTargets(impact.targets)) radialActions.push({
        label: impact.rule + ' · ' + name, run: () => act({ ...selection, target }),
      });
      if (impact.optional) radialActions.push({
        label: 'Пропустить · ' + impact.rule, run: () => act(selection),
      });
    }
    if (moveImpact?.source === radialTarget.id && moveImpact.owner === me) {
      for (const { target, name } of moveImpactTargets) for (const payment of moveImpactPayments) radialActions.push({
        label: moveImpact.rule + ' · ' + (crossedMove ? '' : 'видимый ') + name + (payment.label ? ' · ' + payment.label : ''),
        run: () => act({ type: 'resolveMoveImpact', target, visible: crossedMove ? undefined : true, discount: payment.discount }),
      });
      if (moveImpact.rule !== 'Flying Horror') radialActions.push({ label: 'Пропустить · ' + moveImpact.rule, run: () => act({ type: 'resolveMoveImpact' }) });
    }
    const threatEnabled = ids.every(id => threatIds.includes(id));
    radialActions.push({ section: 'tools', label: 'Threat Range', pressed: threatEnabled,
      run: () => setThreatIds(previous => threatEnabled ? previous.filter(id => !ids.includes(id)) : [...new Set([...previous, ...ids])]) });
    if (radialTarget.position) radialActions.push({ section: 'tools', label: 'Видимость', pressed: sightId === radialTarget.id,
      run: () => setSightId(previous => previous === radialTarget.id ? undefined : radialTarget.id) });
    const hasAura = ids.some(id => !!auras[id]);
    const changeAura = (delta?: 1 | -1) => setAuras(previous => {
      const next = { ...previous };
      for (const id of ids) {
        const distance = delta === undefined ? 0 : (next[id] ?? 0) + delta;
        if (distance > 0) next[id] = distance;
        else delete next[id];
      }
      return next;
    });
    radialActions.push(
      { section: 'tools', label: 'Аура +', title: 'Увеличить радиус на 1″', run: () => changeAura(1) },
    );
    if (hasAura) radialActions.push(
      { section: 'tools', label: 'Аура −', title: 'Уменьшить радиус на 1″', run: () => changeAura(-1) },
      { section: 'tools', label: 'Убрать ауры', run: () => changeAura() },
    );
    const statusUnit = radialTarget.id.split('-').slice(0, 2).join('-');
    const hunted = radialTarget.owner === me && huntedUnitOptions(room.snapshot, me, radialTarget.id);
    if (radialTarget.owner === me) priorityTerrainOptions(room.snapshot, me, radialTarget.id)?.forEach((feature, index) => radialActions.push({
      label: 'Priority Target Identified · ' + feature.name, title: 'Подтвердить видимость элемента местности', disabled: !connected,
      run: () => act({ type: 'identifyPriorityTerrain', id: radialTarget.id, feature: index, visible: true }),
    }));
    if (radialTarget.owner === me && solitaireBlitzOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Blitz', disabled: !connected, title: '+2D6″ к Move и +3 A Solitaire weapons до конца хода',
      run: () => act({ type: 'useSolitaireBlitz', id: radialTarget.id }),
    });
    if (radialTarget.owner === me && eversorOverkillOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Overkill', disabled: !connected, title: '+6″ к Move и +3 Attacks в ближнем бою до конца хода',
      run: () => act({ type: 'useEversorOverkill', id: radialTarget.id }),
    });
    if (radialTarget.owner === me && pulseJetOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Pulse Jet', disabled: !connected, title: 'Бросить D6 и переместиться на расстояние до 18 + D6″',
      run: () => act({ type: 'startPulseJet', id: radialTarget.id }),
    });
    if (radialTarget.owner === me && flickerjumpOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Flickerjump', disabled: !connected, title: 'Move 24″ и броски риска в конце фазы движения',
      run: () => act({ type: 'useFlickerjump', id: radialTarget.id }),
    });
    if (radialTarget.owner === me && room.snapshot.phase === 1 && room.snapshot.active === me &&
        blackRageStatus(room.snapshot, radialTarget.id)?.restricted) radialActions.push({
      label: 'Black Rage · Fall Back недоступен', disabled: true, title: 'Нужны Blood Angels Character в 6″ и Chaplain в 12″',
      run: () => {},
    });
    if (radialTarget.owner === me && supportTurretOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'DS8 Support Turret · Remain Stationary', disabled: !connected,
      run: () => act({ type: 'deploySupportTurret', id: radialTarget.id }),
    });
    if (phaseHealingOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Pareldor’s Caducatrix · лечение', disabled: !connected,
      run: () => act({ type: 'useCommandHealing', id: radialTarget.id, rule: 'Pareldor’s Caducatrix' }),
    });
    if (phaseHealingOption(room.snapshot, me, radialTarget.id, 'Putrid Carapace')) radialActions.push({
      label: 'Putrid Carapace · лечение', disabled: !connected,
      run: () => act({ type: 'useCommandHealing', id: radialTarget.id, rule: 'Putrid Carapace' }),
    });
    for (const rule of dreadLordEnhancementOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: rule, disabled: !connected, run: () => act({ type: 'useDreadLordEnhancement', id: radialTarget.id, rule }),
    });
    for (const mode of maleficSurgeOptions(room.snapshot, me, radialTarget.id)) {
      if (mode === 'empower' || mode === 'Unholy Hunger' || mode.startsWith('Diabolic')) radialActions.push({
        label: mode === 'empower' ? 'Malefic Surge' : mode, disabled: !connected,
        run: () => act({ type: 'advanceMaleficSurge', id: radialTarget.id, mode }),
      });
    }
    if (chronoshardOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Chronoshard', disabled: !connected, run: () => act({ type: 'useChronoshard', id: radialTarget.id }),
    });
    if (pathOfTheWarriorOption(room.snapshot, me, radialTarget.id)) {
      for (const mode of ['hit', 'wound'] as const) radialActions.push({
        label: 'Path of the Warrior · ' + (mode === 'hit' ? 'Hit 1' : 'Wound 1'), disabled: !connected,
        run: () => act({ type: 'selectPathOfTheWarrior', id: radialTarget.id, mode }),
      });
    }
    if (eyeOfSpiteOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Eye of Spite · 1 Pain token', disabled: !connected, run: () => act({ type: 'useEyeOfSpite', id: radialTarget.id }),
    });
    const crucible = crucibleOfMaledictionOption(room.snapshot, me, radialTarget.id);
    if (crucible) {
      radialActions.push({ label: 'Crucible of Malediction', disabled: !connected,
        run: () => act({ type: 'useCrucibleOfMalediction', id: radialTarget.id, spend: false }),
      });
      if (crucible.canSpend) radialActions.push({ label: 'Crucible of Malediction · 1 Pain token', disabled: !connected,
        run: () => act({ type: 'useCrucibleOfMalediction', id: radialTarget.id, spend: true }),
      });
    }
    if (omnissiahAutosermonSource(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Data-blessed Autosermon', disabled: !connected,
      run: () => act({ type: 'useOmnissiahAutosermon', id: radialTarget.id }),
    });
    if (radialTarget.owner === me) for (const restoration of commandModelRestorationOptions(room.snapshot, me, radialTarget.id)) {
      for (const [target, name] of restoration.targets) {
        const restore = { type: 'restoreDestroyedModels' as const, id: radialTarget.id, rule: restoration.rule, target };
        radialActions.push({ label: restoration.rule + ' · ' + name, disabled: !connected, run: () => act(restore) });
        if (restoration.rule === 'Sacred Healing') for (const die of room.snapshot.miracleDice?.[me] ?? []) {
          radialActions.push({ label: restoration.rule + ' · сбросить Miracle Die ' + die.value + ' (#' + die.id + ')',
            disabled: !connected, run: () => act({ ...restore, miracle: die.id }) });
        }
      }
    }
    const unitHealing = commandUnitHealingOption(room.snapshot, me, radialTarget.id);
    for (const { rule, healing, payment, restore, restoreCount, enemies } of commandHealingStratagemOptions(room.snapshot, me, radialTarget.id)) {
      if (enemies) {
        for (const [target, name] of enemies) radialActions.push({ label: rule + ' · ' + name + ' · ' + payment.label, disabled: !connected,
          run: () => act({ type: 'useCommandHealingStratagem', id: radialTarget.id, rule, target, discount: payment.discount }) });
        continue;
      }
      const effects = [healing ? healing + ' ран' : '', restore.length ? 'вернуть до ' + restoreCount + ' моделей' : ''].filter(Boolean);
      radialActions.push({ label: [rule, effects.join(' и '), payment.label].join(' · '), disabled: !connected,
        run: () => act({ type: 'useCommandHealingStratagem', id: radialTarget.id, rule, discount: payment.discount }) });
    }
    const empowerment = fightEmpowermentOption(room.snapshot, me, radialTarget.id);
    if (infectionSource?.id === radialTarget.id && !infection?.count) radialActions.push({ label: 'Parasitic Infection', disabled: !connected,
      run: () => { setRipperPositions([]); act({ type: 'resolveParasiticInfection', choice: 'roll' }); } });
    const orkEnhancementOption = orkDetachmentEnhancementOptions(room.snapshot, me, radialTarget.id);
    const twistedDoctrine = twistedDoctrineOption(room.snapshot, me, radialTarget.id);
    if (twistedDoctrine && !twistedDoctrine.choose) radialActions.push({ label: 'Twisted Doctrine · Battle-shock', disabled: !connected,
      run: () => act({ type: 'useTwistedDoctrine', id: radialTarget.id }) });
    for (const option of deceptorEnhancementOptions(room.snapshot, me, radialTarget.id)) for (const target of option.targets) radialActions.push({
      label: option.rule + ' · ' + target.name, disabled: !connected,
      run: () => act({ type: 'useCsmEnhancement', id: radialTarget.id, rule: option.rule, target: target.id }),
    });
    for (const [target, name] of forgeBlessingTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Forge’s Blessing · ' + name, disabled: !connected,
      run: () => act({ type: 'useForgeBlessing', id: radialTarget.id, target }),
    });
    for (const [target, name] of eyeOfOblivionTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Eye of Oblivion · ' + name, disabled: !connected,
      run: () => act({ type: 'useEyeOfOblivion', id: radialTarget.id, target }),
    });
    for (const option of daemonDetachmentAbilityOptions(room.snapshot, me, radialTarget.id)) {
      for (const [target, name] of option.targets ?? [[undefined, '']]) radialActions.push({
        label: option.rule + (name ? ' · ' + name : ''), disabled: !connected,
        run: () => act({ type: 'useDaemonDetachmentAbility', id: radialTarget.id, rule: option.rule, target }),
      });
    }
    if (tryDatButtonOption(room.snapshot, me, radialTarget.id)) for (const dice of [1, 2] as const) {
      radialActions.push({ label: 'Try Dat Button! · ' + dice + 'D6', disabled: !connected,
        run: () => act({ type: 'tryDatButton', id: radialTarget.id, dice }) });
    }
    if (orkEnhancementOption) for (const [target, name] of orkEnhancementOption.targets ?? [[undefined, '']]) {
      radialActions.push({ label: orkEnhancementOption.rule + (name ? ' · ' + name : ''), disabled: !connected,
        run: () => act({ type: 'useOrkDetachmentEnhancement', id: radialTarget.id, target }) });
    }
    for (const option of unitPsychicOptions(room.snapshot, me, radialTarget.id)) {
      const cast = { type: 'resolveUnitPsychic' as const, id: radialTarget.id, rule: option.rule.rule,
        rerollFailure: orkEnhancement(room.snapshot, option.source, 'Wurrband', 'Warphead', ['PSYKER']) || undefined };
      if (option.targets) for (const [target, name] of option.targets) radialActions.push({ label: option.rule.rule + ' · ' + name,
        title: 'visible' in option.rule ? 'Подтвердить видимость цели' : undefined,
        disabled: !connected, run: () => act({ ...cast, target, visible: 'visible' in option.rule ? true : undefined }) });
      else radialActions.push({ label: option.rule.rule, disabled: !connected, run: () => act(cast) });
    }
    if (momentShackleOption(room.snapshot, me, radialTarget.id)) for (const mode of momentShackleModes) radialActions.push({
      label: 'Moment Shackle · ' + shackleLabels[mode], disabled: !connected,
      run: () => act({ type: 'useMomentShackle', id: radialTarget.id, mode }),
    });
    if (righteousFuryOption(room.snapshot, me, radialTarget.id)) radialActions.push({ label: 'Righteous Fury', disabled: !connected,
      run: () => act({ type: 'useRighteousFury', id: radialTarget.id }) });
    if (martialHonourOption(room.snapshot, me, radialTarget.id)) radialActions.push({ label: 'Martial Honour · +5 OC', disabled: !connected,
      run: () => act({ type: 'useMartialHonour', id: radialTarget.id }) });
    const stance = fightStanceOption(room.snapshot, me, radialTarget.id);
    if (stance) for (const mode of stance.modes) radialActions.push({ label: stance.rule + ' · ' + fightStanceLabels[mode], disabled: !connected,
      run: () => act({ type: 'selectFightStance', id: radialTarget.id, mode }) });
    const strike = fightStrikeOption(room.snapshot, me, radialTarget.id);
    if (strike) for (const [target, name] of strike.targets) radialActions.push({ label: strike.rule + ' · ' + name, disabled: !connected,
      run: () => act({ type: 'resolveFightStrike', id: radialTarget.id, target }) });
    if (strike) for (const character of strike.precision) radialActions.push({
      label: strike.rule + ' · Precision · ' + character.name, disabled: !connected,
      run: () => act({ type: 'resolveFightStrike', id: radialTarget.id, target: character.id.split('-').slice(0, 2).join('-'), precision: character.id }),
    });
    if (kastelanProtocolOption(room.snapshot, me, radialTarget.id)) for (const protocol of kastelanProtocols) radialActions.push({
      label: protocol, disabled: !connected, run: () => act({ type: 'selectKastelanProtocol', id: radialTarget.id, protocol }),
    });
    if (inevitable?.model.owner === me && inevitable.model.id === radialTarget.id) radialActions.push({
      label: 'Inevitable Death', disabled: !connected, run: placeInevitableDeath });
    if (vengefulExhortationOption(room.snapshot, me, radialTarget.id)) radialActions.push({ label: 'Vengeful Exhortation', disabled: !connected,
      run: () => act({ type: 'useVengefulExhortation', id: radialTarget.id }) });
    for (const rule of phaseAttackAbilities) if (phaseAttackAbilityAvailable(room.snapshot, me, radialTarget.id, rule)) {
      radialActions.push({ label: rule, disabled: !connected,
        run: () => act({ type: 'activatePhaseAttackAbility', id: radialTarget.id, rule }) });
    }
    if (spiritLeech?.owner === me && spiritLeech.targets.some(target => target.id === radialTarget.id)) radialActions.push({
      label: 'Spirit Leech · восстановить до ' + spiritLeech.amount, disabled: !connected,
      run: () => act({ type: 'resolveSpiritLeech', id: radialTarget.id }),
    });
    const deathstrike = deathstrikeTargetOption(room.snapshot, me, radialTarget.id);
    if (deathstrike) radialActions.push({
      label: 'Deathstrike Missile · ' + (deathstrike.marker ? 'Adjust Target' : 'Designate Target') +
        (deathstrike.completedVolley ? '' : ' · без стрельбы'),
      disabled: !connected,
      run: () => { clearSelection(); setDeathstrikeMarker(radialTarget.id); setError(''); },
    });
    const warhead = plasmaWarheadOption(room.snapshot, me, radialTarget.id);
    if (warhead) radialActions.push({
      label: 'Plasma Warhead · отрядов в 6″: ' + warhead.targets.length,
      disabled: !connected,
      run: () => act({ type: 'firePlasmaWarhead', id: radialTarget.id }),
    });
    const bondsman = bondsmanOptions(room.snapshot, me, radialTarget.id);
    if (bondsman && bondsman.max > 1) radialActions.push({
      label: bondsman.rule + ' · до ' + bondsman.max + ' Armiger', disabled: !connected,
      run: () => setBondsmanDraft({ source: radialTarget.id, targets: [] }),
    });
    else for (const target of bondsman?.targets ?? []) radialActions.push({
      label: bondsman!.rule + ' · ' + target.unit + ' · ' + target.id,
      disabled: !connected,
      run: () => act({ type: 'assignBondsman', id: radialTarget.id, target: target.id }),
    });
    for (const target of bondsman?.extended ?? []) for (const payment of bondsman?.payments ?? []) radialActions.push({
      label: 'Helm Conditioning · ' + target.unit + ' · ' + payment.label, disabled: !connected,
      run: () => act({ type: 'assignBondsman', id: radialTarget.id, target: target.id, helmConditioning: true, discount: payment.discount }),
    });
    const phaseDefence = phaseDefenceOption(room.snapshot, me, radialTarget.id);
    const smoke = smokescreenOptions(room.snapshot, me, radialTarget.id);
    for (const choice of smoke?.choices ?? []) radialActions.push({
      label: choice.label + ' · ' + choice.cost + ' CP', disabled: !connected,
      run: () => act({ type: 'resolveSmokescreen', id: radialTarget.id, mode: choice.mode, discount: 'discount' in choice ? choice.discount : undefined }),
    });
    const counterChoice = counterOwner === me && counter?.choices.find(choice => radialTarget.id.startsWith(choice.unit + '-'));
    if (counterChoice) for (const cost of counterChoice.costs) radialActions.push({
      label: (cost.stratagem ?? (cost.ability ? 'Destroyer of Futures' : 'Counteroffensive')) + ' · ' + cost.cost + ' CP', disabled: !connected,
      run: () => act({ type: 'resolveCounteroffensive', id: radialTarget.id, ability: cost.ability, stratagem: cost.stratagem, discount: cost.discount }),
    });
    if (reverberatingSummons?.owner === me && reverberatingSummons.source === radialTarget.id) {
      for (const [target, name] of reverberatingSummons.names) radialActions.push({
        label: 'Reverberating Summons · ' + name, disabled: !connected, run: () => act({ type: 'resolveReverberatingSummons', target }),
      });
    }
    const storm = lordOfTheStormOption(room.snapshot, me, radialTarget.id);
    if (storm) radialActions.push({ label: 'Lord of the Storm · целей: ' + storm.targets.size, disabled: !connected,
      run: () => act({ type: 'resolveLordOfTheStorm', id: radialTarget.id, use: true }) });
    if (phaseDefence) radialActions.push({
      label: phaseDefence.rule.name + ' · InSv ' + phaseDefence.rule.save + '+', disabled: !connected,
      run: () => act({ type: 'resolvePhaseDefence', id: radialTarget.id, use: true }),
    });
    if (canSelectFatedHero(room.snapshot, me, radialTarget.id)) for (const keyword of fatedHeroKeywords) radialActions.push({
      label: 'Fated Hero · ' + keyword, disabled: !connected, run: () => act({ type: 'selectFatedHero', id: radialTarget.id, keyword }),
    });
    if (canSelectVulkanObjective(room.snapshot, me, radialTarget.id)) room.snapshot.layout?.objectives.forEach((objective, index) => {
      radialActions.push({ label: 'Seeker of the Unfound · ' + objective.name, disabled: !connected,
        run: () => act({ type: 'selectVulkanObjective', id: radialTarget.id, objective: index }) });
    });
    if (frenzyOptions.some(model => model.owner === me && model.id === radialTarget.id)) radialActions.push({
      label: 'Frenzy · следующий Fight', disabled: !connected,
      run: () => act({ type: 'resolveHelbruteFrenzy', id: radialTarget.id, use: true }),
    });
    if (darkRitualOption(room.snapshot, me, radialTarget.id)) radialActions.push({ label: 'Dark Ritual', disabled: !connected,
      run: () => act({ type: 'useDarkRitual', id: radialTarget.id }) });
    if (empowerment) radialActions.push({ label: empowerment, disabled: !connected,
      run: () => act({ type: 'useFightEmpowerment', id: radialTarget.id }) });
    if (unitHealing) {
      const heal = { type: 'healCommandUnit' as const, id: radialTarget.id };
      if (unitHealing.targets) {
        for (const [target, entry] of unitHealing.targets) {
          if (entry.heal) radialActions.push({ label: unitHealing.rule + ' · Лечить ' + entry.name, disabled: !connected,
            run: () => act({ ...heal, target }) });
          if (entry.characters.length) radialActions.push({ label: unitHealing.rule + ' · Вернуть Character · ' + entry.name, disabled: !connected,
            run: () => act({ ...heal, target, revive: true }) });
        }
      } else radialActions.push({ label: unitHealing.rule, disabled: !connected, run: () => act(heal) });
      if (unitHealing.orderly) radialActions.push({ label: 'Crude Surgery · Catch Dat Red Bit', disabled: !connected,
        run: () => act({ ...heal, orderly: true }) });
    }
    const interruption = room.snapshot.fallBackInterruption?.owner === me &&
      room.snapshot.fallBackInterruption.options.find(option => option.id === radialTarget.id && !isFallBackInterruptionStratagem(option.rule));
    if (interruption && !damagePending) {
      radialActions.push({ label: interruption.rule, disabled: !connected,
        run: () => act({ type: 'resolveFallBackInterruption', id: interruption.id,
          rule: interruption.rule === 'Inescapable Judgement (Psychic)' ? interruption.rule : undefined }) });
      if (interruption.rule === 'Grasping Tendrils' || interruption.rule === 'Inescapable Judgement (Psychic)') radialActions.push({
        label: interruption.rule + ' · пропустить', disabled: !connected,
        run: () => act({ type: 'resolveFallBackInterruption', id: interruption.id, skip: true,
          rule: interruption.rule === 'Inescapable Judgement (Psychic)' ? interruption.rule : undefined }),
      });
    }
    const support = radialTarget.owner === me ? fightSupportOptions(room.snapshot, me, radialTarget.id) : undefined;
    const explosions = radialTarget.owner === me ? explodingHorrorsOptions(room.snapshot, me, radialTarget.id) : undefined;
    if (explosions) for (const [target, name] of explosions.targets) radialActions.push({
      label: 'Exploding Horrors · ' + name, disabled: !connected,
      run: () => setExplodingDraft({ id: radialTarget.id, target, models: [] }),
    });
    if (support?.modes) for (const mode of support.modes) radialActions.push({
      label: support.rule + ' · ' + mode, disabled: !connected,
      run: () => act({ type: 'selectFightSupport', id: radialTarget.id, choice: { mode } }),
    });
    if (support?.targets) for (const [target, name] of support.targets) radialActions.push({
      label: support.rule + ' · ' + name, disabled: !connected,
      run: () => act({ type: 'selectFightSupport', id: radialTarget.id, choice: { target } }),
    });
    const mortarion = radialTarget.owner === me && mortarionReactionOptions(room.snapshot, me, radialTarget.id);
    const packmate = krootPackmatesOptions(room.snapshot, me).find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (packmate) radialActions.push({ label: 'Kroot Packmates · ответить после атаки', disabled: !connected,
      run: () => act({ type: 'resolveKrootPackmates', unit: packmate.unit }) });
    if (mortarion) {
      const type = mortarion.rule === 'Boon of Death' ? 'resolveBoonOfDeath' : 'resolveInflamedReprisal';
      for (const [target, name] of mortarion.targets) radialActions.push({ label: mortarion.rule + ' · ' + name, disabled: !connected,
        run: () => act({ type, id: mortarion.source.id, target }) });
      radialActions.push({ label: mortarion.rule + ' · пропустить', disabled: !connected,
        run: () => act({ type, id: mortarion.source.id }) });
    }
    if (radialTarget.owner === me) {
      if (decoyTargetsOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Decoy Targets', disabled: !connected, run: () => setDecoyWindow(radialTarget.id),
      });
      for (const [target, name] of formidableResolveTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Formidable Resolve · ' + name, disabled: !connected,
        run: () => act({ type: 'useFormidableResolve', id: radialTarget.id, target }),
      });
      for (const [target, name] of unravelledFatesTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Unravelled Fates · ' + name, disabled: !connected,
        run: () => act({ type: 'useUnravelledFates', id: radialTarget.id, target }),
      });
      for (const { rule, targets } of sekhetarSupportOptions(room.snapshot, me, radialTarget.id)) for (const [target, { name }] of targets) {
        radialActions.push({ label: rule + ' · ' + name, disabled: !connected,
          run: () => act({ type: 'useSekhetarSupport', id: radialTarget.id, target, rule }) });
      }
      for (const mode of warpmeldSacrificeOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Warpmeld Sacrifice · ' + (mode === 'offence' ? '+1 Wound' : '−1 Wound по отряду'),
        title: 'До конца фазы. Затем отряд получает D3 смертельных ран.', disabled: !connected,
        run: () => act({ type: 'useWarpmeldSacrifice', id: radialTarget.id, mode }),
      });
      for (const mode of wrathOfKhorneOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Wrath of Khorne · ' + (mode === 'cleave' ? 'Cleave 1' : '+1 AP'), disabled: !connected,
        run: () => act({ type: 'selectWrathOfKhorne', id: radialTarget.id, mode }),
      });
      for (const option of greyKnightMoveOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: option.rule, disabled: !connected,
        run: () => act({ type: 'useGreyKnightMove', id: radialTarget.id, rule: option.rule }),
      });
      for (const option of greyKnightEnhancementOptions(room.snapshot, me, radialTarget.id)) {
        if (option.targets.size) for (const [target, label] of option.targets) {
          radialActions.push({ label: option.rule + ' · ' + label, disabled: !connected,
            run: () => act({ type: 'useGreyKnightEnhancement', id: radialTarget.id, rule: option.rule, target }) });
        }
        else radialActions.push({ label: option.rule, disabled: !connected,
          run: () => act({ type: 'useGreyKnightEnhancement', id: radialTarget.id, rule: option.rule }) });
      }
      if (channelledForceOption(room.snapshot, me, radialTarget.id)) for (const mode of ['lethal', 'sustained'] as const) {
        radialActions.push({ label: 'Channelled Force · ' + (mode === 'lethal' ? 'Lethal Hits' : 'Sustained Hits 1'),
          disabled: !connected, run: () => act({ type: 'chooseChannelledForce', id: radialTarget.id, mode }) });
      }
      if (exquisiteSwordsmanshipOption(room.snapshot, me, radialTarget.id)) for (const mode of ['lethal', 'sustained'] as const) {
        radialActions.push({ label: 'Exquisite Swordsmanship · ' + (mode === 'lethal' ? 'Lethal Hits' : 'Sustained Hits 1'),
          disabled: !connected, run: () => act({ type: 'chooseExquisiteSwordsmanship', id: radialTarget.id, mode }) });
      }
      if (blindingSpeedOption(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Blinding Speed · Fights First', disabled: !connected,
        run: () => act({ type: 'useBlindingSpeed', id: radialTarget.id }),
      });
      if (sensationalPerformanceOption(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Sensational Performance · +1 S и AP', disabled: !connected,
        run: () => act({ type: 'useSensationalPerformance', id: radialTarget.id }),
      });
      const psionic = psionicOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
      if (psionic) radialActions.push({
        label: 'Psionic Parasitism', disabled: !connected,
        run: () => { setDismissedPsionicPhase(''); setPsionicChoice({ source: psionic.source.id }); },
      });
      const selection = selectedShootingUnit(room.snapshot);
      if (shootingSelectionOption(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Выбрать для стрельбы', disabled: !connected,
        run: () => act({ type: 'selectShootingUnit', id: radialTarget.id }),
      });
      if (selection && radialTarget.id.startsWith(selection + '-') && !room.snapshot.pending && !room.snapshot.manualAttack) radialActions.push({
        label: 'Закончить выбор без выстрела', disabled: !connected,
        run: () => act({ type: 'selectShootingUnit', id: radialTarget.id, finish: true }),
      });
      for (const option of timedEnemyMarkOptions(room.snapshot, me, radialTarget.id)) {
        const rule = option.rule.rule;
        const blight = practiceBlightBombardmentOffer(room.snapshot, option, practiceMode);
        const visible = !blight && 'visible' in option.rule ? true : undefined;
        for (const [target, name] of blight?.targets ?? option.targets) {
          const sacrifices = option.sacrifices.get(target);
          if (sacrifices) {
            for (const [sacrifice, model] of sacrifices) radialActions.push({
              label: rule + ' · ' + model + ' (' + sacrifice + ') → ' + name, disabled: !connected,
              run: () => act({ type: 'markForTimedEffect', id: radialTarget.id, rule, target, sacrifice }),
            });
          } else {
            const command = blight ? blight.command(target) : { type: 'markForTimedEffect', id: radialTarget.id, rule, target, visible } satisfies Command['action'];
            radialActions.push({ label: rule + ' · ' + name, title: visible ? 'Подтвердить видимость цели' : undefined,
              disabled: !connected, run: () => act(command) });
            if (option.rule.effect === 'battleShock') radialActions.push({ label: rule + ' · ' + name + ' · внешние кубы',
              disabled: !connected, run: () => act({ ...command, external: true }) });
          }
        }
        if (blight ? blight.targetless : !('required' in option.rule) || visible) radialActions.push({
          label: rule + (blight ? ' · ' + blight.targetlessLabel : 'required' in option.rule ? ' · нет видимых целей' : ' · пропустить'), disabled: !connected,
          run: () => act(blight ? blight.command() : { type: 'markForTimedEffect', id: radialTarget.id, rule }),
        });
      }
    }
    if (hunted) {
      for (const [target, name] of hunted.targets) radialActions.push({ label: hunted.label + ' · ' + name, disabled: !connected,
        run: () => act({ type: 'selectHuntedUnit', id: radialTarget.id, target }) });
      if (hunted.optional) radialActions.push({ label: hunted.label + ' · пропустить', disabled: !connected,
        run: () => act({ type: 'selectHuntedUnit', id: radialTarget.id }) });
    }
    if (demolition?.id === radialTarget.id && demolition.owner === me && !demise && !room.snapshot.floatingDeath?.length &&
        !room.snapshot.floatingDeathDamage && !room.snapshot.deadlyDemiseDamage?.length) {
      for (const [target, name] of demolitionChargeTargets(room.snapshot, demolition)) {
        radialActions.push({ label: 'Demolition Charges · ' + name, disabled: !connected,
          run: () => act({ type: 'resolveDemolitionCharges', id: demolition.id, target }) });
      }
    }
    const commander = radialTarget.owner === me && commanderModeOptions(room.snapshot, me, radialTarget.id);
    const surgeUnit = radialTarget.id.split('-').slice(0, 2).join('-');
    if (radialTarget.owner === me && desperatePactOption(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Desperate Devotion', disabled: !connected,
        run: () => act({ type: 'startDesperatePact', id: radialTarget.id }) });
    }
    for (const { payment } of eyeOfTheGodsOptions(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Eye of the Gods · ' + payment.label, disabled: !connected,
        run: () => act({ type: 'useEyeOfTheGods', id: radialTarget.id, discount: payment.discount }) });
    }
    if (radialTarget.owner === me && !room.snapshot.pending) for (const rule of rosterStratagemNames) {
      const targets = rosterStratagemTargets(room.snapshot, me, rule, true);
      const first = targets.find(entry => entry.unit === surgeUnit);
      if (!first) continue;
      const pair = first.synapse && (rule === 'Predatory Imperative' || rule === 'Endless Swarm');
      const payments = rosterStratagemPayments(room.snapshot, me,
        first.supportPartners ? [surgeUnit, ...first.supportPartners.map(other => other.unit)] :
          first.allowPair ? targets.map(target => target.unit) : pair ? targets.filter(target => target.synapse).map(target => target.unit) : [surgeUnit], rule);
      if (payments.length) radialActions.push({ label: rule + ' · ' + payments[0].label,
        disabled: !connected, run: () => {
          if (rule === 'Devoted Duellists') {
            setFlexibleOrderUnits([surgeUnit]);
            setActiveStratagemPicker(rule);
          } else setRosterStratagem({ rule, unit: surgeUnit });
        } });
    }
    if (radialTarget.owner === me && surgeTargets.some(target => target.unit === surgeUnit)) {
      radialActions.push({ label: 'Adrenal Surge · 2 CP', disabled: !connected,
        run: () => setAdrenalSurgeUnit(surgeUnit) });
    }
    if (commander) for (const mode of commander.config.modes) {
      if (mode === 'Invocation of Machine Vengeance' || commander.config.rule === 'Rod of the War Forge') {
        for (const [target, name] of commander.targets) radialActions.push({ label: mode + ' · ' + name, disabled: !connected,
          run: () => act({ type: 'selectCommanderMode', id: radialTarget.id, mode, target }) });
      } else radialActions.push({ label: mode, disabled: !connected,
        run: () => act({ type: 'selectCommanderMode', id: radialTarget.id, mode }) });
    }
    if (radialTarget.owner === me) for (const [target, name] of treasonOfTzeentchTargets(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Treason of Tzeentch · ' + name, disabled: !connected,
        run: () => act({ type: 'applyTreasonOfTzeentch', id: radialTarget.id, target }) });
    }
    if (radialTarget.owner === me && psychicBarrierOption(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Psychic Barrier', disabled: !connected, title: 'На 2+ InSv 4+ до конца фазы, на 1 D3 смертельных ран',
        run: () => act({ type: 'resolvePsychicBarrier', id: radialTarget.id, use: true }) });
      radialActions.push({ label: 'Пропустить · Psychic Barrier', disabled: !connected,
        run: () => act({ type: 'resolvePsychicBarrier', id: radialTarget.id, use: false }) });
    }
    if (psychicVeilOption(room.snapshot, me, radialTarget.id)) radialActions.push({ label: 'Psychic Veil', disabled: !connected,
      run: () => act({ type: 'usePsychicVeil', id: radialTarget.id }) });
    if (radialTarget.owner === me) for (const power of ['Quickening', 'Transfixing Gaze'] as const) {
      if (!mephistonPowerOption(room.snapshot, me, radialTarget.id, power)) continue;
      radialActions.push({ label: power, disabled: !connected, title: 'На 1 отряд становится Battle-shocked',
        run: () => act({ type: 'resolveMephistonPower', id: radialTarget.id, power, use: true }) });
      if (power === 'Transfixing Gaze') radialActions.push({ label: 'Пропустить · ' + power, disabled: !connected,
        run: () => act({ type: 'resolveMephistonPower', id: radialTarget.id, power, use: false }) });
    }
    const conviction = radialTarget.owner === me && fieryConvictionOption(room.snapshot, me, radialTarget.id);
    if (conviction) {
      if (conviction.leadership !== undefined) radialActions.push({ label: 'Fiery Conviction · Leadership', disabled: !connected,
        run: () => act({ type: 'resolveFieryConviction', id: radialTarget.id }) });
      for (const miracle of conviction.miracles) radialActions.push({ label: 'Fiery Conviction · Miracle Die ' + miracle.value,
        disabled: !connected, run: () => act({ type: 'resolveFieryConviction', id: radialTarget.id, miracle: miracle.id }) });
    }
    if (radialTarget.owner === me && lionModeOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Primarch of the First Legion', disabled: !connected, run: () => setLionDraft({ id: radialTarget.id, modes: [] }),
    });
    if (howlingOnslaughtOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Howling Onslaught', disabled: !connected, run: () => act({ type: 'useHowlingOnslaught', id: radialTarget.id }),
    });
    if (untoDeathOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Unto Death', disabled: !connected, run: () => act({ type: 'useUntoDeath', id: radialTarget.id }),
    });
    if (matriarchRelicOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Relics of the Matriarchs', disabled: !connected, run: () => setRelicDraft({ id: radialTarget.id, relics: [] }),
    });
    if (ctanPowerOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Powers of the C’tan', disabled: !connected, run: () => setCtanDraft({ id: radialTarget.id, powers: [] }),
    });
    const hosts = radialTarget.owner === me && surrogateHostsOptions(room.snapshot, me, radialTarget.id);
    if (hosts) for (const target of hosts.targets) radialActions.push({ label: 'Surrogate Hosts · ' + target.name, disabled: !connected,
      title: 'Уничтожить выбранную модель и перенести Trazyn на её позицию с полными ранами',
      run: () => act({ type: 'useSurrogateHosts', id: radialTarget.id, target: target.id }) });
    if (radialTarget.owner === me && counterstrategistOptions(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Counterstrategist', disabled: !connected, run: () => setCounterstrategistDraft({ id: radialTarget.id }) });
      radialActions.push({ label: 'Counterstrategist · пропустить', disabled: !connected,
        run: () => act({ type: 'useCounterstrategist', id: radialTarget.id }) });
    }
    const wrath = room.snapshot.unleashWrathOwner === me && unleashWrathOptions(room.snapshot, me, radialTarget.id);
    if (wrath) {
      for (const [target, enemyModel] of wrath.targets) {
        radialActions.push({ label: 'Unleash Wrath · стрелять · ' + enemyModel.unit, disabled: !connected,
          run: () => act({ type: 'useUnleashWrath', id: radialTarget.id, choice: { target, mode: 'shoot' } }) });
        if (wrath.charge.has(target)) radialActions.push({ label: 'Unleash Wrath · чардж · ' + enemyModel.unit, disabled: !connected,
          run: () => act({ type: 'useUnleashWrath', id: radialTarget.id, choice: { target, mode: 'charge' } }) });
      }
      radialActions.push({ label: 'Пропустить · Unleash Wrath', disabled: !connected,
        run: () => act({ type: 'useUnleashWrath', id: radialTarget.id }) });
    }
    if (radialTarget.owner === me) for (const option of moraleAbilityOptions(room.snapshot, me, radialTarget.id)) {
      for (const target of option.targets) {
        const label = option.rule + ' · ' + (option.visible ? 'Цель видна · ' : '') + (target.casualty ? 'Уничтожить · ' : '') + target.name;
        const command = { type: 'useMoraleAbility' as const, id: radialTarget.id, rule: option.rule, target: target.key,
          visible: option.visible ? true as const : undefined };
        radialActions.push({ label, disabled: !connected, run: () => act(command) });
        if ((!option.recovery || target.test) && target.units.length) radialActions.push({ label: label + ' · внешние кубы',
          disabled: !connected, run: () => act({ ...command, external: true }) });
      }
    }
    const takeOff = radialTarget.owner === me && skyMoveOption(room.snapshot, me, radialTarget.id);
    if (takeOff) {
      const active = !!skyMoveFor(room.snapshot, radialTarget.id);
      radialActions.push({ label: active ? 'Отменить Take to the Skies' : takeOff.hover ? 'Take to the Skies · Hover' : 'Take to the Skies · −2″',
        disabled: !connected, pressed: active, run: () => act({ type: 'takeToTheSkies', id: radialTarget.id, enabled: !active }) });
    }
    if (radialTarget.owner === me) for (const [target, name] of sallyForthOptions(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Sally Forth · ' + name, disabled: !connected,
        run: () => act({ type: 'selectSallyForth', id: radialTarget.id, target }) });
    }
    if (radialTarget.owner === me) for (const stance of martialKatahOptions(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Martial Ka’tah · ' + stance, disabled: !connected,
        run: () => act({ type: 'selectMartialKatah', id: radialTarget.id, stance }) });
      if (stance === 'Rendax' || stance === 'Kaptaris') for (const [target, model] of favouredKatahTargets(room.snapshot, me, radialTarget.id, stance)) {
        radialActions.push({ label: stance + ' · ' + model.unit + ' · ' + target, disabled: !connected,
          run: () => act({ type: 'selectMartialKatah', id: radialTarget.id, stance, target }) });
      }
    }
    if (canReadyMartialKatah(room.snapshot, me, radialTarget.id)) {
      radialActions.push({ label: 'Master of Ka’tahs', disabled: !connected,
        run: () => act({ type: 'readyMartialKatah', id: radialTarget.id }) });
    }
    if (onPlanOverwatch && overwatchAvailable && !template && radialTarget.owner === me && radialTarget.wounds > 0 &&
        markedForThreat.every(model => model.id.startsWith(statusUnit + '-'))) {
      const blockedBy = overwatchBlocked(room.snapshot, radialTarget.id);
      const members = own.filter(model => model.id.startsWith(statusUnit + '-') && model.position && model.wounds > 0);
      const eligible = stratagemTargetAvailable(room.snapshot, radialTarget.id) && !blockedBy &&
        !stratagemBlockedByBattleShock(room.snapshot, members) && !members.some(model =>
          hasKeyword(model.keywords, 'TITANIC') || enemyWithin(model, model.position!, model.angle ?? 0, models, 2, 5));
      const standard = room.snapshot.overwatchTurn !== cpTurn(room.snapshot) &&
        room.snapshot.overwatchTargets?.[statusUnit] !== movementPhaseKey(room.snapshot);
      const cp = room.snapshot.scores?.[me]?.cp ?? 0;
      if (standard) radialActions.push({ label: 'Fire Overwatch', disabled: !connected || !eligible || cp < 1,
        title: blockedBy ?? (!eligible ? 'Этот отряд сейчас не может использовать стратагему' : cp < 1 ? 'Недостаточно CP · требуется 1' : 'Разыграть за 1 CP'),
        run: () => onPlanOverwatch(radialTarget.id, 'regular') });
      if (standard) for (const [discount, source] of stratagemDiscounts(room.snapshot, me, radialTarget.id, 'fireOverwatch')) radialActions.push({
        label: 'Fire Overwatch · ' + source.name, disabled: !connected || !eligible,
        title: blockedBy ?? (!eligible ? 'Отряд не соответствует условиям Fire Overwatch' : 'Разыграть за 0 CP'), run: () => onPlanOverwatch(radialTarget.id, 'discount:' + discount),
      });
      for (const overwatchAbility of availableOverwatchAbilities(room.snapshot, me, radialTarget.id)) {
        const rule = overwatchAbilityRules[overwatchAbility];
        if (overwatchAbility === 'brutalExample') {
          for (const casualty of brutalExampleCasualties(room.snapshot, me, radialTarget.id)) radialActions.push({
            label: rule.name + ' · ' + brutalExampleCasualtyLabel(room.snapshot, casualty), disabled: !connected || !eligible,
            title: 'Fire Overwatch за 0 CP. Выбранная модель будет уничтожена',
            run: () => onPlanOverwatch(radialTarget.id, overwatchAbility + ':' + casualty.id),
          });
          continue;
        }
        radialActions.push({ label: rule.name, disabled: !connected || !eligible || cp < rule.cost,
          title: blockedBy ?? (!eligible ? 'Этот отряд сейчас не может использовать стратагему' : cp < rule.cost ? 'Недостаточно CP · требуется ' + rule.cost : 'Fire Overwatch · ' + rule.cost + ' CP · попадание на ' + overwatchHitThreshold(room.snapshot, me, radialTarget.id, overwatchAbility) + '+'),
          run: () => onPlanOverwatch(radialTarget.id, overwatchAbility) });
      }
    }
    const canSetStatus = !template && radialTarget.owner === me && room.snapshot.firstPlayer &&
      !room.snapshot.preBattle && !room.snapshot.finished && !room.snapshot.finalScoring && connected &&
      (!room.snapshot.pending || room.snapshot.pending.type === 'transition') &&
      markedForThreat.every(model => model.id.startsWith(statusUnit + '-'));
    if (canSetStatus) {
      if (regeneration?.owner === me && regeneration.options.includes(radialTarget.id)) {
        radialActions.push({ label: 'Regenerating Monstrosities', run: () => act({ type: 'chooseRegeneration', id: radialTarget.id }) });
      }
      if (reanimation && !reanimation.reroll && !reanimation.projectors?.length && reanimationOwner === me && radialTarget.id.startsWith(reanimation.unit + '-')) {
        const name = reanimation.rule ?? 'Reanimation Protocols';
        radialActions.push({ label: name, run: () => setRevivalDraft({
          source: reanimation.unit, ability: 'resolveReanimation', name,
        }) });
      }
      if (fleshcraftOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Fleshcraft · 1 Pain token', run: () => act({ type: 'fleshcraft', id: radialTarget.id }),
      });
      if (reanimationOwner === me && !reanimation?.reroll && reanimation?.projectors?.includes(radialTarget.id)) {
        radialActions.push({ label: 'Nanoscarab Projector', run: () => act({
          type: 'useNanoscarabProjector', unit: reanimation.unit, id: radialTarget.id,
        }) });
      }
      const barge = repairBarge?.owner === me && repairBarge.options.find(option => option.id === radialTarget.id);
      if (barge) for (const target of barge.units) radialActions.push({
        label: 'Repair Barge · ' + (own.find(model => model.id.startsWith(target + '-'))?.unit ?? target),
        run: () => act({ type: 'useRepairBarge', id: barge.id, unit: target }),
      });
      for (const [unit, name] of resurrectionOrbTargets(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Resurrection Orb · ' + name,
        run: () => act({ type: 'useResurrectionOrb', id: radialTarget.id, unit }),
      });
      if (canSelectFulgrimMode(room.snapshot, me, radialTarget.id)) {
        for (const mode of ['form', 'speed', 'hypnosis'] as const) radialActions.push({
          label: fulgrimModeNames[mode], run: () => act({ type: 'selectFulgrimMode', id: radialTarget.id, mode }),
        });
      }
      if (canSelectRaiderMode(room.snapshot, me, radialTarget.id)) {
        for (const mode of ['masters', 'speed', 'visions', 'aethersails'] as const) radialActions.push({
          label: raiderModes[mode], run: () => act({ type: 'selectRaiderMode', id: radialTarget.id, mode }),
        });
      }
      if (canSelectArchonsWill(room.snapshot, me, radialTarget.id)) room.snapshot.layout?.objectives.forEach(({ name }, objective) => {
        radialActions.push({ label: 'Archon’s Will · ' + name,
          run: () => act({ type: 'selectArchonsWill', id: radialTarget.id, objective }) });
      });
      const sourceId = radialTarget.id;
      const sourceUnit = sourceId.split('-').slice(0, 2).join('-');
      const draft = room.snapshot.proximityMoveDraft?.includes(sourceUnit);
      if (draft && !room.snapshot.proximityMove && embarkOptions({
        ...room.snapshot,
        lastMovement: { phase: movementPhaseKey(room.snapshot), units: [sourceUnit] },
      }, me, sourceId).size) {
        radialActions.push({
          label: 'Завершить движение для посадки',
          run: () => act({ type: 'checkUnit', id: sourceId }),
        });
      }
      const brazen = brazenIdolOptions(room.snapshot, me).find(option => option.model.id === sourceId);
      if (brazen) for (const idol of khorneIdolNames) for (const payment of brazen.payments) radialActions.push({
        label: 'Brazen Idol · ' + idol + ' · ' + payment.label,
        run: () => act({ type: 'selectKhorneIdol', id: sourceId, idol, discount: payment.discount }),
      });
      for (const [transport, carrier] of embarkOptions(room.snapshot, me, sourceId)) radialActions.push({
        label: 'Сесть в транспорт · ' + carrier.unit, run: () => act({ type: 'embarkUnit', id: sourceId, transport }),
      });
      for (const unit of proximityPassengers(room.snapshot, me, sourceId)) {
        const passenger = own.find(model => model.id.startsWith(unit + '-') && model.wounds > 0);
        const landing = passenger && aggressiveDisembarkationOptions(room.snapshot, me, passenger.id);
        const payment = landing?.payments.find(option => option.discount) ?? landing?.payments[0];
        if (passenger && payment) radialActions.push({
          label: 'Aggressive Disembarkation · ' + passenger.unit + ' · ' + payment.label,
          run: () => {
            selectModel(passenger.id);
            setDisembarkMode('aggressive');
          },
        });
      }
      const reactiveBoarding = reactiveEmbarkOptions(room.snapshot, me, sourceId);
      if (reactiveBoarding) for (const [unit, model] of reactiveBoarding.targets) radialActions.push({
        label: reactiveBoarding.rule + ' · ' + model.unit,
        run: () => act({ type: 'reactiveEmbark', transport: sourceId, unit }),
      });
      if (combatEmbarkation?.owner === me && combatBoarding?.transport === sourceId && !combatBoarding.rule) {
        for (const unit of combatBoarding.units) {
          const target = own.find(model => model.id.startsWith(unit + '-') && model.position && model.wounds > 0);
          if (target) radialActions.push({ label: 'Combat Embarkation · ' + target.unit,
            run: () => act({ type: 'resolveCombatEmbarkation', transport: sourceId, unit }) });
        }
        radialActions.push({ label: 'Пропустить · Combat Embarkation',
          run: () => act({ type: 'resolveCombatEmbarkation', transport: sourceId }) });
      }
      const deck = onPlanAttack && !room.snapshot.pending ? firingDeckSelections(room.snapshot, me, sourceId) : undefined;
      if (deck?.weapons.length) radialActions.push({
        label: 'Firing Deck ' + deck.limit,
        run: () => { selectModel(sourceId); setFiringDeckSource(sourceId); },
      });
      if (([undefined, 'gheistskull', 'native'] as const).some(option => {
        const selected = explosivesOptions(room.snapshot, me, sourceId, option);
        return selected?.targets.size && (!selected.cost || (room.snapshot.scores?.[me]?.cp ?? 0) >= 1 ||
          stratagemDiscounts(room.snapshot, me, sourceId).size);
      })) radialActions.push({ label: 'Explosives', run: () => setExplosivesSource(sourceId) });
      const impact = crushingImpactOptions(room.snapshot, me, sourceId);
      for (const option of chargeMortal.filter(entry => sourceId.startsWith(entry.unit + '-'))) {
        for (const [target, { name }] of option.targets) for (const payment of option.payments) {
          for (const yieldCost of votannStratagemYieldOptions(room.snapshot, me, option.rule)) radialActions.push({
            label: option.rule + ' · ' + name + ' · ' + payment.label + (yieldCost ? ' + ' + yieldCost + ' YP' : ''),
            run: () => act({ type: 'useChargeMortalStratagem', rule: option.rule, id: sourceId, target, discount: payment.discount,
              spendYield: yieldCost === 2 ? 2 : undefined }),
          });
        }
      }
      if (room.snapshot.crushingImpactWindow === sourceId.split('-').slice(0, 2).join('-') &&
          !stratagemTargetAvailable(room.snapshot, sourceId)) radialActions.push({
        label: 'Crushing Impact · уже применена другая стратагема',
        disabled: true, run: () => {},
      });
      if (impact) for (const [target, name] of impact.targets) {
        if (impact.free) radialActions.push({ label: impact.free + ' · ' + name + ' · 0 CP',
          run: () => act({ type: 'useCrushingImpact', id: sourceId, target, free: true }) });
        if (!impact.normal) continue;
        if ((room.snapshot.scores?.[me]?.cp ?? 0) >= 1) radialActions.push({ label: 'Crushing Impact · ' + name + ' · 1 CP',
          run: () => act({ type: 'useCrushingImpact', id: sourceId, target }) });
        for (const [discount, choice] of stratagemDiscounts(room.snapshot, me, sourceId)) {
          radialActions.push({ label: 'Crushing Impact · ' + choice.name + ' · ' + name + ' · 0 CP',
            run: () => act({ type: 'useCrushingImpact', id: sourceId, target, discount }) });
        }
      }
      const suppression = overwatchBlockOptions(room.snapshot, me, radialTarget.id);
      if (suppression) for (const [target, name] of suppression.targets) radialActions.push({
        label: suppression.name + ' · ' + (suppression.visible ? 'видимый ' : '') + name,
        run: () => act({ type: 'useOverwatchBlock', id: sourceId, target, visible: suppression.visible ? true : undefined }),
      });
      if (postShotChoice?.source === radialTarget.id && postShotChoice.owner === me) {
        const external = postShotImpactRules.get(postShotChoice.rule)?.effect === 'battle-shock';
        for (const { target, name } of postShotChoice.rule === 'Vengeance Flare' ? [] : postShotTargets) {
          if (paidPostShot) for (const payment of postShotPayments) radialActions.push({ label: postShotChoice.rule + ' · ' + name + ' · ' + payment.label,
            run: () => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, discount: payment.discount }) });
          else radialActions.push({ label: postShotChoice.rule + ' · ' + name,
            run: () => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target }) });
          if (external) radialActions.push({ label: postShotChoice.rule + ' · внешние кубы · ' + name,
            run: () => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, external: true }) });
        }
        if (postShotImpactRules.get(postShotChoice.rule)?.optional) radialActions.push({
          label: 'Пропустить · ' + postShotChoice.rule, run: () => act({ type: 'resolvePostShotImpact', id: postShotChoice.source }),
        });
      }
      if (room.snapshot.active === me && room.snapshot.raiderAdvanceWindow === radialTarget.id) radialActions.push({
        label: 'Aethersails · перебросить Advance', run: () => act({ type: 'rerollRaiderAdvance', id: radialTarget.id }),
      });
      if (room.snapshot.active === me && room.snapshot.painAdvanceWindow === radialTarget.id.split('-').slice(0, 2).join('-')) radialActions.push({
        label: 'Lithe Agility · перебросить Advance', run: () => act({ type: 'rerollPainAdvance', id: radialTarget.id }),
      });
      if (room.snapshot.active === me && room.snapshot.waaaghAdvanceWindow === radialTarget.id.split('-').slice(0, 2).join('-')) radialActions.push({
        label: 'Waaagh! · перебросить Advance', run: () => act({ type: 'rerollWaaaghAdvance', id: radialTarget.id }),
      });
      if (room.snapshot.active === me && room.snapshot.autarchAdvanceWindow === radialTarget.id.split('-').slice(0, 2).join('-')) radialActions.push({
        label: 'Superlative Strategist · перебросить Advance', run: () => act({ type: 'rerollAutarchAdvance', id: radialTarget.id }),
      });
      if (room.snapshot.active === me && room.snapshot.forwardsAdvanceWindow === statusUnit) radialActions.push({
        label: 'Forwards, for Blood! · перебросить Advance', run: () => act({ type: 'rerollForwardsAdvance', id: radialTarget.id }),
      });
      const bannerAdvance = sacredBannerReroll(room.snapshot, me, radialTarget.id);
      if (canRerollAdvance(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: bannerAdvance ? 'Sacred Banner · Advance · 0 CP' : 'Command Re-roll · Advance · 1 CP', disabled: !connected,
        run: () => act({ type: 'rerollAdvance', id: radialTarget.id }),
      });
      if (canRerollAdvance(room.snapshot, me, radialTarget.id)) for (const die of miracles) radialActions.push({
        label: (bannerAdvance ? 'Sacred Banner' : 'Command Re-roll') + ' · Advance · Miracle Die ' + die.value + (bannerAdvance ? ' · 0 CP' : ' · 1 CP'), disabled: !connected,
        run: () => act({ type: 'rerollAdvance', id: radialTarget.id, miracle: die.id }),
      });
      if (canRerollAdvance(room.snapshot, me, radialTarget.id, undefined, true)) radialActions.push({
        label: 'Perfectly Adapted · Advance', disabled: !connected,
        run: () => act({ type: 'rerollAdvance', id: radialTarget.id, perfectlyAdapted: true }),
      });
      if (canRerollAdvance(room.snapshot, me, radialTarget.id, undefined, false, true)) radialActions.push({
        label: 'Fates in Flux · перебросить Advance · 1 Flux token', disabled: !connected,
        run: () => act({ type: 'rerollAdvance', id: radialTarget.id, flux: true }),
      });
      if (room.snapshot.advanceRerollWindow === statusUnit) for (const [discount, { name }] of stratagemDiscounts(room.snapshot, me, statusUnit, 'commandReroll')) {
        if (canRerollAdvance(room.snapshot, me, radialTarget.id, discount)) radialActions.push({
          label: name + ' · Advance · 0 CP', disabled: !connected,
          run: () => act({ type: 'rerollAdvance', id: radialTarget.id, discount }),
        });
        if (canRerollAdvance(room.snapshot, me, radialTarget.id, discount)) for (const die of miracles) radialActions.push({
          label: name + ' · Advance · Miracle Die ' + die.value + ' · 0 CP', disabled: !connected,
          run: () => act({ type: 'rerollAdvance', id: radialTarget.id, discount, miracle: die.id }),
        });
      }
      const leaderReroll = room.snapshot.active === me && room.snapshot.leaderAdvanceWindow === statusUnit && leaderAdvanceReroll(room.snapshot, statusUnit);
      if (leaderReroll) radialActions.push({ label: leaderReroll + ' · перебросить Advance',
        run: () => act({ type: 'rerollLeaderAdvance', id: radialTarget.id }) });
      const riled = rileMovementOptions(room.snapshot, me, radialTarget.id);
      if (riled?.targets.size) radialActions.push({ label: riled.rule, run: () => setRileSource(radialTarget.id) });
      const repair = repairOptions(room.snapshot, me, radialTarget.id);
      if (repair?.targets.size) radialActions.push({ label: repair.name, run: () => setRepairSource(radialTarget.id) });
      if (tearsOfIshaOptions(room.snapshot, me, radialTarget.id).size) {
        radialActions.push({ label: 'Tears of Isha', run: () => setRevivalDraft({
          source: radialTarget.id, ability: 'useTearsOfIsha', name: 'Tears of Isha',
        }) });
      }
      for (const rule of commandHealingOptions(room.snapshot, me, radialTarget.id)) radialActions.push({ label: rule + ' · лечение',
        disabled: !connected, run: () => act({ type: 'useCommandHealing', id: radialTarget.id, rule }) });
      if (nartheciumOptions(room.snapshot, me, radialTarget.id).size) {
        const unit = room.snapshot.armies?.[me]?.[Number(radialTarget.id.split('-')[1])];
        const name = unit && nartheciumVariant(unit);
        if (name) radialActions.push({ label: name, run: () => setRevivalDraft({
          source: radialTarget.id, ability: 'useNarthecium', name,
        }) });
      }
      const samples = choiceSamplesOptions(room.snapshot, me, radialTarget.id);
      if (samples && (samples.targets.size || samples.cp)) radialActions.push({
        label: 'Choice Samples', run: () => setRevivalDraft({ source: radialTarget.id, ability: 'useChoiceSamples', name: 'Choice Samples' }),
      });
      if (makariBannerTargets(room.snapshot, me, radialTarget.id).size) radialActions.push({
        label: 'Makari, Hoist Dat Banner!', run: () => setBannerDraft({ id: radialTarget.id, targets: [] }),
      });
      for (const type of ['useNeuralDisruption', 'useHarbingerOfDespair', 'useNeocapacitorShields'] as const) {
        const rule = shockSourceRules[type];
        if (rule.targets(room.snapshot, me, radialTarget.id).size) radialActions.push({ label: rule.title,
          run: () => setShockSource({ id: radialTarget.id, type }) });
      }
      if (neuroloidTargets(room.snapshot, me, radialTarget.id).size) radialActions.push({ label: 'Neuroloids',
        run: () => setNeuroloidDraft({ id: radialTarget.id, targets: [] }) });
      const performing = room.snapshot.unitActions?.[statusUnit] === cpTurn(room.snapshot);
      const shocked = own.some(model => model.id.startsWith(statusUnit + '-') && model.battleShocked);
      const test = commandBattleShockTest(room.snapshot, me, radialTarget.id);
      if (test) radialActions.push({ label: 'Проверка боевого шока · ' + test.dice + 'D6',
        title: test.auras.length ? test.auras.map(aura => aura.name).join(', ') : undefined,
        run: () => act({ type: 'rollBattleShock', id: radialTarget.id }) });
      if (test) radialActions.push({ label: 'Боевой шок · внешние кубы',
        run: () => setBattleShockDraft({ id: radialTarget.id, dice: Array(test.dice).fill(0) }) });
      if (test) for (const die of miracles) radialActions.push({
        label: 'Battle-shock · Miracle ' + die.value, disabled: !connected,
        run: () => act({ type: 'rollBattleShock', id: radialTarget.id, miracle: die.id }),
      });
      if (test) radialActions.push(...braveryActions(radialTarget.id).map(option => ({ ...option, disabled: !connected })));
      const alreadyShot = !performing && unitShotThisPhase(room.snapshot, radialTarget.id);
      const { phase, active, preBattle } = room.snapshot;
      for (const [kind, label, targets] of [
        ['cleanse', 'Cleanse', cleanseOptions(room.snapshot, me, radialTarget.id)],
        ['plunder', 'Plunder', plunderOptions(room.snapshot, me, radialTarget.id)],
      ] as const) if (targets.length) radialActions.push({
        label, run: () => setMissionPick({ turn: missionTurn, kind, unit: radialTarget.id }),
      });
      if (beaconChoices.has(statusUnit)) radialActions.push({
        label: 'Назначить Beacon', run: () => act({ type: 'designateBeacon', unit: statusUnit }),
      });
      for (const option of objectiveMissionActions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: option.name + ' · ' + room.snapshot.layout?.objectives[option.objective]?.name, disabled: !connected,
        run: () => act({ type: 'beginObjectiveMissionAction', unit: option.unit, objective: option.objective }),
      });
      for (const option of surveilActions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Surveil the Foe · ' + option.targetName + ' (' + option.target + ')', disabled: !connected,
        run: () => act({ type: 'beginSurveil', unit: option.unit, target: option.target }),
      });
      for (const area of deathTrapOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Booby Trap · Область ' + (area + 1), disabled: !connected,
        run: () => act({ type: 'beginDeathTrap', unit: statusUnit, area }),
      });
      for (const area of vanguardOperationOptions(room.snapshot, me, radialTarget.id)) radialActions.push({
        label: 'Vanguard Operation · Область ' + (area + 1), disabled: !connected,
        run: () => act({ type: 'beginVanguardOperation', unit: statusUnit, area }),
      });
      if (!preBattle && phase === 2 && active === me && !alreadyShot) radialActions.push({
        label: 'Экшен', pressed: performing, disabled: !connected || !performing && !unitHasCurrentPositiveOC(room.snapshot, me, statusUnit),
        run: () => act({ type: 'setUnitAction', id: radialTarget.id, performing: !performing }),
      });
      if (!preBattle && phase === 0 && active === me) radialActions.push({
        label: 'Батлшок', pressed: shocked,
        run: () => act({ type: 'setBattleShock', id: radialTarget.id, shocked: !shocked }),
      });
    }
    const canEdit = !template && !markedForThreat.length && current && !enemy && (freeEdit ||
      connected && !room.snapshot.finished && !room.snapshot.finalScoring &&
      (!room.snapshot.pending || room.snapshot.pending.type === 'transition'));
    if (singularWillOption(room.snapshot, me, radialTarget.id)) radialActions.push({
      label: 'Singular Will · D3+3″', disabled: !connected, run: () => act({ type: 'rollSingularWill', id: radialTarget.id }),
    });
    if (scoutLimit && current?.id === radialTarget.id && !template && !markedForThreat.length && !enemy) {
      const waitingForTurn = room.snapshot.preBattle?.next !== me;
      radialActions.push({ label: 'Scouts ' + scoutLimit + '″' + (waitingForTurn ? ' · ждём очередь' : ''),
        disabled: !connected || !!room.snapshot.pending,
        title: waitingForTurn ? 'Сейчас очередь оппонента' : undefined,
        run: () => {
        setFormationHistory([]); setMoveTogether(false); setScouting(true); setReforming(true);
      } });
    }
    const hypersensoryUnit = hypersensoryOptions.find(option => radialTarget.id.startsWith(option.unit + '-'));
    if (hypersensoryUnit) radialActions.push({ label: 'Hypersensory Scillia · выбрать отряд', disabled: !connected,
      run: () => selectHypersensoryUnit(hypersensoryUnit) });
    if (connected && proximity && proximity.hypersensoryPaid !== false && proximityOption && current?.id === radialTarget.id) {
      const accepted = proximity.options.find(option => option.limit !== undefined || option.disembarking || option.shooting);
      const rule = proximityMoveRules.get(proximityMoveRuleKey(proximityOption.rule));
      const disabled = !!accepted && accepted.unit !== proximityOption.unit;
      const goading = synapticGoadingOptions(room.snapshot, me, proximityOption.unit);
      if (goading) for (const objective of [...(goading.requiresObjective ? [] : [undefined]), ...goading.objectives]) radialActions.push({
        label: 'Synaptic Goading · ' + (objective?.name ?? 'к врагу') + ' · 1 CP', disabled: disabled || proximityPending,
        run: () => act({ type: 'useSynapticGoading', unit: proximityOption.unit, objective: objective?.index }),
      });
      if (proximityOption.synapticGoading && proximityOption.limit && !proximityOption.rerolled) radialActions.push({
        label: 'Synaptic Goading · перебросить D6', disabled: disabled || proximityPending || Object.keys(formationMoves).length > 0,
        run: () => act({ type: 'rerollSynapticGoading', unit: proximityOption.unit }),
      });
      const stageReaction = (mode?: 'battleline' | 'riled' | 'entrenched', surgeTarget?: string, reactionRule?: string,
        retreat?: 'ordered' | 'desperate', advance?: true, discount?: string, spendYield?: 2) => {
        if (proximityOption.transport || proximityOption.shot || proximityOption.mine) {
          if (!proximityOption.disembarking && !proximityOption.shooting) act({ type: 'acceptProximityMove', unit: proximityOption.unit });
          return;
        }
        setFormationHistory([]); setMoveTogether(false); setReforming(true);
        if (!proximityOption.limit) act({ type: 'acceptProximityMove', unit: proximityOption.unit, mode, surgeTarget, reactionRule,
          retreat, advance, discount, spendYield });
      };
      if (proximityOption.tacticalDisembark && !proximityOption.limit) {
        radialActions.push({ label: 'Tactical Disembark · Normal', disabled: disabled || proximityPending,
          run: () => stageReaction() });
        radialActions.push({ label: 'Tactical Disembark · Advance', disabled: disabled || proximityPending,
          run: () => stageReaction(undefined, undefined, undefined, undefined, true) });
      } else if (proximityOption.endFight && !proximityOption.limit) {
        const members = own.filter(model => model.id.startsWith(proximityOption.unit + '-') && model.position && model.wounds > 0);
        const enemies = (room.snapshot.models ?? []).filter(model => model.owner !== me && model.position && model.wounds > 0 && !hasKeyword(model.keywords, 'AIRCRAFT'));
        const { rules } = forcedFallBackRules(room.snapshot, members, enemies);
        const payments = endFightMoveRules.some(rule => rule.name === proximityOption.rule && 'stratagem' in rule) ?
          endFightMovePayments(room.snapshot, me, proximityOption.unit, proximityOption.rule) : [undefined];
        const available = !rules.size && !members.some(model => model.battleShocked);
        const moves = proximityOption.endFight === 'normal' ? [undefined] : available ? ['ordered' as const, 'desperate' as const] : ['desperate' as const];
        for (const payment of payments) for (const retreat of moves) radialActions.push({
          label: proximityOption.rule + ' · ' + (retreat === 'ordered' ? 'Ordered Retreat' : retreat === 'desperate' ? 'Desperate Escape' : 'Normal move') +
            (payment ? ' · ' + payment.label : ''), disabled: disabled || proximityPending,
          run: () => stageReaction(undefined, undefined, undefined, retreat, undefined, payment?.discount),
        });
      } else if (proximityOption.reactionRules && !proximityOption.limit) {
        const targets = surgeMoveTargets(room.snapshot, me, proximityOption.unit);
        for (const reactionRule of proximityOption.reactionRules) {
          if (reactionRule === 'Burning Vengeance' || reactionRule === 'Blazing Ire') {
            for (const option of embarkedReturnFireOptions(room.snapshot, me, proximityOption.unit, reactionRule)) for (const payment of option.payments) {
              radialActions.push({ label: reactionRule + ' · ' + option.model.unit + ' · ' + payment.label, disabled: disabled || proximityPending,
                run: () => act({ type: 'acceptProximityMove', unit: proximityOption.unit, reactionRule, passenger: option.unit, discount: payment.discount }) });
            }
            continue;
          }
          const afterShooting = afterShootingMoves.find(entry => entry.name === reactionRule);
          const config = shootingReactionMoves.find(entry => entry.name === reactionRule);
          if (afterShooting && !('surge' in afterShooting) || reactionRule === 'Shadow Masters · Stay Hidden' || config && 'normal' in config) {
            const payments = shootingReactionStratagem(reactionRule)
              ? shootingReactionStratagemPayments(room.snapshot, me, proximityOption.unit, reactionRule) : [undefined];
            for (const payment of payments) radialActions.push({
              label: reactionRule + (payment ? ' · ' + payment.label : ''), disabled: disabled || !!room.snapshot.pending,
              run: () => stageReaction(undefined, undefined, reactionRule, undefined, undefined, payment?.discount),
            });
            if (reactionRule === 'Evasive Repositioning' && ceramiteEntrenched(room.snapshot, proximityOption.unit)) {
              for (const payment of payments) radialActions.push({
                label: reactionRule + ' · D3+3' + (payment ? ' · ' + payment.label : ''), disabled: disabled || !!room.snapshot.pending,
                run: () => stageReaction('entrenched', undefined, reactionRule, undefined, undefined, payment?.discount),
              });
            }
            if (afterShooting && 'battleline' in afterShooting && proximityBattleline(room.snapshot, me).length) {
              radialActions.push({ label: reactionRule + ' · 12″ к Battleline', disabled: disabled || !!room.snapshot.pending,
                run: () => stageReaction('battleline', undefined, reactionRule) });
            }
          }
          else for (const [target, name] of reactionRule === 'The Path of Anguish' ?
            surgeMoveTargets(room.snapshot, me, proximityOption.unit, reactionRule) : targets) {
            const payments = shootingReactionStratagem(reactionRule)
              ? shootingReactionStratagemPayments(room.snapshot, me, proximityOption.unit, reactionRule) : [undefined];
            for (const payment of payments) radialActions.push({ label: reactionRule + ' · ' + name + (payment ? ' · ' + payment.label : ''),
              disabled: disabled || !!room.snapshot.pending,
              run: () => stageReaction(undefined, target, reactionRule, undefined, undefined, payment?.discount) });
          }
        }
      } else if (!proximityOption.limit && Object.hasOwn(reactiveMovementStratagems, proximityOption.rule)) {
        for (const payment of reactiveMovementStratagemPayments(room.snapshot, me, proximityOption.unit, proximity.trigger, proximityOption.rule)) {
          if (proximityOption.surge) {
            for (const [target, name] of surgeMoveTargets(room.snapshot, me, proximityOption.unit)) radialActions.push({
              label: proximityOption.rule + ' · ' + name + ' · ' + payment.label, disabled: disabled || proximityPending,
              run: () => stageReaction(undefined, target, undefined, undefined, undefined, payment.discount),
            });
          } else radialActions.push({ label: proximityOption.rule + ' · ' + payment.label, disabled: disabled || proximityPending,
            run: () => stageReaction(undefined, undefined, undefined, undefined, undefined, payment.discount) });
          if (proximityOption.rule === 'Claimstaker Reflex' &&
              votannStratagemYieldOptions(room.snapshot, me, proximityOption.rule).includes(2)) {
            radialActions.push({ label: proximityOption.rule + ' · ' + payment.label + ' + 2 YP',
              disabled: disabled || proximityPending,
              run: () => stageReaction(undefined, undefined, undefined, undefined, undefined, payment.discount, 2) });
          }
          if (reactiveMovementReserveAllowed(room.snapshot, me, proximityOption.unit, proximityOption.rule)) {
            radialActions.push({ label: proximityOption.rule + ' · в резерв · ' + payment.label, disabled: disabled || proximityPending,
              run: () => act({ type: 'acceptProximityMove', unit: proximityOption.unit, reserve: true, discount: payment.discount }) });
          }
        }
      } else if (proximityOption.surge && proximityOption.rule === 'Fade Back' && !proximityOption.limit) {
        for (const [target, name] of surgeMoveTargets(room.snapshot, me, proximityOption.unit)) radialActions.push({
          label: 'Lethal Surge · ' + name, disabled: disabled || proximityPending,
          run: () => stageReaction(undefined, target),
        });
      } else radialActions.push({
        label: proximityOption.rule + (proximityOption.limit ? ' · ' + proximityOption.limit + '″' : rule?.battleline || rule?.riled ? ' · D6″' : ''),
        disabled: disabled || proximityPending || !!proximityOption.shooting || !!proximityOption.disembarking,
        run: () => stageReaction(),
      });
      if (lethalSurgeOption(room.snapshot, me, proximityOption.unit)) radialActions.push({
        label: 'Lethal Surge', disabled: disabled || proximityPending,
        run: () => act({ type: 'useLethalSurge', unit: proximityOption.unit }),
      });
      radialActions.push({
        label: 'Пропустить реакцию',
        disabled: proximityPending,
        run: () => {
          setReforming(false); setFormationHistory([]);
          act({ type: 'skipProximityMove', unit: proximityOption.unit });
        },
      });
      if (!proximityOption.limit && rule?.battleline && proximityBattleline(room.snapshot, me).length) {
        radialActions.push({ label: proximityOption.rule + ' · 6″ к Battleline', disabled, run: () => stageReaction('battleline') });
      }
      if (!proximityOption.limit && rule?.riled && isRiledUp(room.snapshot, proximityOption.unit)) {
        radialActions.push({ label: proximityOption.rule + ' · 5″ (riled up)', disabled, run: () => stageReaction('riled') });
      }
    }
    if (canEdit && current && (!proximityReady || freeEdit)) {
      const random = randomMovementRollOption(room.snapshot,me,current.id);
      const rolledRandom = randomMovementRecord(room.snapshot,current.id);
      const randomExpression = randomMovementForUnit(room.snapshot,current.id);
      const validAdvance = !randomExpression || rolledRandom?.mode === 'advance';
      for(const mode of random?.modes ?? []) radialActions.push({
        label: 'Случайное M · '+random!.expression+' · '+({normal:'Normal Move',advance:'Advance',fallBack:'Fall Back'}[mode]),
        disabled: !connected, run: () => act({type:'rollRandomMovement',id:current.id,mode}),
      });
      if (rolledRandom && pendingRandomMovementUnit(room.snapshot,me) === current.id.split('-').slice(0,2).join('-') &&
          !fallBackFor(room.snapshot,current.id)) radialActions.push({
        label: 'Случайное M '+rolledRandom.distance+'″ · отказаться от движения',
        run: () => act({type:'abandonRandomMovement',id:current.id}),
      });
      const walker = superHeavyMobileOption(room.snapshot, me, current.id);
      if (walker) radialActions.push({
        label: walker.selected ? 'Super-heavy Walker · отменить MOBILE' : 'Super-heavy Walker · двигаться как MOBILE',
        run: () => act({ type: 'setSuperHeavyMobile', id: current.id, mobile: !walker.selected }),
      });
      const retreat = !randomExpression || rolledRandom?.mode==='fallBack' ? fallBackOptions(room.snapshot, me, current.id) : undefined;
      if (retreat || fallBack && !fallBack.moved) {
        if (fallBack) radialActions.push({ label: 'Продолжить Fall Back', run: () => {
          setMoveTogether(false); setFormationHistory([]); setReforming(true);
        } });
        else for (const mode of (retreat?.ordered ? ['ordered', 'desperate'] : ['desperate']) as ('ordered' | 'desperate')[]) {
          radialActions.push({
            label: mode === 'ordered' ? 'Fall Back · Ordered Retreat' : 'Fall Back · Desperate Escape',
            title: retreat && [...retreat.rules, ...retreat.leadershipRules].join(', ') || undefined,
            run: () => {
              setMoveTogether(false); setFormationHistory([]);
              if (currentUnit) setStartingRetreat({ unit: currentUnit, version: room.version });
              act({ type: 'declareFallBack', id: current.id, mode });
            },
          });
        }
      }
      if (chargeReaction && (['defend', 'fray'] as const).some(mode =>
        [undefined, ...stratagemDiscounts(room.snapshot, me, current.id, 'heroicIntervention').keys()].some(discount =>
          !counterchargeIssue(room.snapshot, me, guideMembers, mode, discount)))) {
        radialActions.push({ label: guardiansOfTheMachine(room.snapshot, current.id) ? 'Guardians of the Machine' : 'Контрчардж', run: () => {
          setError(''); setPickedChargeTargets([]); setCounterchargeMode('choose'); setCounterchargeDiscount(undefined);
        } });
      }
      if (chargeReaction) for (const [discount, source] of [[undefined, undefined] as const,
        ...stratagemDiscounts(room.snapshot, me, current.id, 'rosterStratagem')]) {
        if (counterchargeIssue(room.snapshot, me, guideMembers, 'ensnaringTrap', discount)) continue;
        radialActions.push({ label: 'Ensnaring Trap · ' + Number(!discount) + ' CP' + (source ? ' · ' + source.name : ''), run: () => {
          setError(''); setPickedChargeTargets([]); setCounterchargeMode('ensnaringTrap'); setCounterchargeDiscount(discount);
          setProtectorPsyker(''); setChargeMiracle(undefined);
        } });
      }
      if (!declareChargeIssue(room.snapshot, me, guideMembers)) radialActions.push({
        label: 'Чардж',
        run: () => { setError(''); setPickedChargeTargets([]); setChargeMiracle(undefined); setBloodyFury(false); setHarpoonedTarget(undefined); setRaidersDue(false); setOurTimeIsNigh(false); setTargetedChargeBonus(false); setDeclaringCharge(true); },
      });
      if (!declareChargeIssue(room.snapshot, me, guideMembers)) for (const die of miracles) radialActions.push({
        label: 'Чардж · Miracle ' + die.value, disabled: !connected,
        run: () => { setError(''); setPickedChargeTargets([]); setChargeMiracle(die.id); setBloodyFury(false); setHarpoonedTarget(undefined); setRaidersDue(false); setOurTimeIsNigh(false); setTargetedChargeBonus(false); setDeclaringCharge(true); },
      });
      if (charging && (!room.snapshot.pending || chargeReaction && !!charge.countercharge)) radialActions.push({
        label: 'Завершить без перемещения', run: () => act({ type: 'finishCharge', id: current.id }),
      });
      if (!seedSporeMinesIssue(room.snapshot, me, seedSporeMinesModels(room.snapshot, me, current.id))) radialActions.push({
        label: 'Seed Spore Mines', run: () => { setError(''); setMineDraft({ id: current.id }); },
      });
      if (!seedSporeMinesIssue(room.snapshot, me, seedSporeMinesModels(room.snapshot, me, current.id, true), true)) radialActions.push({
        label: 'Seed Mucolids', run: () => { setError(''); setMineDraft({ id: current.id, mucolid: true }); },
      });
      const ramJets = ramJetsSource(room.snapshot, me, current.id);
      if (ramJets) radialActions.push({ label: 'Ram Jets · Normal move · D3', disabled: !connected,
        run: () => act({ type: 'rollRamJets', id: current.id }) });
      if (validAdvance && advancePhase && !advanceUnavailable) radialActions.push({
        label: fixedAdvanceOption ? 'Advance · +' + fixedAdvanceOption.distance + '″ · ' + fixedAdvanceOption.name : 'Advance · D6',
        run: () => act({ type: 'rollAdvance', id: current.id }),
      });
      const painAdvance = painAdvanceRule(room.snapshot, me, current.id);
      if (validAdvance && painAdvance) radialActions.push({
        label: painAdvance + (painAdvance === 'Matchless Swiftness' ? ' · Advance 8″' : ' · Advance') + ' · 1 Pain token', disabled: !connected,
        run: () => act({ type: 'rollAdvance', id: current.id, empower: true }),
      });
      if (canEmpowerPain(room.snapshot, me, current.id, 'Acrobatic Gladiators')) radialActions.push({
        label: 'Acrobatic Gladiators · 1 Pain token', disabled: !connected,
        run: () => act({ type: 'empowerWyches', id: current.id }),
      });
      if (canEmpowerLitheCharge(room.snapshot, me, current.id)) radialActions.push({
        label: 'Lithe Agility · Charge · 1 Pain token', disabled: !connected,
        run: () => act({ type: 'empowerLitheCharge', id: current.id }),
      });
      if (validAdvance && advancePhase && !advanceUnavailable && !fixedAdvanceOption) for (const die of miracles) radialActions.push({
        label: 'Advance · Miracle ' + die.value, disabled: !connected,
        run: () => act({ type: 'rollAdvance', id: current.id, miracle: die.id }),
      });
      if (validAdvance && advancePhase && !advanceUnavailable && veilOfTimeOption(room.snapshot, me, current.id)) radialActions.push({
        label: 'Advance · Veil of Time', disabled: !connected,
        run: () => act({ type: 'rollAdvance', id: current.id, veilOfTime: true }),
      });
      if (validAdvance && advancePhase && !advanceUnavailable) for (const special of specialAdvanceOptions(room.snapshot, me, current.id)) radialActions.push({
        label: 'Advance · ' + special, disabled: !connected,
        run: () => act({ type: 'rollAdvance', id: current.id, special }),
      });
      if (canMoveUnit && !charging && guideMembers.length > 1) radialActions.push({
        label: 'Двигать отряд', pressed: moveTogether, run: () => setMoveTogether(!moveTogether),
      });
      if (canDeployGrid) radialActions.push({ label: 'Выставить сеткой', run: () => setGridDeployment(true) });
      if (canMoveUnit && fightMove && (normalOverrun || pileOptions?.groups.size || objectives.length)) radialActions.push({
        label: normalOverrun ? 'Движение Overrun' : fightMove === 'consolidate' ? 'Консолидация' : fightMove === 'overrun' ? 'Сближение Overrun' : 'Pile In',
        run: startPileIn,
      });
      const changeWounds = (delta: number) => act({
        type: freeEdit ? 'editModelFreely' : 'setWounds', id: current.id, wounds: current.wounds + delta,
      });
      if (strategy) {
        woundControls = <div className="strategy-wounds" role="group" aria-label="Изменить раны">
          <button type="button" aria-label="−1 рана" title="Снять одно очко здоровья" disabled={current.wounds <= 0}
            onClick={() => changeWounds(-1)}>−</button>
          <strong>{current.wounds} / {current.maxWounds}</strong>
          <button type="button" aria-label="+1 рана" title="Восстановить одно очко здоровья" disabled={current.wounds >= current.maxWounds}
            onClick={() => changeWounds(1)}>+</button>
        </div>;
      } else {
        if (current.wounds > 0) radialActions.push({ label: '−1 рана', run: () => changeWounds(-1) });
        if (current.wounds < current.maxWounds) radialActions.push({ label: '+1 рана', run: () => changeWounds(1) });
      }
    }
  }

  const protectionChoices = (['Protection of the Dark Prince', 'Catalytic Biofortification', ...mortalDefenceStratagemNames] as const).flatMap(rule =>
    rosterStratagemTargets(room.snapshot, me, rule, true).flatMap(target =>
      rosterStratagemPayments(room.snapshot, me, [target.unit], rule).map(payment =>
        <button key={rule + ':' + target.unit + ':' + (payment.discount ?? '')} type="button" disabled={!connected} onClick={() => act({
          type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount,
        })}>{rule} · {target.name} · {payment.label}</button>)));
  const openingStratagem = openingRosterStratagemOptions(room.snapshot, me)[0];
  const empowermentPhase = movementPhaseKey(room.snapshot);
  const synergistic = dismissedEmpowerment === empowermentPhase ? [] : synergisticEmpowermentOptions(room.snapshot, me);
  const closingStratagem = closingRosterStratagemOptions(room.snapshot, me)[0];
  const scintillatingTempo = room.snapshot.scintillatingTempoWindow?.owner === me ?
    rosterStratagemTargets(room.snapshot, me, 'Scintillating Tempo', true) : [];
  const endlessPursuit = endlessPursuitOptions(room.snapshot, me);
  const masterManoeuvre = skippedMasterManoeuvrist === movementPhaseKey(room.snapshot) ? [] : masterManoeuvristOptions(room.snapshot, me);
  const dutyEmbark = dutyIsNeverDoneOptions(room.snapshot, me);
  const keepItRunnin = dutyIsNeverDoneOptions(room.snapshot, me, 'Keep It Runnin’');
  const skyborneSanctuary = dutyIsNeverDoneOptions(room.snapshot, me, 'Skyborne Sanctuary');
  const newHorizons = dutyIsNeverDoneOptions(room.snapshot, me, 'New Horizons');
  const destroyedObjectiveStratagem = destroyedObjectiveStratagemOptions(room.snapshot, me)[0];
  const closingObjectiveStratagem = closingObjectiveStratagemOptions(room.snapshot, me)[0];
  const openingObjectiveStratagem = destroyedObjectiveStratagem ?? closingObjectiveStratagem ?? openingObjectiveStratagemOptions(room.snapshot, me)[0];
  const fallBackStratagems = recentFallBackStratagemOptions(room.snapshot, me);
  const chargeDeclarationStratagems = chargeDeclarationStratagemOptions(room.snapshot, me);
  const hostileChargeDeclaration = chargeDeclarationStratagemOptions(room.snapshot, room.snapshot.active === 1 ? 2 : 1);
  const advanceStratagems = recentAdvanceStratagemOptions(room.snapshot, me);
  const disembarkStratagems = recentDisembarkStratagemOptions(room.snapshot, me);
  const shootingCompletionCards = shootingCompletionStratagemOptions(room.snapshot, me);
  const championCards = favouredChampionsStratagemOptions(room.snapshot, me);
  const agonyOffers = sustainedByAgonyOptions(room.snapshot, me);
  const outOfPhase = room.snapshot.outOfPhaseCharge;
  const outOfPhaseChoices = outOfPhaseChargeOptions(room.snapshot);
  const screamingTargets = screamingDescentTargets(room.snapshot);
  const spiderTargets = spiderSpecimensTargets(room.snapshot);
  const [outOfPhasePick, setOutOfPhasePick] = useState<{ trigger: string; unit: string; enemies: string[] }>();
  const agonyWindow = movementPhaseKey(room.snapshot) + ':' + (room.snapshot.lastShot?.sequence ?? 0);
  const [dismissedAgony, dismissAgony] = useState<string>();
  const [dismissedChampionCards, dismissChampionCards] = useState<string>();
  const championWindow = championCards.map(({ rule, target }) => rule + ':' + target.unit).join('|') + ':' +
    movementPhaseKey(room.snapshot) + ':' + (room.snapshot.lastShot?.sequence ?? 0);
  const objectivePicks = !pickingMission ? temptingObjectives.map(({ index }) => index) :
    pickingMission.kind === 'burden' && pickingMission.objective === undefined ?
      (activeLayout?.objectives.map((_, index) => index) ?? []) :
      pickingMission.kind === 'cleanse' && pickingMission.unit ? cleanseOptions(room.snapshot, me, pickingMission.unit) : [];
  const plunderPicks = pickingMission?.kind === 'plunder' && pickingMission.unit ?
    plunderOptions(room.snapshot, me, pickingMission.unit) : [];
  const chooseObjective = (objective: number) => {
    if (pickingMission?.kind === 'burden') setMissionPick({ ...pickingMission, objective });
    else if (pickingMission?.kind === 'cleanse' && pickingMission.unit) {
      act({ type: 'beginCleanse', unit: pickingMission.unit, objective });
      setMissionPick(undefined);
    } else act({ type: 'selectTemptingTarget', objective });
  };
  const mapChoice = (points: readonly BoardPoint[], name: string, key: string | number, choose: () => void) => {
    if (!points.length) return null;
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    return <button key={key} type="button" className="waypoint objective-marker mission-map-choice"
      style={{ left: x / 60 * 100 + '%', top: y / 44 * 100 + '%' }}
      onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); choose(); }}>{name}</button>;
  };

  return <>
    {punishmentChoices && <PunishmentChoice key={room.snapshot.round + ':' + me} options={punishmentChoices} connected={connected}
      submit={units => act({ type: 'choosePunishmentTargets', units })}/>}
    {(burdenOpen || beaconChoices.size > 0) && !pickingMission && <DecisionPrompt
      title={beaconChoices.size ? 'Beacon · выберите отряд' : 'Burden of Trust · назначьте охрану'}
      active={connected}>
      {beaconChoices.size > 0 && <button type="button" onClick={() => setMissionPick({ turn: missionTurn, kind: 'beacon' })}>
        Выбрать Beacon на карте
      </button>}
      {[...beaconChoices].filter(([, model]) => !model.position).map(([unit, model]) =>
        <button key={unit} type="button" onClick={() => act({ type: 'designateBeacon', unit })}>{model.unit} · в транспорте</button>)}
      {burdenOpen && <button type="button" onClick={() => setMissionPick({ turn: missionTurn, kind: 'burden' })}>
        Назначить охрану на карте
      </button>}
      {burdenOpen && <button type="button" onClick={finishBurden}>Пропустить назначение охраны</button>}
    </DecisionPrompt>}
    {plagueMarker && !objectiveChoice && dismissedPlagueMarker !== plagueMarkerKey && <DecisionPrompt title={plagueMarker.rule}
      detail="Выберите отряд и маркер цели.">
      {plagueMarker.targets.map(target => <button type="button" disabled={!connected}
        key={[target.unit, target.objective, target.payment.discount].join(':')}
        onClick={() => act({ type: 'useObjectiveStratagem', rule: plagueMarker.rule, unit: target.unit,
          objective: target.objective, discount: target.payment.discount })}>{target.name} · {target.marker} · {target.payment.label}</button>)}
      <button type="button" onClick={() => dismissPlagueMarker(plagueMarkerKey)}>Пропустить</button>
    </DecisionPrompt>}
    {openingObjectiveStratagem && !objectiveChoice && <DecisionPrompt title={openingObjectiveStratagem}
      detail={destroyedObjectiveStratagem ? 'Доступно после уничтожения отряда.' : closingObjectiveStratagem ? 'Стратагема конца фазы.' : 'Стратагема начала фазы.'}
      active={connected && !openingStratagem}>
      <button type="button" onClick={() => setObjectiveDraft({ rule: openingObjectiveStratagem, window: retreatWindow })}>Выбрать контролируемую цель</button>
      <button type="button" onClick={() => act({ type: 'declineOpeningObjectiveStratagem', rule: openingObjectiveStratagem })}>Пропустить</button>
    </DecisionPrompt>}
    {(!!advanceStratagems.length || room.snapshot.pendingAdvanceRoll && room.snapshot.active === me) &&
      <DecisionPrompt title={room.snapshot.pendingAdvanceRoll
        ? 'Стратагема перед броском Advance' : 'Стратагема после Advance или Fall Back'}
        active={connected && !room.snapshot.stratagemTaxWindow}>
      {advanceStratagems.map(({ rule, target, payment }) =>
        <button type="button" key={[rule, target.unit, payment.discount].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
          {rule} · {target.name} · {payment.label}
        </button>)}
      <button type="button" onClick={() => act({ type: 'declineAdvanceStratagem' })}>Пропустить</button>
    </DecisionPrompt>}
    {outOfPhase && !!outOfPhaseChoices.length && <DecisionPrompt title={outOfPhase.rule} active={connected && outOfPhase.owner === me}
      detail={outOfPhase.rule === 'Ecstatic Slaughter' ? 'Выберите отряд и цели чарджа.' : 'Выберите отряд для чарджа отступившего противника.'}>
      {outOfPhaseChoices.map(({ unit, name, enemies, payments }) => {
        const chosen = outOfPhasePick?.trigger === outOfPhase.trigger && outOfPhasePick.unit === unit ? outOfPhasePick.enemies : [];
        return <div key={unit}>
          <strong>{name}</strong>
          {outOfPhase.rule !== 'Cut Down the Weak' && enemies.map(enemy => <button type="button" key={enemy.unit}
            aria-pressed={chosen.includes(enemy.unit)} onClick={() => setOutOfPhasePick({ trigger: outOfPhase.trigger, unit,
              enemies: chosen.includes(enemy.unit) ? chosen.filter(id => id !== enemy.unit) :
                outOfPhase.rule === 'Merciless Pursuit' ? [enemy.unit] : [...chosen, enemy.unit] })}>{enemy.name}</button>)}
          {payments.map(payment => <button type="button" key={payment.discount ?? 'cp'}
            disabled={outOfPhase.rule !== 'Cut Down the Weak' && !chosen.length}
            onClick={() => act({ type: 'resolveOutOfPhaseCharge', unit, targets: chosen, discount: payment.discount })}>{name} · {payment.label}</button>)}
        </div>;
      })}
      <button type="button" onClick={() => act({ type: 'resolveOutOfPhaseCharge' })}>Пропустить</button>
    </DecisionPrompt>}
    {!!screamingTargets.size && <DecisionPrompt title="Screaming Descent" active={connected && room.snapshot.screamingDescent?.owner === me}
      detail="Выберите видимый отряд INFANTRY или MOUNTED в пределах 9″ для Battle-shock.">
      {[...screamingTargets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
        onClick={() => act({ type: 'resolveScreamingDescent', target })}>{name} · {target}</button>)}
    </DecisionPrompt>}
    {!!spiderTargets.size && <DecisionPrompt title="Specimens For The Spider" active={connected && room.snapshot.spiderSpecimens?.owner === me}
      detail="Выберите вражеский отряд в пределах 6″ для Battle-shock.">
      {[...spiderTargets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
        onClick={() => act({ type: 'resolveSpiderSpecimens', target })}>{name} · {target}</button>)}
    </DecisionPrompt>}
    {!!agonyOffers.length && dismissedAgony !== agonyWindow && <DecisionPrompt title="Sustained by Agony"
      detail="Выберите отряд Legions of Excess в 6″.">
      {agonyOffers.flatMap(({ unit, name, targets, payments }) => targets.flatMap(({ model, destroyed }) => payments.map(payment =>
        <button type="button" key={[unit, model.id, payment.discount].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useSustainedByAgony', unit, target: model.id, discount: payment.discount })}>
          {name} → {model.unit} · {destroyed.length ? 'вернуть модели' : 'восстановить до 3 ран'} · {payment.label}
        </button>)))}
      <button type="button" onClick={() => dismissAgony(agonyWindow)}>Пропустить</button>
    </DecisionPrompt>}
    {!!championCards.length && dismissedChampionCards !== championWindow &&
      <DecisionPrompt title="Favoured Champions" detail={championCards[0].target.name + ' · после уничтожения вражеского отряда'}
        active={connected && !room.snapshot.stratagemTaxWindow}>
        {championCards.map(({ rule, target, payment }) => <button type="button" key={[rule, target.unit, payment.discount].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
          {rule} · {payment.label}</button>)}
        <button type="button" onClick={() => dismissChampionCards(championWindow)}>Пропустить</button>
      </DecisionPrompt>}
    {!!shootingCompletionCards.length && !rosterStratagem && <DecisionPrompt title={shootingCompletionCards[0].rule}
      detail={shootingCompletionCards[0].target.name + ' · после стрельбы'} active={connected && !room.snapshot.stratagemTaxWindow}>
      {shootingCompletionCards.filter(({ rule, target }, index, options) => !isBondsmanStratagem(rule) ||
        options.findIndex(option => option.rule === rule && option.target.unit === target.unit) === index)
        .flatMap(({ rule, target, payment }) => isBondsmanStratagem(rule) ?
        [<button type="button" key={rule + ':' + target.unit + ':' + payment.label}
          onClick={() => { setAdvanceOrderUnits([]); setRosterStratagem({ rule, unit: target.unit }); }}>{rule} · {target.name}</button>] :
        (target.enemyTargets ?? [undefined]).map(enemy =>
        <button type="button" key={[rule, target.unit, enemy?.unit, payment.discount].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], enemyTarget: enemy?.unit, discount: payment.discount })}>
          {rule}{enemy && ' · ' + target.name + ' → ' + enemy.name} · {payment.label}
        </button>))}
      <button type="button" onClick={() => act({ type: 'declineShootingCompletionStratagem' })}>Пропустить</button>
    </DecisionPrompt>}
    {!!disembarkStratagems.length && <DecisionPrompt title={disembarkStratagems[0].rule}
      detail={disembarkStratagems[0].target.name + ' · после высадки'} active={connected && !room.snapshot.stratagemTaxWindow}>
      {disembarkStratagems.map(({ rule, target, payment }) =>
        <button type="button" key={[rule, target.unit, payment.discount].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
          {rule} · {payment.label}
        </button>)}
      <button type="button" onClick={() => act({ type: 'declineDisembarkStratagem' })}>Пропустить</button>
    </DecisionPrompt>}
    {(!!fallBackStratagems.length || room.snapshot.fallBackStratagemStart && room.snapshot.active === me) &&
      <DecisionPrompt title={room.snapshot.fallBackStratagemStart
        ? fallBackStratagems[0]?.rule ?? 'Fall Back' : 'Стратагема после Fall Back'}
        detail={fallBackStratagems[0]?.target.name} active={connected && !room.snapshot.stratagemTaxWindow}>
      {fallBackStratagems.map(({ rule, target, partner, units, payment, mode }) =>
        <button type="button" key={[rule, ...units, payment.discount, mode].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units, discount: payment.discount, weaponMode: mode })}>
          {rule} · {partner && partner.name + ' · '}{mode ? attackBoostWeaponModeLabels[mode] :
            attackBoostProfile(room.snapshot.rosterDetachments?.[me], rule)?.terrain?.grantsMobile ? 'MOBILE' :
            target.fallBackGrant === 'both' ? 'Стрельба и чардж' : target.fallBackGrant === 'charge' ? 'Чардж' :
              target.fallBackGrant === 'action' ? 'Действия миссий' : 'Стрельба'} · {payment.label}
        </button>)}
      <button type="button" onClick={() => act({ type: 'declineFallBackStratagem' })}>Пропустить</button>
    </DecisionPrompt>}
    {room.snapshot.pendingChargeDeclaration && (hostileChargeDeclaration.length ? room.snapshot.active !== me : room.snapshot.active === me) &&
      <DecisionPrompt title={chargeDeclarationStratagems[0]?.rule ?? 'Чардж'}
        detail={[chargeDeclarationStratagems[0]?.target.name,
          chargeFor(room.snapshot, room.snapshot.pendingChargeDeclaration.id) ? 'после выбора целей, перед перемещением' : 'перед броском чарджа'].filter(Boolean).join(' · ')}
        active={connected && !room.snapshot.stratagemTaxWindow}>
      {chargeDeclarationStratagems.flatMap(({ rule, target, payment }) =>
        (rule === 'Reactive Safeguard' ? target.supportPartners ?? [] : [undefined]).map(partner =>
          <button type="button" key={[rule, target.unit, partner?.unit, payment.discount].join(':')}
            onClick={() => act({ type: 'useRosterStratagem', rule, units: partner ? [target.unit, partner.unit] : [target.unit],
              discount: payment.discount })}>
            {rule}{partner ? ' · ' + target.name + ' → ' + partner.name : rule === 'A Deadly Snare' && chargeDeclarationStratagems.length > 1 ? ' · ' + target.name + ' · ' + target.unit : ''} · {payment.label}
          </button>))}
      {chargeDeclarationStratagems.filter(({ rule, target }) => {
        if (rule !== 'Divine Imperative') return false;
        const pending = room.snapshot.pendingChargeDeclaration;
        const declared = pending?.targets ?? (pending?.target ? [pending.target] : []);
        const supported = cultChargeSupportTargets(room.snapshot, me, target.unit, 'Divine Imperative', true);
        return supported.length > 0 && (!declared.length || declared.some(enemy =>
          supported.includes(enemy.split('-').slice(0, 2).join('-'))));
      }).map(({ rule, target, payment }) =>
        <button type="button" key={[rule, target.unit, payment.discount, 'reroll'].join(':')}
          onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount, cultChargeReroll: true })}>
          {rule} · с перебросом · {payment.label}
        </button>)}
      <button type="button" onClick={() => act({ type: 'declineChargeDeclarationStratagem' })}>Пропустить</button>
    </DecisionPrompt>}
    {actionShootingRule && actionShootingTargets.length > 0 && dismissedContamination !== contaminationKey && <DecisionPrompt title={actionShootingRule}
      detail="Разрешить отряду стрелять при выполнении действия.">
      {actionShootingTargets.flatMap(target => rosterStratagemPayments(room.snapshot, me, [target.unit], actionShootingRule).map(payment =>
        <button type="button" key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useRosterStratagem', rule: actionShootingRule, units: [target.unit], discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      <button type="button" onClick={() => dismissContamination(contaminationKey)}>Пропустить</button>
    </DecisionPrompt>}
    {openingStratagem && <DecisionPrompt title={openingStratagem.rule}
      detail={isReserveDenialStratagem(openingStratagem.rule) ? 'Оппонент начинает выставлять подкрепления. Выберите отряд, чтобы закрыть зону в 12″.' : 'Стратагема начала фазы.'}
      active={connected && !activeStratagemPicker && !rosterStratagem}>
      <button type="button" onClick={() => setActiveStratagemPicker(openingStratagem.rule)}>Выбрать отряд</button>
      <button type="button" onClick={() => act({ type: 'declineOpeningRosterStratagem', rule: openingStratagem.rule })}>Пропустить</button>
    </DecisionPrompt>}
    {dutyEmbark.length > 0 && <DecisionPrompt title="Duty is Never Done" detail="Выберите отряд и транспорт в конце фазы боя.">
      {dutyEmbark.map(({ model, carrier, transport, payment }) => <button type="button"
        key={[model.id, carrier, payment.discount].join(':')} disabled={!connected}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: carrier, dutyIsNeverDone: true, discount: payment.discount })}>
        {model.unit} → {transport.unit} · {payment.label}
      </button>)}
    </DecisionPrompt>}
    {masterManoeuvre.length > 0 && <DecisionPrompt title="Master Manoeuvrist">
      {masterManoeuvre.map(({ model, id, carrier }) => <button type="button" key={model.id + ':' + id} disabled={!connected}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: id })}>{model.unit} → {carrier.unit}</button>)}
      <button type="button" onClick={() => skipMasterManoeuvrist(movementPhaseKey(room.snapshot))}>Пропустить</button>
    </DecisionPrompt>}
    {keepItRunnin.length > 0 && <DecisionPrompt title="Keep It Runnin’" detail="Посадите отряд в доступный транспорт в пределах 6″.">
      {keepItRunnin.map(({ model, carrier, transport, payment }) => <button type="button"
        key={[model.id, carrier, payment.discount ?? 'cp'].join(':')} disabled={!connected}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: carrier, keepItRunnin: true, discount: payment.discount })}>
        {model.unit} → {transport.unit} · {payment.label}
      </button>)}
    </DecisionPrompt>}
    {newHorizons.length > 0 && <DecisionPrompt title="New Horizons" detail="Посадите отряд в доступный транспорт в пределах 6″.">
      {newHorizons.map(({ model, carrier, transport, payment }) => <button type="button"
        key={[model.id, carrier, payment.discount].join(':')}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: carrier, newHorizons: true, discount: payment.discount })}>
        {model.unit} → {transport.unit} · {payment.label}
      </button>)}
    </DecisionPrompt>}
    {skyborneSanctuary.length > 0 && <DecisionPrompt title="Skyborne Sanctuary" detail="Посадите отряд в доступный транспорт в пределах 6″.">
      {skyborneSanctuary.map(({ model, carrier, transport, payment }) => <button type="button"
        key={[model.id, carrier, payment.discount ?? 'cp'].join(':')} disabled={!connected}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: carrier, skyborne: true, discount: payment.discount })}>
        {model.unit} → {transport.unit} · {payment.label}
      </button>)}
    </DecisionPrompt>}
    {endlessPursuit.length > 0 && <DecisionPrompt title="Endless Pursuit of Violence"
      detail="В конце фазы отряд может погрузиться в транспорт, если все его модели целиком находятся в пределах 6″.">
      {endlessPursuit.map(({ model, carrier, transport, payment }) => <button type="button"
        key={[model.id, carrier, payment.discount ?? 'cp'].join(':')} disabled={!connected}
        onClick={() => act({ type: 'embarkUnit', id: model.id, transport: carrier, endlessPursuit: true, discount: payment.discount })}>
        {model.unit} → {transport.unit} · {payment.label}
      </button>)}
    </DecisionPrompt>}
    {!!scintillatingTempo.length && <DecisionPrompt title="Scintillating Tempo" detail="Запретить Fire Overwatch по выбранному отряду до конца хода.">
      {scintillatingTempo.flatMap(target => rosterStratagemPayments(room.snapshot, me, [target.unit], 'Scintillating Tempo').map(payment =>
        <button type="button" key={target.unit + ':' + payment.discount} disabled={!connected}
          onClick={() => act({ type: 'useRosterStratagem', rule: 'Scintillating Tempo', units: [target.unit], discount: payment.discount })}>
          {target.name} · {payment.label}</button>))}
      <button type="button" onClick={() => act({ type: 'declineScintillatingTempo' })}>Пропустить</button>
    </DecisionPrompt>}
    {retreatCards.filter(({ rule }) => !!reserveExitCard(rule)?.window ||
      rule === 'Clandestine Reposition' && dismissedClandestine !== retreatWindow).map(({ rule, options }) =>
      <DecisionPrompt key={rule} title={rule} detail="Выберите отряд для отправки в Strategic Reserves.">
        {options.flatMap(target => registeredReserveExitPayments(room.snapshot, me, [target.unit], rule).map(payment =>
          <button type="button" key={target.unit + ':' + payment.discount} disabled={!connected}
            onClick={() => act({ type: 'useRegisteredReserveExit', rule: rule as RegisteredReserveExitStratagem,
              units: [target.unit], discount: payment.discount })}>{target.name} · {payment.label}</button>))}
        {rule === 'Clandestine Reposition' && <button type="button" onClick={() => dismissClandestine(retreatWindow)}>Пропустить</button>}
      </DecisionPrompt>)}
    {room.snapshot.fluxFlicker?.owner === me && <DecisionPrompt title="Flickering Reality" priority={7}
      detail={'Атаки с натуральным попаданием ' + room.snapshot.fluxFlicker.die + ' автоматически промахиваются.'}>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveFlickeringReality' })}>Оставить результат</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveFlickeringReality', reroll: true })}>Перебросить · 1 Flux token</button>
    </DecisionPrompt>}
    {closingStratagem && <DecisionPrompt title={closingStratagem.rule} detail="Стратагема конца фазы."
      active={connected && !activeStratagemPicker && !rosterStratagem && !room.snapshot.stratagemTaxWindow}>
      {closingStratagem.rule === 'Blighted Land' ? rosterStratagemTargets(room.snapshot, me, closingStratagem.rule, true)
        .flatMap(target => (target.terrainTargets ?? []).flatMap(terrainTarget =>
          rosterStratagemPayments(room.snapshot, me, [target.unit], 2).map(payment =>
            <button type="button" key={[target.unit, terrainTarget, payment.discount ?? 'cp'].join(':')} disabled={!connected}
              onClick={() => act({ type: 'useRosterStratagem', rule: 'Blighted Land', units: [target.unit], terrainTarget, discount: payment.discount })}>
              {target.name} · террейн {terrainTarget + 1} · {payment.label}
            </button>))) : <button type="button" onClick={() => setActiveStratagemPicker(closingStratagem.rule)}>Выбрать отряд</button>}
      <button type="button" onClick={() => act({ type: 'declineClosingRosterStratagem', rule: closingStratagem.rule })}>Пропустить</button>
    </DecisionPrompt>}
    {connected && !!warlordOptions.length && <DecisionPrompt title="Pledges to the Dark Prince">
      <PactPointBonuses />
      <label>Сколько вражеских отрядов уничтожите в этом раунде
        <input type="number" min={0} max={150} value={Number.isNaN(pledge) ? '' : pledge}
          onChange={event => setPledge(event.currentTarget.valueAsNumber)} />
      </label>
      {warlordOptions.map(warlord => <button key={warlord.id}
        disabled={!!warlord.position && (pledge < 0 || pledge > 150 || !Number.isInteger(pledge))}
        onClick={() => act({ type: 'pledgeToDarkPrince', pledge: warlord.position ? pledge : 0, warlord: warlord.id })}>
        Warlord · {warlord.name}{warlord.position ? '' : ' · вне поля'}
      </button>)}
    </DecisionPrompt>}
    {activeStratagemPicker && <DecisionPrompt title={activeStratagemPicker ?? ''} active={connected && !!activeStratagemPicker &&
      (activeStratagemPicker === 'Adrenal Surge' ? surgeTargets.length > 0 :
        rosterStratagemTargets(room.snapshot, me, activeStratagemPicker, true).length > 0)}>
      {activeStratagemPicker === 'Flexible Command' || activeStratagemPicker === 'Devoted Duellists' ? (() => {
        const rule = activeStratagemPicker;
        const targets = rosterStratagemTargets(room.snapshot, me, rule, true);
        const units = targets.map(target => target.unit).filter(unit => flexibleOrderUnits.includes(unit));
        const enemies = targets.find(target => target.unit === units[0])?.enemyTargets ?? [undefined];
        return <>
          {targets.map(({ unit, name }) => <label key={unit}>
            <input type="checkbox" checked={units.includes(unit)} onChange={event => {
              const checked = event.currentTarget.checked;
              setFlexibleOrderUnits(previous => checked ? [...previous, unit] : previous.filter(id => id !== unit));
            }} />
            {name}
          </label>)}
          {units.length > 0 && enemies.flatMap(enemy => rosterStratagemPayments(room.snapshot, me, units, rule).map(payment => <button type="button"
            key={[enemy?.unit, payment.discount].join(':')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units, enemyTarget: enemy?.unit, discount: payment.discount });
              setActiveStratagemPicker(undefined);
            }}>{enemy ? enemy.name : 'Выбрано ' + units.length} · {payment.label}</button>))}
        </>;
      })() : (activeStratagemPicker === 'Adrenal Surge' ? surgeTargets :
        activeStratagemPicker ? rosterStratagemTargets(room.snapshot, me, activeStratagemPicker, true).filter(target =>
          rosterStratagemPayments(room.snapshot, me, [target.unit, ...(target.supportPartners ?? []).map(partner => partner.unit)], activeStratagemPicker).length > 0) : [])
        .map(target => <button type="button" key={target.unit} onClick={() => {
          if (activeStratagemPicker === 'Adrenal Surge') setAdrenalSurgeUnit(target.unit);
          else if (activeStratagemPicker) setRosterStratagem({ rule: activeStratagemPicker, unit: target.unit });
          setActiveStratagemPicker(undefined);
        }}>{['Psi Surge', 'Coordinated Trap'].includes(activeStratagemPicker ?? '') ? battlefieldUnitLabel(target.unit, target.name) : target.name}</button>)}
      <button type="button" onClick={() => setActiveStratagemPicker(undefined)}>Отмена</button>
    </DecisionPrompt>}
    <DecisionPrompt key={rosterStratagem?.enemyTarget} title={rosterStratagem?.rule ?? ''} active={connected && !!firstStratagemTarget}>
      {viewMap => rosterStratagem && firstStratagemTarget && (() => {
        const { rule, unit } = rosterStratagem;
        if (isBondsmanStratagem(rule)) {
          const partners = bondsmanStratagemPartners(room.snapshot, me, unit, rule);
          const beneficiaries = partners?.filter(partner => advanceOrderUnits.includes(partner.unit)).map(partner => partner.unit);
          const close = () => { setRosterStratagem(undefined); setAdvanceOrderUnits([]); };
          return <>
            {partners?.map(partner => <label key={partner.unit}>
              <input type="checkbox" checked={!!beneficiaries?.includes(partner.unit)} onChange={event => {
                const checked = event.currentTarget.checked;
                setAdvanceOrderUnits(previous => checked ? [...previous, partner.unit] : previous.filter(id => id !== partner.unit));
              }} />{partner.name}
            </label>)}
            {(!partners || !!beneficiaries?.length) && (firstStratagemTarget.enemyTargets ?? [undefined]).flatMap(enemy =>
              rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment => <button type="button"
                key={[enemy?.unit, payment.discount].join(':')} onClick={() => {
                  act({ type: 'useRosterStratagem', rule, units: [unit], enemyTarget: enemy?.unit, beneficiaries, discount: payment.discount });
                  close();
                }}>{enemy?.name ?? firstStratagemTarget.name} · {payment.label}</button>))}
            <button type="button" onClick={close}>Отмена</button>
          </>;
        }
        if (rule === 'Mobile Vector') return <>
          {firstStratagemTarget.attachmentTargets?.flatMap(target => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
            <button type="button" key={target.unit + ':' + (payment.discount ?? 'cp')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], attachmentTarget: target.unit, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{firstStratagemTarget.name} → {target.name} · {payment.label}</button>))}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'Circle of Sanctuary') return <>
          {circleOfSanctuarySources(room.snapshot, unit).flatMap(model => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
            <button type="button" key={model.id + ':' + (payment.discount ?? 'cp')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], sourceModel: model.id, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{model.name} · 12″ · {payment.label}</button>))}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'Soul Bridge') return <>
          {firstStratagemTarget.supportPartners?.flatMap(partner => {
            const units = [unit, partner.unit];
            return spiritPsykerSources(room.snapshot, unit, partner.unit).flatMap(model =>
              rosterStratagemPayments(room.snapshot, me, units, rule).map(payment =>
                <button type="button" key={model.id + ':' + (payment.discount ?? 'cp')} onClick={() => {
                  act({ type: 'useRosterStratagem', rule, units, sourceModel: model.id, discount: payment.discount });
                  setRosterStratagem(undefined);
                }}>{model.name} → {firstStratagemTarget.name} · {payment.label}</button>));
          })}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'Merciless Fusillade' || rule === 'Hungry for Combat') {
          const enemies = firstStratagemTarget.enemyTargets ?? [];
          const enemy = enemies.find(target => target.unit === packEnemy) ?? enemies[0];
          const partners = enemy ? chaosPackPartners(room.snapshot, me, unit, enemy.unit) : [];
          const beneficiaries = partners.filter(partner => advanceOrderUnits.includes(partner.unit)).map(partner => partner.unit);
          const close = () => { setRosterStratagem(undefined); setAdvanceOrderUnits([]); setPackEnemy(undefined); };
          return <>
            <label>Цель
              <select value={enemy?.unit ?? ''} onChange={event => { setPackEnemy(event.currentTarget.value); setAdvanceOrderUnits([]); }}>
                {enemies.map(target => <option key={target.unit} value={target.unit}>{target.name}</option>)}
              </select>
            </label>
            {partners.map(partner => <label key={partner.unit}>
              <input type="checkbox" checked={beneficiaries.includes(partner.unit)} disabled={
                rule === 'Merciless Fusillade' && beneficiaries.length >= 2 && !beneficiaries.includes(partner.unit)
              } onChange={event => {
                const checked = event.currentTarget.checked;
                setAdvanceOrderUnits(previous => checked ? [...previous, partner.unit] : previous.filter(id => id !== partner.unit));
              }} />{partner.name}
            </label>)}
            {enemy && (rule === 'Merciless Fusillade' || beneficiaries.length > 0) && rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
              <button type="button" key={payment.discount ?? 'cp'} onClick={() => {
                act({ type: 'useRosterStratagem', rule, units: [unit], enemyTarget: enemy.unit,
                  beneficiaries: beneficiaries.length ? beneficiaries : undefined, discount: payment.discount });
                close();
              }}>{enemy.name} · {payment.label}</button>)}
            <button type="button" onClick={close}>Отмена</button>
          </>;
        }
        if (rule === 'Order the Advance' || rule === 'Inspirational Battle canticles' || rule === 'Delicious Eating Squigs' || rule === 'Mob Mentality' || rule === 'A Long Leash' || rule === 'Flush the Quarry') {
          const targets = commandSupportTargets(room.snapshot, me, unit, rule);
          const beneficiaries = targets.filter(target => advanceOrderUnits.includes(target.unit)).map(target => target.unit);
          return <>
            {targets.map(({ unit: target, name }) => <label key={target}>
              <input type="checkbox" checked={beneficiaries.includes(target)} disabled={
                (rule === 'A Long Leash' && beneficiaries.length >= 2 || rule === 'Flush the Quarry' && beneficiaries.length >= 3) && !beneficiaries.includes(target)
              } onChange={event => {
                const checked = event.currentTarget.checked;
              setAdvanceOrderUnits(previous => checked ? rule === 'Inspirational Battle canticles' || rule === 'Mob Mentality' ? [target] :
                  [...previous, target] : previous.filter(id => id !== target));
              }} />
              {name}
            </label>)}
            {beneficiaries.length > 0 && rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment => <button
              key={payment.discount ?? 'cp'} onClick={() => {
                act({ type: 'useRosterStratagem', rule, units: [unit], beneficiaries, discount: payment.discount });
                setRosterStratagem(undefined);
                setAdvanceOrderUnits([]);
              }}>Выбрано {beneficiaries.length} · {payment.label}</button>)}
            <button type="button" onClick={() => { setRosterStratagem(undefined); setAdvanceOrderUnits([]); }}>Отмена</button>
          </>;
        }
        if (rule === 'Over the Top') return <>
          {overTheTopOfficers(room.snapshot, unit).flatMap(officer => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
            <button type="button" key={officer.id + ':' + (payment.discount ?? 'cp')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], officer: officer.id, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{officer.name} · {payment.label}</button>))}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (firstStratagemTarget.enemyTargets) {
          const partners = firstStratagemTarget.pairUnits ? stratagemTargets.filter(target =>
            firstStratagemTarget.pairUnits!.includes(target.unit)) : [undefined];
          return <>
          {!rosterStratagem.enemyTarget && <button type="button" onClick={() => {
            setRosterStratagem({ rule, unit, chooseEnemyOnMap: true });
            viewMap();
          }}>Выбрать цель на карте</button>}
          {firstStratagemTarget.enemyTargets.filter(enemy => !rosterStratagem.enemyTarget || enemy.unit === rosterStratagem.enemyTarget)
            .flatMap(enemy => partners.filter(partner => !enemy.pairUnits || partner && enemy.pairUnits.includes(partner.unit)).flatMap(partner => {
              const units = partner ? [unit, partner.unit] : [unit];
              const models = rule === 'Isha’s Fury' || rule === 'Presentiment of Dread'
                ? seerCouncilTargetSources(room.snapshot, unit, enemy.unit, rule) : rule === 'Seer’s Eye' && partner
                  ? spiritPsykerSources(room.snapshot, unit, partner.unit, enemy.unit) : [undefined];
              return rosterStratagemPayments(room.snapshot, me, units, rule).flatMap(payment => models.flatMap(model =>
                votannStratagemYieldOptions(room.snapshot, me, rule).map(yieldCost =>
                <button key={[enemy.unit, partner?.unit, model?.id, payment.discount, yieldCost].join(':')} onClick={() => {
                  act({ type: 'useRosterStratagem', rule, units, enemyTarget: enemy.unit, sourceModel: model?.id,
                    discount: payment.discount, spendYield: yieldCost || undefined });
                  setRosterStratagem(undefined);
                }}>{model?.name ?? (rule === 'Coordinated Trap' ? battlefieldUnitLabel(unit, firstStratagemTarget.name) : firstStratagemTarget.name)}
                  {partner ? ' + ' + (rule === 'Coordinated Trap' ? battlefieldUnitLabel(partner.unit, partner.name) : partner.name) : ''} → {rule === 'Coordinated Trap' ? battlefieldUnitLabel(enemy.unit, enemy.name) : enemy.name} · {payment.label}
                  {yieldCost > 0 && ' + ' + yieldCost + ' YP'}</button>)));
            }))}
          <button onClick={() => setRosterStratagem(undefined)}>Отмена</button>
          </>;
        }
        if (rule === 'Eyes of the Cult' && firstStratagemTarget.terrainTargets) return <>
          {firstStratagemTarget.terrainTargets.flatMap(terrainTarget =>
            rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
              <button type="button" key={terrainTarget + ':' + payment.discount} onClick={() => {
                act({ type: 'useRosterStratagem', rule, units: [unit], terrainTarget, discount: payment.discount });
                setRosterStratagem(undefined);
              }}>Участок {terrainTarget + 1} · {payment.label}</button>))}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'A Tempting Trap' && firstStratagemTarget.objectiveTargets) return <>
          {firstStratagemTarget.objectiveTargets.flatMap(objectiveTarget => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment => (
            <button type="button" key={objectiveTarget + ':' + (payment.discount ?? 'cp')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], objectiveTarget, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{room.snapshot.layout?.objectives[objectiveTarget]?.name ?? 'Цель ' + (objectiveTarget + 1)} · {payment.label}</button>)))}
          <button onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'Egotistical Power') return <>
          {kindredSorceryModes.flatMap(kindredMode => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment => (
            <button type="button" key={kindredMode + ':' + (payment.discount ?? 'cp')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], kindredMode, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{kindredMode} · {payment.label}</button>)))}
          <button onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        if (rule === 'Impossible Eclipse') {
          const zones = ['neutral', 'opponent', ...(fluxStratagemCanSpend(room.snapshot, me, rule) ? ['both'] as const : [])] as const;
          return <>
            {zones.flatMap(shadowZone => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
              <button type="button" key={shadowZone + ':' + payment.discount} onClick={() => {
                act({ type: 'useRosterStratagem', rule, units: [unit], shadowZone, discount: payment.discount,
                  spendFlux: shadowZone === 'both' ? true : undefined });
                setRosterStratagem(undefined);
              }}>{shadowZone === 'neutral' ? 'Нейтральная зона' : shadowZone === 'opponent' ? 'Зона соперника' : 'Обе зоны'}
                {' · ' + payment.label}{shadowZone === 'both' && ' + 1 Flux token'}</button>))}
            <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
          </>;
        }
        if (rule === 'Neural Overload') return <>
          {haloOverrideModes.flatMap(mode => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment => <button
            key={[mode, payment.discount].join(':')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], haloMode: mode, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>{firstStratagemTarget.name} · {mode} · {payment.label}</button>))}
          <button onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        const boostProfile = attackBoostProfile(room.snapshot.rosterDetachments?.[me], rule);
        const doctrine = boostProfile?.combatDoctrine;
        if (doctrine) return <>
          {doctrine.modes.flatMap(doctrineMode => rosterStratagemPayments(room.snapshot, me, [unit], rule).map(payment =>
            <button type="button" key={[doctrineMode, payment.discount].join(':')} onClick={() => {
              act({ type: 'useRosterStratagem', rule, units: [unit], doctrineMode, discount: payment.discount });
              setRosterStratagem(undefined);
            }}>
              {firstStratagemTarget.name} · {doctrine.mission ?
                { assault: 'Purgatus Tactics', devastator: 'Furor Tactics', tactical: 'Malleus Tactics' }[doctrineMode] :
                doctrineMode[0].toUpperCase() + doctrineMode.slice(1) + ' Doctrine'} · {payment.label}
            </button>))}
          <button type="button" onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
        const modes = rule === 'Predatory Imperative' ?
          (['Swarming Instincts', 'Hyper-aggression', 'Hive Predators'] as const).filter(mode => mode !== room.snapshot.hyperAdaptations?.[me]) : [undefined];
        const weaponModes = firstStratagemTarget.weaponModes.length ? firstStratagemTarget.weaponModes : [undefined];
        const availableModes = boostProfile?.modes;
        const pairs = firstStratagemTarget.supportPartners ?? (firstStratagemTarget.allowPair ? stratagemTargets.filter(target => target.unit !== unit &&
          (!firstStratagemTarget.pairUnits || firstStratagemTarget.pairUnits.includes(target.unit))) :
          firstStratagemTarget.synapse && (rule === 'Predatory Imperative' || rule === 'Endless Swarm') ?
          stratagemTargets.filter(target => target.synapse && target.unit !== unit) : []);
        return <>
          {rule === 'Stalwart Protector' && <p>Укрытие ухудшает BS, а не улучшает спасбросок. Если техника закрывает только часть отряда, разыграйте спорное распределение атак вручную.</p>}
          {modes.flatMap(mode => weaponModes.flatMap(weaponMode => (firstStratagemTarget.pairRequired ? pairs : [undefined, ...pairs]).flatMap(second => {
            const units = second ? [unit, second.unit] : [unit];
            const restrictions = availableModes?.find(entry => entry.mode === weaponMode);
            const targetText = restrictions?.targetKeywords ? ' · против ' + restrictions.targetKeywords.join(' / ') :
              restrictions?.excludedTargets ? ' · кроме ' + restrictions.excludedTargets.join(' / ') : '';
            const painOptions = rule === 'Instinctive Spite' && (room.snapshot.painTokens?.[me] ?? 0) > 0 ? [undefined, true as const] : [undefined];
            const shrineOptions = rule === 'To Their Final Breath' && aspectShrineTokensRemaining(room.snapshot, unit) > 0 ? [undefined, true as const] : [undefined];
            const dualShrine = rule === 'Preternatural Precision' && weaponMode && ['coverLethal', 'coverSustained', 'lethalSustained'].includes(weaponMode);
            const fluxOptions = rule === 'Pyrogenesis' && fluxStratagemCanSpend(room.snapshot, me, rule) ? [undefined, true as const] : [undefined];
            return rosterStratagemPayments(room.snapshot, me, units, rule).flatMap(payment => painOptions.flatMap(spendPain => shrineOptions.flatMap(spendShrine =>
              votannStratagemYieldOptions(room.snapshot, me, rule).flatMap(yieldCost => fluxOptions.map(spendFlux => <button
              key={[mode, weaponMode, second?.unit, payment.discount, spendPain, spendShrine, yieldCost, spendFlux].join(':')} onClick={() => {
                act({ type: 'useRosterStratagem', rule, units, mode, weaponMode, spendPain, spendShrine, discount: payment.discount,
                  spendYield: yieldCost || undefined, spendFlux });
                setRosterStratagem(undefined);
              }}>
              {rule === 'Psi Surge' ? battlefieldUnitLabel(unit, firstStratagemTarget.name) : firstStratagemTarget.name}{second ? ' + ' + second.name : ''}{mode ? ' · ' + mode : ''}
              {weaponMode ? ' · ' + attackBoostWeaponModeLabels[weaponMode] + targetText : ''} · {payment.label}{spendPain ? ' + 1 Pain token' : ''}
              {(spendShrine || dualShrine) && ' + 1 Aspect Shrine Token'}
              {yieldCost > 0 && ' + ' + yieldCost + ' YP'}
              {spendFlux && ' + 1 Flux token'}
            </button>)))));
          })))}
          <button onClick={() => setRosterStratagem(undefined)}>Отмена</button>
        </>;
      })()}
    </DecisionPrompt>
    {connected && (() => {
      const choice = chapletOfSacrificeChoice(room.snapshot, me);
      return choice && <MiracleDiceSelectionPrompt title="Chaplet of Sacrifice" label="Reroll selected dice" choice={choice} required
        resolve={miracles => act({ type: 'resolveChapletOfSacrifice', miracles })} />;
    })()}
    {connected && (() => {
      const choice = manualOfSaintGriseldaOption(room.snapshot, me);
      return choice && <MiracleDiceSelectionPrompt title="Manual of Saint Griselda" label="Combine selected dice" choice={choice}
        resolve={miracles => act({ type: 'useManualOfSaintGriselda', miracles })} />;
    })()}
    {connected && (() => {
      const choice = righteousJudgementChoice(room.snapshot, me);
      if (!choice) return null;
      return <DecisionPrompt title="Psalm of Righteous Judgement">
        {choice.miracles.map(die => <button key={die.id} type="button" onClick={() =>
          act({ type: 'resolveRighteousJudgement', target: choice.target, miracle: die.id })}>Miracle Die {die.value}</button>)}
        <button type="button" onClick={() => act({ type: 'resolveRighteousJudgement', target: choice.target })}>Skip</button>
      </DecisionPrompt>;
    })()}
    {connected && (() => {
      const options = righteousPurposeOptions(room.snapshot, me);
      return options.length > 0 && <ThreeUnitSelectionPrompt title="Righteous Purpose" confirm="Confirm Righteous units" options={options}
        select={units => act({ type: 'selectRighteousUnits', units })} />;
    })()}
    {connected && naturalisedCamouflageOptions(room.snapshot, me).map(({ bearer, targets }) =>
      <ThreeUnitSelectionPrompt key={bearer.id} title={'Naturalised Camouflage · ' + bearer.name} confirm="Confirm Camouflage" options={targets} allowSkip
        select={units => act({ type: 'selectNaturalisedCamouflage', id: bearer.id, units })} />)}
    {connected && hagiomnifexOptions(room.snapshot, me).map(({ unit, name }) =>
      <DecisionPrompt key={unit} title={'Hagiomnifex · ' + name} collapsedPriority={0}>
        {hagiomnifexModes.map(mode => <button key={mode} type="button"
          onClick={() => act({ type: 'selectHagiomnifex', unit, mode })}>{mode}</button>)}
        <button type="button" onClick={() => act({ type: 'selectHagiomnifex', unit })}>Skip</button>
      </DecisionPrompt>)}
    {connected && holyPietyBearers(room.snapshot, me).map(bearer =>
      <DecisionPrompt key={bearer.id} title={`Verse of Holy Piety · ${bearer.unit}`} collapsedPriority={0}>
        {atonementVows.map(vow => <button key={vow} type="button"
          onClick={() => act({ type: 'selectHolyPietyVow', bearer: bearer.id, vow })}>{vow}</button>)}
      </DecisionPrompt>)}
    {connected && !!atonementOptions(room.snapshot, me).length && <DecisionPrompt title="Vows of Atonement">
      {atonementOptions(room.snapshot, me).map(vow => <button key={vow} type="button"
        onClick={() => act({ type: 'selectAtonementVow', vow })}>{vow}</button>)}
    </DecisionPrompt>}
    {connected && !!nexusImperativeOptions(room.snapshot, me).length && <DecisionPrompt title="Synaptic Imperatives">
      {nexusImperativeOptions(room.snapshot, me).map(mode => <button key={mode} type="button"
        onClick={() => act({ type: 'selectSynapticImperative', mode })}>{mode}</button>)}
    </DecisionPrompt>}
    {connected && room.snapshot.psychostaticDisruption && (
      room.snapshot.psychostaticDisruption.arriving === me ?
        <DecisionPrompt title="Psychostatic Disruption"><p>Ожидается решение противника</p></DecisionPrompt> :
        <DecisionPrompt title="Psychostatic Disruption">
          <p>{room.snapshot.models?.find(model => model.id === room.snapshot.psychostaticDisruption?.declaration.id)?.unit} · Strategic Reserves</p>
          {room.snapshot.psychostaticDisruption.bearers.map(bearer =>
            <button key={bearer} type="button" onClick={() => act({ type: 'resolvePsychostaticDisruption', bearer })}>
              D6 · {room.snapshot.models?.find(model => model.id === bearer)?.name} · {bearer}
            </button>)}
          <button type="button" onClick={() => act({ type: 'resolvePsychostaticDisruption' })}>Пропустить</button>
        </DecisionPrompt>
    )}
    {connected && canSelectHyperAdaptation(room.snapshot, me) && <DecisionPrompt title="Выберите Hyper-adaptation">
      {([
        ['Swarming Instincts', 'Sustained Hits 1 против Infantry и Swarm'],
        ['Hyper-aggression', 'Lethal Hits против Monster и Vehicle'],
        ['Hive Predators', 'Precision на критических попаданиях против отряда с Character'],
      ] as const).map(([mode, detail]) => <button key={mode} type="button"
        onClick={() => act({ type: 'selectHyperAdaptation', mode })}>{mode} · {detail}</button>)}
    </DecisionPrompt>}
    <DecisionPrompt title="Adrenal Surge · 2 CP" active={connected && !!surgeFirst}>
      {surgeFirst && <>
        <button type="button" onClick={() => {
          act({ type: 'useAdrenalSurge', units: [surgeFirst.unit] }); setAdrenalSurgeUnit(undefined);
        }}>{surgeFirst.name} · один отряд</button>
        {surgeFirst.synapse && surgeTargets.filter(target => target.synapse && target.unit !== surgeFirst.unit)
          .map(target => <button key={target.unit} type="button" onClick={() => {
            act({ type: 'useAdrenalSurge', units: [surgeFirst.unit, target.unit] }); setAdrenalSurgeUnit(undefined);
          }}>{surgeFirst.name} + {target.name}</button>)}
        <button type="button" onClick={() => setAdrenalSurgeUnit(undefined)}>Отмена</button>
      </>}
    </DecisionPrompt>
    {editable && <DecisionPrompt title={draft ? 'Настройте ростер' : 'Загрузите свой ростер'}
      active={connected && !room.snapshot.pending && (!ownArmy || !!draft)}>
      <details className="army-import" open={!own.length}><summary>Импорт ростера</summary>
      <form onSubmit={event => { event.preventDefault(); void lookup(); }}>
        <label>Код YellowScribe <input value={code} onChange={event => setCode(event.target.value)}
          pattern="[0-9a-fA-F]{8}" required /></label>
        <button disabled={loading || !connected}>{loading ? 'Загрузка…' : 'Загрузить ростер'}</button>
        <button type="button" onClick={() => {
          setError('');
          setDraft(previous => previous ?? []);
        }}>Ввести вручную</button>
      </form>
      {ownArmy && <button type="button" onClick={() => {
        setDraft(room.snapshot.rosterSources?.[me] ?? ownArmy);
        setDraftDispositions(room.snapshot.armyDispositions?.[me] ?? []);
        setDraftDetachments(room.snapshot.rosterDetachments?.[me]?.join(', ') ?? '');
        setDraftArmyFaction(room.snapshot.armyFactions?.[me] ?? '');
      }}>Редактировать ростер и лидеров</button>}
      <label>Открыть JSON ростера <input type="file" accept=".json,application/json"
        disabled={loading || !connected} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void lookup(file);
        }} /></label>
      {!waiting && error && <p role="alert">{error}</p>}
      {draft && <form className="roster-form" onSubmit={save}>
        <div className="army-totals" aria-live="polite">
          <span>Отряды <b>{draft.length}</b></span>
          <span>Модели <b>{draft.reduce((sum, unit) => unit.models.reduce((n, model) => n + model.count, sum), 0)}</b></span>
          <span>Очки <b>{draft.some(unit => unit.points == null) ? '—' : draft.reduce((sum, unit) => sum + (unit.points ?? 0), 0)}</b></span>
        </div>
        <label>Army Faction <select value={draftArmyFaction} required={mustChooseArmyFaction}
          onChange={event => setDraftArmyFaction(event.target.value)}>
          <option value="">{draftFactions.length === 1 ? 'Автоматически · ' + draftFactions[0] : 'Выберите фракцию'}</option>
          {draftFactions.map(faction => <option value={faction} key={faction}>{faction}</option>)}
        </select></label>
        <label>Детачменты ростера <input value={draftDetachments} onChange={event => setDraftDetachments(event.target.value)}
          placeholder="Названия через запятую" /></label>
        <fieldset><legend>Force Disposition в ростере</legend>
          {packDispositions && draftDispositions.some(name => !packDispositions.includes(name)) &&
            <p role="status">Пак не поддерживает {draftDispositions.filter(name => !packDispositions.includes(name)).join(', ')}. Снимите отметки и выберите доступный вариант.</p>}
          <div className="disposition-cards">{forceDisposition.options.filter(name =>
            !packDispositions || packDispositions.includes(name) || draftDispositions.includes(name)).map(name => <label key={name} className="disposition-card">
            <input type="checkbox" checked={draftDispositions.includes(name)}
              disabled={draftDispositions.length === 3 && !draftDispositions.includes(name)}
              onChange={event => setDraftDispositions(previous => event.target.checked ? [...previous, name] :
                previous.filter(entry => entry !== name))} />
            {name}
          </label>)}</div>
        </fieldset>
        {draft.map((unit, unitIndex) => <details className="unit-editor" key={unitIndex} open
          onInvalidCapture={event => { event.currentTarget.open = true; }}>
          <summary><strong>{unitIndex + 1}. {unit.name.trim() || 'Новый отряд'}</strong>
            <span>Модели · {unit.models.reduce((sum, model) => sum + model.count, 0)}</span>
            <span>Очки · {unit.points ?? '—'}</span>
          </summary>
          <div className="unit-fields">
          <RosterAttachment roster={draft} index={unitIndex} onChange={setDraft} />
          <label>Название отряда <input required maxLength={160} value={unit.name} onChange={event =>
            setDraft(previous => previous?.map((entry, index) => index === unitIndex ? { ...entry, name: event.target.value } : entry))} /></label>
          <label>Стоимость отряда <input type="number" min="0" max="10000" value={unit.points ?? ''}
            onChange={event => {
              const points = event.target.value ? Number(event.target.value) : undefined;
              setDraft(previous => previous?.map((entry, index) => index === unitIndex ? { ...entry, points } : entry));
            }} /></label>
          {unit.models.map((model, profileIndex) => {
            const orbLoadout = resurrectionOrbLoadout(unit.name, model);
            const refundLoadout = stratagemRefundLoadout(unit.name, model);
            const shape = model.footprint?.shape;
            const sizeLabel = shape === 'round' ? 'Диаметр, мм' : 'Ширина, мм';
            const width = shape === 'round' ? model.footprint?.diameter : model.footprint?.width;
            return <div className="profile" key={profileIndex}>
              <strong>Профиль {profileIndex + 1}</strong>
              <label>Модель <input required maxLength={160} value={model.name} onChange={event =>
                update(unitIndex, profileIndex, { name: event.target.value })} /></label>
              <label>Количество <input required type="number" min="1" max="100" value={model.count} onChange={event =>
                update(unitIndex, profileIndex, { count: Number(event.target.value) })} /></label>
              <label>Ключевые слова <input value={model.keywords.join(', ')} onChange={event =>
                update(unitIndex, profileIndex, { keywords: event.target.value.split(',') })} /></label>
              {orbLoadout && <label><input type="checkbox" checked={orbLoadout === 'fixed' || !!model.resurrectionOrb}
                disabled={orbLoadout === 'fixed'} onChange={event =>
                  update(unitIndex, profileIndex, { resurrectionOrb: event.target.checked })} /> Resurrection Orb</label>}
              {refundLoadout === 'data-tether' && <label><input type="checkbox" checked={!!model.enhancedDataTether}
                onChange={event => {
                  const equipped = event.target.checked;
                  setDraft(previous => previous?.map((entry, index) => index === unitIndex ? {
                    ...entry, models: entry.models.map((member, selected) => ({ ...member, enhancedDataTether: equipped && selected === profileIndex })),
                  } : entry));
                }} /> Enhanced data-tether</label>}
              {refundLoadout === 'uplink' && <label><input type="checkbox" checked={model.commandUplink !== false}
                onChange={event => update(unitIndex, profileIndex, { commandUplink: event.target.checked })} /> Command Uplink</label>}
              {(model.transport || hasKeyword(model.keywords, 'TRANSPORT', 'DEDICATED TRANSPORT')) && <>
                <label>Вместимость <input type="number" min="1" max="250" value={model.transport?.capacity ?? ''}
                  onChange={event => update(unitIndex, profileIndex, { transport: event.target.value
                    ? { ...model.transport, capacity: Number(event.target.value), accepts: model.transport?.accepts ?? [] } : undefined })} /></label>
                {model.transport && (['accepts', 'requires', 'excludes'] as const).map((field, index) =>
                  <label key={field}>{['Любое из ключевых слов', 'Все ключевые слова', 'Запрещённые ключевые слова'][index]}
                    <input value={(model.transport?.[field] ?? []).join(',')}
                      onChange={event => update(unitIndex, profileIndex, { transport: { ...model.transport!,
                        [field]: event.target.value ? event.target.value.split(',') : [] } })} />
                  </label>)}
              </>}
              {(['movement', 'wounds', 'oc'] as const).map((field, index) => <label key={field}>
                {['Движение, ″', 'Раны', 'OC'][index]}
                {field === 'movement' && model.randomMovement ? <input readOnly value={model.randomMovement} title="Случайное M: бросается при выборе движения" /> :
                <input type="number" required min={field === 'wounds' ? 1 : 0} max={field === 'wounds' ? 500 : 100}
                  step={field === 'movement' ? 'any' : 1}
                  value={model[field] ?? ''} onChange={event =>
                    update(unitIndex, profileIndex, { [field]: event.target.value === '' ? null : Number(event.target.value) })} />}
              </label>)}
              <details className="combat-profile">
                <summary>Боевой профиль</summary>
                {([
                  ['toughness', 'Стойкость', 1, 100],
                  ['save', 'Броня от', 2, 7],
                  ['invulnerable', 'Непробиваемая защита от', 2, 6],
                ] as const).map(([field, label, min, max]) => <label key={field}>{label}
                  <input type="number" min={min} max={max} value={model[field] ?? ''} onChange={event =>
                    update(unitIndex, profileIndex, { [field]: event.target.value === '' ? undefined : Number(event.target.value) })} />
                </label>)}
                {!!model.weapons?.length && <ul>{model.weapons.map((weapon, index) => <li key={index}>
                  {weapon.count} × {weapon.name} · A {weapon.attacks} · S {weapon.noStrength ? "— (S1)" : weapon.strength} · AP {weapon.ap} · D {weapon.damage}
                </li>)}</ul>}
                {!!model.unresolvedWeapons?.length && <p>Нужны профили оружия: {model.unresolvedWeapons.join(', ')}.</p>}
              </details>
              <label>Контур <select required value={shape ?? ''} onChange={event => {
                const type = event.target.value;
                update(unitIndex, profileIndex, { footprint: type === 'round' ? { shape: type, diameter: 0 } :
                  type === 'hull' || type === 'oval' ? { shape: type, width: 0, length: 0 } : null });
              }}><option value="">Выбрать</option><option value="round">Круг</option><option value="oval">Овал</option>
                <option value="hull">Корпус</option></select></label>
              {model.footprint && <label>{sizeLabel}<input required type="number" min="0.1" max="1000" step="any" value={width || ''}
                onChange={event => {
                  if (!model.footprint) return;
                  const size = Number(event.target.value);
                  update(unitIndex, profileIndex, { footprint: model.footprint.shape === 'round'
                    ? { ...model.footprint, diameter: size } : { ...model.footprint, width: size } });
                }} /></label>}
              {model.footprint && model.footprint.shape !== 'round' &&
                <label>Длина, мм <input required type="number" min="0.1" max="1000" step="any" value={model.footprint.length || ''}
                  onChange={event => {
                    if (model.footprint && model.footprint.shape !== 'round')
                      update(unitIndex, profileIndex, { footprint: { ...model.footprint, length: Number(event.target.value) } });
                  }} /></label>}
              {model.footprintSource && <a href={model.footprintSource} target="_blank" rel="noreferrer">Источник приблизительных размеров корпуса</a>}
            </div>;
          })}
          <button type="button" onClick={() => setDraft(previous => previous?.map((entry, index) => index === unitIndex
            ? { ...entry, models: [...entry.models, { name: '', count: 1, movement: null, wounds: null, oc: null, footprint: null, keywords: [] }] }
            : entry))}>Добавить профиль</button>
          </div>
        </details>)}
        <button type="button" onClick={() => setDraft(previous => [...(previous ?? []), { name: '', models: [] }])}>Добавить отряд</button>
        <button disabled={!connected}>Подтвердить ростер</button>
        {ownArmy && <button type="button" onClick={() => {
          rosterSaveVersion.current = undefined;
          setDraft(undefined);
        }}>Закрыть редактор</button>}
      </form>}
    </details></DecisionPrompt>}
    {!showField && own.length > 0 && <div className="token-tray" aria-label="Мой ростер">
      {ownArmy?.map((unit, index) => <span className={'tray-token side-' + me} key={index}>
        {unit.name} <small>×{unit.models.reduce((total, model) => total + model.count, 0)}</small>
      </span>)}
    </div>}
    {!showField && downloadRoster}
    {(!showField || !models.length) && <MatchJournal key={room.code} room={room} connected={connected} act={act} />}
    {showField && models.length > 0 && <div ref={workspace.root} style={strategy ? workspace.style : undefined}
      className={strategy ? 'strategy-stage' + (workspace.focus ? ' strategy-focus' : '') : 'classic-stage'}>
      <div className="map-toolbar">
      {strategy && workspace.controls}
      <div className="map-title">
        <h2>Поле 60 × 44″</h2>
        {activeLayout?.source ? <a className="board-layout-name" href={activeLayout.source.url} target="_blank" rel="noreferrer">
          {activeLayout.name} · {activeLayout.source.version}</a> :
          activeLayout && <span className="board-layout-name">{activeLayout.name}</span>}
      </div>
      <button type="button" disabled={!undoAction?.enabled} title={undoAction?.label ? 'Отменить · ' + undoAction.label + ' · Ctrl+Z' : 'Нет действий для отмены'}
        className="map-history-button" aria-label="Откатить последнее действие" aria-keyshortcuts="Control+Z"
        onClick={undoAction?.run}>↶{strategy && <span> Отменить</span>}</button>
      {redoLast && <button type="button" title="Вернуть отменённое действие · Ctrl+Shift+Z" aria-keyshortcuts="Control+Shift+Z"
        className="map-history-button" aria-label="Вернуть отменённое действие" onClick={redoLast}>↷{strategy && <span> Вернуть</span>}</button>}
      {!damagePending && retreatCards.filter(({ rule }) => !reserveExitCard(rule)?.window && rule !== 'Clandestine Reposition').map(({ rule, limit, cost }) => <div className="actions" key={rule} aria-label={rule}>
        {!retreatSelecting || retreatRule !== rule ? <button type="button" disabled={!connected}
          onClick={() => setRetreatDraft({ window: retreatWindow, units: [], rule })}>{rule}{limit ? ' · ' + limit : ' · ' + cost + ' CP'}</button> : <>
          <span>{rule} · {retreatUnits.length ? retreatOptions.filter(target => retreatUnits.includes(target.unit))
            .map(target => target.name).join(', ') : rule === 'Retreat Below' ? 'выберите отряд Tyranids или до двух Burrower' :
            rule === 'Invisible Hunter' ? 'выберите отряд Tyranids Infantry или до двух Vanguard Invader' :
              limit ? 'выберите отряды на карте, до ' + limit : 'выберите отряд на карте'}</span>
          {(reserveExitCard(rule) ? registeredReserveExitPayments(room.snapshot, me, retreatUnits, rule) :
            [{ label: limit ? '' : cost + ' CP', discount: undefined }]).map(payment =>
            <button type="button" key={payment.discount ?? 'cp'} disabled={!connected || !retreatUnits.length} onClick={() => {
              if (rule === 'Hyperphasing' || rule === 'Warp Portals') {
                act({ type: 'useDetachmentReserveExit', rule, units: retreatUnits });
              } else if (rule === 'Retreat Below' || rule === 'Invisible Hunter' || rule === 'Scanner Gheist' || rule === 'Warp Plunge') {
                act({ type: rule === 'Retreat Below' ? 'useRetreatBelow' : rule === 'Invisible Hunter' ? 'useInvisibleHunter' :
                  rule === 'Scanner Gheist' ? 'useScannerGheist' : 'useWarpPlunge', units: retreatUnits });
              } else {
                act({ type: 'useRegisteredReserveExit', rule, units: retreatUnits, discount: payment.discount,
                  spendYield: rule === 'Mobile Exploitation' && retreatUnits.length === 2 ? 2 : undefined,
                  spendFlux: rule === 'Delirium Unmade' && (retreatUnits.length === 2 ||
                    retreatOptions.some(target => retreatUnits.includes(target.unit) && 'requiresFlux' in target && target.requiresFlux)) ? true : undefined });
              }
              setRetreatDraft(undefined);
            }}>В стратегический резерв{payment.label && ' · ' + payment.label}
              {rule === 'Mobile Exploitation' && retreatUnits.length === 2 && ' + 2 YP'}
              {rule === 'Delirium Unmade' && (retreatUnits.length === 2 ||
                retreatOptions.some(target => retreatUnits.includes(target.unit) && 'requiresFlux' in target && target.requiresFlux)) && ' + 1 Flux token'}</button>)}
          <button type="button" onClick={() => setRetreatDraft(undefined)}>Отмена</button>
        </>}
      </div>)}
      {adaptiveTargets.length > 0 && !damagePending && <button type="button" disabled={!connected}
        onClick={() => setAdaptiveWindow(retreatWindow)}>Adaptive Optimisation · 1 CP</button>}
      {adaptiveTargets.length > 0 && !damagePending && adaptiveWindow === retreatWindow &&
        <DecisionPrompt title="Adaptive Optimisation" detail="Выберите Mawloc или Trygon. Отряд получит Synapse до начала вашей следующей командной фазы.">
          <div className="actions">
            {adaptiveTargets.map(({ unit, name }) => <button type="button" key={unit} disabled={!connected} onClick={() => {
              act({ type: 'useAdaptiveOptimisation', unit });
              setAdaptiveWindow(undefined);
            }}>{name} · 1 CP</button>)}
            <button type="button" onClick={() => setAdaptiveWindow(undefined)}>Отмена</button>
          </div>
        </DecisionPrompt>}
      {[...new Set(own.filter(model => model.position && model.wounds > 0 &&
        adaptiveOptimisationActive(room.snapshot, model.id.split('-').slice(0, 2).join('-'))).map(model => model.unit))]
        .map(name => <span key={name} role="status">{name} · Synapse (Adaptive Optimisation)</span>)}
      {epicTargets.length > 0 && !damagePending && <button type="button" disabled={!connected}
        onClick={() => setEpicChallengeWindow(retreatWindow)}>Epic Challenge · 1 CP</button>}
      {epicTargets.length > 0 && !damagePending && epicChallengeWindow === retreatWindow &&
        <DecisionPrompt title="Epic Challenge" detail="Выберите своего персонажа. Его оружие ближнего боя получит Precision до конца фазы.">
          <div className="actions">
            {epicTargets.map(({ model }) => <button type="button" key={model.id} disabled={!connected} onClick={() => {
              act({ type: 'useEpicChallenge', id: model.id });
              setEpicChallengeWindow(undefined);
            }}>{model.name} · 1 CP</button>)}
            <button type="button" onClick={() => setEpicChallengeWindow(undefined)}>Отмена</button>
          </div>
        </DecisionPrompt>}
      {own.filter(model => model.position && model.wounds > 0 && epicChallengeActive(room.snapshot, model.id))
        .map(model => <span key={model.id} role="status">{model.name} · Precision (Epic Challenge)</span>)}
      {!damagePending && rangedGrants.map(({ rule }) => <button type="button" key={rule} disabled={!connected}
        onClick={() => setRangedGrantDraft({ window: retreatWindow, rule })}>{rule}</button>)}
      {!damagePending && rangedGrant && <DecisionPrompt title={rangedGrant.rule}
        detail={rangedGrant.rule === 'Close-range Shoot-out' ? 'Дальние атаки выбранного отряда по целям в 18″ получают Lethal Hits и Sustained Hits 1 до конца фазы.' : 'Выберите отряд. Его дальние атаки получат Lethal Hits до конца фазы при выполнении условий стратегемы.'}>
        {rangedGrant.targets.filter(target => !rangedGrantDraft?.unit || rangedGrantDraft.unit === target.unit).map(target => {
          const cost = rangedLethalStratagems[rangedGrant.rule].cost;
          const pay = (discount?: string) => {
            act({ type: 'useRangedLethalStratagem', rule: rangedGrant.rule, unit: target.unit, discount });
            setRangedGrantDraft(undefined);
          };
          return <div key={target.unit}>
            {(room.snapshot.scores?.[me]?.cp ?? 0) >= cost && <button type="button" disabled={!connected}
              onClick={() => pay()}>{target.name} · {cost} CP</button>}
            {[...target.discounts].map(([id, source]) => <button key={id} type="button" disabled={!connected}
              onClick={() => pay(id)}>{target.name} · {cost - 1} CP · {source.name}</button>)}
            {!target.applies && <span>Отряд вне зоны цели. Бонус не применяется.</span>}
          </div>;
        })}
        <button type="button" onClick={() => setRangedGrantDraft(undefined)}>Отмена</button>
      </DecisionPrompt>}
      {!damagePending && detectionTargets.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setDetectionDraft({ window: retreatWindow })}>{detectionRule} · 1 CP</button>}
      {!damagePending && detectionTargets.length > 0 && detectionDraft?.window === retreatWindow &&
        <DecisionPrompt title={detectionRule} detail="Выберите видимую цель в 12″. При стрельбе по ней ваши модели получат +6″ Detection Range.">
          {detectionTargets.filter(option => !detectionDraft.unit || detectionDraft.unit === option.unit).map(option =>
            <div key={option.unit}>
              <strong>{option.name}</strong>
              {[...option.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected} onClick={() => {
                act({ type: detectionRule === 'Agonised Cacophony' ? 'useAgonisedCacophony' : 'useHypersensoryAdaptations', unit: option.unit, target });
                setDetectionDraft(undefined);
              }}>{name} · 1 CP</button>)}
            </div>)}
          <button type="button" onClick={() => setDetectionDraft(undefined)}>Отмена</button>
        </DecisionPrompt>}
      {!damagePending && broodguard.length > 0 && <DecisionPrompt title="Broodguard Impulse" priority={6}
        detail="Выберите только что уничтоженный Harvester. Ваши Tyranids получат +1 к ранению против уничтожившего его отряда.">
        {broodguard.map(target => <button type="button" key={target.unit} disabled={!connected}
          onClick={() => act({ type: 'useBroodguardImpulse', unit: target.unit })}>{target.name} → {target.attackerName} · 1 CP</button>)}
      </DecisionPrompt>}
      {!damagePending && drawnToTheSlaughter.length > 0 && <DecisionPrompt title="Drawn to the Slaughter" priority={6}
        detail="Добавьте в стратегический резерв новый отряд Jakhals в полном составе.">
        {drawnToTheSlaughter.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && reinforcements.length > 0 && <DecisionPrompt title="Reinforcements!" priority={6}
        detail="Один раз за бой верните уничтоженный отряд в полном составе в стратегический резерв.">
        {reinforcements.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', rule: 'Reinforcements!', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {(!damagePending || demise && !room.snapshot.floatingDeathDamage && !demiseDamage) &&
        spitefulDemise.length > 0 && dismissedSpitefulDemise !== spitefulDemiseKey && <DecisionPrompt title="Spiteful Demise" priority={8}
          detail="Бросьте кубик за каждый отряд противника рядом с последней уничтоженной моделью.">
          {spitefulDemise.flatMap(({ unit, targets, payments, last }) => payments.map(payment =>
            <button type="button" key={unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Spiteful Demise', unit, discount: payment.discount })}>
              {last.unit} → {[...targets.values()].join(', ')} · {payment.label}
            </button>))}
          <button type="button" onClick={() => dismissSpitefulDemise(spitefulDemiseKey)}>Пропустить</button>
        </DecisionPrompt>}
      {!damagePending && hyperphasic.length > 0 && dismissedHyperphasic !== hyperphasicKey && <DecisionPrompt title="Hyperphasic Recall"
        detail="Выберите отряд с потерями и Monolith. Затем разместите отряд целиком в 6″ от Monolith.">
        {hyperphasic.flatMap(({ unit, name, monoliths, payments }) => monoliths.flatMap(monolith => payments.map(payment =>
          <button type="button" key={[unit, monolith.id, payment.discount].join(':')} disabled={!connected}
            onClick={() => {
              const first = own.find(model => model.id.startsWith(unit + '-') && model.wounds > 0);
              if (first) selectModel(first.id);
              act({ type: 'useHyperphasicRecall', unit, monolith: monolith.id, discount: payment.discount });
            }}>
            {name} → {monolith.name} · {payment.label}
          </button>)))}
        <button type="button" onClick={() => dismissHyperphasic(hyperphasicKey)}>Пропустить</button>
      </DecisionPrompt>}
      {!damagePending && revenants.length > 0 && dismissedRevenant !== revenantKey && <DecisionPrompt title="Protocol of the Eternal Revenant"
        priority={6} detail="Верните уничтоженного персонажа в конце фазы с половиной ран.">
        {revenants.flatMap(({ model, payments }) => payments.map(payment =>
          <button type="button" key={model.id + ':' + (payment.discount ?? 'cp')} disabled={!connected}
            onClick={() => act({ type: 'useBloodyVengeance', rule: 'Protocol of the Eternal Revenant', unit: model.id, discount: payment.discount })}>
            {model.name} · {payment.label}
          </button>))}
        <button type="button" onClick={() => dismissRevenant(revenantKey)}>Пропустить</button>
      </DecisionPrompt>}
      {!damagePending && smearedWithFilth.length > 0 && dismissedFilth !== filthKey && <DecisionPrompt title="Smeared With Filth" priority={6}
        detail="Выберите отряд, который атаковал уничтоженных Poxwalkers.">
        {smearedWithFilth.flatMap(option => [...option.opponents].flatMap(([target, name]) => option.payments.map(payment =>
          <button type="button" key={[option.unit, target, payment.discount].join(':')} disabled={!connected}
            onClick={() => act({ type: 'useBloodyVengeance', rule: 'Smeared With Filth', unit: option.unit, target, discount: payment.discount })}>
            {option.name} → {name} · {payment.label}
          </button>)))}
        <button type="button" onClick={() => dismissFilth(filthKey)}>Пропустить</button>
      </DecisionPrompt>}
      {!damagePending && martyrReprisals.length > 0 && <DecisionPrompt title="Vengeance for the Martyr!" priority={6}
        detail="Выберите живого персонажа и укажите, за кого он мстит.">
        {martyrReprisals.map(({ payer, victim, target, name, full, payment }) => <button type="button"
          key={[payer.id, victim.id, target, payment.discount].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useBloodyVengeance', rule: 'Vengeance for the Martyr!', unit: payer.id, victim: victim.id,
            target, discount: payment.discount })}>
          {payer.name} · {victim.name} → {name} · {full ? 'переброс попаданий' : 'переброс единиц'} · {payment.label}
        </button>)}
      </DecisionPrompt>}
      {!damagePending && regimentalReinforcements.length > 0 && <DecisionPrompt title="Regimental Reinforcements" priority={6}
        detail="Выберите уничтоженный отряд. На 3+ разместите маркер Cult Ambush для его замены.">
        {regimentalReinforcements.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', rule: 'Regimental Reinforcements', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && persistentPests.length > 0 && <DecisionPrompt title="Persistent Pests" priority={6}
        detail="Добавьте отряд Nurglings в полном составе в стратегический резерв.">
        {persistentPests.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', rule: 'Persistent Pests', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && infestedWarZone.length > 0 && <DecisionPrompt title="Infested War Zone" priority={6}
        detail="Верните уничтоженный отряд Gretchin в полном составе в Strategic Reserves.">
        {infestedWarZone.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', rule: 'Infested War Zone', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && joinTheHunt.length > 0 && <DecisionPrompt title="Join the Hunt" priority={6}
        detail="Выберите уничтоженный отряд Kroot, который вернётся в стратегический резерв в полном составе.">
        {joinTheHunt.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useDrawnToTheSlaughter', rule: 'Join the Hunt', unit: target.unit, discount: payment.discount })}>
          {target.name} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && !summonedOrigin && summonedOptions.length > 0 && <DecisionPrompt title="Summoned by Slaughter" priority={6}
        detail="Выберите Bloodletters и место гибели отряда. Разместите модели целиком в пределах 9″ от места гибели и дальше 6″ от врагов.">
        {viewMap => <>
          {summonedOptions.flatMap(option => option.origins.flatMap(origin => option.payments.map(payment =>
            <button type="button" key={[option.unit, origin.id, payment.discount ?? 'cp'].join(':')} disabled={!connected}
              onClick={() => {
                selectModel(option.model.id);
                setSummonedDraft({ unit: option.unit, origin: origin.id, discount: payment.discount });
                viewMap();
              }}>{option.model.unit} → {origin.name} · {payment.label}</button>)))}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'declineSummonedSlaughter' })}>Пропустить</button>
        </>}
      </DecisionPrompt>}
      {paidCombatEmbarkation && <DecisionPrompt title={combatBoarding?.rule ?? 'Combat Embarkation'} priority={6} detail="Выберите цель чарджа, которая уходит в транспорт.">
        {paidCombatEmbarkation.targets.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'resolveCombatEmbarkation', transport: paidCombatEmbarkation.carrier.id, unit: target.unit, discount: payment.discount })}>
          {target.model.unit} → {paidCombatEmbarkation.carrier.unit} · {payment.label}
        </button>))}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCombatEmbarkation', transport: paidCombatEmbarkation.carrier.id })}>Пропустить</button>
      </DecisionPrompt>}
      {moveOut.length > 0 && <DecisionPrompt title="Move Out" detail="В конце хода соперника выберите отряд и транспорт.">
        {moveOut.flatMap(option => option.targets.flatMap(target => target.payments.map(payment => <button type="button"
          key={[option.carrier.id, target.unit, payment.discount ?? 'cp'].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useMoveOut', transport: option.carrier.id, unit: target.unit, discount: payment.discount })}>
          {target.model.unit} → {option.carrier.unit} · {payment.label}
        </button>)))}
      </DecisionPrompt>}
      {onToNext.length > 0 && <DecisionPrompt title="On to the Next" detail="В конце фазы боя посадите отряд, уничтоживший противника, в транспорт в пределах 6″.">
        {onToNext.flatMap(option => option.targets.flatMap(target => target.payments.map(payment => <button type="button"
          key={[option.carrier.id, target.unit, payment.discount ?? 'cp'].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useMoveOut', rule: 'On to the Next', transport: option.carrier.id, unit: target.unit, discount: payment.discount })}>
          {target.model.unit} → {option.carrier.unit} · {payment.label}
        </button>)))}
      </DecisionPrompt>}
      {!damagePending && bloodyVengeanceOptions(room.snapshot, me, 'Pinpoint Counter-offensive').length > 0 &&
        <DecisionPrompt title="Pinpoint Counter-offensive" priority={6} detail="Выберите, против какого отряда армия получит перебросы попаданий.">
          {bloodyVengeanceOptions(room.snapshot, me, 'Pinpoint Counter-offensive').flatMap(target => target.payments.map(payment => (
            <button type="button" key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Pinpoint Counter-offensive', unit: target.unit, discount: payment.discount })}>
              {target.name} → {target.preyName} · {payment.label}</button>)))}
        </DecisionPrompt>}
      {!damagePending && bloodyVengeanceOptions(room.snapshot, me, 'Avenge the Masters!').length > 0 &&
        <DecisionPrompt title="Avenge the Masters!" priority={6} detail="Damned получат Lethal Hits против выбранного отряда до конца партии.">
          {bloodyVengeanceOptions(room.snapshot, me, 'Avenge the Masters!').flatMap(target => target.payments.map(payment => (
            <button type="button" key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Avenge the Masters!', unit: target.unit, discount: payment.discount })}>
              {target.name} → {target.preyName} · {payment.label}</button>)))}
        </DecisionPrompt>}
      {!damagePending && machineCultVengeanceOptions(room.snapshot, me).length > 0 &&
        <DecisionPrompt title="Vengeance of the Machine Cult" priority={6} detail="Adeptus Mechanicus перебрасывают ранения против отмеченного отряда до конца партии.">
          {machineCultVengeanceOptions(room.snapshot, me).map(({ unit, name, target, enemy, payment }) =>
            <button type="button" key={[unit, target, payment.discount].join(':')} disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Vengeance of the Machine Cult', unit, target, discount: payment.discount })}>
              {name} → {enemy} · {payment.label}</button>)}
        </DecisionPrompt>}
      {!damagePending && darkSacrificeOptions(room.snapshot, me).length > 0 &&
        <DecisionPrompt title="Dark Sacrifice" priority={4} detail="Выберите отряд Damned и модель Chaos Knights. Один бросок D3+3 определит смертельные и восстановленные раны.">
          {darkSacrificeOptions(room.snapshot, me).flatMap(option => option.targets.flatMap(model => option.payments.map(payment => (
            <button key={option.unit + ':' + model.id + ':' + (payment.discount ?? 'cp')} type="button" disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Dark Sacrifice', unit: option.unit,
                target: model.id, discount: payment.discount })}>
              {option.name} → {model.name} · {payment.label}</button>))))}
        </DecisionPrompt>}
      {!damagePending && pterrorshadesOptions(room.snapshot, me).length > 0 &&
        <DecisionPrompt title="Pterrorshades" priority={6} detail="Выберите модель, которая восстановит раны после броска.">
          {pterrorshadesOptions(room.snapshot, me).flatMap(option => option.payments.map(payment => (
            <button key={option.model.id + ':' + (payment.discount ?? 'cp')} type="button" disabled={!connected}
              onClick={() => act({ type: 'useBloodyVengeance', rule: 'Pterrorshades', unit: option.model.id,
                target: option.enemy, discount: payment.discount })}>
              {option.model.name} → {option.name} · {payment.label}</button>)))}
        </DecisionPrompt>}
      {!damagePending && gifts.length > 0 && <DecisionPrompt title="Gift of Change" priority={6}
        detail="В конце фазы рядом с уничтоженной моделью появится Chaos Spawn.">
        {gifts.flatMap(option => option.payments.map(payment => <button type="button" key={option.model.id + ':' + (payment.discount ?? 'cp')}
          disabled={!connected} onClick={() => act({ type: 'useBloodyVengeance', rule: 'Gift of Change', unit: option.model.id,
            discount: payment.discount })}>{option.model.name} · {payment.label}</button>))}
      </DecisionPrompt>}
      {!damagePending && transmutations.length > 0 && <DecisionPrompt title="Blessed Transmutations"
        detail="Выберите, какой Psyker вернёт D3+1 моделей Tzaangors.">
        {transmutations.flatMap(option => option.payments.map(payment => <button type="button"
          key={[option.source.id, option.target, payment.discount ?? 'cp'].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useBlessedTransmutations', source: option.source.id, target: option.target,
            discount: payment.discount })}>{option.source.name} → {option.name} · {payment.label}</button>))}
      </DecisionPrompt>}
      {!damagePending && bloodyVengeance.length > 0 && <DecisionPrompt title="Bloody Vengeance" priority={6}
        detail="Jakhals и Goremongers получат перебросы попаданий против отряда, который нанёс потери.">
        {bloodyVengeance.flatMap(target => target.payments.map(payment => <button type="button"
          key={target.unit + ':' + (payment.discount ?? 'cp')} disabled={!connected}
          onClick={() => act({ type: 'useBloodyVengeance', unit: target.unit, discount: payment.discount })}>
          {target.name} → {target.preyName} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && daemontide.length > 0 && <DecisionPrompt title="Daemontide" priority={5}
        detail="Выберите отряд Blood Legions и тип уничтоженных моделей, которых нужно вернуть.">
        {daemontide.flatMap(target => target.payments.map(payment => <button type="button"
          key={[target.source, target.unit, target.kind, payment.discount ?? 'cp'].join(':')} disabled={!connected}
          onClick={() => act({ type: 'useDaemontide', source: target.source, unit: target.unit, kind: target.kind, discount: payment.discount })}>
          {target.sourceName} → {target.name} · {target.kind} · {payment.label}
        </button>))}
      </DecisionPrompt>}
      {!damagePending && assimilation.map(({ rule, options }) => <DecisionPrompt key={rule} title={rule} priority={5}
        detail="Выберите отряд. Восстановите раны одной модели или верните уничтоженные модели.">
        {options.filter(option => !assimilationDraft || option.source === assimilationDraft).map(option => <div key={option.source}>
          {option.targets.map(target => <div key={target.unit}>
            <strong>{option.name} → {target.name}</strong>
            {target.heal.map(model => <button type="button" key={model.id} disabled={!connected} onClick={() => {
              act({ type: 'useAssimilationRegeneration', rule, source: option.source, unit: target.unit, heal: model.id });
              setAssimilationDraft(undefined);
            }}>Восстановить раны · {model.name}{rule !== 'Feed the Swarm' && ' · 1 CP'}</button>)}
            {target.restore.length > 0 && <button type="button" disabled={!connected} onClick={() => {
              act({ type: 'useAssimilationRegeneration', rule, source: option.source, unit: target.unit });
              setAssimilationDraft(undefined);
            }}>Вернуть до {target.returnCount}{rule !== 'Feed the Swarm' && ' · 1 CP'}</button>}
          </div>)}
        </div>)}
        {assimilationDraft && <button type="button" onClick={() => setAssimilationDraft(undefined)}>Показать все отряды</button>}
      </DecisionPrompt>)}
      {!damagePending && imperativeTargets.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setImperativeDraft({ window: retreatWindow })}>Imperative Dominance · 1 CP</button>}
      {!damagePending && imperativeTargets.length > 0 && imperativeDraft?.window === retreatWindow &&
        <DecisionPrompt title="Imperative Dominance" detail="Выберите Synaptic Imperative для отряда до начала вашей следующей командной фазы.">
          {imperativeTargets.filter(option => !imperativeDraft.unit || option.unit === imperativeDraft.unit).map(option =>
            <div key={option.unit}>
              <strong>{option.name}</strong>
              {synapticImperatives.map(mode => <button type="button" key={mode} disabled={!connected} onClick={() => {
                act({ type: 'useImperativeDominance', unit: option.unit, mode });
                setImperativeDraft(undefined);
              }}>{mode}</button>)}
            </div>)}
          <button type="button" onClick={() => setImperativeDraft(undefined)}>Отмена</button>
        </DecisionPrompt>}
      {!damagePending && tanglestrike && <DecisionPrompt title="Tanglestrike Rounds" priority={5}
        detail="Выберите врага, по которому только что попал Norn Assimilator. Его Move уменьшится на 2″ до вашей следующей командной фазы.">
        {tanglestrike.targets.map(target => <button type="button" key={target.unit} disabled={!connected}
          onClick={() => act({ type: 'useTanglestrikeRounds', target: target.unit })}>{target.name} · 1 CP</button>)}
      </DecisionPrompt>}
      {!damagePending && chargeMortal.map(option => <Fragment key={option.rule}>
        <button type="button" disabled={!connected}
          onClick={() => setChargeMortalDraft({ rule: option.rule, window: retreatWindow })}>{option.rule}</button>
        {chargeMortalDraft?.rule === option.rule && chargeMortalDraft.window === retreatWindow &&
          <DecisionPrompt title={option.rule} detail="Выберите вражеский отряд в зоне боя.">
            {[...option.targets].flatMap(([target, { name, dice }]) => option.payments.flatMap(payment =>
              votannStratagemYieldOptions(room.snapshot, me, option.rule).map(yieldCost =>
              <button type="button" key={[target, payment.discount, yieldCost].join(':')} disabled={!connected} onClick={() => {
                act({ type: 'useChargeMortalStratagem', rule: option.rule, id: option.source.id, target, discount: payment.discount,
                  spendYield: yieldCost === 2 ? 2 : undefined });
                setChargeMortalDraft(undefined);
              }}>{name} · {dice + yieldCost}D6 · {payment.label}{yieldCost > 0 && ' + ' + yieldCost + ' YP'}</button>)))}
            <button type="button" onClick={() => setChargeMortalDraft(undefined)}>Отмена</button>
          </DecisionPrompt>}
      </Fragment>)}
      {!damagePending && waveTargets.length > 0 && <DecisionPrompt title="Unending Waves" priority={6}
        detail="Добавьте новый отряд Endless Multitude стартовой численности в Strategic Reserves. Присоединённые персонажи остаются уничтоженными.">
        {waveTargets.map(target => <button type="button" key={target.unit} disabled={!connected}
          onClick={() => act({ type: 'useUnendingWaves', unit: target.unit })}>{target.name} · 2 CP</button>)}
      </DecisionPrompt>}
      {!damagePending && seededTargets.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setSeededDraft({ window: retreatWindow, units: [] })}>Seeded Broods</button>}
      {!damagePending && seededTargets.length > 0 && seededDraft?.window === retreatWindow &&
        <DecisionPrompt title="Seeded Broods" detail="Выберите один отряд Tyranids или два Vanguard Invader в резерве.">
          {seededTargets.map(target => <button type="button" key={target.unit} disabled={!connected}
            aria-pressed={seededUnits.includes(target.unit)} onClick={() => {
              const canPair = target.vanguard && seededUnits.length === 1 && seededTargets.some(entry =>
                entry.unit === seededUnits[0] && entry.vanguard);
              const units = seededUnits.includes(target.unit) ? seededUnits.filter(unit => unit !== target.unit) :
                canPair ? [...seededUnits, target.unit] : [target.unit];
              setSeededDraft({ window: retreatWindow, units });
            }}>{target.name}</button>)}
          {(room.snapshot.scores?.[me]?.cp ?? 0) >= 1 && <button type="button" disabled={!connected || !seededUnits.length} onClick={() => {
            act({ type: 'useSeededBroods', units: seededUnits });
            setSeededDraft(undefined);
          }}>Применить · 1 CP</button>}
          {[...seededDiscounts].map(([discount, source]) => <button type="button" key={discount} disabled={!connected} onClick={() => {
            act({ type: 'useSeededBroods', units: seededUnits, discount });
            setSeededDraft(undefined);
          }}>Применить · 0 CP · {source.name}</button>)}
          <button type="button" onClick={() => setSeededDraft(undefined)}>Отмена</button>
        </DecisionPrompt>}
      {!damagePending && smotheringOptions.length > 0 && <DecisionPrompt title="The Smothering Shadow" priority={6}
        detail="Противник провалил Battle-shock. Выберите Synapse в 12″ и разыграйте шесть кубов на смертельные раны.">
        {smotheringOptions.flatMap(option => option.targets.map(target =>
          <button type="button" key={option.unit + ':' + target.id} disabled={!connected}
            onClick={() => act({ type: 'useSmotheringShadow', unit: option.unit, target: target.id })}>
            {option.name} → {target.name} · 1 CP
          </button>))}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'skipSmotheringShadow' })}>Пропустить</button>
      </DecisionPrompt>}
      {!damagePending && irresistibleOptions.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setIrresistibleDraft({ window: retreatWindow })}>Irresistible Will · 1 CP</button>}
      {!damagePending && irresistibleOptions.length > 0 && irresistibleDraft?.window === retreatWindow &&
        <DecisionPrompt title="Irresistible Will" detail="Выберите отряд Synapse и видимую ему цель в 24″.">
          {irresistibleOptions.filter(option => !irresistibleDraft.unit || irresistibleDraft.unit === option.unit).map(option =>
            <div key={option.unit}>
              <strong>{option.name}</strong>
              {[...option.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected} onClick={() => {
                act({ type: 'useIrresistibleWill', unit: option.unit, target });
                setIrresistibleDraft(undefined);
              }}>{name} · 1 CP</button>)}
            </div>)}
          <button type="button" onClick={() => setIrresistibleDraft(undefined)}>Отмена</button>
        </DecisionPrompt>}
      {!damagePending && stickyOptions.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setStickyDraft({ window: retreatWindow })}>{stickyRule} · 1 CP</button>}
      {!damagePending && objectiveStratagems.map(({ rule, targets }) =>
        <button type="button" key={rule} disabled={!connected} onClick={() => setObjectiveDraft({ rule, window: retreatWindow })}>
          {rule} · {targets[0].payment.label}
        </button>)}
      {!damagePending && objectiveChoice && <DecisionPrompt title={objectiveChoice.rule} detail="Выберите отряд и контролируемую цель.">
        {objectiveChoice.targets.filter(target => !objectiveDraft?.unit || objectiveDraft.unit === target.unit).map(target =>
          <button type="button" key={[target.unit, target.objective, target.payment.discount].join(':')} disabled={!connected} onClick={() => {
            act({ type: 'useObjectiveStratagem', rule: objectiveChoice.rule, unit: target.unit, objective: target.objective, discount: target.payment.discount });
            setObjectiveDraft(undefined);
          }}>{target.name} · {target.marker} · {target.payment.label}</button>)}
        <button type="button" onClick={() => setObjectiveDraft(undefined)}>Отмена</button>
      </DecisionPrompt>}
      {!damagePending && stickyOptions.length > 0 && stickyDraft?.window === retreatWindow &&
        <DecisionPrompt title={stickyRule} detail="Выберите отряд и контролируемую цель.">
          {stickyOptions.filter(target => !stickyDraft.unit || stickyDraft.unit === target.unit).map(target =>
            <button type="button" key={target.unit + ':' + target.objective} disabled={!connected} onClick={() => {
              act({ type: stickyRule === 'Tyrannoformed' ? 'useTyrannoformed' : 'useSynapticMicronodes', unit: target.unit, objective: target.objective });
              setStickyDraft(undefined);
            }}>{target.name} · {target.marker} · 1 CP</button>)}
          <button type="button" onClick={() => setStickyDraft(undefined)}>Отмена</button>
        </DecisionPrompt>}
      {!damagePending && surgeTargets.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setActiveStratagemPicker('Adrenal Surge')}>Adrenal Surge · 2 CP</button>}
      {!damagePending && (['Secure Biomass', 'Synaptic Channelling', 'Override Instincts', 'Assassin Beasts',
        'Swarming Masses', 'Bounding Advance', 'Swarm-guided Salvoes', 'Parasitic Payload', 'Counterpredation',
        'Absolute Sensory Overload', 'Honour Is for Fools', ...attackBoostStratagemNames,
        ...attackDefenceStratagemNames.filter(rule => attackDefenceProfile(room.snapshot.rosterDetachments?.[me], rule)?.proactive)] as const).filter(rule =>
        rosterStratagemTargets(room.snapshot, me, rule, true).some(target =>
          rosterStratagemPayments(room.snapshot, me, [target.unit, ...(target.supportPartners ?? []).map(partner => partner.unit)], rule).length > 0)).map(rule =>
        <button type="button" key={rule} disabled={!connected} onClick={() => setActiveStratagemPicker(rule)}>{rule}</button>)}
      {!damagePending && networkOptions.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setNetworkDraft({ window: retreatWindow })}>Tunnel Network · 1 CP</button>}
      {!damagePending && networkOptions.length > 0 && networkDraft?.window === retreatWindow && !networkExit &&
        <DecisionPrompt title="Tunnel Network" detail="Выберите отряд и другой Tunnel Marker. Затем укажите на карте новую позицию первой модели.">
          <div className="actions">
            {(networkChoice ? [networkChoice] : networkOptions).map(option => <div key={option.unit}>
              <strong>{option.name}</strong>
              {option.exits.map(exit => <button type="button" key={exit.origin + ':' + exit.destination} disabled={!connected}
                onClick={() => setNetworkDraft({ window: retreatWindow, unit: option.unit, origin: exit.origin, destination: exit.destination })}>
                {exit.origin} → {exit.destination} · {exit.marker.position.x.toFixed(1)}″, {exit.marker.position.y.toFixed(1)}″
              </button>)}
            </div>)}
            <button type="button" onClick={() => setNetworkDraft(undefined)}>Отмена</button>
          </div>
        </DecisionPrompt>}
      {networkExit && <div className="actions" role="status">
        <span>Tunnel Network · укажите положение первой модели у {networkExit.destination}</span>
        <button type="button" onClick={() => setNetworkDraft(undefined)}>Отмена</button>
      </div>}
      {!damagePending && swarmsTargets.length > 0 && <button type="button" disabled={!connected}
        onClick={() => setSwarmsDraft({ window: retreatWindow })}>Replenishing Swarms · 1 CP</button>}
      {!damagePending && swarmsTargets.length > 0 && swarmsDraft?.window === retreatWindow &&
        <DecisionPrompt title="Replenishing Swarms" detail="Восстановите до D3+1 ран одной модели или верните до D3+1 моделей с Wounds 1.">
          <div className="actions">
            {swarmsTargets.filter(target => !swarmsDraft.unit || target.unit === swarmsDraft.unit).map(target =>
              <div key={target.unit}>
                <strong>{target.name}</strong>
                {target.heal.map(model => <button key={model.id} type="button" disabled={!connected} onClick={() => {
                  act({ type: 'useReplenishingSwarms', unit: target.unit, heal: model.id });
                  setSwarmsDraft(undefined);
                }}>Восстановить раны · {model.name} ({model.wounds}/{model.maxWounds})</button>)}
                {target.restore.length > 0 && <button type="button" disabled={!connected} onClick={() => {
                  act({ type: 'useReplenishingSwarms', unit: target.unit });
                  setSwarmsDraft(undefined);
                }}>Вернуть модели</button>}
              </div>)}
            <button type="button" onClick={() => setSwarmsDraft(undefined)}>Отмена</button>
          </div>
        </DecisionPrompt>}
      {!damagePending && subterraneanOptions.map(({ rule, targets }) => <div className="actions" key={rule}>
        <button type="button" disabled={!connected}
          onClick={() => setSubterraneanDraft({ window: retreatWindow, rule })}>{rule} · 1 CP</button>
        {subterraneanDraft?.window === retreatWindow && subterraneanDraft?.rule === rule &&
          <DecisionPrompt title={rule} detail={rule === 'Enfilading Emergence'
            ? 'Отряд получает Sustained Hits 1 и Ignores Cover до конца своей фазы боя.'
            : 'Ваши отряды Tyranids в 6″ от этого монстра могут перебросить Charge.'}>
            <div className="actions">
              {targets.map(({ unit, name }) => <button type="button" key={unit} disabled={!connected} onClick={() => {
                act({ type: 'useSubterraneanArrivalStratagem', rule, unit });
                setSubterraneanDraft(undefined);
              }}>{name} · 1 CP</button>)}
              <button type="button" onClick={() => setSubterraneanDraft(undefined)}>Отмена</button>
            </div>
          </DecisionPrompt>}
      </div>)}
      {subterraneanArrivalStratagems.flatMap(rule =>
        [...new Set(own.filter(model => model.position && model.wounds > 0 &&
          subterraneanArrivalEffect(room.snapshot, rule, model.id.split('-').slice(0, 2).join('-'))).map(model => model.unit))]
          .map(name => <span key={rule + name} role="status">{name} · {rule}</span>))}
      <button type="button" aria-pressed={freeEditEnabled} disabled={!online}
        onClick={() => { clearSelection(); setFreeEditEnabled(!freeEditEnabled); }}>Произвольное действие</button>
      {freeEditEnabled && <span role="status">{freeEdit
        ? 'Перетащите свою модель или выберите токен вне поля и нажмите на карту.'
        : 'Ожидание подключения.'}</span>}
      {demolition && !demise && !room.snapshot.floatingDeath?.length && !room.snapshot.floatingDeathDamage &&
        !room.snapshot.deadlyDemiseDamage?.length && demolitionChargeTargets(room.snapshot, demolition).size > 0 && <p role="status">
          {demolition.owner === me ? 'Demolition Charges · выберите цель в меню ' + demolition.name : 'Соперник выбирает цель Demolition Charges'}
        </p>}
      {proximityReady && proximity.hypersensoryPaid === false && proximity.owner === me &&
        <DecisionPrompt title="Hypersensory Scillia" detail="Выберите один отряд Tyranids Infantry или два Vanguard Invader в 8″.">
          {hypersensoryOptions.map(option => <button type="button" key={option.unit} disabled={!connected}
            aria-pressed={hypersensoryUnits.includes(option.unit)} onClick={() => selectHypersensoryUnit(option)}>{option.name}</button>)}
          <button type="button" disabled={!connected || !hypersensoryUnits.length} onClick={() => {
            act({ type: 'useHypersensoryScillia', units: hypersensoryUnits });
            setHypersensoryDraft(undefined);
          }}>Применить · 2 CP</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'useHypersensoryScillia', units: [] })}>Пропустить</button>
        </DecisionPrompt>}
      {proximityReady && !(retainedShotReady && reactiveShot?.shooting) && (proximity.hypersensoryPaid !== false || proximity.owner !== me) &&
        <DecisionPrompt key={firstReaction?.rule === 'Burning Vengeance' || firstReaction?.rule === 'Blazing Ire' ? [firstReaction.rule, firstReaction.disembarking, firstReaction.shooting].join(':') :
          firstReaction?.rule === 'Fury Unleashed' || firstReaction?.rule === 'Fury Unleashed Surge' ? firstReaction.rule : 'proximity-move'}
          title={reactionTitle ?? 'Реакция на действие соперника'} active={connected && proximity.owner === me}
        detail="Выберите отряд, чтобы открыть его меню на карте.">{viewMap => <div role="status">
        {reactionTitle ? proximity.owner === me ? reactionTitle + ' · откройте радиальное меню отряда.' :
          'Соперник выбирает реакцию ' + reactionTitle + '.' :
          proximity.options.some(option => option.reactionRules) ? proximity.owner === me
            ? 'Доступно движение после стрельбы. Откройте радиальное меню отряда.'
            : 'Соперник выбирает реактивное движение после стрельбы.'
            : proximity.owner === me ? 'Доступна реакция на приближение. Откройте радиальное меню отряда.' : 'Соперник выбирает реакцию на приближение.'}
        {proximity.owner === me && proximity.options.map(option => {
          const retainedSource = option.shot && room.snapshot.officersAwaitingDemise?.includes(option.source ?? '')
            ? own.find(member => member.id === option.source && member.position)
            : undefined;
          const model = retainedSource ?? own.find(member => member.id.startsWith(option.unit + '-') && member.position && member.wounds > 0);
          return model && <button key={option.unit} type="button" onClick={() => { viewMap(); selectModel(model.id); }}>
            {model.unit} · {option.rule}
          </button>;
        })}
        {proximity.owner === me && proximity.options.flatMap(option => {
          const goading = synapticGoadingOptions(room.snapshot, me, option.unit);
          if (!goading) return [];
          const name = own.find(model => model.id.startsWith(option.unit + '-'))?.unit ?? option.unit;
          return [...(goading.requiresObjective ? [] : [undefined]), ...goading.objectives].map(objective => <button type="button" disabled={!connected}
            key={option.unit + ':' + objective?.index} onClick={() =>
              act({ type: 'useSynapticGoading', unit: option.unit, objective: objective?.index })}>
            Synaptic Goading · {name} → {objective?.name ?? 'к врагу'} · 1 CP
          </button>);
        })}
        {reactivePassengers.map(unit => {
          const model = own.find(member => member.id.startsWith(unit + '-') && member.wounds > 0 && !member.position);
          const landing = model && reactiveDisembarkOption(room.snapshot, me, model.id);
          return model && landing && <button key={unit} type="button" onClick={() => { viewMap(); selectModel(model.id); }}>
            {model.unit} · {landing.mode === 'rapid' ? 'Rapid Disembark' : 'Tactical Disembark'}
          </button>;
        })}
      </div>}</DecisionPrompt>}
      {fightMovement && <>
        <MapDecision active={connected && (fightMovement.next === me && !room.snapshot.pending && !pileSelecting && !pileStaging)} title={fightMovement.step === 'pileIn' ? 'Сближение · переместите модели или завершите шаг' : 'Консолидация · переместите модели или завершите шаг'} />
        {fightMovement.step === 'pileIn' ? <strong aria-label="Сближение">Pile In</strong> : <h3>Консолидация</h3>}
        <span role="status">Перемещение · {playerLabel(fightMovement.next, me)} · до {pileDistance}″</span>
        {fightMovement.next === me && <button type="button" disabled={!connected || !!room.snapshot.pending || pileStaging || pileSelecting}
          onClick={() => act({ type: 'passFightMovement', step: fightMovement.step })}>Завершить шаг</button>}
      </>}
      {(strategy || showDeploymentCards) &&
        <button type="button" aria-expanded={dock === 'dice'} onClick={() => setDock(dock === 'dice' ? undefined : 'dice')}>Кубики</button>}
      {strategy && <>
        <button type="button" aria-expanded={dock === 'journal'} onClick={() => setDock(dock === 'journal' ? undefined : 'journal')}>Журнал партии</button>
      </>}
      {connected && canPassFight(room.snapshot, me) && <button type="button" onClick={() => act({ type: 'passFight' })}>Пас в бою</button>}
      <TableDrawers key={room.code}>
        {!strategy && <MatchJournal room={room} connected={connected} act={act} />}
        {referenceControls}
        {strategy ? profiles && createPortal(profileControls, profiles) : profileControls}
      </TableDrawers>
      {advancePhase && current && activePostShotEffects(room.snapshot, current.id).some(effect => effect.rule === 'Monofilament Snare') &&
        <span role="status">Monofilament Snare · D6 за каждую модель при перемещении</span>}
      </div>
      {firstDeployment && <div className="actions deployment-toolbar">
        {current?.unit.toLowerCase() === 'aegis defence line' && !deployment?.completed.includes(currentUnit!) &&
          <AegisSectionsEditor key={current.id} model={current} connected={connected} act={act} />}
        {deployingModel?.unit.toLowerCase() === 'convergence of dominion' && <p>Каждая стела должна целиком находиться в 12″ от другой стелы.</p>}
        <button type="button" disabled={!connected || !canDeployGrid} aria-pressed={gridDeployment}
          onClick={() => setGridDeployment(!gridDeployment)}>Расставить отряд сеткой</button>
        <label>Моделей в ряду <input type="number" min="1" max="600" placeholder="Авто" value={rowCount}
          onChange={event => setRowCount(event.target.value)} /></label>
        {!confirmInCard && confirmDeployment}
      </div>}
      {watcher && <DecisionPrompt title="Watcher in the Dark" active={connected && watcher.source.owner === me}><div className="actions deployment-toolbar" role="status">
        <span>Watcher in the Dark · {playerLabel(watcher.source.owner, me)}</span>
        {watcher.allocated && <span>Смертельная рана · {models.find(model => model.id === watcher.allocated)?.name} · {watcher.allocated}</span>}
        {watcher.source.owner === me && <>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveWatcher', use: true })}>Призвать · Feel No Pain 4+</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveWatcher', use: false })}>Пропустить · Watcher in the Dark</button>
        </>}
      </div></DecisionPrompt>}
      {floatingDamage && !watcher ? <DecisionPrompt title={floatingDamage.rule ?? 'Floating Death'} active={connected && floatingRecipients[0]?.owner === me}>
        <div className="actions deployment-toolbar" aria-label={floatingDamage.rule ?? 'Floating Death'}>
        <strong>{floatingDamage.rule ?? 'Floating Death'} · ран к распределению {floatingDamage.wounds}</strong>
        {protectionChoices}
        {floatingRecipients[0]?.owner === me ? floatingRecipients.map(model =>
          <button type="button" key={model.id} disabled={!connected}
            onClick={() => act({ type: 'allocateFloatingDeath', id: model.id })}>
            {model.name} · {model.id}
          </button>) : <span>Другой игрок распределяет раны</span>}
      </div></DecisionPrompt> : floatingMine && <DecisionPrompt title="Floating Death" active={connected && floatingMine.owner === me}>
        <div className="actions deployment-toolbar" aria-label="Floating Death">
        <strong>Floating Death · {floatingMine.name}</strong>
        {floatingMine.owner === me ? [...floatingDeathTargets(room.snapshot, floatingMine)].map(([unit, target]) =>
          <button type="button" key={unit} disabled={!connected}
            onClick={() => act({ type: 'resolveFloatingDeath', mine: floatingMine.id, target: unit })}>
            {target.unit} · {unit}
          </button>) : <span>Владелец мины выбирает цель</span>}
      </div></DecisionPrompt>}
      {drakolitheOption && <DecisionPrompt title="Drakolithe" active={connected && drakolitheOwner === me}><div className="actions deployment-toolbar" role="status">
        {drakolitheOwner === me ? 'Drakolithe · откройте способность в радиальном меню или пропустите' : 'Соперник выбирает, применять ли Drakolithe'}
        {drakolitheOwner === me && <button type="button" disabled={!connected}
          onClick={() => act({ type: 'resolveDrakolithe', unit: drakolitheOption.unit, skip: true })}>Пропустить Drakolithe</button>}
      </div></DecisionPrompt>}
      {escapeHazards && <DecisionPrompt title="Desperate Escape" detail={escapeHazards.source}
        active={connected && escapeHazards.owner === me}><div className="actions deployment-toolbar" aria-label="Desperate Escape">
        <strong>{escapeHazards.owner === me ? 'Desperate Escape · выберите кубы для переброса' :
          'Соперник решает, перебрасывать ли опасные броски Desperate Escape'}</strong>
        {escapeHazards.owner === me && <>
          {escapeHazards.rolls.map((value, index) => <button key={index} type="button" aria-pressed={escapeRerolls.includes(index)}
            aria-label={'Куб ' + (index + 1) + ': ' + value} onClick={() => setEscapeRerolls(previous =>
              previous.includes(index) ? previous.filter(roll => roll !== index) : [...previous, index])}>{value}</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveEscapeHazards', reroll: escapeRerolls })}>
            {escapeRerolls.length ? 'Перебросить выбранные кубы' : 'Оставить результат'}
          </button>
        </>}
      </div></DecisionPrompt>}
      {canUnleashShadowInTheWarp(room.snapshot, me) && <div className="actions deployment-toolbar">
        <button type="button" disabled={!connected} onClick={() => act({ type: 'unleashShadowInTheWarp' })}>Shadow in the Warp</button>
      </div>}
      {own.some(model => canSelectRaiderMode(room.snapshot, me, model.id)) && <div className="deployment-toolbar" role="status">
        <MapDecision active={connected} title={'Raider · выберите режим в меню модели'} />
        Vanguard of the Dark City · выберите режим в радиальном меню Raider.
      </div>}
      {archonChoices.length > 0 && <div className="deployment-toolbar actions" role="status">
        <MapDecision active={connected} title={'Archon’s Will · выберите цель'} />
        <strong>Archon’s Will · выберите цель</strong>
        {archonChoices.flatMap(model => room.snapshot.layout?.objectives.map(({ name }, objective) =>
          <button type="button" key={model.id + ':' + objective} disabled={!connected}
            onClick={() => act({ type: 'selectArchonsWill', id: model.id, objective })}>{model.unit} · {name}</button>) ?? [])}
      </div>}
      <SingularPurpose snapshot={room.snapshot} me={me} connected={connected} act={act} />
      {summonStratagem && !summonMarker && <DecisionPrompt title={summonStratagem} detail="Выберите маркер Cult Ambush, который хотите переместить.">
        {summonOffers.filter(marker => marker.stratagem === summonStratagem).map((marker, index) =>
          <button key={marker.id} type="button" onClick={() => setSummonMarker(marker.id)}>Маркер {index + 1} · 1 CP</button>)}
        <button type="button" onClick={() => act({ type: 'resolveSummonTheCult' })}>Пропустить</button>
      </DecisionPrompt>}
      {!!room.snapshot.summonTheCult?.length && (!summonStratagem || summonMarker) && <div className="actions deployment-toolbar" role="status">
        {summonOffers.length ? summonMarker ? (summonStratagem ?? 'Summon the Cult') + ' · выберите новое место для маркера' :
          'Summon the Cult · откройте меню Acolyte Iconward' : 'Соперник принимает решение о Summon the Cult'}
        {!!summonOffers.length && <button type="button" disabled={!connected}
          onClick={() => { setSummonMarker(undefined); act({ type: 'resolveSummonTheCult' }); }}>Пропустить {summonStratagem ?? 'Summon the Cult'}</button>}
        {summonMarker && error && <span>{error}</span>}
      </div>}
      {vulkanObjective && <div className="actions deployment-toolbar" role="status">
        {vulkanObjective.owner === me ? 'Seeker of the Unfound · выберите маркер в меню Vulkan' : 'Соперник выбирает маркер Seeker of the Unfound'}
        {vulkanObjective.owner === me && <button type="button" disabled={!connected}
          onClick={() => selectModel(vulkanObjective.id)}>Выбрать {vulkanObjective.name}</button>}
      </div>}
      {mortarionNotice && <div role="status">
        {mortarionNotice.rule} · {mortarionNotice.source.owner === me ? 'выберите отряд в меню Mortarion' : 'решение соперника'}
      </div>}
      {room.snapshot.manualAttack && !room.snapshot.pending &&
        (['Additional Armour', 'Thick-skulled Obdurance', 'Deft Manoeuvring', 'Devoted Crew', 'Loyal to the End', 'Slunk from the Underbelly', 'Purity of Suffering'] as const).flatMap(rule =>
          rosterStratagemTargets(room.snapshot, me, rule, true).flatMap(target =>
            rosterStratagemPayments(room.snapshot, me, [target.unit], rule).map(payment =>
              <button key={rule + ':' + target.unit + ':' + (payment.discount ?? '')} type="button" disabled={!connected}
                onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
                {rule} · {target.name} · {payment.label}
              </button>)))}
      {room.snapshot.manualAttack?.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Deft Manoeuvring', unit))
        .map(unit => <div key={'deft:' + unit} role="status">
          Deft Manoeuvring · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: Invulnerable Save 4+ до конца фазы.
        </div>)}
      {room.snapshot.manualAttack?.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Loyal to the End', unit))
        .map(unit => <div key={'loyal:' + unit} role="status">
          Loyal to the End · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: эффект для уничтоженных KILLER моделей до их боя или конца фазы.
        </div>)}
      {room.snapshot.manualAttack && !room.snapshot.manualAttack.melee &&
        room.snapshot.manualAttack.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Slunk from the Underbelly', unit))
          .map(unit => <div key={'slunk:' + unit} role="status">
            Slunk from the Underbelly · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: AP дальних атак ухудшается на 1 до атаки этого отряда.
          </div>)}
      {room.snapshot.manualAttack?.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Purity of Suffering', unit))
        .map(unit => <div key={'purity:' + unit} role="status">
          Purity of Suffering · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: PENITENT модели получают Feel No Pain 4+ до конца фазы.
        </div>)}
      {room.snapshot.manualAttack?.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Devoted Crew', unit))
        .map(unit => <div key={'devoted:' + unit} role="status">
          Devoted Crew · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: Damage −1 (минимум 1) до конца фазы.
        </div>)}
      {room.snapshot.manualAttack?.targets.filter(unit => rosterStratagemActive(room.snapshot, 'Thick-skulled Obdurance', unit) &&
        room.snapshot.rosterStratagemEffects?.['Current armour attacker:' + unit] === room.snapshot.manualAttack!.unit)
        .map(unit => <div key={unit} role="status">
          Thick-skulled Obdurance · {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}: AP атак по цели ухудшается на 1.
        </div>)}
      {!!manualPackmates.length && <div role="status">
        {manualPackmates[0].source.owner === me ? <>
          Kroot Packmates · выберите Krootox Riders в радиальном меню
          {manualPackmates.map(({ unit, source }) => <button key={unit} type="button"
            onClick={() => selectModel(source.id)}>{source.unit} · открыть меню</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveKrootPackmates' })}>Пропустить Kroot Packmates</button>
        </> : 'Соперник принимает решение о Kroot Packmates'}
      </div>}
      {!!room.snapshot.fallBackInterruption?.options.length && !damagePending && <div role="status">
        {room.snapshot.fallBackInterruption.owner === me ? 'Реакция на объявление Fall Back' : 'Соперник реагирует на объявление Fall Back'}
        {room.snapshot.fallBackInterruption.owner === me && room.snapshot.fallBackInterruption.options.filter(option => !isFallBackInterruptionStratagem(option.rule)).map(option =>
          <button key={option.id + ':' + option.rule} type="button" onClick={() => selectModel(option.id)}>{option.rule} · открыть меню</button>)}
      </div>}
      {room.snapshot.fallBackInterruption?.owner === me && !damagePending &&
        room.snapshot.fallBackInterruption.options.flatMap(({ id, rule }) => {
          if (!isFallBackInterruptionStratagem(rule)) return [];
          const source = own.find(model => model.id === id)?.unit ?? id;
          const choose = { type: 'resolveFallBackInterruption', id, rule } as const;
          return <DecisionPrompt key={id + ':' + rule} title={rule} detail="Отступающий отряд проходит тесты Desperate Escape.">
            {fallBackInterruptionStratagemPayments(room.snapshot, me, id, rule).map(payment =>
              <button key={payment.discount ?? 'cp'} type="button" disabled={!connected}
                onClick={() => act({ ...choose, discount: payment.discount })}>{source} · {payment.label}</button>)}
            <button type="button" disabled={!connected} onClick={() => act({ ...choose, skip: true })}>Пропустить</button>
          </DecisionPrompt>;
        })}
      {room.snapshot.fallBackInterruption?.owner === me && !damagePending &&
        room.snapshot.fallBackInterruption.options.some(option => option.rule === 'Soulless Reaper') &&
        <DecisionPrompt title="Soulless Reaper" detail="На 3+ отступающий отряд остаётся неподвижным.">
          {room.snapshot.fallBackInterruption.options.filter(option => option.rule === 'Soulless Reaper').map(option =>
            <button key={option.id} type="button" disabled={!connected}
              onClick={() => act({ type: 'resolveFallBackInterruption', id: option.id })}>Бросить D6</button>)}
        </DecisionPrompt>}
      {selectedShooterName && <p role="status">Выбран для стрельбы · {selectedShooterName}</p>}
      {room.snapshot.fallBackInterruption?.owner === me && !damagePending &&
        room.snapshot.fallBackInterruption.options.filter(option => option.rule === 'Inescapable Judgement (Psychic)').map(option => (
          <DecisionPrompt key={option.id} title={option.rule} detail="Разыграйте способность до перемещения отступающего отряда.">
            <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveFallBackInterruption', id: option.id,
              rule: 'Inescapable Judgement (Psychic)' })}>Бросить D6</button>
            <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveFallBackInterruption', id: option.id,
              rule: 'Inescapable Judgement (Psychic)', skip: true })}>Пропустить</button>
          </DecisionPrompt>
        ))}
      {timedMarkNotices.map(option => <div role="status" key={option.key}>
        {option.rule.rule} · {option.source.unit} · {option.source.owner === me ? 'выберите цель в меню отряда' : 'выбор соперника'}
      </div>)}
      {fightSupportNotices.map(option => <div role="status" key={option.key}>
        {option.rule} · {option.source.unit} · {option.source.owner === me ? 'сделайте выбор в меню отряда' : 'выбор соперника'}
      </div>)}
      {huntedChoices.map(({ model, option }) => model.owner === me && option.label === 'Stalker' ?
        <DecisionPrompt key={model.id} title={'Stalker · ' + model.name}>
          {[...option.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ type: 'selectHuntedUnit', id: model.id, target })}>{name}</button>)}
        </DecisionPrompt> : model.owner === me && !model.position ?
        <details key={model.id}><summary>{option.label} · {model.name}</summary>
          <div className="actions">
            {[...option.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
              onClick={() => act({ type: 'selectHuntedUnit', id: model.id, target })}>{name}</button>)}
            {option.optional && <button type="button" disabled={!connected}
              onClick={() => act({ type: 'selectHuntedUnit', id: model.id })}>Пропустить</button>}
          </div>
        </details> : <p key={model.id} role="status">
          {model.owner === me ? option.label + ' · выберите цель в меню ' + model.name : 'Соперник выбирает цель ' + option.label}
        </p>)}
      {room.snapshot.firstPlayer && canSelectChivalricOath(room.snapshot, me) &&
        <ChivalricOath snapshot={room.snapshot} me={me} connected={connected} act={act} />}
      <ChivalricTarget snapshot={room.snapshot} me={me} connected={connected} act={act} />
      {commanderNotices.map(({ model, option }) => model.owner === me && !model.position ?
        <div key={model.id} className="actions deployment-toolbar" aria-label={option.config.rule + ' · ' + model.name}>
          {option.config.modes.map(mode => <button type="button" key={mode} disabled={!connected}
            onClick={() => act({ type: 'selectCommanderMode', id: model.id, mode })}>{mode}</button>)}
        </div> : <p key={model.id} role="status">
          {model.owner === me ? option.config.rule + ' · выберите режим в меню ' + model.name : 'Сопернику доступен выбор ' + option.config.rule}
        </p>)}
      {treasonOwner && <DecisionPrompt title="Treason of Tzeentch" active={connected && treasonOwner === me}>
        <p role="status">{treasonOwner === me ? 'Сверните окно и выберите цель в меню Magnus the Red на карте.'
          : 'Соперник выбирает цель Treason of Tzeentch'}</p>
      </DecisionPrompt>}
      {smokeOwner === me ? <DecisionPrompt title="Smokescreen" detail="Оппонент ещё не объявил стрельбу. Выбрать дымовую завесу нужно сейчас."
        active={connected}>{viewMap => <>
          {smokeOffers.map(({ members: [model], choices, unit }) => <div className="actions" key={unit}>
            <strong>{model.unit}</strong>
            <span>{smokeThreats.get(unit)?.size ? 'Возможные стрелки по дальности и видимости: ' + [...smokeThreats.get(unit)!].join(' · ') :
              'По текущим позициям подходящих стрелков не видно.'}</span>
            {choices.map((choice, index) => <button type="button" key={index} disabled={!connected}
              onClick={() => act({ type: 'resolveSmokescreen', id: model.id, mode: choice.mode,
                discount: 'discount' in choice ? choice.discount : undefined })}>{choice.label} · {choice.cost} CP</button>)}
            <button type="button" onClick={() => { viewMap(); selectModel(model.id); }}>Показать на карте</button>
          </div>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveSmokescreen' })}>Пропустить · Smokescreen</button>
        </>}</DecisionPrompt> : smokeOwner && <p role="status">Соперник принимает решение о Smokescreen</p>}
      {counter && <DecisionPrompt title={counterTitle} active={connected && counterOwner === me}
        detail="Выберите, какой отряд будет сражаться следующим, или пропустите реакцию."><div className="actions deployment-toolbar">
        <span>{counterOwner === me ? counterTitle + ' · выберите отряд на карте' : 'Соперник принимает решение о ' + counterTitle}</span>
        {counterOwner === me && counter.choices.flatMap(choice => choice.costs.map((cost, index) => <button type="button"
          key={choice.unit + ':' + index} disabled={!connected} onClick={() => act({ type: 'resolveCounteroffensive',
            id: choice.source.id, ability: cost.ability, stratagem: cost.stratagem, discount: cost.discount })}>
          {choice.source.unit} · {cost.stratagem ?? (cost.ability ? 'Destroyer of Futures' : 'Counteroffensive')} · {cost.cost} CP
        </button>))}
        {counterOwner === me && <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCounteroffensive' })}>Пропустить · {counterTitle}</button>}
      </div></DecisionPrompt>}
      {reverberatingSummons && <DecisionPrompt title="Reverberating Summons" active={connected && reverberatingSummons.owner === me}><div className="actions deployment-toolbar" role="status">
        <span>Reverberating Summons · {playerLabel(reverberatingSummons.owner, me)} · {reverberatingSummons.remaining}</span>
        {reverberatingSummons.owner === me && <button type="button" disabled={!connected}
          onClick={() => act({ type: 'resolveReverberatingSummons' })}>Пропустить · Reverberating Summons</button>}
      </div></DecisionPrompt>}
      {barrierOwner && <DecisionPrompt title="Psychic Barrier" active={connected && barrierOwner === me}>
        {barrierOwner !== me ? <p role="status">Соперник принимает решение о Psychic Barrier</p> :
          barrierSources.map(model => {
            const suffix = barrierSources.length > 1 ? ' · ' + model.name + ' · ' + model.id : '';
            return <div key={model.id} className="actions">
              <span>{model.unit}</span>
              <button type="button" disabled={!connected}
                onClick={() => act({ type: 'resolvePsychicBarrier', id: model.id, use: true })}>Psychic Barrier{suffix}</button>
              <button type="button" disabled={!connected}
                onClick={() => act({ type: 'resolvePsychicBarrier', id: model.id, use: false })}>Пропустить · Psychic Barrier{suffix}</button>
            </div>;
          })}
      </DecisionPrompt>}
      {manualDefenders.map(({ unit, model }) => <div key={unit} className="actions deployment-toolbar" role="status">
        <span>{model.unit} · {model.owner === me ? 'защитные способности доступны в меню модели' : 'соперник выбирает защитные способности'}</span>
        {model.owner === me && <button type="button" disabled={!connected} onClick={() => act({ type: 'declineManualDefence', unit })}>
          Пропустить защитные способности · {model.unit}
        </button>}
      </div>)}
      {gazeOwner && <DecisionPrompt title="Transfixing Gaze" active={connected && gazeOwner === me}>
        <p role="status">{gazeOwner === me ? 'Сверните окно и откройте меню Mephiston на карте.'
          : 'Соперник принимает решение о Transfixing Gaze'}</p>
      </DecisionPrompt>}
      {room.snapshot.unleashWrathOwner && <DecisionPrompt title="Unleash Wrath" active={connected && room.snapshot.unleashWrathOwner === me}>
        <p role="status">{room.snapshot.unleashWrathOwner === me ? 'Сверните окно и откройте меню Defiler на карте.'
          : 'Соперник принимает решение о Unleash Wrath'}</p>
      </DecisionPrompt>}
      {room.snapshot.litanyOfDeeds?.[0] && !damagePending && <DecisionPrompt title="Litany of Deeds" active={connected && room.snapshot.litanyOfDeeds[0].owner === me}><div className="actions deployment-toolbar" role="status">
        <strong>Litany of Deeds · {room.snapshot.litanyOfDeeds[0].name} · Miracle Die {room.snapshot.litanyOfDeeds[0].value}</strong>
        {room.snapshot.litanyOfDeeds[0].owner === me ? <>
          <button disabled={!connected} onClick={() => act({ type: 'resolveLitanyOfDeeds', reroll: true })}>Перебросить</button>
          <button disabled={!connected} onClick={() => act({ type: 'resolveLitanyOfDeeds', reroll: false })}>Оставить</button>
        </> : <span>Соперник решает, перебросить ли Miracle Die</span>}
      </div></DecisionPrompt>}
      {callous && <DecisionPrompt title={callous.cause ?? 'Callous Sacrifice'} active={connected && !!callousEligible?.size}>
        {viewMap => <>
          <p>Предстоит снять моделей: {callous.count}. Выберите модель подсвеченного отряда на карте или наведите курсор и нажмите Delete.</p>
          <button type="button" onClick={viewMap}>Показать на карте</button>
        </>}
      </DecisionPrompt>}
      {room.snapshot.daemonicPatronsLoss && <DecisionPrompt title="Daemonic Patrons" active={connected && room.snapshot.daemonicPatronsLoss.startsWith(me + "-")}><div className="actions deployment-toolbar" role="status">
        <strong>Daemonic Patrons · потеря модели</strong>
        {room.snapshot.daemonicPatronsLoss.startsWith(me + '-') ? own.filter(model => model.position && model.wounds > 0 &&
          model.id.startsWith(room.snapshot.daemonicPatronsLoss + '-')).map(model => <button key={model.id} disabled={!connected}
          onClick={() => act({ type: 'resolveDaemonicPatronsLoss', id: model.id })}>{model.name} · {model.id}</button>) :
          <span>Соперник выбирает потерю отряда</span>}
      </div></DecisionPrompt>}
      {explodingDraft && explodingOptions && <div className="actions deployment-toolbar" aria-label="Exploding Horrors">
        <strong>Exploding Horrors · {explodingOptions.targets.get(explodingDraft.target)}</strong>
        {explodingOptions.models.map(model => <label key={model.id}><input type="checkbox" checked={explodingDraft.models.includes(model.id)}
          onChange={event => setExplodingDraft({ ...explodingDraft, models: event.target.checked ?
            [...explodingDraft.models, model.id] : explodingDraft.models.filter(id => id !== model.id) })} />{model.name} · {model.id}</label>)}
        <button disabled={!connected || !explodingDraft.models.length || !explodingOptions.targets.has(explodingDraft.target)} onClick={() => {
          act({ type: 'useExplodingHorrors', ...explodingDraft });
          setExplodingDraft(undefined);
        }}>Бросить D6 за выбранные модели</button>
        <button onClick={() => setExplodingDraft(undefined)}>Закрыть</button>
      </div>}
      {!!relicOptions.length && !relicSelection && <div role="status">
        {relicOptions.some(option => option.source.owner === me) ? 'Выберите Relics of the Matriarchs' : 'Соперник выбирает Relics of the Matriarchs'}
        {relicOptions.filter(option => option.source.owner === me).map(option => <button key={option.source.id} type="button"
          disabled={!connected} onClick={() => setRelicDraft({ id: option.source.id, relics: [] })}>{option.source.name}</button>)}
      </div>}
      {fatedHeroes.map(source => <div key={source.id} className="actions deployment-toolbar" role="status">
        {source.owner === me ? source.name + ' · Fated Hero' : 'Соперник выбирает цель Fated Hero'}
        {source.owner === me && fatedHeroKeywords.map(keyword => <button type="button" key={keyword} disabled={!connected}
          onClick={() => act({ type: 'selectFatedHero', id: source.id, keyword })}>{keyword}</button>)}
      </div>)}
      {frenzyOptions.map(source => <div key={source.id} className="actions deployment-toolbar" role="status">
        {source.owner === me ? source.name + ' · доступна Frenzy' : 'Соперник решает, применять ли Frenzy'}
        {source.owner === me && <>
          <button type="button" disabled={!connected} onClick={() => selectModel(source.id)}>Выбрать {source.name}</button>
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'resolveHelbruteFrenzy', id: source.id, use: false })}>Пропустить Frenzy</button>
        </>}
      </div>)}
      {phaseDefences.filter(({ rule }) => rule.name === 'Tome of True Names').map(({ source, rule }) =>
        <DecisionPrompt key={source.id} title={rule.name} detail={source.name + ' · инвул 2+ до конца фазы. Один раз за бой.'}
          active={connected && source.owner === me}>
          {source.owner === me && <div className="actions">
            <button type="button" disabled={!connected}
              onClick={() => act({ type: 'resolvePhaseDefence', id: source.id, use: true })}>Применить</button>
            <button type="button" disabled={!connected}
              onClick={() => act({ type: 'resolvePhaseDefence', id: source.id, use: false })}>Пропустить</button>
          </div>}
        </DecisionPrompt>)}
      {phaseDefences.filter(({ rule }) => rule.name !== 'Tome of True Names').map(({ source, rule }) => <div key={source.id} className="actions deployment-toolbar" role="status">
        {source.owner === me ? source.name + ' · ' + rule.name : 'Соперник решает, применять ли ' + rule.name}
        {source.owner === me && <>
          <button type="button" disabled={!connected} onClick={() => selectModel(source.id)}>Выбрать {source.name}</button>
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'resolvePhaseDefence', id: source.id, use: false })}>Пропустить {rule.name}</button>
        </>}
      </div>)}
      {lordOfTheStorm.map(({ source }) => <div key={source.id} className="actions deployment-toolbar" role="status">
        {source.owner === me ? 'Lord of the Storm · откройте меню Imotekh' : 'Соперник принимает решение о Lord of the Storm'}
        {source.owner === me && <>
          <button type="button" disabled={!connected} onClick={() => selectModel(source.id)}>Выбрать {source.name}</button>
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'resolveLordOfTheStorm', id: source.id, use: false })}>Пропустить Lord of the Storm</button>
        </>}
      </div>)}
      {ctanDraft && ctanSelection && <div className="actions deployment-toolbar" aria-label="Powers of the C’tan">
        <strong>Powers of the C’tan · до {ctanSelection.limit}</strong>
        {ctanPowers.map(power => <label key={power}><input type="checkbox" checked={ctanDraft.powers.includes(power)}
          disabled={ctanDraft.powers.length >= ctanSelection.limit && !ctanDraft.powers.includes(power)}
          onChange={event => setCtanDraft({ ...ctanDraft, powers: event.target.checked
            ? [...ctanDraft.powers, power] : ctanDraft.powers.filter(value => value !== power) })} />{power}</label>)}
        <button type="button" disabled={!connected} onClick={() => {
          act({ type: 'selectCtanPowers', ...ctanDraft }); setCtanDraft(undefined);
        }}>{ctanDraft.powers.length ? 'Подтвердить' : 'Пропустить'}</button>
      </div>}
      {relicDraft && relicSelection && <div className="actions deployment-toolbar" aria-label="Relics of the Matriarchs">
        <strong>Relics of the Matriarchs · до {relicSelection.limit}</strong>
        {matriarchRelics.map(relic => <label key={relic}><input type="checkbox" checked={relicDraft.relics.includes(relic)}
          disabled={relicDraft.relics.length >= relicSelection.limit && !relicDraft.relics.includes(relic)}
          onChange={event => setRelicDraft({ ...relicDraft, relics: event.target.checked
            ? [...relicDraft.relics, relic] : relicDraft.relics.filter(value => value !== relic) })} />{relic}</label>)}
        <button type="button" disabled={!connected} onClick={() => {
          act({ type: 'selectMatriarchRelics', ...relicDraft }); setRelicDraft(undefined);
        }}>{relicDraft.relics.length ? 'Подтвердить' : 'Пропустить'}</button>
      </div>}
      {lionDraft && lionModeOption(room.snapshot, me, lionDraft.id) && <div className="actions deployment-toolbar" aria-label="Primarch of the First Legion">
        <strong>Primarch of the First Legion · до двух способностей</strong>
        {lionModes.map(mode => <label key={mode}><input type="checkbox" checked={lionDraft.modes.includes(mode)}
          disabled={lionDraft.modes.length >= 2 && !lionDraft.modes.includes(mode)} onChange={event => setLionDraft({ ...lionDraft,
            modes: event.target.checked ? [...lionDraft.modes, mode] : lionDraft.modes.filter(value => value !== mode) })} />{mode}</label>)}
        <button disabled={!connected} onClick={() => { act({ type: 'selectLionModes', ...lionDraft }); setLionDraft(undefined); }}>
          {lionDraft.modes.length ? 'Подтвердить' : 'Пропустить'}</button>
      </div>}
      {counterstrategistOwner && <p role="status">{counterstrategistOwner === me ? 'Counterstrategist · откройте меню Commissar Yarrick'
        : 'Сопернику доступна Counterstrategist'}</p>}
      {counterstrategistDraft && counterstrategist && <div className="actions deployment-toolbar" aria-label="Counterstrategist">
        <label>Враг <select value={counterstrategistDraft.enemy ?? ''} onChange={event =>
          setCounterstrategistDraft({ ...counterstrategistDraft, enemy: event.target.value })}>
          <option value="">Выберите цель</option>
          {[...counterstrategist.foes].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>
        <label>Видимый отряд <select value={counterstrategistDraft.friendly ?? ''} onChange={event =>
          setCounterstrategistDraft({ ...counterstrategistDraft, friendly: event.target.value })}>
          <option value="">Подтвердите видимость</option>
          {[...counterstrategist.friends].map(([id, entry]) => <option value={id} key={id}>{entry.name}</option>)}
        </select></label>
        {(['move', 'shoot', 'charge'] as const).map(mode => <button type="button" key={mode} disabled={!connected || !counterstrategistDraft.enemy ||
          !counterstrategistDraft.friendly || mode === 'move' && !counterstrategist.friends.get(counterstrategistDraft.friendly)?.move ||
          mode === 'charge' && !counterstrategist.friends.get(counterstrategistDraft.friendly)?.charge.has(counterstrategistDraft.enemy)}
          onClick={() => {
            act({ type: 'useCounterstrategist', id: counterstrategistDraft.id, choice: { enemy: counterstrategistDraft.enemy!,
              friendly: counterstrategistDraft.friendly!, visible: true, mode } });
            setCounterstrategistDraft(undefined);
          }}>{mode === 'move' ? 'Подтвердить видимость и двигаться на D6″' : mode === 'shoot' ? 'Подтвердить видимость и стрелять' :
            'Подтвердить видимость и объявить чардж'}</button>)}
      </div>}
      {!room.snapshot.commanderBattleShock && offBoardBattleShock.map(({ model, test }) => <div className="actions" key={test.unit}>
        <strong>{model.unit} · Battle-shock вне поля</strong>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'rollBattleShock', id: model.id })}>
          Бросить {test.dice}D6
        </button>
        <button type="button" onClick={() => setBattleShockDraft({ id: model.id, dice: Array(test.dice).fill(0) })}>
          Боевой шок · внешние кубы
        </button>
        {miracleOptions(room.snapshot, me, model.id).map(die => <button type="button" key={die.id} disabled={!connected}
          onClick={() => act({ type: 'rollBattleShock', id: model.id, miracle: die.id })}>Miracle Die · {die.value}</button>)}
        {braveryActions(model.id).map(option => <button type="button" key={option.key} disabled={!connected}
          onClick={option.run}>{option.label}</button>)}
      </div>)}
      {battleShockDraft && externalBattleShock && <div className="actions" aria-label="Боевой шок по внешним кубам">
        <strong>{externalBattleShock.members[0].unit} · Battle-shock</strong>
        {battleShockDraft.dice.map((die, index) => <label key={index}>D6 №{index + 1}
          <select value={die} onChange={event => {
            const value = Number(event.target.value);
            setBattleShockDraft({ ...battleShockDraft, dice: battleShockDraft.dice.map((current, slot) => slot === index ? value : current) });
          }}>
            <option value={0}>—</option>
            {[1, 2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>)}
        <button type="button" disabled={!connected || battleShockDraft.dice.some(die => !die)} onClick={() => {
          act({ type: 'rollBattleShock', id: battleShockDraft.id, dice: battleShockDraft.dice });
          setBattleShockDraft(undefined);
        }}>Записать бросок</button>
        <button type="button" onClick={() => setBattleShockDraft(undefined)}>Отмена</button>
      </div>}
      {room.snapshot.commanderBattleShock && <DecisionPrompt title="Battle-shock" active={connected && room.snapshot.commanderBattleShock.owner === me}><div className="actions" role="status">
        <span>{room.snapshot.commanderBattleShock.source} · Battle-shock · {room.snapshot.commanderBattleShock.dice.join(' + ')}
          {' · Ld ' + room.snapshot.commanderBattleShock.leadership + '+'}</span>
        {room.snapshot.commanderBattleShock.owner === me && <>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCommanderBattleShock', reroll: true })}>Перебросить Battle-shock</button>
          {miracleOptions(room.snapshot, me, room.snapshot.commanderBattleShock.id).map(die =>
            <button key={die.id} type="button" disabled={!connected}
              onClick={() => act({ type: 'resolveCommanderBattleShock', reroll: true, miracle: die.id })}>Перебросить Battle-shock · Miracle Die {die.value}</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCommanderBattleShock' })}>Принять Battle-shock</button>
        </>}
      </div></DecisionPrompt>}
      {moraleNotices.map(({ owner, rule, name }) => <p key={owner + ':' + rule + ':' + name} role="status">
        {owner === me ? rule + ' · выберите цель в меню ' + name : 'Сопернику доступна ' + rule}
      </p>)}
      {moraleNotices.some(option => option.owner === me && option.recovery) &&
        <button type="button" disabled={!connected} onClick={() => act({ type: 'skipPhaseMoraleRecovery' })}>Пропустить снятие Battle-shock</button>}
      {moveImpact && <DecisionPrompt title={moveImpact.rule} active={connected && moveImpact.owner === me}><div className="deployment-toolbar actions" role="status">
        <strong>{moveImpact.owner === me ? moveImpact.rule + (crossedMove ? ' · выберите пересечённый отряд' : ' · подтвердите видимого противника') :
          'Соперник разыгрывает ' + moveImpact.rule}</strong>
        {moveImpactTargets.flatMap(({ target, name }) => moveImpactPayments.map(payment =>
          <button type="button" key={target + ':' + (payment.discount ?? 'cp')} disabled={!connected}
            onClick={() => act({ type: 'resolveMoveImpact', target, visible: crossedMove ? undefined : true, discount: payment.discount })}>
            {crossedMove ? '' : 'Виден · '}{name} · {target}{payment.label ? ' · ' + payment.label : ''}</button>))}
        {moveImpact.owner === me && moveImpact.rule !== 'Flying Horror' && <button type="button" disabled={!connected}
          onClick={() => act({ type: 'resolveMoveImpact' })}>Пропустить</button>}
      </div></DecisionPrompt>}
      {!damagePending && airRaids.length > 0 && <div className="deployment-toolbar actions" role="status">
        <MapDecision active={connected && (airRaids[0].source.owner === me)} title={'Авиаудар · выберите самолёт и цель на карте'} />
        {airRaids[0].source.owner === me ? 'Авиаудар · выберите самолёт на карте и подтвердите видимую цель' :
          'Соперник выбирает цель авиаудара'}
      </div>}
      {!damagePending && (openingMines || rivalOpeningMines) && <DecisionPrompt title="Мины в начале фазы"
        active={connected && (mineOrdering && mineOrdering.owner === undefined ? room.snapshot.active === me : !!myMineOpening)}>
        <div className="deployment-toolbar actions" role="status">
        {mineOrdering && mineOrdering.owner === undefined ? room.snapshot.active === me ? <>
          <span>Мины в начале фазы · выберите, кто принимает следующее решение</span>
          <button type="button" onClick={() => act({ type: 'orderGroundMineOpening', owner: me })} disabled={!connected}>Сначала мои мины</button>
          <button type="button" onClick={() => act({ type: 'orderGroundMineOpening', owner: rival })} disabled={!connected}>Сначала мины соперника</button>
        </> : 'Соперник выбирает очерёдность мин' : myMineOpening ? <><span>Мина доступна в начале фазы · выберите носителя на карте</span>
          <button type="button" onClick={() => act({ type: 'skipGroundMineOpening' })} disabled={!connected}>Пропустить мины</button></> :
          'Соперник решает, применять ли мину в начале фазы'}
      </div></DecisionPrompt>}
      {!damagePending && openingShooting.length > 0 && <div className="deployment-toolbar actions" role="status">
        <MapDecision active={connected && (openingShooting.some(power => power.source.owner === me))} title={'Начало стрельбы · выберите модель со способностью на карте'} />
        {openingShooting.some(power => power.source.owner === me) && <span>Начало стрельбы · выберите модель со способностью на карте</span>}
        {openingShooting.some(power => power.source.owner !== me) && <span>Соперник разыгрывает способности начала стрельбы</span>}
      </div>}
      {infiltrationNotices.map(({ source }) => <p key={source.id} role="status">{source.owner === me
        ? 'Cult Infiltration · выберите маркер в меню ' + source.name : 'Сопернику доступна Cult Infiltration'}</p>)}
      {mandatoryIngress.map(({ unit, carrier }) => <p key={unit} role="status">
        {carrier.unit} · высадите {models.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit}
      </p>)}
      {infiltrationMarker && <div className="deployment-toolbar actions" role="status">
        <span>Выберите на карте новую позицию маркера в пределах 6″.</span>
        <button type="button" onClick={() => setCultInfiltration(undefined)}>Отменить выбор позиции</button>
      </div>}
      {!damagePending && spiritMark && spiritMarkDraft && <div className="deployment-toolbar actions" aria-label="Spirit Mark">
        <label>Wraith Construct <select value={spiritMarkDraft.friendly ?? ''} onChange={event =>
          setSpiritMarkDraft({ id: spiritMarkDraft.id, friendly: event.target.value || undefined })}>
          <option value="">Выберите союзника</option>
          {[...spiritMark.friends].map(([id, name]) => <option key={id} value={id}>{name} · {id}</option>)}
        </select></label>
        {spiritMarkDraft.friendly && [...spiritMark.enemies].map(([enemy, name]) => <button key={enemy} type="button" disabled={!connected}
          onClick={() => {
            act({ type: 'selectSpiritMark', id: spiritMarkDraft.id, friendly: spiritMarkDraft.friendly!, enemy, visible: true });
            setSpiritMarkDraft(undefined);
          }}>Цель видна · {name} · {enemy}</button>)}
        <button type="button" onClick={() => setSpiritMarkDraft(undefined)}>Закрыть</button>
      </div>}
      {!damagePending && reactiveGuard && guardOrderDraft?.ability !== 'reactiveCommand' &&
        <DecisionPrompt title="Reactive Command" detail={reactiveGuard.name + ' может отдать приказ после прибытия врага.'}>
          <button type="button" disabled={!connected || !guardOrderOptions(room.snapshot, me, reactiveGuard.id, 'reactiveCommand')}
            onClick={() => setGuardOrderDraft({ source: reactiveGuard.id, ability: 'reactiveCommand' })}>Отдать приказ</button>
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'skipReactiveGuardOrder', id: reactiveGuard.id })}>Пропустить</button>
        </DecisionPrompt>}
      {!damagePending && guardOrderDraft && guardOrdersAvailable && <DecisionPrompt
        title={'voxRelay' in guardOrdersAvailable && guardOrdersAvailable.voxRelay ? 'Vox-relay' :
          guardOrderDraft.ability === 'warriorElite' ? 'Warrior Elite' : guardOrderDraft.ability === 'Inspired Command' ||
          guardOrderDraft.ability === 'Over the Top' ||
          guardOrderDraft.ability === 'Snap To It' ? guardOrderDraft.ability :
          guardOrderDraft.ability === 'reactiveCommand' ? 'Reactive Command' : 'Voice of Command'} active={connected}>
        <div className="deployment-toolbar actions" role="region"
          aria-label={guardOrderDraft.ability === 'warriorElite' ? 'Warrior Elite' : 'Voice of Command'}>
        {guardOrderDraft.ability === 'Over the Top' || 'bombast' in guardOrdersAvailable && (guardOrdersAvailable.bombast ||
          guardOrdersAvailable.calmUnderFire || guardOrdersAvailable.targets.some(target => 'exemplary' in target && target.exemplary.length)) ? (() => {
          const overTop = guardOrderDraft.ability === 'Over the Top';
          const order = overTop ? 'Move! Move! Move!' : guardOrderDraft.order;
          const selected = (guardOrderDraft.moreTargets ?? []).flatMap(id =>
            guardOrdersAvailable.targets.filter(target => target.id === id));
          const [first] = selected;
          const bombast = 'bombast' in guardOrdersAvailable && guardOrdersAvailable.bombast;
          const calm = 'calmUnderFire' in guardOrdersAvailable && guardOrdersAvailable.calmUnderFire;
          const canAdd = (target: typeof selected[number]) => {
            if (order === 'On My Signal' && (!('skirmisher' in target) || !target.skirmisher)) return false;
            if (!first || overTop) return true;
            if (bombast) return selected.length < 3 && 'regiment' in first && first.regiment && 'regiment' in target && target.regiment;
            if (calm) return selected.length < 2 && 'squadron' in first && first.squadron && 'squadron' in target && target.squadron;
            return selected.length < 3 && 'exemplary' in first && first.exemplary.some(option => option.id === target.id);
          };
          const replace = guardOrderDraft.additionalReplacements ?? {};
          const requiresReplace = (target: typeof selected[number]) =>
            !!order && target.slots > 1 && target.current.length >= target.slots && !target.current.includes(order);
          return <>
            {!overTop && <label>Приказ <select value={order ?? ''} onChange={event => {
              const selectedOrder = guardOrdersAvailable.orderNames.find(name => name === event.currentTarget.value);
              setGuardOrderDraft({ ...guardOrderDraft, order: selectedOrder, moreTargets: [], additionalReplacements: {} });
            }}>
              <option value="">Выберите приказ</option>
              {guardOrdersAvailable.orderNames.map(name => <option key={name}>{name}</option>)}
            </select></label>}
            {guardOrdersAvailable.targets.map(target => <label key={target.id}>
              <input type="checkbox" checked={selected.includes(target)}
                disabled={selected.includes(target) ? selected.length > 1 && first === target : !canAdd(target)} onChange={event => {
                const checked = event.currentTarget.checked;
                setGuardOrderDraft({ ...guardOrderDraft, moreTargets: checked ? [...(guardOrderDraft.moreTargets ?? []), target.id] :
                  guardOrderDraft.moreTargets?.filter(unit => unit !== target.id) });
              }} />{target.name}
            </label>)}
            {selected.filter(requiresReplace).map(target => <label key={target.id}>{target.name} · заменить
              <select value={replace[target.id] ?? ''} onChange={event => {
                const value = target.current.find(order => order === event.currentTarget.value);
                const choices = { ...replace };
                if (value) choices[target.id] = value;
                else delete choices[target.id];
                setGuardOrderDraft({ ...guardOrderDraft, additionalReplacements: choices });
              }}>
                <option value="">Выберите приказ</option>
                {target.current.map(order => <option key={order}>{order}</option>)}
              </select>
            </label>)}
            <button type="button" disabled={!connected || !order || !selected.length || selected.filter(requiresReplace).some(target => !replace[target.id])}
              onClick={() => {
                if (!order) return;
                const [first, ...rest] = selected;
                act({ type: 'issueGuardOrder', id: guardOrderDraft.source, source: guardOrderDraft.ability, order, target: first.id,
                  replace: replace[first.id], additionalTargets: rest.map(target => target.id),
                  additionalReplacements: Object.fromEntries(rest.flatMap(target => replace[target.id] ? [[target.id, replace[target.id]]] : [])) });
                setGuardOrderDraft(undefined);
              }}>{order ?? 'Отдать приказ'} · выбрано {selected.length}</button>
          </>;
        })() : <>
        <label>Приказ <select value={guardOrderDraft.order ?? ''} onChange={event => {
          const order = guardOrdersAvailable.orderNames.find(name => name === event.target.value);
          setGuardOrderDraft({ source: guardOrderDraft.source, ability: guardOrderDraft.ability, order });
        }}>
          <option value="">Выберите приказ</option>
          {guardOrdersAvailable.orderNames.map(order => <option value={order} key={order}>{order}</option>)}
        </select></label>
        {guardOrderDraft.order && !guardOrderTarget && guardOrdersAvailable.targets.flatMap(target => {
          const order = guardOrderDraft.order!;
          if (order === 'On My Signal' && (!('skirmisher' in target) || !target.skirmisher)) return [];
          const replaced = target.slots > 1 && target.current.length >= target.slots && !target.current.includes(order) ?
            target.current : [undefined];
          return replaced.map(replace => <button type="button" key={target.id + ':' + replace} disabled={!connected}
            onClick={() => {
              if (target.additional.some(entry => entry.slots > 1 && entry.current.length >= entry.slots && !entry.current.includes(order))) {
                setGuardOrderDraft({ ...guardOrderDraft, target: target.id, replace, additionalReplacements: {} });
                return;
              }
              act({ type: 'issueGuardOrder', id: guardOrderDraft.source, target: target.id, order, replace, source: guardOrderDraft.ability });
              setGuardOrderDraft(undefined);
            }}>{target.name}{target.additional.length ? ' · ещё отрядов: ' + target.additional.length : ''}{replace ? ' · заменить ' + replace : ''}</button>);
        })}
        {guardOrderTarget && additionalOrderReplacements.map(target => <label key={target.id}>{target.name} · заменить
          <select value={guardOrderDraft.additionalReplacements?.[target.id] ?? ''} onChange={event => {
            const selected = target.current.find(order => order === event.target.value);
            const additionalReplacements = { ...guardOrderDraft.additionalReplacements };
            if (selected) additionalReplacements[target.id] = selected;
            else delete additionalReplacements[target.id];
            setGuardOrderDraft({ ...guardOrderDraft, additionalReplacements });
          }}>
            <option value="">Выберите приказ</option>
            {target.current.map(order => <option value={order} key={order}>{order}</option>)}
          </select>
        </label>)}
        {guardOrderTarget && guardOrderDraft.order && <button type="button"
          disabled={!connected || additionalOrderReplacements.some(target => !guardOrderDraft.additionalReplacements?.[target.id])}
          onClick={() => {
            act({ type: 'issueGuardOrder', id: guardOrderDraft.source, target: guardOrderTarget.id, order: guardOrderDraft.order!,
              replace: guardOrderDraft.replace, source: guardOrderDraft.ability, additionalReplacements: guardOrderDraft.additionalReplacements });
            setGuardOrderDraft(undefined);
          }}>Отдать приказ · {guardOrderTarget.name}</button>}
        </>}
        <button type="button" onClick={() => setGuardOrderDraft(undefined)}>Отменить</button>
      </div></DecisionPrompt>}
      {!damagePending && room.snapshot.mechanisedOrders?.[0] && <div className="deployment-toolbar actions" role="status">
        {room.snapshot.mechanisedOrders[0].source.startsWith(me + '-') ?
          'Mechanised Spearhead · выдайте приказ из меню Commissar Graves или пропустите' :
          'Соперник решает, выдавать ли приказ Mechanised Spearhead'}
      </div>}
      {!damagePending && tauObserver && !!tauSpots?.targets.size && <DecisionPrompt title="For the Greater Good" active={connected}>
        <div className="actions" role="region" aria-label="For the Greater Good">
          <span>Подтвердите видимую цель Observer</span>
          {[...tauSpots.targets].map(([target, model]) => <button type="button" key={target} disabled={!connected} onClick={() => {
            act({ type: 'markTauSpotted', id: tauObserver, target, visible: true });
            setTauObserver(undefined);
          }}>{model.unit} · {target}</button>)}
          <button type="button" onClick={() => setTauObserver(undefined)}>Отменить</button>
        </div>
      </DecisionPrompt>}
      {cabal && !damagePending && <DecisionPrompt title={cabal.rule} active={connected && cabal.owner === me}><div className="deployment-toolbar actions" role="region" aria-label={cabal.rule}>
        <strong>{cabal.rule} · {cabal.dice.join(' + ')}{cabal.total !== undefined ? ' = ' + cabal.total : ''}</strong>
        {cabal.owner === me && (cabal.focusPending ? <>
          {arcaneFocusPayments(room.snapshot, me).map(payment => <button type="button" disabled={!connected} key={payment.discount ?? 'cp'}
            onClick={() => act({ type: 'resolveArcaneFocus', reroll: true, discount: payment.discount })}>Arcane Focus · перебросить 3D6 · {payment.label}</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveArcaneFocus' })}>Оставить бросок</button>
        </> : cabal.daggerPending ? <>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveWarpmeldDagger', use: true })}>Warpmeld Dagger · D3 смертельных ран</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveWarpmeldDagger', use: false })}>Оставить бросок</button>
        </> : cabal.syphonPending ? <>
          {[...warpSyphonTargets(room.snapshot, me)].map(([target, name]) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ type: 'resolveWarpSyphon', target })}>Warp Syphon · {name} · 1 смертельная рана</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveWarpSyphon' })}>Оставить D6</button>
        </> : cabal.total === undefined ? <>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCabalTest', channel: true })}>Channel the Warp</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveCabalTest', channel: false })}>Принять 2D6</button>
        </> : <>
          {sorcerousInvigorationTargets(room.snapshot, me).map(({ model, bonus }) => <button type="button" key={model.id} disabled={!connected}
            onClick={() => act({ type: 'resolveSorcerousInvigoration', id: model.id })}>
            Sorcerous Invigoration · {model.name} · {model.wounds}/{model.maxWounds} · D3{bonus ? '+' + bonus : ''}
          </button>)}
          {[...cabalRitualTargets(room.snapshot, me)].map(([target, model]) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ type: 'chooseCabalTarget', target, visible: true })}>Виден · {model.unit} · {target}</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseCabalTarget' })}>Завершить без цели</button>
        </>)}
      </div></DecisionPrompt>}
      {snare && !damagePending && !reanimation && !repairBarge && <DecisionPrompt title="Spirit Snare" active={connected && snare.owner === me}><div className="deployment-toolbar actions" role="status">
        <strong>{snare.owner === me ? 'Spirit Snare · выберите Daemon Prince' : 'Соперник выбирает цель Spirit Snare'}</strong>
        {snare.owner === me && snare.targets.map(id => <button type="button" key={id} disabled={!connected}
          onClick={() => act({ type: 'resolveSpiritSnare', id })}>{own.find(model => model.id === id)?.name} · {id}</button>)}
      </div></DecisionPrompt>}
      {!!animus.length && <DecisionPrompt title="Animus Damper" detail="Выберите видимый отряд техники противника.">
        {animus.map(({ id, target, name }) => <button type="button" key={id + ':' + target} disabled={!connected}
          onClick={() => act({ type: 'resolveAnimusDamper', id, target })}>{name} · {target}</button>)}
      </DecisionPrompt>}
      {!!worthyFoes.size && <DecisionPrompt title="Worthy Foes" detail="Выберите вражеский отряд до завершения командной фазы.">
        {[...worthyFoes].map(([target, name]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectWorthyFoe', target })}>{name} · {target}</button>)}
      </DecisionPrompt>}
      {!!dreadfulFoes.size && <DecisionPrompt title="Assemblage of Might" detail="Выберите цель для бонуса к пробитию у ваших персонажей.">
        {[...dreadfulFoes].map(([target, name]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectDreadfulFoe', target })}>{name} · {target}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectDreadfulFoe' })}>Пропустить</button>
      </DecisionPrompt>}
      {haloOptions && <DecisionPrompt title="Noospheric Transference" detail={'Выберите отряды для HALO OVERRIDE · ' + selectedHaloTargets.length + '/' + haloOptions.limit}>
        {[...haloOptions.targets].map(([id, name]) => <button type="button" key={id}
          aria-pressed={selectedHaloTargets.includes(id)} disabled={!connected || selectedHaloTargets.length >= haloOptions.limit && !selectedHaloTargets.includes(id)}
          onClick={() => setHaloTargets(selectedHaloTargets.includes(id) ? selectedHaloTargets.filter(target => target !== id) : [...selectedHaloTargets, id])}>
          {name} · {id}
        </button>)}
        <label>Режим <select value={haloMode} onChange={event => {
          const mode = haloOverrideModes.find(option => option === event.target.value);
          if (mode) setHaloMode(mode);
        }}>{haloOverrideModes.map(mode => <option key={mode}>{mode}</option>)}</select></label>
        <button type="button" disabled={!connected || !selectedHaloTargets.length}
          onClick={() => act({ type: 'selectHaloOverride', mode: haloMode, targets: selectedHaloTargets })}>Подтвердить HALO OVERRIDE</button>
      </DecisionPrompt>}
      {canticOptions && <DecisionPrompt title="Cantic Thrallnet" detail="Обе императивы будут действовать на выбранный отряд до следующего раунда.">
        {[...canticOptions.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectCanticThrallnet', target })}>{name} · {target}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectCanticThrallnet' })}>Пропустить</button>
      </DecisionPrompt>}
      {benedictionRequired && <DecisionPrompt title="Benedictions of the Omnissiah" detail="Выберите благословение для Cult Mechanicus до конца партии.">
        {omnissiahBenedictions.map(mode => <button type="button" key={mode} disabled={!connected}
          onClick={() => act({ type: 'selectOmnissiahBenediction', mode })}>{mode}</button>)}
      </DecisionPrompt>}
      {!!acquisitionTargets.length && <DecisionPrompt title="Acquisition at any Cost" detail="Выберите цель миссии до начала следующей командной фазы.">
        {acquisitionTargets.map((objective, index) => <button type="button" key={index} disabled={!connected}
          onClick={() => act({ type: 'selectAcquisitionObjective', index })}>{objective.name}</button>)}
      </DecisionPrompt>}
      {!!vowedTargets.length && <DecisionPrompt title="Vowed Target">
        {vowedTargets.map((objective, index) => <button type="button" key={index} disabled={!connected}
          onClick={() => act({ type: 'selectVowedObjective', index })}>{objective.name}</button>)}
      </DecisionPrompt>}
      {canSelectTemplarVow(room.snapshot, me) && <DecisionPrompt title="Templar Vows" priority={2}>
        {templarVows.map(vow => <button type="button" key={vow} disabled={!connected}
          onClick={() => act({ type: 'selectTemplarVow', vow })}>{vow}</button>)}
      </DecisionPrompt>}
      {!!manualAdept.length && <DecisionPrompt title="Adept of the Omnissiah">
        {manualAdept.map(({ target, unit }) => <button type="button" key={unit} disabled={!connected}
          onClick={() => act({ type: 'resolveManualAdeptOmnissiah', target: unit })}>{target.unit} · Feel No Pain 5+</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveManualAdeptOmnissiah' })}>Пропустить</button>
      </DecisionPrompt>}
      {selectedShooter && pathOfTheWarriorOption(room.snapshot, me, selectedShooter) &&
        <DecisionPrompt title="Path of the Warrior" detail={selectedShooterName}>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'selectPathOfTheWarrior', id: selectedShooter, mode: 'hit' })}>Переброс Hit 1</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'selectPathOfTheWarrior', id: selectedShooter, mode: 'wound' })}>Переброс Wound 1</button>
        </DecisionPrompt>}
      {!!reprisalChoices.length && <DecisionPrompt title="Lethal Reprisal" detail="Выберите отряд Ynnari, который получает Fights First.">
        {reprisalChoices.map(([target, model]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectLethalReprisal', target })}>{model.unit} · {target}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectLethalReprisal' })}>Пропустить</button>
      </DecisionPrompt>}
      {tauSupport && <DecisionPrompt title={tauSupport.rule} detail={tauSupport.source.name}>
        {tauSupport.objectives.map((objective, index) => <button type="button" key={index} disabled={!connected}
          onClick={() => act({ type: 'selectTauSupport', id: tauSupport.source.id, rule: tauSupport.rule, objective: index })}>
          {objective.name}</button>)}
        {[...tauSupport.targets].map(([target, model]) => <button type="button" key={target} disabled={!connected}
          aria-pressed={tauSupportTargets.includes(target)} onClick={() => {
            if (tauSupport.rule === 'Admired Leader') act({ type: 'selectTauSupport', id: tauSupport.source.id, rule: tauSupport.rule, targets: [target] });
            else setTauSupportTargets(current => current.includes(target) ? current.filter(unit => unit !== target) : [...current.slice(-1), target]);
          }}>{model.unit} · {target}</button>)}
        {tauSupport.rule === 'Strike Swiftly' && <button type="button" disabled={!connected}
          onClick={() => {
            act({ type: 'selectTauSupport', id: tauSupport.source.id, rule: tauSupport.rule,
              targets: tauSupportTargets.filter(unit => tauSupport.targets.has(unit)) });
            setTauSupportTargets([]);
          }}>Подтвердить</button>}
        {tauSupport.rule !== 'Strategic Conqueror' && <button type="button" disabled={!connected}
          onClick={() => {
            act({ type: 'selectTauSupport', id: tauSupport.source.id, rule: tauSupport.rule });
            setTauSupportTargets([]);
          }}>Пропустить</button>}
      </DecisionPrompt>}
      {!!archraiderChoices.length && <DecisionPrompt title="Archraider" detail="Выберите персонажа, который получает Lord of Deceit.">
        {archraiderChoices.map(model => <button type="button" key={model.id} disabled={!connected}
          onClick={() => act({ type: 'selectArchraider', id: model.id })}>{model.name} · {model.unit}</button>)}
      </DecisionPrompt>}
      {lucidEye && <DecisionPrompt title="Lucid Eye" detail="Увеличьте или уменьшите на 1 один куб Fate.">
        {room.snapshot.fateDice?.[me]?.flatMap((value, die) => ([-1, 1] as const).flatMap(change =>
          value + change < 1 || value + change > 6 ? [] : [
            <button type="button" key={die + ':' + change} disabled={!connected}
              onClick={() => act({ type: 'useLucidEye', id: lucidEye.id, die, change })}>{value} → {value + change}</button>,
          ]))}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'useLucidEye', id: lucidEye.id })}>Пропустить</button>
      </DecisionPrompt>}
      {spiritGuide && <DecisionPrompt title={spiritGuide.guide} detail="Выберите Wraith Construct в 12″ от Spiritseer.">
        {[...spiritGuide.targets].map(([target, model]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectSpiritConclaveGuide', id: spiritGuide.source.id, guide: spiritGuide.guide, target })}>
          {model.unit} · {target}</button>)}
        <button type="button" disabled={!connected}
          onClick={() => act({ type: 'selectSpiritConclaveGuide', id: spiritGuide.source.id, guide: spiritGuide.guide })}>Пропустить</button>
      </DecisionPrompt>}
      {guiding && <DecisionPrompt title="Guiding Presence" detail="Выберите видимую технику Aeldari в 6″ для +1 к попаданию при стрельбе.">
        {[...guiding.targets].map(([target, model]) => <button type="button" key={target} disabled={!connected}
          onClick={() => act({ type: 'selectGuidingPresence', id: guiding.source.id, target })}>{model.unit} · {target}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectGuidingPresence', id: guiding.source.id })}>Пропустить</button>
      </DecisionPrompt>}
      {!!contracts.length && <DecisionPrompt title="Murderous Agenda" detail="Выберите контракт и вражеский отряд.">
        {contracts.map(({ mode, target, name }) => <button type="button" key={mode + target} disabled={!connected}
          onClick={() => act({ type: 'selectMurderousAgenda', mode, target })}>{mode} · {name} · {target}</button>)}
      </DecisionPrompt>}
      {contractArchon && dismissedContract !== contractWindow && <DecisionPrompt title="Enemies Without Number"
        detail={contractArchon.model.name + ' · выберите новый контракт.'}>
        {replacementContracts.flatMap(({ mode, target, name }) => contractArchon.payments.map(payment => <button type="button"
          key={[mode, target, payment.discount].join(':')} disabled={!connected}
          onClick={() => act({ type: 'selectMurderousAgenda', mode, target, replacement: true, discount: payment.discount })}>
          {mode} · {name} · {payment.label}</button>))}
        <button type="button" onClick={() => dismissContract(contractWindow)}>Пропустить</button>
      </DecisionPrompt>}
      {leechbite && <DecisionPrompt title="Leechbite Plate" detail={leechbite.name + ' · восстановить все раны за 1 Pain token?'}>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveLeechbitePlate', id: leechbite.id, use: true })}>Восстановить</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveLeechbitePlate', id: leechbite.id, use: false })}>Пропустить</button>
      </DecisionPrompt>}
      {fulcrum && <DecisionPrompt title="Sadistic Fulcrum" detail="Выберите транспорт для перебросов попаданий до конца фазы.">
        {fulcrum.map(target => <button type="button" key={target.id} disabled={!connected}
          onClick={() => act({ type: 'selectSadisticFulcrum', target: target.id })}>{target.unit} · {target.id}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectSadisticFulcrum' })}>Пропустить</button>
      </DecisionPrompt>}
      {drugs && <DecisionPrompt title="Combat Drugs" detail="Выберите одну дозу из оставшихся или бросьте 2D6.">
        {drugs.map(mode => <button type="button" key={mode} disabled={!connected}
          onClick={() => act({ type: 'selectCombatDrugs', mode })}>{mode}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectCombatDrugs', mode: 'random' })}>Бросить 2D6</button>
      </DecisionPrompt>}
      {cunning && <DecisionPrompt title="Labyrinthine Cunning" detail="Обменяйте Pain token на 1 CP или получите 1 CP на броске 4+.">
        <button type="button" disabled={!connected || !cunning.canPay} onClick={() => act({ type: 'resolveLabyrinthineCunning', mode: 'pain' })}>Потратить Pain token</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveLabyrinthineCunning', mode: 'roll' })}>Бросить D6</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveLabyrinthineCunning', mode: 'skip' })}>Пропустить</button>
      </DecisionPrompt>}
      {conductor && <DecisionPrompt title="Conductor of Torment" detail={conductor.gain
        ? 'Получить 1 Pain token и передать лидерство Drukhari?' : 'Потратить 1 Pain token и передать лидерство Harlequins?'}>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveConductorOfTorment', use: true })}>Применить</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveConductorOfTorment', use: false })}>Пропустить</button>
      </DecisionPrompt>}
      {bombardment && <DecisionPrompt title="Rad-Bombardment" detail="Отметьте отряды, которые укрываются. Остальные выдержат обстрел на позиции.">
        {[...bombardment.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
          aria-pressed={bombardmentCover.includes(target)}
          onClick={() => setBombardmentCover(current => current.includes(target) ? current.filter(unit => unit !== target) : [...current, target])}>
          {name} · {bombardmentCover.includes(target) ? 'Укрыться' : 'Остаться на позиции'}
        </button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveRadBombardment',
          cover: bombardmentCover.filter(unit => bombardment.targets.has(unit)) })}>Подтвердить выбор</button>
      </DecisionPrompt>}
      {!!psionicOptions.length && dismissedPsionicPhase !== psionicPhase && <DecisionPrompt title="Psionic Parasitism" detail="Выберите отряд культистов, который получит D3+1 смертельных ран, и модель тиранидов для лечения.">
        {psionicOptions.map(({ source, sacrifices, recipients }) => <div key={source.id}>
          <strong>{source.unit}</strong>
          {sacrifices.map(model => <button type="button" key={model.id} aria-pressed={psionicChoice?.sacrifice === model.id && psionicChoice.source === source.id}
            disabled={!connected} onClick={() => setPsionicChoice({ source: source.id, sacrifice: model.id })}>{model.unit} · жертва</button>)}
          {psionicChoice?.source === source.id && psionicChoice.sacrifice && recipients.map(model => <button type="button" key={model.id}
            disabled={!connected} onClick={() => {
              if (!psionicChoice.sacrifice) return;
              act({ type: 'usePsionicParasitism', id: source.id, sacrifice: psionicChoice.sacrifice, recipient: model.id });
              setPsionicChoice(undefined);
            }}>{model.name} · {model.wounds}/{model.maxWounds}</button>)}
        </div>)}
        <button type="button" onClick={() => { setDismissedPsionicPhase(psionicPhase); setPsionicChoice(undefined); }}>Пропустить</button>
      </DecisionPrompt>}
      {tactician?.owner === me && <DecisionPrompt title="Accomplished Tactician" detail="Выберите отряд, по которому попали, и транспорт рядом с ним.">
        {tacticianChoices.map(({ source, unit, target, carrier }) => <button key={source.id + ':' + unit + ':' + carrier.id}
          type="button" disabled={!connected} onClick={() => act({ type: 'resolveAccomplishedTactician', id: source.id, unit, transport: carrier.id })}>
          {target.unit} → {carrier.unit} · {source.name}
        </button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAccomplishedTactician' })}>Пропустить</button>
      </DecisionPrompt>}
      {decoys && <DecisionPrompt title="Decoy Targets" detail="Выберите свою модель пехоты. Ассасин займёт ближайшую допустимую позицию, выбранная модель будет уничтожена.">
        {decoys.targets.map(model => <button key={model.id} type="button" disabled={!connected} onClick={() => {
          act({ type: 'useDecoyTargets', id: decoys.source.id, target: model.id });
          setDecoyWindow(undefined);
        }}>{model.unit} · {model.name} · {model.id}</button>)}
        <button type="button" onClick={() => setDecoyWindow(undefined)}>Отмена</button>
      </DecisionPrompt>}
      {agentsPriority && <DecisionPrompt title="At All Costs" detail="Отметьте вражеский отряд для +1 к Hit или выберите цель для защиты и контроля.">
        {[...agentsPriority.targets].map(([target, name]) => <button key={target} type="button" disabled={!connected}
          onClick={() => act({ type: 'chooseAgentsPriority', target })}>Eliminate At All Costs · {name}</button>)}
        {agentsPriority.objectives.map((objective, index) => <button key={index} type="button" disabled={!connected}
          onClick={() => act({ type: 'chooseAgentsPriority', objective: index })}>Acquire At All Costs · {objective.name}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseAgentsPriority' })}>Пропустить</button>
      </DecisionPrompt>}
      {!!huronMotivation.length && <DecisionPrompt title="Tyrannical Motivation">
        {huronMotivation.map(mode => <button key={mode} type="button" disabled={!connected}
          onClick={() => act({ type: 'chooseHuronMotivation', mode })}>{mode}</button>)}
      </DecisionPrompt>}
      {doctrineChoice && <DecisionPrompt title={'Twisted Doctrine · ' + doctrineChoice.unit}>
        <button type="button" disabled={!connected}
          onClick={() => act({ type: 'useTwistedDoctrine', id: doctrineChoice.id, mode: 'advance' })}>Advance и Charge</button>
        <button type="button" disabled={!connected}
          onClick={() => act({ type: 'useTwistedDoctrine', id: doctrineChoice.id, mode: 'retreat' })}>Fall Back, Shoot и Charge</button>
      </DecisionPrompt>}
      {deceivers.map(option => <DecisionPrompt key={option.source.id + option.rule} title={`${option.rule} · ${option.source.name}`}>
        {option.targets.map(target => <button key={target.id} type="button" disabled={!connected}
          onClick={() => act({ type: 'useCsmEnhancement', id: option.source.id, rule: option.rule, target: target.id })}>
          {target.unit} · {target.name} ({target.id})
        </button>)}
      </DecisionPrompt>)}
      {chaosMark && <DecisionPrompt title={chaosMark.rule} detail="Выберите вражеский отряд для перебросов Hit до начала следующего хода.">
        {[...chaosMark.targets].map(([unit, name]) => <button key={unit} type="button" disabled={!connected}
          onClick={() => act({ type: 'chooseChaosMarkedEnemy', unit })}>{name} · {unit}</button>)}
      </DecisionPrompt>}
      {bileAugmentations && <DecisionPrompt title="Experimental Augmentations" detail="Выберите один эффект или бросьте два D6. Одинаковые эффекты не складываются.">
        {bileAugmentations.reroll && bileAugmentations.dice ? <>
          <strong>D6 {bileAugmentations.dice.join(' и ')}</strong>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'rerollBileAugmentations', indices: [0] })}>Перебросить первый</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'rerollBileAugmentations', indices: [1] })}>Перебросить второй</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'rerollBileAugmentations', indices: [0, 1] })}>Перебросить оба</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'rerollBileAugmentations', indices: [] })}>Сохранить броски</button>
        </> : <>
          {bileAugmentationNames.map(mode => <button key={mode} type="button" disabled={!connected}
            onClick={() => act({ type: 'chooseBileAugmentations', mode })}>{mode}</button>)}
          <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseBileAugmentations', mode: 'random' })}>Бросить два D6</button>
        </>}
      </DecisionPrompt>}
      {delayedMutation && <DecisionPrompt title="Delayed Mutations" active={connected && delayedMutation.owner === me}
        detail="Выберите дополнительную аугментацию до начала вашего следующего хода.">
        {bileAugmentationNames.map(mode => <button key={mode} type="button" disabled={!connected}
          onClick={() => act({ type: 'selectDelayedMutation', mode })}>{mode}</button>)}
      </DecisionPrompt>}
      {!!sigilOptions.length && <DecisionPrompt title="Sigil of Exigence" priority={5}
        detail="Переставьте весь отряд на карту дальше 8″ от противника или пропустите реакцию.">
        {viewMap => sigilOptions.map(({ source }) => <div key={source.id}>
          <button type="button" disabled={!connected} onClick={() => {
            setSigilDraft(source.id);
            selectModel(source.id);
            setArriving({});
            viewMap();
          }}>Переставить · {source.unit}</button>
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'resolveSigilOfExigence', id: source.id })}>Пропустить · {source.unit}</button>
        </div>)}
      </DecisionPrompt>}
      {!!machineLordChoices.length && <DecisionPrompt title="Lord of Machines" detail="Выберите видимую технику противника в 12″ для проверки Leadership.">
        {machineLordChoices.map(option => <div key={option.key}>
          <strong>{option.source.unit}</strong>
          {[...option.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ type: 'markForTimedEffect', id: option.source.id, rule: 'Lord of Machines', target, visible: true })}>{name} · {target}</button>)}
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'markForTimedEffect', id: option.source.id, rule: 'Lord of Machines' })}>Пропустить</button>
        </div>)}
      </DecisionPrompt>}
      {guardEnhancementChoices.slice(0, 1).map(option => {
        const blight = practiceBlightBombardmentOffer(room.snapshot, option, practiceMode);
        return <DecisionPrompt key={option.key} title={option.rule.rule} detail={option.source.unit}>
          {[...(blight?.targets ?? option.targets)].map(([target, name]) => <button type="button" key={target} disabled={!connected}
            onClick={() => act(blight ? blight.command(target) : { type: 'markForTimedEffect', id: option.source.id, rule: option.rule.rule, target,
              visible: 'visible' in option.rule ? true : undefined })}>{name}{['Integrated Tactics', 'Spotter'].includes(option.rule.rule) && ' · ' + target}</button>)}
          {(!blight || blight.targetless) && <button type="button" disabled={!connected}
            onClick={() => act(blight ? blight.command() : { type: 'markForTimedEffect', id: option.source.id, rule: option.rule.rule })}>{blight ? blight.targetlessLabel : 'Пропустить'}</button>}
        </DecisionPrompt>;
      })}
      {bondsmanDraft && bondsmanChoice && <DecisionPrompt title={bondsmanChoice.rule}
        detail={'До ' + bondsmanChoice.max + ' Armiger в ' + bondsmanChoice.range + '″'}>
        {bondsmanChoice.targets.map(target => <label key={target.id}>
          <input type="checkbox" checked={bondsmanDraft.targets.includes(target.id)}
            disabled={bondsmanDraft.targets.length >= bondsmanChoice.max && !bondsmanDraft.targets.includes(target.id)}
            onChange={event => setBondsmanDraft({ ...bondsmanDraft, targets: event.currentTarget.checked ?
              [...bondsmanDraft.targets, target.id] : bondsmanDraft.targets.filter(id => id !== target.id) })} />
          {target.unit} · {target.id}
        </label>)}
        <button type="button" disabled={!connected || !bondsmanDraft.targets.length} onClick={() => {
          const [target, ...additionalTargets] = bondsmanDraft.targets;
          act({ type: 'assignBondsman', id: bondsmanDraft.source, target, additionalTargets });
          setBondsmanDraft(undefined);
        }}>Применить</button>
        <button type="button" onClick={() => setBondsmanDraft(undefined)}>Отмена</button>
      </DecisionPrompt>}
      {brandfastChoice && <DecisionPrompt title={brandfastChoice.rule} detail={brandfastChoice.source.unit}>
        {Array.from({ length: brandfastChoice.max ?? 1 }, (_, index) => brandfastChoice.max ? index + 1 : brandfastChoice.cost)
          .map(amount => <button type="button" key={amount} disabled={!connected} onClick={() =>
            act({ type: 'useVotannYieldRule', id: brandfastChoice.source.id, rule: brandfastChoice.rule,
              amount: brandfastChoice.max ? amount : undefined })}>{amount ? 'Потратить ' + amount + ' YP' : 'Применить'}</button>)}
        <button type="button" disabled={!connected} onClick={() =>
          act({ type: 'useVotannYieldRule', id: brandfastChoice.source.id, rule: brandfastChoice.rule, skip: true })}>Пропустить</button>
      </DecisionPrompt>}
      {votannDeployment && <DecisionPrompt title={votannDeployment.rule} detail={votannDeployment.source.unit}>
        {[...votannDeployment.targets].map(([id, choice]) => votannDeployment.rule === 'Nomad Strategist' ? <label key={id}>
          <input type="checkbox" checked={votannSelected.includes(id)}
            disabled={!votannSelected.includes(id) && votannSelected.length >= votannDeployment.max}
            onChange={event => setVotannDeploymentDraft({ key: votannDeployment.key, selected: event.currentTarget.checked ?
              [...votannSelected, id] : votannSelected.filter(target => target !== id) })} />{choice.name}
        </label> : <div key={id}>{Array.from({ length: choice.available }, (_, index) => <button type="button" key={index}
          disabled={!connected} onClick={() => act({ type: 'useVotannDeploymentRule', id: votannDeployment.source.id,
            rule: votannDeployment.rule, targets: [id], amount: index * 2 })}>
          {choice.name}{votannDeployment.rule === 'Dêlvewerke Navigator' ? ' · ' + (index + 1) + ' моделей / ' + index * 2 + ' YP' : ''}
        </button>)}</div>)}
        {votannDeployment.rule === 'Nomad Strategist' && <button type="button" disabled={!connected || !votannSelected.length}
          onClick={() => {
            act({ type: 'useVotannDeploymentRule', id: votannDeployment.source.id, rule: votannDeployment.rule,
              targets: votannSelected, amount: 2 * (votannSelected.length - 1) });
            setVotannDeploymentDraft(undefined);
          }}>Убрать в Strategic Reserves</button>}
        <button type="button" onClick={() => skipVotannDeployment([...skippedVotannDeployment,
          movementPhaseKey(room.snapshot) + ':' + votannDeployment.key])}>Пропустить</button>
      </DecisionPrompt>}
      {synergistic.length > 0 && <DecisionPrompt title="Synergistic Empowerment"
        detail="Выберите дружественную модель, которая получит CRYPTEK до конца фазы стрельбы.">
        {synergistic.flatMap(({ unit, source, targets, payments }) => targets.flatMap(target => payments.map(payment =>
          <button type="button" key={[unit, target.id, payment.discount].join(':')} disabled={!connected}
            onClick={() => act({ type: 'useSynergisticEmpowerment', unit, target: target.id, discount: payment.discount })}>
            {source.name} → {target.name} · {payment.label}
          </button>)))}
        <button type="button" onClick={() => dismissEmpowerment(empowermentPhase)}>Пропустить</button>
      </DecisionPrompt>}
      {plagueMiasma && <DecisionPrompt title={plagueMiasma.rule} detail="Выберите вражеский отряд для проверки Battle-shock.">
        {plagueMiasma.payments.map(({ unit, name, payment }) => <button type="button" key={unit + ':' + (payment.discount ?? 'cp')}
          disabled={!connected} onClick={() => act({ type: 'resolvePlagueMiasma', unit, pay: true, discount: payment.discount })}>
          Plague of Woes · {name} · {payment.label}
        </button>)}
        {plagueMiasma.targets.map(({ unit, name }) => <button type="button" key={unit} disabled={!connected}
          onClick={() => act({ type: 'resolvePlagueMiasma', unit })}>{name}</button>)}
      </DecisionPrompt>}
      {miasmic && <DecisionPrompt title="Miasmic Bombardment" detail={'До ' + miasmic.limit + ' вражеских отрядов'}>
        {[...miasmic.targets].map(([id, name]) => <label key={id}>
          <input type="checkbox" checked={miasmicUnits.includes(id)} disabled={!miasmicUnits.includes(id) && miasmicUnits.length >= miasmic.limit}
            onChange={event => setMiasmicDraft({ round: room.snapshot.round, units: event.target.checked ? [...miasmicUnits, id] : miasmicUnits.filter(unit => unit !== id) })} />
          {name}</label>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'selectMiasmicTargets', targets: miasmicUnits })}>
          {miasmicUnits.length ? 'Применить' : 'Пропустить'}</button>
      </DecisionPrompt>}
      {deathGuardPlagueChoice(room.snapshot, me) === 'Manifold Maladies' && <DecisionPrompt title="Manifold Maladies">
        {nurglePlagues.map(plague => <button type="button" key={plague} disabled={!connected}
          onClick={() => act({ type: 'chooseDeathGuardPlague', rule: 'Manifold Maladies', plague })}>{plague}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseDeathGuardPlague', rule: 'Manifold Maladies' })}>Оставить текущую</button>
      </DecisionPrompt>}
      {models.flatMap(model => {
        const rule = model.owner === me ? deathGuardPlagueChoice(room.snapshot, me, model.id) : undefined;
        if (rule === 'Host of the Hybridised Pox' || rule === 'Final Ingredient') return [{ model, rule }] as const;
        return [];
      }).slice(0, 1).map(({ model, rule }) => <DecisionPrompt key={model.id} title={rule} detail={model.unit}>
        {nurglePlagues.map(plague => <button type="button" key={plague} disabled={!connected}
          onClick={() => act({ type: 'chooseDeathGuardPlague', id: model.id, rule, plague })}>{plague}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseDeathGuardPlague', id: model.id, rule })}>Пропустить</button>
      </DecisionPrompt>)}
      {models.flatMap(model => {
        const options = model.owner === me ? maleficSurgeOptions(room.snapshot, me, model.id).filter(mode =>
          mode === 'keep' || mode === 'reroll' || mode === 'decline' || mode.startsWith('Fortitude')) : [];
        return options.length ? [{ model, options }] : [];
      }).slice(0, 1).map(({ model, options }) => <DecisionPrompt key={model.id} title={options.includes('reroll') ? 'Blasphemous Engine' : 'Unnatural Fortitude'}
        detail={model.unit}>
        {options.map(mode => <button type="button" key={mode} disabled={!connected}
          onClick={() => act({ type: 'advanceMaleficSurge', id: model.id, mode })}>
          {mode === 'keep' ? 'Оставить бросок' : mode === 'reroll' ? 'Перебросить Leadership' : mode === 'decline' ? 'Пропустить' : mode}
        </button>)}
      </DecisionPrompt>)}
      {models.flatMap(model => {
        const aspect = model.owner === me ? dreadAspectOptions(room.snapshot, me, model.id) : undefined;
        return aspect ? [{ model, aspect }] : [];
      }).slice(0, 1).map(({ model, aspect }) => <DecisionPrompt key={model.id} title="Aspect of the Beast" detail={model.unit}>
        {aspect.choices.map(choice => <button type="button" key={choice} disabled={!connected}
          onClick={() => act({ type: 'chooseDreadAspect', id: model.id, choice })}>{choice}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseDreadAspect', id: model.id })}>Пропустить</button>
      </DecisionPrompt>)}
      {models.flatMap(model => {
        const options = model.owner === me ? tyrantsShadowOptions(room.snapshot, me, model.id) : [];
        return options.length ? [{ model, options }] : [];
      }).slice(0, 1).map(({ model, options }) => <DecisionPrompt key={model.id} title="Tyrant’s Shadow" detail={model.unit}>
        {options.map(option => <button type="button" key={option.index} disabled={!connected}
          onClick={() => act({ type: 'useTyrantsShadow', id: model.id, objective: option.index })}>{option.name}</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'useTyrantsShadow', id: model.id })}>Пропустить</button>
      </DecisionPrompt>)}
      {questorisChoice && <DecisionPrompt title={questorisChoice.rule} detail={questorisChoice.source.unit}>
        {questorisChoice.rule === 'Crushing Condemnation' ? [...questorisChoice.targets].map(([target, name]) =>
          <button type="button" key={target} disabled={!connected} onClick={() =>
            act({ type: 'useQuestorisEnhancement', id: questorisChoice.source.id, rule: questorisChoice.rule, target })}>{name}</button>) :
          <button type="button" disabled={!connected} onClick={() =>
            act({ type: 'useQuestorisEnhancement', id: questorisChoice.source.id, rule: questorisChoice.rule })}>Применить</button>}
        <button type="button" disabled={!connected} onClick={() =>
          act({ type: 'useQuestorisEnhancement', id: questorisChoice.source.id, rule: questorisChoice.rule, skip: true })}>Пропустить</button>
      </DecisionPrompt>}
      {!!knightFoundations.length && <DecisionPrompt title="Dauntless Defenders" detail="Выберите две цели для линии обороны">
        {knightFoundations.map(objective => <label key={objective.index}>
          <input type="checkbox" checked={knightFoundationDraft.includes(objective.index)}
            disabled={knightFoundationDraft.length >= 2 && !knightFoundationDraft.includes(objective.index)}
            onChange={event => setKnightFoundationDraft(event.currentTarget.checked ?
              [...knightFoundationDraft, objective.index] : knightFoundationDraft.filter(index => index !== objective.index))} />
          {objective.name}
        </label>)}
        <button type="button" disabled={!connected || knightFoundationDraft.length !== 2}
          onClick={() => {
            act({ type: 'chooseKnightFoundations', objectives: [knightFoundationDraft[0], knightFoundationDraft[1]] });
            setKnightFoundationDraft([]);
          }}>Применить</button>
      </DecisionPrompt>}
      {artillery && (() => {
        const preferred = (artilleryDraft?.order ?? []).filter(id => artillery.enemy.has(id));
        const order = [...preferred, ...[...artillery.enemy.keys()].filter(id => !preferred.includes(id))];
        const moveArtilleryTarget = (index: number, step: number) => {
          if (!artilleryDraft || index + step < 0 || index + step >= order.length) return;
          const reordered = [...order];
          [reordered[index], reordered[index + step]] = [reordered[index + step], reordered[index]];
          setArtilleryDraft({ ...artilleryDraft, order: reordered });
        };
        return <DecisionPrompt title="Artillery Support" detail={'До ' + artillery.limit + ' отрядов'}>
        {artillerySupportModes.map(mode => <button type="button" key={mode} aria-pressed={artilleryDraft?.mode === mode}
          onClick={() => setArtilleryDraft({ mode, targets: [] })}>{mode}</button>)}
        {artilleryDraft && <>
          {artilleryDraft.mode === 'Creeping Barrage' && !!order.length && <ol aria-label="Порядок бросков Creeping Barrage">
            {order.map((id, index) => <li key={id}>
              <span>{artillery.enemy.get(id)} · {id}</span>{' '}
              <button type="button" aria-label={'Поднять ' + id} disabled={index === 0}
                onClick={() => moveArtilleryTarget(index, -1)}>↑</button>{' '}
              <button type="button" aria-label={'Опустить ' + id} disabled={index === order.length - 1}
                onClick={() => moveArtilleryTarget(index, 1)}>↓</button>
            </li>)}
          </ol>}
          {artilleryDraft.mode !== 'Creeping Barrage' && [...(artilleryDraft.mode === 'Smoke Shells' ? artillery.friendly : artillery.enemy)]
            .map(([id, name]) => <label key={id}>
              <input type="checkbox" checked={artilleryDraft.targets.includes(id)}
                disabled={artilleryDraft.targets.length >= artillery.limit && !artilleryDraft.targets.includes(id)}
                onChange={event => setArtilleryDraft({ ...artilleryDraft, targets: event.currentTarget.checked ?
                  [...artilleryDraft.targets, id] : artilleryDraft.targets.filter(target => target !== id) })} />{name}
            </label>)}
          <button type="button" disabled={!connected} onClick={() => {
            act({ type: 'chooseArtillerySupport', mode: artilleryDraft.mode, targets: artilleryDraft.targets,
              ...(artilleryDraft.mode === 'Creeping Barrage' ? { order } : {}) });
            setArtilleryDraft(undefined);
          }}>Применить</button>
        </>}
        </DecisionPrompt>;
      })()}
      {starshatterDraft && starshatterOption && <DecisionPrompt title={starshatterDraft.rule} detail="Выберите дружественный отряд в 6″ от носителя.">
        {[...starshatterOption.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected}
          onClick={() => { act({ type: 'selectStarshatterCommand', ...starshatterDraft, target }); setStarshatterDraft(undefined); }}>
          {name} · {target}
        </button>)}
        <button type="button" onClick={() => setStarshatterDraft(undefined)}>Отмена</button>
      </DecisionPrompt>}
      {doctrineSource && doctrineTargetOptions && <div className="deployment-toolbar actions" role="region" aria-label="Цель Combat Doctrine">
        <strong>{doctrineOrder?.rule} · {doctrineSource.mode} · {doctrineOrder?.rule === 'Damocles-class Uplink' ?
          'выберите отряд в 6″ от транспорта' : 'выберите видимый отряд'}</strong>
        {[...doctrineTargetOptions].map(([target, model]) => <button type="button" key={target} disabled={!connected}
          onClick={() => {
            act({ type: 'selectUnitDoctrine', id: doctrineSource.id, mode: doctrineSource.mode, target, visible: true });
            setDoctrineSource(undefined);
          }}>{doctrineOrder?.rule === 'Damocles-class Uplink' ? '' : 'Виден · '}{model.unit} · {target}</button>)}
        <button type="button" onClick={() => setDoctrineSource(undefined)}>Отменить</button>
      </div>}
      {doctrineCopy && <div className="deployment-toolbar actions" role="status">
        <MapDecision active={connected && (doctrineCopy.owner === me)} title={'Demi-company Commander · примите или пропустите доктрину'} />
        <strong>{doctrineCopy.owner === me ? 'Demi-company Commander · ' + doctrineCopy.mode + ' Doctrine' :
          'Соперник разыгрывает Demi-company Commander'}</strong>
        {doctrineCopy.owner === me && doctrineCopy.targets.map(id => <div className="actions" key={id}>
          <span>{own.find(model => model.id.startsWith(id + '-'))?.unit} · {id}</span>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'copyUnitDoctrine', id, use: true })}>Принять</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'copyUnitDoctrine', id, use: false })}>Пропустить</button>
        </div>)}
      </div>}
      {chargeImpacts.map(impact => {
        const selection = { type: 'resolveChargeImpact' as const, impact: { source: impact.source, rule: impact.rule } };
        if (impact.rule === 'Minefield') return <DecisionPrompt key={impact.source + ':' + impact.rule} title={impact.rule}
          detail="Чардж завершён. Бросьте по D6 за каждую модель атакующего отряда." active={connected && impact.owner === me}>
          {impact.owner === me && chargeImpactTargets(impact.targets).map(({ target, name }) => <button type="button" key={target}
            disabled={!connected} onClick={() => act({ ...selection, target })}>{name} · бросить кубы</button>)}
        </DecisionPrompt>;
        return <div className="deployment-toolbar actions" role="status" key={impact.source + ':' + impact.rule}>
          <MapDecision active={connected && (impact.owner === me)} title={impact.rule + ' · выберите отряд'} />
          <strong>{impact.owner === me ? impact.rule + ' · выберите отряд' : 'Соперник разыгрывает ' + impact.rule}</strong>
          {impact.owner === me && chargeImpactTargets(impact.targets).map(({ target, name }) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ ...selection, target })}>{name} · {target}</button>)}
          {impact.owner === me && impact.optional && <button type="button" disabled={!connected}
            onClick={() => act(selection)}>Пропустить</button>}
        </div>;
      })}
      {chargedShock && chargedShock.targets.some(target => models.some(model => model.id.startsWith(target + '-') && model.wounds > 0)) &&
        <div className="actions deployment-toolbar" aria-label="Horrifying Visage">
          <MapDecision active={connected && (chargedShock.owner === me)} title={'Horrifying Visage · выберите противника'} />
          <strong>{chargedShock.owner === me ? 'Horrifying Visage · выберите противника' : 'Соперник выбирает цель Horrifying Visage'}</strong>
          {chargedShockTargets.map(({ target, name }) => <button type="button" key={target} disabled={!connected}
            onClick={() => act({ type: 'resolveChargeBattleShock', target })}>{name} · {target}</button>)}
          {chargedShockTargets.map(({ target, name }) => <button type="button" key={target + ':external'} disabled={!connected}
            onClick={() => act({ type: 'resolveChargeBattleShock', target, external: true })}>Внешние кубы · {name}</button>)}
        </div>}
      {!!neuroloidOptions?.size && neuroloidDraft && <div className="actions deployment-toolbar" aria-label="Neuroloids">
        <strong>Neuroloids · выберите до двух отрядов</strong>
        {[...neuroloidOptions].map(([id, name]) => {
          const selected = neuroloidDraft.targets.includes(id);
          return <button type="button" key={id} aria-pressed={selected} disabled={!selected && neuroloidDraft.targets.length >= 2}
            onClick={() => setNeuroloidDraft({ ...neuroloidDraft, targets: selected ? neuroloidDraft.targets.filter(target => target !== id) :
              [...neuroloidDraft.targets, id] })}>{name} · {id}</button>;
        })}
        <button type="button" disabled={!connected || !neuroloidDraft.targets.length} onClick={() => {
          act({ type: 'assignNeuroloids', ...neuroloidDraft });
          setNeuroloidDraft(undefined);
        }}>Назначить Neuroloids</button>
        <button type="button" onClick={() => setNeuroloidDraft(undefined)}>Отменить</button>
      </div>}
      {[...shieldOwners.values()].map(model => model.owner === me ?
        <DecisionPrompt key={model.id} title="Neocapacitor Shields · выберите цель или пропустите"
          active={connected && !damagePending} detail={model.unit + ' · выберите видимого противника.'}>
          <div className="decision-choices">
            {[...neocapacitorTargets(room.snapshot, me, model.id)].map(([target, name]) =>
              <button type="button" key={target} disabled={!connected || !!damagePending}
                onClick={() => act({ type: 'useNeocapacitorShields', id: model.id, target, visible: true })}>{name} · {target}</button>)}
            <button type="button" disabled={!connected || !!damagePending}
              onClick={() => act({ type: 'useNeocapacitorShields', id: model.id })}>Пропустить · {model.unit}</button>
          </div>
        </DecisionPrompt> : <span role="status" key={model.id}>Соперник выбирает, применять ли Neocapacitor Shields</span>)}
      {fulgrimChoices.map(model => model.owner === me ?
        <DecisionPrompt key={model.id + ':' + room.snapshot.phaseOpening} title="Фулгрим · выберите способность"
          active={connected && !damagePending} detail="В начале командной фазы соперника выберите одну способность Daemon Primarch of Slaanesh, чтобы продолжить ход.">
          <div className="decision-choices">
            {(['form', 'speed', 'hypnosis'] as const).map(mode =>
              <button key={mode} type="button" disabled={!connected || !!damagePending}
                onClick={() => act({ type: 'selectFulgrimMode', id: model.id, mode })}>{fulgrimModeNames[mode]}</button>)}
          </div>
        </DecisionPrompt> : <span role="status" key={model.id}>Соперник выбирает способность Fulgrim</span>)}
      {regeneration && <DecisionPrompt title="Regenerating Monstrosities" active={connected && regeneration.owner === me}><div className="actions deployment-toolbar" role="status">
        {regeneration.owner === me ? 'Regenerating Monstrosities · выберите раненую модель' : 'Соперник выбирает модель для Regenerating Monstrosities'}
        {regeneration.owner === me && regeneration.options.map(id => {
          const model = own.find(model => model.id === id);
          return model && <button type="button" key={id} disabled={!connected}
            onClick={() => act({ type: 'chooseRegeneration', id })}>{model.name} · {id} · {model.wounds}/{model.maxWounds}</button>;
        })}
      </div></DecisionPrompt>}
      {reanimation?.reroll && <DecisionPrompt title="Their Number is Legion" active={connected && reanimationOwner === me}><div className="actions deployment-toolbar" role="status">
        {reanimationOwner === me ? 'Their Number is Legion · D' + reanimation.reroll.sides + ': ' + reanimation.reroll.base +
          (reanimation.reroll.bonus ? ' + D3 ауры: ' + reanimation.reroll.bonus : '') + ' · ран: ' + reanimation.remaining
          : 'Соперник выбирает переброс Their Number is Legion'}
        {reanimationOwner === me && <>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveReanimation', unit: reanimation.unit, reroll: false })}>Оставить бросок реанимации</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveReanimation', unit: reanimation.unit, reroll: true })}>Перебросить реанимацию</button>
        </>}
      </div></DecisionPrompt>}
      {reanimation && !reanimation.reroll && !!reanimation.projectors?.length && <DecisionPrompt title="Nanoscarab Projector" active={connected && reanimationOwner === me}><div className="actions deployment-toolbar" role="status">
        {reanimationOwner === me ? 'Nanoscarab Projector · разыграть дополнительное восстановление' : 'Соперник выбирает Nanoscarab Projector'}
        {reanimationOwner === me && <>
          {reanimation.projectors.map(id => <button type="button" key={id} disabled={!connected}
            onClick={() => act({ type: 'useNanoscarabProjector', unit: reanimation.unit, id })}>Nanoscarab Projector · {id}</button>)}
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'useNanoscarabProjector', unit: reanimation.unit })}>Продолжить без проектора</button>
        </>}
      </div></DecisionPrompt>}
      {!!offBoardOrbs.length && <div className="actions deployment-toolbar" role="status">
        {offBoardOrbs.map(({ id, unit, name }) => <button type="button" key={id} disabled={!connected}
          onClick={() => act({ type: 'useResurrectionOrb', id, unit })}>Resurrection Orb · {name} · вне поля</button>)}
      </div>}
      {!!offBoardMedics.size && <div className="actions deployment-toolbar">
        {[...offBoardMedics].map(([unit, model]) => <button type="button" key={unit} disabled={!connected}
          onClick={() => act({ type: 'useCommandHealing', id: model.id, rule: 'Narthecium' })}>Narthecium · {model.unit} · вне поля</button>)}
      </div>}
      {!!offboardFleshcraft.length && <div className="actions deployment-toolbar">
        {offboardFleshcraft.map(model => <button type="button" key={model.id} disabled={!connected}
          onClick={() => act({ type: 'fleshcraft', id: model.id })}>Fleshcraft · {model.unit} · вне поля · 1 Pain token</button>)}
      </div>}
      {!!offboardDarkRitual.length && <div className="actions deployment-toolbar">
        {offboardDarkRitual.map(model => <button type="button" key={model.id} disabled={!connected}
          onClick={() => act({ type: 'useDarkRitual', id: model.id })}>Dark Ritual · {model.unit} · вне поля</button>)}
      </div>}
      {!!offboardDoctrines.length && <div className="actions deployment-toolbar">
        {offboardDoctrines.flatMap(({ model, rule, targets }) => (rule === 'The Tome of Ectoclades' ? [undefined] : combatDoctrines).map(mode => <button type="button"
          key={model.id + ':' + mode} disabled={!connected} onClick={() => targets && mode ?
            setDoctrineSource({ id: model.id, mode }) : act({ type: 'selectUnitDoctrine', id: model.id, mode })}>
          {rule} · {model.unit} · вне поля{mode ? ' · ' + mode[0].toUpperCase() + mode.slice(1) + ' Doctrine' : ''}
        </button>))}
      </div>}
      {!!offboardShadowTargets.length && <div className="actions deployment-toolbar" aria-label="Master of Shadows">
        {offboardShadowTargets.map(({ model, target, name }) => <button key={model.id + ':' + target} type="button" disabled={!connected}
          onClick={() => act({ type: 'selectMasterOfShadows', id: model.id, target })}>{model.name} · Master of Shadows · {name} · {target}</button>)}
      </div>}
      {!!offboardUnitHealing.length && <div className="actions deployment-toolbar">
        {offboardUnitHealing.flatMap(({ model, option }) => (option.orderly ? [false, true] : [false]).map(orderly =>
          <button type="button" key={model.id + ':' + orderly} disabled={!connected}
            onClick={() => act({ type: 'healCommandUnit', id: model.id, orderly: orderly ? true : undefined })}>
            {option.rule} · {model.unit} · вне поля{orderly && ' · Catch Dat Red Bit'}
          </button>))}
      </div>}
      {!!offBoardRestorations.length && <div className="actions deployment-toolbar">
        {offBoardRestorations.flatMap(option => [...option.targets].flatMap(([target, name]) => {
          const restore = { type: 'restoreDestroyedModels' as const, id: option.source.id, rule: option.rule, target };
          const payments = option.rule === 'Sacred Healing' ? [undefined, ...(room.snapshot.miracleDice?.[me] ?? [])] : [undefined];
          return payments.map(die => <button type="button" key={option.key + ':' + target + ':' + (die?.id ?? '')} disabled={!connected}
            onClick={() => act({ ...restore, miracle: die?.id })}>
            {option.rule} · {name} · вне поля{die && ' · сбросить Miracle Die ' + die.value + ' (#' + die.id + ')'}
          </button>);
        }))}
      </div>}
      {reanimation && !reanimation.reroll && !reanimation.projectors?.length && revivalDraft?.ability !== 'resolveReanimation' && <DecisionPrompt title="Reanimation Protocols" active={connected && reanimationOwner === me}><div className="actions deployment-toolbar" role="status">
        {reanimationOwner === me ? (reanimation.rule ?? 'Reanimation Protocols') +
          (reanimation.rule && !['Hordes of the Faithful', 'Potentiality Syphon', 'Reanimation Crypts', 'Endless Servitude'].includes(reanimation.rule)
            ? ' · моделей: ' : ' · ран к восстановлению: ') + reanimation.remaining
          : 'Соперник разыгрывает ' + (reanimation.rule ?? 'Reanimation Protocols')}
        {reanimationOwner === me && <button type="button" disabled={!connected}
          onClick={() => setRevivalDraft({ source: reanimation.unit, ability: 'resolveReanimation', name: reanimation.rule ?? 'Reanimation Protocols' })}>
          {own.find(model => model.id.startsWith(reanimation.unit + '-'))?.unit} · {reanimation.rule ?? 'Reanimation Protocols'}
        </button>}
      </div></DecisionPrompt>}
      {repairBarge && <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && (repairBarge.owner === me)} title={'Repair Barge · выберите отряд или пропустите'} />
        {repairBarge.owner === me ? 'Repair Barge · выберите отряд Necron Warriors' : 'Соперник решает, применять ли Repair Barge'}
        {repairBarge.owner === me && repairBarge.options.map(option => <div key={option.id}>
          {option.units.map(unit => <button type="button" key={unit} disabled={!connected}
            onClick={() => act({ type: 'useRepairBarge', id: option.id, unit })}>
            {own.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit} · {unit}
          </button>)}
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'useRepairBarge', id: option.id })}>Пропустить · {option.id}</button>
        </div>)}
      </div>}
      {!shockOptions?.size && !!neuralSources.length && <div className="actions deployment-toolbar">
        {neuralSources.map(model => <button type="button" key={model.id} disabled={!connected}
          onClick={() => setShockSource({ id: model.id, type: 'useNeuralDisruption' })}>
          Neural Disruption · {model.unit} · {model.id} · выбрать цель
        </button>)}
      </div>}
      {!!shockOptions?.size && shockSource && shockRule && <div className="actions deployment-toolbar" aria-label={shockRule.title}>
        <strong>{shockRule.title} · {shockSource.type === 'useNeocapacitorShields' ? 'выберите видимого противника' : 'выберите противника'}</strong>
        {[...shockOptions].map(([target, name]) => <button type="button" key={target} disabled={!connected} onClick={() => {
          if (shockSource.type === 'useNeocapacitorShields') act({ type: shockSource.type, id: shockSource.id, target, visible: true });
          else act({ ...shockSource, target });
          setShockSource(undefined);
        }}>{name} · {target}</button>)}
        <button type="button" onClick={() => setShockSource(undefined)}>Отменить</button>
      </div>}
      {rileSource && !!rileOptions?.targets.size && <div className="actions deployment-toolbar" aria-label={rileOptions.rule}>
        <strong>{rileOptions.rule} · {rileOptions.end ? 'после движения' : 'перед движением'}</strong>
        {[...rileOptions.targets].map(([target, name]) => <button type="button" key={target} disabled={!connected} onClick={() => {
          act({ type: 'rileDuringMove', id: rileSource, target });
          setRileSource(undefined);
        }}>{name} · {target}</button>)}
        <button type="button" onClick={() => setRileSource(undefined)}>Отменить</button>
      </div>}
      {room.snapshot.riledMoveStart?.owner === me && <div role="status">
        Завершите движение отряда {own.find(model => model.id.startsWith(room.snapshot.riledMoveStart!.unit + '-'))?.unit}
      </div>}
      {bannerDraft && !!bannerOptions?.size && <div className="actions deployment-toolbar" aria-label="Makari, Hoist Dat Banner!">
        <strong>Makari, Hoist Dat Banner! · выберите до {room.snapshot.round} отрядов Orks</strong>
        {[...bannerOptions].map(([target, name]) => {
          const selected = bannerDraft.targets.includes(target);
          return <button type="button" key={target} aria-pressed={selected}
            disabled={!connected || !selected && bannerDraft.targets.length >= room.snapshot.round}
            onClick={() => setBannerDraft({ ...bannerDraft, targets: selected
              ? bannerDraft.targets.filter(id => id !== target) : [...bannerDraft.targets, target] })}>{name} · {target}</button>;
        })}
        <button type="button" disabled={!connected || !bannerDraft.targets.length} onClick={() => {
          act({ type: 'hoistMakariBanner', ...bannerDraft });
          setBannerDraft(undefined);
        }}>Поднять знамя</button>
        <button type="button" onClick={() => setBannerDraft(undefined)}>Отменить</button>
      </div>}
      {repairSource && !!repairs?.targets.size && <DecisionPrompt title={repairs.name} detail="Выберите модель для ремонта" active={connected}>
        <div className="actions">
        {[...repairs.targets].map(([target, { model, buff }]) => <button type="button" key={target} disabled={!connected} onClick={() => {
          act({ type: 'repairModel', id: repairSource, target });
          setRepairSource(undefined);
        }}>{model.name} · {model.wounds}/{model.maxWounds}
          {buff === 'feelNoPain' ? ' · Feel No Pain 5+' : buff === 'invulnerable' ? ' · Inv 4+' : buff === 'hit' ? ' · +1 к попаданию' : ''}
        </button>)}
        <button type="button" onClick={() => setRepairSource(undefined)}>Отменить</button>
        </div>
      </DecisionPrompt>}
      {offboardNarthecia.map(model => {
        const unit = room.snapshot.armies?.[me]?.[Number(model.id.split('-')[1])];
        const name = unit && nartheciumVariant(unit);
        return name && <button type="button" key={model.id} disabled={!connected}
          onClick={() => setRevivalDraft({ source: model.id, ability: 'useNarthecium', name })}>{model.unit} · {name}</button>;
      })}
      {explosivesSource && explosives.length > 0 && <div className="actions deployment-toolbar" aria-label="Explosives">
        <strong>Explosives · подтвердите видимого противника</strong>
        {explosives.flatMap(({ option, selection, discount, source, cost }) => [...selection.targets].map(([target, name]) =>
          <button type="button" key={[option, discount, target].join(':')} disabled={!connected} onClick={() => {
            act({ type: 'useExplosives', id: explosivesSource, option, discount, target, visible: true });
            setExplosivesSource(undefined);
          }}>{selection.rule ?? 'Explosives'} · {cost} CP{source ? ' · ' + source.name : ''} · видимый {name}</button>))}
        <button type="button" onClick={() => setExplosivesSource(undefined)}>Отменить</button>
      </div>}
      {room.snapshot.overwatchBlockChoice && !damagePending && !repairBarge && !reanimation && <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && (room.snapshot.active === me)} title={'Subterranean Explosives · выберите отряд'} />
        <strong>{room.snapshot.active === me ? 'Subterranean Explosives · выберите отряд' : 'Соперник выбирает цель Subterranean Explosives'}</strong>
        {[...overwatchBlockOptions(room.snapshot, me, room.snapshot.overwatchBlockChoice.source)?.targets ?? []].map(([target, name]) =>
          <button type="button" key={target} disabled={!connected} onClick={() => act({
            type: 'useOverwatchBlock', id: room.snapshot.overwatchBlockChoice!.source, target,
          })}>{name} · {target}</button>)}
      </div>}
      {postShotChoice && (paidPostShot || prepaidPostShot) && <DecisionPrompt title={postShotChoice.rule}
        detail={reprisal ? (models.find(model => model.id === postShotChoice.source)?.unit ?? 'Отряд') + ' · ответная стрельба' :
          faithBattleShock ? 'Выберите отряд, потерявший модель от этой атаки, для теста Battle-shock.' :
          viciousBlades ? 'Выберите один из отрядов, которые атаковал транспорт.' :
          paidPostShot && 'afterLoss' in paidPostShot ? 'Назначьте эффект на отряд, уничтоживший вашу модель.' : 'Выберите отряд, по которому попала атака.'}
        active={connected && postShotChoice.owner === me}>
        {postShotChoice.rule === 'Vengeance Flare' && postShotTargets.flatMap(({ target, name }) =>
          postShotPayments.flatMap(payment => (postShotChoice.reprisalUnits ?? []).map(responder =>
            <button type="button" key={[target, responder.unit, payment.discount].join(':')}
              onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, discount: payment.discount,
                reprisalUnit: responder.unit, spendYield: responder.spendYield })}>
              {responder.name} → {name} · {payment.label}{responder.spendYield && ' + 2 YP'}
            </button>)))}
        {postShotChoice.rule !== 'Vengeance Flare' && postShotTargets.flatMap(({ target, name }) => postShotPayments.flatMap(payment => reprisalModes(target).flatMap(reprisalMode =>
          votannStratagemYieldOptions(room.snapshot, me, postShotChoice.rule).map(yieldCost =>
          <button type="button" key={[target, payment.discount, reprisalMode, yieldCost].join(':')}
            onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, discount: payment.discount,
              reprisalMode, spendYield: yieldCost === 2 ? 2 : undefined })}>
            {name}{reprisalMode && ' · ' + (reprisalMode === 'snap' ? 'Snap shooting' : 'Normal shooting')}{payment.label ? ' · ' + payment.label : ''}
            {yieldCost > 0 && ' + ' + yieldCost + ' YP'}
          </button>))))}
        {faithBattleShock ? postShotTargets.map(({ target, name }) => <button type="button" key={'external:' + target}
          onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, external: true })}>Внешние кубы · {name}</button>) :
          !viciousBlades && <button type="button" onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source })}>Пропустить</button>}
      </DecisionPrompt>}
      {postShotChoice?.rule === 'Gravitic Bolas' && <DecisionPrompt title="Gravitic Bolas"
        detail="Выберите отряд, поражённый стрельбой носителя." active={connected && postShotChoice.owner === me}>
        {postShotTargets.map(({ target, name }) => <button type="button" key={target}
          onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target })}>{name} · {target}</button>)}
      </DecisionPrompt>}
      {postShotChoice && postShotChoice.rule !== 'Gravitic Bolas' && !paidPostShot && !prepaidPostShot &&
        <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && postShotChoice.owner === me} title={postShotChoice.rule + ' · выберите цель'} />
        <strong>{postShotChoice.owner === me ? postShotChoice.rule + ' · выберите цель' : 'Соперник выбирает цель · ' + postShotChoice.rule}</strong>
        {postShotTargets.map(({ target, name }) => <button type="button" disabled={!connected} key={target}
          onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target })}>{name} · {target}</button>)}
        {postShotImpactRules.get(postShotChoice.rule)?.effect === 'battle-shock' && postShotTargets.map(({ target, name }) =>
          <button type="button" disabled={!connected} key={target + ':external'}
            onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, external: true })}>Внешние кубы · {name}</button>)}
        {postShotChoice.warlordEngagement === 'possible' && postShotTargets.map(({ target, name }) =>
          <button type="button" disabled={!connected} key={target + ':warlord'}
            onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source, target, confirmWarlord: true })}>
            {name} · капитан был в бою с Warlord (+2)
          </button>)}
        {postShotChoice.owner === me && postShotImpactRules.get(postShotChoice.rule)?.optional &&
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolvePostShotImpact', id: postShotChoice.source })}>Пропустить</button>}
      </div>}
      {combatEmbarkation && !combatBoarding?.rule && <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && (combatBoarding ? combatEmbarkation.owner === me : combatEmbarkation.owner !== me)} title={combatBoarding ? 'Combat Embarkation · выберите цель' : 'Выберите новые цели или отмените чардж'} />
        {combatBoarding ? <>
          <strong>{combatEmbarkation.owner === me ? 'Combat Embarkation · выберите цель в радиальном меню Repulsor' :
            'Соперник решает, применять ли Combat Embarkation'}</strong>
          {combatEmbarkation.owner === me && <button type="button" disabled={!connected}
            onClick={() => act({ type: 'resolveCombatEmbarkation', transport: combatBoarding.transport })}>Пропустить</button>}
        </> : <>
          <strong>{combatEmbarkation.owner === me ? 'Соперник выбирает новые цели чарджа' : 'Combat Embarkation · выберите новые цели чарджа'}</strong>
          {combatEmbarkation.owner !== me && <>
            <button type="button" disabled={!connected} onClick={() => {
              selectModel(combatEmbarkation.id);
              setPickedChargeTargets([]);
              setDeclaringCharge(!combatEmbarkation.rolled);
            }}>Выбрать новые цели</button>
            <button type="button" disabled={!connected}
              onClick={() => act({ type: 'cancelEmbarkationCharge', id: combatEmbarkation.id })}>Отменить чардж</button>
          </>}
        </>}
      </div>}
      {inevitable && !relocation && <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && (inevitable.model.owner === me)} title={'Inevitable Death · решите, перемещать ли Yncarne'} />
        {inevitable.model.owner !== me ? 'Сопернику доступна Inevitable Death' : <>
          <strong>Inevitable Death</strong>
          <button type="button" disabled={!connected} onClick={placeInevitableDeath}>Переместить Yncarne</button>
          <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveInevitableDeath', id: inevitable.model.id })}>Пропустить</button>
        </>}
      </div>}
      {room.snapshot.movementRepairPlan && room.snapshot.active === me && <div className="actions deployment-toolbar" role="status">
        <strong>{room.snapshot.movementRepairPlan.rule} · {room.snapshot.movementRepairPlan.rule === 'Target Augury Web' ?
          'переместите отряд носителя' : 'переместите ремонтирующий отряд'}</strong>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'cancelMovementRepair', id: room.snapshot.movementRepairPlan!.source })}>Отменить ремонт</button>
      </div>}
      {offboardPsychic.map(({ model, option }) => <div key={option.key} className="actions deployment-toolbar" aria-label={model.unit + ' · ' + option.rule.rule}>
        <strong>{model.unit}</strong><button type="button" disabled={!connected}
          onClick={() => act({ type: 'resolveUnitPsychic', id: model.id, rule: option.rule.rule })}>{option.rule.rule}</button>
      </div>)}
      {offboardShackles.map(model => <div key={model.id} className="actions deployment-toolbar" aria-label={model.unit + ' · Moment Shackle'}>
        <strong>{model.unit} · Moment Shackle</strong>
        {momentShackleModes.map(mode => <button type="button" key={mode} disabled={!connected}
          onClick={() => act({ type: 'useMomentShackle', id: model.id, mode })}>{shackleLabels[mode]}</button>)}
      </div>)}
      {offboardDatasmiths.map(model => <div key={model.id} className="actions deployment-toolbar" aria-label={model.unit + ' · Battle Protocols'}>
        <strong>{model.unit} · Battle Protocols</strong>
        {kastelanProtocols.map(protocol => <button type="button" key={protocol} disabled={!connected}
          onClick={() => act({ type: 'selectKastelanProtocol', id: model.id, protocol })}>{protocol}</button>)}
      </div>)}
      {!!faithShield.length && <DecisionPrompt title="Shield of Faith" detail="Получена смертельная рана. Выберите отряд, который получит Feel No Pain 5+ против смертельных ран."
        active={connected && faithShield[0].source.owner === me && !room.snapshot.stratagemTaxWindow}>
        {faithShield.flatMap(({ unit, source, payments }) => payments.map(payment => <button type="button" key={unit + ':' + payment.discount}
          onClick={() => act({ type: 'resolveShieldOfFaith', unit, discount: payment.discount })}>{source.unit} · {payment.label}</button>))}
        <button type="button" onClick={() => act({ type: 'resolveShieldOfFaith' })}>Пропустить</button>
      </DecisionPrompt>}
      {divineIntervention && <DecisionPrompt title="Divine Intervention" detail={divineIntervention.model.name + ' · можно сбросить до трёх Miracle dice'}
        active={connected && divineIntervention.model.owner === me && !room.snapshot.stratagemTaxWindow}>
        {divineIntervention.miracles.map(die => <button type="button" key={die.id}
          aria-pressed={divineDiscard.includes(die.id)} disabled={divineDiscard.length >= 3 && !divineDiscard.includes(die.id)}
          onClick={() => setDivineDice({ model: divineIntervention.model.id, dice: divineDiscard.includes(die.id) ?
            divineDiscard.filter(id => id !== die.id) : [...divineDiscard, die.id] })}>Miracle die {die.value}</button>)}
        {divineIntervention.payments.map(payment => <button type="button" key={payment.discount ?? 'cp'}
          onClick={() => act({ type: 'resolveDivineIntervention', id: divineIntervention.model.id, discard: divineDiscard, discount: payment.discount })}>
          Применить · {payment.label}</button>)}
        <button type="button" onClick={() => act({ type: 'resolveDivineIntervention', id: divineIntervention.model.id })}>Пропустить</button>
      </DecisionPrompt>}
      {stagedDeath && <DecisionPrompt title="Staged Death" detail={stagedDeath.model.name + ' · вернуть модель в конце фазы с половиной ран'}
        active={connected && stagedDeath.model.owner === me && !room.snapshot.stratagemTaxWindow}>
        {stagedDeath.payments.map(payment => <button type="button" key={payment.discount ?? 'cp'}
          onClick={() => act({ type: 'resolveStagedDeath', id: stagedDeath.model.id, accept: true, discount: payment.discount })}>
          Вернуть · {payment.label}</button>)}
        <button type="button" onClick={() => act({ type: 'resolveStagedDeath', id: stagedDeath.model.id })}>Пропустить</button>
      </DecisionPrompt>}
      {gildedChampion && <DecisionPrompt title="Gilded Champion"
        detail={gildedChampion.model.name + ' · ' + gildedChampion.ability + ' · дополнительное применение в другой фазе'} active={connected}>
        {gildedChampion.payments.map(payment => <button type="button" key={payment.discount ?? 'cp'}
          onClick={() => act({ type: 'resolveGildedChampion', id: gildedChampion.model.id, ability: gildedChampion.ability,
            accept: true, discount: payment.discount })}>Использовать · {payment.label}</button>)}
        <button type="button" onClick={() => act({ type: 'resolveGildedChampion', id: gildedChampion.model.id,
          ability: gildedChampion.ability })}>Пропустить</button>
      </DecisionPrompt>}
      {empGrenades && <DecisionPrompt title="EMP Grenades"
        detail={empGrenades.name + ' · ухудшить BS и WS на 1 до конца фазы'} active={connected}>
        {empGrenades.eligible.flatMap(option => option.payments.map(payment => <button type="button" key={option.unit + ':' + (payment.discount ?? 'cp')}
          onClick={() => act({ type: 'resolveEmpGrenades', unit: option.unit, discount: payment.discount })}>
          {option.name} · {payment.label}</button>))}
        <button type="button" onClick={() => act({ type: 'resolveEmpGrenades' })}>Пропустить</button>
      </DecisionPrompt>}
      {!damagePending && thousandSonsResponse && <DecisionPrompt title={thousandSonsResponse.rule}
        detail={thousandSonsResponse.name + ' завершил чардж'} active={connected}>
        {thousandSonsResponse.eligible.flatMap(option => option.payments.map(payment => <button type="button" key={option.unit + ':' + (payment.discount ?? 'cp')}
          onClick={() => act({ type: 'resolveThousandSonsChargeReaction', unit: option.unit, discount: payment.discount })}>
          {option.name} · {payment.label}</button>))}
        <button type="button" onClick={() => act({ type: 'resolveThousandSonsChargeReaction' })}>Пропустить</button>
      </DecisionPrompt>}
      {postmortality && <DecisionPrompt title="Postmortality" detail={postmortality.model.name + ' · выберите число Pain tokens'}
        active={connected && postmortality.model.owner === me && !room.snapshot.stratagemTaxWindow}>
        {Array.from({ length: postmortality.tokens }, (_, index) => index + 1).flatMap(tokens => postmortality.payments.map(payment =>
          <button type="button" key={tokens + ':' + payment.discount}
            onClick={() => act({ type: 'resolvePostmortality', id: postmortality.model.id, tokens, discount: payment.discount })}>
            {tokens} Pain tokens · {payment.label}</button>))}
        <button type="button" onClick={() => act({ type: 'resolvePostmortality', id: postmortality.model.id })}>Пропустить</button>
      </DecisionPrompt>}
      {divineReturn && !revivalDraft && <DecisionPrompt title={divineReturn.rule!}
        detail={(divineReturn.rule === 'Divine Intervention' ? 'D3: ' + divineReturn.roll + ' · ' : '') + 'восстановлено ран: ' + divineReturn.wounds}
        active={connected && divineReturn.id.startsWith(me + '-')}>
        {divineReturn.nearest ? <button type="button" onClick={() => setRevivalDraft({ source: divineReturn.id, target: divineReturn.id,
          ability: 'placeWillOfIron', name: divineReturn.rule!, position: divineReturn.nearest })}>Выбрать позицию на карте</button> :
          <button type="button" onClick={() => act({ type: 'placeWillOfIron', id: divineReturn.id })}>Нет допустимой позиции</button>}
      </DecisionPrompt>}
      {willOfIron.some(entry => entry.rule !== 'Divine Intervention' && entry.rule !== 'Postmortality') && <div className="actions deployment-toolbar" role="status">
        {willOfIron.filter(entry => entry.rule !== 'Divine Intervention' && entry.rule !== 'Postmortality').map(entry => {
          const rule = entry.rule ?? 'Will of Iron';
          const model = own.find(model => model.id === entry.id);
          const name = rule === 'Will of Iron' ? 'Yarrick' : model?.name;
          return !model ? <span key={entry.id}>Соперник выбирает место возвращения · {rule}</span>
          : <div className="actions" key={entry.id} aria-label={rule}>
            <button type="button" disabled={!connected} onClick={() => setRevivalDraft({ source: entry.id, target: entry.id,
              ability: 'placeWillOfIron', name: rule, position: entry.nearest })}>Выставить {name}{entry.rule === 'Protocol of the Eternal Revenant' ? '' : ' · D6 ' + entry.roll}</button>
            {!entry.nearest && <button type="button" disabled={!connected}
              onClick={() => act({ type: 'placeWillOfIron', id: entry.id })}>Нет допустимой позиции</button>}
          </div>;
        })}
      </div>}
      {revivalDraft && (!!revivalChoices?.size || samples?.cp) && <div className="actions deployment-toolbar" aria-label={revivalDraft.name}>
        <strong>{revivalDraft.name} · {placingRevived ? 'выберите место возвращения' : samples?.cp ? 'выберите модель или получите CP' : 'выберите модель'}</strong>
        {!placingRevived && [...revivalChoices ?? []].map(([target, option]) => <button type="button" key={target} disabled={!connected} onClick={() => {
          if (revivalDraft.ability === 'resolveReanimation' && reanimation?.offboard) {
            act({ type: 'resolveReanimation', unit: revivalDraft.source, target });
          } else if ('offboard' in option && option.offboard) {
            act({ type: 'useNarthecium', id: revivalDraft.source, target });
            setRevivalDraft(undefined);
          } else if (option.revive) setRevivalDraft({ ...revivalDraft, target, position: undefined });
          else {
            if (revivalDraft.ability === 'resolveReanimation') act({ type: 'resolveReanimation', unit: revivalDraft.source, target });
            else {
              act({ type: 'useTearsOfIsha', id: revivalDraft.source, target });
              setRevivalDraft(undefined);
            }
          }
        }}>{option.model.unit} · {option.model.name} · {target}{option.revive ? ' · вернуть' : ' · вылечить'}</button>)}
        {!placingRevived && samples?.cp && <button type="button" disabled={!connected} onClick={() => {
          act({ type: 'useChoiceSamples', id: revivalDraft.source });
          setRevivalDraft(undefined);
        }}>Получить 1 CP</button>}
        {placingRevived && revivalPosition && <button type="button" disabled={!connected} onClick={() => {
          if (revivalDraft.ability === 'resolveReanimation') act({
            type: 'resolveReanimation', unit: revivalDraft.source, target: revivalTarget.model.id, position: revivalPosition,
          });
          else if (revivalDraft.ability === 'placeWillOfIron') act({ type: 'placeWillOfIron', id: revivalDraft.source, position: revivalPosition });
          else if (revivalDraft.ability === 'resolveInevitableDeath') act({ type: 'resolveInevitableDeath', id: revivalDraft.source, destination: revivalPosition });
          else act({ type: revivalDraft.ability, id: revivalDraft.source, target: revivalTarget.model.id, position: revivalPosition });
          setRevivalDraft(undefined);
        }}>{relocation ? 'Подтвердить перемещение' : 'Подтвердить возвращение'}</button>}
        {placingRevived && error && <span role="alert">{error}</span>}
        <button type="button" onClick={() => { setRevivalDraft(undefined); setError(''); }}>Отменить</button>
        {revivalDraft.ability === 'resolveReanimation' && <button type="button" disabled={!connected} onClick={() => {
          act({ type: 'resolveReanimation', unit: revivalDraft.source });
          setRevivalDraft(undefined);
        }}>Завершить восстановление отряда</button>}
      </div>}
      {eligibleCystModels(room.snapshot, me).map(model => <div className="actions deployment-toolbar" key={model.id} aria-label="Spore Mine Cysts">
        <strong>Spore Mine Cysts · {model.name} · {model.id}</strong>
        {room.snapshot.cystSpawnTurn !== cpTurn(room.snapshot) && <button type="button" disabled={!connected}
          onClick={() => act({ type: 'declareSporeMineCysts', id: model.id })}>Бросить D3 мин</button>}
        {cystTargets(room.snapshot, model).map(target => <button type="button" key={target.id} disabled={!connected}
          onClick={() => act({ type: 'declareSporeMineCysts', id: model.id, target: target.id })}>
          Видимая цель · {target.unit} · {target.id}
        </button>)}
      </div>)}
      {cystDamage && <DecisionPrompt title="Spore Mine Cysts" active={connected && cystRecipients[0]?.owner === me}>
        <div className="actions deployment-toolbar" aria-label="Spore Mine Cysts">
        <strong>Spore Mine Cysts · ран к распределению {cystDamage.wounds}</strong>
        {protectionChoices}
        {cystRecipients[0]?.owner === me ? cystRecipients.map(model => <button type="button" key={model.id} disabled={!connected}
          onClick={() => act({ type: 'allocateCystWound', id: model.id })}>{model.name} · {model.id}</button>) :
          <span>Другой игрок распределяет раны</span>}
      </div></DecisionPrompt>}
      {infection && <DecisionPrompt title="Parasitic Infection" active={connected && infection.owner === me && !infection.count}>
        <div className="actions deployment-toolbar" aria-label="Parasitic Infection">
        <strong>Parasitic Infection</strong>
        {infection.owner !== me ? <span>Соперник решает, выставлять ли Ripper Swarms</span> : <>
          {infection.count && <span>Ripper Swarms · {ripperPositions.length} из {infection.count}</span>}
          {infectionSource && (infection.count ? <>
            <button type="button" disabled={!connected || ripperPositions.length !== infection.count} onClick={() => {
              act({ type: 'resolveParasiticInfection', choice: 'place', positions: ripperPositions });
              setRipperPositions([]);
            }}>Выставить Ripper Swarms</button>
            <button type="button" onClick={() => { setRipperPositions([]); setError(''); }}>Очистить расстановку</button>
          </> : <button type="button" disabled={!connected} onClick={() => {
            setRipperPositions([]);
            act({ type: 'resolveParasiticInfection', choice: 'roll' });
          }}>Бросить D3</button>)}
          <button type="button" disabled={!connected} onClick={() => {
            setRipperPositions([]);
            act({ type: 'resolveParasiticInfection', choice: 'skip' });
          }}>Пропустить</button>
          {error && <span className="route-warning" role="status">{error}</span>}
        </>}
      </div></DecisionPrompt>}
      {placingMines && <div className="actions deployment-toolbar" aria-label={mineAbility}>
        <strong>{mineAbility}</strong>
        <span>{mineDraft.positions ? 'Подтвердите положение мин' : 'Выберите место на карте'} · мин: {mineCount}</span>
        <button type="button" disabled={!connected || !mineDraft.positions}
          onClick={() => {
            if (!mineDraft.positions) return;
            act(cystSource ? { type: 'placeCystMines', positions: mineDraft.positions } :
              { type: 'seedSporeMines', id: mineDraft.id, positions: mineDraft.positions, mucolid });
            setMineDraft(undefined);
          }}>Выставить мины</button>
        {!cystSource && <button type="button" onClick={() => { setMineDraft(undefined); setError(''); }}>Отменить расстановку мин</button>}
        {error && <span className="route-warning" role="status">{error}</span>}
      </div>}
      {emergencyDamage?.combat && <div className="actions deployment-toolbar" aria-label="Combat Disembark · смертельные раны">
        <strong>Combat Disembark · ран к распределению {emergencyDamage.wounds}</strong>
        {protectionChoices}
        {emergencyDamage.owner === me ? mortalWoundTargets(room.snapshot, emergencyDamage.target, true).map(model =>
          <button type="button" key={model.id} disabled={!connected || !!watcher}
            onClick={() => act({ type: 'allocateEmergencyDisembark', id: model.id })}>Рана пассажиру · {model.name} · {model.id}</button>) :
          <span>Владелец распределяет раны боевой высадки</span>}
      </div>}
      {!floatingMine && !floatingDamage && !cystDamage && !!detonators.length && demise &&
        <DecisionPrompt title="Detonator" active={connected && !watcher && detonators[0].owner === me}>
          <strong>{demise.name} · автоматически разыграть Deadly Demise</strong>
          {detonators[0].owner === me ? <>
            {detonators.map(option => <button key={option.unit + ':' + option.discount} type="button" disabled={!connected}
              onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, detonator: option.unit, discount: option.discount })}>
              {option.name} · {option.label}
            </button>)}
            <button type="button" disabled={!connected}
              onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, detonator: 'skip' })}>Пропустить</button>
          </> : <span>Другой игрок решает, применять ли Detonator</span>}
        </DecisionPrompt>}
      {!floatingMine && !floatingDamage && !cystDamage && !detonators.length && (demiseDamage || demise) && !(demiseDamage && watcher) &&
        <DecisionPrompt title="Deadly Demise" active={connected && !watcher && (emergencyDamage
          ? emergencyDamage.owner === me : demiseDamage ? demiseRecipients[0]?.owner === me : demise?.owner === me)}>
        <div className="actions deployment-toolbar" aria-label="Deadly Demise">
        <strong>Deadly Demise · {demiseDamage ? `ран к распределению ${demiseDamage.wounds}` : demise?.name}</strong>
        {protectionChoices}
        {emergencyDamage ? emergencyDamage.owner === me ? mortalWoundTargets(room.snapshot, emergencyDamage.target, true).map(model =>
          <button type="button" key={model.id} disabled={!connected || !!watcher}
            onClick={() => act({ type: 'allocateEmergencyDisembark', id: model.id })}>Рана пассажиру · {model.name} · {model.id}</button>) :
          <span>Владелец распределяет раны аварийной высадки</span> :
        demiseDamage ? demiseRecipients[0]?.owner === me ? demiseRecipients.map(model =>
          <button type="button" key={model.id} disabled={!connected}
            onClick={() => act({ type: 'allocateDeadlyDemise', id: model.id })}>{model.name} · {model.id}</button>) :
          <span>Другой игрок распределяет раны</span> : demise && (trapped.length ? <>
            <span>Сначала выполните аварийную высадку</span>
            {demise.owner === me && trapped.filter(unit => !room.snapshot.emergencyDisembarkHazards?.[demise.id + ':' + unit]).map(unit =>
              <button type="button" key={unit} disabled={!connected} onClick={() => act({ type: 'rollEmergencyDisembark', id: unit })}>
                Бросить опасность · {models.find(model => model.id.startsWith(unit + '-'))?.unit}
              </button>)}
          </> :
          demise.owner === me ? <>
            <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id })}>
              {!deadlyDemiseValue(room.snapshot, demise) ? 'Пропустить' : demiseStratagem?.threshold === 1 || detonatorActive(room.snapshot, demise) ? 'Нанести смертельные раны' : 'Бросить D6'}
              {demiseStratagem && ' · ' + demiseStratagem.name}
            </button>
            {flyinHeadbuttOptions(room.snapshot, me, demise.id).map(({ target, name, payment }) =>
              <button key={target + ':' + (payment.discount ?? 'cp')} type="button" disabled={!connected}
                onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, headbutt: target, discount: payment.discount })}>
                Flyin’ Headbutt → {name} · 8D6 · {payment.label}
              </button>)}
            {corrosiveVisceraAvailable(room.snapshot, me, demise.id) && <button type="button" disabled={!connected}
              onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, corrosiveViscera: true })}>Corrosive Viscera · 1 CP</button>}
            {animalisticRage?.modes.flatMap(mode => animalisticRage.payments.map(payment =>
              <button type="button" key={'animalistic-rage:' + mode + ':' + (payment.discount ?? 'cp')} disabled={!connected}
                onClick={() => act({ type: 'useAnimalisticRage', id: demise.id, mode, discount: payment.discount })}>
                Animalistic Rage · {mode === 'shoot' ? 'Стрельба' : 'Бой'} → {animalisticRage.targetName} · {payment.label}
              </button>))}
            {knightSpitefulDemisePayments(room.snapshot, me, demise).map(payment =>
              <button type="button" key={'knight-demise:' + (payment.discount ?? 'cp')} disabled={!connected}
                onClick={() => act({ type: 'useBloodyVengeance', rule: 'Spiteful Demise', unit: demise.id.split('-').slice(0, 2).join('-'), discount: payment.discount })}>
                Spiteful Demise · 4+ · {payment.label}
              </button>)}
            {failSafeDetonatorPayments(room.snapshot, me, demise).flatMap(payment =>
              (deadlyDemiseValue(room.snapshot, demise) ? ['one', 'six'] as const : ['trigger'] as const).map(failSafe => (
                <button type="button" key={failSafe + ':' + (payment.discount ?? 'cp')} disabled={!connected}
                  onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, failSafe, discount: payment.discount })}>
                  Fail-safe Detonator · {failSafe === 'one' ? '1' : failSafe === 'six' ? '6' : 'D6 для каждого отряда'} · {payment.label}
                </button>)))}
            {cyberneticaReactionSources(room.snapshot, demise, 'Emotionless Clarity').map(source =>
              <button type="button" key={source.id} disabled={!connected}
                onClick={() => act({ type: 'resolveDeadlyDemise', id: demise.id, emotionlessClarity: source.id })}>
                Emotionless Clarity · {source.name}
              </button>)}
            {deadlyDemiseStratagemOptions(room.snapshot, me, demise).map(option =>
              <button key={option.rule + ':' + option.discount} type="button" disabled={!connected}
                onClick={() => act({ type: 'recordManualStratagem', name: option.rule, cost: 1, units: [option.target], discount: option.discount })}>
                {option.rule} · {option.label}
              </button>)}
          </> : <span>Владелец модели бросает D6</span>)}
      </div></DecisionPrompt>}
      {!floatingMine && !floatingDamage && !demise && !demiseDamage && room.snapshot.burningSpray &&
        <div className="actions deployment-toolbar" aria-label="Burning Spray">
          <strong>Burning Spray</strong>
          {room.snapshot.burningSpray.player === me ? room.snapshot.burningSpray.targets.map(unit => {
            const target = models.find(model => model.id.startsWith(unit + '-'));
            return <button type="button" key={unit} disabled={!connected}
              onClick={() => act({ type: 'resolveBurningSpray', target: unit })}>{target?.unit} · {unit}</button>;
          }) : <span>Владелец Pyrovores выбирает цель</span>}
        </div>}
        {!!homerSetups.size && <div className="actions deployment-toolbar">
          {[...homerSetups.values()].map(model => <button key={model.id} disabled={!connected}
            onClick={() => { setHomerSetup(model.id); setError(''); }}>{model.unit} · поставить Teleport Homer</button>)}
          {homerSetup && <span role="status">Выберите позицию Teleport Homer на карте.</span>}
        </div>}
        {!!voxBeaconSetups.size && <div className="actions deployment-toolbar">
          {[...voxBeaconSetups.values()].map(model => <button key={model.id} disabled={!connected} onClick={() => {
            clearSelection(); setHomerSetup(undefined); setVoxBeacon(model.id); setError('');
          }}>{model.unit} · Vox-relay Beacon</button>)}
          {voxBeacon && <span role="status">Выберите точку вне зоны развёртывания противника.</span>}
        </div>}
        {!!homerOptions.length && <div className="actions deployment-toolbar" role="status">
          <MapDecision active={connected} title={'Teleport Homer · выберите отряд или пропустите'} />
          {homerOptions.map(([key]) => {
            const model = own.find(entry => entry.id.startsWith(key + '-') && entry.wounds > 0);
            return model && <button key={key} disabled={!connected} onClick={() => { setHomerUnit(key); selectModel(model.id); }}>
              {model.unit} · Teleport Homer · Rapid Ingress
            </button>;
          })}
          <button disabled={!connected} onClick={() => act({ type: 'skipTeleportHomerIngress' })}>Пропустить Teleport Homer</button>
        </div>}
        {room.snapshot.deffFromShadowsIngress && <div className="actions deployment-toolbar" role="status">
          <MapDecision active={connected && (room.snapshot.deffFromShadowsIngress === me)} title={'Deff from the Shadows · выберите отряд или пропустите'} />
          {room.snapshot.deffFromShadowsIngress === me ? <>
            {[...deffOptions].map(([key, model]) => <button key={key} disabled={!connected} onClick={() => selectModel(model.id)}>
              {model.unit} · Deff from the Shadows
            </button>)}
            <button disabled={!connected} onClick={() => act({ type: 'skipDeffFromShadows' })}>Пропустить Deff from the Shadows</button>
          </> : <span>Соперник выбирает Ingress · Deff from the Shadows</span>}
        </div>}
        {room.snapshot.miraculousSaviourOwner && <div className="actions deployment-toolbar" role="status">
          <MapDecision active={connected && (!!saviour)} title={'Miraculous Saviour · выберите цель или пропустите'} />
          {saviour ? <>
            {[...saviour.targets].map(([unit, name]) => <button key={unit} disabled={!connected} aria-pressed={saviourTarget === unit}
              onClick={() => { selectModel(saviour.source.id); setSaviourTarget(unit); }}>Miraculous Saviour · {name} · {unit}</button>)}
            <button disabled={!connected} onClick={() => { setSaviourTarget(undefined); act({ type: 'skipMiraculousSaviour' }); }}>Пропустить Miraculous Saviour</button>
          </> : <span>Сопернику доступна Miraculous Saviour</span>}
        </div>}
        {cultOffer && <div className="actions deployment-toolbar" role="status">
          <MapDecision active={connected && (!cultMarkerPlacement)} title={'Cult Ambush · решите, как вернуть отряд'} />
          <strong>Cult Ambush · {models.find(model => model.id.startsWith(cultOffer.unit + '-'))?.unit ?? cultOffer.unit}</strong>
          <span>{cultOffer.cost} / {cultPool?.points[me]} Resurgence</span>
          <button disabled={!connected || cultMarkerPlacement === null || (cultPool?.points[me] ?? 0) < cultOffer.cost} onClick={() => { setCultOfferUnit(cultOffer.unit); setError(''); }}>
            Поставить маркер Cult Ambush
          </button>
          <button disabled={!connected || !!cultMarkerPlacement || (cultPool?.points[me] ?? 0) < cultOffer.cost} onClick={() => act({ type: 'resolveCultAmbush', unit: cultOffer.unit, use: true })}>
            Вернуть в резерв без маркера
          </button>
          {!cultOffer.regimental && <button disabled={!connected}
            onClick={() => act({ type: 'resolveCultAmbush', unit: cultOffer.unit, use: false })}>Пропустить Cult Ambush</button>}
          {cultOfferUnit === cultOffer.unit && <>
            <span>Выберите позицию маркера на карте.</span>
            {cultMarkerPlacement && <button disabled={!connected} onClick={() => {
              setCultOfferUnit(undefined);
              act({ type: 'resolveCultAmbush', unit: cultOffer.unit, use: true, marker: cultMarkerPlacement });
            }}>Поставить в найденной позиции</button>}
          </>}
          {error && <span role="alert">{error}</span>}
        </div>}
        {cultPool?.offers.some(entry => entry.owner !== me) && <p role="status">Соперник решает, применять ли Cult Ambush</p>}
        {(!!cultMarkers.length || !!cultStratagemChoices.length) && <div className="actions deployment-toolbar" role="status">
          <strong>Cult Ambush · высадка</strong>
          {cultMarkers.map(([id], index) => <span className="actions" key={id}>
            <button disabled={!connected || !cultUnits.size} onClick={() => { setCultMarkerId(id); setArriving({}); }}>
              Маркер {index + 1} · {cultMarkerId === id ? 'выбран' : 'выбрать'}
            </button>
            <button disabled={!connected} onClick={() => act({ type: 'skipCultAmbushIngress', marker: id })}>Пропустить маркер {index + 1}</button>
          </span>)}
          {cultMarker && [...cultUnits.values()].map(model => <button key={model.id} onClick={() => {
            setCultStratagem(undefined); selectModel(model.id);
          }}>
            Высадить {model.unit} · Cult Ambush
          </button>)}
          {cultStratagemChoices.filter(option => !option.marker || !!cultMarker).map(({ rule, unit, model, cost, marker }) =>
            <button key={rule + ':' + unit} disabled={!connected} onClick={() => {
              if (!marker) setCultMarkerId(undefined);
              selectModel(model.id); setCultStratagem({ unit, rule }); setArriving({});
            }}>{rule} · {model.unit} · {cost} CP</button>)}
          {cultStratagemChoices.some(option => !option.marker) && <button type="button"
            onClick={() => act({ type: 'skipCultAmbushIngress' })}>Пропустить The Downtrodden Rise</button>}
        </div>}
        {waiting && current && <div className="actions deployment-toolbar arrival-toolbar">
          <div className="arrival-summary">
            <strong>{current.unit}</strong>
            {sigil && <span>Sigil of Exigence</span>}
            <span role="status">Черновик · {draftPlacements.length}/{unitModels.length} моделей</span>
          </div>
          {emergencyArrival && !emergencyDamage && room.snapshot.emergencyDisembarkHazards?.[demise?.id + ':' + currentUnit] &&
            unitModels.filter(model => !arriving[model.id]).map(model => <button type="button" key={model.id} disabled={!connected}
              onClick={() => act({ type: 'destroyUnplacedPassenger', id: model.id })}>Нет места · уничтожить {model.name} · {model.id}</button>)}
          {arrivalReadiness && <span className="route-warning" role="status">{arrivalReadiness}</span>}
          {error && <span role="alert">{error}</span>}
          {currentUnit && tunnelOptions.length > 0 && <label>Выход из резерва <select value={selectedTunnel ? selectedTunnel[0] : ''}
            onChange={event => {
              setTunnelEntry(event.target.value ? { unit: currentUnit, marker: event.target.value } : undefined);
              setArriving({});
              setError('');
            }}>
            <option value="">Обычное размещение</option>
            {tunnelOptions.map(([id, marker]) => <option key={id} value={id}>
              Tunnel Marker · {marker.position.x.toFixed(1)}″, {marker.position.y.toFixed(1)}″
            </option>)}
          </select></label>}
          {passenger && !emergencyArrival && (!reactiveArrival || reactiveLanding?.mode === 'tactical' || aggressiveLanding?.withinOnly) &&
          <label>Режим высадки <select value={selectedDisembarkMode ?? ''} disabled={!!((mantaCombat || combatLanding?.rolled || rapidDeployment && !override.trim()) && !aggressiveLanding?.withinOnly)} onChange={event => {
            const value = event.target.value;
            setDisembarkMode(value === 'rapid' || value === 'tactical' || value === 'combat' || value === 'assault' || value === 'shock' ||
              value === 'aggressive' ? value : undefined);
          }}>{!reactiveArrival && <option value="">По состоянию транспорта</option>}
            {reactiveLanding?.mode !== 'rapid' && <option value="tactical">Tactical</option>}
            {(!reactiveArrival || reactiveLanding?.mode === 'rapid') && <option value="rapid">{assaultRamp === 'rapid' ? 'Rapid · ' + assaultRule : assaultVehicle === 'rapid' ? 'Rapid · Assault Vehicle' : 'Rapid'}</option>}
            {combatLanding && (mantaCombat || !combatLanding.tactical) && <option value="combat">Combat</option>}
            {assaultRamp === 'assault' && <option value="assault">Assault Disembark · {assaultRule}</option>}
            {aggressivePayment && <option value="aggressive">Aggressive Disembarkation · {aggressivePayment.label}</option>}
            {assaultVehicle === 'shock' && <option value="shock">Shock Disembark · {rapidDeployment ? 'Rapid Deployment' : 'Assault Vehicle'}</option>}</select></label>}
          {combatLanding && !combatLanding.rolled && selectedDisembarkMode === 'combat' && (mantaCombat || !combatLanding.tactical) &&
          <button type="button" disabled={!connected}
            onClick={() => act({ type: 'rollCombatDisembark', id: current.id,
              noTacticalPlacement: !mantaCombat && combatLanding.tactical === undefined ? true : undefined })}>
            {mantaCombat ? 'Combat Disembark · бросить опасность' : 'Tactical Disembark невозможна · бросить опасность'}
          </button>}
          {suggestedTactical && !mantaCombat && !combatLanding?.rolled &&
            (!selectedDisembarkMode || selectedDisembarkMode === 'tactical') && !override.trim() &&
            <button type="button" onClick={() => {
              setDisembarkMode('tactical');
              setArriving(Object.fromEntries(suggestedTactical.placements.map(placement => [placement.id, {
                ...placement, position: { ...placement.position, z: placement.position.z ?? 0 },
              }])));
            }}>Предложить расстановку Tactical</button>}
          {rapidWindow && !!rapidOptions.length && !override.trim() && <label>Rapid Ingress <select value={rapidIngress && rapidOptionKey(rapidIngress)}
            onChange={event => { if (currentUnit) setIngressChoice({ unit: currentUnit, option: event.target.value }); }}>
            {rapidOptions.map(option => <option key={rapidOptionKey(option)} value={rapidOptionKey(option)}>{option.label}</option>)}
          </select></label>}
          {reserve && current && hiddenAmongstTheDeadOptions(room.snapshot, me, current.id).map(({ payment }) =>
            <button type="button" key={payment.discount ?? 'cp'} disabled={!connected} onClick={() => {
              setCloseEntry({ unit: currentIndex, rule: 'Standard Deep Strike' });
              act({ type: 'useHiddenAmongstTheDead', id: current.id, discount: payment.discount });
            }}>Hidden Amongst The Dead · {payment.label}</button>)}
          {reserve && !scoutIngress && !specialIngress && !rapidWindow && closeEntries.length > 0 && <label>{closeEntries.includes('Imposing Arrival') ? 'Режим подкрепления' : 'Режим Deep Strike'} <select value={closeEntryRule ?? ''} onChange={event => {
            const rule = closeEntries.find(option => option === event.target.value);
            setCloseEntry(rule ? { unit: currentIndex, rule } : undefined);
          }}>
            <option value="">{formation?.deepStrike?.includes(currentIndex) ? 'Deep Strike' : 'Strategic Reserves'}</option>
            {closeEntries.map(rule => <option key={rule} value={rule}>
              {rule === 'Standard Deep Strike' ? 'Deep Strike · свыше 8″' : rule + ' · свыше ' + closeDeepStrikeClearance(room.snapshot, rule, unitModels) + '″'}{rule === 'Swooping Descent' ? ', 1 Pain token, без чарджа в пределах 8″ от врага'
                : rule === 'Reletavistic Tether' ? ', без чарджа в пределах 8″ от врага'
                : rule === 'Imposing Arrival' ? ', в пределах 8″ от края, 1 CP'
                : rule === 'Hallowed Beacon' ? ', в пределах Hallowed Ground, 1 CP'
                : rule === 'Daring Riders' ? ', 1 CP, без чарджа в пределах 8″ от врага'
                : paidCloseDeepStrikeStratagem(rule) ? ', ' + paidCloseDeepStrikeStratagem(rule)!.cost + ' CP' +
                  (closeDeepStrikeStopsCharge(rule, room.snapshot.rosterDetachments?.[me]) ? ', без чарджа' : '')
                : closeDeepStrikeStopsCharge(rule, room.snapshot.rosterDetachments?.[me]) ? ', без чарджа' : ''}
            </option>)}
          </select></label>}
          {closestEmergencyLanding && !override.trim() && <button type="button"
            onClick={() => stageArrival(unitModels[0], closestEmergencyLanding.position, closestEmergencyLanding.angle)}>
            Ближайшая позиция{closestEmergencyLanding.engaged && ' · в Engagement Range'}
          </button>}
          {beastscentAvailable && <label><input type="checkbox" checked={beastscentUnit === currentUnit}
            onChange={event => setBeastscentUnit(event.target.checked ? currentUnit : undefined)} /> Beastscent</label>}
          {!automaticDisembark && [undefined, ...(reserve && !specialIngress && !reactiveArrival && !selectedTunnel && !override.trim()
            ? goldenLightPayments(room.snapshot, me, current.id) : [])].map(goldenLight =>
            <button key={goldenLight ? 'golden-light:' + (goldenLight.discount ?? 'cp') : 'standard'}
            disabled={!arrivalReady}
            onClick={() => act(arrivalAction(current, goldenLight ? { discount: goldenLight.discount } : undefined))}>
            {goldenLight ? 'Выход из резерва · Golden Light of the Moiraides · ' + goldenLight.label :
              sigil ? 'Подтвердить Sigil of Exigence' : scoutIngress ? 'Scouts · выставить из резерва' : emergencyArrival ? 'Подтвердить аварийную высадку' :
              reserve ? 'Подтвердить выход из резерва' : 'Завершить размещение'}
          </button>)}
          {sigil && <button type="button" onClick={() => { setArriving({}); setSigilDraft(undefined); }}>Отменить черновик Sigil</button>}
          <button type="button" disabled={!draftPlacements.length} onClick={() => setArriving({})}>Очистить черновик расстановки</button>
      </div>}
      {(freeEdit || formation || destroyed.length > 0 || available?.length === 0 || (stagedSelection === false && !room.snapshot.setup?.defender)) &&
        <div className={room.snapshot.firstPlayer ? "token-zones live-token-zones" : "token-zones"} aria-label={showDeploymentCards ? 'Резервы и транспорты' : 'Модели вне поля'}>
        {(showDeploymentCards ? ['Резервы', 'Deep Strike', 'Транспорты'] : ['К развёртыванию', 'Резервы', 'Deep Strike', 'Транспорты']).map(zone => {
          const entries = selectable.filter(model => {
            if (model.position || model.wounds <= 0 || arriving[model.id]) return false;
            const index = Number(model.id.split('-')[1]);
            if (formation?.passengers.some(entry => entry.unit === index)) return zone === 'Транспорты';
            if (formation?.deepStrike?.includes(index)) return zone === 'Deep Strike';
            if (formation?.reserves.includes(index)) return zone === 'Резервы';
            return zone === 'К развёртыванию';
          });
          if (!entries.length) return null;
          return <fieldset className="token-zone" key={zone}><legend>{zone} <small aria-hidden="true">· {entries.length}</small></legend>
            <div className="token-tray">{entries.map(model => {
              const carrier = formation?.passengers.find(entry => entry.unit === Number(model.id.split('-')[1]));
              const carrierName = carrier && own.find(entry => entry.id === carrier.transport)?.name;
              return <button type="button" className={'tray-token side-' + me} key={model.id}
                aria-label={model.unit + ' · ' + model.name + ' · ' + model.id}
                title={carrierName ? 'В транспорте ' + carrierName : model.unit}
                aria-pressed={selected === model.id} draggable={freeEdit ||
                  (trapped.includes(model.id.split('-').slice(0, 2).join('-')) || !!scoutReserveOption(room.snapshot, me, model.id) ||
                    (zone === 'К развёртыванию' ? movementOpen && !room.snapshot.firstPlayer : canArrive && !!room.snapshot.firstPlayer))}
                onDragStart={event => {
                  event.dataTransfer.setData('application/techlab-model', model.id);
                  if (!freeEdit && carrier && selected !== model.id) selectModel(model.id);
                }}
                onClick={() => freeEdit ? setSelected(model.id) : selectModel(model.id)}>{model.name} <small>{model.id.split('-').slice(1).join('·')}</small>
                {carrierName && <small>На борту · {carrierName}</small>}
              </button>;
            })}</div>
            {/* Crystal can be used from Strategic Reserves in Command;
                unlike board-only reserve returns there is no radial token. */}
            {[...new Map(entries.map(model => [hudUnit(model.id), model])).values()].filter(model =>
              reserveReturnOptions(room.snapshot, me, model.id).some(option => option.rule === 'Umbralefic Crystal')).map(model =>
                <button type="button" key={'crystal:' + hudUnit(model.id)} disabled={!connected}
                  onClick={() => act({ type: 'returnToReserves', id: model.id, mode: 'deepStrike',
                    source: { kind: 'datasheet', rule: 'Umbralefic Crystal' } })}>
                  Umbralefic Crystal · {model.unit} · в резерв с Deep Strike
                </button>)}
          </fieldset>;
        })}
        {!!destroyed.length && <fieldset className="token-zone"><legend>Уничтоженные модели</legend>
          <p>Мои потери: {destroyed.filter(model => model.owner === me).length}
            {ownLosses.size > 0 && ' · ' + [...ownLosses].map(([name, count]) => name + ' × ' + count).join(', ')}
          </p>
          <div className="token-tray">{destroyed.map(model => <button key={room.snapshot.splitCasualties?.includes(model) ? 'split:' + model.id : model.id} type="button"
            className={'tray-token side-' + model.owner} title={model.unit}
            disabled={room.snapshot.splitCasualties?.includes(model)}
            aria-pressed={freeEdit && selected === model.id}
            draggable={freeEdit && model.owner === me}
            onDragStart={event => event.dataTransfer.setData('application/techlab-model', model.id)}
            onClick={() => freeEdit && model.owner === me ? setSelected(model.id) : onToggleProfile?.(model.id)}>
            {model.name} <small>{playerLabel(model.owner, me)} · {model.id.split('-').slice(1).join('·')}</small>
          </button>)}</div>
        </fieldset>}
      </div>}
      {spiritLeech && <DecisionPrompt title="Spirit Leech" active={connected && spiritLeech.owner === me}><div className="actions deployment-toolbar" role="status">
        <span>{spiritLeech.owner === me ? 'Spirit Leech · выберите раненую модель Zoanthropes.' : 'Соперник выбирает модель для Spirit Leech.'}</span>
        {spiritLeech.owner === me && spiritLeech.targets.map(target => <button type="button" key={target.id} disabled={!connected}
          onClick={() => act({ type: 'resolveSpiritLeech', id: target.id })}>{target.name} · {target.id} · {target.wounds}/{target.maxWounds} W</button>)}
      </div></DecisionPrompt>}
      {deathstrikeMarker && deathstrikeTargetOption(room.snapshot, me, deathstrikeMarker) && <div className="actions deployment-toolbar" role="status">
        <span>Deathstrike Missile · выберите точку для маркера на поле.</span>
        <button type="button" onClick={() => setDeathstrikeMarker(undefined)}>Отмена</button>
      </div>}
      {movementReaction && <div className="actions deployment-toolbar" aria-label="Реакция в фазу движения">
        {overwatchAvailable && <span>Выберите свой отряд на карте и нажмите Fire Overwatch.</span>}
        {models.some(model => model.owner === me && !model.position && model.wounds > 0 && rapidIngressOptions(room.snapshot, me, model.id).length > 0) &&
          <span>Rapid Ingress · выберите отряд в резерве.</span>}
        {movementReaction === me && <button type="button" disabled={!connected || mandatoryIngress.length > 0}
          onClick={() => act({ type: 'finishReaction' })}>Завершить реакцию</button>}
        {overwatchActive && <span role="status">Fire Overwatch · броски в панели кубов</span>}
      </div>}
      <div className={strategy ? 'strategy-table' : 'classic-table'}>
      {strategy && workspace.army && <>
        <StrategyRoster readiness={readiness} snapshot={room.snapshot} me={me} selected={selection} select={strategy.select} highlight={highlightSquad} />
        {workspace.divider()}
      </>}
      <BoardNotes.Provider value={strategy ? notes : null}>
      <div className="board-column">
      <div className="board-tools">
        {(() => {
          const unit=room.snapshot.manualMovementDraft;
          const model=unit && own.find(entry=>entry.id.startsWith(unit+'-') && entry.position && entry.wounds>0);
          if(!model)return null;
          const remaining=Math.max(0,movementCharacteristic(room.snapshot,model,true)+(advanceFor(room.snapshot,model.id)??0)-
            movementSpent(model,movementPhaseKey(room.snapshot)));
          return <div className="actions deployment-toolbar" role="group" aria-label="Пошаговое движение">
            <span>{model.unit} · Осталось движения: {remaining.toFixed(2)}″ · отпускайте модель в промежуточных точках</span>
            <button type="button" disabled={!connected || !!room.snapshot.pending || room.snapshot.active!==me}
              onClick={()=>act({type:'checkUnit',id:model.id})}>Завершить движение</button>
          </div>;
        })()}
        <TerritoryControls snapshot={room.snapshot} seat={me} selected={territory} onSelect={setTerritory} />
        <MissionObjectiveTokenToolbar snapshot={room.snapshot} seat={me} connected={connected} act={act} />
      <div className="hud-zoom" role="group" aria-label="Масштаб карты">
        <button type="button" aria-label="Уменьшить масштаб" disabled={zoom <= boardZoomMin}
          onClick={() => setZoom(value => Math.max(boardZoomMin, value - boardZoomStep))}>−</button>
        <button type="button" aria-label="Сбросить масштаб" onClick={() => setZoom(boardZoomMin)}>{zoom}%</button>
        <button type="button" aria-label="Увеличить масштаб" disabled={zoom >= boardZoomMax}
          onClick={() => setZoom(value => Math.min(boardZoomMax, value + boardZoomStep))}>+</button>
      </div>
      </div>
      <div className={showDeploymentCards ? 'deployment-map-layout' + (verticalDeployment ? ' is-vertical' : '') : undefined}>
      {showDeploymentCards && deploymentCards(nearSeat)}
      <div className={zoom > 100 ? 'board-scroll is-zoomed' : 'board-scroll'} tabIndex={zoom > 100 ? 0 : undefined}
        role="region" aria-label="Область стола">
      {horror && <div className="actions deployment-toolbar" role="status">
        <MapDecision active={connected && (horror.owner === me)} title={'Split · выберите позицию для ' + horror.model.name} />
        <span>{horror.owner === me ? 'Split · выберите позицию для ' + horror.model.name : 'Соперник выставляет ' + horror.model.name}</span>
        {horror.owner === me && <button type="button" disabled={!connected} onClick={() => act({ type: 'placeSplitHorror' })}>Подобрать позицию</button>}
        {placingHorror && error && <span>{error}</span>}
      </div>}
      {coherenceRemoval?.controls}
      {pendingTunnel && <DecisionPrompt title="Surprise Assault · Tunnel Marker"
        detail="Поставьте маркер в пределах 1″ от прибывшего отряда и дальше 3″ от противника."
        active={connected && pendingTunnel.owner === me && !placingTunnel} priority={6}>
        {pendingTunnel.owner === me && !placingTunnel && <button type="button" disabled={!connected}
          onClick={() => { clearSelection(); setTunnelPlacement(pendingTunnel.unit); setError(''); }}>Выбрать место на карте</button>}
      </DecisionPrompt>}
      {placingTunnel && <div className="actions deployment-toolbar" role="status">
        <strong>Кликните по карте, чтобы поставить Tunnel Marker</strong>
        {error && <span role="alert">{error}</span>}
        <button type="button" onClick={() => setTunnelPlacement(undefined)}>К описанию</button>
      </div>}
      {allocation && <div className="actions wound-allocation-toolbar" role="status">
        <strong>{allocation.owner === me ? 'Нажми на подсвеченную модель, чтобы назначить ранение' : 'Соперник выбирает модель для ранения'}</strong>
        {allocation.owner === me && allocation.casualtiesResolved && <span>Уже погибло в этой атаке: {allocation.casualtiesResolved.length}</span>}
        {allocation.owner === me && allocation.remainingCasualties !== undefined &&
          <strong>Предстоит снять моделей: {allocation.remainingCasualties}</strong>}
        {allocation.owner === me && allocation.remainingCasualties === undefined && allocation.provisionalCasualties !== undefined &&
          <span>Ещё потерь по текущим спасброскам без перебросов и защит: {allocation.provisionalCasualties}</span>}
        <span>{models.find(model => model.id === allocation.source)?.unit ?? allocation.source} → {allocation.target}
          {allocation.weapon && ' · ' + allocation.weapon}</span>
      </div>}
      {firingDeckSource && <div className="actions">
        <span>Firing Deck · протяните от транспорта до цели</span>
        <button type="button" onClick={() => setFiringDeckSource(undefined)}>Отменить выбор цели Firing Deck</button>
      </div>}
      <Board attackDraft={attackDraft} woundAllocation={woundAllocation ?? (callousEligible?.size ? {
        eligible: callousEligible, resolved: new Set<string>(),
        select: id => { if (connected) act({ type: 'resolveCallousSacrificeLoss', id }); },
      } : undefined)} coherenceRemoval={coherenceRemoval} pointPlacement={placingTunnel || !!networkExit || !!placingHorror || !!deathstrikeMarker && !!deathstrikeTargetOption(room.snapshot, me, deathstrikeMarker)}
        placeOnSelectedToken={!!(movementOpen && current?.position && !template && !waiting && !pileSelecting &&
          !choosingChargeTarget && !choosingCounterchargeMode && (!openCharge || currentUnit === chargeMoveUnit))}
        onDeleteModels={hoveredId => {
        if (allocation) return true;
        if (callous) {
          const id = hoveredId ?? selected;
          if (connected && id && callousEligible?.has(id)) act({ type: 'resolveCallousSacrificeLoss', id });
          return true;
        }
        if (!connected || !room.snapshot.firstPlayer || room.snapshot.preBattle || room.snapshot.finished || room.snapshot.finalScoring ||
          (room.snapshot.pending && room.snapshot.pending.type !== 'transition')) return false;
        if (coherenceRemoval) {
          const ids = hoveredId ? [hoveredId] : markedForThreat.length ? markedForThreat.map(model => model.id) : selected ? [selected] : [];
          coherenceRemoval.onMark(ids);
          return true;
        }
        const ids = markedForThreat.length ? markedForThreat.map(model => model.id) :
          hoveredId ? [hoveredId] : moveTogether ? guideMembers.map(model => model.id) : [selected];
        const targets = own.filter(model => ids.includes(model.id) && model.position && model.wounds > 0);
        if (!targets.length || targets.length !== ids.length) return false;
        act({ type: 'destroyModels', ids: targets.map(model => model.id) });
        clearSelection();
        return true;
      }} templates={templates} onPasteTemplates={online && actOnTemplates ? entries => actOnTemplates({ type: 'paste', entries }) : undefined}
        onToggleProfile={onToggleProfile} onEscape={clearAnnotations => {
        clearSelection();
        if (stratagemMapTargets) setRosterStratagem(undefined);
        if (clearAnnotations) {
          onClearSecondaryArea?.();
          setAuras({});
          setThreatIds([]);
          setSightId(undefined);
          if (templates.length) actOnTemplates?.({ type: 'clear' });
        }
      }} threatIds={threatIds} sight={sightId ? { id: sightId, roomCode: room.code } : undefined}
        auras={Object.keys(auras).length ? auras : undefined}
        strategyView={!!strategy} rosterHover={strategy && workspace.army ? hoveredSquad : undefined}
        radial={!stratagemMapTargets && radialTarget && radialActions.length ? { id: radialTarget.id, actions: radialActions, dock: strategy ? commandDock : null,
          unavailable: !online ? 'Нет соединения с сервером' : room.snapshot.finished ? 'Партия завершена' :
            room.snapshot.pending ? 'Сначала завершите текущее решение' : !connected ? 'Ожидается ход соперника' : undefined } : undefined}
        snapshot={room.snapshot} viewer={me} hud={hud} painted={painted} zoom={zoom} onZoom={setZoom}
        showLastSight={room.snapshot.phase === 2 && !room.snapshot.pending &&
          !!room.events.at(-1)?.label.includes(' · потеряно ран: ')}
        missionOverlay={<>
          <TerritoryOverlay snapshot={room.snapshot} seat={me} selected={territory} />
          {secondaryGuide && activeSecondary && <SecondaryAreaOverlay guide={secondaryGuide} name={secondaryName ?? activeSecondary.card} />}
          {pickingMission && <BoardNote order={-5}>
            <div className="mission-map-prompt" onPointerDown={event => event.stopPropagation()}
              onClick={event => event.stopPropagation()}>
              <strong>{pickingMission.kind === 'burden' ? 'Burden of Trust' : pickingMission.kind === 'beacon' ? 'Beacon' :
                pickingMission.kind === 'cleanse' ? 'Cleanse' : 'Plunder'}</strong>
              <span>{pickingMission.kind === 'beacon' ? 'Нажмите на токен своего отряда.' :
                pickingMission.kind === 'burden' ? pickingMission.objective !== undefined ?
                  'Выберите отряд для точки «' + activeLayout?.objectives[pickingMission.objective]?.name + '».' :
                  'Выберите точку, затем токен отряда.' :
                  pickingMission.kind === 'plunder' ? 'Выберите подложку.' : 'Выберите точку.'}</span>
              {pickingMission.kind === 'burden' && <button type="button" onClick={finishBurden}>
                Подтвердить · {Object.keys(pickingMission.guards ?? {}).length}
              </button>}
              {pickingMission.kind === 'burden' && pickingMission.objective !== undefined &&
                <button type="button" onClick={() => setMissionPick({ ...pickingMission, objective: undefined })}>
                  Выбрать другую точку
                </button>}
              <button type="button" onClick={() => setMissionPick(undefined)}>Отмена</button>
            </div>
          </BoardNote>}
          {objectivePicks.map(index => {
            const objective = activeLayout?.objectives[index];
            if (!objective) return null;
            const guard = pickingMission?.kind === 'burden' ? pickingMission.guards?.[index] : undefined;
            const name = guard && own.find(model => model.id.startsWith(guard + '-'))?.unit;
            return mapChoice(objective.marker ? [objective.marker] : objectiveAreas(objective)[0] ?? [],
              objective.name + (name ? ' · ' + name : ''), index, () => chooseObjective(index));
          })}
          {plunderPicks.map(index => mapChoice(activeLayout?.terrainAreas?.[index] ?? [], 'Подложка ' + (index + 1),
            'plunder-' + index, () => {
              if (!pickingMission?.unit) return;
              act({ type: 'beginPlunder', unit: pickingMission.unit, area: index });
              setMissionPick(undefined);
            }))}
        </>}
        models={freeEdit ? models : placingRippers ? [...models, ...rippers] : placingMines ? [...models, ...stagedMines] : waiting ? draftBoard : chargeDraft ?? pileDraftBoard ?? revivalBoard ?? models}
        layout={activeLayout} level={level} selected={template?.id ?? selected} inspected={enemy?.id} waypoints={waypoints} destination={destination}
        draftMoves={openCharge || pileStaging ? undefined : reforming ? formationMoves : selectionMoves}
        placementDock={showDeploymentCards ? placementDock : null} placementPreview={placementPreview}
        deploymentIssue={placingMines ? moves => sporeMinePlacementIssue(room.snapshot, mineSources,
          sporeMineTokens(room.snapshot, me, moves.map(move => move.position), mucolid), !!cystSource, mineRange) : waiting ? moves => {
          const [move] = moves;
          const model = unitModels.find(entry => entry.id === move.id);
          return model && placementIssue(model, move.position, move.angle);
        }
          : firstDeployment ? checkDeployment : undefined}
        disembarkGuide={carrier && current && placementPreview ? { carrier, distance: reactiveLanding?.distance ?? raiderDisembarkDistance(room.snapshot,
          carrier.id, current.id.split('-').slice(0, 2).join('-')) ?? disembarkDistance(mode === 'assault' || mode === 'shock' ? 'rapid' : mode),
          issue: position => placementIssue(current, position, placementPreview.angle) } : undefined}
        movementAngle={angle}
        movementGuide={movementGuide}
        movementGuideForDrag={movementGuideForDrag}
        limitDrag={limitDraggedPosition}
        previewFormation={previewDraggedFormation}
        engagementGuide={chargePhase && (room.snapshot.active === me || chargeReaction) ||
          fightMovement?.next === me || fightMove === 'overrun' ? { owner: me, mode: 'combat' } :
          advancePhase && !proximityStaging && !retreatStaging ? { owner: me, mode: 'movement' } : undefined}
        weaponRanges={shootingSelection && rangeModels.length ?
          { snapshot: room.snapshot, models: rangeModels, roomCode: room.code } : undefined}
        chargeGuide={chargeGuide}
        chargeTargets={stratagemMapTargets ? new Set(models.filter(model => stratagemMapTargets.some(target =>
          model.id.startsWith(target.unit + '-'))).map(model => model.id)) :
          retreatSelecting ? new Set(own.filter(model => retreatOptions.some(target => model.id.startsWith(target.unit + '-')))
          .map(model => model.id)) : pileCandidates ?? highlightedChargeTargets}
        selectedChargeTargets={retreatSelecting ? new Set(own.filter(model => retreatUnits.some(unit => model.id.startsWith(unit + '-')))
          .map(model => model.id)) : pileSelecting || pileStaging ? pileSelectedModels : highlightedSelectedTargets}
        chargeNotice={pileSelecting ? (consolidating ? 'Консолидация · выберите ' + (objectives.length ? 'точку' : 'цели в пределах ' + fightMoveTargetRange(true) + '″') :
          'Pile In · выберите цели в пределах ' + fightMoveTargetRange(false) + '″') :
          pileStaging ? (retreatStaging ? 'Fall Back' : proximityStaging ? proximityOption.rule + ' ' + proximityOption.limit + '″' : scoutStaging ? 'Scouts ' + scoutLimit + '″' : consolidating ? 'Консолидация' : 'Pile In') +
            ' · ' + current?.unit + ' · переместите модели' : chargeNotice}
        chargeMoveUnit={freeEdit ? undefined : pileStaging ? currentUnit : chargeMoveUnit}
        chargeDraft={openCharge ? chargeMoves : pileStaging ? formationMoves : undefined}
        showChargeRoute={!!openCharge}
        chargeIssues={chargeValidation?.issues ?? pileSpatial?.issues}
        movementError={movementError}
        legalPilePositions={legalPilePositions}
        readiness={readiness} fightReadyModels={fightReadyModels}
        showFightIssues={pileStaging}
        onMovementPreview={shareMovement}
        remoteMoves={remoteMovement?.version === room.version ? remoteMovement.moves : undefined}
        chargeDock={strategy ? chargeDock : null}
        chargeControls={(pileSelecting || pileStaging) ? <div className="charge-move-actions">
          {piousMarshal && <label><input type="checkbox" checked={piousFervourUnit === currentUnit}
            onChange={event => setPiousFervourUnit(event.target.checked ? currentUnit : undefined)} />
            Pious Fervour · +{piousFervourBonus(room.snapshot, piousMarshal)} Attacks до Pile In</label>}
          {pileSelecting && objectives.map(({ objective, index }) => <button type="button" key={index}
            aria-pressed={pileObjective === index} onClick={() => setPileObjective(pileObjective === index ? undefined : index)}>{objective.name}</button>)}
          {pileSelecting ? <button type="button" disabled={!pileChosen.length && pileObjective === undefined} onClick={() => {
            setPileSelecting(false); setReforming(true);
          }}>{consolidating ? 'Подтвердить цель консолидации' : 'Подтвердить цели Pile In (' + pileChosen.length + ')'}</button> :
            <button type="button" disabled={!connected || (proximityStaging ? proximityPending : !!room.snapshot.pending) || !Object.keys(formationMoves).length}
              onClick={() => submitFormation(Object.values(formationMoves))}>{retreatStaging ? 'Подтвердить Fall Back' : proximityStaging ? 'Подтвердить реактивное перемещение' : scoutStaging ? 'Подтвердить Scouts' : 'Применить перестроение'}</button>}
          {proximityStaging && canRerollBattleFocusReaction(room.snapshot, me, proximityOption.unit) &&
            <button type="button" disabled={!connected || Object.keys(formationMoves).length > 0}
              onClick={() => act({ type: 'rerollBattleFocusReaction', unit: proximityOption.unit })}>
              Superlative Strategist · перебросить D6
            </button>}
          {proximityStaging && canRerollBloodSurge(room.snapshot, me, proximityOption.unit) &&
            <button type="button" disabled={!connected || Object.keys(formationMoves).length > 0}
              onClick={() => act({ type: 'rerollBloodSurge', unit: proximityOption.unit })}>
              {proximityOption.rule === 'Vengeful Surge' || proximityOption.rule === 'Morgog’s Finkin’ Cap'
                ? proximityOption.rule + ' · перебросить D6' : 'Forwards, for Blood! · перебросить Blood Surge'}
            </button>}
          {proximityStaging && proximityOption.synapticGoading && proximityOption.limit && !proximityOption.rerolled &&
            <button type="button" disabled={!connected || Object.keys(formationMoves).length > 0}
              onClick={() => act({ type: 'rerollSynapticGoading', unit: proximityOption.unit })}>Synaptic Goading · перебросить D6</button>}
          <button type="button" onClick={() => {
            setScouting(false); setPileSelecting(false); setPileChosen([]); setReforming(false); setFormationHistory([]);
            setPiousFervourUnit(undefined);
          }}>{proximityStaging || retreatStaging ? 'Закрыть черновик' : scoutStaging ? 'Отменить Scouts' : consolidating ? 'Отменить консолидацию' : 'Отменить Pile In'}</button>
          {(pileAssessment?.error || serverError) && <small role="alert">{serverError || pileAssessment?.error}</small>}
          {pileAssessment?.closerUnitRule && <small>
            {pileAssessment.closerUnitRule} · если модель не приближается к ближайшей вражеской модели, закончите движение как можно ближе к ближайшему вражескому отряду.
          </small>}
          {pileStaging && <small>Красные позиции можно поправить перед подтверждением.</small>}
        </div> : (openCharge || choosingBeforeRoll || choosingCounterchargeMode || rerollChargeButtons.length > 0) && <div className="charge-move-actions">
          {choosingCounterchargeMode ? <>
            {(['defend', 'fray'] as const).flatMap(mode => [[undefined, undefined] as const,
              ...(current ? stratagemDiscounts(room.snapshot, me, current.id, 'heroicIntervention') : [])].map(([discount, source]) => {
              const issue = counterchargeIssue(room.snapshot, me, guideMembers, mode, discount);
              return <button type="button" key={mode + ':' + (discount ?? '')} disabled={!!issue} title={issue ?? (mode === 'defend'
                ? 'Цели — отряды, совершившие чардж в этой фазе'
                : 'Любые цели в пределах 6″, результат броска ограничен 6″')}
                onClick={() => { setChargeMiracle(undefined); setCounterchargeMode(mode); setCounterchargeDiscount(discount); setProtectorPsyker(''); }}>
                {mode === 'defend' ? 'Leap to Defend' : 'Into the Fray'} · {Math.max(0,
                  counterchargeBaseCost(room.snapshot, current?.id ?? '', mode) - Number(!!discount))} CP
                {source ? ' · ' + source.name : ''}
              </button>;
            }))}
            <button type="button" onClick={() => setCounterchargeMode(undefined)}>Отменить выбор</button>
          </> : (choosingBeforeRoll || choosingChargeTarget) ? <>
            {offersTargetedChargeBonus && !combatEmbarkation && <label>
              <input type="checkbox" checked={targetedChargeBonus} onChange={event => {
                setTargetedChargeBonus(event.target.checked);
                setPickedChargeTargets([]);
              }} /> Выбрать цель для особого бонуса перед броском
            </label>}
            {targetsBeforeRoll && !counterMode && current && hasBloodyFury(room.snapshot, current.id) && <label>
              <input type="checkbox" checked={bloodyFury} onChange={event => setBloodyFury(event.target.checked)} /> Bloody Fury
            </label>}
            {targetsBeforeRoll && !counterMode && current && [...harpoonedChargeTargets(room.snapshot, me, current.id)]
              .filter(([unit]) => pickedChargeTargets.includes(unit)).map(([unit, members]) => <label key={unit}>
                <input type="checkbox" checked={harpoonedTarget === unit}
                  onChange={event => setHarpoonedTarget(event.target.checked ? unit : undefined)} />
                Harpooned · {members[0].unit} · +2
              </label>)}
            {!counterMode && raidersDueAvailable && <label>
              <input type="checkbox" checked={raidersDue} onChange={event => setRaidersDue(event.target.checked)} /> Raider’s Due
            </label>}
            {!counterMode && cultRerollAvailable && current && <label>
              <input type="checkbox" checked={cultChargeReroll === current.id}
                onChange={event => setCultChargeReroll(event.target.checked ? current.id : undefined)} /> Tireless Fervour · переброс
            </label>}
            {!counterMode && ourTimeIsNighAvailable && <label>
              <input type="checkbox" checked={ourTimeIsNigh} onChange={event => setOurTimeIsNigh(event.target.checked)} /> Our Time is Nigh (+2)
            </label>}
            {!!protectorPsykers.length && <label>Snarling Protector · Psyker
              <select value={protectorPsykers.some(([unit]) => unit === protectorPsyker) ? protectorPsyker : ''}
                onChange={event => setProtectorPsyker(event.target.value)}>
                <option value="">Без переброса от Psyker</option>
                {protectorPsykers.map(([unit, option]) => <option key={unit} value={unit}>{option.name} · {unit}</option>)}
              </select>
            </label>}
            {choosingBeforeRoll && counterMode && current && miracleOptions(room.snapshot, me, current.id).length > 0 && <label>
              Miracle Die <select value={chargeMiracle ?? ''} onChange={event => setChargeMiracle(event.target.value ? Number(event.target.value) : undefined)}>
                <option value="">Бросить 2D6</option>
                {miracleOptions(room.snapshot, me, current.id).map(die => <option value={die.id} key={die.id}>{die.value}</option>)}
              </select>
            </label>}
            {chargeTargetStratagemIssue && <p role="status">{chargeTargetStratagemIssue}</p>}
            <button type="button" disabled={!connected || (!!room.snapshot.pending && !chargeReaction) ||
                choosingChargeTarget && (!pickedChargeTargets.length || !!chargeTargetStratagemIssue ||
                !!obsessionTarget && !pickedChargeTargets.includes(obsessionTarget))}
              title={obsessionTarget ? 'Цель Lethal Obsession должна остаться среди целей чарджа' : undefined}
              onClick={() => {
                if (choosingBeforeRoll && current) {
                  if (counterMode) act({ type: 'rollCountercharge', id: current.id, mode: counterMode, targets: pickedChargeTargets,
                    discount: counterchargeDiscount, miracle: chargeMiracle,
                    snarlingProtector: protectorPsykers.some(([unit]) => unit === protectorPsyker) ? protectorPsyker : undefined });
                  else act({ type: 'rollCharge', id: current.id, targets: targetsBeforeRoll ? pickedChargeTargets : [], miracle: chargeMiracle,
                    bloodyFury: targetsBeforeRoll && bloodyFury && hasBloodyFury(room.snapshot, current.id) ? true : undefined,
                    harpoonedTarget: harpoonedTarget && pickedChargeTargets.includes(harpoonedTarget) ? harpoonedTarget : undefined,
                    raidersDue: raidersDueAvailable && raidersDue ? true : undefined,
                    cultChargeReroll: cultRerollAvailable && cultChargeReroll === current.id ? true : undefined,
                    ourTimeIsNigh: ourTimeIsNighAvailable && ourTimeIsNigh ? true : undefined });
                  setOurTimeIsNigh(false);
                  setCultChargeReroll(undefined);
                  setDeclaringCharge(false);
                  setCounterchargeMode(undefined);
                } else if (openCharge) {
                  act({ type: 'chooseChargeTargets', id: openCharge.id, targets: pickedChargeTargets });
                }
              }}>
              {choosingBeforeRoll ? 'Бросить 2D6' : 'Подтвердить цели'}{choosingChargeTarget && ' (' + pickedChargeTargets.length + ')'}
            </button>
            {choosingBeforeRoll ? <button type="button" onClick={() => {
              setDeclaringCharge(false);
              setCounterchargeMode(undefined);
            }}>Отменить выбор</button> :
              openCharge && <button type="button" disabled={!connected || !!room.snapshot.pending}
                onClick={() => act({ type: 'finishCharge', id: openCharge.id })}>Завершить без перемещения</button>}
          </> : openCharge && <>
          <button type="button" aria-pressed={chargeGroup} onClick={() => setChargeGroup(!chargeGroup)}>Двигать весь отряд</button>
          <button type="button" disabled={!connected || (!!room.snapshot.pending && !chargeReaction) || !Object.keys(chargeMoves).length}
            onClick={confirmCharge}>Подтвердить чардж</button>
          {!!Object.keys(chargeMoves).length && <button type="button" onClick={() => setChargeHistory(previous => [...previous, {}])}>Сбросить позиции</button>}
          <small>Для обхода препятствия отпустите модель в промежуточной точке и продолжите движение. Ctrl+Z отменяет последний шаг.</small>
          {!!chargeValidation?.issues.size && <small>Наведите на токен с красной обводкой, чтобы увидеть причину.</small>}
          </>}
          {!choosingBeforeRoll && !choosingCounterchargeMode && rerollChargeButtons}
          {serverError && <small role="alert">{serverError}</small>}
        </div>}
        marked={template ? templateGroup.map(model => model.id) : marked}
        rotationGroup={template ? templateGroup : openCharge ? (chargeGroup
          ? own.filter(model => model.id.startsWith(chargeMoveUnit + '-') && model.position && model.wounds > 0)
          : undefined) : rotationGroup}
        followPivot={!template && selectionAvailable ? rotationPivot : undefined}
        markOwner={room.snapshot.firstPlayer ? undefined : me}
        onMark={!stratagemMapTargets && !infiltrationMarker && !placingMines && !placingRippers && !pileSelecting && !pileStaging && !choosingChargeTarget && !openCharge && (selectionAvailable || shootingSelection || chargeSelection ||
          (!!room.snapshot.firstPlayer && !waiting && !reforming && !markRoute)) ? markModels : undefined}
        onRotateTemplate={online && actOnTemplates ? (id, degrees) => {
          const pivot = templates.find(token => token.id === id);
          if (pivot?.position) {
            const members = templates.filter(token => token.group === pivot.group);
            actOnTemplates({ type: 'move', entries: formationPose(members, pivot, pivot.position, degrees) });
          }
        } : undefined}
        onRotate={pileStaging ? (id, degrees) => {
          const model = pileMembers.find(model => model.id === id);
          const position = formationMoves[id]?.position ?? model?.position;
          if (position) previewMove(id, position, rotateAngle(formationMoves[id]?.angle ?? model?.angle ?? 0, degrees));
        } : openCharge ? (id, degrees, position) => {
          const point = position ?? chargeMoves[id]?.position ?? own.find(model => model.id === id)?.position;
          if (point) stageChargeMove(id, point, degrees);
        } : selectionAvailable || waiting ? rotateOnBoard : undefined}
        onTrayDrop={freeEdit ? (id, position) => {
          act({ type: 'editModelFreely', id, position });
          clearSelection();
        } : movementOpen ? droppedOnField : undefined}
        attackOwner={connected && room.snapshot.firstPlayer && !room.snapshot.finished && !room.snapshot.preBattle &&
          !room.snapshot.finalScoring && !room.snapshot.pending &&
          (retainedShotReady || (room.snapshot.fightOnDeath?.length ? activeFightOnDeath(room.snapshot, me).length > 0 :
            !fightMovement && (room.snapshot.phase === 2 && room.snapshot.active === me || fightTurn?.next === me)))
          ? me : undefined}
        onAttackDrop={onPlanAttack && ((attacker, target) => {
          setFiringDeckSource(undefined);
          onPlanAttack(attacker, target, attacker === firingDeckSource);
        })}
        dragOwner={freeEdit || movementOpen && !markRoute && !choosingChargeTarget ? me : undefined}
        arrivalDraft={!freeEdit && waiting ? arriving : undefined}
        onDrop={(id, position, degrees) => {
          const token = templates.find(entry => entry.id === id);
          if (token) {
            const members = templates.filter(entry => entry.group === token.group);
            const entries = formationPose(members, token, position, degrees);
            actOnTemplates?.({ type: 'move', entries });
            return;
          }
          if (freeEdit) {
            const model = own.find(entry => entry.id === id);
            if (model) act({ type: 'editModelFreely', id, position, angle: rotateAngle(model.angle ?? 0, degrees) });
            return;
          }
          if (waiting) {
            const model = unitModels.find(entry => entry.id === id);
            const draft = arriving[id];
            if (model && draft) stageArrival(model, position, rotateAngle(draft.angle ?? 0, degrees));
            return;
          }
          if (openCharge) {
            stageChargeMove(id, position, degrees);
            return;
          }
          const pivot = rotationGroup?.find(model => model.id === id);
          if (selectionAvailable && pivot && (marked.includes(id) || degrees !== 0 || Object.keys(selectionMoves).length)) {
            submitSelection(pivot, position, degrees);
            return;
          }
          const model = own.find(entry => entry.id === id);
          const draftAngle = pileStaging ? formationMoves[id]?.angle : id === selected ? angle : undefined;
          const facing = degrees ? rotateAngle(draftAngle ?? model?.angle ?? 0, degrees) : draftAngle;
          if (reforming) {
            if (currentUnit && id.startsWith(currentUnit + '-')) previewMove(id, position, facing);
            return;
          }
          confirmMove(id, position, facing);
        }} onSelect={id => {
        if (pickingMission?.kind === 'beacon' || pickingMission?.kind === 'burden') {
          const model = own.find(model => model.id === id && model.position && model.wounds > 0);
          if (!model) return;
          const unit = id.split('-').slice(0, 2).join('-');
          if (pickingMission.kind === 'beacon' && beaconChoices.has(unit)) {
            act({ type: 'designateBeacon', unit });
            setMissionPick(undefined);
          } else if (pickingMission.kind === 'burden' && pickingMission.objective !== undefined) {
            setMissionPick({ ...pickingMission, objective: undefined,
              guards: { ...pickingMission.guards, [pickingMission.objective]: unit } });
          }
          return;
        }
        if (stratagemMapTargets && rosterStratagem) {
          const target = stratagemMapTargets.find(enemy => id.startsWith(enemy.unit + '-'));
          if (target) setRosterStratagem({ rule: rosterStratagem.rule, unit: rosterStratagem.unit, enemyTarget: target.unit });
          return;
        }
        if (retreatSelecting) {
          toggleRetreatUnit(id.split('-').slice(0, 2).join('-'));
          return;
        }
        if (freeEdit && own.some(model => model.id === id)) {
          setInspected(undefined);
          setSelected(previous => previous === id ? '' : id);
          return;
        }
        if (placingMines || placingRippers) return;
        if (pileSelecting) {
          if (!pileCandidates?.has(id)) return;
          const unit = id.split('-').slice(0, 2).join('-');
          setPileChosen(previous => previous.includes(unit) ? previous.filter(key => key !== unit) : [...previous, unit]);
          return;
        }
        if (pileStaging) {
          if (pileMembers.some(model => model.id === id)) selectModel(id);
          return;
        }
        if (choosingChargeTarget) {
          if (!highlightedChargeTargets?.has(id)) {
            setError('Выберите подсвеченный отряд противника');
            return;
          }
          setError('');
          const unit = id.split('-').slice(0, 2).join('-');
          setPickedChargeTargets(previous => previous.includes(unit) ? previous.filter(target => target !== unit) : [...previous, unit]);
          return;
        }
        if (templates.some(entry => entry.id === id)) {
          clearSelection();
          if (selectedTemplate !== id) setSelectedTemplate(id);
          return;
        }
        if (!waiting && (selected === id || inspected === id) && !gridDeployment && !marked.length) { clearSelection(); return; }
        if (marked.length) markModels([], false);
        if (own.some(model => model.id === id)) selectModel(id);
        else { clearSelection(); setInspected(id); onFocusUnit?.(id); }
      }} onPlace={position => {
        if (networkChoice && networkExit) {
          const anchor = networkChoice.members[0].position!;
          const placements = networkChoice.members.map(model => ({ id: model.id, angle: model.angle,
            position: { x: position.x + model.position!.x - anchor.x, y: position.y + model.position!.y - anchor.y, z: level },
          }));
          const issue = tunnelNetworkPlacementIssue(room.snapshot, networkChoice.members, placements, networkExit.marker);
          setError(issue ?? '');
          if (!issue) {
            act({ type: 'useTunnelNetwork', unit: networkChoice.unit, origin: networkExit.origin, destination: networkExit.destination, placements });
            setNetworkDraft(undefined);
          }
          return;
        }
        if (placingTunnel) {
          const destination = { ...position, z: 0 };
          const issue = tunnelMarkerPlacementIssue(room.snapshot, me, destination);
          setError(issue ?? '');
          if (!issue) {
            act({ type: 'placeTunnelMarker', position: destination });
            setTunnelPlacement(undefined);
          }
          return;
        }
        if (freeEdit) {
          if (current) {
            act({ type: 'editModelFreely', id: current.id, position: { ...position, z: level } });
            clearSelection();
          }
          return;
        }
        if (placingHorror) {
          const destination = { ...position, z: level };
          const issue = revivalPlacementIssue(room.snapshot, placingHorror.model, destination);
          setError(issue ?? '');
          if (!issue) act({ type: 'placeSplitHorror', position: destination });
          return;
        }
        if (voxBeacon && [...voxBeaconSetups.values()].some(model => model.id === voxBeacon)) {
          const issue = voxRelayBeaconPlacementIssue(room.snapshot, me, position);
          setError(issue ?? '');
          if (!issue) {
            act({ type: 'placeVoxRelayBeacon', id: voxBeacon, position });
            setVoxBeacon(undefined);
          }
          return;
        }
        if (cultInfiltration && infiltrationMarker) {
          const target = { ...position, z: level };
          const issue = cultInfiltrationIssue(me, infiltrationMarker.position, target);
          setError(issue ?? '');
          if (!issue) {
            act({ type: 'resolveCultInfiltration', id: cultInfiltration.id, move: { marker: cultInfiltration.marker, position: target } });
            setCultInfiltration(undefined);
          }
          return;
        }
        if (homerSetup && [...homerSetups.values()].some(model => model.id === homerSetup)) {
          act({ type: 'placeTeleportHomer', id: homerSetup, position });
          setHomerSetup(undefined);
          return;
        }
        if (deathstrikeMarker && deathstrikeTargetOption(room.snapshot, me, deathstrikeMarker)) {
          act({ type: 'placeDeathstrikeTarget', id: deathstrikeMarker, position });
          setDeathstrikeMarker(undefined);
          return;
        }
        if (summonMarker && summonOffers.some(marker => marker.id === summonMarker)) {
          const target = { ...position, z: level };
          const issue = summonTheCultPlacementIssue(room.snapshot, me, target, summonMarker);
          setError(issue ?? '');
          if (!issue) { setSummonMarker(undefined); act({ type: 'resolveSummonTheCult', relocation: { id: summonMarker, position: target } }); }
          return;
        }
        if (cultOffer && cultOfferUnit === cultOffer.unit) {
          const issue = cultAmbushPlacementIssue(room.snapshot, me, position);
          setError(issue ?? '');
          if (!issue) { setCultOfferUnit(undefined); act({ type: 'resolveCultAmbush', unit: cultOffer.unit, use: true, marker: position }); }
          return;
        }
        if ((sigil || specialIngress) && current) { stageArrival(current, { ...position, z: level }, angle); return; }
        if (choosingChargeTarget || pileSelecting) return;
        if (placingRevived && revivalDraft) {
          const target = { ...position, z: level };
          const issue = relocation ? inevitableDeathDestinationIssue(room.snapshot, revivalTarget.model, target) :
            revivalDraft.ability === 'placeWillOfIron' ? willOfIronPlacementIssue(room.snapshot, revivalTarget.model, target) :
            revivalPlacementIssue(room.snapshot, revivalTarget.model, target);
          setError(issue ?? '');
          if (!issue) setRevivalDraft({ ...revivalDraft, position: target });
          return;
        }
        if (placingRippers && infectionSource && infection?.count) {
          if (ripperPositions.length === infection.count) return;
          const positions = [...ripperPositions, { ...position, z: level }];
          const issue = parasiticInfectionPlacementIssue(room.snapshot, infectionSource, infection.victim,
            ripperSwarmTokens(room.snapshot, me, positions), positions.length === infection.count);
          setError(issue ?? '');
          if (!issue) setRipperPositions(positions);
          return;
        }
        if (placingMines) {
          const positions = gridPositions(minePreview, { ...position, z: level });
          const issue = sporeMinePlacementIssue(room.snapshot, mineSources, sporeMineTokens(room.snapshot, me, positions, mucolid), !!cystSource, mineRange);
          setError(issue ?? '');
          if (!issue) setMineDraft({ ...mineDraft, positions });
          return;
        }
        if (inspected) onFocusUnit?.('');
        setInspected(undefined);
        if (!movementOpen || !current) return;
        const target = { ...position, z: level };
        if (openCharge && !markRoute) {
          stageChargeMove(current.id, target);
          return;
        }
        if (selectionAvailable && (groupMarked || rotationPivot && rotationGroup?.length) && guideAnchor?.position && !manualStepAvailable(current.id)) {
          const pivot = rotationGroup?.find(model => model.id === rotationPivot) ?? guideAnchor;
          if (Object.keys(selectionMoves).length && !rotationPivot) submitFormation(Object.values(selectionMoves));
          else submitSelection(pivot, target);
          return;
        }
        if (markRoute) {
          if (waypoints.length < 30) {
            const step = cappedPlacement(current.id, target, waypoints, moveTogether);
            setWaypoints([...(step.waypoints ?? []), step.position]);
          }
          return;
        }
        if (angle !== undefined && (!Number.isFinite(angle) || angle < 0 || angle > 360)) {
          setError('Укажите угол от 0 до 360 градусов');
          return;
        }
        if (waiting) {
          stageArrival(current, target, angle);
          return;
        }
        if (canDeployGrid && gridDeployment && !destination) {
          placeGrid(current.id, target);
          return;
        }
        if (reforming) previewMove(current.id, target);
        else confirmMove(current.id, target);
      }} />
      </div>
      {showDeploymentCards && deploymentCards(farSeat)}
      </div>
      {showDeploymentCards && <div ref={setPlacementDock} className="deployment-feedback-slot" />}
      </div>
      </BoardNotes.Provider>
      {strategy && workspace.army && <StrategyRoster enemy readiness={readiness} snapshot={room.snapshot} me={me} selected={selection}
        select={strategy.select} highlight={highlightSquad} />}
      {strategy && <div ref={setProfiles} className="strategy-profiles" />}
      {strategy && dock === 'journal' && <aside className="strategy-journal">
        <button type="button" onClick={() => setDock(undefined)}>Закрыть журнал</button>
        <MatchJournal room={room} connected={connected} act={act} inline />
      </aside>}
      <FloatingDice dock={strategy || showDeploymentCards ? { visible: dock === 'dice', set: setDock } : undefined} key={room.code} openFor={overwatchActive ? cpTurn(room.snapshot) : undefined}>
        <ModelDice model={diceModel} snapshot={room.snapshot} me={me} connected={online} act={act} />
        <SharedDice snapshot={room.snapshot} player={me === 1 ? 2 : 1} me={me} connected={online} act={act} />
      </FloatingDice>
      </div>
      {strategy && <div data-compact={!workspace.notes || undefined} className="strategy-notes" role="group" aria-label="Подсказки поля">
        <div ref={setNotes} className="strategy-note-list" />
      </div>}
      {strategy && <div className="strategy-selection" aria-label="Сводка выбора">
        <div><small>{selection.length > 1 ? 'Группа' : focused?.unit ?? 'Стол'}</small>
          <strong>{selection.length > 1 ? 'Моделей · ' + selection.length : focused?.name ?? 'Выберите модель'}</strong></div>
        {!!selection.length && <>
          <div><small>Осталось ран</small>{woundControls ?? <span>{selection.reduce((n,m) => n + m.wounds, 0)} / {selection.reduce((n,m) => n + m.maxWounds, 0)}</span>}</div>
          <div><small>Движение</small>{Math.min(...selection.map(m => m.movement))}″</div>
          <div title="Базовая сумма без модификаторов"><small>Базовый OC</small>{selection.reduce((n,m) => n + m.oc, 0)}</div>
        </>}
        <div className="strategy-command-slot">
          <small>{room.snapshot.finished ? 'Партия завершена' : room.snapshot.finalScoring ? 'Итоговый счёт' :
            room.snapshot.preBattle ? 'Предбоевые действия' :
            phases[room.snapshot.phase] + (room.snapshot.active === me ? ' · Мой ход' : ' · Ход соперника')}</small>
          {!room.snapshot.pending && !room.snapshot.finished && !room.snapshot.finalScoring && (
            choosingChargeTarget && eligibleTargets ? <span className="combat-step" role="status">
              Цели чарджа · выбрано {selectedTargetUnits.size} из {eligibleTargets.size}
            </span> : fightMovement?.next ? <span className="combat-step" role="status">
              {fightMovement.step === 'pileIn' ? 'Сближение' : 'Консолидация'} · {fightMovement.next === me ? 'Ваша очередь' : 'Очередь соперника'}
            </span> : fightTurn?.next ? <span className="combat-step" role="status">
              {fightTurn.next === me ? 'Выберите отряд' : 'Выбирает соперник'} · доступно {fightTurn.selectable.length}
            </span> : null)}
          <div ref={setCommandDock} />
          <div className="combat-controls" ref={setChargeDock} />
        </div>
        {!!selection.length && <button type="button" onClick={clearSelection}>Снять выбор</button>}
        <div><small>Миссия</small>{strategy.mission ?? activeLayout?.name ?? 'Свободная партия'}</div>
      </div>}
      <details className="map-action-panel">
      <summary>Прочие настройки</summary>
        <div className="actions" role="group" aria-label="Вид поля">
          {(Object.keys(hudPresets) as HudPreset[]).map(id => <button type="button" key={id} aria-pressed={hud === id}
            onClick={() => setHud(id)}>{hudPresets[id].label}</button>)}
        </div>
        <label><input type="checkbox" checked={painted} onChange={event => setPainted(event.target.checked)} /> Фактура стола</label>
        <p className="map-terrain-legend">Контуры террейна и отметки высоты показывают игровые границы. Фактура на правила не влияет.</p>
      {current?.position && current.wounds > 0 && room.snapshot.firstPlayer && room.snapshot.setup &&
        !room.snapshot.finished && !room.snapshot.finalScoring && !room.snapshot.preBattle &&
        (!room.snapshot.pending || room.snapshot.pending.type === 'transition') &&
        <ReserveTransfer key={currentUnit} id={current.id} connected={connected} act={act} />}
      {canDeployGrid && gridDeployment && <p className="ruler-help">Выберите место для первой модели. Q/E поворачивают сетку на {rotationStep}°.</p>}
      {canInfiltrate && <p className="ruler-help">
        Infiltrators · вне своей зоны можно выставиться дальше {infiltratorClearance}″ по горизонтали от зоны противника и всех его моделей.
      </p>}
      {firstDeployment && current && !gridDeployment &&
        <p className="ruler-help">Q/E поворачивают выбранную модель на {rotationStep}°.</p>}
      {(!firstDeployment && selectionAvailable && markedModels.length > 1) && <label>
        Моделей в ряду <input type="number" min="1" max="600" placeholder="Авто" value={rowCount}
          onChange={event => setRowCount(event.target.value)} />
      </label>}
      {selectionAvailable && !!markedModels.length && <div className="actions selection-actions">
        {!!markedModels.length && <>
          <span>Выделено моделей: {markedModels.length} · 1–6 — моделей в ряду · Q / E — поворот</span>
          <button type="button" onClick={() => markModels([], false)}>Снять выделение</button>
          {markedModels.length > 1 && <button type="button" disabled={!validRowCount}
            onClick={() => arrangeMarkedModels()}>Выстроить выделенные по рядам</button>}
        </>}
        {!!markedModels.length && <>
          <span>Отпустите ЛКМ, чтобы переместить выделенные модели</span>
          <button type="button" disabled={!Object.keys(selectionMoves).length}
            onClick={() => { setSelectionMoves({}); setRotationPivot(undefined); }}>Отменить черновик</button>
        </>}
      </div>}
      {current && <div className="actions" key={current.id}>
        <label>Осталось ран <input key={current.wounds} type="number" min="0" max={current.maxWounds} defaultValue={current.wounds}
          disabled={!connected || !!room.snapshot.pending && room.snapshot.pending.type !== 'transition'}
          onBlur={event => {
            const wounds = event.target.valueAsNumber;
            if (Number.isInteger(wounds) && wounds >= 0 && wounds <= current.maxWounds && wounds !== current.wounds) {
              act({ type: 'setWounds', id: current.id, wounds });
            } else event.target.value = String(current.wounds);
          }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /> / {current.maxWounds}</label>
        {room.snapshot.firstPlayer && !room.snapshot.finished && !room.snapshot.finalScoring &&
          <label><input type="checkbox" checked={!!current.battleShocked} disabled={!connected || !!room.snapshot.preBattle ||
            !!room.snapshot.pending && room.snapshot.pending.type !== 'transition'}
            onChange={event => act({ type: 'setBattleShock', id: current.id, shocked: event.target.checked })} />Боевой шок отряда</label>}
        <label>Текущий OC <input key={current.oc} type="number" min="0" max="100" defaultValue={current.oc}
          disabled={!connected} onBlur={event => {
            const oc = Number(event.target.value);
            if (event.target.value && Number.isInteger(oc) && oc >= 0 && oc <= 100 && oc !== current.oc) {
              act({ type: 'setModelOC', id: current.id, oc });
            } else event.target.value = String(current.oc);
          }} /></label>
        <button disabled={!connected || current.wounds === 0} onClick={() => act({ type: 'setWounds', id: current.id, wounds: current.wounds - 1 })}>− рана</button>
        <button disabled={!connected || current.wounds === current.maxWounds} onClick={() => act({ type: 'setWounds', id: current.id, wounds: current.wounds + 1 })}>+ рана</button>
        {movementMode !== 'blocked' && <label>Исключение движения <input value={override}
          onChange={event => setOverride(event.target.value)} maxLength={200} /></label>}
        {movementMode === 'exception' && !movementOpen && <span>Для специального перемещения укажите основание.</span>}
        {movementOpen && current.shape !== 'round' && <label>Поворот, ° <input type="number" min="0" max="360" step={rotationStep}
          value={angle ?? current.angle ?? 0} onChange={event => setAngle(Number(event.target.value))} /></label>}
        {movementOpen && current.position && <button type="button" aria-pressed={markRoute}
          onClick={() => setMarkRoute(!markRoute)}>{markRoute ? 'Выбрать точку назначения' : 'Добавлять точки маршрута'}</button>}
        {current.position && canMoveUnit && !reforming && !openCharge && <label>
          <input type="checkbox" checked={moveTogether} onChange={event => setMoveTogether(event.target.checked)} />Перенести весь отряд
        </label>}
        {current.position && canMoveUnit && !openCharge && !pileStep && !room.snapshot.finished && !room.snapshot.finalScoring && <>
          <button type="button" aria-pressed={reforming} onClick={() => {
            setReforming(!reforming);
            setFormationHistory([]);
            setMoveTogether(false);
          }}>{reforming ? 'Отменить перестроение' : 'Перестроить отряд'}</button>
          {reforming && <>
            <span>Моделей в черновике: {Object.keys(formationMoves).length}</span>
            <button type="button" disabled={!Object.keys(formationMoves).length}
              onClick={() => submitFormation(Object.values(formationMoves))}>Применить перестроение</button>
          </>}
        </>}
        {current.position && !room.snapshot.firstPlayer && room.snapshot.setup?.redeployment?.next === me && !room.snapshot.setup.redeployment.plan &&
          <button disabled={!connected || !override.trim()} onClick={() => act({
            type: 'redeployToReserves', id: current.id, note: override.trim(),
          })}>Передислоцировать отряд в резерв</button>}
        {movementOpen && current.position && waypoints.length < 30 && (waypoints.at(-1)?.z ?? current.position.z ?? 0) !== level &&
          <button type="button" onClick={() => {
            const from = waypoints.at(-1) ?? current.position!;
            const step = cappedPlacement(current.id, { ...from, z: level }, waypoints, moveTogether);
            if ((step.position.z ?? 0) !== (from.z ?? 0)) setWaypoints([...(step.waypoints ?? []), step.position]);
          }}>Добавить подъём или спуск</button>}
        {waypoints.length > 0 && <button type="button" onClick={() => setWaypoints([])}>Очистить точки</button>}
        {movementOpen && current.position && !waiting && !reforming && !groupMarked && <>
          <span>{manualStepAvailable(current.id) ? 'Отпускайте модель в промежуточных точках. Когда закончили путь, нажмите «Завершить движение».' : 'Перетащите модель или нажмите на точку назначения'}</span>
          <button type="button" disabled={!destination}
            onClick={() => { setDestination(undefined); setRotationPivot(undefined); }}>Отменить перемещение</button>
        </>}
        {current.position && !firstDeployment && room.snapshot.manualMovementDraft!==currentUnit && <button disabled={!connected || !!proximityReady} onClick={() =>
          act({ type: 'checkUnit', id: current.id, override: override.trim() || undefined })}>
          {currentUnit && room.snapshot.proximityMoveDraft?.includes(currentUnit) ? 'Завершить движение отряда' : 'Проверить строй отряда'}
        </button>}
      </div>}
      <ObjectiveStatus snapshot={room.snapshot} me={me} act={connected ? act : undefined} />
      {downloadRoster}
      {activeLayout && <TerrainMeasurements layout={activeLayout} hasModelsOnBoard={models.some(model => !!model.position)}
        disabled={!connected || !!room.snapshot.pending} editable={!room.snapshot.finished && !room.snapshot.finalScoring} act={act} />}
      {otherSettings}
      {destination && !rotationPivot && !!routeIssues.length && <p className="route-warning" role="status">{routeIssues.join(' · ')}</p>}
      </details>
    </div>}
  </>;
}
