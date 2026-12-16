import { BoardNote } from './board-note';
import { coherence, enemyWithin, overlapsAt, routeLength, scuttlingMoveIssue, traceTemporaryMovement, translatePosition, validateTerrain, type Layout, type Snapshot } from '@techlab/protocol';
import type { FormationMove } from './formation-pose';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;

export type MovementGuide = {
  entries: { model: Model; remaining: number; scuttling?: boolean; terrainBypass?: 'horizontal' | 'low' | false; flying?: boolean; ignoreVertical?: boolean; enemyClearance?: number }[];
  anchorId: string;
  group: boolean;
  waypoints: Point[];
  angle?: number;
  temporary?: boolean;
};

export function MovementGuides({ guide, boardModels, layout, candidate, level, committed, transforms, showDistance }: {
  guide: MovementGuide; boardModels: Model[]; layout?: Layout; candidate?: Point; level?: number; committed: boolean;
  transforms?: FormationMove[]; showDistance?: boolean;
}) {
  const anchor = guide.entries.find(entry => entry.model.id === guide.anchorId)?.model.position;
  if (!anchor) return null;
  const active = guide.entries.filter(entry => guide.group || entry.model.id === guide.anchorId);
  const reference = guide.waypoints.at(-1) ?? anchor;
  const anchors = guide.entries.flatMap(entry => {
    const start = entry.model.position;
    if (!start) return [];
    const applies = guide.group || entry.model.id === guide.anchorId;
    const path = applies ? guide.waypoints.map(point => translatePosition(point, anchor, start)) : [];
    const end = path.at(-1) ?? start;
    const height = applies && guide.group ? (level ?? anchor.z ?? 0) + (start.z ?? 0) - (anchor.z ?? 0) : level ?? end.z ?? 0;
    const vertical = entry.ignoreVertical ? 0 : Math.abs(height - (end.z ?? 0));
    const distance = Math.max(0, entry.remaining - routeLength(start, path, entry.ignoreVertical) - vertical);
    return [{ ...entry, end, distance }];
  });
  const groupLimit = guide.group ? Math.min(...anchors.map(entry => entry.distance)) : undefined;
  const movingIds = new Set(active.map(entry => entry.model.id));
  const stationary = boardModels.filter(model => !movingIds.has(model.id));
  const transformed = new Map(transforms?.map(move => [move.id, move]));
  const projected = candidate ? active.flatMap(({ model, remaining, scuttling, terrainBypass, flying, ignoreVertical, enemyClearance }) => {
    if (!model.position) return [];
    const transform = transformed.get(model.id);
    const position = transform?.position ?? translatePosition(candidate, anchor, model.position);
    const path = transform?.waypoints ?? guide.waypoints.map(point => translatePosition(point, anchor, model.position!));
    const angle = transform?.angle ?? (!guide.group && guide.angle !== undefined ? guide.angle : model.angle ?? 0);
    const distance = routeLength(model.position, [...path, position], ignoreVertical);
    const issues: string[] = [];
    const overLimit = distance > remaining + 0.00001;
    if (overLimit) issues.push('За пределами движения');
    if (position.x < 0 || position.x > 60 || position.y < 0 || position.y > 44 || (position.z ?? 0) < 0) {
      issues.push('За пределами поля');
    }
    if (overlapsAt(model, position, angle, stationary)) issues.push('Пересечение с моделью');
    if (enemyClearance && enemyWithin(model, position, angle, stationary, enemyClearance)) {
      issues.push('Позиция должна быть дальше ' + enemyClearance + '″ от врага');
    }
    if (layout) {
      const throughTerrain = flying ? 'flight' : scuttling || terrainBypass || false;
      if (guide.temporary) {
        issues.push(...traceTemporaryMovement(layout, model, position, angle, path, throughTerrain).issues);
        issues.push(...validateTerrain(layout, { ...model, position: null }, position, angle, []));
      } else issues.push(...validateTerrain(layout, model, position, angle, path, throughTerrain));
    }
    const scuttlingIssue = scuttling && scuttlingMoveIssue(model, position, angle, path, stationary);
    if (scuttlingIssue) issues.push(scuttlingIssue);
    return [{ model, position, path: [model.position, ...path, position], angle, distance, remaining, overLimit, issues }];
  }) : [];
  const issues = [...new Set(projected.flatMap(entry => entry.issues))];
  const remainingAfter = Math.min(...projected.map(entry => entry.remaining - entry.distance));
  const moving = showDistance && projected.find(entry => entry.model.id === guide.anchorId);
  const lastStart = moving && moving.path.at(-2);
  const targets = new Map(projected.map(entry => [entry.model.id, entry]));
  const unit = (id: string) => id.split('-').slice(0, 2).join('-');
  if ([...new Set(projected.map(entry => unit(entry.model.id)))].some(key => {
    const members = boardModels.filter(model => unit(model.id) === key && model.wounds > 0 && model.position);
    return !coherence(members.map(model => {
      const moved = targets.get(model.id);
      return moved ? { ...model, position: moved.position, angle: moved.angle } : model;
    }));
  })) issues.push('Нарушена связность');
  function footprint(position: Point, width: number, length = width) {
    return { left: position.x / 60 * 100 + '%', top: position.y / 44 * 100 + '%',
      width: width / 60 * 100 + '%', height: length / 44 * 100 + '%' };
  }
  return <div className="movement-overlay" aria-label="Зона максимального движения">
    {moving && lastStart && moving.distance > 0 && <span className="strategy-move-distance"
      data-invalid={issues.length > 0 || undefined}
      style={{
        left: 'clamp(5.5rem, ' + (lastStart.x + moving.position.x) / 120 * 100 + '%, 100% - 5.5rem)',
        top: (lastStart.y + moving.position.y) / 88 * 100 + '%',
        translate: lastStart.y + moving.position.y < 10 ? '-50% 1.5rem' : '-50% calc(-100% - 1.5rem)',
      }}>
      <b>{moving.distance.toFixed(1)}″</b>
      {Number.isFinite(remainingAfter) && <span>{remainingAfter < -0.00001 ? 'сверх лимита ' : 'осталось '}
        {Math.abs(remainingAfter).toFixed(1)}″</span>}
    </span>}
    <div className="movement-zones" aria-hidden="true">
      {anchors.filter(entry => entry.distance > 0 && Number.isFinite(entry.distance)).map(({ model, end, distance }) => <div key={model.id}
        className={'movement-area' + (model.id === guide.anchorId ? ' movement-area-anchor' : '')}
        style={footprint(end, distance * 2)} />)}
      {guide.group && !!groupLimit && Number.isFinite(groupLimit) && <div className="movement-area movement-common" style={footprint(reference, groupLimit * 2)} />}
    </div>
    {projected.map(({ model, position, path, angle, distance, remaining, overLimit, issues }) => <div key={model.id}
      className={'movement-preview' + (issues.length ? ' movement-invalid' : '')}>
      {path.slice(1).map((end, index) => {
        const start = path[index];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        return <span key={index} className="movement-preview-track" style={{
          left: start.x / 60 * 100 + '%', top: start.y / 44 * 100 + '%',
          width: Math.hypot(dx, dy) / 60 * 100 + '%', rotate: Math.atan2(dy, dx) * 180 / Math.PI + 'deg',
        }} />;
      })}
      {!committed && <span className={'movement-preview-token ' + model.shape} data-preview-model={model.id}
        style={{ ...footprint(position, model.width / 25.4, model.length / 25.4),
          transform: `translate(-50%, -50%) rotate(${angle}deg)` }} />}
      {(model.id === guide.anchorId || overLimit) && (() => {
        const start = path.slice(0, -1).reverse().find(point => point.x !== position.x || point.y !== position.y) ?? path[0];
        return <BoardNote label={model.name} order={-3}>
          <span className="movement-route-length" data-movement-route-model={model.id} data-over-limit={overLimit || undefined}
            style={{ left: (start.x + position.x) / 120 * 100 + '%', top: (start.y + position.y) / 88 * 100 + '%' }}>
            {distance.toFixed(2)}″{overLimit && ' / ' + remaining.toFixed(2) + '″'}
          </span>
        </BoardNote>;
      })()}
    </div>)}
    {projected.filter(entry => entry.overLimit).map(({ model, path }) => <span key={model.id}
      className={'movement-limit-ring ' + model.shape} data-movement-limit-model={model.id}
      style={{ ...footprint(path[0], model.width / 25.4, model.length / 25.4),
        transform: `translate(-50%, -50%) rotate(${model.angle ?? 0}deg)` }} />)}
    {!committed && projected.filter(({ issues }) => issues.length).map(({ model, position, issues }) => {
      const above = position.y >= 40;
      return <BoardNote key={model.id} label={model.name} order={-3}>
        <span className="fight-issue-label movement-local-issue" data-movement-issue-model={model.id}
          style={{ left: `clamp(4px, calc(${position.x / 60 * 100}% - 4.75rem), 100% - 9.75rem)`,
            top: Math.max(0, Math.min(100, position.y / 44 * 100)) + '%',
            translate: above ? '0 calc(-100% - .55rem)' : '0 .55rem' }}>{issues[0]}</span>
      </BoardNote>;
    })}
    <BoardNote order={-4}>
      <div className="movement-caption" aria-label="Лимит движения">
        {active.some(entry => !Number.isFinite(entry.remaining)) ? 'Дистанция без ограничения' :
          (guide.group ? 'Группа · ' + (groupLimit ?? 0).toFixed(1) : 'Модель · ' +
            (anchors.find(entry => entry.model.id === guide.anchorId)?.distance ?? 0).toFixed(1)) + '″ доступно'}
        {active.some(entry => entry.model.id === guide.anchorId && entry.scuttling) && <span> · Scuttling Walker</span>}
        {projected.length > 0 && <span> · путь {Math.max(...projected.map(entry => entry.distance)).toFixed(1)}″
          {projected.every(entry => Number.isFinite(entry.remaining)) &&
            ' · остаток ' + Math.max(0, remainingAfter).toFixed(1) + '″'}</span>}
        {issues.length > 0 && <span className="movement-issue"> · {issues[0]}</span>}
      </div>
    </BoardNote>
  </div>;
}
