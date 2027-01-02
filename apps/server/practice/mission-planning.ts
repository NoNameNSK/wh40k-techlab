import * as P from '@techlab/protocol';
import type {Snapshot,Seat,MissionPack} from '@techlab/protocol';
import {homeObjective,objectivePoint,outflankStatus,unitQuarter} from '../mission-options.ts';
import {analyzeArmy} from './strategy.ts';
import {atLeast,dice} from './probability.ts';

type Model=NonNullable<Snapshot['models']>[number];
type Placed=Model&{position:NonNullable<Model['position']>};
type Point={x:number;y:number};
type Offer={unit:string;slot:string;value:number};
export type Assignment={units:string[];value:number};
type Matrix=Record<string,Assignment[]>;
const centre={x:30,y:22};
const key=(m:Model)=>m.id.split('-').slice(0,2).join('-');
const placed=(m:Model):m is Placed=>!!m.position&&m.wounds>0;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const advance=dice('D6');
const none:Assignment={units:[],value:0};

// Joint optimization, with unassigned cards allowed and no double booking.
export function assignPair(a:Assignment[],b:Assignment[]){
  let first=none,second=none;
  for(const x of [...a,none])for(const y of [...b,none]){
    if(x.value+y.value<=first.value+second.value||x.units.some(id=>y.units.includes(id)))continue;
    first=x;second=y;
  }
  return {first,second,value:first.value+second.value};
}

// Cards can carry over. Keep the best allocation per occupied set,
// bounding the frontier for large rosters (exact up to eight units).
export function assignActive(cards:string[],matrix:Matrix){
  type Plan={used:string[];units:string[][];value:number};
  let plans:Plan[]=[{used:[],units:[],value:0}];
  for(const card of cards){
    const next=new Map<string,Plan>();
    for(const p of plans)for(const o of [...(matrix[card]??[]),none]){
      if(o.units.some(u=>p.used.includes(u)))continue;
      const used=[...p.used,...o.units].sort(),id=used.join('/'),value=p.value+o.value;
      if((next.get(id)?.value??-1)<value)next.set(id,{used,units:[...p.units,o.units],value});
    }
    plans=[...next.values()].sort((a,b)=>b.value-a.value).slice(0,256);
  }
  return plans[0];
}

function assignments(card:string,offers:Offer[]){
  const need=card==='engage-on-all-fronts'?3:card==='secure-no-man-s-land'?2:1;
  const best=new Map<string,Assignment>();
  function choose(start:number,used:Offer[]){
    if(used.length===need){
      const units=used.map(o=>o.unit).sort(),id=units.join('/');
      const value=used.reduce((n,o)=>n+o.value,0)/need;
      if((best.get(id)?.value??0)<value)best.set(id,{units,value});
      return;
    }
    for(let i=start;i<offers.length;i++){
      if(used.some(o=>o.unit===offers[i].unit||o.slot===offers[i].slot))continue;
      choose(i+1,[...used,offers[i]]);
    }
  }
  choose(0,[]);
  return [...best.values()].sort((a,b)=>b.value-a.value).slice(0,12);
}

export function centreReward(own:Placed[],enemy:Placed[]){
  const near=(m:Placed,r:number)=>P.exactFootprintPointDistance(m,centre)<=r+1e-7;
  if(!own.length||own.some(m=>m.battleShocked||P.hasKeyword(m.keywords,'AIRCRAFT'))||
    !own.some(m=>near(m,3))||enemy.some(m=>near(m,3)))return 0;
  return enemy.some(m=>near(m,6))?3:5;
}

// Probe straight translations only. A route is a planning witness, never a
// command or an automatic award. Actual movement is adjudicated separately.
function routes(s:Snapshot,g:Placed[],goals:Point[],move:number){
  const others=s.models!.filter(placed).filter(m=>key(m)!==key(g[0]));
  const seen=new Set<string>();
  const paths=[{group:g,chance:1,normal:true}];
  for(const target of goals){
    const p=g[0].position,d=distance(p,target);
    if(!d)continue;
    for(const length of new Set([Math.min(d,move),Math.min(d,move+3),Math.min(d,move+6)])){
      const dx=(target.x-p.x)*length/d,dy=(target.y-p.y)*length/d;
      const id=dx.toFixed(2)+','+dy.toFixed(2);
      if(seen.has(id))continue;
      seen.add(id);
      const group=g.map(m=>({...m,position:{...m.position,x:m.position.x+dx,y:m.position.y+dy}}));
      if(group.some((m,i)=>{
        const a=m.angle??0,t=m.position;
        return !P.fitsBattlefield(m,t,a)||P.overlapsAt(m,t,a,others)||
          P.validateTerrain(s.layout!,m,t,a,[]).length||P.traceTemporaryMovement(s.layout!,g[i],t,a,[],false).issues.length||
          P.crossesModels(g[i],t,a,[],others)||P.inMeleeRange(m,others.filter(e=>e.owner!==m.owner));
      }))continue;
      paths.push({group,chance:atLeast(advance,length-move),normal:length<=move});
    }
  }
  return paths;
}

