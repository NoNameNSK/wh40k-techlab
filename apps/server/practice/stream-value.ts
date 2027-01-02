import {contrasts,estimateEffect,trainEffects,type EffectModel} from './paired-value.ts';

export type OutcomePair={stream:number;base:number;alternative:number};
export type Intervention={seed:number;version:number;kind:string;x:number[];outcomes:OutcomePair[]};
export type StreamMode='streams'|'risk';
export function summarizePairs(pairs:OutcomePair[]){
  if(pairs.length<2||new Set(pairs.map(p=>p.stream)).size!==pairs.length)
    throw Error('Need distinct paired streams');
  if(pairs.some(p=>!Number.isSafeInteger(p.stream)||p.stream<0||p.stream>0xffffffff||
    !Number.isFinite(p.base)||!Number.isFinite(p.alternative)))throw Error('Invalid stream outcome');
  const changes=pairs.map(p=>p.alternative-p.base);
  const mean=changes.reduce((n,x)=>n+x,0)/pairs.length;
  const rate=(test:(p:OutcomePair)=>boolean)=>pairs.filter(test).length/pairs.length;
  return {mean,sd:Math.sqrt(changes.reduce((n,x)=>n+(x-mean)**2,0)/(pairs.length-1)),
    winBase:rate(p=>p.base>0),winAlternative:rate(p=>p.alternative>0),
    downside:rate(p=>p.alternative-p.base<=-10),upside:rate(p=>p.alternative-p.base>=10),
    mixed:changes.some(x=>x<0)&&changes.some(x=>x>0)};
}

type Neighbour=Omit<ReturnType<typeof summarizePairs>,'mixed'>&{kind:string;x:number[]};
export type StreamModel={format:1;count:number;value:EffectModel;neighbours:Neighbour[]};
export function fitStreams(rows:Intervention[],validation:number[]):StreamModel{
  const train=rows.filter(r=>!validation.includes(r.seed));
  const count=train[0]?.outcomes.length;
  if(!count||train.some(r=>r.outcomes.length!==count)||
    new Set(train.map(r=>r.seed+'-'+r.version)).size!==train.length)throw Error('Unbalanced or duplicate positions');
  // One row per position. All branches of a source match leave together.
  const neighbours=train.map(({kind,x,outcomes})=>{
    const {mean,sd,winBase,winAlternative,downside,upside}=summarizePairs(outcomes);
    return {kind,x,mean,sd,winBase,winAlternative,downside,upside};
  });
  const value=trainEffects(train.map(({seed,x},i)=>({seed,x:contrasts(x),delta:neighbours[i].mean})),validation,true);
  return {format:1,count,value,neighbours};
}

export function streamDecision(model:StreamModel,mode:StreamMode,kind:string,x:number[]){
  const e=streamEstimate(model,kind,x);
  if(!e)return;
  let reason='accepted';
  // In the wider search a small positive effect needs independent support
  // across omission fits and favourable outcomes in similar positions.
  const supported=mode==='risk'&&e.localGain>e.spread/2&&e.winAlternative>e.winBase;
  if(e.minimum<=0||e.gain<=0||(e.gain<.5&&!supported))reason='uncertain-gain';
  else if(kind==='reformUnit'&&x[5]<=0&&x[6]<=0&&x[8]<=0)reason='no-position-gain';
  else if(e.winAlternative<e.winBase-.05||e.downside>.33)reason='risk';
  else if(mode==='risk'&&e.localGain<=0)reason='no-local-support';
  return {...e,reason,changed:reason==='accepted'};
}

export function streamEstimate(model:StreamModel,kind:string,x:number[]){
  if(model.format!==1||model.count<2)throw Error('Invalid stream model');
  const effect=estimateEffect(model.value,contrasts(x));
  // Empirical rates from nearby interventions of the same family. Keep
  // original context for matching, signed differences for the VP model.
  const nearest=model.neighbours.filter(n=>n.kind===kind).map(n=>{
    const distance=n.x.reduce((d,v,i)=>d+(v-x[i])**2,0);
    return {n,w:1/(.25+distance)};
  }).sort((a,b)=>b.w-a.w).slice(0,6);
  if(!nearest.length)return;
  const total=nearest.reduce((v,r)=>v+r.w,0);
  const avg=(key:'winBase'|'winAlternative'|'downside'|'upside'|'sd'|'mean')=>
    nearest.reduce((v,r)=>v+r.n[key]*r.w,0)/total;
  return {...effect,localGain:avg('mean'),winBase:avg('winBase'),winAlternative:avg('winAlternative'),
    downside:avg('downside'),upside:avg('upside'),spread:avg('sd'),support:nearest.length};
}
