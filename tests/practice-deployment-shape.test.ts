import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,coherence,overlapsAt,isHidden,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {deploymentContourShapes} from '../apps/server/practice/deployment-shape.ts';
const contour=[{x:6,y:12},{x:17,y:23},{x:12,y:28},{x:1,y:17}];
const roster=[{name:'Alpha',models:[{name:'Alpha',count:5,movement:6,wounds:1,toughness:4,save:3,leadership:7,oc:1,keywords:['INFANTRY'],footprint:{shape:'round' as const,diameter:32},weapons:[]}]}];
test('terrain contour proposals follow diagonal edge and use actual group geometry',()=>{
 let s=applyAction(initial,[],1,{type:'setRoster',roster}).state;
 s={...s,pending:null,layout:{id:'angle',name:'Angle',terrainAreas:[contour],terrain:[{name:'Dense',category:'dense',polygon:[{x:7,y:14},{x:8,y:15},{x:7.8,y:15.2},{x:6.8,y:14.2}],height:1,solids:[],platforms:[]}],objectives:[],zones:{defender:[{x:0,y:0},{x:28,y:0},{x:28,y:44},{x:0,y:44}],attacker:[{x:32,y:0},{x:60,y:0},{x:60,y:44},{x:32,y:44}]}},setup:{sideWinner:1,defender:1,ready:[],declared:[],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}},deployment:{next:1,completed:[],skip:[]}}} as Snapshot;
 const g=s.models!.filter(m=>m.owner===1);
 const a=deploymentContourShapes(s,g,()=>false,32);
 assert.ok(a.some(x=>x.edgeAngle%90!==0),'slanted edge');
 assert.ok(a.some(x=>x.shape==='cluster'),'nonlinear cluster');
 for(const x of a){
  const p=g.map((m,i)=>({...m,position:x.placements[i].position,angle:x.placements[i].angle}));
  assert.equal(coherence(p),true);assert.ok(p.every(m=>!overlapsAt(m,m.position!,m.angle,p)));assert.equal(x.hidden,p.filter(m=>isHidden(s,m)).length);
 }
 assert.equal(deploymentContourShapes(s,g,()=>true).length,0);
});
