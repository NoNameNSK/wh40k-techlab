/** Player-visible command enumerator. No policy, scoring, future random draws or
 * full-room state enters this module. The referee revalidates on submission. */
import * as P from '@techlab/protocol';
import type { Command, Seat, Snapshot } from '@techlab/protocol';
import { applyAction, previewOpeningRosterOptions, withPracticeOpeningRosterMemo, virulentBlessingTargetVisible, blightBombardmentTargetVisible } from '../match.ts';
import { withEvaluationSeed } from '../match-random.ts';
import { observePlayer } from './observation.ts';
import { automatedPracticeActionAllowed,ordinaryTerminalProposal } from './action-policy.ts';
import type {SoftCombatIntent} from './strategy.ts';
import type {PlannedRangedWitness} from './target-package-quality.ts';
import {dedicatedTransportFormations} from './transport-formation.ts';
import {deploymentContourShapes} from './deployment-shape.ts';
import {reserveFormationAlternatives} from './deployment-reserves.ts';
import {reviewedSplitActions,reviewedFormationAlternatives} from './deployment-formation-v3.ts';
import {deploymentRoleSlots} from './deployment-roles.ts';

type Action = Command['action'];
type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Layout = NonNullable<Snapshot['layout']>;
type MissionPack = NonNullable<Snapshot['missions']>['pack'];
type Placement = {id:string; position:Point; angle?:number; waypoints?:Point[]};
export type CandidateKind = 'setup'|'decision'|'movement'|'attack'|'mission'|'resource'|'pass';
export type Candidate = {action:Action; reason:string; kind:CandidateKind; validation:'engine'|'public-window'};
export interface CandidateOptions {
  layouts?:Layout[];
  missionPack?:MissionPack;
  /** Explicit caller/source matched format for mandatory ingress reserves only.
   * Never infer a point limit from army totals or hidden opposing formation. */
  formationPointLimit?:1000|2000|3000;
  expanded?:boolean;
  /** Explicit supervised pre-battle experiment; legacy candidate stream unchanged. */
  deploymentReview?:true|'v3';
  /** Opt-in target shortlist, lazily requested only after the ordinary first rotation. */
  combatIntents?:readonly SoftCombatIntent[]|((stopped:()=>boolean)=>readonly SoftCombatIntent[]);
  /** Experimental ordinary Shooting extra: one visible turn-plan target beyond the usual closest five. */
  assignedShootingTargets?:Readonly<Record<string,string>>;
  /** Development-only task-guided ordering within the same finite ordinary
   * probe envelope. No legality/phase permission or new command type. */
  hierarchyTasks?:readonly {unit:string;target?:Point;targetUnit?:string;rangedWitness?:PlannedRangedWitness}[];
  maxCandidates?:number;
  /** Absolute performance.now() deadline. Obtain at least one legal fallback before honoring it. */
  deadlineMs?:number;
  /** External cap applies even before a fallback is found. A caller may
   * reserve optional work headroom via deadlineMs. */
  hardDeadlineMs?:number;
  /** Explicit tiny-budget compatibility only: one initial legality probe
   * may be attempted if no candidate exists. True elapsed remains reported. */
  tinyInitialProbeGrace?:boolean;
  /** Monotonic clock seam for deterministic deadline control tests. */
  clock?:()=>number;
  seed?:number;
  /** Optional authoritative-equivalent checker on the observation alone. */
  validate?:(snapshot:Snapshot, seat:Seat, action:Action)=>boolean;
  /** Count every legality probe, including engine rejection; visible-only windows do not probe. */
  onEngineProbe?:()=>void;
  /** Notify ranking immediately, with only the player's hypothetical observation.
   * A custom validate function or a public-only window has no hypothetical state. */
  onLegalCandidate?:(candidate:Candidate,hypothetical?:Snapshot)=>void;
  /** Hard total engine-probe limit, including rejected attempts. */
  maxEngineProbes?:number;
  /** Explain rejected proposals and unsupported mandatory windows without emitting raw state. */
  diagnostic?:(entry:{action:string; reason:string})=>void;
}
const both:Seat[]=[1,2], other=(s:Seat):Seat=>s===1?2:1;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const ownerOf=(id:string):Seat=>id.startsWith('1-')?1:2;
const all=(s:Snapshot)=>s.models??[];
const on=(s:Snapshot)=>all(s).filter(m=>m.position&&m.wounds>0);
const own=(s:Snapshot,seat:Seat)=>on(s).filter(m=>m.owner===seat);
function groups(ms:Model[]):Model[][] { const g=new Map<string,Model[]>(); for(const m of ms){const k=unit(m.id);g.set(k,[...(g.get(k)??[]),m]);} return [...g.values()]; }
function at(s:Snapshot,id:string){return all(s).find(m=>m.id===id);}
// Phase-close destruction revival becomes mandatory only when the
// referee has actually rolled a current-phase entry for a dead model.
function rolledRevivalWindow(s:Snapshot){
  for(const entry of s.willOfIron??[]){
    if(!entry.roll||entry.phase!==P.movementPhaseKey(s))continue;
    const model=at(s,entry.id);
    if(model&&model.wounds===0&&!model.position)return {entry,model};
  }
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));
function nearest(a:Model, enemies:Model[]):Model|undefined{return enemies.slice().sort((l,r)=>P.baseDistance(a,l)-P.baseDistance(a,r))[0];}
function towards(a:Point,b:Point,length:number):Point{const d=distance(a,b);return d>1e-9?{x:a.x+(b.x-a.x)*Math.min(1,length/d),y:a.y+(b.y-a.y)*Math.min(1,length/d),...(a.z!==undefined?{z:a.z}:{})}:{...a};}
const quant=(n:number)=>Math.round(n*1000)/1000;
function pointKey(p:Point){return [quant(p.x),quant(p.y),quant(p.z??0)].join(':');}
function uniquePoints(ps:Point[]):Point[]{return [...new Map(ps.map(p=>[pointKey(p),p])).values()];}
function inBounds(p:Point){return p.x>=0&&p.x<=60&&p.y>=0&&p.y<=44&&(p.z??0)>=0&&(p.z??0)<=24;}
function ownUnit(s:Snapshot, id:string){return on(s).filter(m=>unit(m.id)===unit(id));}
export function isPracticeAction(a:Action):boolean {
  return ordinaryTerminalProposal(a)||automatedPracticeActionAllowed(a);
}
function broadGeometry(s:Snapshot,members:Model[],placements:Placement[],limit?:number,strictEnemy=false):boolean{
  const ids=new Set(members.map(m=>m.id));
  if(placements.length!==ids.size||new Set(placements.map(p=>p.id)).size!==ids.size||placements.some(p=>!ids.has(p.id)))return false;
  const map=new Map(placements.map(p=>[p.id,p]));
  const projected=members.map(m=>({...m,position:map.get(m.id)!.position,angle:map.get(m.id)!.angle??m.angle??0}));
  const others=on(s).filter(m=>!ids.has(m.id));
  if(!P.coherence(projected))return false;
  // Same ordered neighbours for each projected model; don't allocate a
  // complete board-sized array for every member of a large formation.
  const overlaps=[...others,...projected];
  for(const m of projected){
    const p=m.position!, source=members.find(x=>x.id===m.id)!, placement=map.get(m.id)!;
    if(!P.fitsBattlefield(m,p,m.angle??0)||!inBounds(p)||P.overlapsAt(m,p,m.angle??0,overlaps))return false;
    if(limit!==undefined&&source.position&&P.routeLength(source.position,[...(placement.waypoints??[]),p])>limit+1e-5)return false;
    if(strictEnemy&&P.enemyWithin(m,p,m.angle??0,others,2,5))return false;
  }
  return true;
}
/** Necessary terrain proof for the ordinary ground-level full-unit reform.
 * The engine calls placeModel for every member on an isolated board of that
 * member and all non-unit models, then checks the grounded final endpoint.
 * Reuse those exact protocol terrain checks, leaving uncertain movement
 * modes, temporary off-ground paths and other reactions to the engine. */
export function ordinaryReformTerrainIssue(s:Snapshot,seat:Seat,members:Model[],placements:Placement[]):string|undefined{
  if(!s.layout||!s.firstPlayer||s.phase!==1||s.active!==seat||s.preBattle||s.pending||s.proximityMove||
      s.manualMovementDraft||!members.length||members.some(m=>m.owner!==seat||m.wounds<=0||!m.position))return;
  const id=unit(members[0].id);
  if(P.advanceFor(s,id)||P.fallBackFor(s,id))return;
  const group=all(s).filter(m=>m.owner===seat&&m.wounds>0&&unit(m.id)===id);
  if(group.length!==members.length||group.some((m,i)=>m.id!==members[i].id))return;
  const map=new Map(placements.map(p=>[p.id,p]));
  if(placements.length!==group.length||map.size!==group.length||group.some(m=>!map.has(m.id)))return;
  if(group.some(m=>(m.position?.z??0)!==0)||placements.some(p=>(p.position.z??0)!==0||p.waypoints?.some(w=>(w.z??0)!==0)))return;
  const ids=new Set(group.map(m=>m.id)),others=all(s).filter(m=>!ids.has(m.id));
  const terrainMode=(state:Snapshot,m:Model,traversal:ReturnType<typeof P.unrestrictedModelMovement>):boolean|'flight'|'horizontal'|'low'=>
    P.fliesForMove(state,m)?'flight':P.canScuttle(state,m)||(P.translocationShroud(state,m.id)?'horizontal':P.terrainBypassMode(traversal));
  for(const m of group){
    const p=map.get(m.id)!,angle=p.angle??m.angle??0;
    // Grounded endpoint: reformUnit uses this exact final placement
    // check even for an infantry/FLY model permitted to cross a wall.
    const endpoint=P.validateTerrain(s.layout,{...m,position:null},p.position,angle,[]);
    if(endpoint.length)return endpoint.join(' · ');
    // The actual per-model reducer uses the traversal from the full
    // pre-move unit, but flight/scuttling/shroud from the isolated draft.
    // Crossing record hooks change only crossedMoveTargets. Avoid pruning
    // any case with different permission classifications between these
    // two views; no invented flight or horizontal terrain bypass.
    const isolated:Snapshot={...s,models:[m,...others]};
    const native=P.unrestrictedModelMovement(s,m,'move');
    const through=terrainMode(isolated,m,native??P.unrestrictedModelMovement(isolated,m,'move'));
    if(terrainMode(s,m,native)!==through)continue;
    const trace=P.traceTemporaryMovement(s.layout,m,p.position,angle,p.waypoints??[],through);
    if(trace.issues.length)return trace.issues.join(' ? ');
  }
}
/** Cheap exact endpoint guards for ordinary rigid charge proposals. The
 * referee uses these same contacts and endpoint terrain predicates after
 * placing the models. Do not prune based on an estimated route or score. */
function chargeEndpointGeometry(s:Snapshot,g:Model[],moves:Placement[],ids:string[]):boolean{
  const projected=g.map((model,i)=>({...model,position:moves[i].position,angle:moves[i].angle??model.angle??0}));
  // Check the same necessary target-contact predicate before testing the
  // whole formation against every other model or any terrain.
  const enemies=all(s).filter(m=>m.owner!==g[0].owner);
  if(ids.some(id=>!projected.some(m=>P.inMeleeRange(m,enemies.filter(e=>unit(e.id)===id)))))return false;
  const unwanted=enemies.filter(e=>!ids.includes(unit(e.id)));
  return !projected.some(m=>P.inMeleeRange(m,unwanted))&&
    (!s.layout||projected.every(m=>!P.validateTerrain(s.layout!,{...m,position:null},m.position,m.angle,[]).length));
}
/** Bounded ordinary single-target, same-level small infantry fallback.
 * Unlike rigid translation, models can occupy different legal spaces around
 * walls and each other. Candidate generation is conservative; the actual
 * engine still verifies every whole-unit route and mandatory endpoint. */
function* nonRigidChargeFormations(s:Snapshot,g:Model[],ids:string[],limit:number,stopped:()=>boolean):Generator<Placement[]>{
  if(ids.length!==1||g.length<2||g.length>8||limit<=0||limit>12||
    g.some(m=>m.shape!=='round'||m.parts?.length||!P.hasKeyword(m.keywords,'INFANTRY')||(m.position?.z??0)!==0))return;
  const allTargets=on(s).filter(m=>m.owner!==g[0].owner&&ids.includes(unit(m.id)));
  if(allTargets.length!==1||(allTargets[0].position?.z??0)!==0)return;
  const target=allTargets[0],ownIDs=new Set(g.map(m=>m.id)),others=on(s).filter(m=>!ownIDs.has(m.id)),
    unwanted=others.filter(m=>m.owner!==g[0].owner&&!ids.includes(unit(m.id)));
  const choices:{model:Model;score:number}[][]=[];
  for(const m of g){
    const start=m.position!,angle=m.angle??0,traversal=P.unrestrictedModelMovement(s,m,'charge'),
      mode=P.fliesForMove(s,m)?'flight':P.canScuttle(s,m)||P.terrainBypassMode(traversal);
    const points:{model:Model;score:number}[]=[];
    const prior=P.baseDistance(m,target);
    // Bound the search around the target's actual footprint rather than the
    // whole board. Quarter-inch lattice with a hard 12-inch move bound.
    const radius=Math.max(target.width,target.length)/25.4+Math.max(m.width,m.length)/25.4+2;
    for(let dx=-limit;dx<=limit;dx+=.25)for(let dy=-limit;dy<=limit;dy+=.25){
      if(stopped())return;
      if(Math.hypot(dx,dy)>limit)continue;
      const position={x:quant(start.x+dx),y:quant(start.y+dy)};
      if(distance(position,target.position!)>radius||!inBounds(position))continue;
      const model={...m,position};
      if(!P.inMeleeRange(model,[target]))continue;
      const gap=P.baseDistance(model,target);
      if(gap>=prior-1e-7||!P.fitsBattlefield(model,position,angle)||
          P.overlapsAt(model,position,angle,others)||P.inMeleeRange(model,unwanted)||
          P.chargeMoveCrossesEnemy(s,m,position,angle,[],traversal)||
          s.layout&&P.validateTerrain(s.layout,m,position,angle,[],mode).length)continue;
      points.push({model,score:gap+(gap>1?2:0)+.01*Math.hypot(dx,dy)});
    }
    if(!points.length)return;
    choices.push(points.sort((a,b)=>a.score-b.score).slice(0,128));
  }
  let beam:{members:Model[];score:number}[]=[{members:[],score:0}];
  for(const options of choices){
    const next:typeof beam=[];
    for(const b of beam)for(const c of options){
      if(stopped())return;
      if(P.overlapsAt(c.model,c.model.position!,c.model.angle??0,b.members))continue;
      next.push({members:[...b.members,c.model],score:b.score+c.score});
    }
    beam=next.sort((a,b)=>a.score-b.score).slice(0,128);
    if(!beam.length)return;
  }
  for(const b of beam){
    if(stopped())return;
    if(!P.coherence(b.members))continue;
    yield b.members.map(m=>({id:m.id,position:m.position!,angle:m.angle??0}));
  }
}
function translate(members:Model[],goal:Point,via?:Point):Placement[]{
  const start=members[0].position!;
  const shift=(p:Point,m:Model):Point=>({x:quant(p.x+m.position!.x-start.x),y:quant(p.y+m.position!.y-start.y),...(m.position!.z!==undefined?{z:m.position!.z}:{})});
  return members.map(m=>({id:m.id,position:shift(goal,m),angle:m.angle??0,...(via?{waypoints:[shift(via,m)]}:{})}));
}
function grid(s:Snapshot,ms:Model[],p:Point,columns:number,angle=0):Placement[]{
  const positions=P.gridPositions(ms,p,columns,angle);
  return ms.map((m,i)=>({id:m.id,position:positions[i],angle}));
}
function searchPoints(s:Snapshot,seat:Seat,expanded=false,anchor?:Model):Point[]{
  const objectives=s.layout?.objectives.flatMap(x=>x.marker?[x.marker]:[])??[];
  const fromTerrain=s.layout?.terrain.flatMap(t=>t.polygon.flatMap(p=>[{x:p.x-1.5,y:p.y},{x:p.x+1.5,y:p.y},{x:p.x,y:p.y-1.5},{x:p.x,y:p.y+1.5}]))??[];
  const border=seat===s.setup?.defender?s.layout?.zones?.defender:s.layout?.zones?.attacker;
  const center=border?.length?{x:border.reduce((a,p)=>a+p.x,0)/border.length,y:border.reduce((a,p)=>a+p.y,0)/border.length}:{x:30,y:22};
  const step=expanded?1.25:2.5;
  const lattice:Point[]=[];
  for(let x=1.5;x<59;x+=step)for(let y=1.5;y<43;y+=step)lattice.push({x,y});
  // Near zone's forward edge and mission space, not tied to a particular side.
  const rank=(p:Point)=>distance(center,p)*.16+Math.min(...(objectives.length?objectives:[{x:30,y:22}]).map(q=>distance(p,q)))*.55+distance(p,{x:30,y:22})*.25;
  return uniquePoints([...objectives,...fromTerrain,...lattice, ...(anchor?.position?[anchor.position]:[])].filter(inBounds)).sort((a,b)=>rank(a)-rank(b));
}
function movementGoals(s:Snapshot,ms:Model[],seat:Seat,max:number,expanded:boolean):{point:Point;via?:Point;reason:string}[]{
  const start=ms[0].position!;
  const enemy=on(s).filter(m=>m.owner!==seat);
  const list:{point:Point;via?:Point;reason:string}[]=[];
  const push=(target:Point,reason:string,fraction=1)=>{if(distance(start,target)<.12)return;const point=towards(start,target,Math.min(distance(start,target),max*fraction));if(inBounds(point))list.push({point,reason});};
  for(const o of s.layout?.objectives??[]){if(!o.marker)continue;push(o.marker,'mission objective');for(const offset of [[2,0],[-2,0],[0,2],[0,-2]])push({x:o.marker.x+offset[0],y:o.marker.y+offset[1]},'objective edge');}
  for(const e of enemy.slice().sort((l,r)=>P.baseDistance(ms[0],l)-P.baseDistance(ms[0],r)).slice(0,expanded?7:3)){
    const d=P.baseDistance(ms[0],e);
    if(d>2.2)push(towards(start,e.position!,Math.max(0,d-2.35)),'approach attack range');
    for(const r of [6,12,18,24])if(d>r)push(towards(start,e.position!,Math.max(0,d-r+.1)),'weapon range boundary '+r);
    const dx=start.x-e.position!.x,dy=start.y-e.position!.y,length=Math.hypot(dx,dy)||1;
    push({x:start.x+dx/length*max,y:start.y+dy/length*max},'screen / withdraw');
  }
  for(const terrain of s.layout?.terrain??[])for(const v of terrain.polygon){
    if(distance(start,v)<max+6)for(const offset of [[1.25,0],[-1.25,0],[0,1.25],[0,-1.25]])push({x:v.x+offset[0],y:v.y+offset[1]},'cover / passage');
  }
  const angles=expanded?24:12;
  for(let i=0;i<angles;i++)for(const f of expanded?[.33,.66,1]:[.6,1])push({x:start.x+Math.cos(i*2*Math.PI/angles)*max*f,y:start.y+Math.sin(i*2*Math.PI/angles)*max*f},'directional waypoint');
  // Alternate routes around blocked straight approaches: first leg orthogonal
  // to travel, then toward the target; never spend more than available move.
  for(const entry of list.slice(0,expanded?20:8)){
    const dx=entry.point.x-start.x,dy=entry.point.y-start.y,len=Math.hypot(dx,dy);
    if(len<1)continue;
    for(const sign of [-1,1]){
      const via={x:start.x-dy/len*max*.3*sign,y:start.y+dx/len*max*.3*sign};
      if(!inBounds(via))continue;
      const point=towards(via,entry.point,max-distance(start,via));
      if(inBounds(point))list.push({point,via,reason:'alternate passage'});
    }
  }
  const byReason=new Map<string,typeof list>();
  for(const e of new Map(list.map(e=>[pointKey(e.point)+'|'+(e.via?pointKey(e.via):''),e])).values()){
    const key=e.reason.startsWith('weapon range')?'range':e.reason;
    byReason.set(key,[...(byReason.get(key)??[]),e]);
  }
  // First pass across different tactical families avoids filling the budget
  // solely with minor variants of the first marker.
  const families=['mission objective','approach attack range','range','screen / withdraw','cover / passage','objective edge','directional waypoint','alternate passage'];
  const ordered:typeof list=[];
  for(let i=0;i<Math.max(...[...byReason.values()].map(v=>v.length),0);i++)for(const k of families){
    const e=byReason.get(k)?.[i];if(e)ordered.push(e);
  }
  return ordered;
}

