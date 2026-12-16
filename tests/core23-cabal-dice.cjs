// Only loaded by the isolated audit server. Simulate a channel die of 3 and a D3 damage roll of 2.
const crypto = require('node:crypto');
const random = crypto.randomInt;
const lines = require('node:fs').readFileSync('apps/server/match.ts','utf8').split('\n');
crypto.randomInt = function (...args) {
  if (args[0] === 1 && args[1] === 7) {
    const caller = [...(Error().stack ?? '').matchAll(/match\.ts:(\d+)/g)].map(m => lines[Number(m[1])-1] ?? '');
    if (caller.some(l => l.includes('ritual.dice.push(rollDie(state, actor))'))) return 3;
    if (caller.some(l => l.includes('const wounds = Math.ceil(rollDie(state, actor, 3) / 2)'))) return 4;
  }
  return random(...args);
};
require('node:module').syncBuiltinESMExports();
