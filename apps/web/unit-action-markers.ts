import { activePostShotEffects, activeTauGuidance, advanceFor, boardModelProfile, cpTurn, moveImpactRules, movementPhaseKey, outline, overwatchBlocked,
  postShotImpactRules, proximityMoveRuleKey, type Snapshot } from '@techlab/protocol';

export function unitActionMarkers(snapshot: Snapshot, level?: number) {
  const phase = movementPhaseKey(snapshot);
  const turn = cpTurn(snapshot);
  const guidance = activeTauGuidance(snapshot);
  const phaseKey = (index: number) => movementPhaseKey({ ...snapshot, phase: index });
  const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');
  const squads = new Map<string, NonNullable<Snapshot['models']>>();
  for (const model of snapshot.models ?? []) {
    if (!model.position || model.wounds <= 0) continue;
    const id = unitOf(model.id);
    const squad = squads.get(id);
    if (squad) squad.push(model);
    else squads.set(id, [model]);
  }
  const shooting = new Set(snapshot.shooting?.turn === turn ? snapshot.shooting.used.map(unitOf) : []);
  const fight = snapshot.fightMovement?.phase === phaseKey(4) ? snapshot.fightMovement : undefined;
  return [...squads].flatMap(([id, members]) => {
    const icons: { symbol: string; label: string }[] = [];
    const anchor = members.reduce<{ x: number; y: number; bottom: number } | undefined>((top, model) => {
      const position = model.position!;
      if (level !== undefined && (position.z ?? 0) !== level) return top;
      const vertices = outline(model, position);
      const y = Math.min(...vertices.map(vertex => vertex.y));
      if (top && top.y <= y) return top;
      return { x: position.x, y, bottom: Math.max(...vertices.map(vertex => vertex.y)) };
    }, undefined);
    if (!anchor) return [];
    for (const rule of moveImpactRules) {
      if (rule.name !== 'Bomb Squig' && rule.name !== 'Bomb Squigs') continue;
      if (!members.some(model => boardModelProfile(snapshot, model)?.rules?.some(name =>
        proximityMoveRuleKey(name) === proximityMoveRuleKey(rule.name)))) continue;
      const remaining = rule.uses - (snapshot.moveImpactUses?.[id + ':' + rule.name]?.count ?? 0);
      if (remaining > 0) icons.push({ symbol: '●'.repeat(remaining), label: rule.name + ' · жетонов ' + remaining });
    }
    const deployed = snapshot.setup?.deployment;
    if (!snapshot.firstPlayer) {
      if (deployed?.next && deployed.completed.includes(id)) icons.push({ symbol: '✓', label: 'Развёрнут' });
    } else {
      const shock = snapshot.battleShockChanges?.[id];
      if (members.some(model => model.battleShocked)) icons.push({ symbol: '!', label: 'Батлшок' });
      else if (shock && !shock.shocked && [0, 1, 2, 3, 4].some(index => shock.phase === phaseKey(index))) {
        icons.push({ symbol: '✓', label: 'Боевой шок снят' });
      }
      const mission = snapshot.missions?.players?.[members[0].owner];
      const objectiveName = (index: number) => snapshot.layout?.objectives[index]?.name ?? `Цель ${index + 1}`;
      if (snapshot.unitActions?.[id] === turn) {
        const cleanse = mission?.cleanse?.turn === turn ? mission.cleanse.actions.find(action => action.unit === id && !action.cancelled) : undefined;
        if (cleanse) icons.push({ symbol: '✦', label: 'Cleanse · ' + objectiveName(cleanse.objective) });
        else if (mission?.plunderTurn === turn && mission.plunderUnit === id) icons.push({ symbol: '▣', label: 'Plunder' });
        else icons.push({ symbol: '◆', label: 'Экшен' });
      }
      const guarded = mission?.active.includes('burden-of-trust') ? mission.burdenGuards?.guards.filter(guard => guard.unit === id) : undefined;
      if (guarded?.length) icons.push({ symbol: '⛨', label: 'Burden of Trust · охрана · ' + guarded.map(guard => objectiveName(guard.objective)).join(', ') });
      if (mission?.beaconUnit === id && mission.active.includes('beacon')) icons.push({ symbol: '⚑', label: 'Beacon · назначенный отряд' });
      const suppression = overwatchBlocked(snapshot, id);
      if (suppression) icons.push({ symbol: '⊘', label: 'Fire Overwatch запрещён · ' + suppression });
      for (const { rule } of activePostShotEffects(snapshot, id)) {
        icons.push({ symbol: postShotImpactRules.get(rule)?.effect === 'cover' ? '⊘' : '↓', label: rule });
      }
      const orders = new Set(snapshot.guardOrders?.[id]);
      const warriorOrder = snapshot.warriorEliteOrders?.[id]?.order;
      if (warriorOrder) orders.add(warriorOrder);
      for (const order of orders) icons.push({ symbol: '↟', label: order });
      if (guidance?.observers.includes(id)) icons.push({ symbol: '◎', label: 'Observer' });
      if (guidance?.spots[id]) icons.push({ symbol: '⊙', label: guidance.spots[id].markerlight ? 'Spotted · Markerlight' : 'Spotted' });
      const arrival = snapshot.arrivals?.[id];
      if (!snapshot.preBattle && arrival?.round === snapshot.round && arrival.active === snapshot.active) {
        icons.push({ symbol: '↓', label: arrival.method === 'transport' ? 'Высадился из транспорта' : 'Выставлен из резерва' });
      }
      {
        const advance = snapshot.preBattle ? undefined : advanceFor(snapshot, id);
        const moved = members.filter(model => model.movedOnTurn === turn ||
          model.movementUsed?.phase === (snapshot.preBattle ? phase : phaseKey(1))).length;
        if (advance) icons.push({ symbol: '»', label: 'Advance +' + advance + '″' });
        if (moved) icons.push({ symbol: '↗', label: 'Перемещено моделей ' + moved + ' из ' + members.length });
      }
      if (!snapshot.preBattle && shooting.has(id)) {
        icons.push({ symbol: '◎', label: 'Стрельба выполнена' });
      }
      if (!snapshot.preBattle) {
        const entry = snapshot.charges?.[id];
        const charge = entry?.phase === phaseKey(3) ? entry : undefined;
        if (charge) icons.push({ symbol: charge.moved && !charge.successful ? '×' : '➜',
          label: charge.successful ? 'Чардж выполнен' : charge.moved ? 'Чардж завершён без перемещения' :
            'Чардж объявлен · ' + (charge.dice[0] + charge.dice[1]) + '″' });
      }
      if (!snapshot.preBattle) {
        if (fight?.pileIn.moved.includes(id)) icons.push({ symbol: '↗', label: 'Сближение выполнено' });
        if (snapshot.fighting?.phase === phaseKey(4) && snapshot.fighting.used.includes(id)) {
          icons.push({ symbol: '⚔', label: 'Бой отыгран' });
        }
        if (fight?.consolidate.moved.includes(id)) icons.push({ symbol: '⇥', label: 'Консолидация выполнена' });
        if (fight?.overrun?.includes(id)) icons.push({ symbol: '➜', label: 'Overrun выполнен' });
      }
    }
    return icons.length ? [{ id, unit: members[0].unit, owner: members[0].owner, anchor, icons }] : [];
  });
}
