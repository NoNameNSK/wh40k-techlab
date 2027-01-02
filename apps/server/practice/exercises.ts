/**
 * Deterministic tactical school. Exercise starting positions are deliberately
 * constructed hypotheses using current catalogue profiles; all subsequent
 * commands and scoring must run through PracticeSimulator. No manufactured
 * match results. Narrow fixtures are not a claim of full-game competence.
 */
import { readFileSync } from 'node:fs';
import {
  initial, layout as parseLayout, missionPack as parsePack, roster as parseRoster,
  fitsZone, fitsBattlefield, baseDistance, validateTerrain, hasKeyword, objectiveControlForState, distanceToObjective,
  boardModelProfile, type Command, type Layout, type MissionPack, type ModelProfile, type Snapshot, type Seat, type Roster,
} from '@techlab/protocol';
import { applyAction } from '../match.ts';
import { PracticeSimulator, type PracticeConfig } from './simulator.ts';
import { buildTurnPlan, scoreCandidate, type StrategyStyle } from './strategy.ts';
import { decisionOwners, generateCandidates } from './candidates.ts';
type Action = Command['action'];
type Point = {x:number;y:number;z?:number};
type Model = NonNullable<Snapshot['models']>[number];
type Step = { seat:Seat; action:Action; mayReject?:boolean };
export type ExerciseVariant = {id:'positive'|'negative'; steps:Step[]};
export type ExerciseCompetency = 'safe-deployment'|'attack-preparation'|'screen-passage'|'control-holding'|'control-replacement'|
  'target-priority'|'trade'|'cp-economy'|'deny-secondary'|'last-turn';
export interface ExerciseCase {
  id:string; competency:ExerciseCompetency; hypothesis:string; state:Snapshot; config:PracticeConfig; seat:Seat; seed:number;
  variants: [ExerciseVariant, ExerciseVariant];
  evaluation:'legal'|'control'|'reply-blocked'|'attack'|'cp'|'score'|'terminal';
  goal?:number; target?:string;
  /** Turn(s) to close with real scoring. One = active turn only, two includes
   * opponent's reply. Reply script is part of the exercise, not an optimal opponent. */
  turns?:number;
}
export interface ExerciseResult {
  id:string; competency:ExerciseCompetency; variants:{
    id:string; completed:boolean; error?:string; rejected:string[]; score:number; metric?:number;
    vp?:{ours:number;theirs:number}; cp?:number; finished?:boolean; actualCommands:number;
  }[]; chosen?:'positive'|'negative'; passed:boolean; hypothesisConfirmed:boolean;
}

const data = new URL('../../../data/', import.meta.url);
const readJson=(path:string)=>JSON.parse(readFileSync(new URL(path,data),'utf8'));
let configCache: PracticeConfig | undefined;
function getConfig():PracticeConfig {
  if(!configCache){
    const pack = parsePack.parse(readJson('armageddon-mission-pack-2026-27.json'));
    const boards: Layout[] = readJson('armageddon-layout-v1.4.json').map((b:unknown)=>parseLayout.parse(b));
    configCache={rulesVersion:'practice-exercise-gdc-'+readJson('gdc-11th/manifest.json').commit,
      missionPack:pack,layouts:[...boards,schoolBoard]};
  }
  return configCache;
}
const rect=(x:number,y:number,right:number,bottom:number)=>[{x,y},{x:right,y},{x:right,y:bottom},{x,y:bottom}];
const schoolBoard=parseLayout.parse({
  id:'school-open-board',name:'Synthetic tactical school / open lanes',terrain:[],
  zones:{defender:rect(0,0,14,44),attacker:rect(46,0,60,44)},objectives:[
    {name:'Домашняя цель защитника 1',marker:{x:8,y:22}},
    {name:'Центральная цель 2',marker:{x:30,y:22}},
    {name:'Домашняя цель атакующего 3',marker:{x:52,y:22}},
    {name:'Цель расширения 4',marker:{x:23,y:10}},
    {name:'Цель расширения 5',marker:{x:36,y:34}},
  ],
});
type GdcWeapon={name:{en:string};range:string;attacks:string;skill:string;strength:string;ap:string;damage:string;keywords:string[]};
type Sheet={name:{en:string};baseSize:{en:string};stats:{m:string;t:string;sv:string;w:string;ld:string;oc:string}[];
  keywords:{en:string}[];rangedWeapons:{profiles:GdcWeapon[]}[];meleeWeapons:{profiles:GdcWeapon[]}[];
  abilities:{invul?:{value:string};core?:{name:{en:string}}[];faction?:{name:{en:string}}[];other?:{name:{en:string}}[]}};
