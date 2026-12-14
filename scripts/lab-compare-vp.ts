import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { replay, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, missionTradeForecast, playerView, withoutTradeUnit } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const [path,event,target,initiator] = process.argv.slice(2);
if (!path || !event || !target || !initiator) throw Error('Usage: lab-compare-vp REPLAY EVENT TARGET_UNIT ATTACKER_UNIT');
const data = replay.parse(JSON.parse(gunzipSync(readFileSync(path)).toString()));
const prefix = data.events.filter(e => !e.voided && e.version <= Number(event));
const start = prefix.at(-1);
if (!start || start.version !== Number(event) || !start.after.layout || !start.after.firstPlayer) throw Error('Invalid checkpoint');
const state = start.after, owner = state.active, layouts = [state.layout!], missions = state.missions?.pack;
const turn = prefix.find(e => e.after.active === owner && e.after.round === state.round && e.after.phase === 0 && !e.after.preBattle)?.after ?? state;
const unit = (id: string) => id.split('-').slice(0, 2).join('-');
const get = (s: Snapshot, history: typeof prefix, actor: Seat) => candidates({state:playerView(s,actor),turnStart:playerView(turn,actor),
  layouts,missions,actor,autoFinish:true,profile:'territory',...decisionHistory(history,s,actor)});
const choices = get(state,prefix,owner);
const shot = choices.find(({action})=>action.type==='proposeShot' && unit(action.attacker)===initiator && unit(action.target)===target);
const hold = choices.find(({action})=>action.type==='request');
if (!shot || !hold) throw Error('The required attack and phase advance are not both available');
const run = (choice: typeof shot, seed: number) => withEvaluationSeed(seed,()=>{
  let s=state;
  const history=[...prefix];
  let replyActions=0;
  const apply = (actor:Seat,move:typeof shot)=>{
    try {
      const result=applyAction(s,history,actor,move.action,layouts,missions);
      s=result.state;
      history.push({version:history.at(-1)!.version+1,actor,after:s,voided:false,
        label:result.label+(move.reason?' · ИИ: '+move.reason:'')});
      if(actor!==owner&&!['request','approve'].includes(move.action.type)) replyActions++;
      return true;
    } catch(error) { if(error instanceof MatchError)return false;throw error; }
  };
  if (!apply(owner,choice)) return {status:'illegal',seed};
  for(let i=0;i<130&&!s.finished&&s.active===owner;i++){
    const reply=owner===1?2:1;
    const seats: Seat[]=s.phase===4?[reply,owner]:[owner,reply];
    if (!seats.some(seat=>get(s,history,seat).some(action=>apply(seat,action)))) return {status:'blocked',seed};
  }
  if(!s.finished&&s.active===owner)return {status:'timeout',seed};
  const points=(board:Snapshot,seat:Seat,k:'primary'|'secondary')=>board.scores?.[seat]?.[k]??0;
  const awards=(seat:Seat)=>points(s,seat,'primary')+points(s,seat,'secondary')-points(state,seat,'primary')-points(state,seat,'secondary');
  const enemy=owner===1?2:1;
  return {status:'complete',seed,ownVP:awards(owner),enemyVP:awards(enemy),margin:awards(owner)-awards(enemy),
    targetDead:!s.models?.some(m=>unit(m.id)===target&&m.wounds>0),replyActions};
});
const projected=missionTradeForecast({state,actor:owner,turnStart:turn,layouts,missions});
console.log(JSON.stringify({event:Number(event),actor:owner,target,initiator,forecastOnKill:projected?.(withoutTradeUnit(state,target)),
  trials:[514,1721,3103].map(seed=>({seed,shoot:run(shot,seed),endShooting:run(hold,seed)}))},null,2));
