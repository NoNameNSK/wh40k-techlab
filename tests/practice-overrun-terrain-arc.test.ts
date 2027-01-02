import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {decisionOwners,generateCandidates,legalActions} from '../apps/server/practice/candidates.ts';
const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-overrun-terrain-arc-real.json',import.meta.url),'utf8')) as {steps:number;seat:P.Seat;snapshot:P.Snapshot};
const get=()=>structuredClone(fixture.snapshot),find=(s:P.Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
const opts=(s:P.Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,seed:0x50524143});
const actor=1, id='1-7-0-0',target='2-0-0-0';
const overrun=(a:P.Command['action'])=>a.type==='reformUnit'&&a.fightMove==='overrun';
function apply(s:P.Snapshot,a:P.Command['action']){return withEvaluationSeed(0x50524143,()=>applyAction(s,[],actor,a,opts(s).layouts,opts(s).missionPack).state);}
test('actual R2 v166 Lictor mandatory Overrun finds intermediate terrain-clear arc only after old candidates failed',()=>{
 const s=get(),before=structuredClone(s),m=find(s,id),e=find(s,target);
 assert.equal(fixture.steps,165);assert.equal(s.phase,4);assert.equal(s.round,2);
 assert.equal(P.canPassFight(s,actor),false);assert.equal(P.canOverrunFight(s,'1-7',actor),true);
 assert.deepEqual([...P.pileInTargets(s,[m]).groups.keys()],['2-0']);
 assert.ok(P.baseDistance(m,e)>4.39&&P.baseDistance(m,e)<4.4);assert.deepEqual(decisionOwners(s),[1]);
 assert.deepEqual(generateCandidates(s,2,opts(s)),[]);
 let probes=0;const cs=generateCandidates(s,actor,{...opts(s),clock:()=>0,maxEngineProbes:256,onEngineProbe:()=>probes++});
 assert.ok(cs.length===1&&cs.every(c=>overrun(c.action)));assert.ok(probes<=256);
 const c=cs[0];assert.match(c.reason,/terrain-clear intermediate/);
 assert.ok(c.action.type==='reformUnit');assert.deepEqual(c.action.pileInTargets,['2-0']);assert.equal(c.action.override,undefined);
 const n=apply(s,c.action),p=find(n,id);assert.ok(P.routeLength(m.position!,[p.position!])<=3+1e-7);
 assert.ok(P.inMeleeRange(p,[e]));assert.ok(P.coherence(n.models!.filter(m=>m.id.startsWith('1-7-')&&m.wounds>0)));
 assert.ok(n.fightMovement?.overrun?.includes('1-7'));assert.equal(n.fightActivation?.unit,'1-7');
 assert.deepEqual(s,before);assert.equal(P.validateTerrain(s.layout!,m,p.position!,p.angle??0,[]).length,0);
 assert.deepEqual(legalActions(s,actor,[{type:'passFight'},{type:'request'},{...c.action,pileInTargets:['2-1']},
   {...c.action,moves:[{id,position:{x:m.position!.x+3.2,y:m.position!.y},angle:0}]}],opts(s)),[]);
});
test('terrain arc never fabricates bypass or moves incoherent group; exact engine still rejects solid endpoint',()=>{
 const s=get(),m=find(s,id),e=find(s,target),w={type:'reformUnit' as const,id,moves:[{id,position:{x:25.94713068121506,y:18.84172979517448},angle:0}],fightMove:'overrun' as const,pileInTargets:['2-0']};
 assert.doesNotThrow(()=>apply(s,w));
 const end=w.moves[0].position,polygon=[{x:end.x-.2,y:end.y-.2},{x:end.x+.2,y:end.y-.2},{x:end.x+.2,y:end.y+.2},{x:end.x-.2,y:end.y+.2}];
 const blocked={...s,layout:{...s.layout!,terrain:[...s.layout!.terrain,{name:'solid endpoint control',category:'dense' as const,polygon,height:5,solids:[{polygon,bottom:0,top:5}],platforms:[]}]}};
 assert.ok(P.validateTerrain(blocked.layout,m,end,m.angle??0,[]).length);assert.throws(()=>apply(blocked,w));
 for(const c of generateCandidates(blocked,actor,{...opts(blocked),clock:()=>0,maxEngineProbes:256})){
   assert.ok(overrun(c.action));assert.doesNotThrow(()=>apply(blocked,c.action));assert.ok(c.action.type==='reformUnit'&&!c.action.override);
 }
 const far=get();find(far,target).position={x:e.position!.x-3,y:e.position!.y-3};
 assert.deepEqual(legalActions(far,actor,[w],opts(far)),[]);
 const duplicate={...w,moves:[...w.moves,...w.moves]};assert.deepEqual(legalActions(s,actor,[duplicate],opts(s)),[]);
});
