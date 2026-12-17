const crypto = require('node:crypto');
const randomInt = crypto.randomInt;
const rolls = { allocation: [5,5,1,5,5,1], saves: [5,5,5,5,5,6], fail: [5,5,5,5,2,3] }[process.env.QA_CORE66_DICE];
let index = 0;
crypto.randomInt = function (...args) {
  if (rolls && args.length===2 && args[0]===1 && args[1]===7) return rolls[index++%rolls.length];
  return randomInt(...args);
};
require('node:module').syncBuiltinESMExports();