/** At most two extra endpoints per unit. This proposes geometry, never an
 * attack or simulated damage; all routes still go through the shared engine
 * probe, including phase, movement, terrain and mission permission checks. */
function targetAwareGoals(s:Snapshot,g:Model[],seat:Seat,limit:number,intent:SoftCombatIntent|undefined,
  stopped:()=>boolean,ordinary:ReturnType<typeof movementGoals>):ReturnType<typeof movementGoals>{
  const result:ReturnType<typeof movementGoals>=[];
  const anchor=g[0].position!;
  const seen=new Set(ordinary.filter(e=>!e.via).map(e=>pointKey(e.point)));
  for(const h of (intent?.targets??[]).slice(0,2)){
    if(stopped())break;
    const source=g.find(m=>m.id===h.sourceModel),target=on(s).find(m=>m.id===h.targetModel&&m.owner!==seat&&unit(m.id)===h.targetUnit);
    if(!source?.position||!target?.position||h.feasibility==='unavailable'||
      h.kind==='charge'&&P.hasKeyword(target.keywords,'AIRCRAFT')&&!g.some(m=>P.hasKeyword(m.keywords,'FLY')))continue;
    const w=P.boardModelProfile(s,source)?.weapons?.[h.weapon];
    if(!w?.count||h.kind==='ranged'&&(w.range===null||!P.supportsAutomaticShooting(w))||
      h.kind==='charge'&&(w.range!==null||!P.supportsAutomaticMelee(w)))continue;
    const ranged=h.kind==='ranged',range=w.range??12;
    const gap=ranged?P.baseDistance(source,target):P.chargeDistance([source],[target]);
    const heading=Math.atan2(target.position.y-source.position.y,target.position.x-source.position.x);
    const beforeLOS=ranged&&P.visibleToShooter(s,source,target);
    const beforeLane=beforeLOS&&gap<=range+1e-7;
    const beforeCharge=!ranged&&P.eligibleChargeTargets(s,seat,g,12).has(h.targetUnit);
    const normal=Math.min(...g.map(m=>P.movementCharacteristic(s,m,true)));
    const boundary=Math.min(limit,Math.max(.15,gap-range+.12));
    const lengths:[number,number][]=[[0,boundary],[Math.PI/6,limit],[-Math.PI/6,limit],
      [Math.PI/3,limit],[-Math.PI/3,limit],[0,limit],[Math.PI/2,limit*.5],[-Math.PI/2,limit*.5],
      [Math.PI/8,limit*.8],[-Math.PI/8,limit*.8],[Math.PI/4,limit*.8],[-Math.PI/4,limit*.8]];
    for(const [offset,length] of lengths){
      if(stopped())break;
      const point={...anchor,x:anchor.x+Math.cos(heading+offset)*length,y:anchor.y+Math.sin(heading+offset)*length};
      const key=pointKey(point);
      if(seen.has(key))continue;
      seen.add(key);
      const placements=translate(g,point);
      if(!broadGeometry(s,g,placements,limit,true))continue;
      const shifts=new Map(placements.map(p=>[p.id,p.position]));
      const projected={...s,models:all(s).map(m=>shifts.has(m.id)?{...m,position:shifts.get(m.id)!}:m)};
      const moved=at(projected,source.id)!,members=ownUnit(projected,source.id);
      const afterGap=ranged?P.baseDistance(moved,target):P.chargeDistance([moved],[target]);
      const lane=ranged&&P.visibleToShooter(projected,moved,target);
      const advance=P.advanceFor(s,source.id);
      const currentPermission=ranged?!P.timedShootingBan(s,unit(source.id))&&s.lastRangedAttackTurn?.[unit(source.id)]!==P.cpTurn(s)&&
        (!advance||w.keywords.some(k=>k.toLowerCase()==='assault')||P.canShootAfterRetreat(s,source)):
        !P.transportDisembarkBlocksCharge(s,unit(source.id))&&(!advance||P.canChargeAfterAdvance(s,seat,g,true));
      const current=currentPermission&&(ranged?lane&&afterGap<=range+1e-7:
        P.eligibleChargeTargets(projected,seat,members,12).has(h.targetUnit));
      const future=s.round<5&&(ranged?lane:true)&&(gap>range+normal||ranged&&!beforeLOS)&&afterGap<=range+normal;
      // If already in range, propose a different lane only while retaining
      // a live firing opportunity; never use a straight-line distance bonus.
      if(!current&&!future)continue;
      if(!ranged&&beforeCharge&&Math.ceil(afterGap)>=Math.ceil(gap))continue;
      const evidence=current?(ranged?(beforeLane?'retain visible lane':'enter visible printed range'):'charge target lower bound'):'conditional next move lower bound';
      result.push({point,reason:'experimental target-aware '+h.targetUnit+' '+evidence});
      break;
    }
  }
  return result;
}

/** After a target is destroyed a still-eligible fighter may be required
 * to Overrun into another enemy within 5". A generic movement waypoint
 * aimed at 2.35" (or sampled every 15 degrees) cannot cover a legal
 * engagement boundary only millimetres inside the full 3" move.
 * Propose exact, narrow target-facing endpoints first; every candidate
 * still passes broad geometry and the authoritative engine. */
function mandatoryOverrunApproach(s:Snapshot,g:Model[],emit:Emit):boolean{
  if(!g.length||!g[0].position)return false;
  const anchor=g[0].position;
  const selection=P.pileInTargets(s,g);
  const choices=selection.mandatory?[[...selection.groups.keys()]]:[...selection.groups.keys()].map(k=>[k]);
  const seen=new Set<string>();
  for(const keys of choices){
    const enemy=keys.flatMap(k=>selection.groups.get(k)??[]);
    for(const model of g){
      if(!model.position)continue;
      for(const target of enemy){
        if(!target.position)continue;
        const gap=P.baseDistance(model,target);
        if(gap<=2||gap>5+1e-7)continue;
        const heading=Math.atan2(target.position.y-model.position.y,target.position.x-model.position.x);
        // Include the exact maximum and small rounding margins: at gap
        // 4.9903" even 2.95" cannot engage. Angle zero (straight at the
        // target) must not depend on the world-aligned radial lattice.
        const lengths=[Math.min(3,Math.max(.001,gap-2+.002)),2.999,3];
        for(const length of lengths)for(const offset of [0,-.025,.025,-.05,.05,-.1,.1,-.2,.2]){
          if(emit.done?.())return false;
          const goal={x:anchor.x+length*Math.cos(heading+offset),y:anchor.y+length*Math.sin(heading+offset)};
          const moves=translate(g,goal),key=JSON.stringify([keys,moves]);
          if(seen.has(key))continue;seen.add(key);
          if(!broadGeometry(s,g,moves,3))continue;
          const projected=g.map((member,i)=>({...member,position:moves[i].position,angle:moves[i].angle??member.angle??0}));
          if(!projected.some(member=>P.inMeleeRange(member,enemy)))continue;
          const action:Action={type:'reformUnit',id:g[0].id,moves,fightMove:'overrun',pileInTargets:keys};
          if(emit(action,'mandatory Overrun · exact engagement boundary','movement'))return true;
        }
      }
    }
  }
  return false;
}

/** Exact necessary endpoint proof for a complete singleton ordinary
 * Overrun. Use the same final enemy geometry and terrain predicates as
 * pileInAssessment/reformUnit. Unlike path validation these conditions
 * cannot be repaired by waypoints, traversing terrain, or another moved
 * member. All multi-model, repeat-fight and uncertain states still use
 * the original engine probe. No change to legal candidate ordering.
 */
export function ordinaryOverrunEndpointIssue(s:Snapshot,seat:Seat,a:Extract<Action,{type:'reformUnit'}>):string|undefined{
  if(a.fightMove!=='overrun'||a.override||!s.firstPlayer||s.phase!==4||s.pending||s.preBattle||
    s.riseToChallenge||a.moves.length!==1||a.moves[0].id!==a.id)return;
  const geometry=P.fightGeometryModels(s),members=geometry.filter(m=>m.owner===seat&&m.wounds>0&&unit(m.id)===unit(a.id));
  if(members.length!==1||members[0].id!==a.id||!members[0].position||
    !all(s).some(m=>m.id===a.id&&m.wounds>0&&m.position))return;
  const m=members[0],p=a.moves[0],angle=p.angle??m.angle??0;
  // The eventual pileInAssessment uses all living positioned enemies
  // from fightGeometryModels (including retained fighters) and demands
  // at least one final engagement for every non-consolidation Overrun.
  const enemies=geometry.filter(e=>e.owner!==seat&&e.position&&e.wounds>0);
  if(!P.inMeleeRange({...m,position:p.position,angle},enemies))return 'Отряд должен закончить перемещение в зоне боя';
  // reformUnit repeats this exact completed endpoint terrain validation
  // after placing each member, independent of route traversal abilities.
  const terrain=s.layout&&P.validateTerrain(s.layout,{...m,position:null},p.position,angle,[]);
  if(terrain?.length)return terrain.join(' · ');
}

/** Last-resort mandatory ordinary Overrun with a wall beside the
 * straight engagement boundary. The earlier exact boundary and generic
 * candidates retain their order; only if none was legal, sample a small
 * set of intermediate radii on the actual selected target arc. No route
 * inference or forced pass: direct endpoint/terrain/coherence checks are
 * prerequisites and every surviving proposal goes through the engine.
 */
function mandatoryOverrunTerrainArc(s:Snapshot,groups:Model[][],emit:Emit):boolean{
  if(!s.layout||s.riseToChallenge)return false;
  let checks=0;const seen=new Set<string>();
  for(const g of groups){
    if(!g.length||g.some(m=>!m.position||(m.position.z??0)!==0))continue;
    const anchor=g[0].position!,selection=P.pileInTargets(s,g);
    const choices=selection.mandatory?[[...selection.groups.keys()]]:[...selection.groups.keys()].map(k=>[k]);
    for(const keys of choices){
      const enemies=keys.flatMap(k=>selection.groups.get(k)??[]);
      for(const m of g)for(const enemy of enemies){
        if(!enemy.position||(enemy.position.z??0)!==0)continue;
        const gap=P.baseDistance(m,enemy);
        if(gap<=2||gap>5+1e-7)continue;
        const heading=Math.atan2(enemy.position.y-m.position!.y,enemy.position.x-m.position!.x);
        const min=Math.min(3,gap-2+.002);
        for(let radius=1;radius<8;radius++){
          const length=min+(3-min)*radius/8;
          for(const offset of [0,...Array.from({length:10},(_,i)=>[(i+1)*.025,-(i+1)*.025]).flat()]){
            if(emit.done?.()||checks++>=256)return false;
            const goal={x:anchor.x+length*Math.cos(heading+offset),y:anchor.y+length*Math.sin(heading+offset)};
            // Retain exact sub-millimetre coordinates near terrain rather
            // than round onto a wall or outside the engagement boundary.
            const moves=g.map(member=>({id:member.id,position:{...member.position!,
              x:member.position!.x+goal.x-anchor.x,y:member.position!.y+goal.y-anchor.y},angle:member.angle??0}));
            const key=JSON.stringify([keys,moves]);if(seen.has(key))continue;seen.add(key);
            const projected=g.map((member,i)=>({...member,position:moves[i].position,angle:moves[i].angle}));
            if(!projected.some(member=>P.inMeleeRange(member,enemies)))continue;
            // Only propose a direct, terrain-clear route in this extra
            // search; all pre-existing special/waypoint paths are unchanged.
            if(g.some((member,i)=>P.validateTerrain(s.layout!,member,moves[i].position,moves[i].angle,[]).length))continue;
            if(!broadGeometry(s,g,moves,3))continue;
            if(emit({type:'reformUnit',id:g[0].id,moves,fightMove:'overrun',pileInTargets:keys},
              'mandatory Overrun · terrain-clear intermediate engagement arc','movement'))return true;
          }
        }
      }
    }
  }
  return false;
}

/** Pursuit after an enemy Fall Back is a Normal move ending outside
 * Engagement Range, as close to the trigger as the rule allows. Generic
 * mission waypoints omit very short (e.g. 0.118") legal finishes. Propose
 * a narrowly target-facing boundary with a small rounding margin before
 * expensive generic geometry; the engine still checks closest legal
 * finish, path, per-model movement and all other restrictions. */
function pursuitBoundaryMove(s:Snapshot,g:Model[],seat:Seat,limit:number,trigger:string,emit:Emit):boolean{
  if(!g.length||!g[0].position)return false;
  const anchor=g[0].position,enemies=on(s).filter(m=>m.owner!==seat),targets=enemies.filter(m=>unit(m.id)===trigger);
  const seen=new Set<string>();
  for(const model of g){
    if(!model.position)continue;
    for(const target of targets){
      if(!target.position)continue;
      const gap=P.baseDistance(model,target);
      if(gap<=2)continue;
      const heading=Math.atan2(target.position.y-model.position.y,target.position.x-model.position.x);
      const lengths=[.002,.01,.04].map(margin=>Math.min(limit,Math.max(0,gap-2-margin)));
      for(const length of lengths)for(const offset of [0,-.025,.025,-.05,.05,-.1,.1]){
        if(emit.done?.())return false;
        if(length<=0)continue;
        const point={x:anchor.x+length*Math.cos(heading+offset),y:anchor.y+length*Math.sin(heading+offset)};
        const moves=translate(g,point),key=JSON.stringify(moves);
        if(seen.has(key))continue;seen.add(key);
        if(!broadGeometry(s,g,moves,limit))continue;
        const projected=g.map((member,i)=>({...member,position:moves[i].position,angle:moves[i].angle??member.angle??0}));
        if(projected.some(member=>P.inMeleeRange(member,enemies)))continue;
        if(emit({type:'finishProximityMove',unit:unit(g[0].id),moves},'pursuit · closest legal engagement boundary','movement'))return true;
      }
    }
  }
  return false;
}

/** Shared route search for declaration preflight and actual Fall Back finish.
 * A declared retreat cannot be abandoned. Only offer a mode with a known
 * feasible route according to the very same protocol routine as finishFallBack.
 * This is geometry, not a prediction of the opponent's reactions or hazards. */
function* retreatRouteSearch(s:Snapshot,g:Model[],seat:Seat):Generator<Placement[]>{
  const limit=Math.min(...g.map(m=>P.movementCharacteristic(s,m)));
  if(limit<=0)return;
  const start=g[0].position!;
  const normal=movementGoals(s,g,seat,limit,true);
  const radial:{point:Point;via?:Point;reason:string}[]=[];
  for(const fraction of [1,.75,.5,.25])for(let i=0;i<24;i++){
    const angle=i*Math.PI/12;
    radial.push({point:{x:start.x+limit*fraction*Math.cos(angle),y:start.y+limit*fraction*Math.sin(angle)},reason:'retreat radial'});
  }
  const goals=[...normal.slice(0,12),...radial,...normal.slice(12)];
  const seen=new Set<string>();
  for(const e of goals){
    const moves=translate(g,e.point,e.via);
    const key=JSON.stringify(moves);
    if(seen.has(key))continue;seen.add(key);
    if(!broadGeometry(s,g,moves,limit))continue;
    yield moves;
  }
}
function retreatRouteValid(s:Snapshot,g:Model[],mode:'ordered'|'desperate',moves:Placement[]):boolean{
  const draft=Object.fromEntries(moves.map(m=>[m.id,m]));
  const {issues,after}=P.fallBackDraftIssues(s,g,mode,draft);
  return !issues.size&&after.some((m,i)=>m!==g[i]);
}

