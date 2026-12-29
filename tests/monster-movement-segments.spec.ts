import { loadPracticeScenario } from "../apps/server/practice/scenarios.ts";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { cultAmbushIngressMarkers, baseDistance, canWarCry, inMeleeRange, objectiveControlForState, terrainCoverForAttack, sightGeometry, initial, missionPack, chargeLimit, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { enrichGdcRoster } from '../apps/server/roster.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const profile = (name: string, keywords: string[], extras: Partial<Roster[number]['models'][number]> = {}): Roster[number] =>
  ({name, models:[{name,count:1,movement:8,wounds:8,oc:2,save:3,toughness:5,leadership:7,keywords,footprint:{shape:'round',diameter:25.4},...extras}]});
const plain = { id:'core-audit', name:'Core rules board', terrain:[],objectives:[] };
const isEndTurn=(pending:Snapshot['pending'])=>pending?.type==='transition' && pending.endTurn;
function seed(one:Roster,two:Roster, positions:number[], patch:Partial<Snapshot> = {}) {
  let state=applyAction(initial,[],1,{type:'setRoster',roster:one}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:two}).state;
  return {...state,layout:plain,firstPlayer:1 as const,active:1 as const,phase:1,
    models:state.models!.map((model,i)=>({...model,position:{x:positions[i],y:19}})), ...patch} as Snapshot;
}
async function room(browser:Browser,baseURL:string,state:Snapshot, run:(p:Page,q:Page,live:Awaited<ReturnType<typeof connect>>)=>Promise<void>) {
  const contexts=await Promise.all([1,2].map(()=>browser.newContext({baseURL,viewport:{width:1440,height:1050}})));
  contexts.forEach(c=>c.setDefaultTimeout(6500));
  const pgPool=new pg.Pool({connectionString:process.env.DATABASE_URL});
  let live:Awaited<ReturnType<typeof connect>>|undefined;
  try {
    const c=await contexts[0].request.post('/api/create'); expect(c.ok()).toBeTruthy();
    const a=await c.json(), code=a.code;
    const j=await contexts[1].request.post('/api/join',{data:{code}}); expect(j.ok()).toBeTruthy();
    const b=await j.json();
    await pgPool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1',[code,state]);
    for (const [i, session] of [a,b].entries()) await contexts[i].addInitScript(s=>localStorage.setItem('techlab-session',JSON.stringify(s)),session);
    const [p,q]=await Promise.all(contexts.map(c=>c.newPage()));
    await Promise.all([p.goto('/'),q.goto('/')]);
    await expect(p.getByText('На связи',{exact:true})).toBeVisible();
    await expect(q.getByText('На связи',{exact:true})).toBeVisible();
    live=await connect(contexts[0].request,baseURL,code);
    await run(p,q,live);
  } finally { live?.close(); await Promise.allSettled([...contexts.map(c=>c.close()),pgPool.end()]); }
}
async function drag(p:Page,id:string,x:number,y=19,rotate?:'Q'|'E') {
  const board=p.getByLabel('Игровое поле');
  const token=board.locator('[data-board-model="'+id+'"]');
  await token.scrollIntoViewIfNeeded();
  const [b,t]=await Promise.all([board.boundingBox(),token.boundingBox()]);
  expect(b && t).toBeTruthy();
  await p.mouse.move(t!.x+t!.width/2,t!.y+t!.height/2);
  await p.mouse.down();
  await p.mouse.move(b!.x+b!.width*x/60,b!.y+b!.height*y/44,{steps:8});
  if(rotate)await p.keyboard.press(rotate);
  await p.mouse.up();
}

