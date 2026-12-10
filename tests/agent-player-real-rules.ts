import { expect, type Page } from '@playwright/test';
import { baseDistance, enemyWithin, movementPhaseKey, objectiveControl, type ModelProfile, type Seat, type Snapshot } from '@techlab/protocol';

type Unit=NonNullable<Snapshot['models']>[number];
type Profile=ModelProfile;
type Weapon=NonNullable<Profile['weapons']>[number];
type Event={version:number;label:string;after:Snapshot};
type Read=()=>Promise<{events:Event[]}>;
type Log=(message:string)=>Promise<void>;
const latest=async(read:Read)=>(await read()).events.at(-1)!.after;
const targetSide=(side:Seat):Seat=>side===1?2:1;
const tags=(model:Unit,key:string)=>model.keywords?.some(k=>k.toLowerCase()===key.toLowerCase());
const matches=(text:string,variant:string)=>text.toLowerCase()===variant.toLowerCase();
const byName=(s:Snapshot,name:string,owner:Seat)=>s.models!.find(m=>m.name===name&&m.owner===owner&&m.wounds>0);
const alive=(s:Snapshot)=>s.models!.filter(model=>model.position&&model.wounds>0);
const group=(id:string)=>id.split('-').slice(0,2).join('-');
const league=()=>process.env.TECHLAB_PLAYER_LEAGUE==='1';
const nornObjectives=new Map<string,number>();

export function profile(s:Snapshot,m:Unit):Profile {
  const [,index,p]=m.id.split('-').map(Number);
  return s.armies![m.owner]![index].models[p];
}

export function synapse(s:Snapshot, model:Unit) {
  return model.owner===1&&alive(s).some(src=>src.owner===1&&
    (src.name==='The Swarmlord'&&baseDistance(src,model)<=9 || tags(src,'Synapse')&&baseDistance(src,model)<=6));
}

async function select(p:Page,m:Unit) {
  const token=p.getByLabel('Игровое поле').locator('[data-board-model="'+m.id+'"]');
  if(await token.getAttribute('aria-pressed')!=='true') await token.press('Enter',{timeout:7000});
  await expect(token).toHaveAttribute('aria-pressed','true');
}

export async function dice(read:Read,pages:[Page,Page],side:Seat,model:Unit|undefined,count:number) {
  if(count<=0)return [];
  const p=pages[side-1];
  const expand=p.getByRole('complementary',{name:'Панель кубов'}).getByRole('button',{name:'Развернуть',exact:true});
  if(await expand.isVisible())await expand.click();
  if(model)await select(p,model);
  else if(await p.getByRole('region',{name:'Кубики выбранной модели'}).isVisible()){
    const clear=p.getByRole('button',{name:'Снять выделение',exact:true});
    if(await clear.isVisible())await clear.click();
    const selected=p.getByLabel('Игровое поле').locator('[data-board-model][aria-pressed="true"]');
    if(await selected.count())await selected.first().press('Enter');
  }
  const dicePane=p.getByRole('region',{name:model?'Кубики выбранной модели':'Кубики на столе'});
  const prepared=dicePane.getByRole('status',{name:'Кубиков к броску'});
  const existing=Number.parseInt(await prepared.innerText(),10)||0;
  if(existing>count) {
    const hadPool=!!(await latest(read)).dicePools?.[side];
    const clear=dicePane.getByRole('button',{name:'Очистить',exact:true});
    await clear.click();
    await expect(prepared).toHaveText('0 D6');
    if(hadPool&&!!(await latest(read)).dicePools?.[side]){
      await expect.poll(async()=>{
        if(!(await latest(read)).dicePools?.[side])return true;
        if(!await clear.isEnabled())return false;
        await clear.click({timeout:300}).catch(()=>{});
        return !(await latest(read)).dicePools?.[side];
      }).toBe(true);
    }
  }
  let remain=existing>count?count:count-existing;
  for(const n of [20,15,10,5,4,3,2,1]) {
    while(remain>=n) {
      await dicePane.getByRole('button',{name:'Добавить '+n+' D6',exact:true}).press('Enter');
      remain-=n;
    }
  }
  await expect(prepared).toHaveText(count+' D6');
  const roll=dicePane.getByRole('button',{name:'Бросить',exact:true});
  await expect(roll).toBeEnabled();
  const before=(await read()).events.length;
  const stale=p.getByRole('alert').filter({hasText:'Состояние изменилось. Проверьте обновление и повторите действие'});
  await p.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await roll.click();
  let faces:number[]|undefined;
  const readFaces=async()=>(await read()).events.slice(before).find(e=>e.label.startsWith('Игрок '+side+' · ')&&
    e.label.includes(' · D6: ')&&e.after.dicePools?.[side]?.model===(model?.id??null))?.after.dicePools?.[side]?.dice.map(d=>d.value);
  for(let attempt=0;attempt<2;attempt++){
    try{
      await expect.poll(async()=>{
        faces=await readFaces();
        return faces?.length??(await stale.isVisible()?-1:undefined);
      }).toBe(count);
      break;
    }catch(error){
      faces=await readFaces();
      if(faces?.length===count)break;
      if(attempt||faces||!await stale.isVisible()){
        throw Error('Не получен бросок '+count+' D6 игрока '+side+', '+(model?.name??'стол')+
          '. Интерфейс: '+(await p.getByRole('alert').allTextContents()).join(' | '),{cause:error});
      }
      await roll.click();
    }
  }
  expect(faces).toHaveLength(count);
  return faces!;
}