export function pairCoverage(pack:MissionPack,active:string[],spent:string[],fixed:boolean,round:number,matrix:Matrix,
  missing:Set<string>=new Set()){
  if(active.length>2)return {value:assignActive(active,matrix).value,count:1};
  const pool=fixed?active:P.tacticalPool(pack,active,spent,round);
  const pairs:string[][]=fixed||active.length>=2?[active]:active.length===1?pool.map(id=>[active[0],id]):
    pool.flatMap((a,i)=>pool.slice(i+1).map(b=>[a,b]));
  if(!pairs.length)pairs.push([...active,...pool].slice(0,2));
  const cards=new Map(pack.secondary.map(c=>[c.id,c]));
  let value=0;
  for(const [a,b] of pairs){
    const direct=assignPair(matrix[a]??[],matrix[b]??[]).value;
    let best=direct;
    if(!fixed)for(const [id,keep] of [[a,b],[b,a]]){
      const c=cards.get(id);
      if(!c||!(round===1&&c.roundOneRedraw||c.redrawWith===keep&&keep||missing.has(id)))continue;
      const replacements=pool.filter(k=>k!==a&&k!==b);
      if(replacements.length)best=Math.max(best,replacements.reduce((n,k)=>
        n+assignPair(matrix[keep]??[],matrix[k]??[]).value,0)/replacements.length);
    }
    value+=best;
  }
  return {value:value/pairs.length,count:pairs.length};
}

