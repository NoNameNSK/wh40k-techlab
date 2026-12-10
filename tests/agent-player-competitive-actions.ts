import { expect, type Page } from '@playwright/test';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { advanceFor, baseDistance, currentFightMovement, declareChargeIssue, enemyWithin, fightOrder, fitsBattlefield,
  inMeleeRange, movementPhaseKey, movementSpent, objectiveControl, overlapsAt, validateTerrain, type Roster, type Seat, type Snapshot } from '@techlab/protocol';
import { commitModelPosition, declareChargeOnBoard } from './agent-player-combat-actions';
import { assignSingularPurpose, finishEmissaryDemise, finishErrantRoundFive, manualAttacks, partialUnits, rosterShock, syncLeagueOC, weaponChoices } from './agent-player-real-rules';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Event = { version: number; label: string; after: Snapshot };
type Read = () => Promise<{ events: Event[] }>;
const foe = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unit = (id: string) => id.split('-').slice(0,2).join('-');
const latest = async (read: Read) => (await read()).events.at(-1)!.after;
const click = (p: Page, name: string) => p.getByRole('button', {name,exact:true}).click({timeout:8000});

export function competitiveArmies(): Roster[] {
  return ['Янтарь', 'Лазурь'].map(side => [
    { name:'Гарнизон', movement:8, wounds:6, oc:4, ranged:3, hit:4, damage:1, melee:2, kind:'INFANTRY' },
    { name:'Фланговый дозор', movement:11, wounds:7, oc:3, ranged:4, hit:3, damage:1, melee:3, kind:'INFANTRY' },
    { name:'Штурмовой клин', movement:10, wounds:8, oc:4, ranged:3, hit:3, damage:1, melee:5, kind:'INFANTRY' },
    { name:'Бронемашина', movement:10, wounds:12, oc:4, ranged:5, hit:3, damage:2, melee:4, kind:'VEHICLE' },
    { name:'Разведка', movement:12, wounds:6, oc:3, ranged:3, hit:3, damage:1, melee:3, kind:'INFANTRY' },
  ].map(p => ({
    name: side+' · '+p.name, models: [{
      name: side+' · '+p.name, count:1, movement:p.movement, wounds:p.wounds, oc:p.oc,
      toughness:p.kind==='VEHICLE'?7:5, save:p.kind==='VEHICLE'?3:4, leadership:6,
      footprint:{shape:'round',diameter:p.kind==='VEHICLE'?50:32}, keywords:[p.kind],
      weapons:[
        {name:p.kind==='VEHICLE'?'Автопушка':'Карабин',count:1,range:p.kind==='VEHICLE'?32:24,attacks:p.ranged,
          hit:p.hit,strength:p.kind==='VEHICLE'?8:6,ap:p.kind==='VEHICLE'?-2:-1,damage:p.damage,keywords:[]},
        {name:'Ударное оружие',count:1,range:null,attacks:p.melee,hit:3,strength:6,ap:-1,damage:p.kind==='VEHICLE'?2:1,keywords:[]},
      ],
    }],
  })));
}

function home(s: Snapshot, player: Seat) {
  return s.layout!.objectives.findIndex(o=>o.name.startsWith('Домашняя цель '+(s.setup!.defender===player?'защитника':'атакующего')));
}

function goals(s: Snapshot, model: Model) {
  const objectives = s.layout!.objectives;
  const own = home(s,model.owner);
  const closest = objectives.map((o,index)=>({o,index})).filter(({o})=>o.name.startsWith('Цель расширения'))
    .sort((a,b)=>distance(a.o.marker!,objectives[own].marker!)-distance(b.o.marker!,objectives[own].marker!))[0].index;
  const central = objectives.findIndex(o=>o.name.startsWith('Центральная'));
  return [own,closest,central,central,closest,central,closest];
}

const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
const role = (model: Model) => Number(model.id.split('-')[1]);
const tactic = () => process.env.TECHLAB_LEAGUE_TACTIC;
const knightTactic = () => process.env.TECHLAB_LEAGUE_KNIGHTS_TACTIC??'asset-baseline';
const keepSecondCentralThreat = () => ['central-redundancy','quarter-pressure','late-shadow'].includes(tactic()??'');
const pressureThirdQuarter = () => ['quarter-pressure','late-shadow'].includes(tactic()??'');

function assignedGoal(s: Snapshot, model: Model) {
  const desired=goals(s,model);
  if(keepSecondCentralThreat()&&model.owner===1&&
    (model.name==='Norn Assimilator'||model.name==='Norn Emissary'&&role(model)===9)){
    return s.layout!.objectives.findIndex(o=>o.name.startsWith('Центральная'));
  }
  return desired[role(model)%desired.length];
}

export function deploymentPriority(s: Snapshot, model: Model, point: Point) {
  const obj=s.layout!.objectives[assignedGoal(s,model)].marker!;
  const otherPoint=s.layout!.objectives[home(s,foe(model.owner))].marker!;
  return distance(point,obj)+ (role(model)===0 ? .10 : -.05)*distance(point,otherPoint);
}

const alive = (s: Snapshot, seat: Seat) => s.models!.filter(m=>m.owner===seat&&m.position&&m.wounds>0);
function quarter(model: Model) {
  const p = model.position!;
  const clearance = Math.max(model.width, model.length) / 50.8 + .1;
  if (Math.abs(p.x-30)<=clearance || Math.abs(p.y-22)<=clearance ||
    distance(p,{x:30,y:22}) <= 6+clearance) return -1;
  return Number(p.x>30)+2*Number(p.y>22);
}