function earlyOwners(s:Snapshot,options:CandidateOptions={}):Seat[]|undefined{
  if(s.finished)return [];
  const pack=s.missions?.pack??options.missionPack;
  if(s.preBattle)return [s.preBattle.next];
  if(s.firstPlayer)return;
  if(!s.armies?.[1]||!s.armies?.[2])return both.filter(x=>!s.armies?.[x]);
  // Warlord may be resolved before the normal setup sequence.
  const warlords=both.filter(x=>P.factionWarlordOptions(s,x).length);
  if(warlords.length)return warlords;
  if(pack?.stagedSelection&&!s.missions?.dispositions)return both.filter(x=>!s.missions?.dispositionQueued?.includes(x));
  if(!pack?.stagedSelection&&pack&&!s.missions?.players)return both.filter(x=>!s.missions?.queued.includes(x));
  if(!s.setup)return [1];
  if(!s.setup.defender)return [s.setup.sideWinner];
  if(pack&&!s.missions?.players)return both.filter(x=>!s.missions?.queued.includes(x));
  if(!s.setup.formations)return both.filter(x=>!s.setup?.declared?.includes(x));
  if(s.setup.deployment?.next)return [s.setup.deployment.next];
  if(s.setup.redeployment?.next)return [s.setup.redeployment.next];
  return both.filter(x=>!s.setup?.ready.includes(x));
}
function paroxysmOptions(s:Snapshot,seat:Seat){
  return all(s).filter(m=>m.owner===seat).flatMap(m=>P.timedEnemyMarkOptions(s,seat,m.id))
    .filter(option=>option.rule.rule==='Paroxysm'&&option.rule.timing==='start'&&!('required' in option.rule));
}
/** Hypnotic Gaze is a mandatory Fight-opening mark against an actual
 * engaged enemy. Protocol verifies source/phase/engagement; no visibility
 * assertion, sacrifice, external roll, or targetless decline is legal. */
function hypnoticGazeOptions(s:Snapshot,seat:Seat){
  if(s.phase!==4||s.phaseOpening!==P.movementPhaseKey(s)||s.pending)return [];
  return all(s).filter(m=>m.owner===seat).flatMap(m=>P.timedEnemyMarkOptions(s,seat,m.id))
    .filter(option=>option.rule.rule==='Hypnotic Gaze'&&option.rule.timing==='start'&&
      'required' in option.rule&&option.rule.required&&'engaged' in option.rule&&option.rule.engaged);
}
/** Required Death Guard Shooting-opening visible-unit mark. Protocol
 * supplies actual range/owner/timing; only exact geometry-verified target
 * or the referee-confirmed absence of any visible target is proposed. */
function blightBombardmentOptions(s:Snapshot,seat:Seat){
  if(s.phase!==2||s.phaseOpening!==P.movementPhaseKey(s)||s.pending)return [];
  return all(s).filter(m=>m.owner===seat).flatMap(m=>P.timedEnemyMarkOptions(s,seat,m.id))
    .filter(option=>option.rule.rule==='Blight Bombardment'&&option.rule.timing==='start'&&
      'required' in option.rule&&option.rule.required&&'visible' in option.rule&&option.rule.visible);
}
function virulentBlessingOptions(s:Snapshot,seat:Seat){
  if(s.phase!==4||!s.phaseOpening)return [];
  return all(s).filter(m=>m.owner===seat).flatMap(m=>P.timedEnemyMarkOptions(s,seat,m.id))
    .filter(option=>option.rule.rule==='Virulent Blessing'&&option.rule.timing==='start'&&!('required' in option.rule));
}
/** HyperAdaptation does not preserve the opening. Defer only to the
 * already supported and referee-verified compulsory opening predicates
 * reproduced in simultaneous real/mirrored fixture controls. Preserve
 * the original both-seat Dread guard and do not reorder other choices. */
function hyperBlockedBySupportedOpening(s:Snapshot,seat:Seat):boolean{
  if(both.some(owner=>P.dreadChoiceWindow(s,owner)))return true;
  if(seat!==s.active||!s.phaseOpening)return false;
  const opponent=other(seat);
  return P.canWarCry(s,opponent)||P.imperativeWindow(s,opponent)||
    both.some(owner=>P.khorneBlessingWindow(s,owner)||P.omnissiahBenedictionOptions(s,owner)||P.murderousAgendaOptions(s,owner).length>0)||
    all(s).some(m=>P.canSelectFatedHero(s,m.owner,m.id))||
    previewOpeningRosterOptions(s,opponent).some(option=>option.rule==='Territorial Infection');
}
function requiredHuntedResponseOptions(s:Snapshot,seat:Seat){
  // The protocol returns actual initial or destroyed-target replacement windows.
  // The referee blocks phase requests until these are resolved, even during
  // the non-active owner's Shooting/Fight windows. Optional declines stay separate.
  const result=new Map<string,{id:string;option:NonNullable<ReturnType<typeof P.huntedUnitOptions>>}>();
  for(const source of all(s).filter(m=>m.owner===seat)){
    const option=P.huntedUnitOptions(s,seat,source.id);
    if(option&&!option.optional&&!result.has(option.key))result.set(option.key,{id:source.id,option});
  }
  return [...result.values()];
}
function optionalHuntedResponseOptions(s:Snapshot,seat:Seat){
  // The referee's request guard requires a response even when selecting
  // a target is optional. Preserve the option to decline at both initial
  // and later valid replacement windows; never invent an enemy target.
  const result=new Map<string,{id:string;option:NonNullable<ReturnType<typeof P.huntedUnitOptions>>}>();
  for(const source of all(s).filter(m=>m.owner===seat)){
    const option=P.huntedUnitOptions(s,seat,source.id);
    if(option?.optional&&!result.has(option.key))result.set(option.key,{id:source.id,option});
  }
  return [...result.values()];
}
function moraleRecoveryOptions(s:Snapshot,seat:Seat){
  return own(s,seat).flatMap(source=>P.moraleAbilityOptions(s,seat,source.id)
    .filter(option=>option.recovery).map(option=>({source,option})));
}
/** A reactive shooting window remains present during the declared shot's
 * confirmation. Its owner may neither fire again nor decline the reaction
 * until the engine-approved attack completes. Other proximity reactions
 * (including Reactive Disembarkation) retain their normal precedence. */
function reactiveShotAwaitingApproval(s:Snapshot):boolean {
  const shot=s.pending, reaction=s.proximityMove;
  return shot?.type==='shot'&&!!reaction&&reaction.owner===shot.player&&
    !reaction.options.some(o=>o.rule==='Reactive Disembarkation')&&
    reaction.options.some(o=>o.shooting&&o.unit===unit(shot.attacker));
}
/** Round-timed commander options are public mandatory opening choices
 * even when the other player owns the first Command turn. The referee
 * blocks ordinary active commands until they are selected. Preserve the
 * existing legal Stalker (opening-preserving) and inactive hunt windows,
 * and all earlier specialized opening responses, including Angron/Blessings.
 */
function roundCommanderWindow(s:Snapshot){
  if(s.phase!==0||s.pending||s.phaseOpening!==P.movementPhaseKey(s))return;
  return all(s).flatMap(source=>{
    const option=P.commanderModeOptions(s,source.owner,source.id);
    return option?.config.timing==='round'?[{source,option}]:[];
  })[0];
}
/** Fresh Beacon is an ordinary active Command declaration, not a
 * keepsPhaseOpening exception. Use the same public owner prerequisite in
 * routing and generation; no other objective or resource offer is changed.
 */
function readyBeaconDesignation(s:Snapshot,seat:Seat){
  const choices=P.beaconDesignationOptions(s,seat);
  if(!choices.size)return choices;
  return both.some(owner=>P.dreadChoiceWindow(s,owner))||
    seat===s.active&&(roundCommanderWindow(s)||
      previewOpeningRosterOptions(s,other(seat)).some(option=>option.rule==='Territorial Infection'))?new Map<string,Model>():choices;
}
function roundCommanderBeforeActiveCommand(s:Snapshot){
  const mode=roundCommanderWindow(s);if(!mode)return;
  // Singular Purpose is an ordinary active opening command, not an
  // opening-preserving exception. Retain the prior inactive owner's
  // independent legal choice and prioritize the mode only when blocked.
  const firstSingular=both.find(seat=>all(s).some(m=>P.canSelectSingularPurpose(s,seat,m.id)));
  if(firstSingular!==undefined)return firstSingular===s.active?mode:undefined;
  // The referee's active opening guard does not reject Stalker selections
  // (keepsPhaseOpening), or an inactive owner's hunted response. Match
  // the established required-then-optional owner order rather than move
  // a legal independent response just because a commander is available.
  const firstHunt=both.map(seat=>({seat,offers:requiredHuntedResponseOptions(s,seat)})).find(x=>x.offers.length)??
    both.map(seat=>({seat,offers:optionalHuntedResponseOptions(s,seat)})).find(x=>x.offers.length);
  if(firstHunt&&(firstHunt.seat!==s.active||firstHunt.offers.some(x=>x.option.rule.rule==='Stalker')))return;
  return mode;
}
/** Ownership is computed solely from the observation. Multiple owners mean
 * simultaneous independent locks/confirmations, never an opponent's choice. */
/** The referee's Fight-opening non-recovery morale gate, using its
 * public option API and the same living source/card order. Other phase
 * morale abilities are not made mandatory here. Combined rules share
 * the protocol's use key, so one source resolves the whole window. */
function fightOpeningMoraleWindow(s:Snapshot){
  if(s.phase!==4||s.pending||s.phaseOpening!==P.movementPhaseKey(s))return;
  for(const source of all(s)){
    const option=P.moraleAbilityOptions(s,source.owner,source.id).find(o=>!o.recovery&&P.fightOpeningMoraleRules.some(rule=>rule.name===o.rule));
    if(option)return {source,option};
  }
}
export function decisionOwners(s:Snapshot,options:CandidateOptions={}):Seat[]{
  if(s.finished)return [];
  // The engine checks Punishment before discretionary phase-start abilities
  // and the rest of the decision-window guards.
  if(P.punishmentTargetOptions(s,s.active))return [s.active];
  if(s.attackRollWindow)return [s.attackRollWindow.owner];
  if(s.stratagemTaxWindow)return [s.stratagemTaxWindow.owner];
  if(s.psychostaticDisruption)return [other(s.psychostaticDisruption.arriving)];
  // A destroyed transport's pending passenger damage precedes its
  // detonation; the referee also requires previous queued explosion
  // allocations to finish before a new wreck can evacuate/detonate.
  if(s.emergencyDisembarkDamage)return [s.emergencyDisembarkDamage.owner];
  if(s.floatingDeathDamage)return [ownerOf(s.floatingDeathDamage.target)];
  if(s.deadlyDemiseDamage?.length)return [ownerOf(s.deadlyDemiseDamage[0].target)];
  if(s.deadlyDemise?.length)return [ownerOf(s.deadlyDemise[0])];
  if(s.reanimation?.queue.length)return [s.reanimation.owner];
  if(P.forcedMoraleDecision(s))return [P.forcedMoraleDecision(s)!.owner];
  if(s.commanderBattleShock)return [s.commanderBattleShock.owner];
  if(s.escapeHazards)return [s.escapeHazards.owner];
  if(s.chargeBattleShock)return [s.chargeBattleShock.owner];
  if(s.chargeImpacts?.length)return [s.chargeImpacts[0].owner];
  if(s.moveImpacts?.length)return [s.moveImpacts[0].owner];
  if(s.fallBackInterruption)return [s.fallBackInterruption.owner];
  const revival=rolledRevivalWindow(s);if(revival)return [revival.model.owner];
  // The shot's effect is resolved by its owner before a defender's
  // reactive movement. activePostShotChoice already suppresses earlier windows.
  const activePostShot=P.activePostShotChoice(s);if(activePostShot)return [activePostShot.owner];
  if(s.proximityMove&&!reactiveShotAwaitingApproval(s))return [s.proximityMove.owner];
  if(s.fightOnDeath?.length)return [ownerOf(s.fightOnDeath[0])];
  if(s.pendingChargeDeclaration)return [P.chargeDeclarationStratagemOptions(s,other(s.active)).length?other(s.active):s.active];
  if(s.pendingAdvanceRoll||s.fallBackStratagemStart)return [s.active];
  if(s.pending?.type==='shot'&&P.pendingAttackStratagemOptions(s).length)return [s.pending.player];
  // Recovery can belong to the inactive seat at either phase opening.
  for(const seat of both)if(moraleRecoveryOptions(s,seat).length)return [seat];
  for(const seat of both){
    if(P.openingObjectiveStratagemOptions(s,seat).length||P.closingObjectiveStratagemOptions(s,seat).length||
       P.destroyedObjectiveStratagemOptions(s,seat).length||previewOpeningRosterOptions(s,seat).length||
       P.closingRosterStratagemOptions(s,seat).length||own(s,seat).some(m=>!!P.phaseDefenceOption(s,seat,m.id)))return [seat];
    if(P.temptingTargetChoices(s,seat).length||readyBeaconDesignation(s,seat).size||
      (P.canSelectHyperAdaptation(s,seat)&&!hyperBlockedBySupportedOpening(s,seat))||own(s,seat).some(m=>P.smokescreenOptions(s,seat,m.id))||
      P.canSelectChivalricTyrant(s,seat)||P.knightFoundationOptions(s,seat).length||P.artillerySupportOptions(s,seat))return [seat];
  }
  // Both players may opt into War Cry at Command opening. The referee
  // blocks ordinary commands until the opponent's choice is recorded.
  for(const seat of [other(s.active),s.active])if(P.canWarCry(s,seat))return [seat];
  // Experimental Augmentations blocks pre-battle passes too; do not wait
  // for the pre-battle step's next seat when the other army owns the choice.
  for(const seat of [other(s.active),s.active])if(P.bileAugmentationOptions(s,seat)||
    P.deathGuardPlagueChoice(s,seat)==='Manifold Maladies'||P.coteriePledgeOptions(s,seat).length)return [seat];
  if(P.huronMotivationOptions(s,s.active).length)return [s.active];
  // More round-opening faction windows use actual choice owners, which
  // may not be the active seat. Rad-Bombardment's option.owner is the
  // bombardment army; the passed seat owns the threatened units/cover choice.
  for(const seat of [other(s.active),s.active])if(P.radBombardmentOptions(s,seat)||P.omnissiahBenedictionOptions(s,seat)||
    P.murderousAgendaOptions(s,seat).length||P.khorneBlessingWindow(s,seat))return [seat];
  // Round-opening faction decisions can belong to either seat. Resolve
  // the inactive owner's public window before the active player's turn.
  for(const seat of [other(s.active),s.active])if(P.dreadChoiceWindow(s,seat)||P.imperativeWindow(s,seat))return [seat];
  // Acquisition and drug selection are required in the owning active turn.
  if(P.acquisitionObjectiveOptions(s,s.active).length||P.combatDrugOptions(s,s.active))return [s.active];
  // Fated Hero is required for each eligible exact model even when its
  // owner is not the active player; the marked enemy is an owned Command
  // selection with a protocol-validated set of public unit IDs.
  for(const seat of [other(s.active),s.active])if(all(s).some(m=>P.canSelectFatedHero(s,seat,m.id)))return [seat];
  if(P.chaosMarkedEnemyOptions(s,s.active))return [s.active];
  const roundCommander=roundCommanderBeforeActiveCommand(s);if(roundCommander)return [roundCommander.source.owner];
  // Initial Singular Purpose belongs to each eligible model's owner,
  // including the non-active player in the first Command window.
  for(const seat of both)if(all(s).some(m=>P.canSelectSingularPurpose(s,seat,m.id)))return [seat];
  // Initial and mandatory replacement marks belong to the exact source owner.
  for(const seat of both)if(requiredHuntedResponseOptions(s,seat).length)return [seat];
  for(const seat of both)if(optionalHuntedResponseOptions(s,seat).length)return [seat];
  for(const seat of both)if(paroxysmOptions(s,seat).length)return [seat];
  for(const seat of both)if(virulentBlessingOptions(s,seat).length)return [seat];
  for(const seat of both)if(hypnoticGazeOptions(s,seat).length)return [seat];
  for(const seat of both)if(blightBombardmentOptions(s,seat).length)return [seat];
  const fightMorale=fightOpeningMoraleWindow(s);if(fightMorale)return [fightMorale.source.owner];
  if(P.sensorSweepRemovalOptions(s,s.active).length||P.consecrateOptions(s,s.active).length)return [s.active];
  if(s.pending?.type==='transition'&&s.pending.reaction)return [s.pending.reaction];
  if(s.pending)return both.filter(x=>!s.pending!.approvals.includes(x));
  const early=earlyOwners(s,options); if(early!==undefined)return early;
  if(s.phase===4){
    const co=P.counteroffensiveOptions(s,P.counteroffensiveOwner(s));if(co)return [P.counteroffensiveOwner(s)];
    const moves=P.currentFightMovement(s);if(moves)return [moves.next];
    const order=P.fightOrder(s);if(order.next)return [order.next];
    const casualties=P.coherenceCasualtyUnits(s);if(casualties.length){const u=casualties[0];return [u[0].owner];}
  }
  return [s.active];
}
export function mustWait(s:Snapshot,seat:Seat,options:CandidateOptions={}):boolean{return !decisionOwners(s,options).includes(seat);}

