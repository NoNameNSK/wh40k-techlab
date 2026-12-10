import type { Seat, Snapshot } from '@techlab/protocol';

export type TableEdge = 'left' | 'right' | 'top' | 'bottom';

export function deploymentEdges({ layout, setup }: Snapshot): Record<Seat, TableEdge> {
  const zones = layout?.zones;
  const defender = setup?.defender;
  if (!zones || !defender) return { 1: 'left', 2: 'right' };

  function center(zone: { x: number; y: number }[]) {
    const xs = zone.map(point => point.x);
    const ys = zone.map(point => point.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }

  const defence = center(zones.defender);
  const attack = center(zones.attacker);
  const dx = (defence.x - attack.x) / 60;
  const dy = (defence.y - attack.y) / 44;
  const [own, other]: [TableEdge, TableEdge] = Math.abs(dy) > Math.abs(dx)
    ? (dy < 0 ? ['top', 'bottom'] : ['bottom', 'top'])
    : (dx <= 0 ? ['left', 'right'] : ['right', 'left']);
  return defender === 1 ? { 1: own, 2: other } : { 1: other, 2: own };
}

export function deploymentOrder(edges: Record<Seat, TableEdge>): [Seat, Seat] {
  return edges[1] === 'left' || edges[1] === 'top' ? [1, 2] : [2, 1];
}
