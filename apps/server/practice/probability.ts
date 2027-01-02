/** Distribution indexed by integer outcome. No access to a match or its RNG. */
import {woundThreshold} from '@techlab/protocol';

export type Distribution=readonly number[];
export const mean=(p:Distribution)=>p.reduce((a,v,i)=>a+i*v,0);
export const atLeast=(p:Distribution,n:number)=>p.slice(Math.max(0,Math.ceil(n))).reduce((a,b)=>a+b,0);
function mix(out:number[],p:Distribution,weight:number){
  for(let i=0;i<p.length;i++)out[i]=(out[i]??0)+p[i]*weight;
}
function add(a:Distribution,b:Distribution){
  const out=Array(a.length+b.length-1).fill(0) as number[];
  for(let i=0;i<a.length;i++)if(a[i])for(let j=0;j<b.length;j++)out[i+j]+=a[i]*b[j];
  return out;
}
function repeat(p:Distribution,n:number){
  let out=[1];
  for(let i=0;i<n;i++)out=add(out,p);
  return out;
}
export function dice(value:number|string):number[]{
  if(typeof value==='number'){
    if(!Number.isInteger(value)||value<0||value>500)throw Error('Invalid constant');
    return [...Array(value).fill(0),1];
  }
  const m=/^([1-9]|1[0-2])?D([36])(?:\+([1-9]|1\d|20))?$/.exec(value);
  if(!m)throw Error('Unsupported dice: '+value);
  const sides=Number(m[2]);
  return add(dice(Number(m[3]??0)),repeat([0,...Array(sides).fill(1/sides)],Number(m[1]??1)));
}
export function testRoll(kind:'advance'|'charge'|'battleShock',threshold:number,reroll=false,synapse=false){
  if(!Number.isFinite(threshold))throw Error('Invalid threshold');
  const p=atLeast(dice(kind==='advance'?'D6':kind==='battleShock'&&synapse?'3D6':'2D6'),threshold);
  return Math.min(1,reroll?p+(1-p)*p:p);
}

export interface Pool {
  attacks:number|string;copies?:number;bonus?:number;bonusDice?:string;hit:number|null;
  strength:number;toughness:number;save:number;invulnerable?:number;ap:number;
  damage:number|string;damageBonus?:number;remaining:number[];oc:number[];
  lethal?:boolean;sustained?:number|'D3';twin?:boolean;devastating?:boolean;criticalWound?:number;
  feelNoPain?:number;
}
const pass=(n:number)=>Math.max(0,7-Math.max(2,n))/6;
const coin=(p:number)=>[1-p,p];

/** Homogeneous defences, allocation in supplied order. Each unsaved attack
 * stops at the current model, even when it rolls excessive damage. */
export function forecast(x:Pool){
  const copies=x.copies??1;
  if([x.strength,x.toughness].some(n=>!Number.isInteger(n)||n<1)||
    [x.hit,x.invulnerable,x.criticalWound,x.feelNoPain].some(n=>n!=null&&(!Number.isInteger(n)||n<2||n>8))||
    !Number.isInteger(x.save)||!Number.isInteger(x.ap)||x.ap>0||x.attacks===0||x.damage===0)
    throw Error('Invalid attack characteristics');
  const total=x.remaining.reduce((n,w)=>n+w,0);
  if(!x.remaining.length||x.remaining.length!==x.oc.length||total>500||
    x.remaining.some(w=>!Number.isInteger(w)||w<1)||x.oc.some(n=>!Number.isFinite(n)||n<0)||
    !Number.isInteger(copies)||copies<1||copies>100)throw Error('Invalid pool');
  const counts=add(add(dice(x.attacks),dice(x.bonus??0)),dice(x.bonusDice??0));
  const extras=x.hit===null?[1]:dice(x.sustained??0);
  if((counts.length-1)*copies*extras.length>512)throw Error('Pool exceeds forecast budget');
  const saveFail=1-pass(Math.min(x.save-x.ap,x.invulnerable??7));
  const critical=pass(x.criticalWound??6);
  const wound=Math.max(critical,pass(woundThreshold(x.strength,x.toughness)));
  const ordinary=coin((wound*saveFail+(x.devastating?critical*(1-saveFail):0))*(x.twin?2-wound:1));
  // A lethal critical auto-wounds only on the original hit. Sustained hits still roll.
  const crit:number[]=[];
  for(let k=0;k<extras.length;k++)if(extras[k])
    mix(crit,add(x.lethal?coin(saveFail):ordinary,repeat(ordinary,k)),extras[k]);
  const hit=x.hit===null?1:Math.max(1/6,pass(x.hit));
  const criticalHit=x.hit===null?0:1/6;
  const one=[1-hit];
  mix(one,ordinary,hit-criticalHit);
  mix(one,crit,criticalHit);
  let power=[1];
  const perWeapon:number[]=[];
  for(let i=0;i<counts.length;i++){
    if(counts[i])mix(perWeapon,power,counts[i]);
    if(i<counts.length-1)power=add(power,one);
  }
  const packets=repeat(perWeapon,copies);
  const damage=add(dice(x.damage),dice(x.damageBonus??0));
  const effective:number[]=[];
  for(let d=0;d<damage.length;d++)if(damage[d])
    mix(effective,x.feelNoPain?repeat(coin(1-pass(x.feelNoPain)),d):dice(d),damage[d]);
  // State is cumulative actual wounds lost. Prefix boundaries encode casualties.
  const ends:number[]=[],dead:number[]=[],oc:number[]=[];
  let end=0,remainingOC=x.oc.reduce((a,b)=>a+b,0);
  for(const [i,hp] of x.remaining.entries()){
    end+=hp;
    for(let j=0;j<hp;j++){ends.push(end);dead.push(i);oc.push(remainingOC);}
    remainingOC-=x.oc[i];
  }
  ends.push(total);dead.push(x.remaining.length);oc.push(0);
  let state=[1];
  const loss:number[]=[];
  for(let i=0;i<packets.length;i++){
    if(packets[i])mix(loss,state,packets[i]);
    if(i+1===packets.length)break;
    const next=Array(total+1).fill(0) as number[];
    state.forEach((mass,h)=>{if(mass)effective.forEach((q,d)=>{next[Math.min(ends[h],h+d)]+=mass*q;});});
    state=next;
  }
  const casualties=Array(x.remaining.length+1).fill(0) as number[];
  loss.forEach((p,h)=>casualties[dead[h]]+=p);
  return {loss,casualties,expectedDamage:mean(loss),expectedKills:mean(casualties),
    expectedOC:loss.reduce((n,p,h)=>n+p*oc[h],0),wipe:loss[total]??0,
    rawDamage:mean(packets)*mean(damage)};
}