function coverage(models: Model[], seat: Seat) {
  const groups=new Map<string,Model[]>();
  for(const model of models.filter(m=>m.owner===seat&&m.wounds>0)){
    const key=unit(model.id);
    const group=groups.get(key)??[];
    group.push(model);
    groups.set(key,group);
  }
  return new Set([...groups.values()].flatMap(group=>{
    if(group.some(m=>!m.position||m.battleShocked)) return [];
    const q=quarter(group[0]);
    return q>=0&&group.every(m=>quarter(m)===q)?[q]:[];
  }));
}

function candidates(model: Model, range: number) {
  const origin=model.position!;
  return Array.from({length:Math.floor(range/.85)},(_,k)=>(k+1)*.85).concat(range-.2).flatMap(radius =>
    Array.from({length:24},(_,i) => ({x:origin.x+Math.cos(i*Math.PI/12)*radius,y:origin.y+Math.sin(i*Math.PI/12)*radius})));
}

function legal(s: Snapshot, model: Model, pos: Point, charge?: Model, groupMove=false): boolean {
  if(groupMove) {
    const peers=alive(s,model.owner).filter(m=>unit(m.id)===unit(model.id));
    const rest={...s,models:s.models!.filter(m=>unit(m.id)!==unit(model.id))};
    const x=pos.x-model.position!.x,y=pos.y-model.position!.y;
    return peers.every(m=>legal(rest,m,{x:m.position!.x+x,y:m.position!.y+y},charge));
  }
  const angle=model.angle??0;
  const margin={...model,width:model.width+3,length:model.length+3};
  return fitsBattlefield(margin,pos,angle) && !overlapsAt(margin,pos,angle,s.models!) &&
    !enemyWithin(margin,pos,angle,s.models!.filter(m=>m.id!==charge?.id),2.1,5) &&
    !validateTerrain(s.layout!,margin,pos,angle,[]).length &&
    (!charge||baseDistance({...model,position:pos},charge)<1.85);
}

async function finishExistingCharge(page:Page,state:Snapshot,actor:Model,target:Model,roll:number[]) {
  const budget=roll.reduce((sum,die)=>sum+die,0);
  const origin=actor.position!;
  const groupMove=alive(state,actor.owner).filter(m=>unit(m.id)===unit(actor.id)).length>1;
  const radii=Array.from({length:Math.ceil(budget/.15)},(_,index)=>Math.min(budget-.08,(index+1)*.15));
  const positions=radii.flatMap(radius=>Array.from({length:120},(_,index)=>{
    const angle=index*Math.PI/60;
    return {x:origin.x+Math.cos(angle)*radius,y:origin.y+Math.sin(angle)*radius};
  })).filter(point=>baseDistance({...actor,position:point},target)<=1.96)
    .sort((a,b)=>baseDistance({...actor,position:a},target)-baseDistance({...actor,position:b},target));
  const dest=positions.find(point=>legal(state,actor,point,target,groupMove));
  if(dest) await commitModelPosition(page,actor,dest,undefined,groupMove);
  else {
    const token = page.locator('.battlefield [data-board-model="' + actor.id + '"]');
    if (await token.getAttribute('aria-pressed') !== 'true') await token.click();
    await click(page,'Завершить без перемещения');
  }
}

function objectiveValue(s: Snapshot, model: Model, pos: Point, desired: number) {
  const moved=s.models!.map(m=>m.id===model.id?{...m,position:pos}:m);
  const status=objectiveControl(s.layout!,moved);
  const own=model.owner, other=foe(own);
  const strategic=status.reduce((sum,o,index)=>{
    const homeValue=index===home(s,own)?1.52:index===home(s,other)?1.5:1;
    const margin=o.oc[own]-o.oc[other];
    return sum+homeValue*((margin>0?7:margin<0?-6:0)+Math.max(-5,Math.min(5,margin))*.48);
  },0);
  const desiredDistance=distance(pos,s.layout!.objectives[desired].marker!);
  const q=coverage(moved,own).size;
  const quarterWeight=pressureThirdQuarter()&&own===1&&model.name.toLowerCase().includes('lictor')?2:1;
  return strategic+(q*.9+(q>=3?4:0)+(q>=4?3:0))*quarterWeight-desiredDistance*.5;
}

function focus(s: Snapshot, model: Model) {
  const assigned=assignedGoal(s,model);
  if(knightTactic()==='asset-relay'&&model.name==='Knight Castellan'&&s.round>1){
    const objectives=objectiveControl(s.layout!,s.models!);
    if(objectives.some((objective,index)=>index!==home(s,2)&&objective.controller===2&&
      objective.contributing.some(id=>s.models!.some(actor=>actor.id===id&&
        actor.name==='Armiger Warglaive'&&!actor.battleShocked)))){
      return s.layout!.objectives.findIndex(objective=>objective.name.startsWith('Центральная'));
    }
  }
  if (s.round === 1 || role(model)===0) return assigned;
  const objectives=s.layout!.objectives;
  const status=objectiveControl(s.layout!,s.models!);
  return objectives.map((o,index)=>({index,value:distance(model.position!,o.marker!)-(
    status[index].controller===foe(model.owner)?7:status[index].controller===null?4:0)-
    (index===assigned?3:0)})).sort((a,b)=>a.value-b.value)[0].index;
}