export function missionPlan(s:Snapshot,seat:Seat){
  const layout=s.layout,player=s.missions?.players?.[seat],pack=s.missions?.pack;
  if(!layout||!player||!pack||!s.models)return;
  const enemy=s.models.filter(placed).filter(m=>m.owner!==seat);
  const other=seat===1?2:1;
  const home=homeObjective(s,seat),away=homeObjective(s,other);
  const zone=layout.zones?.[seat===s.setup?.defender?'attacker':'defender'];
  const ownZone=layout.zones?.[seat===s.setup?.defender?'defender':'attacker'];
  const terrain=P.plunderTerrainAreas(s,seat);
  const goals=[centre,{x:3,y:22},{x:57,y:22},{x:30,y:3},{x:30,y:41},
    ...layout.objectives.flatMap(o=>objectivePoint(o)??[]),
    ...terrain.map(t=>({x:t.area.reduce((n,p)=>n+p.x,0)/t.area.length,y:t.area.reduce((n,p)=>n+p.y,0)/t.area.length}))];
  const first:OfferBook={},second:OfferBook={};
  let hidden=0,exposure=0,lanes=0,control=0;
  const roles=analyzeArmy(s,seat).filter(u=>u.living>0).map(u=>{
    const cost=u.points??150;
    const duty=1/(1+cost/180+Number(u.support)*.4+Number(u.role==='fire-support')*.35);
    return {...u,duty};
  });
  for(const u of roles){
    const group=s.models.filter(placed).filter(m=>key(m)===u.unit);
    if(!group.length||group.length!==u.living||u.battleShocked)continue;
    const hide=group.every(m=>P.isHidden(s,m));
    const threats=enemy.filter(e=>group.some(m=>P.visibleToShooter(s,e,m)&&
      P.boardModelProfile(s,e)?.weapons?.some(w=>w.range!==null&&P.baseDistance(e,m)<=w.range)));
    const risk=threats.length?Math.min(.9,.4+.15*threats.length):hide?.05:.18;
    hidden+=Number(hide);exposure+=risk*(u.points??150)/100;
    const eligible=group.every(m=>!P.hasKeyword(m.keywords,'AIRCRAFT'));
    const spent=s.firstPlayer&&s.phase===1?Math.max(...group.map(m=>P.movementSpent(m,P.movementPhaseKey(s)))):0;
    const paths=spent>0?[{group,chance:1,normal:true}]:routes(s,group,goals,u.movement);
    lanes+=Math.min(1,(paths.length-1)/8);
    const put=(card:string,value:number,slot='',combat=false)=>{
      const utility=value*(combat?1:.5+u.duty);
      for(const [book,mult] of [[first,1],[second,1-risk]] as const){
        const offers=book[card]??=[];
        const old=offers.find(o=>o.unit===u.unit&&o.slot===slot);
        if(old)old.value=Math.max(old.value,utility*mult);
        else if(utility>0)offers.push({unit:u.unit,slot,value:utility*mult});
      }
    };
    const rest=s.models.filter(m=>key(m)!==u.unit);
    for(const {group:g,chance,normal} of paths){
      const frame:Snapshot={...s,models:[...rest,...g],firstPlayer:seat,active:seat,phase:2,round:Math.max(1,s.round)};
      if(eligible){
        put('centre-ground',chance*centreReward(g,enemy));
        put('beacon',chance*P.beaconStanding(frame,seat,u.unit));
        if(zone&&g.every(m=>P.fitsZone(m,m.position,m.angle??0,zone)))put('behind-enemy-lines',3*chance);
        if(ownZone&&zone&&g.every(m=>![ownZone,zone].some(z=>P.touchesZone(m,m.position,m.angle??0,z))))
          put('display-of-might',2*chance);
        const q=unitQuarter(g);
        if(q>=0)put('engage-on-all-fronts',3*chance,String(q));
        if(outflankStatus(frame,seat,new Map([[u.unit,g]])).some(o=>o.outside))put('outflank',3*chance);
      }
      if(normal&&eligible&&u.oc>0){
        const preview={...frame,missions:{...s.missions!,players:{...s.missions!.players!,
          [seat]:{...player,mode:'tactical' as const,active:['cleanse','plunder']}}}};
        if(P.plunderOptions(preview,seat,g[0].id).length)put('plunder',3);
        if(P.cleanseOptions(preview,seat,g[0].id).length)put('cleanse',3);
      }
      const held=P.objectiveControlForState(frame);
      layout.objectives.forEach((o,i)=>{
        if(held[i]?.controller!==seat||!g.some(m=>P.modelInObjectiveRange(m,o)))return;
        const slot=String(i);
        put('burden-of-trust',3*chance*(1-risk),slot);
        if(i===home)put('defend-stronghold',3*chance,slot);
        else if(i===away)put('forward-position',5*chance,slot);
        else{
          put('secure-no-man-s-land',5*chance,slot);
          if(player.temptingTarget===undefined||player.temptingTarget===i)put('a-tempting-target',3*chance,slot);
        }
      });
      if(!normal)continue;
      for(const e of enemy){
        const shot=g.some(m=>P.baseDistance(m,e)<=u.range&&P.visibleToShooter(frame,m,e));
        const gap=Math.min(...g.map(m=>P.baseDistance(m,e)));
        const contact=gap<=12?atLeast(dice('2D6'),Math.ceil(gap-1)):0;
        const power=(shot?u.rangedPower:0)+contact*u.meleePower;
        const hit=Math.min(1,power/Math.max(1,e.wounds));
        put('no-prisoners',2*hit,'',true);
        if(e.maxWounds>=10)put('bring-it-down',4*hit,'',true);
        if(P.hasKeyword(e.keywords,'CHARACTER'))put('assassination',5*hit,'',true);
        if(enemy.filter(m=>key(m)===key(e)).length>=13)put('a-grievous-blow',4*hit,'',true);
        if(layout.objectives.some(o=>P.modelInObjectiveRange(e,o)))put('overwhelming-force',3*hit,'',true);
      }
    }
  }
  control=P.objectiveControlForState(s).filter(o=>o.controller===seat).length;
  const matrix=(book:OfferBook):Matrix=>Object.fromEntries(pack.secondary.map(c=>[c.id,assignments(c.id,book[c.id]??[])]));
  const a=matrix(first),b=matrix(second);
  const missing=new Set(pack.secondary.filter(c=>c.redrawWithoutTarget&&!P.hasSecondaryTarget(s,seat,c.redrawWithoutTarget)).map(c=>c.id));
  const evaluate=(m:Matrix,round:number)=>pairCoverage(pack,player.active,player.spent,player.mode==='fixed',round,m,missing);
  const round=Math.max(1,s.round);
  const opening=evaluate(a,round),reply=evaluate(b,round);
  const future=evaluate(a,Math.max(round,2)).value;
  const breadth=Object.values(a).filter(options=>options.length>1).length;
  const features=[opening.value,reply.value,future,breadth/4,hidden,exposure,lanes,control];
  return {features,first:a,second:b,pairs:opening.count,roles:roles.map(u=>({unit:u.unit,role:u.role,duty:u.duty}))};
}
type OfferBook=Record<string,Offer[]>;
