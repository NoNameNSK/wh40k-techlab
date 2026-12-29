import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {decisionOwners,generateCandidates,legalActions} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const negative=JSON.parse(await readFile(new URL('./fixtures/practice-overrun-inaccessible-real.json',import.meta.url),'utf8')) as P.Snapshot;
const positive=JSON.parse(await readFile(new URL('./fixtures/practice-overrun-terrain-arc-real.json',import.meta.url),'utf8')) as {steps:number;seat:P.Seat;snapshot:P.Snapshot};
const opts=(s:P.Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,clock:()=>0,maxEngineProbes:256,seed:0x50524143});
const apply=(s:P.Snapshot,a:P.Command['action'])=>withEvaluationSeed(0x50524143,()=>applyAction(s,[],1,a,opts(s).layouts,opts(s).missionPack).state);
const find=(s:P.Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
test('paired actual prefixes: 165-command Lictor source has the exact legal arc; 178-command Lucius source has no legal fabricated continuation',()=>{
 const s=structuredClone(positive.snapshot),n=structuredClone(negative);
 assert.equal(contentHash(s),'bdaa44f35e565b75e096fb0cd69c989d61b565f7f549ed1590a868d6c804a1e9');
 assert.equal(contentHash(n),'e81b93de114d8526b7b6abacfb94fd12adbf9d72624f72ca2f1011ba7883fc7b');
 const before=structuredClone(n),start=structuredClone(s);
 assert.equal(positive.steps,165);assert.deepEqual(decisionOwners(s),[1]);assert.deepEqual(decisionOwners(n),[1]);
 assert.equal(P.canPassFight(s,1),false);assert.equal(P.canPassFight(n,1),false);
 const expected={type:'reformUnit' as const,id:'1-7-0-0',moves:[{id:'1-7-0-0',position:{x:25.94713068121506,y:18.84172979517448},angle:0}],fightMove:'overrun' as const,pileInTargets:['2-0']};
 const p=generateCandidates(s,1,opts(s));assert.deepEqual(p.map(c=>c.action),[expected]);
 const after=apply(s,expected);assert.ok(P.inMeleeRange(find(after,'1-7-0-0'),[find(after,'2-0-0-0')]));assert.equal(after.fightActivation?.unit,'1-7');
 let probes=0;const actual=generateCandidates(n,1,{...opts(n),onEngineProbe:()=>probes++});
 assert.deepEqual(actual,[]);assert.ok(probes<=256);assert.deepEqual(generateCandidates(n,2,opts(n)),[]);
 const m=find(n,'1-1-0-0'),target=find(n,'2-3-0-0'),advance={type:'reformUnit' as const,id:m.id,moves:[{id:m.id,position:{x:23.47348487448805,y:20.487371798880858},angle:0}],fightMove:'overrun' as const,pileInTargets:['2-3']};
 const forbidden:P.Command['action'][]=[{type:'passFight'},{type:'request'},{type:'passFightMovement',step:'consolidate'},{type:'proposeShot',attacker:m.id,target:target.id,mode:'melee',weapon:0},advance];
 assert.deepEqual(legalActions(n,1,forbidden,opts(n)),[]);for(const a of forbidden)assert.throws(()=>apply(n,a));
 assert.deepEqual(n,before);assert.deepEqual(s,start);
});
test('actual Lucius negative fixture has a geometric endpoint impossibility, not an inference from the capped generator',()=>{
 const s=structuredClone(negative),m=find(s,'1-1-0-0'),t=find(s,'2-3-0-0');
 assert.equal(s.round,3);assert.equal(s.phase,4);assert.equal(s.active,1);assert.equal(P.canOverrunFight(s,'1-1',1),true);
 const g=s.models!.filter(x=>x.id.startsWith('1-1-')&&x.wounds>0&&x.position);
 assert.deepEqual(g.map(x=>x.id),[m.id]);const selection=P.pileInTargets(s,g);
 assert.deepEqual([...selection.groups.keys()],['2-3']);assert.deepEqual(selection.groups.get('2-3')!.map(x=>x.id),[t.id]);
 assert.equal(m.shape,'round');assert.equal(t.shape,'round');assert.equal(m.width,m.length);assert.equal(t.width,t.length);assert.ok(!m.parts?.length&&!t.parts?.length);
 assert.ok(!P.hasKeyword(m.keywords,'FLY'));assert.equal(P.ignoresVerticalInMove(s,m),false);assert.equal(m.position!.z??0,0);assert.equal(t.position!.z??0,0);assert.equal(P.fightMoveDistance(s,m,3),3);assert.ok(P.movementSpent(m,P.movementPhaseKey(s)+':overrun')>=0);
 assert.ok(Math.abs(P.baseDistance(m,t)-4.963419581759933)<1e-8);
 // Enlarged necessary disk intersection covers every endpoint within
 // 3 inches of the origin and 2 inches of the target's round base.
 // Values include the rules engine's adjacent geometry epsilon.
 const R=3+1.1e-5,r=(m.width+t.width)/50.8+2+1e-6;
 // Authority requires an engagement endpoint against any enemy, not
 // just a selected closest target. Rule out all other retained/live
 // on-board enemies by horizontal distance, independent of elevation.
 const ground=(x:P.BoardModel)=>({...x,position:{...x.position!,z:0}});
 const others=P.fightGeometryModels(s).filter(x=>x.owner!==m.owner&&x.id!==t.id&&x.position&&x.wounds>0);
 // Circumscribed radius covers all polygon rotations/compound parts
 // (including round outlines whose polygon metric varies by angle).
 const radius=(x:P.BoardModel)=>(x.shape==='hull'?Math.hypot(x.width,x.length):Math.max(x.width,x.length))/50.8;
 const otherLowerBounds=others.flatMap(x=>P.footprintPieces(ground(x)).map(part=>
   Math.hypot(m.position!.x-part.position!.x,m.position!.y-part.position!.y)-radius(m)-radius(part)));
 assert.ok(otherLowerBounds.every(gap=>gap>R+2+1e-6));
 const dx=t.position!.x-m.position!.x,dy=t.position!.y-m.position!.y,D=Math.hypot(dx,dy),ux=dx/D,uy=dy/D;
 const xmin=D-r,xmax=R,intersection=(R*R-r*r+D*D)/(2*D);
 assert.ok(0<xmin&&xmin<intersection&&intersection<xmax&&xmax<D);
 // In this interval the first disk's half-height decreases, the
 // second increases, hence their overlap's maximal ordinate is at
 // the crossing. Bound every legal horizontal endpoint by a disc
 // enclosing the entire rectangular intersection.
 const h=Math.sqrt(R*R-intersection*intersection),cx=(xmin+xmax)/2;
 const center={x:m.position!.x+ux*cx,y:m.position!.y+uy*cx};
 const bound=Math.hypot((xmax-xmin)/2,h);
 const wall=s.layout!.terrain.find(x=>x.name==='AB · 15.1')!,solid=wall.solids!.find(x=>x.polygon.some(p=>p.x===23.3763&&p.y===19.9703))!;
 const vertex=solid.polygon.find(p=>p.x===23.3763&&p.y===19.9703)!;
 assert.equal(solid.bottom,0);assert.ok(solid.top>R+1e-6);
 // The actual round rendered outline under-approximates the circle.
 // Its inradius is invariant under rotations; use that stricter
 // radius rather than relying on the nominal physical radius.
 const outline=P.outline(m,{x:0,y:0}),inradius=Math.min(...outline.map((a,i)=>{const b=outline[(i+1)%outline.length];return Math.abs(a.x*b.y-a.y*b.x)/Math.hypot(b.x-a.x,b.y-a.y);}));
 const distance=Math.hypot(center.x-vertex.x,center.y-vertex.y);
 assert.ok(distance+bound<inradius-1e-6,`entire lens intersects wall: ${distance+bound} < ${inradius}`);
 // At a representative point in the lens actual terrain authority
 // independently denies its endpoint. The inequality applies to any
 // rotation or bent path with the same max movement, not only samples.
 assert.ok(P.validateTerrain(s.layout!,{...m,position:null},center,m.angle??0,[]).some(i=>i.includes('AB · 15.1')));
});
