import { baseDistance, boardModelProfile, closeDeepStrikeClearance, closeDeepStrikeOptions, declareChargeIssue, eligibleChargeTargets, enemyWithin, fitsBattlefield, gridPositions, hasKeyword, hasSubterraneanAssault,
  isBurrowerUnit, mayEnterReserveInFirstRound, overlapsAt, registeredReserveExitPayments, registeredReserveExitStratagemNames, registeredReserveExitTargets,
  reserveExitStratagems, reservePlacementDenial, reserveReturnOptions, retreatBelowTargets,
  tunnelIngressOptions, tunnelIngressPlacementIssue, validateTerrain, withinTableEdge,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';
import type { OpponentCapabilities } from './ai-opponent-understanding.ts';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Positioned = Model & { position: Point };
type Action = Command['action'];
type Preview = (action: Action, state: Snapshot, actor: Seat) => Snapshot | undefined;

const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');
const positioned = (model: Model): model is Positioned => !!model.position && model.wounds > 0;
const exitActions = ['useRetreatBelow', 'useInvisibleHunter', 'useScannerGheist', 'useWarpPlunge'] as const;

export function reserveReplyThreat(state: Snapshot, actor: Seat, exposedUnit: string, fired: boolean, preview: Preview,
    estimate: (state: Snapshot, attackers: Positioned[], targets: Positioned[]) => number,
    melee: (state: Snapshot, attackers: Positioned[], targets: Positioned[]) => number, opponent?: OpponentCapabilities) {
  const layout = state.layout;
  const enemy = actor === 1 ? 2 : 1;
  const round = state.round + Number(state.firstPlayer === enemy);
  if (!state.firstPlayer || !layout || !state.setup?.formations || round > 5) return;
  const targets = (state.models ?? []).filter(positioned).filter(model => unitKey(model.id) === exposedUnit);
  if (!targets.length) return;
  const anchor = targets[0].position;
  const candidates = (state.models ?? []).filter(model => model.owner === enemy && model.wounds > 0);
  const end: Snapshot = { ...state, phase: 4, active: actor, pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    lastRangedAttackTurn: fired ? { ...state.lastRangedAttackTurn, [exposedUnit]: state.round * 2 + actor } : state.lastRangedAttackTurn };
  const starts = new Map<string, { state: Snapshot; exit?: string }>();
  for (const index of end.setup!.formations![enemy].reserves) {
    const id = enemy + '-' + index;
    if (candidates.some(model => unitKey(model.id) === id && !model.position) && !end.arrivals?.[id]) starts.set(id, { state: end });
  }
  for (const [index, rule] of reserveExitStratagems.entries()) for (const target of retreatBelowTargets(end, enemy, rule)) {
    if (!candidates.some(model => unitKey(model.id) === target.unit && boardModelProfile(end, model)?.weapons?.length)) continue;
    const result = preview({ type: exitActions[index], units: [target.unit] }, end, enemy);
    if (result) starts.set(target.unit, { state: result, exit: rule });
  }
  for (const rule of registeredReserveExitStratagemNames) for (const target of registeredReserveExitTargets(end, enemy, rule)) {
    if (starts.has(target.unit)) continue;
    const [payment] = registeredReserveExitPayments(end, enemy, [target.unit], rule);
    if (!payment) continue;
    const result = preview({ type: 'useRegisteredReserveExit', rule, units: [target.unit], discount: payment.discount,
      spendFlux: target.requiresFlux ? true : undefined }, end, enemy);
    if (result) starts.set(target.unit, { state: result, exit: rule });
  }
  for (const [id, model] of new Map(candidates.filter(positioned).map(model => [unitKey(model.id), model]))) {
    if (starts.has(id)) continue;
    const [option] = reserveReturnOptions(end, enemy, model.id);
    if (!option) continue;
    const result = preview({ type: 'returnToReserves', id: model.id, mode: option.deepStrike ? 'deepStrike' : 'reserve',
      source: { kind: 'datasheet', rule: option.rule } }, end, enemy);
    if (result) starts.set(id, { state: result, exit: option.rule });
  }
  const worth = (id: string) => {
    const capability = opponent?.units.find(unit => unit.id === id);
    const linked = opponent?.combinations.some(route => route.unit === id && route.steps.some(step => step.includes('Tunnel Marker')));
    return candidates.filter(model => unitKey(model.id) === id).reduce((sum, model) =>
      sum + model.wounds + (boardModelProfile(end, model)?.weapons?.length ?? 0) * 2, 0) +
      Math.min(45, (capability?.shootingPower ?? 0) + (capability?.meleePower ?? 0)) + Number(!!linked) * 15;
  };
  const points = [anchor, ...[8, 11, 15, 19, 24, 30].flatMap(radius => Array.from({ length: 12 }, (_, index) => {
    const angle = index * Math.PI / 6;
    return { x: anchor.x + radius * Math.cos(angle), y: anchor.y + radius * Math.sin(angle) };
  })), ...[3, 57].flatMap(x => [4, 13, 22, 31, 40].map(y => ({ x, y }))),
    ...[3, 41].flatMap(y => [9, 21, 33, 45, 54].map(x => ({ x, y })))];
  const groups = (board: Snapshot, id: string) => (board.models ?? []).filter(model => unitKey(model.id) === id && model.wounds > 0);
  const shootingBoard = (board: Snapshot): Snapshot => ({ ...board, phase: 2, pending: null });
  const chargeDamage = (board: Snapshot, attackers: Positioned[], validate = false) => {
    if (!attackers.length || attackers.some(model => hasKeyword(model.keywords, 'AIRCRAFT'))) return 0;
    const gap = Math.min(...attackers.flatMap(model => targets.map(target => baseDistance(model, target))));
    const required = Math.ceil(gap - 1 - 1e-7);
    if (required > 12) return 0;
    const charge: Snapshot = { ...board, phase: 3, pending: null };
    if (validate && (declareChargeIssue(charge, enemy, attackers) || !eligibleChargeTargets(charge, enemy, attackers).has(exposedUnit))) return 0;
    let outcomes = 0;
    for (let die = 1; die <= 6; die++) outcomes += Math.max(0, Math.min(6, 7 + die - required));
    return melee(charge, attackers, targets) * outcomes / 36;
  };
  function landings(board: Snapshot, id: string, markers: string[] | undefined, limit: number,
      close?: ReturnType<typeof closeDeepStrikeOptions>[number]) {
    const models = groups(board, id);
    const field = (board.models ?? []).filter(positioned);
    const formation = board.setup!.formations![enemy];
    const deep = formation.deepStrike?.includes(Number(id.split('-')[1]));
    if (!models.length || models.some(model => model.position) || round < 2 && !mayEnterReserveInFirstRound(board, id)) return [];
    const centers = markers ? markers.flatMap(key => {
      const marker = board.tunnelMarkers?.[key];
      return marker ? [{ point: marker.position, key }, ...points.map(point => ({ point, key }))] : [];
    }) : points.map(point => ({ point, key: undefined }));
    const legal: { action: Extract<Action, { type: 'arriveUnit' }>; damage: number; center: Point }[] = [];
    for (const { point, key } of centers) for (const angle of models.length === 1 && models[0].shape !== 'round' ? [0, 90] : [0]) {
      const positions = gridPositions(models, point, Math.ceil(Math.sqrt(models.length)), angle);
      const marker = key && board.tunnelMarkers?.[key];
      if (models.some((model, index) => {
        const p = positions[index];
        return !fitsBattlefield(model, p, angle) || overlapsAt(model, p, angle, field) || validateTerrain(layout!, model, p, angle, []).length ||
          (marker ? !!tunnelIngressPlacementIssue(board, model, p, angle, marker) :
            enemyWithin(model, p, angle, field, closeDeepStrikeClearance(board, close, models)) ||
            !!reservePlacementDenial(board, model, p, angle) || !deep && !withinTableEdge(model, p, angle, 6));
      })) continue;
      const placed = models.map((model, index) => ({ ...model, angle, position: positions[index] }));
      const damage = limit > 4 ? estimate(shootingBoard(board), placed, targets) + chargeDamage(board, placed) : -baseDistance(placed[0], targets[0]);
      if (limit > 4 && damage <= 0) continue;
      legal.push({ action: { type: 'arriveUnit', id: models[0].id, tunnelMarker: key, closeDeepStrike: close,
        placements: placed.map(({ id, position, angle }) => ({ id, position, angle })) }, damage, center: point });
    }
    return legal.sort((a, b) => b.damage - a.damage).slice(0, limit);
  }
  let best: { damage: number; source: string; route: string } | undefined;
  for (const [id, start] of [...starts].sort(([a], [b]) => worth(b) - worth(a)).slice(0, 5)) {
    const score = start.state.scores?.[enemy] ?? { primary: 0, secondary: 0, cp: 0 };
    const next: Snapshot = { ...start.state, phase: 1, round, active: enemy, pending: null,
      scores: { ...start.state.scores, [enemy]: { ...score, cp: score.cp + 1 } } };
    const snap = (board: Snapshot, markers?: string[], close?: ReturnType<typeof closeDeepStrikeOptions>[number]) => {
      for (const { action, damage } of landings(board, id, markers, 5, close)) {
        if (!markers && best && damage <= best.damage) break;
        const arrived = preview(action, board, enemy);
        if (!arrived) continue;
        const enhanced = action.tunnelMarker ? preview({ type: 'useSubterraneanArrivalStratagem', rule: 'Enfilading Emergence', unit: id },
          { ...arrived, pending: { type: 'transition', approvals: [], reaction: null } }, enemy) : undefined;
        const shooting = shootingBoard(enhanced ?? arrived);
        const attackers = groups(shooting, id).filter(positioned);
        const assault = chargeDamage(arrived, attackers, true);
        const value = estimate(shooting, attackers, targets) + assault;
        if (!best || value > best.damage) best = { damage: value, source: attackers[0]?.unit ?? id,
          route: [start.exit, action.tunnelMarker ? 'Tunnel Marker' : close ?? 'выход из резерва', enhanced && 'Enfilading Emergence',
            assault > 0 && 'чардж'].filter(Boolean).join(' → ') };
      }
    };
    snap(next);
    for (const close of closeDeepStrikeOptions(next, enemy, id).slice(0, 2)) snap(next, undefined, close);
    if (!hasSubterraneanAssault(next, enemy)) continue;
    const markers = tunnelIngressOptions(next, enemy, id).map(([key]) => key);
    if (markers.length) snap(next, markers);
    const burrowers = next.setup!.formations![enemy].deepStrike?.filter(index => enemy + '-' + index !== id &&
      isBurrowerUnit(next, enemy, enemy + '-' + index)).slice(0, 2) ?? [];
    for (const index of burrowers) for (const { action, center } of landings(next, enemy + '-' + index, undefined, 3)) {
      const arrived = preview(action, next, enemy);
      if (!arrived?.pendingTunnelMarker) continue;
      const opened = preview({ type: 'placeTunnelMarker', position: center }, arrived, enemy);
      const newKeys = opened && tunnelIngressOptions(opened, enemy, id).filter(([key]) => !markers.includes(key)).map(([key]) => key);
      if (opened && newKeys?.length) snap(opened, newKeys);
    }
  }
  return best;
}
