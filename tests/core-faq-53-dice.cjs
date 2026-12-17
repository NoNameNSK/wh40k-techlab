const rng = require('node:crypto');
const native = rng.randomInt;
let face = 0;
rng.randomInt = function (...args) {
  if (process.env.QA_CORE53_DICE === '1' && args.length === 2 && args[0] === 1 && args[1] === 7) {
    return [3, 4, 6, 2, 5, 1][face++ % 6];
  }
  return native(...args);
};
require('node:module').syncBuiltinESMExports();
