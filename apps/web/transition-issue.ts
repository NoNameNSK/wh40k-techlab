import { canSelectArchonsWill, canSelectFulgrimMode, canSelectHyperAdaptation, canSelectRaiderMode,
  type Seat, type Snapshot } from '@techlab/protocol';

export function transitionBlock(state: Snapshot, me: Seat) {
  const owner = ([1, 2] as const).find(seat => canSelectHyperAdaptation(state, seat));
  if (owner) return owner === me ? 'Выберите Hyper-adaptation' : 'Соперник выбирает Hyper-adaptation';
  if (state.phase !== 0 || state.active !== me || state.floatingDeathDamage ||
      state.deadlyDemise?.length || state.deadlyDemiseDamage?.length) return;
  const models = state.models ?? [];
  if (models.some(m => m.owner !== me && canSelectFulgrimMode(state, m.owner, m.id)))
    return 'Дождитесь выбора способности Fulgrim';
  if (models.some(m => canSelectRaiderMode(state, me, m.id)))
    return 'Выберите режим Vanguard of the Dark City для каждого Raider';
  if (state.round === 1 && models.some(m => canSelectArchonsWill(state, m.owner, m.id)))
    return 'Завершите выбор целей Archon’s Will';
}