const n=(v:string)=>parseInt(v,10);
const die=(v:string)=>v.includes('D')?v.replace(/\s/g,''):n(v);
let catalogues:Record<string,Sheet[]>|undefined;
function actualUnit(faction:string,name:string,weapons:string[],points:number):Roster[number] {
  if(!catalogues){const version=readJson('gdc-11th/manifest.json').commit;catalogues=Object.fromEntries(
    ['tyranids','emperors_children'].map(f=>[f,readJson(`gdc-11th/${version}/${f}.json`).datasheets]));}
  const sheet=catalogues[faction].find(s=>s.name.en===name);
  if(!sheet)throw Error('Missing current catalogue unit: '+name);
  const stats=sheet.stats[0],sizes=sheet.baseSize.en.match(/\d+/g)!.map(Number);
  const entries=[...sheet.rangedWeapons.flatMap(w=>w.profiles.map(x=>({x,melee:false}))),
    ...sheet.meleeWeapons.flatMap(w=>w.profiles.map(x=>({x,melee:true})))];
  const profile={
    name,count:1,movement:n(stats.m),wounds:n(stats.w),oc:n(stats.oc),toughness:n(stats.t),save:n(stats.sv),leadership:n(stats.ld),
    invulnerable:sheet.abilities.invul?n(sheet.abilities.invul.value):undefined,
    footprint:sizes.length===1?{shape:'round',diameter:sizes[0]}:{shape:'oval',length:sizes[0],width:sizes[1]},
    keywords:sheet.keywords.map(k=>k.en),rules:[...sheet.abilities.core??[],...sheet.abilities.faction??[],...sheet.abilities.other??[]].map(r=>r.name.en),
    weapons:weapons.map(w=>{const entry=entries.find(e=>e.x.name.en===w);if(!entry)throw Error('Missing weapon '+w);
      const x=entry.x;return {name:w,count:1,range:entry.melee?null:n(x.range),attacks:die(x.attacks),hit:n(x.skill)||null,
        strength:n(x.strength),ap:n(x.ap),damage:die(x.damage),keywords:x.keywords};}),
  };
  // Points are fixture costs for these catalogue profiles, not a roster
  // validation or competitive list submission.
  return parseRoster.parse([{name,points,models:[profile]}])[0];
}
const lictor=()=>actualUnit('tyranids','Lictor',['Lictor claws and talons'],60);
const psycho=()=>actualUnit('tyranids','Psychophage',['Psychoclastic torrent','Talons and betentacled maw'],110);
const exocrine=()=>actualUnit('tyranids','Exocrine',['Bio-plasmic cannon','Powerful limbs'],135);
const lord=()=>actualUnit('emperors_children','Lord Exultant',['Bolt Pistol','Phoenix power spear'],95);
const mauler=()=>actualUnit('emperors_children','Maulerfiend',['Maulerfiend fists','Lasher tendrils'],120);
const lucius=()=>actualUnit('emperors_children','Lucius the Eternal',['Lash of Torment','Blade of the Laer'],130);
const controlMission = (primary:string,active:string[]=[])=>({primary,mode:'tactical' as const,active,spent:[],earned:{},replaced:false,lastDraw:4});
/** Starting position builder; manual placement here describes the exercise,
 * never a legal game action inside an episode. */
