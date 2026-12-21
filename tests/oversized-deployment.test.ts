import test from 'node:test';
import assert from 'node:assert/strict';
import { oversizedDeploymentAtOwnEdge, type Piece } from '@techlab/protocol';

const tank: Piece = { name: 'Tank', id: '1-0-0-0', owner: 1, position: null, wounds: 24, oc: 8, shape: 'hull', width: 181, length: 232 };
const rect = (x: number, y: number, w: number, h: number) =>
  [{x,y}, {x:x+w,y}, {x:x+w,y:y+h}, {x,y:y+h}];

test('03.02.02: a hull too wide at any facing must touch its own deployment edge', () => {
  const half = tank.width / 50.8;
  const strip = rect(0, 12, 2 * half - 0.1, 18);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:half,y:20}, 0, strip), true);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:half+0.05,y:20}, 0, strip), false);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:half,y:37}, 0, strip), false);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:60-half,y:20}, 0, strip), false);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:half,y:20,z:1}, 0, strip), false);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:half,y:20}, 0, rect(0,12,2*half+0.1,18)), false);
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:60-half,y:20}, 0, rect(60-2*half+0.1,12,2*half-0.1,18)), true);
  const widthAt90 = tank.length / 50.8;
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:widthAt90,y:20}, 90, strip), true);
  // Facing the long side across the strip is not proof that the hull cannot fit.
  assert.equal(oversizedDeploymentAtOwnEdge(tank, {x:widthAt90,y:20}, 90, rect(0,12,2*half+0.1,18)), false);
});

test('03.02.02: an oval touches at its true tangent, even between render vertices', () => {
  const oval = {...tank, shape:'oval', width:101.6, length:152.4};
  const angle = 22;
  const radians = angle * Math.PI / 180;
  const x = Math.hypot(2 * Math.cos(radians), 3 * Math.sin(radians));
  const strip = rect(0, 5, 3.9, 30);
  assert.equal(oversizedDeploymentAtOwnEdge(oval, {x,y:20}, angle, strip), true);
  assert.equal(oversizedDeploymentAtOwnEdge(oval, {x:x+0.05,y:20}, angle, strip), false);
});
