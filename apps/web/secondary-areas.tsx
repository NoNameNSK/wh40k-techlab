import { useId } from 'react';
import { missionTerritory, neutralMissionObjectives, objectiveAreas, plunderTerrainAreas, type Layout, type Seat, type Snapshot } from '@techlab/protocol';

type Point = { x: number; y: number };
type Area = readonly Point[] | { center: Point; radius: number };
type Guide = { primary: Area[]; additional?: Area[]; exclude?: Area[]; legend?: string };
export type SecondaryAreaSelection = { player: Seat; card: string };

const rect = (x1: number, y1: number, x2: number, y2: number): Area =>
  [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
const center = { x: 30, y: 22 };
const field = rect(0, 0, 60, 44);
const centerArea = (radius: number) => ({ center, radius });
const edgeBands = [[0, 0, 6, 44], [54, 0, 60, 44], [0, 0, 60, 6], [0, 38, 60, 44]] as const;

export function secondaryAreas(snapshot: Snapshot, player: Seat, card: string): Guide | undefined {
  const layout = snapshot.layout;
  if (!layout) return;
  const role = snapshot.setup?.defender === player ? 'defender' : 'attacker';
  const otherRole = role === 'defender' ? 'attacker' : 'defender';
  const own = layout.zones?.[role];
  const enemy = layout.zones?.[otherRole];
  const ownName = 'Домашняя цель ' + (role === 'defender' ? 'защитника' : 'атакующего');
  const enemyName = 'Домашняя цель ' + (otherRole === 'defender' ? 'защитника' : 'атакующего');
  const territory = missionTerritory(snapshot, player);
  const opponentTerritory = missionTerritory(snapshot, player === 1 ? 2 : 1);
  const objectives = (filter: (objective: Layout['objectives'][number], index: number) => boolean): Area[] =>
    layout.objectives.filter(filter).flatMap((objective): Area[] => {
      const areas = objectiveAreas(objective);
      return areas.length ? areas : objective.marker ? [{ center: objective.marker, radius: 3 }] : [];
    });
  const neutralObjectives = () => {
    const indices = new Set(neutralMissionObjectives(snapshot).map(({ index }) => index));
    return objectives((_, index) => indices.has(index));
  };
  switch (card) {
    case 'centre-ground':
      return { primary: [centerArea(3)], additional: [centerArea(6)], legend: '3″ для вашего отряда · 6″ без врагов для 5 VP' };
    case 'behind-enemy-lines':
      return enemy && { primary: [enemy], legend: 'Зона развёртывания соперника' };
    case 'display-of-might':
      return own && enemy && { primary: [field], exclude: [own, enemy], legend: 'Нейтральная зона' };
    case 'engage-on-all-fronts':
      return { primary: [rect(0, 0, 30, 22), rect(30, 0, 60, 22), rect(0, 22, 30, 44), rect(30, 22, 60, 44)],
        exclude: [centerArea(6)], legend: 'Четверти поля за пределами 6″ от центра' };
    case 'outflank': {
      if (!opponentTerritory) return;
      const lines = opponentTerritory.territory;
      const xMin = Math.min(...lines.map(p => p.x)), xMax = Math.max(...lines.map(p => p.x));
      const yMin = Math.min(...lines.map(p => p.y)), yMax = Math.max(...lines.map(p => p.y));
      const primary = edgeBands.flatMap(([x1, y1, x2, y2]) => {
        const left = Math.max(x1, xMin), top = Math.max(y1, yMin);
        const right = Math.min(x2, xMax), bottom = Math.min(y2, yMax);
        return left < right && top < bottom ? [rect(left, top, right, bottom)] : [];
      });
      return { primary, additional: edgeBands.map(([x1, y1, x2, y2]) => rect(x1, y1, x2, y2)),
        legend: '6″ от краёв · хотя бы один отряд за пределами своей территории' };
    }
    case 'beacon':
      return own && { primary: opponentTerritory ? [opponentTerritory.territory] : [], additional: [field],
        exclude: [own], legend: territory ? 'Вне своей зоны развёртывания · за пределами своей территории для 5 VP' : 'Вне своей зоны развёртывания' };
    case 'plunder':
      return { primary: plunderTerrainAreas(snapshot, player).map(({ area }) => area),
        legend: 'Подложки террейна за пределами своей территории' };
    case 'defend-stronghold':
      return { primary: objectives(objective => objective.name.startsWith(ownName)), additional: own ? [own] : [],
        legend: 'Домашняя цель · своя зона развёртывания для проверки врагов' };
    case 'forward-position':
      return { primary: objectives(objective => objective.name.startsWith(enemyName) || objective.name.startsWith('Цель расширения')) };
    case 'cleanse':
      return { primary: objectives(objective => !objective.name.startsWith(ownName)) };
    case 'secure-no-man-s-land':
      return { primary: neutralObjectives(), legend: 'Цели в нейтральной зоне' };
    case 'a-tempting-target': {
      const target = snapshot.missions?.players?.[player]?.temptingTarget;
      return target === undefined ? { primary: neutralObjectives(), legend: 'Ожидается выбор соперника' } :
        { primary: objectives((_, index) => index === target), legend: layout.objectives[target]?.name };
    }
    case 'burden-of-trust': {
      const guards = snapshot.missions?.players?.[player]?.burdenGuards?.guards;
      return { primary: objectives((_, index) => !guards || guards.some(guard => guard.objective === index)) };
    }
    case 'overwhelming-force':
      return { primary: objectives(() => true), legend: 'Зоны целей для проверки позиций на начало хода' };
  }
}

export function TemptingTargetOverlay({ snapshot }: { snapshot: Snapshot }) {
  return ([1, 2] as const).map(player => {
    const mission = snapshot.missions?.players?.[player];
    const index = mission?.temptingTarget;
    if (index === undefined || !mission?.active.includes('a-tempting-target')) return null;
    const objective = snapshot.layout?.objectives[index];
    if (!objective) return null;
    const areas = objectiveAreas(objective);
    const points = areas.flat();
    const position = objective.marker ?? (points.length ? {
      x: points.reduce((total, point) => total + point.x, 0) / points.length,
      y: points.reduce((total, point) => total + point.y, 0) / points.length,
    } : undefined);
    if (!position) return null;
    return <svg key={player} className="secondary-area-overlay tempting-target-overlay" viewBox="0 0 60 44"
      preserveAspectRatio="none" role="img" aria-label={'A Tempting Target · ' + objective.name}>
      {areas.map((area, i) => <polygon key={i} points={area.map(point => point.x + ',' + point.y).join(' ')} />)}
      {!areas.length && <circle cx={position.x} cy={position.y} r={3} />}
      <text x={position.x} y={position.y - .6} textAnchor="middle">A Tempting Target</text>
    </svg>;
  });
}

export function SecondaryAreaOverlay({ guide, name }: { guide: Guide; name: string }) {
  const mask = useId();
  function shape(area: Area, key: number) {
    return 'center' in area ? <circle key={key} cx={area.center.x} cy={area.center.y} r={area.radius} /> :
      <polygon key={key} points={area.map(point => point.x + ',' + point.y).join(' ')} />;
  }
  return <>
    <svg className="secondary-area-overlay" viewBox="0 0 60 44" preserveAspectRatio="none" role="img" aria-label={name}>
      {guide.exclude && <defs><mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="60" height="44">
        <rect width="60" height="44" fill="white" />
        <g fill="black">{guide.exclude.map(shape)}</g>
      </mask></defs>}
      <g mask={guide.exclude ? `url(#${mask})` : undefined}>
        <g className="secondary-area-additional">{guide.additional?.map(shape)}</g>
        <g className="secondary-area-primary">{guide.primary.map(shape)}</g>
      </g>
    </svg>
    {guide.legend && <span className="secondary-area-legend">{name} · {guide.legend}</span>}
  </>;
}
