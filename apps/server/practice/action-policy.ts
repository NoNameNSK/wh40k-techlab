import type {Command} from '@techlab/protocol';

type Action = Command['action'];

// Union of the former generator and simulator safety exclusions. A mission
// selection validated by the engine (e.g. Sensor Sweep) is not a manual score
// or token edit. Every allowed command still requires authoritative legality.
const excludedActions = new Set<string>([
  'adjustCP','adjustMissionVP','clearDice','correctPrimaryHistory','declareManualAttack',
  'destroyModels','editModelFreely','endMatch','finishRedeployAction','markForTimedEffect',
  'overrideAdvance','overrideCharge','overrideObjective','preBattleAction','proposeManualFight',
  'proposeManualShooting','proposeScore','proposeTerrainHeight','recordFight','recordManualStratagem',
  'recordTimedAbility','redeployToReserves','redoRollback','rerollDice','roll',
  'rollback','scoreSecondary','secureObjective','selectExtremeDie','setBattleShock',
  'setCP','setDice','setDrakolithe','setForcedMoraleDice','setMissionObjectiveToken',
  'setModelOC','setPlasmacytes','setRound','setScore','setShrineTokens',
  'setTerrainHeight','setUnitAction','setWounds','setWoundsBatch','useManualAttackMiracle',
  'useManualAttackReroll','useManualBranchingFates',
]);

/** Context-free safety boundary, intentionally not a game legality check.
 * Terminal proposals are separately admitted by exact reason and final state. */
export function automatedPracticeActionAllowed(action:Action):boolean {
  // Paroxysm and Virulent Blessing targetless declines only close optional
  // opening choices. The exact Virulent Blessing target command is also
  // admitted without asserted visibility: the live referee checks it.
  // Every other timed mark and explicit visibility assertion remain excluded.
  // Hypnotic Gaze is different from both optional marks: the rule
  // requires a real engaged target and no other field. The referee
  // independently checks the exact source, target, owner and timing.
  if(action.type==='markForTimedEffect'&&action.rule==='Hypnotic Gaze')return (
    typeof action.id==='string'&&action.id.length>0&&typeof action.target==='string'&&action.target.length>0&&
    Object.keys(action).every(key=>key==='type'||key==='id'||key==='rule'||key==='target'));
  // Required visible Blight Bombardment has an automatic verified
  // target and an authoritative no-visible-target response, not a free
  // decline. Target geometry is checked by the reducer, and no-visible
  // geometry is checked by the automated simulator.
  if(action.type==='markForTimedEffect'&&action.rule==='Blight Bombardment')return (
    typeof action.id==='string'&&action.id.length>0&&
    Object.keys(action).every(key=>key==='type'||key==='id'||key==='rule'||key==='target')&&
    (!('target' in action)||(typeof action.target==='string'&&action.target.length>0)));
  if(action.type==='markForTimedEffect')return (action.rule==='Paroxysm'||action.rule==='Virulent Blessing')&&
    typeof action.id==='string'&&action.id.length>0&&
    Object.keys(action).every(key=>key==='type'||key==='id'||key==='rule'||(action.rule==='Virulent Blessing'&&key==='target'))&&
    (!('target' in action)||(action.rule==='Virulent Blessing'&&typeof action.target==='string'&&action.target.length>0));
  return !excludedActions.has(action.type) && !/^(?:override|correct|adjust|edit|setWounds|setScore|setDice)/i.test(action.type) &&
    !('override' in action&&action.override) && !('external' in action&&action.external) &&
    !('dice' in action&&action.dice) && !(action.type==='returnToReserves'&&action.source.kind==='manual') &&
    !(action.type==='approve'&&'declineSecondaries' in action&&action.declineSecondaries);
}

/** Candidate can only propose the ordinary end-of-five-round confirmation.
 * The simulator independently verifies finalScoring before accepting it. */
export function ordinaryTerminalProposal(action:Action):boolean {
  return action.type==='endMatch'&&action.reason==='Завершено пять раундов';
}
