import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { movementCharacteristic, modelInObjectiveRange } from '@techlab/protocol';
import { effectiveControl } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';
const [path,version,indexText,unit,prep]=process.argv.slice(2);
const index=Number(indexText);
const {events}=JSON.parse(zstdDecompressSync(readFileSync(path)));
let state=events.find(e=>!e.voided&&e.version===Number(version))?.after;
if(state?.phase!==1||state.pending||!state.layout?.objectives[index])throw Error('Need a valid Movement state');
const play=(from,action)=>withRecordedMatchRandom([],()=>applyAction(from,[],from.active,action,[from.layout],from.missions?.pack).state,true);
if(prep)state=play(state,JSON.parse(readFileSync(prep)).best.eight.decision.action);
const model=state.models.find(m=>m.id.startsWith(unit+'-')&&m.position&&m.wounds>0);
if(!model)throw Error('Missing actor');
const tested={geometric:0,legal:0,ownership:0,errors:{},witnesses:[]};
const site=state.layout.objectives[index],limit=movementCharacteristic(state,model,true);
for(const d of [.05,.08,.12,.25,.4,.65,.85,1,1.5,2].filter(x=>x<limit)){
 for(let j=0;j<48;j++){
   const angle=Math.PI*j/24,position={x:model.position.x+Math.cos(angle)*d,y:model.position.y+Math.sin(angle)*d,z:model.position.z};
   if(!modelInObjectiveRange({...model,position},site))continue;
   if(tested.geometric>=96)break;
   tested.geometric++;
   const action={type:'moveUnit',id:model.id,position};
   try{
    const after=play(state,action);tested.legal++;
    if(effectiveControl(after)[index]?.controller===state.active){
      tested.ownership++;
      if(tested.witnesses.length<4)tested.witnesses.push({d,action});
    }
   }catch(error){
    if(!(error instanceof MatchError||error instanceof UnrecordedMatchRoll))throw error;
    tested.errors[error.message]=(tested.errors[error.message]??0)+1;
   }
 }
 if(tested.geometric>=96)break;
}
console.log(JSON.stringify({event:Number(version),actor:state.active,objective:site.name,unit,base:effectiveControl(state)[index],tested},null,2));