type Emit=((action:Action,reason:string,kind:CandidateKind,publicOnly?:boolean)=>boolean)&{done?:()=>boolean};
function attackCandidates(s:Snapshot,seat:Seat,ms:Model[],melee:boolean,emit:Emit,expanded:boolean,overwatch=false,ordinaryShooting=false,deferIndirect?:(action:Action,reason:string)=>void,assignedOnly?:string):void{
  const enemies=groups(on(s).filter(m=>m.owner!==seat));
  if(!enemies.length)return;
  // The ordinary no-spotter proposal uses precisely this origin/scene and
  // visibleToShooter predicate in shootingPool. Do not infer visibility,
  // apply this to reaction/Overwatch, or prune special submitted origins.
  const geometryModels=ordinaryShooting&&s.layout?P.fightGeometryModels(s):undefined;
  const sights=new Map<string,ReturnType<typeof P.sightGeometry>>();
  const directVisibility=new Map<string,boolean>();
  const order=enemies.sort((a,b)=>Math.min(...ms.flatMap(m=>a.map(e=>P.baseDistance(m,e))))-Math.min(...ms.flatMap(m=>b.map(e=>P.baseDistance(m,e)))));
  const targetGroups=assignedOnly===undefined?order.slice(0,expanded?12:5):
    // Only ordinary omitted enemy groups; never replace a closest-five candidate.
    order.slice(5).filter(group=>unit(group[0].id)===assignedOnly);
  for(const targetGroup of targetGroups){
    if(emit.done?.())return;
    const target=targetGroup[0];
    const weapons=ms.flatMap(m=>{
      if(assignedOnly!==undefined&&emit.done?.())return [];
      const wp=P.boardModelProfile(s,m)?.weapons??[];
      const eligible=wp.flatMap((w,index)=>{
        if(assignedOnly!==undefined&&emit.done?.())return [];
        if((w.range===null)!==melee||w.count===0||!(melee?P.supportsAutomaticMelee(w):P.supportsAutomaticShooting(w)))return [];
        const range=w.range??2;
        if(!targetGroup.some(e=>P.baseDistance(m,e)<=range+1e-5))return [];
        let indirect=false;
        if(geometryModels){
          const key=m.id+':'+unit(target.id);
          let visible=directVisibility.get(key);
          if(visible===undefined){
            if(!sights.has(m.id))sights.set(m.id,P.sightGeometry(s.layout,geometryModels,m,m.id));
            visible=targetGroup.some(e=>P.visibleToShooter(s,m,e,sights.get(m.id),m.id));
            directVisibility.set(key,visible);
          }
          if(!visible){
            // No direct LOS: this exact plain proposal would fail in the
            // engine. Only printed automatic Indirect Fire can nominate
            // an alternative and the referee still validates all rules.
            if(!P.automaticWeaponAbilities(w)?.indirectFire||P.advanceFor(s,m.id))return [];
            indirect=true;
          }
        }
        // Automatic resolver is the only permitted attack submission.
        const attack:Extract<Action,{type:'proposeShot'}>={type:'proposeShot',attacker:m.id,target:target.id,weapon:index,
          // Melee resolves a model's selected weapon once; weaponCount belongs
          // to ranged equipped copies only (engine rejects even count=1).
          ...(melee?{mode:'melee'}:{weaponCount:w.count??1}),...(overwatch?{overwatch:true}:{}),...(indirect?{indirect:true}:{})};
        return [{attack,w }];
      });
      // Pistol / non-pistol and alternate melee weapons aren't freely mixed.
      const best=eligible.sort((a,b)=>Number(b.w.attacks || 1)*Number(b.w.strength || 1)*Number(b.w.damage||1)-
        Number(a.w.attacks||1)*Number(a.w.strength||1)*Number(a.w.damage||1));
      if(overwatch)return best.slice(0,1);
      if(melee){const extras=best.filter(x=>P.hasKeyword(x.w.keywords,'Extra Attacks'));const primary=best.find(x=>!P.hasKeyword(x.w.keywords,'Extra Attacks'));return primary?[primary,...extras]:extras.slice(0,1);}
      const guns=best.filter(w=>!(w.w.keywords??[]).some(k=>P.normalizeKeyword(k)==='pistol'));
      return guns.length?guns:best;
    });
    if(!weapons.length)continue;
    // The engine inherits the main declaration's indirect flag for extra
    // weapons. Never mix newly nominated indirect and direct fire into one
    // volley. Keep ordinary direct target/weapon order unchanged.
    const modes=geometryModels?[weapons.filter(x=>!x.attack.indirect),weapons.filter(x=>x.attack.indirect)]:[weapons];
    for(const volley of modes){
      if(!volley.length)continue;
      const main=volley[0].attack;
      const nominate=(action:Action,reason:string)=>{
        if(main.indirect&&deferIndirect)deferIndirect(action,reason);
        else emit(action,reason,'attack');
      };
      if(volley.length>1&&!overwatch){
        nominate({...main,additionalWeapons:volley.slice(1).map(({attack:a})=>({attacker:a.attacker,weapon:a.weapon,...(a.weaponCount!==undefined?{weaponCount:a.weaponCount}:{}),target:a.target}))},(main.indirect?'coordinated indirect weapons against ':'coordinated weapons against ')+target.unit);
      }
      // Independent single-weapon alternatives; the engine remains the
      // authority for range, target eligibility, and special mechanics.
      for(const option of volley.slice(0,expanded?8:3))nominate(option.attack,'automatic '+(melee?'melee':main.indirect?'indirect shooting':'shooting')+' vs '+target.unit);
    }
  }
}
function formationVariants(s:Snapshot,seat:Seat,options:CandidateOptions):Extract<Action,{type:'declareFormation'}>[]{
  const first:Extract<Action,{type:'declareFormation'}>={type:'declareFormation',formation:{reserves:[],passengers:[]}};
  // A caller-verified standard format controls the referee's roster and
  // reserve limits for every formation, including mandatory ingress.
  // Never infer a format from roster totals; absent/invalid remains unknown.
  if(P.standardBattleSizes.some(size=>size.points===options.formationPointLimit))
    first.formation.pointLimit=options.formationPointLimit;
  if(P.hasKeyword(s.armyFactions?.[seat]?[s.armyFactions[seat]!]:[],'DEATH GUARD')) first.formation.plague='Skullsquirm Blight';
  const ms=groups(all(s).filter(m=>m.owner===seat&&m.wounds>0));
  const a=[first];
  for(const g of ms.filter(g=>g.every(m=>P.hasKeyword(m.keywords,'DEEP STRIKE')||P.hasModelRule(P.boardModelProfile(s,m)??{keywords:[]},'Deep Strike'))).slice(0,3)){
    const index=Number(unit(g[0].id).split('-')[1]);
    a.push({type:'declareFormation',formation:{...first.formation,reserves:[index],deepStrike:[index]}});
  }
  return a;
}
/** Necessary whole-grid zone preflight for an ordinary initial deployment.
 * deployGrid clears the selected models and calls placeModel in roster order.
 * On its last placement the referee evaluates deploymentZoneIssue against
 * the complete proposed unit, with the preceding models already placed.
 * Reuse that exact predicate on the same projection; if authority might
 * depend on an unmodelled draft/formation/profile change, leave it to the
 * engine. Coherence, terrain, collision and all other guards remain intact. */
export function initialDeploymentGridZoneIssue(s:Snapshot,seat:Seat,members:Model[],placements:Placement[]):string|undefined{
  const setup=s.setup,dep=setup?.deployment;
  if(s.firstPlayer||s.preBattle||s.pending||!setup?.defender||!dep||dep.next!==seat||
      dep.drafting||setup.redeployment||!s.layout?.zones||!members.length||
      members.some(m=>m.owner!==seat||m.wounds<=0||m.position!==null))return;
  const id=unit(members[0].id),group=all(s).filter(m=>m.owner===seat&&m.wounds>0&&unit(m.id)===id);
  // Same exact ordered unit that deployGrid would use, no partial draft.
  if(group.length!==members.length||group.some((m,i)=>m.id!==members[i].id)||dep.completed.includes(id))return;
  const positions=new Map(placements.map(p=>[p.id,p]));
  if(placements.length!==group.length||positions.size!==group.length||group.some(m=>!positions.has(m.id)))return;
  const projected=all(s).map(m=>{
    const p=positions.get(m.id);
    return p?{...m,position:p.position,angle:p.angle??m.angle??0}:m;
  });
  const last=group[group.length-1].id;
  const beforeLast:Snapshot={...s,setup:{...setup,ready:[],deployment:{...dep,drafting:id}},
    models:projected.map(m=>m.id===last?{...m,position:null}:m)};
  const afterGrid:Snapshot={...beforeLast,models:projected};
  // Current initial setup Infiltrators grants derive from roster/formation
  // and living attached profiles. Do not prune an ambiguous case if the
  // same authoritative rule disagrees between source, partial and final
  // model positions. This also preserves oversized-edge and native
  // formation-granted exceptions without duplicating their geometry.
  const issue=P.deploymentZoneIssue(beforeLast,seat,id,projected);
  if(issue&&P.deploymentZoneIssue(s,seat,id,projected)===issue&&
      P.deploymentZoneIssue(afterGrid,seat,id,projected)===issue)return issue;
}
function deployment(s:Snapshot,seat:Seat,options:CandidateOptions,emit:Emit){
  const setup=s.setup!;
  const formation=setup.formations?.[seat];
  const deployment=setup.deployment!;
  const zone=setup.defender===seat?s.layout?.zones?.defender:s.layout?.zones?.attacker;
  const members=groups(all(s).filter(m=>m.owner===seat&&m.wounds>0))
    .filter(g=>!deployment.completed.includes(unit(g[0].id))&&(!deployment.drafting||deployment.drafting===unit(g[0].id))&&
      !formation?.reserves.includes(Number(unit(g[0].id).split('-')[1]))&&!formation?.passengers.some(p=>p.unit===Number(unit(g[0].id).split('-')[1])));
  const openingSlots=options.deploymentReview?deploymentRoleSlots(s,seat,options.deploymentReview==='v3'):undefined;
  // Large-footprint models first so smaller models don't block every placement.
  members.sort((l,r)=>r.reduce((a,m)=>a+m.width*m.length,0)-l.reduce((a,m)=>a+m.width*m.length,0));
  for(const g of members.slice(0,options.expanded?5:2)){
    if(g.every(m=>m.position)&&deployment.drafting===unit(g[0].id)){
      if(emit({type:'completeDeployment',id:g[0].id},'finish current legal placement','setup'))return;
    }
    const points=searchPoints(s,seat,options.expanded,g[0]);
    const cols=[...new Set([Math.ceil(Math.sqrt(g.length)),2,1,3,g.length])].filter(x=>x<=g.length);
    const angles=g.length===1&&g[0].shape!=='round'?[0,90]:[0];
    let count=0;
    for(const p of points){
      if(emit.done?.())break;
      if(zone&&!P.fitsZone(g[0],p,0,zone)&&!g.every(m=>P.hasKeyword(m.keywords,'INFILTRATORS')||P.hasModelRule(P.boardModelProfile(s,m)??{keywords:[]},'Infiltrators')))continue;
      for(const columns of cols)for(const angle of angles){
        const placements=grid(s,g,p,columns,angle);
        if(!broadGeometry(s,g,placements))continue;
        const zoneIssue=initialDeploymentGridZoneIssue(s,seat,g,placements);
        if(zoneIssue){options.diagnostic?.({action:'deployGrid',reason:'Zone preflight: '+zoneIssue});continue;}
        if(s.layout&&placements.some((place,i)=>P.validateTerrain(s.layout!,g[i],place.position,place.angle??0,[]).length))continue;
        if(emit({type:'deployGrid',id:g[0].id,position:p,modelsPerRow:columns,angle,placements,finish:true},'coherent legal deployment near mission space','setup'))count++;
        if(count>=(options.expanded?10:4))break;
      }
      if(count>=(options.expanded?10:4))break;
    }
    if(options.deploymentReview&&!deployment.drafting&&!emit.done?.()){
      const clock=options.clock??(()=>performance.now());
      const until=Math.min(options.deadlineMs??Infinity,clock()+(options.deploymentReview==='v3'?1700:800));
      const target=openingSlots?.get(unit(g[0].id))?.target;
      if(options.deploymentReview==='v3'&&zone?.length){
        const home={x:zone.reduce((n,p)=>n+p.x,0)/zone.length,y:zone.reduce((n,p)=>n+p.y,0)/zone.length};
        const deep=points.slice().sort((a,b)=>distance(b,{x:30,y:22})-distance(a,{x:30,y:22})+.15*(distance(a,home)-distance(b,home)));
        let legal=0;const distinct:Point[]=[],rearUntil=Math.min(until,clock()+450);
        for(const p of deep){
          if(emit.done?.()||clock()>=rearUntil||legal>=3)break;
          if(distinct.some(x=>distance(x,p)<4))continue;
          for(const columns of cols.slice(0,3))for(const angle of angles){
            const placements=grid(s,g,p,columns,angle);
            if(!broadGeometry(s,g,placements)||initialDeploymentGridZoneIssue(s,seat,g,placements)||
              (s.layout&&placements.some((place,i)=>P.validateTerrain(s.layout!,g[i],place.position,place.angle??0,[]).length)))continue;
            if(emit({type:'deployGrid',id:g[0].id,position:p,modelsPerRow:columns,angle,placements,finish:true},'safe rear / alternate deployment lane','setup')){legal++;distinct.push(p);break;}
          }
        }
      }
      if(target){
        const extra=options.deploymentReview==='v3'?(s.layout?.terrain??[]).flatMap(t=>[...(t.platforms??[]).map(f=>({x:f.polygon.reduce((n,p)=>n+p.x,0)/f.polygon.length,y:f.polygon.reduce((n,p)=>n+p.y,0)/f.polygon.length})),...t.polygon.flatMap(p=>[{x:p.x-.75,y:p.y},{x:p.x+.75,y:p.y},{x:p.x,y:p.y-.75},{x:p.x,y:p.y+.75}])]):[];
        const rolePoints=[...points,...extra].sort((a,b)=>distance(a,target)-distance(b,target));
        let roleCount=0;
        for(const p of rolePoints.slice(0,100)){
          if(emit.done?.()||clock()>=until||roleCount>=2)break;
          for(const columns of cols.slice(0,3))for(const angle of (options.deploymentReview==='v3'?angles:[0])){
            const placements=grid(s,g,p,columns,angle);
            if(!broadGeometry(s,g,placements)||initialDeploymentGridZoneIssue(s,seat,g,placements)||
               (s.layout&&placements.some((place,i)=>P.validateTerrain(s.layout!,g[i],place.position,place.angle??0,[]).length)))continue;
            if(emit({type:'deployGrid',id:g[0].id,position:p,modelsPerRow:columns,angle,placements,finish:true},'opening role slot '+openingSlots!.get(unit(g[0].id))!.role,'setup'))roleCount++;
            if(roleCount>=2||emit.done?.())break;
          }
        }
      }
      const shapes=deploymentContourShapes(s,g,()=>!!emit.done?.()||clock()>=until,4,options.deploymentReview==='v3'?target:undefined);
      for(const shape of shapes){
        if(emit.done?.())break;
        const placements=shape.placements;
        emit({type:'deployGrid',id:g[0].id,position:placements[0].position,modelsPerRow:Math.max(1,Math.ceil(Math.sqrt(g.length))),angle:shape.edgeAngle,placements,finish:true},'adaptive terrain contour; actual Hidden '+shape.hidden+'/'+g.length,'setup');
      }
    }
  }
}
function arrivalCandidates(s:Snapshot,seat:Seat,options:CandidateOptions,emit:Emit){
  const f=s.setup?.formations?.[seat]; if(!f||!s.layout)return;
  const arr=groups(all(s).filter(m=>m.owner===seat&&m.wounds>0&&!m.position))
    .filter(g=>{const n=Number(unit(g[0].id).split('-')[1]);return (f.reserves.includes(n)||f.passengers.some(p=>p.unit===n))&&!s.arrivals?.[unit(g[0].id)];});
  for(const g of arr){
    const index=Number(unit(g[0].id).split('-')[1]);
    const passenger=f.passengers.find(p=>p.unit===index);
    const carrier=passenger&&at(s,passenger.transport);
    if(!carrier&&s.round<2&&!P.mayEnterReserveInFirstRound(s,g[0].id))continue;
    let points=searchPoints(s,seat,options.expanded,g[0]);
    if(carrier?.position){
      const p=carrier.position;
      points=uniquePoints([p,...Array.from({length:24},(_,i)=>[1.5,2.5,3.5,4.5,5.5,6.5].map(d=>({x:p.x+d*Math.cos(i*Math.PI/12),y:p.y+d*Math.sin(i*Math.PI/12)}))).flat()]).filter(inBounds);
    } else if(!f.deepStrike?.includes(index)) points=points.filter(p=>Math.min(p.x,60-p.x,p.y,44-p.y)<5.5);
    const cols=[...new Set([Math.ceil(Math.sqrt(g.length)),1,g.length])];
    let count=0;
    for(const p of points){
      if(emit.done?.())break;
      for(const c of cols){
        const placements=grid(s,g,p,c);
        if(!broadGeometry(s,g,placements))continue;
        if(!carrier&&placements.some((q,i)=>P.enemyWithin(g[i],q.position,0,on(s),9,5)))continue;
        const candidate={type:'arriveUnit',id:g[0].id,placements} as const;
        if(emit(candidate,carrier?'legal disembarkation':'legal reserve arrival','movement'))count++;
        else if(carrier&&emit({...candidate,mode:'tactical'},'legal tactical disembarkation','movement'))count++;
        if(count>=(options.expanded?5:2))break;
      }
      if(count>=(options.expanded?5:2))break;
    }
  }
}
function resourceOffers(s:Snapshot,seat:Seat,emit:Emit):boolean {
  const ro=previewOpeningRosterOptions(s,seat), rc=P.closingRosterStratagemOptions(s,seat);
  const windows=[...ro.map(o=>({...o,when:'opening' as const})),...rc.map(o=>({...o,when:'closing' as const}))];
  for(const o of windows){
    if(o.rule==='Merciless Fusillade'||o.rule==='Hungry for Combat'){
      // Both openings require an actual protocol enemy target. Merciless
      // permits zero to two War Dogs; Hungry requires at least one other
      // War Dog jointly eligible to fight that exact target.
      // Preserve its free decline before any expensive geometry probe.
      emit({type:'declineOpeningRosterStratagem',rule:o.rule},'decline '+o.rule,'decision');
      for(const t of o.targets.slice(0,3))for(const enemy of (t.enemyTargets??[]).slice(0,3)){
        if(emit.done?.())break;
        const allPartners=P.chaosPackPartners(s,seat,t.unit,enemy.unit).map(p=>p.unit);
        const partners=allPartners.slice(0,4),pairs=partners.flatMap((unit,i)=>partners.slice(i+1).map(second=>[unit,second]));
        // Hungry allows two or more total War Dogs. Include the full
        // eligible group and bounded representative smaller subsets.
        const choices=o.rule==='Merciless Fusillade'?[[],...partners.map(unit=>[unit]),...pairs]:
          [allPartners.slice(0,150),...partners.map(unit=>[unit]),...pairs].filter(ids=>ids.length>0);
        for(const beneficiaries of choices){
          if(emit.done?.())break;
          for(const payment of P.rosterStratagemPayments(s,seat,[t.unit],o.rule).slice(0,2))
            emit({type:'useRosterStratagem',rule:o.rule,units:[t.unit],enemyTarget:enemy.unit,
              ...(beneficiaries.length?{beneficiaries}:{}),discount:payment.discount},o.rule+' · permitted payment and exact target','resource');
        }
      }
      continue;
    }
    if(o.rule==='Flush the Quarry'){
      // The payer and each actual nearby War Dog are separate operands.
      // A payer-only action is rejected by the authoritative reducer.
      // Keep the free decline first and rotate small representative
      // recipient sets across payers under the existing probe/candidate caps.
      emit({type:'declineOpeningRosterStratagem',rule:o.rule},'decline '+o.rule,'decision');
      const choices=o.targets.slice(0,3).map(t=>{
        const dogs=[...new Set(P.commandSupportTargets(s,seat,t.unit,'Flush the Quarry').map(x=>x.unit))].slice(0,4);
        const sets=[...([1,2,3].filter(n=>dogs.length>=n).map(n=>dogs.slice(0,n))),...dogs.slice(1).map(d=>[d])];
        return {payer:t.unit,sets,payments:P.rosterStratagemPayments(s,seat,[t.unit],o.rule).slice(0,2)};
      });
      for(let i=0;i<6&&!emit.done?.();i++)for(const c of choices){
        if(emit.done?.())break;
        const beneficiaries=c.sets[i];if(!beneficiaries)continue;
        for(const p of c.payments){
          if(emit.done?.())break;
          emit({type:'useRosterStratagem',rule:o.rule,units:[c.payer],beneficiaries,discount:p.discount},
            o.rule+' · permitted payment and selected War Dogs','resource');
        }
      }
      continue;
    }
    // Territorial Infection is an optional actual opening but the opponent's
    // adaptation cannot close the phase until it is settled. Reserve the
    // legal zero-CP decline before spending the probe cap on payments.
    const declineFirst=o.when==='opening'&&o.rule==='Territorial Infection';
    if(declineFirst)emit({type:'declineOpeningRosterStratagem',rule:o.rule},'decline '+o.rule,'decision');
    for(const t of o.targets.slice(0,3))for(const p of P.rosterStratagemPayments(s,seat,[t.unit],o.rule).slice(0,2))
      emit({type:'useRosterStratagem',rule:o.rule,units:[t.unit],discount:p.discount},o.rule+' · permitted payment','resource');
    if(!declineFirst)emit(o.when==='opening'?{type:'declineOpeningRosterStratagem',rule:o.rule}:{type:'declineClosingRosterStratagem',rule:o.rule},'decline '+o.rule,'decision');
  }
  const objects=[...new Set([...P.openingObjectiveStratagemOptions(s,seat),...P.closingObjectiveStratagemOptions(s,seat),...P.destroyedObjectiveStratagemOptions(s,seat)])];
  for(const rule of objects){
    for(const t of P.objectiveStratagemTargets(s,seat,rule))for(const payment of P.objectiveStratagemPayments(s,seat,rule,t.unit))
      emit({type:'useObjectiveStratagem',rule,unit:t.unit,objective:t.objective,discount:payment.discount},'objective stratagem '+rule,'resource');
    emit({type:'declineOpeningObjectiveStratagem',rule},'decline '+rule,'decision');
  }
  let defence=false;
  for(const m of own(s,seat))if(P.phaseDefenceOption(s,seat,m.id)){
    defence=true;
    emit({type:'resolvePhaseDefence',id:m.id,use:true},'phase defence','resource');
    emit({type:'resolvePhaseDefence',id:m.id,use:false},'decline phase defence','decision');
  }
  return !!(windows.length||objects.length||defence);
}
/** Required evacuation of the actual queued wreck. Referee validates
 * every roll, casualty allocation and full passenger landing, including
 * the 6-inch envelope, wreck overlap and mandatory landing priority. */
