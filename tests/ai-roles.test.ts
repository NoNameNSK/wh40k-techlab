import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { instructionsForRole, rosterRoles } from '../apps/server/ai-roles.ts';

const infantry: ModelProfile = {
  name: 'Infantry', count: 1, movement: 9, wounds: 1, oc: 1, keywords: ['Infantry'],
  footprint: { shape: 'round', diameter: 32 },
};

test('role inference includes attached points and distinguishes mission and weapon roles', () => {
  const state: Snapshot = { ...initial, armies: { 1: [
    { name: 'Fast infantry', points: 120, models: [{ ...infantry, count: 15, weapons: [{ name: 'Claws',
      count: 1, range: null, attacks: 2, hit: 3, strength: 3, ap: 0, damage: 1, keywords: [] }] }] },
    { name: 'Leader', points: 75, attachedTo: 0, models: [infantry] },
    { name: 'Scout', points: 80, models: [infantry] },
    { name: 'Gun carrier', points: 180, models: [{ ...infantry, keywords: ['Vehicle'], weapons: [{
      name: 'Cannon', count: 1, range: 36, attacks: 3, hit: 3, strength: 12, ap: -3, damage: 'D6+1', keywords: [],
    }] }] },
  ] } };
  const roles = rosterRoles(state);
  const assault = roles.get('1-0')!;
  assert.equal(assault.points, 195);
  assert.equal(assault.name, 'Fast infantry + Leader');
  assert.equal(assault.trade, true);
  assert.equal(roles.has('1-1'), false);
  assert.equal(roles.get('1-2')?.action, true);
  assert.equal(roles.get('1-3')?.specialist, 'armour');
  assert.equal(instructionsForRole(roles.get('1-2')!).length, 1);
});
