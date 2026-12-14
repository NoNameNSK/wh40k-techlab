import { readFileSync } from 'node:fs';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { deserialize } from 'node:v8';
import { baseDistance, chargeTargetUnits, distanceToObjective, modelInObjectiveRange, movementCharacteristic } from '@techlab/protocol';
import { effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan } from '../apps/server/ai-roster-plan.ts';

const [path, select = 'both', ...flags] = process.argv.slice(2);
const raw = readFileSync(path);
const partial = path.endsWith('.bin.gz');
const fixture = partial ? deserialize(gunzipSync(raw)) : JSON.parse((path.endsWith('.zst') ? zstdDecompressSync : gunzipSync)(raw));
const events = fixture.events.filter(e => !e.voided);
const actors = select === 'both' ? [1,2] : [Number(select)];
if (!events.length || actors.some(s => s !== 1 && s !== 2)) throw Error('No events or invalid seat');
const cutoff = Number(flags.find(a => a.startsWith('--through='))?.slice(10) ?? Infinity);
const executionSeats = new Set((flags.find(a => a.startsWith('--execution='))?.slice(12) ?? '').split(',').map(Number));
const strategic = flags.includes('--strategic');
const group = flags.includes('--group');
const unit = id => typeof id === 'string' ? id.split('-').slice(0,2).join('-') : '';
const own = (s, key) => (s.models ?? []).filter(m => unit(m.id) === key && m.wounds > 0 && m.position);
const controls = new WeakMap();
const control = s => {
  if (!controls.has(s)) controls.set(s, effectiveControl(s));
  return controls.get(s);
};
const ids = xs => [...new Set(xs.map(unit))].filter(Boolean);
const materialPosition = xs => JSON.stringify(xs.map(m => [m.id, m.position, m.angle]));
const capture = (event, key, index, actor) => {
  if (!event || index == null) return null;
  const state = event.after, objective = state.layout?.objectives[index], g = control(state)[index];
  if (!objective || !g) return null;
  const members = own(state, key);
  return { event: event.version, alive: members.length, controller: g.controller, held: g.controller === actor,
    contributes: g.contributing.some(id => unit(id) === key),
    positionInRange: members.filter(m => modelInObjectiveRange(m, objective)).length,
    oc: g.oc[actor], rivalOC: g.oc[3-actor], contributors:ids(g.contributing),
    nearest: members.length ? Math.min(...members.map(m=>distanceToObjective(m,objective))) : null };
};
const attacks = (before,after) => {
  const shot = after.pending;
  if (shot?.type !== 'shot') return [];
  const prior = before.pending;
  const stamp = s => s?.type === 'shot' && JSON.stringify([s.attacker,s.target,s.weapon,s.mode,s.additionalWeapons]);
  if (stamp(prior) === stamp(shot)) return [];
  return [...new Set([shot.attacker,...(shot.additionalWeapons ?? []).map(a=>a.attacker)].map(unit))].filter(Boolean)
    .map(source => ({ source, target:unit(shot.target), mode:shot.mode ?? 'ranged' }));
};
const bool = x => x === true;
const ownTurns = [];
for (const actor of actors) {
  let prior;
  for (let round = 1; round <= 5; round++) {
    const i = events.findIndex(e => e.version <= cutoff && e.after.active === actor && e.after.round === round &&
      e.after.phase === 1 && e.after.firstPlayer && !e.after.preBattle && !e.after.pending);
    if (i === -1) continue;
    const opening = events[i], start=opening.after;
    const [self,rival] = await Promise.all([understandRoster(start,actor), understandRoster(start,3-actor)]);
    const view = playerView(start,actor);
    const plan = buildRosterTurnPlan(view,self,prior,assessOpponent(view,actor,rival),strategic,executionSeats.has(actor),group);
    prior=plan;
    const tail=events.slice(i+1).filter(e=>e.version<=cutoff);
    const endIndex=tail.findIndex(e=>e.after.active!==actor||e.after.finished);
    const end=endIndex>=0?tail[endIndex]:null;
    const moment=tail.find(e=>e.after.active===actor&&e.after.round===round&&e.after.phase>=2) ?? end;
    const response=end&&!end.after.finished ? tail.slice(endIndex+1).find(e=>e.after.active===actor||e.after.finished) ?? null : null;
    const ownEvents=end ? tail.slice(0,endIndex+1) : tail;
    const changes = [];
    let previous=opening;
    for (const e of ownEvents){
      const a=previous.after,b=e.after;
      const proposals=attacks(a,b).map(x=>({...x,event:e.version}));
      const changedCharges=Object.entries(b.charges ?? {}).filter(([id,r])=>r.successful &&
        !(a.charges?.[id]?.successful && a.charges[id].phase===r.phase)).map(([source,r])=>({
          source,targets:chargeTargetUnits(r),event:e.version,counter:!!r.countercharge }));
      const missionDeltas = (b.primaryObjectiveActions ?? []).filter(row=>row.owner===actor&&
        !(a.primaryObjectiveActions??[]).some(old=>old.owner===row.owner&&old.turn===row.turn&&old.unit===row.unit&&
           old.mission===row.mission&&old.objective===row.objective&&bool(old.completed)===bool(row.completed)))
        .map(row=>({...row,event:e.version,unit:unit(row.unit)}));
      const changedKeys = [...new Set((b.models??[]).map(m=>unit(m.id)))].filter(key=>key.startsWith(actor+'-') &&
        materialPosition(own(a,key))!==materialPosition(own(b,key)));
      for(const key of changedKeys){
        const contribution=control(b).flatMap((g,k)=>g.contributing.some(id=>unit(id)===key)?[k]:[]);
        changes.push({event:e.version,key,kind:a.phase===1?'position in movement phase':'position or models changed',
          phase:a.phase,contribution,label:e.label});
      }
      for(const x of proposals) changes.push({...x,key:x.source,kind:'attack proposal'});
      for(const x of changedCharges) changes.push({...x,key:x.source,kind:'successful charge'});
      for(const x of missionDeltas) changes.push({...x,key:x.unit,kind:'primary mission action recorded'});
      previous=e;
    }
    const tasks = plan.units.filter(t=>t.role!=='lost').map(t=>{
      const marker=t.now.objective;
      const events=changes.filter(e=>e.key===t.unit);
      const actual=events.filter(e=>e.kind==='primary mission action recorded');
      const markerStart=capture(opening,t.unit,marker,actor), afterMovement=capture(moment,t.unit,marker,actor),
        beforeResponse=capture(end,t.unit,marker,actor), afterResponse=capture(response,t.unit,marker,actor);
      const preferredMarkerEvents=events.filter(e=>e.phase===1&&e.contribution?.includes(marker)).map(e=>e.event);
      return {unit:t.unit,name:t.name,role:t.role,marker,partner:t.partner,link:t.link,
        stratagem:t.stratagem?.name,ready:own(start,t.unit).some(m=>m.oc>0&&!m.battleShocked),
        approximateWalk:own(start,t.unit).length?Math.min(...own(start,t.unit).map(m=>movementCharacteristic(start,m))):null,
        start:markerStart,afterMovement,beforeResponse,afterResponse,preferredMarkerEvents,missionActionsRecorded:actual,events};
    });
    const positionDistance = (e,u,v) => {
      if(!e)return null;
      const a=own(e.after,u),b=own(e.after,v);
      return a.length&&b.length?Math.min(...a.flatMap(x=>b.map(y=>baseDistance(x,y)))):null;
    };
    const paired = tasks.filter(t=>t.role==='lead'&&t.partner).map(t=>{
      const other=tasks.find(x=>x.unit===t.partner);
      const targetSet = x => new Set(x?.events.flatMap(e=>e.kind==='attack proposal'?[e.target]:e.kind==='successful charge'?e.targets:[]));
      const otherTargets=targetSet(other);
      return {lead:t.unit,escort:t.partner,link:t.link, openingGap:positionDistance(opening,t.unit,t.partner),
        movedGap:positionDistance(moment,t.unit,t.partner),replyGap:positionDistance(response,t.unit,t.partner),
        sharedTargetDeclarations:[...targetSet(t)].filter(t=>t&&otherTargets.has(t))};
    });
    ownTurns.push({actor,round,primary:plan.primary,secondary:plan.secondary,detachment:self.detachments,
      opening:opening.version,movementEnd:moment?.version??null,turnEnd:end?.version??null,response:response?.version??null,
      scoreStart:start.scores,scoreTurnEnd:end?.after.scores??null,scoreAfterResponse:response?.after.scores??null,tasks,paired});
  }
}
console.log(JSON.stringify({file:path.split('/').slice(-2).join('/'),events:events.length,partial,
  through:cutoff===Infinity?null:cutoff,actualPlanEvidence:'Plan recomputed at replay Movement opening, not the exact live cache; event positions, control, proposals and recorded actions come from the reducer.',
  pairedEvidence:'Shared target means both recorded a proposal or successful charge toward the same unit. Does not prove a detachment effect or successful damage.',
  ownTurns},null,2));
