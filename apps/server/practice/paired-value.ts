// Paired target: change in final score margin after a single intervention.
// The source game seed is used for grouping only, never as an input.
export type Pair={seed:number;x:number[];delta:number};
export type EffectModel={format:1;training:number[];validation:number[];weights:number[];omissions:number[][]};
const width=11;
const valid=(x:number[])=>x.length===width&&x.every(Number.isFinite);
function score(x:number[],weights:number[]){
  if(!valid(x)||!valid(weights))throw Error('Invalid intervention features');
  return x.reduce((sum,v,i)=>sum+v*weights[i],0);
}
function fit(rows:Pair[],constrained:boolean){
  if(!rows.length)throw Error('No training pairs');
  const weights=Array<number>(width).fill(0);
  for(let step=0;step<80;step++)for(let i=0;i<width;i++){
    let num=0,den=8;
    for(const {x,delta} of rows){
      if(!Number.isFinite(delta))throw Error('Invalid outcome');
      const target=Math.max(-20,Math.min(20,delta));
      num+=x[i]*(target-score(x,weights)+weights[i]*x[i]);
      den+=x[i]*x[i];
    }
    // Extra objective pressure or higher attack success alone cannot hurt.
    const monotone=i===0||i===4||i===5||i===9||i===10;
    weights[i]=constrained&&monotone?Math.max(0,num/den):num/den;
  }
  return weights;
}
// Context may modulate a difference but cannot reward changing a command
// by itself. Swapping the two actions reverses every signed input.
export function contrasts(x:number[]){
  if(!valid(x))throw Error('Invalid intervention features');
  const [,charge,shot,late,margin,objectives,stage,threat,mission,attack,success]=x;
  return [late*objectives,late*stage,late*threat,margin*threat,charge*success,
    objectives,stage,threat,mission,attack,shot*success];
}
export function trainEffects(rows:Pair[],validation:number[],constrained=false):EffectModel{
  const train=rows.filter(r=>!validation.includes(r.seed));
  const training=[...new Set(train.map(r=>r.seed))].sort((a,b)=>a-b);
  if(training.length<2)throw Error('Need independent training games');
  return {format:1,training,validation,weights:fit(train,constrained),
    omissions:training.map(seed=>fit(train.filter(r=>r.seed!==seed),constrained))};
}
export type EffectMode='paired'|'stable'|'guarded';
export function acceptEffect(mode:EffectMode,kind:string,x:number[],gain:number,minimum:number){
  if(mode==='paired')return gain>0;
  if(gain<.5||minimum<=0)return false;
  // A lower immediate threat by itself can just mean retreating from a fight.
  if(mode==='guarded'&&kind==='reformUnit'&&x[5]<=0&&x[6]<=0&&x[8]<=0)return false;
  return true;
}
export function estimateEffect(model:EffectModel,x:number[]){
  if(model.format!==1||model.training.length<2||model.omissions.length!==model.training.length)
    throw Error('Invalid counterfactual model');
  const gain=score(x,model.weights);
  const estimates=model.omissions.map(weights=>score(x,weights));
  return {gain,minimum:Math.min(...estimates),maximum:Math.max(...estimates)};
}