async function wounds(read:Read,pages:[Page,Page],model:Unit,total:number) {
  const p=pages[model.owner-1];
  if(!total)return;
  await select(p,model);
  const remaining=p.getByRole('spinbutton',{name:'Осталось ран',exact:true});
  if(await remaining.isVisible()){
    const value=Math.max(0,model.wounds-total);
    await remaining.fill(String(value));
    await remaining.press('Enter');
    await expect.poll(async()=>(await latest(read)).models!.find(m=>m.id===model.id)!.wounds).toBe(value);
    return;
  }
  for(let left=model.wounds-1;left>=Math.max(0,model.wounds-total);left--){
    await p.getByRole('button',{name:'− рана',exact:true}).press('Enter');
    await expect.poll(async()=>(await latest(read)).models!.find(m=>m.id===model.id)!.wounds).toBe(left);
  }
}

function onFootprint(s:Snapshot,m:Unit) {
  const p=m.position!;
  return Boolean(s.layout!.terrainAreas?.some(poly=>poly.reduce((inside,a,i)=>{
    const b=poly[(i+1)%poly.length];
    return (a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x?!inside:inside;
  },false)));
}

function woundLimit(strength:number,toughness:number) {
  return strength>=2*toughness?2:strength>toughness?3:strength===toughness?4:strength*2<=toughness?6:5;
}

async function rollCharacteristic(read:Read,pages:[Page,Page],m:Unit,value:Weapon['attacks'],bonus=0) {
  if(typeof value==='number') return {total:value+bonus,faces:[] as number[]};
  const [_,n,sides,plus]=/^(\d*)D([36])(?:\+(\d+))?$/.exec(value)!;
  const faces=await dice(read,pages,m.owner,m,Number(n)||1);
  return {total:faces.reduce((sum,face)=>sum+(sides==='3'?Math.ceil(face/2):face),bonus+(Number(plus)||0)),faces};
}

async function deadly(read:Read,pages:[Page,Page], dead:Unit, log:Log, triggerFace?:number) {
  const state=await latest(read);
  const raw=profile(state,dead).rules?.find(rule=>/^Deadly Demise /i.test(rule));
  if(!raw)return;
  const damage=raw.slice('Deadly Demise '.length);
  const face=triggerFace??(await dice(read,pages,dead.owner,undefined,1))[0];
  await log(dead.name+' Deadly Demise: '+face+(face===6?', сработало.':', не сработало.'));
  if(face===6){
    for(const model of alive(await latest(read)).filter(m=>m.id!==dead.id&&baseDistance(m,dead)<=6)){
      const value=Number(damage)||await dice(read,pages,dead.owner,undefined,1)
        .then(r=>damage==='D3'?Math.ceil(r[0]/2):r[0]+(damage==='D6+2'?2:0));
      await wounds(read,pages,model,value);
      await log('Deadly Demise '+dead.name+' · '+model.name+' получает '+value+' смертельных ран.');
      if((await latest(read)).models!.find(m=>m.id===model.id)!.wounds===0)await deadly(read,pages,model,log);
    }
  }
  if(league()&&dead.name==='Canis Rex'){
    await log('ПАУЗА: Using Sir Hekhtur. Потеря модели Canis Rex ещё не уничтожает отряд.');
    throw Error('Обязательна экстренная высадка Sir Hekhtur. Сохраните комнату и доступы, пока не появится поддержка.');
  }
}

function damageProfile(m:Unit) {
  if(m.name==='Knight Castellan')return 10;
  if(['Canis Rex','Knight Crusader','Knight Errant'].includes(m.name))return 9;
  if(m.name.startsWith('Norn ')||m.name==='Armiger Warglaive')return 5;
  return m.name==='Defiler'?6:m.name==='Tyrannofex'?5:m.name==='Exocrine'?5:m.name==='Haruspex'?5:m.name==='Maulerfiend'?4:0;
}

export function assignSingularPurpose(model:Unit,index:number) {
  if(model.name.startsWith('Norn ')) nornObjectives.set(model.id,index);
}

export async function syncLeagueOC(read:Read,pages:[Page,Page],log:Log) {
  if(!league())return;
  const s=await latest(read);
  const modelAreas=objectiveControl(s.layout!,s.models!.map(m=>({...m,oc:Math.max(1,m.oc),battleShocked:false})));
  for(const model of alive(s)){
    const base=profile(s,model).oc??0;
    const norn=nornObjectives.get(model.id);
    let oc=base;
    if(norn!==undefined&&modelAreas[norn]?.contributing.includes(model.id))oc=15;
    if(model.owner===1&&tags(model,'Monster')&&model.wounds===model.maxWounds&&!model.battleShocked)oc+=2;
    if(model.owner===2&&damageProfile(model)>0&&model.wounds<=damageProfile(model))oc=Math.max(0,oc-(model.name.startsWith('Armiger')?3:5));
    if(oc===model.oc)continue;
    const p=pages[model.owner-1];
    await select(p,model);
    await p.getByLabel('Текущий OC',{exact:true}).fill(String(oc));
    await p.getByLabel('Текущий OC',{exact:true}).press('Tab');
    await expect.poll(async()=>(await latest(read)).models!.find(m=>m.id===model.id)?.oc).toBe(oc);
    await log(model.name+' · OC '+model.oc+' → '+oc+' (порог повреждений, Enraged Behemoths или Singular Purpose).');
  }
}

export function weaponChoices(s:Snapshot, actor:Unit, target:Unit, melee:boolean) {
  const weapons=profile(s,actor).weapons!;
  const get=(type:string)=>weapons.find(w=>w.name===type);
  if(melee){
    let main=weapons.filter(w=>!w.range&&!w.keywords.some(k=>matches(k,'Extra Attacks')));
    const metric=(w:Weapon)=>(typeof w.attacks==='number'?w.attacks:4)*(typeof w.damage==='number'?w.damage:3)*
      (7-woundLimit(w.strength+(synapse(s,actor)?1:0),profile(s,target).toughness!))*(6+(-w.ap));
    main=main.sort((a,b)=>metric(b)-metric(a));
    return [...main.slice(0,1),...weapons.filter(w=>!w.range&&w.keywords.some(k=>matches(k,'Extra Attacks')))];
  }
  const range=baseDistance(actor,target);
  if((target.name==='Lucius the Eternal'||profile(s,target).rules?.includes('Lone Operative'))&&range>12)return [];
  let shooting=weapons.filter(w=>w.range!==null && range<=w.range &&
    !/Supercharge|Frag/.test(w.name));
  if(league()) {
    const grouped=new Map<string,Weapon>();
    for(const candidate of shooting){
      const key=candidate.name.split(' – ')[0];
      const existing=grouped.get(key);
      if(!existing||candidate.strength>=existing.strength)grouped.set(key,candidate);
    }
    shooting=[...grouped.values()];
  }
  if(actor.name==='Lord Exultant') return shooting.filter(w=>w===get('Plasma pistol – Standard')||w===get('Bolt Pistol'));
  return shooting;
}

async function inflictGroup(read:Read,pages:[Page,Page],target:Unit,rolls:number[],log:Log) {
  let lost=0;
  for(const amount of rolls){
    if(!amount)continue;
    const current=alive(await latest(read)).filter(model=>group(model.id)===group(target.id))
      .sort((a,b)=>Number(b.wounds<b.maxWounds)-Number(a.wounds<a.maxWounds));
    if(!current.length)break;
    const model=current[0];
    lost+=Math.min(model.wounds,amount);
    await wounds(read,pages,model,amount);
    if(model.wounds<=amount)await deadly(read,pages,model,log);
  }
  return lost;
}

export async function manualAttacks(read:Read,pages:[Page,Page],actor:Unit,target:Unit,melee:boolean,log:Log,
  continuation?: {name:string;oathHit:boolean;hits?:number[]}) {
  const started=await latest(read);
  const weapons=weaponChoices(started,actor,target,melee).filter(w=>!continuation||w.name===continuation.name);
  const defending=profile(started,target);
  const t=defending.toughness!;
  const targetCover=!melee&&onFootprint(started,target)&&(tags(target,'Infantry')||tags(target,'Beasts')||tags(target,'Swarm'));
  const turn=started.round+':'+started.active;
  const observed=manualEffects.get(turn)??{exocrine:new Set<string>(),psychophage:new Set<string>()};
  manualEffects.set(turn,observed);
  let scoredHit=false, destroyed=false;
  let oathHit=continuation?.oathHit??false, oathWound=false;
  for(const weapon of weapons) for(let copy=0;copy<weapon.count;copy++){
    const s=await latest(read);
    const targets=alive(s).filter(m=>group(m.id)===group(target.id));
    if(!targets.length)break;
    const remaining=targets.find(m=>m.id===target.id)??targets[0];
    const keywords=weapon.keywords.map(k=>k.toLowerCase());
    const has=(key:string)=>keywords.includes(key);
    const strength=weapon.strength+(melee&&synapse(s,actor)?1:0);
    const wlim=woundLimit(strength,t);
    const torrent=has('torrent');
    const sustained=Number(keywords.find(k=>k.startsWith('sustained hits '))?.split(' ').at(-1))||0;
    const cover=targetCover&&!has('ignores cover');
    const damaged=actor.wounds<=damageProfile(actor)&&damageProfile(actor)>0;
    const revelations=actor.name==='Defiler'&&remaining.wounds*2>=target.maxWounds;
    const glutton=actor.name==='Maulerfiend'&&actor.wounds<actor.maxWounds;
    const frenzy=melee&&actor.name==='Psychophage'&&remaining.wounds<remaining.maxWounds;
    const enrage=league()&&actor.owner===1&&tags(actor,'Monster')&&actor.wounds<actor.maxWounds;
    const rain=league()&&actor.name==='Knight Castellan'&&onFootprint(s,remaining);
    const nearEngagement=!melee&&enemyWithin(actor,actor.position!,actor.angle??0,s.models!,2,5);
    const mod=Math.min(1,Math.max(-1,Number(revelations)+Number(glutton)+Number(frenzy)+Number(enrage)+Number(rain)+Number(has('heavy')&&
      (actor.movementUsed?.phase!==[s.round,s.active,1].join(':')||(actor.movementUsed?.distance??0)<=3))-
      Number(damaged)-Number(nearEngagement)));
    const hlim=Math.max(2,Math.min(6,(weapon.hit??2)+Number(cover)));
    const blast=has('blast')?Math.floor(started.models!.filter(m=>m.wounds>0&&group(m.id)===group(target.id)).length/5):0;
    const roll=await rollCharacteristic(read,pages,actor,weapon.attacks,blast);
    const hitDice=torrent?[]:continuation?.hits??await dice(read,pages,actor.owner,actor,roll.total);
    const goodHit=(d:number)=>d===6||d!==1&&d+mod>=hlim;
    const skilled=actor.name==='Lucius the Eternal'&&(tags(target,'Character')||tags(target,'Monster')||tags(target,'Walker'));
    const hitRerolls=hitDice.filter(d=>skilled&&!goodHit(d)||actor.owner===1&&observed.exocrine.has(target.id)&&d===1);
    if(league()&&actor.owner===2&&tags(actor,'Imperial Knights')&&!oathHit&&hitDice.some(d=>!goodHit(d))){
      hitRerolls.push(hitDice.find(d=>!goodHit(d))!);
      oathHit=true;
    }
    const hitsRe=await dice(read,pages,actor.owner,actor,hitRerolls.length);
    const hits=torrent?roll.total:[...hitDice,...hitsRe].reduce((sum,d)=>sum+(goodHit(d)?1:0)+(d===6?sustained:0),0);
    const charge=s.charges?.[actor.id.split('-').slice(0,2).join('-')];
    const lance=Number(melee&&has('lance')&&charge?.successful&&charge.phase===[s.round,s.active,3].join(':'));
    const critical=keywords.includes('anti-psyker 4+')&&tags(target,'Psyker')?4:6;
    const wmod=Math.min(1,lance+Number((glutton||enrage)&&actor.wounds*2<actor.maxWounds)+Number(frenzy&&remaining.wounds*2<remaining.maxWounds));
    const goodWound=(d:number)=>d!==1&&(d>=critical||d+wmod>=wlim);
    const raw=await dice(read,pages,actor.owner,actor,hits);
    let toReroll=has('twin-linked')||skilled?raw.filter(d=>!goodWound(d)).length:0;
    if(league()&&actor.owner===2&&tags(actor,'Imperial Knights')&&!oathWound&&!toReroll&&raw.some(d=>!goodWound(d))){
      toReroll=1;
      oathWound=true;
    }
    const repeated=await dice(read,pages,actor.owner,actor,toReroll);
    const woundsDice=[...raw,...repeated].filter(goodWound);
    const mortal=woundsDice.filter(d=>has('devastating wounds')&&d>=critical).length;
    const biostim=melee&&actor.owner===1&&observed.psychophage.has(target.id);
    const rangedOnly=defending.rules?.includes('Invulnerable save against ranged attacks only');
    const invulnerable=defending.rules?.includes('Synaptoprescience') ? 4 : defending.invulnerable??Infinity;
    const slim=Math.min(defending.save!-weapon.ap+Number(biostim),melee&&rangedOnly?Infinity:invulnerable);
    const saves=await dice(read,pages,target.owner,remaining,woundsDice.length-mortal);
    const failed=saves.filter(d=>d===1||d<slim).length;
    const melta=Number(keywords.find(k=>k.startsWith('melta '))?.split(' ').at(-1))||0;
    const dmg:number[]=[];
    for(let i=0;i<failed+mortal;i++)dmg.push((await rollCharacteristic(read,pages,actor,weapon.damage,
      weapon.range&&baseDistance(actor,target)<=weapon.range/2?melta:0)).total);
    if(remaining.name==='Tyrannofex'&&!resilienceUsed&&dmg.length&&
      (Math.max(...dmg)>=4||dmg.reduce((a,b)=>a+b,0)>=remaining.wounds)){
      const index=dmg.indexOf(Math.max(...dmg));
      const stopped=dmg[index];
      dmg[index]=0;
      resilienceUsed=true;
      await log('Resilient Organism · Tyrannofex обращает '+stopped+' урона одной атаки в 0 (раз за бой).');
    }
    const total=dmg.reduce((a,b)=>a+b,0);
    const norn=nornObjectives.get(remaining.id);
    const nornFnp=norn!==undefined&&objectiveControl(s.layout!,s.models!)[norn]?.contributing.includes(remaining.id);
    const fnp=nornFnp||profile(s,target).rules?.some(x=>/^Feel No Pain 5\+$/i.test(x)) ? await dice(read,pages,target.owner,remaining,total) : [];
    const applied=total-fnp.filter(d=>d>=5).length;
    const multi=league()&&started.models!.filter(m=>group(m.id)===group(target.id)).length>1;
    const lost=multi?await inflictGroup(read,pages,remaining,dmg,log):Math.min(remaining.wounds,applied);
    if(!multi)await wounds(read,pages,remaining,applied);
    await log(actor.name+' → '+target.name+' · '+weapon.name+' · A '+roll.total+(roll.faces.length?' ['+roll.faces+']':'')+
      ', попадания '+hits+' ['+hitDice+(hitsRe.length?' пер. '+hitsRe:'')+'], S'+strength+' против T'+t+
      ', ранения '+woundsDice.length+' ['+raw+(repeated.length?' пер. '+repeated:'')+'], спасение '+slim+'+ ['+saves+
      '], урон '+dmg.join('+')+(fnp.length?' FNP ['+fnp+']':'')+', потеряно '+lost+' W.');
    scoredHit ||= hits>0;
    if(!multi&&remaining.wounds<=applied) {
      destroyed=true;
      await deadly(read,pages,remaining,log);
    }
  }
  if(!melee&&scoredHit&&actor.name==='Exocrine') {
    observed.exocrine.add(target.id);
    await log('Symbiotic Targeting · '+target.name+' получает переброс единиц на попадание Tyranids в этой фазе.');
  }
  if(!melee&&scoredHit&&actor.name==='Psychophage') {
    observed.psychophage.add(target.id);
    await log('Bio-stimulus · '+target.name+' получает дополнительный AP от ближних атак Tyranids в этом ходу.');
  }
  if(melee&&destroyed&&actor.name==='Haruspex') {
    await log('Grisly Spectacle · противники в 6″ проходят Battle-shock.');
    for(const enemy of alive(await latest(read)).filter(m=>m.owner!==actor.owner&&baseDistance(m,actor)<=6)){
      await rosterShock(read,pages,await latest(read),enemy,log,true,0);
    }
  }
}

export async function finishErrantRoundFive(read:Read,pages:[Page,Page],log:Log) {
  const state=await latest(read);
  const actor=state.models!.find(m=>m.id==='2-3-0-0')!;
  const target=alive(state).find(m=>group(m.id)==='1-12')!;
  const recorded=(await read()).events;
  const prefix=recorded.find(e=>e.version===643);
  if(!prefix||state.round!==5||state.phase!==2||!prefix.label.endsWith('D6: 4, 3')){
    throw new Error('Не совпал сохранённый бросок двух успешных ранений Stormspear.');
  }
  const stormCompleted=recorded.find(e=>e.version===645)?.label.endsWith('D6: 4, 6');
  if(!stormCompleted){
    const saves=await dice(read,pages,1,target,2);
    const failed=saves.filter(d=>d<4).length;
    const rocket=profile(state,actor).weapons!.find(w=>w.name==='Stormspear rocket pod')!;
    const damage:number[]=[];
    for(let i=0;i<failed;i++)damage.push((await rollCharacteristic(read,pages,actor,rocket.damage)).total);
    const lost=await inflictGroup(read,pages,target,damage,log);
    await log('Восстановлен незавершённый выстрел Errant Stormspear по Zoanthropes. Из события 643: два успешных ранения [4,3]. Сейвы '+saves.join(', ')+', урон '+damage.join('+')+', потеряно '+lost+' W.');
  }
  const remaining=alive(await latest(read)).find(m=>group(m.id)==='1-12');
  if(!remaining)return;
  const thermalHits=recorded.find(e=>e.version===648)?.label.endsWith('D6: 6, 6, 1');
  if(!thermalHits){
    await manualAttacks(read,pages,actor,remaining,false,log,{name:'Thermal cannon',oathHit:true});
    return;
  }
  if(recorded.find(e=>e.version===649)?.label.endsWith('D6: 3, 6')&&
      recorded.find(e=>e.version===650)?.label.endsWith('D6: 4, 6')){
    await log('Thermal cannon Errant по Zoanthropes: ранее сохранённые события 646/648/649/650 дают A3, попадания 6,6,1, ранения 3,6, оба сейва 4,6. Потерь нет.');
    return;
  }
  const attempted=await dice(read,pages,2,actor,2);
  const repeat=attempted.includes(1)?await dice(read,pages,2,actor,1):[];
  const successes=[...attempted,...repeat].filter(x=>x>=2).length;
  const saves=await dice(read,pages,1,remaining,successes);
  const damage=await dice(read,pages,2,actor,saves.filter(x=>x<4).length);
  const melta=baseDistance(actor,remaining)<=12?6:0;
  const lost=await inflictGroup(read,pages,remaining,damage.map(x=>x+melta),log);
  await log('Продолжен Thermal cannon Errant по Zoanthropes. Из событий 646/648: A 3, попадания [6,6,1]. Ранения '+attempted.join(', ')+
    (repeat.length?' с перебросом '+repeat:'')+', сейвы '+saves.join(', ')+', потеряно '+lost+' W.');
}

export async function finishEmissaryDemise(read:Read,pages:[Page,Page],log:Log) {
  const { events }=await read();
  const trigger=events.find(e=>e.version===702);
  const first=events.find(e=>e.version===705);
  if(!trigger?.label.endsWith('Стол · D6: 6')||!first?.label.endsWith('Winged Hive Tyrant · 3')||
      events.at(-1)?.version!==705)throw Error('Не совпали контрольные события взрыва Norn Emissary.');
  for(const id of ['1-3-0-0','1-7-0-0','2-3-0-0']){
    const target=(await latest(read)).models!.find(m=>m.id===id)!;
    const [die]=await dice(read,pages,1,undefined,1);
    const damage=Math.ceil(die/2);
    await wounds(read,pages,target,damage);
    await log('Deadly Demise Norn Emissary · '+target.name+' получает '+damage+' смертельных ран (D3, D6 '+die+').');
  }
}

const manualEffects=new Map<string,{exocrine:Set<string>;psychophage:Set<string>}>();
let resilienceUsed=false;

export async function rosterShock(read:Read,pages:[Page,Page],state:Snapshot,
  model:Unit,log:Log,shadow=false,explicitModifier?:number) {
  const p=pages[model.owner-1];
  const diceFaces=await dice(read,pages,model.owner,model,synapse(state,model)?3:2);
  const modifier=explicitModifier??(-Number(shadow&&alive(state).some(m=>m.owner===1&&tags(m,'Synapse')&&baseDistance(m,model)<=6))-
    Number(shadow&&league()&&alive(state).some(m=>m.owner===1&&m.name==='Neurotyrant')));
  const ld=profile(state,model).leadership!;
  const failed=diceFaces.reduce((a,b)=>a+b,modifier)<ld;
  // A success outside the Battle-shock step doesn't remove an existing condition.
  const current=shadow&&!failed?!!model.battleShocked:failed;
  if(current!==!!model.battleShocked) {
    await p.getByLabel('Боевой шок отряда').press('Space');
    await expect.poll(async()=>!!(await latest(read)).models!.find(m=>m.id===model.id)?.battleShocked).toBe(current);
  }
  await log(model.name+' · '+(shadow?'Shadow in the Warp':'Battle-shock')+' '+diceFaces.join('+')+(modifier?'−1':'')+
    ' против Ld '+ld+', '+(failed?'OC 0':'тест пройден')+'.');
}

export function partialUnits(s:Snapshot){
  return alive(s).filter(m=>m.owner===s.active&&(m.battleShocked||m.wounds*2<=m.maxWounds)&&
    s.battleShockChanges?.[m.id.split('-').slice(0,2).join('-')]?.phase!==movementPhaseKey(s));
}
