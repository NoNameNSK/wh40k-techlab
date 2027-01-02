import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
import {command,initial} from '@techlab/protocol';
import {generateCandidates,isPracticeAction,legalActions} from '../apps/server/practice/candidates.ts';
import {automatedActionAllowed,contentHash,PracticeSimulator,type Action} from '../apps/server/practice/simulator.ts';

const terminal:Action={type:'endMatch',reason:'Завершено пять раундов'};
const schema=command.shape.action;

test('literal candidate action types share the simulator safety boundary, except the explicit terminal proposal',()=>{
 const source=ts.createSourceFile('candidates.ts',readFileSync(new URL('../apps/server/practice/candidates.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
 const types=new Set<string>(),dynamic:string[]=[],unsafeModifiers:string[]=[];
 function visit(node:ts.Node){
  if(ts.isPropertyAssignment(node)){
   const name=node.name.getText(source).replace(/^['"]|['"]$/g,'');
   if(name==='type'){
    if(ts.isStringLiteral(node.initializer))types.add(node.initializer.text);
    else dynamic.push(node.getText(source));
   }
   if(['override','external','dice','declineSecondaries'].includes(name))unsafeModifiers.push(node.getText(source));
  }
  ts.forEachChild(node,visit);
 }
 visit(source);
 // All generated literals, including helper and ternary emissions, can be
 // audited without needing a synthetic full instance of every rule window.
 assert.ok(types.size>=88);assert.deepEqual(dynamic,[]);
 assert.deepEqual(unsafeModifiers,[]);
 for(const type of types){
  if(type==='endMatch')continue;
  if(type==='markForTimedEffect'){
   assert.equal(isPracticeAction({type} as Action),false);
   assert.equal(automatedActionAllowed({type} as Action),false);
   continue; // exact rule/shape exception audited below
  }
  const boundaryProbe={type} as Action; // type-only safety, not engine legality
  assert.equal(isPracticeAction(boundaryProbe),true,type);
  assert.equal(automatedActionAllowed(boundaryProbe),true,type);
 }
 for(const type of ['resolveSensorSweep','resolveAttackRoll','resolveStratagemTax','endMatch'])assert.ok(types.has(type));
 assert.ok(isPracticeAction(terminal));assert.ok(!automatedActionAllowed(terminal));
});

test('direct simulator and candidate preview reject manual scores, decline, and all old administrator-only exclusions',async()=>{
 const config={rulesVersion:'boundary-test',layouts:[]},sim=new PracticeSimulator(config),original=contentHash(sim.snapshot()),v=sim.version;
 const valid:Action[]=[
  {type:'scoreSecondary',card:'cleanse',points:5},
  {type:'approve',declineSecondaries:['cleanse']},{type:'approve',declineSecondaries:[]},
  {type:'markForTimedEffect',id:'1-0-0-0',rule:'test'},
  {type:'setDrakolithe',unit:0,count:2},{type:'setPlasmacytes',unit:0,count:2},{type:'setShrineTokens',unit:0,count:2},
  {type:'setUnitAction',id:'1-0-0-0',performing:true},
  {type:'rollBattleShock',id:'1-0-0-0',dice:[6,6]},
  {type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'manual',note:'test'}},
  {type:'setCP',value:99},{type:'setWounds',id:'1-0-0-0',wounds:0},
 ];
 const retired=['correctPrimaryHistory','overrideAdvance','overrideCharge','setDice','setRound','setScore','setTerrainHeight','setWoundsBatch'];
 for(const action of valid){
  const parsed=schema.parse(action);
  assert.equal(isPracticeAction(parsed),false,action.type);
  assert.equal(automatedActionAllowed(parsed),false,action.type);
  await assert.rejects(sim.dispatch(1,parsed),new RegExp('Administrative/external action prohibited for bot: '+action.type));
 }
 for(const type of retired){
  // These old administrative commands are no longer protocol union members.
  // Preserve their safety exclusions too, so schema changes cannot re-enable.
  const action={type} as Action;
  assert.equal(isPracticeAction(action),false,type);
  assert.equal(automatedActionAllowed(action),false,type);
  assert.equal(schema.safeParse(action).success,false,type);
  await assert.rejects(sim.dispatch(1,action),{name:'ZodError'});
 }
 let probes=0;assert.deepEqual(legalActions(initial,1,valid,{validate:()=>{probes++;return true;}}),[]);
 assert.equal(probes,0);
 for(const modifier of [{override:true},{external:true},{dice:[6]}]){
  const action={type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,...modifier} as Action;
  assert.equal(isPracticeAction(action),false);assert.equal(automatedActionAllowed(action),false);
 }
 assert.equal(contentHash(sim.snapshot()),original);assert.equal(sim.version,v);
});

test('public-window actions remain safety-allowed but the authoritative referee rejects absent windows, terminal needs final scoring',async()=>{
 const config={rulesVersion:'boundary-test',layouts:[]},sim=new PracticeSimulator(config);
 for(const action of [{type:'resolveAttackRoll',choice:'keep'},{type:'resolveStratagemTax'},{type:'resolveSensorSweep',area:0,owner:1}]){
  const parsed=schema.parse(action);
  assert.ok(isPracticeAction(parsed));assert.ok(automatedActionAllowed(parsed));
  await assert.rejects(sim.dispatch(1,parsed),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));
 }
 assert.ok(isPracticeAction(terminal));assert.ok(!automatedActionAllowed(terminal));
 assert.ok(!isPracticeAction({type:'endMatch',reason:'incorrect'}));
 await assert.rejects(sim.dispatch(1,terminal),/Administrative\/external action prohibited/);
 const final={...initial,firstPlayer:1 as const,round:5,phase:4,finalScoring:true as const};
 const finalSim=new PracticeSimulator(config,final);
 assert.ok(generateCandidates(final,1).some(c=>c.action.type==='endMatch'));
 await assert.rejects(finalSim.dispatch(1,{type:'endMatch',reason:'incorrect'}),/Administrative\/external action prohibited/);
 const accepted=await finalSim.dispatch(1,terminal);
 assert.equal(accepted.after.pending?.type,'finish');
});

test('only exact targetless Paroxysm decline crosses the shared automatic mark boundary',async()=>{
 const sim=new PracticeSimulator({rulesVersion:'boundary-test',layouts:[]});
 const skip:Action={type:'markForTimedEffect',id:'1-0-0-0',rule:'Paroxysm'};
 assert.ok(isPracticeAction(skip));assert.ok(automatedActionAllowed(skip));
 // The action shape is allowed but absent rule/window is still rejected by referee.
 await assert.rejects(sim.dispatch(1,skip),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));
 const blocked:Action[]=[
  {...skip,rule:'test'},{...skip,target:'2-0'},{...skip,target:'2-0',visible:true},
  {...skip,visible:true},{...skip,sacrifice:'1-0-0-0'},{...skip,external:true}
 ];
 for(const a of blocked){
  assert.equal(isPracticeAction(a),false);assert.equal(automatedActionAllowed(a),false);
  await assert.rejects(sim.dispatch(1,a),/Administrative\/external action prohibited/);
 }
});

test('Virulent Blessing automatic boundary admits exact decline and unasserted target, not visibility assertions or other rules',async()=>{
 const sim=new PracticeSimulator({rulesVersion:'boundary-test',layouts:[]});
 const skip:Action={type:'markForTimedEffect',id:'2-0-0-0',rule:'Virulent Blessing'};
 assert.ok(isPracticeAction(skip));assert.ok(automatedActionAllowed(skip));
 await assert.rejects(sim.dispatch(2,skip),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));
 const positive:Action={...skip,target:'1-0'};
 assert.ok(isPracticeAction(positive));assert.ok(automatedActionAllowed(positive));
 await assert.rejects(sim.dispatch(2,positive),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));
 for(const a of [{...skip,target:''},{...skip,target:'1-0',visible:true},{...skip,visible:true},{...skip,sacrifice:'2-0-0-0'},{...skip,external:true},{...skip,rule:'Blood Throne'},{...positive,rule:'Paroxysm'}] as Action[]){
  assert.equal(isPracticeAction(a),false);assert.equal(automatedActionAllowed(a),false);
  await assert.rejects(sim.dispatch(2,a),/Administrative\/external action prohibited/);
 }
});
