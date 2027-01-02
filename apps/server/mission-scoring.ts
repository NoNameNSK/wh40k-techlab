import { punishmentDeparturePoints, secondaryCardMaximum, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { decisionHistory, endOfBattlePrimaryOption, primaryScoringOption, secondaryScoringOptions } from './mission-options.ts';
import { recordMissionVP } from './match.ts';
import type { MissionScoringTiming } from './mission-scoring-hook.ts';

type HistoryEvent = RoomEvent & { after?: Snapshot; before?: Snapshot };
export type MissionAward = { player: Seat; category: 'primary' | 'secondary'; round: number; delta: number; source: string; reason?: string };

export function awardMissionsAtTransition(state: Snapshot, timing: MissionScoringTiming, events: HistoryEvent[],
  turnStart?: Snapshot, previousTurnStart?: Snapshot, deferOpponentSecondaries = false): MissionAward[] {
  if (!state.firstPlayer || state.finished || state.preBattle || !state.missions?.players) return [];
  const opening = turnStart ?? state;
  const result: MissionAward[] = [];

  function grant(player: Seat, category: MissionAward['category'], points: number, source: string, reason?: string) {
    if (points <= 0) return;
    const score = (state.scores ??= {})[player] ??= { primary: 0, secondary: 0, cp: 0 };
    score[category] += points;
    recordMissionVP(state, player, category, points);
    result.push({ player, category, round: state.round, delta: points, source, reason });
  }

  if (timing === 'battle') {
    for (const seat of [1, 2] as const) {
      const bonus = endOfBattlePrimaryOption(state, seat);
      if (bonus) grant(seat, 'primary', bonus.points, bonus.mission, bonus.reason);
    }
    return result;
  }
  const player = state.active;
  if (timing !== 'opponent-secondary') {
    const primaryMission = state.missions.players[player].primary;
    const history = decisionHistory(events, state, player);
    const prior = primaryScoringOption(state, player, opening, history, previousTurnStart);
    if (prior) grant(player, 'primary', prior.value - (state.scores?.[player]?.primary ?? 0),
      primaryMission, prior.reason?.replace(/ · окно [^·]+$/, ''));
  }
  if (timing === 'command') return result;
  if (timing === 'turn') {
    const opponent: Seat = player === 1 ? 2 : 1;
    const limits = state.missions.pack.scoring;
    const points = Math.min(punishmentDeparturePoints(state, opponent),
      (limits?.primaryMax ?? 45) - (state.scores?.[opponent]?.primary ?? 0),
      (limits?.primaryPerRound ?? 15) - (state.scoringByRound?.[opponent]?.[String(state.round)]?.primary ?? 0));
    grant(opponent, 'primary', points, 'Punishment', 'Condemned отряд покинул поле');
  }

  const opponentSeat: Seat = player === 1 ? 2 : 1;
  const waitingForActive = deferOpponentSecondaries ||
    (timing === 'turn' && state.pending?.type === 'transition' && state.pending.opponentSecondariesPending);
  for (const seat of [player, opponentSeat]) {
    if (timing === 'opponent-secondary' ? seat === player : waitingForActive && seat !== player) continue;
    const mission = state.missions.players[seat];
    if (!mission) continue;
    for (const option of secondaryScoringOptions(state, seat, opening)) {
      // Achieving Secondary Missions is optional. A player may keep a
      // Tactical card active instead of taking the currently available VP.
      // The explicit refusal is local to this end-of-turn window.
      if (state.pending?.type === 'transition' && state.pending.declinedSecondaries?.[seat]?.includes(option.card)) continue;
      const limits = state.missions.pack.scoring;
      const total = state.scores?.[seat]?.secondary ?? 0;
      const roundTotal = state.scoringByRound?.[seat]?.[String(state.round)]?.secondary ?? 0;
      const cardMaximum = secondaryCardMaximum(state.missions.pack, mission.mode) ?? (mission.mode === 'fixed' ? 20 : Infinity);
      const points = Math.min(option.points, (limits?.secondaryMax ?? 45) - total,
        (limits?.secondaryPerRound ?? Infinity) - roundTotal,
        cardMaximum - (mission.earned[option.card] ?? 0));
      if (points <= 0) continue;
      mission.earned[option.card] = (mission.earned[option.card] ?? 0) + points;
      (mission.scoredAt ??= {})[option.card] = state.round * 2 + player;
      if (mission.mode === 'tactical') {
        mission.active = mission.active.filter(card => card !== option.card);
        mission.spent.push(option.card);
      }
      const name = state.missions.pack.secondary.find(card => card.id === option.card)?.name ?? option.card;
      grant(seat, 'secondary', points, name, option.reason);
    }
  }
  return result;
}
