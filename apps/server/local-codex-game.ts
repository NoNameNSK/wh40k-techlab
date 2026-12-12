import { randomUUID } from 'node:crypto';
import { candidates, decisionHistory } from './ai-policy.ts';
import { codexGame, codexShouldDecide } from './codex-game.ts';
import { MatchError } from './match.ts';
import { outOfPhaseChargeOptions, type Command, type Layout, type MissionPack, type Room, type Snapshot } from '@techlab/protocol';

const lockedActions = new Set(['proposeScore', 'roll', 'rerollDice', 'clearDice', 'setRosterDetachments']);
export function localCodexState(room: Room, view: Snapshot, missions?: MissionPack) {
  // These choices can be owed by the non-active side without an approval object.
  const reactionOwner = !view.pending && !view.attackRollWindow && !view.stratagemTaxWindow &&
    !view.deadlyDemise?.length && !view.deadlyDemiseDamage?.length && !view.proximityMove
    ? (view.outOfPhaseCharge && outOfPhaseChargeOptions(view).length ? view.outOfPhaseCharge.owner : undefined)
      ?? view.chargeBattleShock?.owner ?? view.chargeImpacts?.[0]?.owner ?? view.postShotChoice?.[0]?.owner
    : undefined;
  const ready = room.attackReview === undefined &&
    (reactionOwner === undefined ? codexShouldDecide(view, missions) : reactionOwner === 2);
  return { code: room.code, version: room.version, round: view.round, phase: view.phase, active: view.active,
    state: view.finished ? 'finished' : ready ? 'codex' : 'player', scores: view.scores };
}
export function localCodexGame(room: Room, view: Snapshot, layouts: Layout[], missions?: MissionPack, opening?: Snapshot) {
  const game = codexGame(room, view, layouts, missions, opening);
  const state = localCodexState(room, view, missions);
  function command(payload: unknown): Command {
    if (state.state !== 'codex') throw new MatchError('Сейчас требуется решение игрока или партия окончена', 409);
    const type = typeof payload === 'object' && payload !== null && 'type' in payload ? payload.type : undefined;
    if (type === 'endMatch') {
      if (!view.finalScoring || view.pending || view.active !== 2)
        throw new MatchError('Codex может предложить итог только после штатного финального подсчёта');
      return { id: randomUUID(), version: room.version, action: { type, reason: 'Завершены пять боевых раундов' } };
    }
    const parsed = game.makeCommand(payload);
    if (lockedActions.has(parsed.action.type)) throw new MatchError('Локальный Codex не может вручную изменять счёт, броски или ростер');
    return parsed;
  }
  function choices() {
    if (state.state !== 'codex') return [];
    if (view.finalScoring && !view.pending) return [{action:{type:'endMatch'},reason:'Пять раундов завершены; итог начисляет движок'}];
    const offered = candidates({state:view, actor:2, layouts, missions, turnStart:opening ?? view,
      profile:'territory', automaticMissionScoring:true, ...decisionHistory(room.events,view,2)});
    const unique = new Map<string,number>();
    return offered.flatMap(decision => {
      const action = decision.action;
      if (lockedActions.has(action.type) || action.type==='endMatch') return [];
      const key = action.type + ':' + ('id' in action && typeof action.id === 'string' ? action.id.split('-').slice(0,2).join('-') : '');
      const n = unique.get(key) ?? 0;
      if (n >= 2) return [];
      unique.set(key,n+1);
      return [decision];
    }).slice(0,12);
  }
  return { ...game, state, command, choices };
}