function flankProgress(s: Snapshot, actor: Model, point: Point) {
  if(knightTactic()==='flank-intercept'&&actor.owner===2&&role(actor)===5){
    const defendedFromRight=s.layout!.objectives[home(s,2)].marker!.x>30;
    const intruders=alive(s,1).filter(model=>model.name.toLowerCase().includes('lictor')&&
      (defendedFromRight ? model.position!.x>16 : model.position!.x<44));
    if(intruders.length) {
      const intercept=Math.min(...intruders.map(model=>Math.abs(distance(point,model.position!)-8)));
      return -intercept*1.04;
    }
  }
  const screen=pressureThirdQuarter()&&actor.owner===1&&actor.name.toLowerCase().includes('lictor');
  if ((!screen&&role(actor)!==4) || s.round<2) return 0;
  const otherUnits=s.models!.filter(model=>model.id!==actor.id);
  const covered=coverage(otherUnits,actor.owner);
  if(covered.size<2) return 0;
  const anchors=[{x:22,y:15},{x:38,y:15},{x:22,y:29},{x:38,y:29}];
  const expected=anchors.filter((_,index)=>!covered.has(index));
  if(!expected.length) return 0;
  return -Math.min(...expected.map(anchor=>distance(point,anchor)))*(screen?1.1:.73);
}

function visible(s: Snapshot, a: Model, b: Model) {
  const inside=(p: Point, polygon: Point[])=>polygon.reduce((inside,x,i)=>{
    const y=polygon[(i+1)%polygon.length];
    return (x.y>p.y)!==(y.y>p.y) && p.x<(y.x-x.x)*(p.y-x.y)/(y.y-x.y)+x.x ? !inside : inside;
  },false);
  const polygons=s.layout!.terrain.filter(f=>f.category!=='exposed').flatMap(t=>
    (t.solids?.length?t.solids:[{polygon:t.polygon,top:t.height??3,bottom:0}]).filter(w=>w.bottom<2&&w.top>1).map(w=>w.polygon));
  for(let i=0;i<=64;i++){
    const t=i/64;
    const x=a.position!.x+(b.position!.x-a.position!.x)*t;
    const y=a.position!.y+(b.position!.y-a.position!.y)*t;
    if(polygons.some(poly=>inside({x,y},poly))) return false;
  }
  return true;
}

async function pass(read: Read, pages: [Page,Page], s: Snapshot) {
  const active=pages[s.active-1], other=pages[foe(s.active)-1];
  await click(active,'Завершить фазу');
  await click(active,'Подтвердить');
  await click(other,'Подтвердить');
  await expect.poll(async()=>{
    const n=await latest(read); return !!n.finalScoring || movementPhaseKey(n)!==movementPhaseKey(s);
  }).toBeTruthy();
}

async function primary(read: Read, pages: [Page,Page], state: Snapshot, points: number, reason?: string) {
  if (!points) return 0;
  const me=state.active, p=pages[me-1];
  const base=state.scores?.[me]?.primary??0;
  const increment=Math.min(points,45-base,15-(state.scoringByRound?.[me]?.[String(state.round)]?.primary??0));
  if (increment<=0) return 0;
  const card = p.locator('.score-card.side-' + me);
  if (reason) {
    const note = card.locator('.primary-vp-note');
    if (!await note.getAttribute('open') && !await note.evaluate(element => (element as HTMLDetailsElement).open)) {
      await note.locator('summary').click();
    }
    await note.getByLabel('За что VP (основная миссия)', { exact: true }).fill(reason);
  }
  const name = card.locator('.mission-name');
  for (let i = 0; i < increment; i++) await name.press('Enter');
  await expect.poll(async () => (await latest(read)).scores?.[me]?.primary).toBe(base + increment);
  await name.press('Escape');
  return increment;
}

async function secondary(read: Read, pages: [Page,Page], state: Snapshot, seat: Seat, name: string, points: number, reason?: string) {
  const id=name==='Bring it Down'?'bring-it-down':'engage-on-all-fronts';
  const before=state.missions!.players![seat].earned[id]??0;
  const added=Math.min(points,20-before,45-(state.scores?.[seat]?.secondary??0),15-(state.scoringByRound?.[seat]?.[String(state.round)]?.secondary??0));
  if (added<=0) return 0;
  const p=pages[seat-1];
  const panel=p.locator('.player-missions').filter({has:p.getByRole('heading',{name:new RegExp('^Игрок '+seat+' ·')})});
  const row=panel.locator('.actions').filter({has:p.getByText(name,{exact:true})});
  if (reason) {
    const note = row.locator('.secondary-vp-note');
    if (!await note.evaluate(element => (element as HTMLDetailsElement).open)) await note.locator('summary').click();
    await note.getByLabel('За что VP (' + name + ')', { exact: true }).fill(reason);
  }
  const mission = row.getByRole('button', { name, exact: true });
  for (let i = 0; i < added; i++) await mission.press('Enter');
  await expect.poll(async () => (await latest(read)).missions?.players?.[seat]?.earned[id]).toBe(before + added);
  await mission.press('Escape');
  return added;
}

async function attack(read: Read, pages: [Page,Page], a: Model, b: Model, melee: boolean) {
  const p=pages[a.owner-1], oth=pages[b.owner-1];
  await p.getByLabel('Оружие модели').selectOption(a.id+(melee?':1':':0'));
  await p.getByLabel('Целевой отряд').selectOption(b.id);
  await click(p,melee?'Предложить ближний бой':'Предложить стрельбу');
  const dialog=oth.getByRole('dialog',{name:melee?'Ближний бой':'Стрельба',exact:true});
  await dialog.getByRole('button',{name:'Подтвердить',exact:true}).click({timeout:9000});
  await expect.poll(async()=>(await latest(read)).pending).toBeFalsy();
  const state=await latest(read);
  return state.models!.find(m=>m.id===b.id)!;
}

