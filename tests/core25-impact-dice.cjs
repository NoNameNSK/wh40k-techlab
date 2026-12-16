// Only loaded into the isolated QA service; normal game rolls are unchanged.
const fs=require('node:fs'), crypto=require('node:crypto');
const lines=fs.readFileSync('apps/server/match.ts','utf8').split('\n');
const randomInt=crypto.randomInt;
let next=0;
crypto.randomInt=function(...args){
  if(args.length===2&&args[0]===1&&args[1]===7){
    const frames=[...(Error().stack??'').matchAll(/match\.ts:(\d+)/g)];
    if(frames.some(m=>lines[Number(m[1])-1]?.includes('const dice = Array.from({ length: option.toughness }')))
      return next++%10<3?1:5;
  }
  return randomInt(...args);
};
require('node:module').syncBuiltinESMExports();