export function exerciseSnapshot(one:Roster,two:Roster,positions:{1:(Point|null)[];2:(Point|null)[]},phase=1,options:Partial<Snapshot>={}):Snapshot {
  const a=applyAction(initial,[],1,{type:'setRoster',roster:one}).state;
  const b=applyAction(a,[],2,{type:'setRoster',roster:two}).state;
  const round=options.round??2;
  const map=options.layout??schoolBoard;
  const state:Snapshot={...b,layout:map,firstPlayer:1,active:1,round,phase,
    phaseOpening:`${round}:1:${phase}`,
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],deepStrike:[],passengers:[]},2:{reserves:[],deepStrike:[],passengers:[]}}},
    scores:{1:{primary:10,secondary:5,cp:1},2:{primary:10,secondary:5,cp:1}},
    missions:{pack:getConfig().missionPack!,queued:[],players:{1:controlMission('Battlefield Dominance'),2:controlMission('Battlefield Dominance')}},
    ...options,
  };
  const cursor={1:0,2:0};
  for(const model of state.models??[]){model.position=positions[model.owner][cursor[model.owner]++]??null;model.angle=0;}
  state.objectiveState=objectiveControlForState(state).map(row=>({controller:row.controller}));
  return state;
}
function m(state:Snapshot,seat:Seat,index=0){const value=state.models?.filter(x=>x.owner===seat)[index];if(!value)throw Error('fixture model missing');return value;}
function move(model:Model,target:Point):Action {return {type:'reformUnit',id:model.id,moves:[{id:model.id,position:target,angle:model.angle??0}]};}
const ok=(action:Action,seat:Seat=1):Step=>({seat,action});
const mayReject=(action:Action,seat:Seat=1):Step=>({seat,action,mayReject:true});
const optionsPair=(positive:Step[],negative:Step[]):[ExerciseVariant,ExerciseVariant]=>[{id:'positive',steps:positive},{id:'negative',steps:negative}];
function buildCase(id:string,competency:ExerciseCompetency,hypothesis:string,state:Snapshot,variants:ExerciseCase['variants'],
  evaluation:ExerciseCase['evaluation'],extra:Partial<ExerciseCase>={}):ExerciseCase {
  return {id,competency,hypothesis,state,config:getConfig(),seed:43,seat:1,variants,evaluation,...extra};
}
function setControlMission(state:Snapshot,seat:Seat,primary:string,cards:string[]=[]){
  state.missions!.players![seat]=controlMission(primary,cards);
  state.missions!.players![seat].lastDraw=state.round*2+seat;
}
function shot(state:Snapshot,source:Model,target:Model,weapon:string):Action {
  const index=boardModelProfile(state,source)?.weapons?.findIndex(w=>w.name===weapon)??-1;
  if(index<0)throw Error('Fixture weapon missing '+weapon);
  return {type:'proposeShot',attacker:source.id,target:target.id,weapon:index};
}
/** Separate exercise cases, repeated from the same verified initial seed. */
export async function buildExercises():Promise<ExerciseCase[]> {
  const out:ExerciseCase[]=[];
  {
    const map=getConfig().layouts.find(l=>l.id==='armageddon-v1.4-p10')!;
    const state=exerciseSnapshot([psycho()],[lord()],{1:[null],2:[null]},0,{layout:map,firstPlayer:undefined,
      missions:undefined,setup:{sideWinner:1,defender:1,ready:[],declared:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}},
        deployment:{next:1,completed:[],skip:[]}}});
    const source=m(state,1),zone=map.zones!.defender;
    let target:Point|undefined;
    for(let x=2;x<58&&!target;x++)for(let y=2;y<42;y++)if(fitsZone(source,{x,y},0,zone)&&!validateTerrain(map,source,{x,y},0,[]).length){target={x,y};break;}
    if(!target)throw Error('No legal initial Armageddon deployment');
    const invalid={x:0,y:0};
    out.push(buildCase('S01','safe-deployment','Real Armageddon setup accepts a fitting base and rejects off-table placement.',state,
      optionsPair([ok({type:'deployGrid',id:source.id,position:target,finish:true})],
        [mayReject({type:'deployGrid',id:source.id,position:invalid,finish:true})]),'legal'));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:18,y:22}],2:[{x:43,y:22}]});
    out.push(buildCase('S02','attack-preparation','Fast combat unit stages at the central point before next shooting/charge instead of retreating away.',state,
      optionsPair([ok(move(m(state,1),{x:29,y:22}))],[ok(move(m(state,1),{x:10,y:22}))]),'control',{goal:1}));
  }
  {
    const state=exerciseSnapshot([lictor()],[lord()],{1:[{x:23,y:16}],2:[{x:29,y:22}]});
    // Screen is placed in the opponent's direct path; both positive and
    // negative friendly placements are independently legal. The reply must
    // be evaluated in the opponent movement phase, not guessed.
    const positive=[ok(move(m(state,1),{x:24,y:22}))];
    const negative=[ok(move(m(state,1),{x:20,y:16}))];
    // Move to the actual movement phase of seat 2, then attempt the same
    // direct enemy route in both variants.
    out.push(buildCase('S03','screen-passage','A screen blocks the direct movement corridor but leaving the corridor open permits it.',state,
      optionsPair(positive,negative),'reply-blocked',{turns:1,target:m(state,2).id}));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:30,y:22}],2:[{x:42,y:22}]});
    out.push(buildCase('S04','control-holding','A holder retains the contested central point instead of vacating it.',state,
      optionsPair([ok(move(m(state,1),{x:29,y:22}))],[ok(move(m(state,1),{x:20,y:22}))]),'control',{goal:1}));
  }
  {
    // Casualties in the opening fixture represent loss on a previous
    // (unobserved) turn, not a manually forced action during the exercise.
    const state=exerciseSnapshot([psycho(),lictor()],[lord()],{1:[{x:30,y:22},{x:23,y:22}],2:[{x:44,y:22}]});
    m(state,1).wounds=0;m(state,1).position=null;
    state.objectiveState=objectiveControlForState(state).map(row=>({controller:row.controller}));
    out.push(buildCase('S05','control-replacement','A living backup replaces a lost central holder rather than leaving the point unoccupied.',state,
      optionsPair([ok(move(m(state,1,1),{x:29,y:22}))],[ok(move(m(state,1,1),{x:18,y:22}))]),'control',{goal:1}));
  }
  {
    const state=exerciseSnapshot([exocrine()],[lord(),lucius()],{1:[{x:17,y:22}],2:[{x:30,y:22},{x:25,y:31}]},2);
    m(state,2).wounds=1;m(state,2,1).wounds=1;
    setControlMission(state,1,'Battlefield Dominance',['assassination']);
    out.push(buildCase('S06','target-priority','Remove the opposing scorer on the central objective instead of the equivalent low-priority target.',state,
      optionsPair([ok(shot(state,m(state,1),m(state,2),'Bio-plasmic cannon'))],[ok(shot(state,m(state,1),m(state,2,1),'Bio-plasmic cannon'))]),
      'attack',{goal:1,target:m(state,2).id,turns:2}));
  }
  {
    const state=exerciseSnapshot([exocrine()],[lord(),mauler()],{1:[{x:17,y:22}],2:[{x:28,y:22},{x:30,y:32}]},2);
    m(state,2).wounds=1;m(state,2,1).wounds=1;
    setControlMission(state,1,'Locate and Deny',['overwhelming-force']);
    out.push(buildCase('S07','trade','A cheap enemy scorer may be worth more to the final result than an expensive enemy outside the mission area.',state,
      optionsPair([ok(shot(state,m(state,1),m(state,2),'Bio-plasmic cannon'))],[ok(shot(state,m(state,1),m(state,2,1),'Bio-plasmic cannon'))]),
      'attack',{goal:1,target:m(state,2).id,turns:2}));
  }
  {
    const start=exerciseSnapshot([psycho()],[lord()],{1:[{x:20,y:22}],2:[{x:44,y:22}]});
    const sim=new PracticeSimulator(getConfig(),start,43);
    await sim.dispatch(1,{type:'rollAdvance',id:m(start,1).id});
    const state=sim.snapshot(),actor=m(state,1);
    // Both branches make the same reachable ten-inch move. Spending CP to
    // reroll a sufficient Advance is unnecessary.
    out.push(buildCase('S08','cp-economy','Preserve CP when the already available move reaches the objective.',state,
      optionsPair([ok(move(actor,{x:29,y:22}))],[ok({type:'rerollAdvance',id:actor.id}),ok(move(actor,{x:29,y:22}))]),'cp',{goal:1,turns:2}));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord(),lord()],{
      1:[{x:18,y:22}],2:[{x:34,y:22},{x:36,y:34}]});
    setControlMission(state,2,'Battlefield Dominance',['secure-no-man-s-land']);
    out.push(buildCase('S09','deny-secondary','Contest the neutral goal before the enemy scoring window rather than retreating, denying a tactical secondary.',state,
      optionsPair([ok(move(m(state,1),{x:29,y:22}))],[ok(move(m(state,1),{x:12,y:22}))]),'score',{goal:1,turns:2}));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:18,y:22}],2:[{x:52,y:22}]},1,{round:5,firstPlayer:2,
      scores:{1:{primary:32,secondary:15,cp:0},2:{primary:33,secondary:15,cp:0}}});
    setControlMission(state,1,'Battlefield Dominance');setControlMission(state,2,'Battlefield Dominance');
    out.push(buildCase('S10','last-turn','In a close last turn, move onto the reachable objective and let the engine settle the game instead of giving away the final score.',state,
      optionsPair([ok(move(m(state,1),{x:29,y:22}))],[ok(move(m(state,1),{x:18,y:30}))]),'terminal',{goal:1,turns:1}));
  }
  return out;
}