function threat(s: Snapshot, model: Model) {
  const o=objectiveControl(s.layout!,s.models!).filter(o=>o.contributing.includes(model.id));
  return 5*o.length+o.filter(x=>x.controller===model.owner).length*4+model.oc+(model.maxWounds>=10?5:0)+(model.wounds<5?5:0);
}

async function checkShock(read: Read, pages: [Page,Page], s: Snapshot, log: (note: string)=>Promise<void>) {
  const p=pages[s.active-1];
  for(const model of alive(s,s.active).filter(m=>m.battleShocked||m.wounds*2<=m.maxWounds)){
    if(s.battleShockChanges?.[unit(model.id)]?.phase===movementPhaseKey(s))continue;
    const board=p.getByLabel('Игровое поле');
    const token=board.locator('[data-board-model="'+model.id+'"]');
    if(await token.getAttribute('aria-pressed')!=='true') await token.click();
    const previous=(await read()).events.filter(event=>movementPhaseKey(event.after)===movementPhaseKey(s)&&
      event.label===('Игрок '+s.active+' · '+model.name+' · D6: '+event.after.dicePools?.[s.active]?.dice.map(d=>d.value).join(', '))).at(-1);
    if(!previous) {
      const dices=p.getByRole('region',{name:'Кубики выбранной модели'});
      await dices.getByRole('button',{name:'Добавить 2 D6'}).click();
      const before=(await read()).events.length;
      await dices.getByRole('button',{name:'Бросить',exact:true}).click();
      await expect.poll(async()=>(await read()).events.length).toBeGreaterThan(before);
    }
    const rolls=(previous?.after??await latest(read)).dicePools![s.active]!.dice.map(d=>d.value);
    const shocked=rolls[0]+rolls[1]<6;
    if(shocked!==!!model.battleShocked) {
      await p.getByLabel('Боевой шок отряда').click();
      await expect.poll(async()=>!!(await latest(read)).models!.find(m=>m.id===model.id)?.battleShocked).toBe(shocked);
    }
    await log(model.name+' · Battle-shock '+rolls.join('+')+' против Ld 6, '+(shocked?'OC 0':'тест пройден')+'.');
  }
}

