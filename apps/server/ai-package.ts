import { z } from 'zod';
import { initial } from '@techlab/protocol';
import { auditTournament, hashSchema, tournamentSchema } from '../../scripts/ai-tournament.ts';
import { policyFingerprint as hash } from './ai-evaluation-version.ts';
import { movementFeatures, shootingWeights, tacticalPolicySchema, type TacticalPolicy } from './ai-tactical-policy.ts';
import { candidates } from './ai-policy.ts';
import { practiceRoster } from './ai-presets.ts';
import { applyAction } from './match.ts';

const factor=z.number().min(.5).max(2);
const pressure=z.number().min(0).max(2);
export const changeSchema=z.discriminatedUnion('group',[
  z.strictObject({group:z.literal('shootingWeights'),value:shootingWeights}),
  z.strictObject({group:z.literal('movementWeights'),value:z.strictObject({
    mission:factor,concealment:factor,safety:factor,territory:factor,role:factor,nextTurn:factor})}),
  z.strictObject({group:z.literal('deploymentPressure'),value:pressure}),
  z.strictObject({group:z.literal('attackPressure'),value:pressure}),
]);
type Group=z.infer<typeof changeSchema>['group'];
export function policyVariant(base:TacticalPolicy,group:Group,value:TacticalPolicy[Group]) {
  const next=tacticalPolicySchema.parse({...base,[group]:value});
  if(group==='movementWeights'){
    if(movementFeatures.every(k=>(next.movementWeights?.[k]??1)===(base.movementWeights?.[k]??1))) return base;
    next.movementWeights=Object.fromEntries(movementFeatures.map(k=>[k,next.movementWeights?.[k]??1]));
  } else if(group==='shootingWeights'){
    if(!next.shootingWeights) throw Error('Missing shooting weights');
    if(Object.entries(next.shootingWeights).every(([k,v])=>v===(base.shootingWeights?.[k as keyof typeof next.shootingWeights]??0))) return base;
  } else if(next[group]===base[group]) return base;
  next.version='trained-'+hash(next).slice(0,20);
  return next;
}
export const validationSchema=z.strictObject({seeds:z.int(),train:z.int(),complete:z.boolean(),changed:z.boolean(),
  independent:z.array(z.strictObject({replay:hashSchema,before:z.number(),after:z.number()}))});
export type Validation=z.infer<typeof validationSchema>;
export function eligible(v:Validation) {
  const rows=v.independent;
  return v.changed && v.complete && v.seeds>=3 && v.train>=4 && rows.length>=4 &&
    new Set(rows.map(x=>x.replay)).size>=2 &&
    rows.every(x=>Number.isFinite(x.before) && Number.isFinite(x.after) && x.after+0.05+1e-10>=x.before) &&
    rows.reduce((s,r)=>s+r.after-r.before,0)>1e-10;
}
const common={id:z.uuid(),generation:z.int().nonnegative(),serial:z.int().positive(),rules:hashSchema,
  base:hashSchema,target:hashSchema,tournament:tournamentSchema};
export const packageSchema=z.discriminatedUnion('kind',[
  z.strictObject({...common,kind:z.literal('release'),change:changeSchema,evidence:validationSchema}),
  z.strictObject({...common,kind:z.literal('audit')})
]);
export type Package=z.infer<typeof packageSchema>;
export function verifyPackage(raw:unknown,base:TacticalPolicy,previous:TacticalPolicy|undefined,rules:string) {
  const item=packageSchema.parse(raw);
  if(hash(base)!==item.base||item.rules!==rules) throw Error('incompatible-base');
  if(item.kind==='release'&&!eligible(item.evidence)) throw Error('invalid-validation');
  const target=item.kind==='audit'?previous:policyVariant(base,item.change.group,item.change.value);
  if(!target||hash(target)!==item.target||item.base===item.target) throw Error('invalid-target');
  const audit=auditTournament(item.tournament,target,base,rules);
  if(!audit.valid||item.kind==='release'&&!audit.passed) throw Error('failed-tournament');
  return {item,target,audit};
}
export async function probePolicy(policy:TacticalPolicy) {
  let state=structuredClone(initial);
  for(const actor of [1,2] as const) {
    const roster=await practiceRoster(actor===1?'tyranids':'knights');
    const [choice]=candidates({actor,roster,state,turnStart:state,layouts:[],profile:'territory',tacticalPolicy:policy});
    if(choice?.action.type!=='setRoster') throw Error('policy-probe');
    state=applyAction(state,[],actor,choice.action).state;
  }
}
