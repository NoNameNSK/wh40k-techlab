import {styles,type Style} from './full-turn.ts';
import {utility} from './team-position.ts';

export type Heads=Record<Style,number[]>;
export type ReplyModel={
  baseline:number[]; extra:Heads; before:Heads;
};
export function replyFeatures(x:number[],seat:number,lineup:number,page:number){
  const [,late,first,margin,flags,army,risk,pressure]=x;
  return [...x,seat===1?1:-1,+ (lineup===1),+ (lineup===2),+ (page===10),+ (page===11),
    late*first,late*margin,first*flags,first*army,risk*pressure,flags*margin,late*late];
}
export function forecast(z:number[],model:ReplyModel){
  const baseline=Math.max(0,utility(model.baseline,z));
  const rank=styles.map(style=>{
    const reply=Math.max(0,baseline+utility(model.extra[style],z));
    // 'before' excludes VP scored by the opponent on their own turn.
    const gain=utility(model.before[style],z)-(reply-baseline);
    return {style,reply,gain};
  }).sort((a,b)=>b.gain-a.gain);
  return {baseline,rank};
}