export async function playCompetitive(pages: [Page,Page], read: Read, output: string, resume = false) {
  const league=process.env.TECHLAB_PLAYER_LEAGUE==='1';
  const leagueIndex=Number(process.env.TECHLAB_LEAGUE_GAME??1);
  if(league&&(!Number.isInteger(leagueIndex)||leagueIndex<1||leagueIndex>50))throw Error('Номер партии от 1 до 50');
  const real=league||process.env.TECHLAB_PLAYER_REAL_ROSTERS==='1';
  await mkdir(output,{recursive:true});
  const journal=join(output,'tactics.md');
  const log=async(note: string)=>{ console.log(note); await appendFile(journal,note+'\n'); };
  const controls=(s:Snapshot)=>objectiveControl(s.layout!,s.models!);
  const markerNotes=(s: Snapshot)=>controls(s).map((m,i)=>'#'+(i+1)+' '+(m.controller??'—')+' ('+m.oc[1]+':'+m.oc[2]+')').join(', ');
  const report=(s: Snapshot)=>[1,2].map(n=>String(s.scores?.[n]?.primary??0)+'+'+String(s.scores?.[n]?.secondary??0)).join(' / ');
  const names=(s: Snapshot, owner: Seat)=>controls(s).flatMap((o,i)=>o.controller===owner?['№'+(i+1)]:[]);
  let asset: {actor:string; index:number} | undefined;
  let start=await latest(read);
  if(resume&&start.pending){
    for(const who of [start.active,foe(start.active)]) {
      if(start.pending&&!start.pending.approvals.includes(who)) await click(pages[who-1],'Подтвердить');
    }
    await expect.poll(async()=>(await latest(read)).pending).toBeFalsy();
    start=await latest(read);
  }
  const initialPhase=(start.round-1)*10+(start.active===start.firstPlayer?0:5)+start.phase;
  if(league){
    const objectives=start.layout!.objectives;
    const suitable=objectives.map((o,i)=>({o,i})).filter(({o})=>!o.name.startsWith('Домашняя'));
    const models=start.models!.filter(m=>m.name.startsWith('Norn '));
    for(const [i,model] of models.entries()){
      const chosen=suitable[i%suitable.length];
      assignSingularPurpose(model,chosen.i);
      if(initialPhase===0)await log(model.name+' · Singular Purpose — цель №'+(chosen.i+1)+' (OC 15 / FNP 5+ в пределах).');
    }
  }
  if (!resume || real && initialPhase===0) {
    await log(league?'# Inescapable Dominion против Secure Asset · партия ListHammer\n':'# Battlefield Dominance · конкурентная партия\n');
    await log(league ? 'Матч '+String(leagueIndex).padStart(3,'0')+'. Strike Force, ListHammer: Stephen Less Tyranids 2000 против Mario Rodriguez Imperial Knights 2000. Inescapable Dominion против Secure Asset.\n'
      : real ? 'Incursion, Tyranids 985 (Talons of the Norn Queen) против Emperor’s Children 995 (Elegant Brutes). Warlords The Swarmlord и Lucius the Eternal, оба одиночные. Battlefield Dominance, Fixed Engage on All Fronts и Bring it Down.\n'
      : 'Armageddon, пять раундов. Обе стороны используют заранее объявленные зеркальные TEST-профили, Take and Hold, Fixed Engage on All Fronts и Bring it Down. Решения зависят от занятой территории, состава сил и бросков. Battle Ready не начислялся: это партия цифровыми токенами.\n');
    await log((league?'Деплой: Maleceptor и Winged Hive Tyrant готовы выйти к №1; Infiltrators ведут разведку фланга. Imperial Knights развернули Errant и Crusader на одном крыле, Castellan и Inquisitor на другом.':'Деплой: гарнизон держит домашнюю цель, фланговый дозор и разведка выходят к расширению, штурмовой клин и бронемашина ищут проход в центр.')+' Первый ход у игрока '+start.firstPlayer+'.');
    if(league)await log('План Imperial Knights: '+knightTactic()+'. План Tyranids: '+(tactic()??'baseline')+'.');
  }
  let turnStarting=(resume ? (await read()).events.find(e=>e.after.round===start.round&&e.after.active===start.active&&e.after.phase===0)?.after.models : undefined)??start.models!;
  for(let phase=resume ? initialPhase : 0;phase<50;phase++) {
    await syncLeagueOC(read,pages,log);
    let state=await latest(read);
    const seat=state.active, other=foe(seat), p=pages[seat-1];
    const ownHome=home(state,seat);
    if(state.phase===0) {
      turnStarting=state.models!;
      asset=undefined;
      await log('\n## Раунд '+state.round+' · ход игрока '+seat+'\n');
      await log('В начале хода: '+markerNotes(state)+'.');
      if (real) {
        const shadowRound=tactic()==='late-shadow'?4:3;
        if (state.round===shadowRound&&seat===1&&alive(state,1).some(m=>league?m.name==='Neurotyrant':m.name==='The Swarmlord') &&
          !(await read()).events.some(e=>e.label.includes('Shadow in the Warp'))) {
          const stateAfter=await latest(read);
          await log('Tyranids используют Shadow in the Warp, чтобы снизить OC соперника перед движением.');
          for(const target of alive(stateAfter,2)) await rosterShock(read,pages,await latest(read),target,log,true);
        }
        for(const model of partialUnits(await latest(read))) await rosterShock(read,pages,await latest(read),model,log);
      } else await checkShock(read,pages,state,log);
      state=await latest(read);
      if(state.round>=2&&state.round<=4&&(!resume||!state.scoringByRound?.[seat]?.[String(state.round)]?.primary)){
        const m=controls(state), own=m.filter(o=>o.controller===seat).length;
        const opponent=m.filter(o=>o.controller===other).length;
        const raw=league ? seat===1 ? Number(own>=2)*5+Number(own>opponent)*4
          : Number(m.some((o,i)=>i!==ownHome&&o.controller===seat))*4+Number(own>=3)*4
          : own*3+(m[ownHome].controller===seat?(own-1)*2:0);
        const mission=state.missions!.players![seat].primary;
        const reason=mission+' · конец командной фазы. Контроль: '+(names(state,seat).join(', ')||'нет')+'; у соперника '+opponent+'.';
        const value=await primary(read,pages,state,raw,league?reason:undefined);
        await log('Command: '+value+' VP. '+reason);
      }
    }
    if(state.phase===1) {
      if(resume&&phase===initialPhase&&!real) {
        await log('Продолжение сеанса в той же комнате. До движения проверяются сохранившиеся отряды с половиной ран или меньше.');
        await checkShock(read,pages,state,log);
        state=await latest(read);
      }
      const chosenUnits=new Set<string>();
      for(const original of alive(state,seat).sort((a,b)=>[0,2,4,3,1].indexOf(role(a))-[0,2,4,3,1].indexOf(role(b)))) {
        state=await latest(read);
        const actor=state.models!.find(m=>m.id===original.id)!;
        const key=unit(actor.id);
        if(league&&chosenUnits.has(key))continue;
        chosenUnits.add(key);
        const whole=league&&alive(state,seat).filter(m=>unit(m.id)===key).length>1;
        if(movementSpent(actor,movementPhaseKey(state))>0)continue;
        if(!actor.position||enemyWithin(actor,actor.position,actor.angle??0,state.models!,2,5)) {
          await log(actor.name+' остаётся в контакте, сохраняя OC и очередь атаки.');
          continue;
        }
        const desired=focus(state,actor), origin=actor.position!;
        const score=(point:Point)=>objectiveValue(state,actor,point,desired)+flankProgress(state,actor,point)-distance(point,origin)*.015;
        let best=origin, quality=score(origin);
        for(const pos of candidates(actor,actor.movement-.2)){
          if(!legal(state,actor,pos,undefined,whole)) continue;
          const grade=score(pos);
          if(grade>quality+.05){best=pos;quality=grade;}
        }
        if(distance(best,origin)>.85){
          const before=markerNotes(state);
          await commitModelPosition(p,actor,best,undefined,whole);
          try {
            await expect.poll(async()=>distance((await latest(read)).models!.find(m=>m.id===actor.id)!.position!,origin)).toBeGreaterThan(.5);
          } catch (error) {
            await log('Сбой перемещения '+actor.name+' '+actor.id+' из '+JSON.stringify(origin)+' в '+JSON.stringify(best)+
              ', весь отряд '+whole+'. Последние сообщения: '+(await p.locator('.error,[role="alert"]').allTextContents()).join(' | '));
            await p.screenshot({ path:join(output,'movement-issue.png') });
            throw error;
          }
          const after=markerNotes(await latest(read));
          await log(actor.name+' → '+best.x.toFixed(1)+', '+best.y.toFixed(1)+' к цели #'+(desired+1)+(after===before?'.':'. Контроль: '+after+'.'));
        } else await log(actor.name+' удерживает позицию: переход не улучшает контроль или присутствие.');
      }
    }
    if(state.phase===2){
      let shots=0;
      const declarations=new Map<string,string>();
      const recovering=league&&process.env.TECHLAB_RECOVER_R5_ERRANT==='1'&&state.round===5&&seat===2;
      const finishExplosion=league&&process.env.TECHLAB_RECOVER_EMISSARY_DEMISE==='1'&&state.round===5&&seat===2;
      if(recovering){
        await finishErrantRoundFive(read,pages,log);
        asset={actor:'2-3-0-0',index:0};
        shots++;
      }
      if(finishExplosion){
        await finishEmissaryDemise(read,pages,log);
        asset={actor:'2-1-0-0',index:1};
        shots++;
        state=await latest(read);
      }
      if (!finishExplosion&&league&&seat===2&&(state.scores?.[2]?.primary??0)<45) {
        const objectives=controls(state);
        const order=[...objectives.entries()];
        if(knightTactic()==='asset-relay')order.sort((a,b)=>Number(b[1].contributing.some(id=>id.startsWith('2-4-')||id.startsWith('2-5-')))-
          Number(a[1].contributing.some(id=>id.startsWith('2-4-')||id.startsWith('2-5-'))));
        const holders=alive(state,seat);
        if(knightTactic()==='asset-relay')holders.sort((a,b)=>Number(b.name==='Armiger Warglaive')-Number(a.name==='Armiger Warglaive'));
        for(const [index,mark] of order){
          if(index===ownHome||mark.controller!==seat)continue;
          const actor=holders.find(m=>mark.contributing.includes(m.id)&&!m.battleShocked&&m.oc>0&&
            !advanceFor(state,m.id)&&!enemyWithin(m,m.position!,m.angle??0,state.models!,2,5));
          if(actor){asset={actor:actor.id,index}; await log('Secure Asset начал '+actor.name+' на цели №'+(index+1)+'.'); break;}
        }
      }
      for(const original of alive(state,seat).sort((a,b)=>role(b)-role(a))){
        if(recovering&&role(original)>=3)continue;
        if(finishExplosion&&role(original)>0)continue;
        state=await latest(read);
        const actor=state.models!.find(m=>m.id===original.id)!;
        if(asset?.actor===actor.id&&!actor.keywords?.some(k=>k.toLowerCase()==='titanic'))continue;
        if(state.shooting?.turn===state.round*2+seat&&state.shooting.used.some(id=>unit(id)===unit(actor.id)))continue;
        if(actor.wounds<=0||advanceFor(state,actor.id)||enemyWithin(actor,actor.position!,actor.angle??0,state.models!,2,5))continue;
        const range=role(actor)===3?32:24;
        const targets=alive(state,other).filter(m=>(real?weaponChoices(state,actor,m,false).length>0:baseDistance(actor,m)<=range-.15)&&visible(state,actor,m)&&
          !enemyWithin(m,m.position!,m.angle??0,state.models!,2,5));
        const declared=declarations.get(unit(actor.id));
        const priority=(model:Model)=>threat(state,model)+(knightTactic()==='flank-intercept'&&actor.name==='Armiger Warglaive'&&
          model.name.toLowerCase().includes('lictor')?12:0);
        const target=(declared?targets.filter(m=>unit(m.id)===declared):targets)
          .sort((a,b)=>priority(b)-priority(a))[0];
        if(!target)continue;
        if(real){
          declarations.set(unit(actor.id),unit(target.id));
          await manualAttacks(read,pages,actor,target,false,log);
          shots++;
          continue;
        }
        const result=await attack(read,pages,actor,target,false);
        shots++;
        await log(actor.name+' стреляет по '+target.name+' ('+baseDistance(actor,target).toFixed(1)+'″): '+target.wounds+' → '+result.wounds+' W. Приоритет — OC на цели и Bring it Down.');
      }
      if(!shots) await log('Стрельба пропущена: нет видимой допустимой цели с консервативной проверкой стен.');
    }
    if(state.phase===3){
      let charged=false;
      for(const original of alive(state,seat).filter(m=>role(m)!==0&&(!asset||asset.actor!==m.id))){
        state=await latest(read);
        const actor=state.models!.find(m=>m.id===original.id)!;
        if(keepSecondCentralThreat()&&actor.name==='Lictor') {
          await log('Lictor остаётся в резерве угрозы на следующую цель или четверть, не разменивается на раны тяжёлого рыцаря.');
          continue;
        }
        const prior=state.charges?.[unit(actor.id)];
        if(prior?.phase===movementPhaseKey(state)){
          if(!prior.moved){
            const target=alive(state,other).find(model=>unit(model.id)===prior.target);
            if(!target)throw Error('При восстановлении не найдена цель незавершённого чарджа');
            await finishExistingCharge(p,state,actor,target,prior.dice);
            await expect.poll(async()=>(await latest(read)).charges?.[unit(actor.id)]?.moved).toBeTruthy();
            await log(actor.name+' завершает записанный чардж '+prior.dice.join('+')+'. '+markerNotes(await latest(read))+'.');
            charged=true;
          }
          continue;
        }
        if(declareChargeIssue(state,seat,alive(state,seat).filter(model=>unit(model.id)===unit(actor.id))))continue;
        const targets=alive(state,other).filter(m=>baseDistance(actor,m)<=8&&threat(state,m)>=8)
          .sort((a,b)=>threat(state,b)-threat(state,a));
        for(const target of targets){
          const legalPositions=candidates(actor,Math.min(11,baseDistance(actor,target)+2.4)).filter(pos=>legal(state,actor,pos,target))
            .sort((a,b)=>distance(a,actor.position!)-distance(b,actor.position!));
          if(!legalPositions.length)continue;
          const attacker=alive(state,seat).reverse().find(model=>unit(model.id)===unit(actor.id))!;
          const defender=alive(state,other).reverse().find(model=>unit(model.id)===unit(target.id))!;
          await declareChargeOnBoard(p, attacker.id, defender.id);
          await expect.poll(async()=>(await latest(read)).charges?.[unit(actor.id)]?.phase).toBe(movementPhaseKey(state));
          const charge=(await latest(read)).charges![unit(actor.id)];
          const budget=charge.dice.reduce((a,b)=>a+b,0);
          const within=legalPositions.filter(pos=>distance(pos,actor.position!)<budget-.15);
          const near=within.filter(pos=>baseDistance({...actor,position:pos},target)<.96);
          const dest=(real&&near.length?near:within).sort((a,b)=>
            objectiveValue(state,actor,b,focus(state,actor))-objectiveValue(state,actor,a,focus(state,actor)))[0];
          await log(actor.name+' чарджит '+target.name+' ради контроля: '+charge.dice.join('+')+'.');
          charged=true;
          if(!charge.moved && dest){
            const group=alive(state,seat).filter(model=>unit(model.id)===unit(actor.id)).length>1;
            if(group)await finishExistingCharge(p,state,actor,target,charge.dice);
            else await commitModelPosition(p,actor,dest);
            await expect.poll(async()=>(await latest(read)).charges?.[unit(actor.id)]?.moved).toBeTruthy();
            await log('Контакт: '+markerNotes(await latest(read))+'.');
          } else if(!charge.moved) {
            await finishExistingCharge(p,state,actor,target,charge.dice);
            await expect.poll(async()=>(await latest(read)).charges?.[unit(actor.id)]?.moved).toBeTruthy();
            await log('Уточнение доступного контакта: '+markerNotes(await latest(read))+'.');
          } else await log('Броска недостаточно, позиция не изменилась.');
          break;
        }
      }
      if(!charged) await log('Чардж пропущен: нет доступной цели, ради которой стоит раскрывать позицию.');
    }
    if(state.phase===4){
      const unrolledFight=resume&&phase===initialPhase&&process.env.TECHLAB_RECOVER_UNROLLED_FIGHT;
      if(unrolledFight){
        const [version,actorId,targetId]=unrolledFight.split(':');
        const last=(await read()).events.at(-1);
        const actor=state.models!.find(model=>model.id===actorId);
        const target=state.models!.find(model=>model.id===targetId);
        if(!actor||!target||last?.version!==Number(version)||
          !last.label.startsWith('Ближний бой · '+actor.unit+' · Атака по '+target.name)){
          throw Error('Не совпала записанная активация до первого броска.');
        }
        await manualAttacks(read,pages,actor,target,true,log);
      }
      if(league&&process.env.TECHLAB_RECOVER_CASTELLAN_FIGHT==='1'&&state.round===5&&seat===2){
        const history=(await read()).events;
        const activation=history.find(event=>event.version===742);
        if(history.at(-1)?.version!==744||!activation?.label.startsWith('Ближний бой · Knight Castellan · Атака по Norn Emissary')||
          !history.find(event=>event.version===743)?.label.endsWith('D6: 4, 2, 5, 2')){
          throw Error('Не совпала записанная активация Castellan перед броском.');
        }
        const actor=state.models!.find(m=>m.id==='2-1-0-0')!;
        const target=state.models!.find(m=>m.id==='1-9-0-0')!;
        await manualAttacks(read,pages,actor,target,true,log,{name:'Titanic feet',oathHit:false,hits:[4,2,5,2]});
      }
      if(league&&process.env.TECHLAB_RECOVER_EMISSARY_FIGHT==='1'&&state.round===5&&seat===2){
        const last=(await read()).events.at(-1);
        if(last?.version!==726||!last.label.startsWith('Ближний бой · Knight Errant · Атака по Winged Hive Tyrant')){
          throw Error('Не совпала записанная активация Knight Errant перед первым броском.');
        }
        const actor=state.models!.find(m=>m.id==='2-3-0-0')!;
        const target=state.models!.find(m=>m.id==='1-2-0-0')!;
        await manualAttacks(read,pages,actor,target,true,log);
      }
      for(let step=0;step<24;step++) {
        state=await latest(read);
        const movement=currentFightMovement(state);
        if(movement){
          await click(pages[movement.next-1],'Завершить шаг');
          await expect.poll(async()=>{
            const next=currentFightMovement(await latest(read));
            return !next||next.step!==movement.step||next.next!==movement.next;
          }).toBeTruthy();
          continue;
        }
        const order=fightOrder(state);
        if(!order.next)break;
        const chosen=order.selectable.map(option=>({
          model:option.anchor,
          targets:alive(state,foe(option.anchor.owner)).filter(m=>inMeleeRange(option.anchor,[m])).sort((a,b)=>threat(state,b)-threat(state,a)),
        })).sort((a,b)=>(b.targets[0]?threat(state,b.targets[0]):0)-(a.targets[0]?threat(state,a.targets[0]):0))[0];
        const target=chosen.targets[0];
        if(target&&!real){
          const result=await attack(read,pages,chosen.model,target,true);
          await log(chosen.model.name+' атакует '+target.name+' в зоне боя: '+target.wounds+' → '+result.wounds+' W.');
        }else{
          const actor=pages[order.next-1];
          const fight=actor.locator('select[name="fightUnit"]');
          if(!await fight.isVisible()) await actor.getByText('Записать бой вручную',{exact:true}).click();
          await fight.selectOption(unit(chosen.model.id));
          await actor.getByLabel('Результат или причина отсутствия атак').fill(target?'Атака по '+target.name+' разрешается вручную': 'В зоне боя не осталось допустимой цели');
          await click(actor,'Записать бой');
          await expect.poll(async()=>(await latest(read)).fighting?.used).toContain(unit(chosen.model.id));
          if(target) await manualAttacks(read,pages,chosen.model,target,true,log);
        }
      }
      await syncLeagueOC(read,pages,log);
      state=await latest(read);
      if(league&&state.models!.some(model=>model.name==='Neurotyrant'&&model.wounds===0)){
        await log('ПАУЗА: в конце хода выполнен Deed We vow to lay low the tyrant. Требуются Honoured и 2 CP с исключением из лимита.');
        throw Error('Требуется согласованное применение награды Code Chivalric в сохранённой комнате.');
      }
      const m=controls(state);
      const own=m.filter(o=>o.controller===seat).length;
      const opposing=m.filter(o=>o.controller===other).length;
      const centralKills=league&&seat===2&&state.layout!.objectives.some((o,i)=>o.name.startsWith('Центральная')&&
        objectiveControl(state.layout!,turnStarting)[i].contributing.some(id=>turnStarting.some(t=>t.id===id&&t.owner===other)&&
          state.models!.filter(x=>unit(x.id)===unit(id)).every(x=>x.wounds===0)));
      const assetCompleted=asset&&m[asset.index].controller===seat&&m[asset.index].contributing.includes(asset.actor);
      const raw=league ? seat===1
        ? Number(own>=3)*4+(state.round===5?Number(own>=2)*5+Number(own>opposing)*4:0)
        : Number(!!assetCompleted)*4+Number(!!centralKills)*2+(state.round===5?
          Number(m.some((o,i)=>i!==ownHome&&o.controller===seat))*4+Number(own>=3)*4:0)
        : state.round===5?own*3+(m[ownHome].controller===seat?(own-1)*2:0):
        state.round<=2&&own>opposing?2:0;
      const alreadyScored=state.round===5 ? state.scoringByRound?.[seat]?.[String(state.round)]?.primary : undefined;
      const primaryName=state.missions!.players![seat].primary;
      const reason=primaryName+' · конец хода. Контроль: '+(names(state,seat).join(', ')||'нет')+
        (assetCompleted?' · Secure Asset завершена на №'+(asset!.index+1):'')+(centralKills?' · уничтожен отряд с центральной цели.':'.');
      const pv=alreadyScored ?? await primary(read,pages,state,raw,league?reason:undefined);
      const q=coverage(state.models!,seat);
      const engage=await secondary(read,pages,await latest(read),seat,'Engage on All Fronts',q.size===4?4:q.size===3?2:0,
        league?'Присутствие в '+q.size+' четвертях: '+[...q].sort().map(x=>x+1).join(', ')+'.':undefined);
      await log('Конец хода: '+markerNotes(state)+'. '+primaryName+' +'+pv+' VP, '+q.size+' четверти, Engage +'+engage+' VP.');
      for(const who of [seat,other]){
        const lost=turnStarting.filter(m=>m.owner===foe(who)&&m.maxWounds>=10&&m.wounds>0&&state.models!.some(n=>n.id===m.id&&n.wounds<=0));
        const bring=await secondary(read,pages,await latest(read),who,'Bring it Down',lost.length*4,
          league?'Уничтожены модели со стартовыми W10+: '+lost.map(m=>m.name+' ('+m.maxWounds+' W)').join(', ')+'.':undefined);
        await log('Игрок '+who+', Bring it Down +'+bring+' VP'+(lost.length?' за '+lost.map(m=>m.name).join(', '):', бронецель не уничтожена')+'.');
      }
      const now=await latest(read);
      if(seat!==start.firstPlayer) await log('**После раунда '+state.round+'**: '+report(now)+' VP (основные + дополнительные).');
    }
    await pass(read,pages,await latest(read));
  }
  await click(pages[0],'Предложить итоговый счёт');
  await click(pages[1],'Подтвердить');
  await expect.poll(async()=>(await latest(read)).finished).toBeTruthy();
  const final=await latest(read);
  await log('\nИтог: '+report(final)+' VP (основные + дополнительные). '+markerNotes(final)+'.');
  const files=await Promise.all(pages.map(async(p,i)=>{
    const waiting=p.waitForEvent('download');
    await p.getByRole('link',{name:'Скачать повтор'}).click();
    const path=join(output,'replay-player-'+(i+1)+'.json');
    await (await waiting).saveAs(path);
    return readFile(path);
  }));
  expect(files[0].equals(files[1])).toBeTruthy();
  await mkdir('playtest/replays',{recursive:true});
  const name=league?'player-league-'+String(leagueIndex).padStart(3,'0'):real?'player-real-rosters-match':'player-competitive-match';
  await writeFile('playtest/replays/'+name+'.json',files[0]);
  await writeFile('playtest/replays/'+name+'.md',await readFile(journal));
}
