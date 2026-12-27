import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withinTableEdge, withinTableEdgeUnion, strategicReserveEdgePlacement } from '@techlab/protocol';

const base = { id: '1-0-0-0', owner: 1 as const, position: { x: 8.5, y: 8 }, wounds: 4, oc: 1,
  shape: 'oval' as const, width: 35.5, length: 60, angle: 0 };
test('explicit multiple-edge condition uses the whole corner union, not one strip', () => {
  assert.equal(withinTableEdge(base, base.position, 0, 9), false);
  assert.equal(withinTableEdgeUnion(base, base.position, 0, 9), true);
  const tangent = { x: 9 - (35.5 / 50.8) / Math.SQRT2, y: 9 - (60 / 50.8) / Math.SQRT2 };
  assert.equal(withinTableEdgeUnion(base, tangent, 0, 9), true);
  assert.equal(withinTableEdgeUnion(base, {x:tangent.x+.05,y:tangent.y+.05}, 0, 9), false);
  assert.equal(withinTableEdgeUnion(base, {x:8.65,y:8.25}, 0, 9), false);
});
test('exact rotated ellipse and hull boundaries preserve inclusivity', () => {
  const angle=43, rad=angle*Math.PI/180;
  const x=9-Math.hypot(35.5/50.8*Math.cos(rad),60/50.8*Math.sin(rad));
  assert.equal(withinTableEdgeUnion(base,{x,y:20},angle,9),true);
  assert.equal(withinTableEdgeUnion(base,{x:x+.05,y:20},angle,9),false);
  const hull={...base,shape:'hull' as const,width:76,length:124};
  assert.equal(withinTableEdgeUnion(hull,{x:9-76/50.8,y:20},0,9),true);
  assert.equal(withinTableEdgeUnion(hull,{x:9-76/50.8+.05,y:20},0,9),false);
});

test('Core ingress permits the combined 6-inch strips; Imposing Arrival keeps its own edge', () => {
  const corner={x:5.5,y:5};
  assert.equal(strategicReserveEdgePlacement(base,corner,0),'normal');
  const tangent={x:6-base.width/50.8/Math.SQRT2,y:6-base.length/50.8/Math.SQRT2};
  assert.equal(strategicReserveEdgePlacement(base,tangent,0),'normal');
  assert.equal(strategicReserveEdgePlacement(base,{x:5.65,y:5.25},0),undefined);
  assert.equal(strategicReserveEdgePlacement(base,{x:7.5,y:7},0,8),undefined);
  const baneblade={...base,shape:'hull' as const,width:181,length:232};
  assert.equal(strategicReserveEdgePlacement(baneblade,{x:181/50.8,y:18},0),'oversized');
  assert.equal(strategicReserveEdgePlacement(baneblade,{x:181/50.8+.05,y:18},0),undefined);
});
