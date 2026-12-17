// Test-only deterministic dice for an isolated server. No production hooks.
const fs = require('node:fs');
const crypto = require('node:crypto');
const lines = fs.readFileSync('apps/server/match.ts','utf8').split('\n');
const original = crypto.randomInt;
let terrorRoll = 0;
let demiseRoll = 0;
let swarmRoll = 0;
let shadowRoll = 0;
crypto.randomInt = function (...args) {
  if (args.length === 2 && args[0] === 1 && args[1] === 7) {
    const stack = Error().stack ?? '';
    if (process.env.QA_DICE_MODE === 'grizzled-hit-one') {
      const combatLines = fs.readFileSync('packages/protocol/combat.ts','utf8').split('\n');
      const frames = [...stack.matchAll(/combat\.ts:(\d+)/g)].map(m=>Number(m[1])-1);
      return frames.some(i=>combatLines[i]?.includes('const value = roll()') &&
        combatLines[i+1]?.includes('const source = rerollSources.hit')) ? 6 : 1;
    }
    if (process.env.QA_DICE_MODE === 'counterpredation-four') return 4;
    if (stack.includes('loseMortalWound')) return 4;
    if (stack.includes('rollUnitPsychic')) return 4;
    if (process.env.QA_DICE_MODE === 'terror' && stack.includes('resolveTerrorFromTheDeep') && !stack.includes('resolveMultiTargetMortalWounds')) {
      return [1, 3, 4, 5][terrorRoll++ % 4];
    }
    if (process.env.QA_DICE_MODE === 'barrier') {
      const source = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m=>Number(m[1])-1);
      if (source.some(i=>lines.slice(i-3,i+4).some(l=>l.includes('state.cabalRitual = { owner: actor')) ||
        lines[i]?.includes('Math.ceil(rollDie(state, actor, 3) / 2) + (improved'))) return 4;
      const calls = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m=>lines[Number(m[1])-1] ?? '');
      if (calls.some(line => line.includes('const die = action.use ? rollDie'))) return 1;
      if (calls.some(line => line.includes('const damage = Math.ceil(rollDie'))) return 4;
    }
    if (process.env.QA_DICE_MODE === 'hunting-one') return stack.includes('resolveHuntingGrounds') ? 1 : 6;
    if (process.env.QA_DICE_MODE === 'hunting-two') return /resolveHuntingGrounds|forcedBattleShockDice/.test(stack) ? 2 : 6;
    if (/^crusher-(one|two)$/.test(process.env.QA_DICE_MODE ?? '')) return stack.includes('queueAttackFightOnDeath') ? (process.env.QA_DICE_MODE === 'crusher-two' ? 2 : 1) : 6;
    if (process.env.QA_DICE_MODE === 'frenzy-three') return stack.includes('queueAttackFightOnDeath') ? 3 : 6;
    if (process.env.QA_DICE_MODE === 'frenzy-four') return stack.includes('queueAttackFightOnDeath') ? 4 : 6;
    if (process.env.QA_DICE_MODE === 'disruption-four' || process.env.QA_DICE_MODE === 'disruption-three') return stack.includes('applyAction') ? (process.env.QA_DICE_MODE === 'disruption-four' ? 4 : 3) : 6;
    if (process.env.QA_DICE_MODE === 'smothering-faces') {
      const calls = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m => Number(m[1]) - 1);
      if (calls.some(i => lines.slice(i - 7, i + 1).some(line => line.includes("case 'useSmotheringShadow'")))) {
        return [1, 2, 3, 4, 5, 6][shadowRoll++ % 6];
      }
      if (calls.some(i => lines[i]?.includes('index === 0 && replacement ? replacement.value : rollDie'))) return 2;
    }
    if (process.env.QA_DICE_MODE === 'ordinary-hit') return 5;
    if (process.env.QA_DICE_MODE === 'swarming-faces') return [5, 6][swarmRoll++ % 2];
    if (/^adaptive-(three|four)$/.test(process.env.QA_DICE_MODE ?? '')) {
      if (stack.includes('woundLoss')) return process.env.QA_DICE_MODE === 'adaptive-three' ? 3 : 4;
      if (stack.includes('poolSaves')) return 1;
      if (stack.includes('queueSpiritLeech')) return 2;
      return 6;
    }
    if (/^viscera-(fail|trigger)$/.test(process.env.QA_DICE_MODE ?? '')) {
      if (stack.includes('poolSaves')) return 1;
      const calls = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m=>lines[Number(m[1])-1] ?? '');
      if (calls.some(line => line.includes("dice[2] === '3' ? Math.ceil(rollDie(state, actor, 3)"))) {
        return [2, 6][demiseRoll++ % 2];
      }
      if (calls.some(line => line.includes('const roll = failSafe ?'))) return process.env.QA_DICE_MODE === 'viscera-trigger' ? 6 : 1;
      return 6;
    }
    if (process.env.QA_DICE_MODE === 'gsc-ambush') return /poolSaves|woundLoss/.test(stack) ? 1 : 6;
    if (process.env.QA_DICE_MODE === 'endless-real') {
      const calls = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m=>lines[Number(m[1])-1] ?? '');
      if (calls.some(line => line.includes("rule: 'Endless Swarm', fullModels:"))) return [2, 6][swarmRoll++ % 2];
      if (stack.includes('poolSaves')) return 1;
      return 6;
    }
    if (process.env.QA_DICE_MODE === 'casualty') {
      const calls = [...stack.matchAll(/match\.ts:(\d+)/g)].map(m=>Number(m[1])-1);
      if (calls.some(i => lines.slice(i-5,i+5).some(line=>line.includes('const damageDie = mucolid')))) return 2;
      return 6;
    }
  }
  return original(...args);
};
require('node:module').syncBuiltinESMExports();
