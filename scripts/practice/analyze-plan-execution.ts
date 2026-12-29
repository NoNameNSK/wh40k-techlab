/** Read-only retrospective of the six disclosed Intent V3 ablation tapes.
 * No policy tuning, closed evaluation, future information in plans or
 * counterfactual commands. Every event is exact-replayed and checked. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash,type Tape,type PracticeEvent} from '../../apps/server/practice/simulator.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {analyzeArmy,buildTurnPlan,type TurnPlan,type UnitAssignment} from '../../apps/server/practice/strategy.ts';

type Mode='baseline'|'model'|'model-search';
type Model=NonNullable<Snapshot['models']>[number];
type Action=Command['action'];
type Participant={mode:Mode;seat:Seat;faction?:string;rosterUnits:number;deployment:Deployment;counts:Record<string,number>;
  actionTypes:Record<string,number>;vpAwards:Record<string,number>;turns:TurnRow[];final?:{primary:number;secondary:number;cp:number;remainingMaterial:number}};
type Deployment={boardUnits:number;neutralDistances:number[];enemyDistances:number[]};
type ObjectiveRow={unit:string;role:string;task:string;objective:number;window:string;priority:number;
  startInRange:boolean;endInRange:boolean;startOwnControl:boolean;endOwnControl:boolean;startEnemyControl:boolean;endEnemyControl:boolean;
  endUnitAliveOnBoard:boolean;progressGap?:number;straightMovePossible:boolean;metProxy:boolean};
type ReplacementRow={objective:number;oldUnit:string;newUnit?:string;newUnitInRange:boolean;recoveredControl:boolean};
type TurnRow={round:number;seat:Seat;firstPlayer:Seat;primary?:string;secondaries:string[];posture:TurnPlan['posture'];
  startVersion:number;endVersion:number;startPlan:TurnPlan;objectiveAssignments:ObjectiveRow[];
  attackDeclarations:number;attackAssignedTargetEligible:number;attackAssignedTargetMatches:number;focusEligible:number;focusTopMatches:number;
  coordinatedEnemyTargets:number;distinctAttackerTargetPairs:number;holderReplacement:ReplacementRow[];
  ownPhaseMovementUnits:number;ownChargeMovementUnits:number;startVp:number;endVpBeforeTransition:number};
type OpenTurn={id:string;start:Snapshot;plan:TurnPlan;startVersion:number;attackDeclarations:number;attackAssignedTargetEligible:number;
  attackAssignedTargetMatches:number;focusEligible:number;focusTopMatches:number;attacks:Map<string,Set<string>>;
  movement:Set<string>;chargeMovement:Set<string>;previous?:{row:TurnRow;end:Snapshot}};
const argv=process.argv.slice(2),opt=(name:string,fallback:string)=>argv.includes('--'+name)?argv[argv.indexOf('--'+name)+1]:fallback;
const dir=opt('source','.practice-artifacts/policy-comparison-intent-v3'),out=opt('out','.practice-artifacts/intent-v3-plan-execution-v1');
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const fileSha=async(p:string)=>sha(await readFile(p));
const seats=[1,2] as const,other=(s:Seat):Seat=>s===1?2:1;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const inc=(d:Record<string,number>,k:string,n=1)=>{d[k]=(d[k]??0)+n;};
const roster=(s:Snapshot,seat:Seat)=>s.armies?.[seat]??[];
const vp=(s:Snapshot,seat:Seat)=>{const x=s.scores?.[seat];return(x?.primary??0)+(x?.secondary??0)+(x?.battleReady??0);};
const board=(s:Snapshot,seat:Seat,id?:string)=>s.models?.filter(m=>m.owner===seat&&m.position&&m.wounds>0&&(!id||m.id.startsWith(id+'-')))??[];
const currentUnit=(s:Snapshot,seat:Seat,id:string)=>board(s,seat,unit(id));
const inRange=(s:Snapshot,seat:Seat,id:string,index:number)=>!!s.layout?.objectives[index]&&currentUnit(s,seat,id).some(m=>P.modelInObjectiveRange(m,s.layout!.objectives[index]));
const ctrl=(s:Snapshot,i:number,c:ReturnType<typeof P.objectiveControlForState>)=>s.objectiveState?.[i]?.override?s.objectiveState[i].override!.controller:c[i]?.controller??null;
function gap(s:Snapshot,seat:Seat,id:string,i:number){
  const objective=s.layout?.objectives[i],ms=currentUnit(s,seat,id);if(!objective||!ms.length)return;
  if(ms.some(m=>P.modelInObjectiveRange(m,objective)))return 0;
  return Math.max(0,Math.min(...ms.map(m=>P.distanceToObjective(m,objective)))-(P.objectiveAreas(objective).length?0:3));
}
function material(s:Snapshot,seat:Seat){return analyzeArmy(s,seat).reduce((sum,u)=>sum+u.value,0);}
function displacement(before:Snapshot,after:Snapshot,seat:Seat){
  const previous=new Map(board(before,seat).map(m=>[m.id,m]));
  return new Set(board(after,seat).filter(m=>{const p=previous.get(m.id)?.position,q=m.position!;
    return p&&Math.hypot(q.x-p.x,q.y-p.y,(q.z??0)-(p.z??0))>1e-5;}).map(m=>unit(m.id)));
}
function snapshotTurn(s:Snapshot){return s.firstPlayer&&!s.preBattle&&!s.finished&&s.phase===0?s.round+':'+s.active:undefined;}
function missionDeclaration(a:Action){return ['designateBeacon','beginCleanse','beginPlunder','beginDeathTrap','beginObjectiveMissionAction','beginVanguardOperation','assignBurdenGuards'].includes(a.type);}
function movementCommand(a:Action){return ['reformUnit','moveUnit','placeModel','positionSelection','finishFallBack','finishProximityMove','scoutMove','arriveUnit'].includes(a.type);}
function attackDesignation(a:Action){
  if(a.type==='proposeShot')return {kind:a.mode==='melee'?'meleeDeclarations':'shotDeclarations',source:unit(a.attacker),targets:[unit(a.target)]};
  if(a.type==='rollMeleeAttacks')return {kind:'meleeDeclarations',source:unit(a.attacker),targets:[unit(a.target)]};
  if(a.type==='rollCharge')return {kind:'chargeDeclarations',source:unit(a.id),targets:[...new Set([a.target,...a.targets??[]].filter((x):x is string=>!!x).map(unit))]};
}
function deployment(s:Snapshot,seat:Seat):Deployment{
  const observed=observePlayer(s,seat),plan=buildTurnPlan(observed,seat),enemy=board(observed,other(seat));
  const units=plan.own.filter(u=>u.living&&u.board);
  const neutral=plan.objectives.filter(o=>o.territory==='forward');
  return {boardUnits:units.length,neutralDistances:units.flatMap(u=>{
    const ds=neutral.map(o=>gap(observed,seat,u.unit,o.objective)).filter((x):x is number=>x!==undefined&&Number.isFinite(x));return ds.length?[Math.min(...ds)]:[];
  }),enemyDistances:units.flatMap(u=>{
    const ds=currentUnit(observed,seat,u.unit).flatMap(m=>enemy.map(t=>P.baseDistance(m,t))).filter(Number.isFinite);
    return ds.length?[Math.min(...ds)]:[];
  })};
}
const ablationSummary=await read(join(dir,'summary.json')),ablationPlan=await read(join(dir,'plan.json'));
if(ablationSummary.finished!==6||ablationSummary.attempted!==6||ablationSummary.planHash!==await fileSha(join(dir,'plan.json'))||
  ablationPlan.candidateId!=='intent-v3'||ablationPlan.modelSha!=='1057809dddc6eafb01476871889b3e305449d782ebfbf5d7a412fae5554e62db'||
  ablationSummary.games.some((g:any)=>!g.finished||!g.replayVerified||g.illegal||!g.runtimeUnchanged))throw Error('not the verified six disclosed intent V3 games');
const sources=[join(dir,'plan.json'),join(dir,'summary.json'),...ablationSummary.games.map((g:any)=>join(dir,g.assignment.id+'.json'))];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async p=>[p,await fileSha(p)])));
for(const g of ablationSummary.games)if(sourceHashes[join(dir,g.assignment.id+'.json')]!==g.artifactSha)throw Error('source game SHA mismatch '+g.assignment.id);
const scenario=await loadPracticeScenario();
const runtimeFiles=['apps/server/practice/strategy.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts',
  'apps/server/practice/scenarios.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts',
  'packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts','scripts/practice/analyze-plan-execution.ts'];
const runtimeHashes=Object.fromEntries(await Promise.all(runtimeFiles.map(async p=>[p,await fileSha(p)])));
for(const p of runtimeFiles.filter(p=>p!=='scripts/practice/analyze-plan-execution.ts'))if(ablationPlan.runtime[p]!==runtimeHashes[p])
  throw Error('analysis runtime differs from ablation runtime '+p);
const plan={version:'intent-v3-plan-execution-v1',purpose:'descriptive disclosed-tape replay only; no tuning/selection/independent admission',
  sourceHashes,runtimeHashes,rulesVersion:scenario.config.rulesVersion,rosterStyle:'balanced',semantics:{
    turnStart:'first observed phase=0 after preBattle is absent for each round/seat; deterministic buildTurnPlan of acting player observation',
    turnEnd:'snapshot immediately before accepted command transitions to next active turn or finishes battle; last own phase4; not a guarantee of next-command scoring',
    objectiveProxy:'start assigned living board unit with objective and task hold/capture/deny/mission. ModelInObjectiveRange and objectiveControlForState. hold/capture/mission requires assigned surviving unit present and own marker control at turn end; deny requires presence and no enemy controller. Tasks with later deadline remain progress proxy, not pass/fail.',
    replacement:'previous own turn ended with assigned holder present and owning marker, next own start old unit unavailable on board. New unit assigned same marker and present+own control at this turn end; not proof that choice intended replacement.',
    straightMovePossible:'initial minimum base edge gap to scoring range <= nominal group M, ignores terrain/coherence/enemy path; descriptive distance only',
    attacks:'actual legal shot declarations by action.mode, rollMeleeAttacks, rollCharge; not hits/kills. Own-turn focus comparison only if assigned target/top focus from starting plan still present. Count distinct friendly sources per declared target, coordinated target >=2 sources; not evidence of synergistic causal effects.',
    movement:'accepted commands with positive actual board displacement, separated phase1 active actor, charge phase3 active actor, other/reactive; unique units per own turn. Does not imply efficient routing or final legality from one draft.',
    mission:'recognized starting/designation/guard commands only, no award inferred; actual event.vp credited to player, independently category/source; may settle in opponent transition.',
    cp:'gross observed decreases and increases in CP by seat across events; simultaneous spend+gain may net out, not exact cost or causality',
    material:'observed wound changes and proportional surviving unit point estimate; downward/upward delta separately, not attributed to actor, can include self-effects or resurrection; unit-loss crossings counted only when unit present in both snapshots',
    deployment:'first battle phase0 observation after pre-battle incl Scouts/redeploy; per living board unit minimum base gap to nearest forward marker scoring range and nearest visible enemy base, no safety/path claim',
    limitations:'six disclosed matches, two seeds, same lineup/map, role snapshots from the heuristic assessed retrospectively (not recorded model intent). Same parent/twin games not statistically independent; no causal attribution.'}};
await mkdir(out,{recursive:true});await writeFile(join(out,'plan.json'),canonicalJson(plan)+'\n',{flag:'wx'});
const perGame:Array<{id:string;seed:number;layout:string;commands:number;turnEndGeometryMismatches:number;participants:Record<Seat,Participant>}>=[];
for(const game of ablationSummary.games){
  const raw=await read(join(dir,game.assignment.id+'.json')),tape:Tape=raw.tape,sim=new PracticeSimulator(scenario.config,tape.initial);
  const p=Object.fromEntries(seats.map(seat=>[seat,{mode:game.assignment.seats[seat],seat,rosterUnits:0,
    deployment:{boardUnits:0,neutralDistances:[],enemyDistances:[]},counts:{},actionTypes:{},vpAwards:{},turns:[]}])) as Record<Seat,Participant>;
  let open:OpenTurn|undefined,initialized=false,turnEndGeometryMismatches=0;
  const previous:Partial<Record<Seat,{row:TurnRow;end:Snapshot}>>={};
  const seen=new Set<string>();
  function start(s:Snapshot,version:number){
    const id=snapshotTurn(s);if(!id||seen.has(id))return;
    if(open)throw Error('prior turn not closed before '+id);
    if(!initialized){
      initialized=true;
      for(const seat of seats){p[seat].deployment=deployment(s,seat);p[seat].faction=s.armyFactions?.[seat];p[seat].rosterUnits=roster(s,seat).length;}
    }
    const observed=observePlayer(s,s.active),turnPlan=buildTurnPlan(observed,s.active);
    seen.add(id);open={id,start:observed,plan:turnPlan,startVersion:version,attackDeclarations:0,
      attackAssignedTargetEligible:0,attackAssignedTargetMatches:0,focusEligible:0,focusTopMatches:0,attacks:new Map(),
      movement:new Set(),chargeMovement:new Set(),previous:previous[s.active]};
  }
  function finish(end:Snapshot,version:number){
    if(!open)return;
    const seat=open.plan.seat,observed=observePlayer(end,seat),start=open.start;
    if(end.active!==seat||end.round!==open.plan.round||end.phase!==4)throw Error('missing last own phase4 snapshot '+open.id);
    const beforeControl=P.objectiveControlForState(start),endControl=P.objectiveControlForState(observed);
    const objectiveAssignments:ObjectiveRow[]=open.plan.assignments.filter(a=>a.objective!==undefined&&['hold','capture','deny','mission'].includes(a.task)&&board(start,seat,a.unit).length>0).map(a=>{
      const i=a.objective!,startInRange=inRange(start,seat,a.unit,i),endInRange=inRange(observed,seat,a.unit,i);
      const startOwnControl=ctrl(start,i,beforeControl)===seat,endOwnControl=ctrl(observed,i,endControl)===seat;
      const startEnemyControl=ctrl(start,i,beforeControl)===other(seat),endEnemyControl=ctrl(observed,i,endControl)===other(seat);
      const startGap=gap(start,seat,a.unit,i),endGap=gap(observed,seat,a.unit,i);
      return {unit:a.unit,role:a.role,task:a.task,objective:i,window:a.deadline.window,priority:a.priority,
        startInRange,endInRange,startOwnControl,endOwnControl,startEnemyControl,endEnemyControl,endUnitAliveOnBoard:board(observed,seat,a.unit).length>0,
        ...(startGap!==undefined&&endGap!==undefined?{progressGap:startGap-endGap}:{}),
        straightMovePossible:startGap!==undefined&&startGap<=(open!.plan.own.find(u=>u.unit===a.unit)?.movement??0)+1e-7,
        metProxy:endInRange&&(a.task==='deny'?!endEnemyControl:endOwnControl)};
    });
    const holderReplacement:ReplacementRow[]=[];
    if(open.previous)for(const old of open.previous.row.objectiveAssignments.filter(a=>a.endInRange&&a.endOwnControl)){
      if(board(start,seat,old.unit).length)continue;
      const newAssignment=objectiveAssignments.find(a=>a.objective===old.objective&&a.unit!==old.unit);
      holderReplacement.push({objective:old.objective,oldUnit:old.unit,newUnit:newAssignment?.unit,
        newUnitInRange:!!newAssignment?.endInRange,recoveredControl:!!newAssignment?.endInRange&&!!newAssignment?.endOwnControl});
    }
    const row:TurnRow={round:open.plan.round,seat,firstPlayer:start.firstPlayer!,primary:open.plan.primary,secondaries:open.plan.secondaries,posture:open.plan.posture,
      startVersion:open.startVersion,endVersion:version,startPlan:open.plan,objectiveAssignments,attackDeclarations:open.attackDeclarations,
      attackAssignedTargetEligible:open.attackAssignedTargetEligible,attackAssignedTargetMatches:open.attackAssignedTargetMatches,
      focusEligible:open.focusEligible,focusTopMatches:open.focusTopMatches,
      coordinatedEnemyTargets:[...open.attacks.values()].filter(s=>s.size>=2).length,
      distinctAttackerTargetPairs:[...open.attacks.values()].reduce((n,s)=>n+s.size,0),holderReplacement,
      ownPhaseMovementUnits:open.movement.size,ownChargeMovementUnits:open.chargeMovement.size,
      startVp:vp(start,seat),endVpBeforeTransition:vp(observed,seat)};
    p[seat].turns.push(row);previous[seat]={row,end:observed};open=undefined;
  }
  function metrics(e:PracticeEvent){
    const {before,after,actor,action}=e;
    if(initialized&&!before.finished){
      inc(p[actor].actionTypes,action.type);inc(p[actor].counts,'battleCommands');
      const ownTurn=before.active===actor&&open?.plan.seat===actor;
      const moves=displacement(before,after,actor);
      if(movementCommand(action)&&moves.size){
        if(before.phase===1&&ownTurn){inc(p[actor].counts,'ownMovementDisplacementCommands');moves.forEach(id=>open!.movement.add(id));}
        else if(before.phase===3&&ownTurn){inc(p[actor].counts,'ownChargeDisplacementCommands');moves.forEach(id=>open!.chargeMovement.add(id));}
        else inc(p[actor].counts,'otherDisplacementCommands');
      }
      if(action.type==='rollAdvance')inc(p[actor].counts,'advanceRolls');
      if(action.type==='declareFallBack')inc(p[actor].counts,'declaredFallbackMoves');
      if(action.type==='request')inc(p[actor].counts,'phaseEndRequests');
      if(missionDeclaration(action))inc(p[actor].counts,'missionDeclarations');
      if(action.type==='useRosterStratagem'||/^use.*Stratagem$/.test(action.type))inc(p[actor].counts,'explicitStratagemCommands');
      if(/^reroll/i.test(action.type)||action.type==='resolveAttackRoll'&&typeof action.choice==='object'&&('commandReroll' in action.choice||'rerollIndex' in action.choice||'rerollIndices' in action.choice||'hazardReroll' in action.choice))inc(p[actor].counts,'explicitRerollCommands');
      const attack=attackDesignation(action);
      if(attack){
        inc(p[actor].counts,attack.kind);
        if(ownTurn&&attack.targets.length){
          open!.attackDeclarations++;
          const assignment=open!.plan.assignments.find(a=>a.unit===attack.source),target=assignment?.targetUnit;
          if(target&&board(before,other(actor),target).length){open!.attackAssignedTargetEligible++;if(attack.targets.includes(target))open!.attackAssignedTargetMatches++;}
          const focus=open!.plan.focusTargets[0];
          if(focus&&board(before,other(actor),focus).length){open!.focusEligible++;if(attack.targets.includes(focus))open!.focusTopMatches++;}
          for(const tgt of attack.targets){const set=open!.attacks.get(tgt)??new Set<string>();set.add(attack.source);open!.attacks.set(tgt,set);}
        }
      }
      for(const seat of seats){
        const cpDelta=(after.scores?.[seat]?.cp??0)-(before.scores?.[seat]?.cp??0);
        if(cpDelta<0)inc(p[seat].counts,'observedCPDecreases',-cpDelta);
        if(cpDelta>0)inc(p[seat].counts,'observedCPIncreases',cpDelta);
        const beforeModels=new Map((before.models??[]).filter(m=>m.owner===seat).map(m=>[m.id,m.wounds]));
        for(const m of after.models??[])if(m.owner===seat){
          const old=beforeModels.get(m.id);
          if(old===undefined){if(m.wounds>0)inc(p[seat].counts,'spawnedWounds',m.wounds);continue;}
          if(old>m.wounds)inc(p[seat].counts,'woundsLostGross',old-m.wounds);
          if(old<m.wounds)inc(p[seat].counts,'woundsRestoredGross',m.wounds-old);
        }
        const bm=analyzeArmy(before,seat),am=analyzeArmy(after,seat);
        for(const a of am){const b=bm.find(x=>x.unit===a.unit);if(!b)continue;
          if(b.living>0&&a.living===0)inc(p[seat].counts,'observedUnitEliminations');
          if(b.living===0&&a.living>0)inc(p[seat].counts,'observedUnitReturns');
          const change=a.value-b.value;
          if(change<0)inc(p[seat].counts,'materialLostGross',-change);
          if(change>0)inc(p[seat].counts,'materialRestoredGross',change);
        }
      }
    }
    for(const award of e.vp??[]){
      inc(p[award.player].vpAwards,award.category+':'+(award.source??'unspecified'),award.delta);
      inc(p[award.player].counts,award.category==='primary'?'primaryVPAward':'secondaryVPAward',award.delta);
    }
  }
  start(sim.snapshot(),sim.version);
  for(const [i,entry] of tape.entries.entries()){
    const event=await sim.dispatch(entry.actor,entry.action,{exactRandom:entry.random,human:true});
    if(contentHash(event.after)!==entry.digest||canonicalJson(event.vp)!==canonicalJson(entry.vp))throw Error('exact replay diverged '+game.assignment.id+':'+i);
    // Observe initial phase0 before action; first setup completion may
    // create phase0 only in after, handled after the event.
    start(event.before,event.version-1);metrics(event);
    if(open&&(event.after.active!==open.plan.seat||event.after.round!==open.plan.round||event.after.finished)){
      const geometry=(s:Snapshot)=>canonicalJson((s.models??[]).map(m=>({id:m.id,owner:m.owner,position:m.position,wounds:m.wounds,oc:m.oc,battleShocked:m.battleShocked})));
      if(geometry(event.before)!==geometry(event.after))turnEndGeometryMismatches++;
      finish(event.before,event.version-1);
    }
    start(event.after,event.version);
  }
  if(open||seen.size!==10||p[1].turns.length!==5||p[2].turns.length!==5)throw Error('turn capture incomplete '+game.assignment.id+' seen='+seen.size);
  const end=sim.snapshot();if(!end.finished||contentHash(end)!==game.digest)throw Error('final replay mismatch '+game.assignment.id);
  for(const seat of seats){p[seat].final={primary:end.scores?.[seat]?.primary??0,secondary:end.scores?.[seat]?.secondary??0,
    cp:end.scores?.[seat]?.cp??0,remainingMaterial:material(end,seat)};}
  const row={id:game.assignment.id,seed:game.assignment.seed,layout:game.layout,commands:tape.entries.length,turnEndGeometryMismatches,participants:p};
  perGame.push(row);await writeFile(join(out,game.assignment.id+'.json'),canonicalJson(row)+'\n',{flag:'wx'});
  console.log(JSON.stringify({game:row.id,commands:row.commands,turns:p[1].turns.length+p[2].turns.length,turnEndGeometryMismatches}));
}
const avg=(ns:number[])=>ns.length?ns.reduce((a,b)=>a+b,0)/ns.length:null;
function summarize(list:Participant[]){
  const counts:Record<string,number>={},vpAwards:Record<string,number>={},types:Record<string,number>={};
  for(const p of list){for(const [k,v] of Object.entries(p.counts))inc(counts,k,v);for(const [k,v] of Object.entries(p.vpAwards))inc(vpAwards,k,v);for(const [k,v] of Object.entries(p.actionTypes))inc(types,k,v);}
  const turns=list.flatMap(p=>p.turns),objectives=turns.flatMap(t=>t.objectiveAssignments),replacements=turns.flatMap(t=>t.holderReplacement);
  const taskSummary=(a:ObjectiveRow[])=>({assignments:a.length,startPresent:a.filter(x=>x.startInRange).length,endPresent:a.filter(x=>x.endInRange).length,
    endControl:a.filter(x=>x.endOwnControl).length,metProxy:a.filter(x=>x.metProxy).length,
    endAliveOnBoard:a.filter(x=>x.endUnitAliveOnBoard).length,straightMovePossible:a.filter(x=>x.straightMovePossible).length,
    gapMeasured:a.filter(x=>x.progressGap!==undefined).length,meanGapProgress:avg(a.flatMap(x=>x.progressGap===undefined?[]:[x.progressGap]))});
  const startMissing=objectives.filter(o=>!o.startInRange),holdingStart=objectives.filter(o=>o.task==='hold'&&o.startInRange&&o.startOwnControl);
  return {participants:list.length,turns:turns.length,boardUnitsAtDeployment:list.reduce((n,p)=>n+p.deployment.boardUnits,0),
    deploymentNeutral:{n:list.flatMap(p=>p.deployment.neutralDistances).length,meanGap:avg(list.flatMap(p=>p.deployment.neutralDistances))},
    deploymentEnemy:{n:list.flatMap(p=>p.deployment.enemyDistances).length,meanBaseGap:avg(list.flatMap(p=>p.deployment.enemyDistances))},
    counts,vpAwards,actionTypes:types,objective:taskSummary(objectives),
    byTask:Object.fromEntries(['hold','capture','deny','mission'].map(task=>[task,taskSummary(objectives.filter(o=>o.task===task))])),
    byWindow:Object.fromEntries(['turn-end','next-command','battle-end'].map(w=>[w,taskSummary(objectives.filter(o=>o.window===w))])),
    newArrival:{eligible:startMissing.length,present:startMissing.filter(x=>x.endInRange).length,controlAndPresent:startMissing.filter(x=>x.endOwnControl&&x.endInRange).length},
    holdRetention:{eligible:holdingStart.length,retained:holdingStart.filter(x=>x.endInRange&&x.endOwnControl).length,teamControl:holdingStart.filter(x=>x.endOwnControl).length},
    replacements:{opportunities:replacements.length,newAssigned:replacements.filter(x=>!!x.newUnit).length,newPresent:replacements.filter(x=>x.newUnitInRange).length,recovered:replacements.filter(x=>x.recoveredControl).length},
    ownPhaseMovementUnitTurns:turns.reduce((n,t)=>n+t.ownPhaseMovementUnits,0),ownChargeMovementUnitTurns:turns.reduce((n,t)=>n+t.ownChargeMovementUnits,0),
    attackDeclarationsOwnTurn:turns.reduce((n,t)=>n+t.attackDeclarations,0),
    assignedTargetEligible:turns.reduce((n,t)=>n+t.attackAssignedTargetEligible,0),assignedTargetMatches:turns.reduce((n,t)=>n+t.attackAssignedTargetMatches,0),
    focusEligible:turns.reduce((n,t)=>n+t.focusEligible,0),focusTopMatches:turns.reduce((n,t)=>n+t.focusTopMatches,0),
    coordinatedEnemyTargetTurns:turns.reduce((n,t)=>n+t.coordinatedEnemyTargets,0),distinctAttackerTargetPairs:turns.reduce((n,t)=>n+t.distinctAttackerTargetPairs,0),
    totalVP:list.reduce((n,p)=>n+(p.final?.primary??0)+(p.final?.secondary??0),0),
    meanRemainingMaterial:avg(list.flatMap(p=>p.final?[p.final.remainingMaterial]:[]))};
}
const participants=perGame.flatMap(g=>seats.map(s=>g.participants[s]));
const modes=['baseline','model','model-search'] as const;
const summary={version:plan.version,meaning:plan.purpose,planSha256:await fileSha(join(out,'plan.json')),
  games:perGame.map(g=>({id:g.id,seed:g.seed,commands:g.commands,turnEndGeometryMismatches:g.turnEndGeometryMismatches})),
  exactReplayCommands:perGame.reduce((n,g)=>n+g.commands,0),
  modes:Object.fromEntries(modes.map(mode=>[mode,summarize(participants.filter(p=>p.mode===mode))])),
  byModeSeat:Object.fromEntries(modes.flatMap(mode=>seats.map(seat=>[mode+'-seat'+seat,summarize(participants.filter(p=>p.mode===mode&&p.seat===seat))])))};
for(const [path,hash] of Object.entries({...sourceHashes,...runtimeHashes}))if(await fileSha(path)!==hash)throw Error('analysis source changed '+path);
await writeFile(join(out,'summary.json'),canonicalJson(summary)+'\n',{flag:'wx'});
await writeFile(join(out,'summary.json.sha256'),(await fileSha(join(out,'summary.json')))+'\n',{flag:'wx'});
console.log(JSON.stringify({games:summary.games.length,commands:summary.exactReplayCommands,sha:await fileSha(join(out,'summary.json'))}));
