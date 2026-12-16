const crypto = require('node:crypto');
const original = crypto.randomInt;
let count = 0;
crypto.randomInt = function (...args) {
  if (args[0] === 1 && args[1] === 7 && Error().stack?.includes('rollDeclaredCharge')) {
    if (process.env.CHARGE_ROLL === 'double-one') return 1;
    return count++ % 2 ? 4 : 3;
  }
  return original(...args);
};
require('node:module').syncBuiltinESMExports();
