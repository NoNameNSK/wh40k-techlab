import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { MatchError, applyAction } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [calibration,source] = process.argv.slice(2);
const slots=JSON.parse(readFileSync(source)).filter(x=>x.opponentsActFirst&&x.variants.some(v=>v.witness));
const store=new Map(),rows=[];
const unit=id=>typeof id==='string'?id.split('-').slice(0,2).join('-'):'';
const policy={...activeTacticalPolicy,exactPrimaryMovement:false,objectiveHoldReply:false};
for(const slot of slots){
  if(!/^[a-z0-9-]+\/\d\d-replay\.json\.zst$/.test(slot.file)) throw Error('Invalid local fixture key');
  if(!store.has(slot.file)) store.set(slot.file,JSON.parse(zstdDecompressSync(readFileSync(resolve(calibration,slot.file)))).events);
  const events=store.get(slot.file).filter(e=>!e.voided&&e.version<=slot.at);
  const original=events.at(-1)?.after;
  if(!original||events.at(-1).version!==slot.at||original.phase!==4)continue;
  const apply=(s,actor,l,action)=>{
    try{return withRecordedMatchRandom([],()=>applyAction(s,l,actor,action,[s.layout],s.missions.pack),true);}
    catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;return null;}
  };
  const start=events.find(e=>e.after.round===original.round&&e.after.active===original.active&&e.after.phase===0)?.after??original;
  function choice(prep,seat){
    if(!prep?.state) return null;
    const s=prep.state;
    const ledger=[...events,{version:slot.at+1,actor:slot.actor,label:prep.label,voided:false,after:s}];
    const view=playerView(s,seat);
    const options=candidates({state:view,actor:seat,turnStart:playerView(start,seat),...decisionHistory(ledger,s,seat),
      layouts:[s.layout],missions:s.missions.pack,tacticalPolicy:policy,automaticMissionScoring:true,autoFinish:true,
      movementSearch:'rollout',profile:'territory'});
    const best=options.find(d=>apply(s,seat,ledger,d.action));
    if(!best)return null;
    const {action,reason}=best;
    const hit=action.type==='proposeShot'&&action.mode==='melee';
    const target=hit?unit(action.target):null;
    const hp=target?s.models.filter(m=>unit(m.id)===target&&m.position&&m.wounds>0).reduce((z,m)=>z+m.wounds,0):null;
    const estimated=hit?reason?.match(/ожидаемый урон ([0-9.]+)/)?.[1]:null;
    return {action,reason,source:hit?unit(action.attacker):null,target,hp,estimated:estimated==null?null:Number(estimated)};
  }
  const natural=choice(apply(original,slot.actor,events,{type:'resolveCounteroffensive'}),3-slot.actor);
  for(const v of slot.variants.filter(v=>v.witness)){
    const paid=apply(original,slot.actor,events,v.action);
    const strike=choice(paid,slot.actor);
    rows.push({file:slot.file,event:slot.at,actor:slot.actor,paidUnit:v.id,name:v.name,cpBefore:slot.cp,
      paidLabel:paid?.label,cpAfter:paid?.state.scores?.[slot.actor]?.cp??null,natural,strike,
      wouldHitNextEnemy:strike?.target&&strike.target===natural?.source||false,
      wouldPreemptOwnLoss:natural?.target===v.id,
      scope:'First exact legal candidate after interruption versus pass. Damage figure is the bot rationale, not resolved damage.'});
  }
}
console.log(JSON.stringify(rows,null,2));
