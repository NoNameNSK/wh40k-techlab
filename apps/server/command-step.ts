import { initial, manualStratagemAllowsOffBoard, manualStratagemCards, manualStratagemTargets, manualStratagemUsageIssue, phases,
  type Command, type Layout, type MissionPack, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from './match.ts';
import { withCurrentTerrain } from './configuration.ts';
import { enrichGdcRoster, enrichRegisteredRoster, shadowAssignmentRoster } from './roster.ts';
import { armyReference, detachmentSelection, gscDetachmentIssue } from './army-reference.ts';
import { awardMissionsAtTransition, type MissionAward } from './mission-scoring.ts';
import { withMissionScoring } from './mission-scoring-hook.ts';

/** Shared rules pipeline. Persistence, idempotency, authentication and rollback are
 * the caller's concern. No database access or player-policy decisions live here. */
export type HistoricalSnapshot = {version:number; after:Snapshot; before_state:Snapshot|null};
export type CommandStepOptions = {
  snapshot: Snapshot;
  events: RoomEvent[];
  actor: Seat;
  action: Command['action'];
  layouts: Layout[];
  missionPack?: MissionPack;
  withMovementTraits?: (state: Snapshot) => Snapshot;
  turnStart: (round:number, seat:Seat) => Promise<Snapshot|undefined>;
  historicalSnapshots: (versions:number[]) => Promise<Map<number,HistoricalSnapshot>>;
};
export async function executeCommandStep(options: CommandStepOptions) {
  const {events, actor, layouts, missionPack, turnStart, historicalSnapshots,
    withMovementTraits = state => state} = options;
  const currentTerrain = (state:Snapshot) => withCurrentTerrain(state, layouts.find(layout => layout.id === state.layout?.id));
  let current = currentTerrain(options.snapshot);
  let action = options.action;
  if (action.type === 'recordManualStratagem') {
    const { name, cost } = action;
    const reference = await armyReference(current.armies?.[actor], current.rosterDetachments?.[actor], current.armyFactions?.[actor]);
    const card = manualStratagemCards(reference, current, actor).find(card => card.name === name && card.cost === cost);
    if (!card) {
      throw new MatchError('Выберите стратагему текущей фазы и её стоимость из каталога вашего ростера');
    }
    const allowOffBoard = manualStratagemAllowsOffBoard(card);
    const candidates = manualStratagemTargets(current, actor, name, allowOffBoard);
    const issue = manualStratagemUsageIssue(current, actor, card,
      action.units.map(id => candidates.has(id) ? id : id.split('-').slice(0, 2).join('-')));
    if (issue) throw new MatchError(issue);
    action = { ...action, allowOffBoard: allowOffBoard ? true : undefined };
  }
  const checkGsc = async (seat: Seat, pointLimit?: number, dispositions?: readonly string[]) => {
    const issue = await gscDetachmentIssue(current.armies?.[seat], current.rosterDetachments?.[seat],
      current.armyFactions?.[seat], pointLimit, dispositions ?? current.armyDispositions?.[seat]);
    if (issue) throw new MatchError(issue);
  };
  const knownLimit = current.setup?.formations?.[1]?.pointLimit ?? current.setup?.formations?.[2]?.pointLimit ??
    current.setup?.privateFormations?.[1]?.pointLimit ?? current.setup?.privateFormations?.[2]?.pointLimit ??
    (/incursion/i.test(current.missions?.pack.name ?? '') ? 1000 : undefined);
  if (action.type === 'setRoster') {
    action = { ...action, roster: await enrichRegisteredRoster(action.roster) };
    const issue = await gscDetachmentIssue(action.roster, action.detachments, action.armyFaction, knownLimit, action.dispositions);
    if (issue) throw new MatchError(issue);
  }
  if (action.type === 'chooseDisposition' && !current.firstPlayer) await checkGsc(actor, knownLimit, [action.disposition]);
  if (action.type === 'setRosterDetachments' && !current.firstPlayer) {
    const issue = await gscDetachmentIssue(current.armies?.[actor], action.detachments, current.armyFactions?.[actor],
      knownLimit, current.armyDispositions?.[actor]);
    if (issue) throw new MatchError(issue);
    const selection = await detachmentSelection(current.armies?.[actor], action.detachments, current.armyFactions?.[actor]);
    if (!selection.ready) {
      if (selection.unavailable) throw new MatchError('Каталог детачментов временно недоступен');
      if (selection.conflicts?.length) throw new MatchError('Повторяются уникальные теги детачментов: ' + selection.conflicts.join('; '));
      throw new MatchError(selection.invalid.length ?
        'Детачменты не найдены в каталоге фракции: ' + selection.invalid.join(', ') :
        'Выберите хотя бы один детачмент из каталога фракции');
    }
    action = { ...action, detachments: selection.selected };
  }
  if (action.type === 'readyForFirstTurn' && !current.firstPlayer && current.armies?.[1]?.length && current.armies?.[2]?.length) {
    await Promise.all(([1, 2] as const).map(seat => checkGsc(seat, knownLimit)));
    const checks = await Promise.all(([1, 2] as const).map(seat =>
      detachmentSelection(current.armies?.[seat], current.rosterDetachments?.[seat], current.armyFactions?.[seat])));
    if (checks.some(check => check.unavailable)) throw new MatchError('Каталог детачментов временно недоступен');
    if (checks.some(check => !check.ready)) throw new MatchError('До первого хода обе армии должны выбрать детачменты из каталога');
    current = { ...current, rosterDetachments: { 1: checks[0].selected, 2: checks[1].selected } };
  }
  const formationRosters: NonNullable<Snapshot['armies']> = {};
  if (action.type === 'declareFormation' && current.armies?.[actor]) {
    const format = action.formation.pointLimit ?? knownLimit;
    await checkGsc(actor, format);
    const opponent: Seat = actor === 1 ? 2 : 1;
    if (current.setup?.privateFormations?.[opponent]) await checkGsc(opponent, format);
    current = { ...current, armies: { ...current.armies, [actor]: await enrichGdcRoster(current.armies[actor]) } };
    for (const seat of [1, 2] as const) {
      const choices = (seat === actor ? action.formation : current.setup?.privateFormations?.[seat])?.shadowAssignments;
      const roster = current.armies?.[seat];
      if (choices?.length && roster) formationRosters[seat] = await shadowAssignmentRoster(roster, choices, current.rosterDetachments?.[seat] ?? []);
    }
  }
  const awardsByWindow = new Map<string, MissionAward[]>();
  const closingTurn = current.phase === phases.length - 1 && current.pending?.type === 'transition' &&
    !current.pending.reaction && !current.pending.missionsSettled && (action.type === 'approve' || action.type === 'settleTurnMissions');
  const needsKillHistory = action.type === 'scoreSecondary' && ['no-prisoners', 'overwhelming-force'].includes(action.card);
  const opening = closingTurn || needsKillHistory ? await turnStart(current.round, current.active) : undefined;
  const previousRound = current.round - Number(current.firstPlayer === current.active);
  const previousOpening = closingTurn && current.round >= 2 ?
    await turnStart(previousRound, current.active === 1 ? 2 : 1) : undefined;
  // Legacy Secure Asset and Vanguard bot actions identify the selected
  // unit/area in a generated event label. Recover their actual before/after
  // snapshots; never credit a replacement or an action in the wrong phase.
  const legacyPrimary = current.missions?.players?.[current.active]?.primary;
  const legacyVersions = closingTurn && (legacyPrimary === 'Secure Asset' || legacyPrimary === 'Vanguard Operation')
    ? events.filter(event => !event.voided && event.actor === current.active && event.actionType === 'setUnitAction' &&
        (legacyPrimary === 'Secure Asset'
          ? event.label.includes(' · Экшен · ИИ: Secure Asset · цель ') &&
            event.label.endsWith(' · ход ' + current.round + ':' + current.active)
          : event.label.includes(' · Экшен · ИИ: Vanguard Operation · unit ') &&
            event.label.endsWith(' · turn ' + current.round + ':' + current.active))).map(event => event.version)
    : [];
  const legacySnapshots = legacyVersions.length ? await historicalSnapshots(legacyVersions) : undefined;
  const scoringHistory = legacySnapshots ? events.map(event => {
    const historical = legacySnapshots.get(event.version);
    return historical ? { ...event, after: historical.after, before: historical.before_state ?? undefined } : event;
  }) : events;
  const result = withMissionScoring((state, timing) => {
    const recorded = awardMissionsAtTransition(state, timing, scoringHistory, opening && currentTerrain(opening),
      previousOpening && currentTerrain(previousOpening));
    awardsByWindow.set(timing, recorded);
    return recorded.map(({ player, source, delta, reason }) => 'Авто VP · Игрок ' + player + ' · ' + source +
      ' · +' + delta + ' VP' + (reason && !reason.startsWith(source) ? ' · ' + reason : ''));
  }, () => applyAction(withMovementTraits(current), events, actor, action, layouts, missionPack,
    false, false, false, undefined, undefined, formationRosters, [1, 2], false, opening));
  const awards = [...awardsByWindow.values()].flat();
  return { before:current, result, awards };
}

export function scoreChanges(round: number, before: Snapshot['scores'], after: Snapshot['scores'], awards: MissionAward[] = []): RoomEvent['vp'] {
  const changes = ([1, 2] as const).flatMap(player => (['primary', 'secondary'] as const).flatMap(category => {
    const delta = (after?.[player]?.[category] ?? 0) - (before?.[player]?.[category] ?? 0) -
      awards.filter(award => award.player === player && award.category === category).reduce((sum, award) => sum + award.delta, 0);
    return delta ? [{ player, category, round, delta }] : [];
  }));
  return awards.length || changes.length ? [...awards, ...changes] : undefined;
}