function emergencyDisembarkCandidates(s:Snapshot,seat:Seat,emit:Emit):boolean{
  const damage=s.emergencyDisembarkDamage;
  if(damage){
    if(damage.owner!==seat)return true;
    const watcher=P.watcherDamageOption(s);
    if(watcher){
      emit({type:'resolveWatcher',use:true},'eligible passenger mortal-wound protection','decision');
      emit({type:'resolveWatcher',use:false},'decline passenger mortal-wound protection','pass');
    }else for(const m of P.mortalWoundTargets(s,damage.target,true))
      if(m.owner===seat)emit({type:'allocateEmergencyDisembark',id:m.id},'allocate actual passenger mortal wound','decision');
    return true;
  }
  const wreck=at(s,s.deadlyDemise?.[0]??'');
  if(!wreck||wreck.owner!==seat)return false;
  const trapped=P.trappedPassengerUnits(s,wreck);
  if(!trapped.length)return false;
  for(const unitId of trapped){
    const members=all(s).filter(m=>m.owner===seat&&unit(m.id)===unitId&&!m.position&&m.wounds>0);
    if(!members.length)continue;
    if(!s.emergencyDisembarkHazards?.[wreck.id+':'+unitId]){
      emit({type:'rollEmergencyDisembark',id:members[0].id},'roll required evacuation hazards','decision');
      continue;
    }
    if(emit.done?.())break;
    const landings:{placements:Placement[];score:number}[]=[];
    const record=(placements:Placement[])=>{
      const projected=members.map(m=>({...m,...placements.find(p=>p.id===m.id)!}));
      landings.push({placements,score:P.emergencyLandingRank(s,wreck,projected).score});
    };
    const single=members.length===1?P.emergencyCircularLanding(s,members[0],wreck):undefined;
    if(single){record([{id:members[0].id,position:single.position,angle:single.angle}]);}
    else if(single===undefined){
      const generator=P.transportDisembarkFormations(s,wreck,members);
      // Bounded candidate yield count; a synchronous geometric witness
      // search remains governed by the same real elapsed-time accounting.
      for(let i=0;i<24&&!emit.done?.();i++){
        const next=generator.next();
        if(next.done)break;
        record(next.value.placements);
        if(landings.at(-1)!.score===0)break;
      }
    }
    landings.sort((a,b)=>a.score-b.score);
    for(const l of landings.slice(0,3))if(emit({type:'arriveUnit',id:members[0].id,placements:l.placements},'mandatory legal emergency landing','movement'))break;
    // Neither a time-truncated search nor absence from the finite
    // witness generator proves no physical placement exists. Report no
    // candidate instead of automatically destroying an unplaced passenger.
    if(emit.done?.())break;
  }
  return true;
}
function resolveWindows(s:Snapshot,seat:Seat,options:CandidateOptions,emit:Emit):boolean{
  const punishment=P.punishmentTargetOptions(s,seat);
  if(punishment){
    const targets=punishment.targets.map(target=>target.unit);
    // The actual engine decides which enemy units and count are admissible.
    // Provide a legal multi-target choice, plus independent single-target
    // alternatives; the phase is not advanced until the required choice.
    emit({type:'choosePunishmentTargets',units:targets.slice(0,punishment.max)},'required Punishment condemned targets','mission');
    for(const target of targets){
      if(emit.done?.())break;
      emit({type:'choosePunishmentTargets',units:[target]},'required Punishment condemned target','mission');
    }
    return true;
  }
  if(s.attackRollWindow){
    const w=s.attackRollWindow;
    const use=(choice:Extract<Action,{type:'resolveAttackRoll'}>['choice'],reason:string)=>emit({type:'resolveAttackRoll',choice},reason,'decision',true);
    if(w.stage==='casualty'){for(const id of w.casualtyTargets??[])use({casualtyTarget:id},'allocate to eligible casualty');return true;}
    if(w.stage==='lethalHits'){use({lethalAutoWounds:w.lethalCriticalHits??0},'allocate lethal automatic wounds');return true;}
    if(w.stage==='precision'){for(const id of w.precisionTargets??[])use({precisionTarget:id},'Precision allocation');use('pass','decline Precision');return true;}
    if(w.stage==='savePoolOrder'){use('keep','normal save ordering');use('change','alternative save ordering');return true;}
    if(w.commandRerolls?.length){
      for(const source of w.commandRerolls)for(const d of (w.rerollDice??[]).filter(d=>d.failed).slice(0,4))
        use({commandReroll:source.source,rerollIndex:d.index},'command reroll '+source.name);
    }else if(w.rerollDice?.length){
      if(P.choosesMultipleRerolls(w.rule)){
        const indices=(w.mandatoryReroll?w.rerollDice:w.rerollDice.filter(d=>d.failed)).map(d=>d.index);
        if(indices.length)use({rerollIndices:indices},'reroll failed dice');
      }else if(!w.mandatoryReroll){
        for(const d of w.rerollDice.filter(d=>d.failed).slice(0,3))use({rerollIndex:d.index},'reroll failed die');
      }
    }
    for(const e of w.hazardRerolls??[])use({hazardReroll:e.source},'reroll Hazardous');
    for(const e of w.saveDamageDiscounts??[])use({saveDamageDiscount:e.source},'eligible save damage discount');
    // Choices mirror the public approval dialog and its engine guards.
    use('keep',w.mandatoryReroll?'ordinary mandatory reroll':'keep resolved roll');
    if(!w.mandatoryReroll&&!['Null Nodules','Adept of the Omnissiah'].includes(w.rule)){
      use('pass','decline optional reroll');
      if(!w.rerollDice&&w.stage!=='hazard'&&!P.choosesMultipleRerolls(w.rule)&&w.rule!=='Shield of Faith'&&
        ((w.rule!=='Destined by Fate'&&!P.attackDefenceStratagem(w.rule)?.mortalFeelNoPain)||(s.scores?.[seat]?.cp??0)>0))use('change','optional rule reroll');
    }
    return true;
  }
  if(s.stratagemTaxWindow){
    for(const source of s.stratagemTaxWindow.sources)emit({type:'resolveStratagemTax',source:source.id},'eligible stratagem tax','decision',true);
    emit({type:'resolveStratagemTax'},'decline tax','decision',true);return true;
  }
  if(s.psychostaticDisruption){for(const bearer of s.psychostaticDisruption.bearers)emit({type:'resolvePsychostaticDisruption',bearer},'use disruption','decision');emit({type:'resolvePsychostaticDisruption'},'decline disruption','decision');return true;}
  if(s.emergencyDisembarkDamage&&emergencyDisembarkCandidates(s,seat,emit))return true;
  if(s.floatingDeathDamage||s.deadlyDemiseDamage?.length){
    const d=s.floatingDeathDamage??s.deadlyDemiseDamage![0],target=d.target;
    for(const m of ownUnit(s,target))if(m.owner===seat)emit(s.floatingDeathDamage?{type:'allocateFloatingDeath',id:m.id}:{type:'allocateDeadlyDemise',id:m.id},'allocate actual mortal wounds','decision');
    return true;
  }
  if(s.deadlyDemise?.length){
    if(emergencyDisembarkCandidates(s,seat,emit))return true;
    emit({type:'resolveDeadlyDemise',id:s.deadlyDemise[0]},'roll required Deadly Demise','decision');return true;
  }
  if(s.reanimation?.queue.length){
    const q=s.reanimation.queue[0];
    if(q.reroll){emit({type:'resolveReanimation',unit:q.unit,reroll:false},'keep reanimation dice','decision');emit({type:'resolveReanimation',unit:q.unit,reroll:true},'reroll offered reanimation dice','resource');}
    else{
      for(const [id,entry] of P.reanimationTargets(s,q.unit)){
        if(entry.revive&&!q.offboard){
          for(const source of ownUnit(s,q.unit))if(source.position)for(let i=0;i<12;i++){
            const p={x:source.position.x+2*Math.cos(i*Math.PI/6),y:source.position.y+2*Math.sin(i*Math.PI/6)};
            if(!P.revivalPlacementIssue(s,entry.model,p))emit({type:'resolveReanimation',unit:q.unit,target:id,position:p},'legal resuscitation','decision');
          }
        }else emit({type:'resolveReanimation',unit:q.unit,target:id},'restore living unit','decision');
      }
      emit({type:'resolveReanimation',unit:q.unit},'finish reanimation','pass');
    }return true;
  }
  if(P.forcedMoraleDecision(s)){emit({type:'resolveForcedMorale'},'resolve mandatory engine morale','decision');return true;}
  if(s.commanderBattleShock){emit({type:'resolveCommanderBattleShock'},'keep morale roll','decision');emit({type:'resolveCommanderBattleShock',reroll:true},'reroll offered morale','resource');return true;}
  if(s.escapeHazards){emit({type:'resolveEscapeHazards',reroll:[]},'resolve escape hazards','decision');return true;}
  if(s.chargeBattleShock){for(const target of s.chargeBattleShock.targets)emit({type:'resolveChargeBattleShock',target},'mandatory charge morale','decision');return true;}
  if(s.chargeImpacts?.length){const i=s.chargeImpacts[0];for(const target of i.targets)emit({type:'resolveChargeImpact',target,impact:{source:i.source,rule:i.rule}},'charge impact','decision');if(i.optional)emit({type:'resolveChargeImpact'},'decline charge impact','pass');return true;}
  if(s.moveImpacts?.length){const i=s.moveImpacts[0];for(const target of i.targets)emit({type:'resolveMoveImpact',target},'movement impact','decision');emit({type:'resolveMoveImpact'},'decline movement impact','pass');return true;}
  if(s.fallBackInterruption){
    for(const x of s.fallBackInterruption.options){
      if(P.isFallBackInterruptionStratagem(x.rule)){
        for(const payment of P.fallBackInterruptionStratagemPayments(s,seat,x.id,x.rule))
          emit({type:'resolveFallBackInterruption',id:x.id,rule:x.rule,discount:payment.discount},'interrupt fallback','resource');
        emit({type:'resolveFallBackInterruption',id:x.id,rule:x.rule,skip:true},'skip fallback interruption','decision');
      }else if(x.rule==='Inescapable Judgement (Psychic)'){
        emit({type:'resolveFallBackInterruption',id:x.id,rule:x.rule},'interrupt fallback','decision');
        emit({type:'resolveFallBackInterruption',id:x.id,rule:x.rule,skip:true},'skip fallback interruption','decision');
      }else{
        // Innate abilities identify the source by id, not by rule; two are compulsory.
        emit({type:'resolveFallBackInterruption',id:x.id},'interrupt fallback','decision');
        if(x.rule==='Grasping Tendrils')emit({type:'resolveFallBackInterruption',id:x.id,skip:true},'skip fallback interruption','decision');
      }
    }
    return true;
  }
  const revival=rolledRevivalWindow(s);
  if(revival){
    const {entry,model}=revival;
    if(model.owner===seat){
      // Use only the actual referee-published nearest legal witness. A
      // missing witness is the explicit no-position case in its reducer;
      // never omit a present witness, invent a landing, or bypass validation.
      if(entry.nearest){
        if(!P.willOfIronPlacementIssue(s,model,entry.nearest))
          emit({type:'placeWillOfIron',id:model.id,position:entry.nearest},'required destruction revival at published nearest position','decision');
      }else emit({type:'placeWillOfIron',id:model.id},'referee recorded no revival position','decision');
    }
    return true;
  }
  const post=P.activePostShotChoice(s);
  if(post){for(const target of post.targets)emit({type:'resolvePostShotImpact',id:post.source,target},'resolve after-shot effect','decision');emit({type:'resolvePostShotImpact',id:post.source},'decline optional after-shot effect','pass');return true;}
  if(s.proximityMove&&!reactiveShotAwaitingApproval(s)){
    // A paid/optional reaction must still have an engine-validated way
    // to close the window before geometry/shooting spends its budget.
    for(const o of s.proximityMove.options)
      emit({type:'skipProximityMove',unit:o.unit},'decline optional proximity reaction','pass');
    for(const o of s.proximityMove.options){
      if(emit.done?.())break;
      if(o.limit!==undefined){
        const ms=ownUnit(s,o.unit),limit=o.limit;
        if((o.rule==='Blood-fuelled Cruelty'||o.rule==='Predatory Pursuit')&&
          pursuitBoundaryMove(s,ms,seat,limit,s.proximityMove.trigger,emit))continue;
        if(ms.length)for(const e of movementGoals(s,ms,seat,limit,!!options.expanded)){
          if(emit.done?.())break;
          const moves=translate(ms,e.point,e.via);
          if(broadGeometry(s,ms,moves,limit))emit({type:'finishProximityMove',unit:o.unit,moves},e.reason+' · reactive move','movement');
        }
      }else if(o.shooting){attackCandidates(s,seat,ownUnit(s,o.unit),false,emit,!!options.expanded);}
      else{
        const targets=P.surgeMoveTargets(s,seat,o.unit,o.rule);
        for(const target of targets.keys())emit({type:'acceptProximityMove',unit:o.unit,surgeTarget:target,reactionRule:o.rule},'surge toward closest enemy','resource');
        emit({type:'acceptProximityMove',unit:o.unit},'accept optional movement','resource');
      }
    }return true;
  }
  if(s.fightOnDeath?.length){const id=s.fightOnDeath[0],m=at(s,id);if(m)attackCandidates(s,seat,[m],true,emit,!!options.expanded);emit({type:'skipFightOnDeath',id},'decline optional fight-on-death','pass');return true;}
  if(s.pendingChargeDeclaration){for(const o of P.chargeDeclarationStratagemOptions(s,seat))emit({type:'useRosterStratagem',rule:o.rule,units:[o.target.unit],discount:o.payment.discount},'charge stratagem','resource');emit({type:'declineChargeDeclarationStratagem'},'decline charge stratagem','decision');return true;}
  if(s.pendingAdvanceRoll||s.fallBackStratagemStart){
    const advance=!!s.pendingAdvanceRoll,offers=advance?P.recentAdvanceStratagemOptions(s,seat):P.recentFallBackStratagemOptions(s,seat);
    for(const o of offers)emit({type:'useRosterStratagem',rule:o.rule,units:[o.target.unit],discount:o.payment.discount},'movement stratagem','resource');
    emit(advance?{type:'declineAdvanceStratagem'}:{type:'declineFallBackStratagem'},'decline movement stratagem','decision');return true;
  }
  if(s.pending?.type==='shot'&&P.pendingAttackStratagemOptions(s).length){
    for(const o of P.pendingAttackStratagemOptions(s))emit({type:'useRosterStratagem',rule:o.rule,units:[o.target.unit],discount:o.payment.discount},'attack stratagem','resource');
    emit({type:'declineAttackStratagem'},'decline attack stratagem','decision');return true;
  }
  const recoveries=moraleRecoveryOptions(s,seat);
  if(recoveries.length){
    for(const {source,option} of recoveries)for(const target of option.targets){
      if(emit.done?.())break;
      // A human visibility assertion is not a blind automatic choice.
      if(option.visible&&!own(s,seat).some(m=>target.units.includes(unit(m.id))&&
        P.visibleToShooter(s,source,m)))continue;
      emit({type:'useMoraleAbility',id:source.id,rule:option.rule,target:target.key,
        ...(option.visible?{visible:true as const}:{})},option.rule+' · recover '+target.name,'decision');
    }
    emit({type:'skipPhaseMoraleRecovery'},'decline optional Battle-shock recovery','pass');
    return true;
  }
  if(resourceOffers(s,seat,emit))return true;
  const smoke=own(s,seat).flatMap(m=>{const option=P.smokescreenOptions(s,seat,m.id);return option?[{m,option}]:[];});
  if(smoke.length){for(const {m,option} of smoke)for(const choice of option.choices)emit({type:'resolveSmokescreen',id:m.id,mode:choice.mode,...('discount' in choice?{discount:choice.discount}:{})},choice.label,'resource');emit({type:'resolveSmokescreen'},'decline optional Smokescreen','pass');return true;}
  const tempting=P.temptingTargetChoices(s,seat);
  if(tempting.length){for(const o of tempting)emit({type:'selectTemptingTarget',objective:o.index},'denial mission selection','mission');return true;}
  const beacon=readyBeaconDesignation(s,seat);
  if(beacon.size){for(const id of beacon.keys())emit({type:'designateBeacon',unit:id},'choose Beacon bearer','mission');return true;}
  if(P.canSelectHyperAdaptation(s,seat)&&!hyperBlockedBySupportedOpening(s,seat)){for(const mode of ['Swarming Instincts','Hyper-aggression','Hive Predators'] as const)emit({type:'selectHyperAdaptation',mode},'choose force adaptation','decision');return true;}
  if(P.canSelectChivalricTyrant(s,seat)){
    // The referee selects one living enemy CHARACTER model, not its unit.
    // This public roster/model identity remains legal in reserves and when
    // attached behind a bodyguard; do not filter to on-board unit leaders.
    for(const m of all(s).filter(m=>m.owner!==seat&&m.wounds>0&&P.hasKeyword(m.keywords,'CHARACTER')))
      emit({type:'selectChivalricTyrant',target:m.id},'choose oath target model','decision');
    return true;
  }
  const foundation=P.knightFoundationOptions(s,seat);
  if(foundation.length){for(let i=0;i<foundation.length;i++)for(let j=i+1;j<foundation.length;j++)emit({type:'chooseKnightFoundations',objectives:[foundation[i].index,foundation[j].index]},'choose defensive line','decision');return true;}
  if(P.canWarCry(s,seat)){
    emit({type:'warCry',use:false},'decline optional War Cry','decision');
    emit({type:'warCry',use:true},'use once-per-battle War Cry','resource');
    return true;
  }
  const bile=P.bileAugmentationOptions(s,seat);
  if(bile){
    if(bile.reroll){for(const indices of [[],[0],[1],[0,1]] as (0|1)[][])emit({type:'rerollBileAugmentations',indices},'resolve public Experimental Augmentations roll','decision');}
    else{for(const mode of [...P.bileAugmentationNames,'random'] as const)emit({type:'chooseBileAugmentations',mode},'required Experimental Augmentations','decision');}
    return true;
  }
  if(P.deathGuardPlagueChoice(s,seat)==='Manifold Maladies'){
    for(const plague of P.nurglePlagues)emit({type:'chooseDeathGuardPlague',rule:'Manifold Maladies',plague},'choose Manifold Maladies','decision');
    emit({type:'chooseDeathGuardPlague',rule:'Manifold Maladies'},'retain current plague','pass');return true;
  }
  const pledges=P.coteriePledgeOptions(s,seat);
  if(pledges.length){
    // Bounded plausible pledge amounts are derived only from public living
    // enemy unit identities. A reserve Warlord may legally promise zero only.
    const enemies=new Set(all(s).filter(m=>m.owner!==seat&&m.wounds>0).map(m=>unit(m.id))).size;
    const limits=Math.min(150,enemies);
    for(const warlord of pledges){
      const amounts=warlord.position?Array.from({length:Math.min(15,limits)+1},(_,i)=>i):[0];
      if(warlord.position&&limits>15)amounts.push(limits);
      for(const pledge of amounts){if(emit.done?.())break;emit({type:'pledgeToDarkPrince',warlord:warlord.id,pledge},'choose public Coterie pledge','decision');}
    }
    return true;
  }
  const motivation=P.huronMotivationOptions(s,seat);
  if(motivation.length){for(const mode of motivation)emit({type:'chooseHuronMotivation',mode},'required Tyrannical Motivation','decision');return true;}
  const bombardment=P.radBombardmentOptions(s,seat);
  if(bombardment){
    // Cover subset is chosen only from visible legal target unit IDs. Cap
    // combinatorics independently of roster size without sacrificing either
    // extreme; engine validates every choice and owns all bombardment dice.
    const targets=[...bombardment.targets.keys()];
    for(const cover of [[],targets,...targets.map(target=>[target]),...targets.map(target=>targets.filter(id=>id!==target))]){
      if(emit.done?.())break;
      emit({type:'resolveRadBombardment',cover},'choose Take Cover or Stand Firm','decision');
    }
    return true;
  }
  if(P.omnissiahBenedictionOptions(s,seat)){
    for(const mode of P.omnissiahBenedictions)emit({type:'selectOmnissiahBenediction',mode},'required Benediction','decision');return true;
  }
  const agenda=P.murderousAgendaOptions(s,seat);
  if(agenda.length){for(const {mode,target} of agenda)emit({type:'selectMurderousAgenda',mode,target},'required Murderous Agenda contract','decision');return true;}
  if(P.khorneBlessingWindow(s,seat)){
    // The engine requires the Angron mode before rolling. This scoped
    // prerequisite also works when the World Eaters are the inactive seat.
    const wrath=all(s).filter(m=>m.owner===seat).flatMap(m=>{
      const option=P.commanderModeOptions(s,seat,m.id);return option?.config.rule==='Wrathful Presence'?[{id:m.id,option}]:[];
    });
    if(wrath.length){for(const {id,option} of wrath)for(const mode of option.config.modes)emit({type:'selectCommanderMode',id,mode},'required Wrathful Presence before Blessings','decision');return true;}
    const roll=s.khorneBlessings?.[seat];
    if(roll?.round!==s.round){emit({type:'rollKhorneBlessings'},'roll Blessings of Khorne','decision');return true;}
    const choices=P.khorneBlessingOptions(roll.dice,roll.active);
    for(const choice of choices)emit({type:'chooseKhorneBlessing',choice},'spend public Blessings dice','decision');
    for(const source of P.rebornInBloodOptions(s,seat))emit({type:'rebornInBlood',id:source.id},'choose Reborn in Blood','decision');
    for(const offer of P.khorneBlessingRerollOptions(s,seat)){
      const {source,limit,indices}=offer;
      // Bounded representative reroll subsets of actually eligible dice:
      // every singleton, and both ends of the sorted list (up to legal cap).
      const ranked=[...indices].sort((a,b)=>roll.dice[a]-roll.dice[b]||a-b);
      for(const selected of [...indices.map(i=>[i]),ranked.slice(0,limit),ranked.slice(-limit)]){
        if(emit.done?.())break;
        if(selected.length)emit({type:'rerollKhorneBlessings',indices:selected,source},'reroll public Blessings dice','decision');
      }
    }
    emit({type:'chooseKhorneBlessing'},'finish public Blessings choice','pass');
    return true;
  }
  if(P.dreadChoiceWindow(s,seat)){
    const dread=s.harbingersOfDread?.[seat];
    if(dread?.reroll){
      for(const reroll of [[],[0],[1],[0,1]] as (0|1)[][])emit({type:'selectDread',reroll},'resolve public Harbingers of Dread dice','decision');
    }else{
      for(const choice of P.dreadAbilities.filter(choice=>!dread?.active.includes(choice)))emit({type:'selectDread',choice},'choose Harbingers of Dread','decision');
      if(!dread?.extra)emit({type:'selectDread',choice:'random'},'roll Harbingers of Dread','decision');
      emit({type:'selectDread'},'decline optional Harbingers of Dread','pass');
    }
    return true;
  }
  if(P.imperativeWindow(s,seat)){
    for(const mode of ['protector','conqueror'] as const)emit({type:'selectImperative',mode},'choose Doctrina Imperatives','decision');
    emit({type:'selectImperative'},'decline optional Doctrina Imperatives','pass');
    return true;
  }
  const acquisition=P.acquisitionObjectiveOptions(s,seat);
  if(acquisition.length){for(const [index] of acquisition.entries())emit({type:'selectAcquisitionObjective',index},'required Acquisition objective','mission');return true;}
  const drugs=P.combatDrugOptions(s,seat);
  if(drugs){for(const mode of drugs)emit({type:'selectCombatDrugs',mode},'choose Combat Drugs','decision');emit({type:'selectCombatDrugs',mode:'random'},'roll Combat Drugs','decision');return true;}
  const fated=all(s).filter(m=>P.canSelectFatedHero(s,seat,m.id));
  if(fated.length){for(const m of fated)for(const keyword of P.fatedHeroKeywords)emit({type:'selectFatedHero',id:m.id,keyword},'required Fated Hero target keyword','decision');return true;}
  const marked=P.chaosMarkedEnemyOptions(s,seat);
  if(marked){for(const [unit] of marked.targets)emit({type:'chooseChaosMarkedEnemy',unit},'required '+marked.rule+' target','decision');return true;}
  const roundCommander=roundCommanderBeforeActiveCommand(s);
  if(roundCommander){
    if(roundCommander.source.owner===seat)for(const mode of roundCommander.option.config.modes)
      emit({type:'selectCommanderMode',id:roundCommander.source.id,mode},'required round '+roundCommander.option.config.rule,'decision');
    return true;
  }
  const singular=all(s).filter(m=>P.canSelectSingularPurpose(s,seat,m.id));
  if(singular.length){
    // The mandatory choice is keyed by exact friendly model ID. Enemy
    // purposes are unit IDs (not model IDs), from all public living models
    // including reserves. Objective purposes use actual layout indices.
    const objectives=s.layout?.objectives??[],targets=[...new Set(all(s).filter(m=>m.owner!==seat&&m.wounds>0).map(m=>unit(m.id)))];
    for(const m of singular){
      for(const [objective] of objectives.entries())emit({type:'selectSingularPurpose',id:m.id,purpose:{objective}},'required Singular Purpose · objective','decision');
      for(const target of targets)emit({type:'selectSingularPurpose',id:m.id,purpose:{target}},'required Singular Purpose · enemy unit','decision');
    }
    return true;
  }
  const requiredHunts=requiredHuntedResponseOptions(s,seat);
  if(requiredHunts.length){
    // While a round commander mode remains, only Stalker preserves the
    // active phase opening. Skip already-known rejected non-Stalker
    // commands (otherwise a one-probe budget can miss the legal Stalker).
    const allowed=seat===s.active&&roundCommanderWindow(s)?
      requiredHunts.filter(x=>x.option.rule.rule==='Stalker'):requiredHunts;
    for(const {id,option} of allowed)for(const target of option.targets.keys())
      emit({type:'selectHuntedUnit',id,target},(s.huntedUnits?.[option.key]?'required replacement ':'required initial ')+option.rule.rule+' target','decision');
    return true;
  }
  const optionalHunts=optionalHuntedResponseOptions(s,seat);
  if(optionalHunts.length){
    for(const {id,option} of optionalHunts){
      // Validate the actual targetless response before optional target
      // branches so a large enemy roster cannot starve the legal decline.
      emit({type:'selectHuntedUnit',id},'decline optional '+option.rule.rule+' target','pass');
      for(const target of option.targets.keys())emit({type:'selectHuntedUnit',id,target},'optional '+option.rule.rule+' target','decision');
    }
    return true;
  }
  const paroxysm=paroxysmOptions(s,seat);
  if(paroxysm.length){
    // Targeted Paroxysm needs the human-asserted visible field under the
    // existing engine contract. Never manufacture it. The actual optional
    // decline is legal even if a visible target exists and closes the window.
    for(const option of paroxysm)emit({type:'markForTimedEffect',id:option.source.id,rule:'Paroxysm'},'decline optional Paroxysm without visibility assertion','pass');
    return true;
  }
  const virulentBlessing=virulentBlessingOptions(s,seat);
  if(virulentBlessing.length){
    // The referee blocks Fight until this optional owned opening choice is
    // answered. Decline first, then only geometry-witnessed target units;
    // the exact command carries no assertion and the live referee rechecks.
    for(const option of virulentBlessing)emit({type:'markForTimedEffect',id:option.source.id,rule:'Virulent Blessing'},'decline optional Virulent Blessing','pass');
    for(const option of virulentBlessing)for(const target of option.targets.keys()){
      if(emit.done?.())return true;
      if(virulentBlessingTargetVisible(s,option.source,target))
        emit({type:'markForTimedEffect',id:option.source.id,rule:'Virulent Blessing',target},'Virulent Blessing on publicly visible enemy unit','decision');
    }
    return true;
  }
  const hypnoticGaze=hypnoticGazeOptions(s,seat);
  if(hypnoticGaze.length){
    for(const option of hypnoticGaze)for(const target of option.targets.keys()){
      if(emit.done?.())return true;
      emit({type:'markForTimedEffect',id:option.source.id,rule:'Hypnotic Gaze',target},'required Hypnotic Gaze on engaged enemy','decision');
    }
    return true;
  }
  const blightBombardment=blightBombardmentOptions(s,seat);
  if(blightBombardment.length){
    for(const option of blightBombardment){
      if(emit.done?.())return true;
      const visible=[...option.targets.keys()].filter(target=>blightBombardmentTargetVisible(s,option.source,target));
      if(!visible.length)emit({type:'markForTimedEffect',id:option.source.id,rule:'Blight Bombardment'},'no visible eligible Blight Bombardment target','decision');
      else for(const target of visible){
        if(emit.done?.())return true;
        emit({type:'markForTimedEffect',id:option.source.id,rule:'Blight Bombardment',target},'required Blight Bombardment on publicly visible enemy unit','decision');
      }
    }
    return true;
  }
  const fightMorale=fightOpeningMoraleWindow(s);
  if(fightMorale){
    const {source,option}=fightMorale;
    if(source.owner===seat&&!option.visible){
      const spec=P.fightOpeningMoraleRules.find(rule=>rule.name===option.rule);
      // Combined options already cover all actual sources. A per-unit option
      // can have distinct targets from different eligible source positions.
      const offers=[{source,option}];
      if(spec&&'perUnit' in spec)for(const other of all(s)){
        if(other.id===source.id||other.owner!==seat)continue;
        const alternate=P.moraleAbilityOptions(s,seat,other.id).find(o=>!o.recovery&&!o.visible&&o.key===option.key&&o.rule===option.rule);
        if(alternate)offers.push({source:other,option:alternate});
      }
      const seen=new Set<string>();
      const choices=offers.flatMap(offer=>offer.option.targets.map(target=>({source:offer.source,target})));
      // A genuine optional refusal must survive even the one-probe budget.
      choices.sort((a,b)=>Number(b.target.key==='skip')-Number(a.target.key==='skip'));
      for(const {source:bearer,target} of choices){
        if(emit.done?.())break;
        const key=JSON.stringify(target);
        if(seen.has(key))continue;
        seen.add(key);
        emit({type:'useMoraleAbility',id:bearer.id,rule:option.rule,target:target.key},
          option.rule+' · public Fight opening '+target.name,target.key==='skip'?'pass':'decision');
      }
    }
    return true;
  }
  if(s.pending?.type==='transition'&&s.pending.reaction){
    if(s.phase===1&&P.canDeclareOverwatch(s,seat)){
      for(const g of groups(own(s,seat)).slice(0,6))attackCandidates(s,seat,g,false,emit,!!options.expanded,true);
      if(s.round>=2)arrivalCandidates(s,seat,options,emit);
    }
    emit({type:'finishReaction'},'finish optional reaction','pass');return true;
  }
  if(s.pending){
    const sensor=P.sensorSweepRemovalOptions(s,seat);if(sensor.length){for(const marker of sensor)emit({type:'resolveSensorSweep',area:marker.area,owner:marker.owner},'legal sensor mission marker choice','mission');return true;}
    if(!['shot','transition','finish'].includes(s.pending.type)){
      options.diagnostic?.({action:s.pending.type,reason:'Unsupported or human manual proposal; no automatic approval'});return true;
    }
    if(s.pending.type==='transition'&&s.pending.endTurn&&!s.pending.missionsSettled){
      for(const option of P.consecrateOptions(s,seat))emit({type:'consecrateObjective',unit:option.unit,objective:option.objective},'Consecrate at final objective','mission');
      emit({type:'settleTurnMissions'},'settle actual mission scores','mission');
    }
    if(s.pending.type==='transition'&&s.pending.endTurn&&s.pending.missionsSettled){
      const mission=s.missions?.players?.[seat];if(mission?.mode==='tactical')for(const card of mission.active)emit({type:'discardSecondaries',cards:[card]},'discard tactical card after scoring','mission');
    }
    // Keep the ordinary free approval first (including a one-probe cap).
    // Only this proven optional, target-specific defence is added. The
    // attacker's earlier pendingAttackStratagemOptions window still owns
    // precedence, and the referee checks every target/payment again.
    emit({type:'approve'},'approve engine-computed action','decision');
    if(s.pending.type==='shot'&&s.pending.player!==seat&&!s.pending.approvals.includes(seat)){
      for(const t of P.rosterStratagemTargets(s,seat,'Rapid Regeneration',true)){
        for(const payment of P.rosterStratagemPayments(s,seat,[t.unit],'Rapid Regeneration')){
          if(emit.done?.())break;
          emit({type:'useRosterStratagem',rule:'Rapid Regeneration',units:[t.unit],...(payment.discount?{discount:payment.discount}:{})},'Rapid Regeneration · optional target defence','resource');
        }
      }
    }
    return true;
  }
  // A completed Hunting Warpack shot opens one optional opportunity to
  // perform a mission action afterwards. Ordinary next shots implicitly
  // discard it. Resolve only the proven Leash offer, after all preceding
  // mandatory/post-shot choices; preserve the free explicit decline first.
  if(!s.finalScoring&&s.firstPlayer&&!s.preBattle){
    const leash=P.shootingCompletionStratagemOptions(s,seat);
    // The generic decline clears the whole window. Never close another
    // completion rule in a mixed-offer state under this narrow handler.
    if(leash.length&&leash.every(o=>o.rule==='Leash of the Masters')){
      emit({type:'declineShootingCompletionStratagem'},'decline optional Leash of the Masters','pass');
      for(const o of leash){
        if(emit.done?.())break;
        emit({type:'useRosterStratagem',rule:o.rule,units:[o.target.unit],...(o.payment.discount?{discount:o.payment.discount}:{})},
          'Leash of the Masters · optional mission action after shooting','resource');
      }
      return true;
    }
  }
  return false;
}
/**
 * Enumerate a bounded list, all normal candidates checked through applyAction
 * using a private deterministic evaluation stream. The result itself is never
 * exposed/used in ranking; the learner sees only public features.
 * Public-window candidates are limited to decisions whose continuation trace
 * has deliberately been withheld, then checked by the full referee on submit.
 */
