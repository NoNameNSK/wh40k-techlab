import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {baseDistance,declareChargeIssue,eligibleChargeTargets} from '@techlab/protocol';
import {effectiveControl,verifiedChargeRoute} from '../apps/server/ai-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {rawDeclarationThreshold,singleLookupChargeThreshold} from './charge-declaration-audit.mjs';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';
const [file,atText,attacker,target,...fixtures]=process.argv.slice(2),at=Number(atText);
const unit=id=>id.split('-').slice(0,2).join('-');
const events=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(x=>!x.voided&&x.version<=at);
const s=events.at(-1).after,actor=s.active;
if(events.at(-1).version!==at||s.phase!==1||s.pending||s.preBattle)throw Error('Need open Movement fixture');
const group=(state,id)=>(state.models??[]).filter(m=>m.wounds>0&&m.position&&unit(m.id)===id);
const test=(name,board,actions)=>{
 const charge={...board,phase:3,pending:null};
 const models=group(charge,attacker),enemy=group(charge,target);
 const oc=effectiveControl(board).map(row=>row.controller);
 if(!models.length||!enemy.length)return {name,actions,unavailable:'No live models',oc};
 const gap=Math.min(...models.flatMap(a=>enemy.map(b=>baseDistance(a,b))));
 const nominal=Math.max(2,Math.ceil(gap-1-1e-7));
 const chance=sum=>Array.from({length:36},(_,i)=>Math.floor(i/6)+i%6+2).filter(value=>value>=sum).length/36;
 const issue=declareChargeIssue(charge,actor,models);
 const eligible=eligibleChargeTargets(charge,actor,models).has(target);
 const enemyKeys=new Set(charge.models.filter(m=>m.owner!==actor&&m.position&&m.wounds>0).map(m=>unit(m.id)));
 const startDeclaration=performance.now();
 const declaration=issue||!eligible?null:rawDeclarationThreshold(charge,actor,models,target);
 const declarationMs=performance.now()-startDeclaration;
 const startSingle=performance.now();
 const singleLookup=issue||!eligible?null:singleLookupChargeThreshold(charge,actor,models,target);
 const singleMs=performance.now()-startSingle;
 const startVerified=performance.now();
 const verified=issue||!eligible?undefined:verifiedChargeRoute(charge,models,[target],new Map([...enemyKeys].map(key=>[key,group(charge,key)])));
 return {name,actions,models:models.map(m=>[m.id,m.position]),targetName:enemy[0].unit,gap,nominal,nominalChance:chance(nominal),declaration,declarationChance:declaration===null?0:chance(declaration),declarationMs,singleLookup,singleMs,verifiedMs:performance.now()-startVerified,
   verified:verified?{firstLegal:verified.firstLegal,chance:verified.chance,directFighters:verified.directFighters,route:verified.route?.action}:null,
   issue:issue??null,eligible,oc};
};
const rows=[test('no added move before Charge',s,[])];
for(const name of fixtures){
 const raw=JSON.parse(readFileSync(name));
 if(raw.version!==at&&raw.beforeEvent!==at)throw Error('Mismatched movement recipe');
 const variants=raw.decision?[['actual',raw]]:[['control',raw.best.eight],['alternative',raw.primaryReference.all]];
 for(const [tag,pick] of variants){
  const actions=[pick.decision.action,...(pick.follow??[])];
  try{
    const post=withRecordedMatchRandom([],()=>actions.reduce((board,move)=>applyAction(board,[],actor,move,[s.layout],s.missions.pack).state,s),true);
    rows.push(post.pending?{name,tag,actions,unavailable:'Reaction must be settled'}:test(name.split('/').at(-1)+':'+tag,post,actions));
  }catch(e){
   if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;
   rows.push({name,tag,actions,rejected:e.message});
  }
 }
}
console.log(JSON.stringify({at,actor,attacker,target,rows,
 scope:'Movement endpoints verified by reducer; sampled Charge paths on that position before intervening Shooting or enemy decisions. Probabilities exclude discretionary rerolls.'},null,2));
