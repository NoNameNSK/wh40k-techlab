import { visibleToShooter, type Command, type Snapshot, type timedEnemyMarkOptions } from '@techlab/protocol';

type TimedMark = ReturnType<typeof timedEnemyMarkOptions>[number];
type MarkAction = Extract<Command['action'], {type:'markForTimedEffect'}>;

/** Only local practice replaces the human visibility assertion with the
 * referee's public model-to-unit sight test. The protocol option has already
 * established range, ownership, timing and other target restrictions. */
export function practiceBlightBombardmentOffer(state:Snapshot, option:TimedMark, local:boolean){
  if(!local||option.rule.rule!=='Blight Bombardment')return;
  const targets=new Map([...option.targets].filter(([target])=>
    (state.models??[]).some(member=>member.owner!==option.source.owner&&member.wounds>0&&!!member.position&&
      member.id.split('-').slice(0,2).join('-')===target&&visibleToShooter(state,option.source,member))));
  return {
    targets,
    targetless:targets.size===0,
    targetlessLabel:'нет видимых целей',
    command:(target?:string):MarkAction=>{
      if(target===undefined?targets.size!==0:!targets.has(target))throw Error('Invalid local Blight Bombardment choice');
      return {type:'markForTimedEffect',id:option.source.id,rule:'Blight Bombardment',...(target===undefined?{}:{target})};
    },
  };
}
