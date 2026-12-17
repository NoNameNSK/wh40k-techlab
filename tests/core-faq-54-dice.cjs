const rng = require('node:crypto');
const native = rng.randomInt;
const face = Number(process.env.QA_CORE54_FACE);
let index = 0;
rng.randomInt = function (...args) {
  if ([1, 2, 3].includes(face) && args.length === 2 && args[0] === 1 && args[1] === 7) {
    return [2, face][index++ % 2];
  }
  return native(...args);
};
require('node:module').syncBuiltinESMExports();