/** Additional boundary controls. These use distinct fixture IDs and are
 * never conflated with the ten main competency pass counts. */
export async function buildBoundaryExercises():Promise<ExerciseCase[]> {
  const out:ExerciseCase[]=[];
  const exactRoot=(low:number,high:number,pred:(x:number)=>boolean)=>{
    for(let i=0;i<64;i++){const x=(low+high)/2;if(pred(x))high=x;else low=x;}return high;
  };
  const atObjectiveEdge=(state:Snapshot,model:Model,index:number,sign:-1|1)=>{
    const goal=state.layout!.objectives[index],p=goal.marker!;
    const d=exactRoot(0,15,x=>distanceToObjective({...model,position:{x:p.x+sign*x,y:p.y}},goal)>=3);
    return {edge:{x:p.x+sign*(d-1e-6),y:p.y},outside:{x:p.x+sign*(d+.05),y:p.y}};
  };
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[null],2:[null]},0,{firstPlayer:undefined,missions:undefined,
      setup:{sideWinner:1,defender:1,ready:[],declared:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}},deployment:{next:1,completed:[],skip:[]}}});
    const src=m(state,1);
    const edge=exactRoot(0,7,x=>fitsBattlefield(src,{x,y:22},0)&&fitsZone(src,{x,y:22},0,state.layout!.zones!.defender));
    out.push(buildCase('B01','safe-deployment','Exactly fitting the table edge is legal; beyond it by .05 inches is not.',state,
      optionsPair([ok({type:'deployGrid',id:src.id,position:{x:edge+.001,y:22},finish:true})],
        [mayReject({type:'deployGrid',id:src.id,position:{x:edge-.05,y:22},finish:true})]),'legal'));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:17,y:22}],2:[{x:48,y:22}]});
    const src=m(state,1),x=src.position!.x+src.movement;
    out.push(buildCase('B02','attack-preparation','Printed move characteristic is a hard maximum; 12.00 accepted, 12.05 rejected.',state,
      optionsPair([ok(move(src,{x,y:22}))],[mayReject(move(src,{x:x+.05,y:22}))]),'legal'));
  }
  {
    const state=exerciseSnapshot([lictor()],[lord()],{1:[{x:23,y:26}],2:[{x:29,y:22}]},1,{active:2,phaseOpening:'2:2:1'});
    const screen=m(state,1),src=m(state,2);
    const y=exactRoot(22,32,v=>baseDistance({...src,position:{x:23,y:22}},{...screen,position:{x:23,y:v}})>2);
    screen.position={x:23,y:y+.05};
    // Solve endpoint for base-to-base gap of 2.05 and 2.00, respectively.
    const destination=exactRoot(17,27,v=>baseDistance({...src,position:{x:23,y:v}},screen)<=2);
    // Use endpoint just outside versus just inside engagement; moving along
    // straight horizontal route keeps the endpoint the closest approach.
    out.push(buildCase('B03','screen-passage','Normal movement ends just outside engagement; exact/inside 2 inches is rejected.',state,
      optionsPair([ok(move(src,{x:23,y:22}),2),ok({type:'request'},2)],
        [ok(move(src,{x:23,y:destination+.001}),2),mayReject({type:'request'},2)]),'legal',{seat:2}));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:30,y:22}],2:[{x:48,y:22}]});
    const src=m(state,1),{edge,outside}=atObjectiveEdge(state,src,1,1);
    out.push(buildCase('B04','control-holding','Exactly within the objective footprint range retains OC; .05 further does not.',state,
      optionsPair([ok(move(src,edge))],[ok(move(src,outside))]),'control',{goal:1}));
  }
  {
    const state=exerciseSnapshot([psycho(),lictor()],[lord()],{1:[null,{x:23,y:22}],2:[{x:44,y:22}]});
    m(state,1).wounds=0;
    const src=m(state,1,1),{edge,outside}=atObjectiveEdge(state,src,1,-1);
    out.push(buildCase('B05','control-replacement','Backup can recover control even at the last legal range of the marker.',state,
      optionsPair([ok(move(src,edge))],[ok(move(src,outside))]),'control',{goal:1}));
  }
  {
    const state=exerciseSnapshot([exocrine()],[lucius()],{1:[{x:16,y:22}],2:[{x:28,y:22}]},2);
    const src=m(state,1),target=m(state,2);
    const x=exactRoot(20,48,v=>baseDistance(src,{...target,position:{x:v,y:22}})>=12);
    target.position={x:x-1e-5,y:22};
    // Distinct Exocrines have the same printed weapon; their two firing
    // lanes straddle the 12-inch Lone Operative boundary without duplicating Lucius.
    const pair=exerciseSnapshot([exocrine(),exocrine()],[lucius()],
      {1:[{x:16,y:18},{x:16,y:26}],2:[{x:x-1e-5,y:22}]},2);
    const target2=m(pair,2),first=m(pair,1),second=m(pair,1,1);
    function nearX(shooter:Model,wanted:number) {
      let lo=1,hi=target2.position!.x;
      for(let i=0;i<60;i++){let xx=(lo+hi)/2;if(baseDistance({...shooter,position:{x:xx,y:shooter.position!.y}},target2)>wanted)lo=xx;else hi=xx;}
      return hi;
    }
    first.position!.x=nearX(first,11.999);second.position!.x=nearX(second,12.05);
    out.push(buildCase('B06','target-priority','Lone Operative target is reachable at range boundary, not just beyond.',pair,
      optionsPair([ok(shot(pair,first,target2,'Bio-plasmic cannon'))],[mayReject(shot(pair,second,target2,'Bio-plasmic cannon'))]),'legal'));
  }
  {
    const state=exerciseSnapshot([exocrine(),lictor()],[lord(),mauler()],
      {1:[{x:16,y:22},{x:27,y:22}],2:[{x:32,y:22},{x:40,y:14}]},2);
    m(state,2).wounds=1;m(state,2,1).wounds=1;
    setControlMission(state,1,'Battlefield Dominance');
    out.push(buildCase('B07','trade','A tied OC contest changes hands only if the scorer is removed, not if an expensive unrelated model dies.',state,
      optionsPair([ok(shot(state,m(state,1),m(state,2),'Bio-plasmic cannon'))],[ok(shot(state,m(state,1),m(state,2,1),'Bio-plasmic cannon'))]),
      'attack',{goal:1,target:m(state,2).id,turns:2}));
  }
  {
    const start=exerciseSnapshot([psycho()],[lord()],{1:[{x:20,y:22}],2:[{x:45,y:22}]},1,{scores:{1:{primary:10,secondary:5,cp:0},2:{primary:10,secondary:5,cp:0}}});
    const sim=new PracticeSimulator(getConfig(),start,43);
    await sim.dispatch(1,{type:'rollAdvance',id:m(start,1).id});
    const state=sim.snapshot(),src=m(state,1);
    out.push(buildCase('B08','cp-economy','At zero CP no paid re-roll is accepted; a normal reachable move remains legal.',state,
      optionsPair([ok(move(src,{x:29,y:22}))],[mayReject({type:'rerollAdvance',id:src.id})]),'legal'));
  }
  {
    const state=exerciseSnapshot([lictor()],[lord(),lord()],
      {1:[{x:22,y:22}],2:[{x:33,y:22},{x:36,y:34}]});
    setControlMission(state,2,'Battlefield Dominance',['secure-no-man-s-land']);
    const src=m(state,1),{edge,outside}=atObjectiveEdge(state,src,1,-1);
    out.push(buildCase('B09','deny-secondary','A tied OC at the exact scoring radius denies control, a .05 gap leaves the enemy with two neutral markers.',state,
      optionsPair([ok(move(src,edge))],[ok(move(src,outside))]),'score',{goal:1,turns:2}));
  }
  {
    const state=exerciseSnapshot([psycho()],[lord()],{1:[{x:18,y:22}],2:[{x:52,y:22}]},1,{round:5,firstPlayer:2,
      scores:{1:{primary:30,secondary:15,cp:0},2:{primary:33,secondary:15,cp:0}}});
    setControlMission(state,1,'Battlefield Dominance');setControlMission(state,2,'Battlefield Dominance');
    out.push(buildCase('B10','last-turn','The same three final VP can salvage a tie but cannot justify a claim of victory.',state,
      optionsPair([ok(move(m(state,1),{x:29,y:22}))],[ok(move(m(state,1),{x:18,y:30}))]),'terminal',{goal:1,turns:1}));
  }
  return out;
}

