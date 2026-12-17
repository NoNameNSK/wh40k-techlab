const rng = require('node:crypto');
const actual = rng.randomInt;
let face = 0;
rng.randomInt = function (...args) {
  if (process.env.QA_CORE65_DICE==='1' && args.length===2 && args[0]===1 && args[1]===7) {
    return [5,5,1,5,3,5][face++%4];
  }
  return actual(...args);
};
require('node:module').syncBuiltinESMExports();
