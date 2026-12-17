const rng = require('node:crypto');
const fs = require('node:fs');
const native = rng.randomInt;
const plan = process.env.QA_CORE55_PLAN;
let last = '', cursor = 0, faces = [];
rng.randomInt = function (...args) {
  if (plan && args.length === 2 && args[0] === 1 && args[1] === 7) {
    const raw = fs.readFileSync(plan, 'utf8');
    if (raw !== last) {
      last = raw;
      cursor = 0;
      faces = JSON.parse(raw).faces;
    }
    const value = faces[cursor++] ?? 6;
    if (!Number.isInteger(value) || value < 1 || value > 6) throw Error('Invalid test-only D6');
    return value;
  }
  return native(...args);
};
require('node:module').syncBuiltinESMExports();