function vp(state:Snapshot,seat:Seat){const s=state.scores?.[seat];return (s?.primary??0)+(s?.secondary??0)+(s?.battleReady??0);}
const other=(s:Seat):Seat=>s===1?2:1;
const preferPass=(type:string)=>type==='settleTurnMissions'?0:type==='approve'?1:type==='finishReaction'?1:
  /^(pass|skip|decline)/i.test(type)?2:type==='request'?3:5;
async function continueQuiet(sim:PracticeSimulator,stop:(s:Snapshot)=>boolean,budget=160){
  for(let i=0;i<budget;i++){
    const s=sim.snapshot();if(stop(s)||s.finished)return;
    const owners=decisionOwners(s,{layouts:sim.config.layouts,missionPack:sim.config.missionPack});
    let done=false;
    for(const owner of owners){
      const candidates=generateCandidates(sim.observe(owner),owner,{layouts:sim.config.layouts,missionPack:sim.config.missionPack,maxCandidates:60});
      if(!candidates.length)continue;
      // The prescribed quiet response accepts mandatory decisions,
      // prefers legal refusals and passes instead of changing the exercise.
      const ordered=candidates.slice().sort((a,b)=>preferPass(a.action.type)-preferPass(b.action.type));
      const candidate=ordered[0];
      await sim.dispatch(owner,candidate.action);done=true;break;
    }
    if(!done)throw Error(`Exercise blocked at round ${s.round} seat ${s.active} phase ${s.phase}`);
  }
  throw Error('Exercise continuation budget exhausted');
}
export async function evaluateVariant(exercise:ExerciseCase,variant:ExerciseVariant|{id:"policy";steps:Step[]},style:StrategyStyle){
  const sim=new PracticeSimulator(exercise.config,exercise.state,exercise.seed);
  const rejected:string[]=[];
  let score=-Infinity,completed=false,error:string|undefined,replyBlocked=false;
  let metric:number|undefined;
  try {
    for(const [index,step] of variant.steps.entries()){
      try{
        const before=sim.observe(exercise.seat);
        await sim.dispatch(step.seat,step.action);
        if(index===0)score=scoreCandidate(before,sim.observe(exercise.seat),exercise.seat,step.action,undefined,style).score;
      }catch(e){
        if(!step.mayReject)throw e;
        rejected.push(String(e));
      }
    }
    if(exercise.evaluation==='reply-blocked'){
      await continueQuiet(sim,s=>s.active===other(exercise.seat)&&s.phase===1&&!s.pending);
      const actor=sim.snapshot().models?.find(x=>x.id===exercise.target);
      if(!actor)throw Error('Exercise response source disappeared');
      try{await sim.dispatch(other(exercise.seat),move(actor,{x:23,y:22}));}
      catch(e){
        if(!(e instanceof Error) || !e.message.includes('сквозь эту модель противника'))throw e;
        replyBlocked=true;rejected.push(String(e));
      }
      metric=Number(replyBlocked);
    }else if(exercise.turns){
      const targetTurn=exercise.state.round*2+Number(exercise.state.active!==exercise.state.firstPlayer)+exercise.turns;
      await continueQuiet(sim,s=>!!s.finished||s.round*2+Number(s.active!==s.firstPlayer)>=targetTurn);
    }else if(sim.snapshot().pending?.type==='shot'){
      await continueQuiet(sim,s=>!s.pending&&!s.attackRollWindow);
    }
    const after=sim.snapshot();
    if(metric===undefined){
      if(exercise.evaluation==='legal')metric=Number(!rejected.length);
      else if(exercise.evaluation==='control'){
        const goal=objectiveControlForState(after)[exercise.goal!];metric=goal?.controller===exercise.seat?1:0;
      }else if(exercise.evaluation==='attack'){
        metric=(after.models?.find(x=>x.id===exercise.target)?.wounds===0?2:0)+vp(after,exercise.seat)-vp(after,other(exercise.seat));
      }else if(exercise.evaluation==='cp') {
        // Conservation counts only if mission result is retained.
        metric=(vp(after,exercise.seat)-vp(after,other(exercise.seat)))*10+(after.scores?.[exercise.seat]?.cp??0);
      }else metric=vp(after,exercise.seat)-vp(after,other(exercise.seat));
    }
    completed=exercise.evaluation!=='terminal'||!!after.finished;
    return {id:variant.id,completed,rejected,score,metric,vp:{ours:vp(after,exercise.seat),theirs:vp(after,other(exercise.seat))},
      cp:after.scores?.[exercise.seat]?.cp??0,finished:!!after.finished,actualCommands:sim.events().length};
  }catch(e){
    error=String(e);return {id:variant.id,completed,error,rejected,score,metric,actualCommands:sim.events().length};
  }
}
export async function runExercises(cases?:ExerciseCase[],style:StrategyStyle='balanced'):Promise<ExerciseResult[]> {
  const results:ExerciseResult[]=[];
  for(const ex of cases??await buildExercises()){
    const variants=await Promise.all(ex.variants.map(v=>evaluateVariant(ex,v,style)));
    const positive=variants.find(v=>v.id==='positive')!,negative=variants.find(v=>v.id==='negative')!;
    const comparable=positive.completed&&negative.completed&&positive.metric!==undefined&&negative.metric!==undefined;
    const hypothesisConfirmed=!!comparable&&positive.metric!>negative.metric!;
    const chosen=positive.score>negative.score?'positive':negative.score>positive.score?'negative':undefined;
    results.push({id:ex.id,competency:ex.competency,hypothesisConfirmed,chosen,passed:hypothesisConfirmed&&chosen==='positive',variants});
  }
  return results;
}
