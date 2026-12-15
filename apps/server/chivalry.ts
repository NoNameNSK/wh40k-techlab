import { armyFactionMatches, boardModelProfile, hasModelRule, isEmptyDedicatedTransport, objectiveControlForState, presentForDestructionTriggers, type Seat, type Snapshot } from '@techlab/protocol';

const seats = [1, 2] as const;
type Oath = NonNullable<Snapshot['chivalricOaths']>[string];

export function applyChivalricQuality(state: Snapshot, actor: Seat, oath: Oath) {
  for (const token of state.models ?? []) {
    if (token.owner !== actor) continue;
    const profile = boardModelProfile(state, token);
    if (!profile || !hasModelRule(profile, 'Code Chivalric')) continue;
    if (oath.quality === 'challenge') token.movement += 2;
    if (oath.quality === 'legacy') token.oc += 2;
  }
  if (oath.quality !== 'legacy') return;
  for (const unit of state.armies?.[actor] ?? []) for (const model of unit.models) {
    if (model.leadership && hasModelRule(model, 'Code Chivalric')) model.leadership = Math.max(2, model.leadership - 1);
  }
}

export function recordChivalricKills(before: Snapshot, after: Snapshot) {
  if (!after.chivalricOaths) return;
  const formationsRevealed = !before.setup?.formations && !!after.setup?.formations;
  if (!after.firstPlayer && !formationsRevealed) return;
  for (const owner of seats) {
    const oath = after.chivalricOaths[owner];
    if (oath?.deed !== 'tally' || (oath.additional ? oath.fulfilled : oath.honoured) || !armyFactionMatches(after, owner, 'IMPERIAL KNIGHTS')) continue;
    const units = new Map<string, boolean>();
    for (const model of after.models ?? []) {
      if (model.owner === owner) continue;
      units.set(unitOf(model.id), presentForDestructionTriggers(after, model) || (units.get(unitOf(model.id)) ?? false));
    }
    for (const model of before.models ?? []) {
      const id = unitOf(model.id);
      if (model.owner === owner || !presentForDestructionTriggers(before, model) || units.get(id) !== false) continue;
      if (!after.firstPlayer && !isEmptyDedicatedTransport(after, model)) continue;
      (oath.destroyed ??= {})[id] = before.round;
    }
  }
}

export function finishChivalricTurn(state: Snapshot) {
  return finishChivalricDeeds(state, 'turn');
}

export function finishChivalricRound(state: Snapshot) {
  if (!state.firstPlayer || state.active === state.firstPlayer) return [];
  return finishChivalricDeeds(state, 'round');
}

function finishChivalricDeeds(state: Snapshot, boundary: 'turn' | 'round') {
  const labels: string[] = [];
  const objectives = boundary === 'turn' ? objectiveControlForState(state).map((objective, index) => {
    const saved = state.objectiveState?.[index];
    return saved?.override ? saved.override.controller : objective.controller ?? saved?.secured ?? null;
  }) : [];
  for (const owner of seats) {
    const oath = state.chivalricOaths?.[owner];
    if (!oath || (oath.additional ? oath.fulfilled : oath.honoured) || !armyFactionMatches(state, owner, 'IMPERIAL KNIGHTS')) continue;
    if ((oath.deed === 'tally') !== (boundary === 'round')) continue;
    const opponent = owner === 1 ? 2 : 1;
    const done = oath.deed === 'tyrant' ? state.models?.some(model => model.id === oath.target && !presentForDestructionTriggers(state, model)) :
      oath.deed === 'realm' ? state.active === opponent &&
        objectives.filter(seat => seat === owner).length > objectives.filter(seat => seat === opponent).length :
        Object.values(oath.destroyed ?? {}).filter(round => round === state.round).length > state.round;
    if (!done) continue;
    oath.honoured = true;
    if (oath.additional) oath.fulfilled = true;
    if (state.questorisExpended) state.questorisExpended = state.questorisExpended.filter(key => !key.startsWith(owner + '-'));
    // December faction pack erratum: this reward is exempt from the regular CP cap.
    const cp = !oath.additional && oath.random ? 2 : 1;
    const scores = state.scores ??= {};
    (scores[owner] ??= { cp: 0, primary: 0, secondary: 0 }).cp += cp;
    labels.push('Code Chivalric · игрок ' + owner + ' · Honoured · +' + cp + ' CP');
  }
  return labels;
}

function unitOf(id: string) {
  return id.split('-').slice(0, 2).join('-');
}