test('single MONSTER wall route can continue after first release',async({browser,baseURL},info)=>{
 const scenario=await loadPracticeScenario();
 const monster=scenario.seats[1].roster.find(u=>u.name==='Exocrine')!;
 const state=seed([monster,profile('Второй свой отряд',['INFANTRY'])],[profile('Противник',['INFANTRY'])],[20,14,43]);
 state.models![1].position!.y=32;
 state.layout={...plain,terrain:[{name:'Глухая стена',category:'dense',height:6,
  polygon:[{x:23.5,y:17},{x:24.5,y:17},{x:24.5,y:21.2},{x:23.5,y:21.2}],platforms:[]}]};
 await room(browser,baseURL!,state,async(p,q,live)=>{
  const id='1-0-0-0';
  const model=()=>live.current().snapshot.models!.find(m=>m.id===id)!;
  const version=live.current().version;
  // Direct route would cross a real solid wall and must fail.
  await live.send({type:'placeModel',id,position:{x:28,y:19},continueMove:true},version,/препятств|твёрд/);
  expect(live.current().version).toBe(version);
  await drag(p,id,20,21.5,'E');
  await expect.poll(()=>live.current().version).toBe(version+1);
  expect(model().position!.y).toBeCloseTo(21.5,1);
  expect(model().movementUsed?.distance).toBeCloseTo(2.5,1);
  expect(model().angle).toBeGreaterThan(0);
  const firstAngle=model().angle!;
  expect(live.current().snapshot.manualMovementDraft).toBe('1-0');
  expect(live.current().snapshot.normalMoveCompleted?.['1-0']).toBeUndefined();
  expect(live.current().snapshot.lastMovement).toBeUndefined();
  const finish=p.getByRole('button',{name:'Завершить движение',exact:true});
  await expect(finish).toBeVisible();
  await expect(p.getByRole('group',{name:'Пошаговое движение'})).toContainText(/Осталось движения: 5.50/);
  // Another unit and another move mode cannot take over the draft.
  await live.send({type:'placeModel',id:'1-1-0-0',position:{x:14,y:33},continueMove:true},version+1,/Сначала завершите движение текущего отряда/);
  await live.send({type:'rollAdvance',id},version+1,/уже|движение|Advance/i);
  await drag(p,id,20,23.9,'Q');
  await expect.poll(()=>model().position!.y).toBeGreaterThan(23.5);
  expect(model().movementUsed?.distance).toBeCloseTo(4.9,1);
  expect(model().angle).not.toBe(firstAngle);
  await drag(p,id,22.5,24,'E');
  await expect.poll(()=>model().position!.x).toBeGreaterThan(22);
  expect(model().movementUsed!.distance).toBeGreaterThan(7.3);
  expect(model().movementUsed!.distance).toBeLessThan(7.7);
  expect(live.current().snapshot.normalMoveCompleted?.['1-0']).toBeUndefined();
  const beforeFinish=live.current().version;
  await live.send({type:'placeModel',id,position:{x:27,y:24},continueMove:true},beforeFinish,/лимите/);
  await live.send({type:'checkUnit',id,override:'неправильный обход'},beforeFinish,/без исключений/);
  expect(live.current().snapshot.manualMovementDraft).toBe('1-0');
  expect(live.current().version).toBe(beforeFinish);
  // Explicit finish remains visible even while another model is selected.
  await p.getByLabel('Игровое поле').locator('[data-board-model="1-1-0-0"]').click();
  await expect(finish).toBeVisible();
  await finish.click();
  await expect.poll(()=>live.current().snapshot.normalMoveCompleted?.['1-0']).toBe('1:1:1');
  expect(live.current().snapshot.manualMovementDraft).toBeUndefined();
  expect(live.current().snapshot.lastMovement?.units).toEqual(['1-0']);
  await expect(finish).toHaveCount(0);
  const afterFinish=live.current().version;
  await live.send({type:'placeModel',id,position:{x:model().position!.x-.1,y:24},continueMove:true},afterFinish,/уже завершил/);
  expect(live.current().version).toBe(afterFinish);
  console.log('FINAL MOVE',JSON.stringify({position:model().position,angle:model().angle,movement:model().movementUsed,completed:live.current().snapshot.normalMoveCompleted,phase:live.current().snapshot.phase,version:afterFinish}));
  await p.screenshot({path:info.outputPath('monster-final.png')});
 });
});
