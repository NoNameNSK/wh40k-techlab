import {
  phases,
  primaryPair,
  totalPoints,
  type ReplayCard,
  type MatchEvent,
  type Seat,
  type Snapshot,
} from '@techlab/protocol';

export function maskSnapshot(snapshot: Snapshot, viewer?: Seat) {
  const visible = { ...snapshot };
  Reflect.deleteProperty(visible, 'botRosterSource');
  if (snapshot.missions?.privateChoices || snapshot.missions?.privateDispositions) {
    const { privateChoices: _private, privateDispositions: _dispositions, ...missions } = snapshot.missions;
    visible.missions = missions;
  }
  if (snapshot.setup?.privateFormations) {
    const { privateFormations: _private, ...setup } = snapshot.setup;
    visible.setup = setup;
  }
  if (snapshot.privateFormationSplits) {
    delete visible.privateFormationSplits;
    for (const seat of [1, 2] as const) {
      const sealed = snapshot.privateFormationSplits[seat];
      if (!sealed || seat === viewer) continue;
      visible.armies = { ...visible.armies, [seat]: sealed.army };
      visible.models = [...(visible.models ?? []).filter((model) => model.owner !== seat), ...sealed.models];
      if (visible.formationSplits)
        visible.formationSplits = visible.formationSplits.filter((unit) => !unit.startsWith(seat + '-'));
      if (visible.transportFormationSplits)
        visible.transportFormationSplits = Object.fromEntries(
          Object.entries(visible.transportFormationSplits).filter(([id]) => !id.startsWith(seat + '-'))
        );
    }
  }
  if (snapshot.attackRollWindow) {
    visible.attackRollWindow = {
      ...snapshot.attackRollWindow,
      trace: [],
      choices: [],
      approval: {},
      taxChoices: undefined,
    };
  }
  if (snapshot.stratagemTaxWindow) visible.stratagemTaxWindow = { ...snapshot.stratagemTaxWindow, resume: undefined };
  return visible;
}

export function spectatorFrame(state: Snapshot): Snapshot {
  const { rosterSources, ...visible } = maskSnapshot(state);
  return visible;
}

export function publicStep({ version, actor, label, voided, after }: MatchEvent) {
  const hidden =
    after.missions?.privateChoices ||
    after.missions?.privateDispositions ||
    after.setup?.privateFormations ||
    after.privateFormationSplits;
  const { round, phase, active, firstPlayer, scores } = after;
  return {
    version,
    actor,
    voided,
    after: { round, phase, active, firstPlayer, scores },
    label: hidden ? 'Игрок ' + actor + ' · подготовка к матчу' : label.split(' · ИИ: ')[0],
  };
}

export function details(state: Snapshot): Pick<ReplayCard, 'sides' | 'mission' | 'phase' | 'active' | 'round'> {
  const s = spectatorFrame(state);
  const side = (p: Seat) => ({
    faction: s.armyFactions?.[p],
    detachments: s.rosterDetachments?.[p] ?? [],
    vp: totalPoints(s.scores?.[p]),
  });
  return {
    sides: [side(1), side(2)],
    mission: primaryPair(s.missions)?.join(' / '),
    round: s.round,
    active: s.firstPlayer ? s.active : (s.setup?.deployment?.next ?? undefined),
    phase: s.firstPlayer ? phases[s.phase] : s.setup?.deployment ? 'Расстановка' : 'Подготовка',
  };
}