export function generateCandidates(snapshot:Snapshot,seat:Seat,options:CandidateOptions={}):Candidate[]{
  return withPracticeOpeningRosterMemo(snapshot,()=>generateCandidatesInScope(snapshot,seat,options));
}
function generateCandidatesInScope(snapshot:Snapshot,seat:Seat,options:CandidateOptions):Candidate[]{
  const s=snapshot;
  if(mustWait(s,seat,options))return [];
  const max=Math.max(1,options.maxCandidates??(options.expanded?96:40));
  const result:Candidate[]=[],seen=new Set<string>();
  let probes=0, fallback:Candidate|undefined;
  const now=options.clock??(()=>performance.now());
  const hasLegal=()=>result.length>0||!!fallback;
  const hardStopped=()=>options.hardDeadlineMs!==undefined&&now()>=options.hardDeadlineMs&&
    !(options.tinyInitialProbeGrace&&!hasLegal()&&probes===0);
  const softStopped=()=>hasLegal()&&options.deadlineMs!==undefined&&now()>=options.deadlineMs;
  const exhausted=()=>options.maxEngineProbes!==undefined&&probes>=Math.max(0,options.maxEngineProbes);
  const emit:Emit=(candidate,reason,kind,publicOnly=false)=>{
    if(result.length+Number(!!fallback)>=max||hardStopped()||softStopped())return false;
    const parsed=P.command.shape.action.safeParse(candidate);
    if(!parsed.success||!isPracticeAction(parsed.data)||parsed.data.type==='endMatch'&&!s.finalScoring)return false;
    const a=parsed.data, key=JSON.stringify(a);if(seen.has(key))return false;seen.add(key);
    // Never run the real future dice stream; every legality probe starts from
    // the same observation and a fixed unrelated seed. Roll/tax continuation
    // must instead be validated by its visible choices (not private trace).
    let hypothetical:Snapshot|undefined;
    try{
      if(!publicOnly){
        if(exhausted()||hardStopped()||softStopped())return false;
        // Keep the same seen/ordering slot as an ordinarily rejected
        // proposal, but don't clone the room and enter the reducer for
        // an exact impossible singleton Overrun endpoint.
        const issue=a.type==='reformUnit'&&ordinaryOverrunEndpointIssue(s,seat,a);
        if(issue){options.diagnostic?.({action:a.type,reason:'Exact Overrun endpoint · '+issue});return false;}
        probes++;options.onEngineProbe?.();
        if(options.validate){if(!options.validate(s,seat,a))return false;}
        else{
          const after=withEvaluationSeed(options.seed??0x43414e44,
            ()=>applyAction(structuredClone(s),[],seat,a,options.layouts??(s.layout?[s.layout]:[]),options.missionPack??s.missions?.pack)).state;
          if(options.onLegalCandidate)hypothetical=observePlayer(after,seat);
        }
      }
    }catch(error){options.diagnostic?.({action:a.type,reason:error instanceof Error?error.message:'engine rejected candidate'});return false;}
    const accepted:Candidate={action:a,reason,kind,validation:publicOnly?'public-window':'engine'};
    result.push(accepted);
    options.onLegalCandidate?.(accepted,hypothetical);
    return true;
  };
  emit.done=()=>exhausted()||result.length+Number(!!fallback)>=max||hardStopped()||softStopped();
  // Reserve an engine-validated fallback before spending the probe/time cap
  // on optional geometry. Keep it at the end for normal heuristic ranking.
  const prepareFallback=(action:Action,reason:string)=>{
    if(emit(action,reason,'pass'))fallback=result.pop();
  };
  const completed=()=>fallback?[...result,fallback]:result;
  if(resolveWindows(s,seat,options,emit))return result;
  if(s.finalScoring){emit({type:'endMatch',reason:'Завершено пять раундов'},'confirm completed five-round game','decision');return result;}
  if(s.preBattle){
    const markers=P.sensorMarkerSetupOptions(s,seat);
    if(markers){emit({type:'chooseSensorOperationMarkers',areas:markers.areas.slice(0,markers.count)},'required sensor marker setup','setup');return result;}
    prepareFallback({type:'passPreBattle'},'pass optional Scouts / pre-battle');
    for(const ms of groups(own(s,seat))){
      const limit=P.scoutRange(s,seat,ms);
      if(!limit)continue;
      const goals=movementGoals(s,ms,seat,limit,!!options.expanded);
      if(options.deploymentReview==='v3'){
        const slot=deploymentRoleSlots(s,seat,true).get(unit(ms[0].id)),start=ms[0].position!;
        const zone=seat===s.setup?.defender?s.layout?.zones?.defender:s.layout?.zones?.attacker;
        const home=zone?.length?{x:zone.reduce((n,p)=>n+p.x,0)/zone.length,y:zone.reduce((n,p)=>n+p.y,0)/zone.length}:start;
        const targets=slot?[{point:towards(start,slot.target,Math.min(limit,distance(start,slot.target))),reason:'Scout toward assigned objective'},{point:towards(start,home,Math.min(limit,distance(start,home))),reason:'Scout back toward secure deployment'}]:[];
        const safe=goals.filter(p=>p.reason==='cover / passage'||p.reason==='screen / withdraw').slice(0,3);
        goals.unshift(...(s.firstPlayer===seat?targets:[...targets].reverse()),...safe);
      }
      let n=0;for(const g of goals){
        const moves=translate(ms,g.point,g.via);
        if(broadGeometry(s,ms,moves,limit)&&emit({type:'scoutMove',id:ms[0].id,moves},g.reason+' · Scouts','setup')&&++n>=(options.deploymentReview==='v3'?7:3))break;
      }
    }
    return completed();
  }
  if(!s.firstPlayer){
    const pack=s.missions?.pack??options.missionPack;
    if(!s.armies?.[1]||!s.armies?.[2]){options.diagnostic?.({action:'setRoster',reason:'Both validated rosters must be supplied by scenario setup'});return result;}
    const warlords=P.factionWarlordOptions(s,seat);
    if(warlords.length){for(const m of warlords)emit({type:'selectFactionWarlord',id:m.id},'eligible Warlord','setup');return result;}
    if(pack?.stagedSelection&&!s.missions?.dispositions){
      for(const disposition of s.armyDispositions?.[seat]??pack.dispositions)if(pack.dispositions.includes(disposition))
        emit({type:'chooseDisposition',disposition},'legal Force Disposition','setup');
      return result;
    }
    if(pack&&(!pack.stagedSelection||s.setup?.defender)&&!s.missions?.players){
      const dispositions=s.missions?.dispositions?.[seat]?[s.missions.dispositions[seat]]:s.armyDispositions?.[seat]??pack.dispositions;
      const fixed=pack.secondary.filter(c=>c.fixed).map(c=>c.id);
      for(const disposition of dispositions){
        emit({type:'chooseMissions',choice:{disposition,mode:'tactical',fixed:[]}},'tactical missions','setup');
        if(fixed.length>=2)emit({type:'chooseMissions',choice:{disposition,mode:'fixed',fixed:fixed.slice(0,2)}},'fixed missions','setup');
        if(options.expanded)for(let i=0;i<Math.min(5,fixed.length);i++)for(let j=i+1;j<Math.min(5,fixed.length);j++)emit({type:'chooseMissions',choice:{disposition,mode:'fixed',fixed:[fixed[i],fixed[j]]}},'fixed mission pair','setup');
      }
      return result;
    }
    if(!s.setup){
      if(!s.layout&&options.layouts?.length){for(const l of options.layouts)emit({type:'chooseLayout',id:l.id},'choose legal scenario layout','setup');}
      else emit({type:'rollSides'},'engine side roll-off','setup');
      return result;
    }
    if(!s.setup.defender){for(const role of ['attacker','defender'] as const)emit({type:'chooseRole',role},'select deployment side','setup');return result;}
    if(!s.setup.formations){
      // Code Chivalric is a required pre-formation choice for an eligible
      // Imperial Knights seat, not just an optional in-battle command action.
      if(P.canSelectChivalricOath(s,seat)){
        const choices=P.currentChivalricChoices(s,seat);
        for(const deed of choices.deeds)for(const quality of choices.qualities)
          emit({type:'selectChivalricOath',deed,quality},'required Code Chivalric before formation','setup');
        return result;
      }
      // Cornucophagus is an actual mandatory enhancement selection before
      // the owning player's secret formation declaration (not a new default
      // army plague or an opponent's private setup choice).
      const cornucophagus=all(s).filter(m=>m.owner===seat&&P.deathGuardPlagueChoice(s,seat,m.id)==='Cornucophagus');
      if(cornucophagus.length){for(const m of cornucophagus)for(const plague of P.nurglePlagues)
        emit({type:'chooseDeathGuardPlague',id:m.id,rule:'Cornucophagus',plague},'required Cornucophagus before formation','setup');return result;}
      const formations=formationVariants(s,seat,options);
      if(options.deploymentReview==='v3'&&formations[0].formation.pointLimit){
        for(const a of reviewedSplitActions(s,seat))emit(a,'reviewed transport split for Scout delivery','setup');
        const reviewed=reviewedFormationAlternatives(s,seat,formations[0].formation,emit.done??(()=>false));
        for(const f of reviewed)emit({type:'declareFormation',formation:f},'joint reviewed transport and reserve packages','setup');
        // If a split has already been declared, only legal carrier choices
        // can pass the reducer. Preserve the original alternatives as backup.
      }
      for(const a of formations)emit(a,'choose formations / reserves','setup');
      // Preserve existing legal empty/reserve alternatives and fallback
      // before proposing bounded role-aware passenger configurations.
      const transportBases=(!emit.done?.())?dedicatedTransportFormations(s,seat,formations[0].formation,emit.done??(()=>false)):[];
      for(const formation of transportBases)
        emit({type:'declareFormation',formation},'compatible dedicated transport passengers','setup');
      if(options.deploymentReview&&!emit.done?.())for(const base of [formations[0].formation,...transportBases.slice(0,2)]){
        for(const formation of reserveFormationAlternatives(s,seat,base,emit.done??(()=>false),4))
          emit({type:'declareFormation',formation},'joint reserve alternatives from actual arrival abilities','setup');
      }
      return result;
    }
    if(s.setup.deployment?.next){deployment(s,seat,options,emit);return result;}
    if(s.setup.redeployment?.next){emit({type:'passRedeploy'},'decline optional redeployment','pass');return result;}
    emit({type:'readyForFirstTurn'},'confirm legal deployment and engine first roll-off','setup');return result;
  }
  const ms=groups(own(s,seat)),enemies=on(s).filter(m=>m.owner!==seat);
  const taskIndices=new Map((options.hierarchyTasks??[]).map((t,i)=>[t.unit,i]));
  const orderedGroups=()=>taskIndices.size?ms.slice().sort((a,b)=>
    (taskIndices.get(unit(a[0].id))??Infinity)-(taskIndices.get(unit(b[0].id))??Infinity)):ms;

  if(s.phase===0){
    // Neural Disruption is required after the active player's compulsory
    // Battle-shock tests. The protocol helper checks that exact window and
    // public on-board living opponents in range; never guess a target or
    // use the referee's manual fallback for an unknown Leadership profile.
    const neural=own(s,seat).flatMap(m=>[...P.neuralDisruptionTargets(s,seat,m.id).keys()].map(target=>({id:m.id,target})));
    if(neural.length){
      for(const {id,target} of neural){
        const members=enemies.filter(m=>unit(m.id)===target);
        if(P.battleShockLeadership(s,members)===undefined){
          options.diagnostic?.({action:'useNeuralDisruption',reason:'target Leadership unavailable for automatic Battle-shock'});
          continue;
        }
        emit({type:'useNeuralDisruption',id,target},'required Neural Disruption · engine Battle-shock','decision');
      }
      return result;
    }
    prepareFallback({type:'request'},'complete active phase on engine terms');
    if(P.canSelectChivalricOath(s,seat))for(const deed of ['tyrant','realm','tally'] as const)for(const quality of ['valour','challenge','legacy'] as const)emit({type:'selectChivalricOath',deed,quality},'choose chivalric oath','decision');
    for(const mode of P.nexusImperativeOptions(s,seat)??[])emit({type:'selectSynapticImperative',mode},'choose synaptic imperative','decision');
    for(const vow of P.atonementOptions(s,seat)??[])emit({type:'selectAtonementVow',vow},'choose atonement vow','decision');
    for(const g of ms){
      const m=g[0],test=P.commandBattleShockTest(s,seat,m.id);
      if(test)emit({type:'rollBattleShock',id:m.id},'required engine Battle-shock','decision');
      for(const member of g){
        if(P.canSelectFulgrimMode(s,seat,member.id))for(const mode of ['form','speed','hypnosis'] as const)emit({type:'selectFulgrimMode',id:member.id,mode},'select Fulgrim mode','decision');
        const modes=P.commanderModeOptions(s,seat,member.id);
        if(modes)for(const mode of modes.config.modes){
          emit({type:'selectCommanderMode',id:member.id,mode},'commander mode','decision');
          for(const [target] of modes.targets)emit({type:'selectCommanderMode',id:member.id,mode,target},'commander mode with eligible target','decision');
        }
        const targets=P.huntedUnitOptions(s,seat,member.id);
        if(targets){for(const id of targets.targets.keys())emit({type:'selectHuntedUnit',id:member.id,target:id},'select hunted target','decision');if(targets.optional)emit({type:'selectHuntedUnit',id:member.id},'decline optional hunt','decision');}
      }
    }
    emit({type:'drawSecondaries'},'draw tactical cards through engine','mission');
    const mission=s.missions?.players?.[seat];
    if(mission?.active.includes('burden-of-trust')&&mission.burdenGuards?.turn!==P.cpTurn(s)){
      const guards=s.layout?.objectives.flatMap((o,index)=>{
        if(!o.marker||!ms.length)return [];
        const g=ms.slice().sort((l,r)=>P.distanceToObjective(l[0],o)-P.distanceToObjective(r[0],o))[0];
        return [{objective:index,unit:unit(g[0].id)}];
      })??[];
      emit({type:'assignBurdenGuards',guards},'assign nearest guard to each marker','mission');
    }
  }
  if(s.phase===1){
    // Mandatory drafts first; never skip undone retreat.
    for(const g of ms){
      const a=g[0],fall=P.fallBackFor(s,a.id);
      if(fall&&!fall.moved){
        let n=0;
        for(const moves of retreatRouteSearch(s,g,seat)){
          if(emit.done?.())break;
          if(retreatRouteValid(s,g,fall.mode,moves)&&emit({type:'finishFallBack',unit:unit(a.id),moves},
            'coherent retreat along verified route','movement')&&++n>=6)break;
        }
        return result;
      }
    }
    prepareFallback({type:'request'},'complete active phase on engine terms');
    arrivalCandidates(s,seat,options,emit);
    // One proposal per unit per pass through the board. A trapped monster
    // cannot consume the whole phase budget before other units are examined.
    type MoveQueue={g:Model[];limit:number;advance?:ReturnType<typeof P.advanceFor>;
      goals:ReturnType<typeof movementGoals>;index:number;legal:number;attempts:number};
    const queues:MoveQueue[]=[];
    for(const g of orderedGroups()){
      if(emit.done?.())break;
      const a=g[0],id=unit(a.id),already=g.some(m=>P.movementSpent(m,P.movementPhaseKey(s))>0||m.movedOnTurn===P.cpTurn(s));
      if(already||P.arrivalBlocksMovement(s,id))continue;
      if(g.some(m=>P.inMeleeRange(m,on(s)))){
        const option=P.fallBackOptions(s,seat,a.id);if(!option)continue;
        const modes=new Set<'ordered'|'desperate'>(option.ordered?['ordered','desperate']:['desperate']);
        let geometryChecks=0;
        for(const moves of retreatRouteSearch(s,g,seat)){
          if(emit.done?.()||geometryChecks++>=120)break;
          for(const mode of [...modes])if(retreatRouteValid(s,g,mode,moves)){
            emit({type:'declareFallBack',id:a.id,mode},'declare '+mode+' Fall Back with verified finish route','movement');
            modes.delete(mode);
          }
          if(!modes.size)break;
        }
        continue;
      }
      const advance=P.advanceFor(s,id);
      const limit=Math.min(...g.map(m=>P.movementCharacteristic(s,m,true)))+(typeof advance==='number'?advance:0);
      if(limit>0){
        let goals=movementGoals(s,g,seat,limit,!!options.expanded);
        const task=options.hierarchyTasks?.find(t=>t.unit===id);
        if(task?.target&&Number.isFinite(task.target.x)&&Number.isFinite(task.target.y)){
          // Two ordinary nearby goal entries go first; keep every original
          // family in its prior order afterward. No increased probe cap.
          const target=task.target;
          const approach=goals.map((goal,index)=>({goal,index,gap:distance(goal.point,target)}))
            .sort((a,b)=>a.gap-b.gap||a.index-b.index).slice(0,2);
          const picked=new Set(approach.map(x=>x.index));
          goals=[...approach.map(x=>x.goal),...goals.filter((_g,i)=>!picked.has(i))];
        }
        queues.push({g,limit,advance,goals,index:0,legal:0,attempts:0});
      }
    }
    const perUnit=options.expanded?16:8;
    // The first pass samples every unit's diverse route families. Thereafter
    // each unit receives another attempt in rotation until the shared budget.
    const maxUnitAttempts=options.expanded?96:64;
    let rotation=0;
    while(!emit.done?.()){
      if(rotation++===1&&options.combatIntents){
        const stopped=()=>!!emit.done?.();
        const intents=typeof options.combatIntents==='function'?options.combatIntents(stopped):options.combatIntents;
        for(const q of queues){
          if(stopped())break;
          if(q.legal>=perUnit||q.attempts>=maxUnitAttempts)continue;
          const extra=targetAwareGoals(s,q.g,seat,q.limit,intents.find(x=>x.unit===unit(q.g[0].id)),stopped,q.goals);
          // One extra family in rotation; ordinary goals, pass and the
          // per-unit/engine caps remain the same. No extra probe allowance.
          extra.forEach((e,i)=>q.goals.splice(q.index+i*2,0,e));
        }
      }
      let remaining=false;
      for(const q of queues){
        if(emit.done?.())break;
        if(q.legal>=perUnit||q.attempts>=maxUnitAttempts||q.index>=q.goals.length)continue;
        remaining=true;
        // Skip cheap footprint/coherence failures; at most one engine probe
        // per eligible unit per rotation.
        while(q.index<q.goals.length&&!emit.done?.()){
          const e=q.goals[q.index++],moves=translate(q.g,e.point,e.via);
          if(!broadGeometry(s,q.g,moves,q.limit,true))continue;
          q.attempts++;
          const terrainIssue=ordinaryReformTerrainIssue(s,seat,q.g,moves);
          if(terrainIssue){
            options.diagnostic?.({action:'reformUnit',reason:'Terrain preflight: '+terrainIssue});
            // Preserve the previous failed probe's unit-rotation slot and
            // attempt count; do not front-load this unit's later moves.
            break;
          }
          if(emit({type:'reformUnit',id:q.g[0].id,moves},e.reason,'movement'))q.legal++;
          break;
        }
      }
      if(!remaining)break;
    }
    // Advance is an alternative to known Normal Move proposals, not a
    // prerequisite for finding the first useful movement of another unit.
    for(const q of queues)if(!q.advance&&!emit.done?.())
      emit({type:'rollAdvance',id:q.g[0].id},'declare engine Advance after normal move alternatives','movement');
  }
  if(s.phase===2){
    prepareFallback({type:'request'},'complete active phase on engine terms');
    // New indirect alternatives must not consume the candidate cap before
    // ordinary direct attacks that were already legal in the old ordering.
    const indirectChoices:{action:Action;reason:string}[]=[];
    for(const g of orderedGroups()){
      const id=unit(g[0].id);
      for(const objective of P.cleanseOptions(s,seat,id))emit({type:'beginCleanse',unit:id,objective},'Cleanse for VP','mission');
      for(const area of P.plunderOptions(s,seat,id))emit({type:'beginPlunder',unit:id,area},'Plunder for VP','mission');
      for(const area of P.deathTrapOptions(s,seat,id))emit({type:'beginDeathTrap',unit:id,area},'Death Trap terrain action','mission');
      for(const choice of P.surveilActions(s,seat,id))emit({type:'beginSurveil',unit:id,target:choice.target},'Surveil the Foe action','mission');
      for(const area of P.vanguardOperationOptions(s,seat,id))emit({type:'beginVanguardOperation',unit:id,area},'Vanguard Operation action','mission');
      for(const a of P.objectiveMissionActions(s,seat,id))emit({type:'beginObjectiveMissionAction',unit:id,objective:a.objective},'objective mission action','mission');
      const planned=options.hierarchyTasks?.find(t=>t.unit===id),witness=planned?.rangedWitness;
      if(witness&&!emit.done?.()){
        // A package is not just a target label. Offer its exact printed
        // shooter/weapon/target first, using the shared engine probe and cap.
        // The ordinary enumeration remains available afterward.
        const source=g.find(m=>m.id===witness.attacker),target=enemies.find(m=>m.id===witness.target);
        const weapon=source&&P.boardModelProfile(s,source)?.weapons?.[witness.weapon];
        if(source&&target&&unit(target.id)===planned?.targetUnit&&weapon?.name===witness.weaponName&&weapon.count===witness.weaponCount&&weapon.range!==null&&P.supportsAutomaticShooting(weapon))
          emit({type:'proposeShot',attacker:source.id,target:target.id,weapon:witness.weapon,weaponCount:witness.weaponCount},'hierarchy exact weapon package','attack');
      }
      const taskTarget=planned?.targetUnit;
      if(taskTarget?.startsWith(other(seat)+'-')&&!emit.done?.()){
        // One early exact assigned-target family. Normal enumeration still
        // follows; emit deduplicates repeated commands, same caps apply.
        let accepted=false;
        const prioritized:Emit=(action,reason,kind,publicOnly=false)=>{
          if(accepted||emit.done?.())return false;
          const ok=emit(action,'hierarchy target · '+reason,kind,publicOnly);
          if(ok)accepted=true;
          return ok;
        };
        prioritized.done=()=>accepted||!!emit.done?.();
        attackCandidates(s,seat,g,false,prioritized,false,false,true,undefined,taskTarget);
      }
      attackCandidates(s,seat,g,false,emit,!!options.expanded,false,true,(action,reason)=>indirectChoices.push({action,reason}));
    }
    for(const choice of indirectChoices){if(emit.done?.())break;emit(choice.action,choice.reason,'attack');}
    // Explicit experimental addition AFTER all ordinary direct, indirect and
    // mission alternatives. The existing fallback was already emitted,
    // validated and streamed at the beginning; preserve its normal position
    // in the returned list too, before the possible one extra accepted shot.
    if(options.assignedShootingTargets&&!options.expanded&&s.active===seat&&!s.pending&&!emit.done?.()){
      if(fallback){result.push(fallback);fallback=undefined;}
      let accepted=false;
      const extra:Emit=(action,reason,kind,publicOnly=false)=>{
        if(accepted||emit.done?.())return false;
        const ok=emit(action,'assigned target · '+reason,kind,publicOnly);
        if(ok)accepted=true;
        return ok;
      };
      extra.done=()=>accepted||!!emit.done?.();
      for(const g of ms){
        if(extra.done())break;
        const target=options.assignedShootingTargets[unit(g[0].id)];
        if(typeof target!=='string'||!target.startsWith(other(seat)+'-'))continue;
        // Reuse the original weapon/profile, exact sight and indirect
        // predicates and whole referee probe. A dead or out-of-range
        // strategic target produces no action; ranking remains unchanged.
        attackCandidates(s,seat,g,false,extra,false,false,true,undefined,target);
      }
    }
  }
  if(s.phase===3){
    for(const g of ms){
      const a=g[0],charge=P.chargeFor(s,a.id);
      if(charge&&!charge.moved){
        prepareFallback({type:'finishCharge',id:a.id},'abort unresolved charge when permitted');
        const ids=P.chargeTargetUnits(charge),target=enemies.find(e=>ids.includes(unit(e.id)));
        if(!ids.length){for(const t of P.chargeTargetsAfterRoll(s,seat,g,charge).keys())emit({type:'chooseChargeTargets',id:a.id,targets:[t]},'declare reachable charge target','decision');}
        else if(target){
          const limit=P.chargeLimit(charge);
          const goals=[...g.flatMap(m=>{
            return [0.2,.8,1.5,1.9].flatMap(gap=>{
              const travel=Math.max(0,P.baseDistance(m,target)-gap);
              const dest=towards(m.position!,target.position!,Math.min(limit,travel));
              return [{point:{x:a.position!.x+dest.x-m.position!.x,y:a.position!.y+dest.y-m.position!.y}}];
            });
          }),...movementGoals(s,g,seat,limit,true)];
          for(const e of goals){if(emit.done?.())break;const moves=translate(g,e.point,('via' in e?e.via:undefined) as Point|undefined);
            if((charge.countercharge||chargeEndpointGeometry(s,g,moves,ids))&&broadGeometry(s,g,moves,limit)&&emit({type:'reformUnit',id:a.id,moves},'complete charge inside engagement range','movement')&&result.length>=8)break;}
          if(!result.length&&!emit.done?.()&&!charge.countercharge){
            for(const moves of nonRigidChargeFormations(s,g,ids,limit,()=>!!emit.done?.())){
              if(emit.done?.())break;
              if(emit({type:'reformUnit',id:a.id,moves},'complete charge with independent coherent model positions','movement'))break;
            }
          }
        }
        return completed();
      }
    }
    prepareFallback({type:'request'},'complete active phase on engine terms');
    for(const g of ms){
      const a=g[0],charge=P.chargeFor(s,a.id);
      if(charge)continue;
      for(const id of P.eligibleChargeTargets(s,seat,g,12).keys())emit({type:'rollCharge',id:a.id,targets:[id]},'charge declared against reachable opponent','attack');
    }
  }
  if(s.phase===4){
    const co=P.counteroffensiveOptions(s,seat);
    if(co){emit({type:'resolveCounteroffensive'},'decline optional Counter-offensive','decision');return result;}
    const move=P.currentFightMovement(s);
    if(move){
      prepareFallback({type:'passFightMovement',step:move.step},'finish optional fight movement');
      for(const g of ms){const id=unit(g[0].id);if(!move.eligible.includes(id)||move.moved.includes(id))continue;
        for(const e of movementGoals(s,g,seat,3,!!options.expanded)){
          if(emit.done?.())break;
          const moves=translate(g,e.point,e.via);
          if(broadGeometry(s,g,moves,3)&&emit({type:'reformUnit',id:g[0].id,moves,fightMove:move.step},move.step+' · '+e.reason,'movement'))break;
        }
      }
      return completed();
    }
    const order=P.fightOrder(s),canPass=P.canPassFight(s,seat);
    if(canPass)prepareFallback({type:'passFight'},'pass only when no reachable enemy per engine');
    else if(!order.next)prepareFallback({type:'request'},'complete active phase on engine terms');
    const overrunArcGroups:Model[][]=[];
    for(const choice of order.selectable.filter(e=>e.anchor.owner===seat)){
      const g=ownUnit(s,choice.id);attackCandidates(s,seat,g,true,emit,!!options.expanded);
      if(P.canOverrunFight(s,choice.id,seat)){
        // Do not burn probes on an impossible selection: the engine
        // requires at least one eligible target group for this movement.
        if(!P.pileInTargets(s,g).groups.size)continue;
        if(!canPass&&!result.length)overrunArcGroups.push(g);
        if(!canPass&&!result.length&&mandatoryOverrunApproach(s,g,emit))continue;
        for(const e of movementGoals(s,g,seat,3,true)){
          if(emit.done?.())break;
          const moves=translate(g,e.point,e.via);if(broadGeometry(s,g,moves,3)&&emit({type:'reformUnit',id:g[0].id,moves,fightMove:'overrun'},'reach closest melee target','movement'))break;
        }
      }
    }
    if(!canPass&&!result.length&&!fallback&&!emit.done?.())mandatoryOverrunTerrainArc(s,overrunArcGroups,emit);
    if(canPass)return completed();
    if(order.next)return completed();
    const losses=P.coherenceCasualtyUnits(s).find(g=>g[0].owner===seat);
    if(losses){for(const m of losses)emit({type:'removeCoherenceCasualty',id:m.id},'mandatory coherency loss','decision');return completed();}
  }
  // Request is intentionally last so the basic positional/tactical policy can
  // exhaust useful actions first. Engine enforces remaining mandatory work.
  if(!fallback)emit({type:'request'},'complete active phase on engine terms','pass');
  if(!result.length&&!fallback)options.diagnostic?.({action:'none',reason:'No supported legal candidate for the current public window; stop, never use a manual override'});
  return completed();
}
function completePlacement(s:Snapshot,a:Action):boolean {
  if(a.type==='reformUnit'||a.type==='finishFallBack'){
    const key=unit(a.type==='reformUnit'?a.id:a.unit),g=ownUnit(s,key);
    if(!g.length||!broadGeometry(s,g,a.moves))return false;
  }
  if(a.type==='arriveUnit'){const g=all(s).filter(m=>unit(m.id)===unit(a.id)&&m.wounds>0);return !!g.length&&broadGeometry(s,g,a.placements);}
  return true;
}
export function legalActions(snapshot:Snapshot,seat:Seat,actions:Action[],options:CandidateOptions={}):Action[]{
  let probes=0;
  return actions.filter(action=>{
    if(options.maxEngineProbes!==undefined&&probes>=Math.max(0,options.maxEngineProbes))return false;
    if(!isPracticeAction(action)||action.type==='endMatch'&&!snapshot.finalScoring||mustWait(snapshot,seat,options)||!completePlacement(snapshot,action))return false;
    try{probes++;options.onEngineProbe?.();return options.validate?options.validate(snapshot,seat,action):!!withEvaluationSeed(options.seed??0x43414e44,()=>applyAction(structuredClone(snapshot),[],seat,action,options.layouts??(snapshot.layout?[snapshot.layout]:[]),options.missionPack??snapshot.missions?.pack));}catch{return false;}
  });
}
/** Conservative preflight for known engine-external or unimplemented profiles.
 * Supports the reviewed ground/vehicle/monster fixture family; other factions
 * remain opt-in only after their compulsory hooks are demonstrated. */
export function candidateCoverage(rosters:NonNullable<Snapshot['armies']>,detachments?:Snapshot['rosterDetachments']):{supported:boolean;issues:string[]}{
  const issues:string[]=[];
  for(const seat of both){
    const reg=rosters[seat];
    if(!reg?.length){issues.push('seat '+seat+' has no army');continue;}
    for(const g of reg){
      if(g.models.reduce((sum,m)=>sum+m.count,0)>150)issues.push('unit exceeds placement command bound: '+g.name);
      for(const m of g.models){
      if(P.hasKeyword(m.keywords,'FORTIFICATION','AIRCRAFT'))issues.push('unsupported deployment footprint: '+g.name);
      if(m.count>150)issues.push('unit exceeds placement command bound: '+g.name);
      if(!m.footprint)issues.push('missing measured footprint: '+g.name);
      if(m.weapons?.some(w=>w.range===null?!P.supportsAutomaticMelee(w):!P.supportsAutomaticShooting(w)))issues.push('unsupported automatic weapon profile: '+g.name);
    }
    }
    if(detachments&&(!detachments[seat]?.length))issues.push('no detachment for seat '+seat);
  }
  return {supported:issues.length===0,issues:[...new Set(issues)]};
}
