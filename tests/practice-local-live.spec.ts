import { test,expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { matchesMissionPair } from '@techlab/protocol';
import { decisionOwners } from '../apps/server/practice/candidates.ts';
import { choosePracticeAction } from '../apps/server/practice/policy.ts';
import { loadPracticeScenario } from '../apps/server/practice/scenarios.ts';
import type { Command,Room,Seat } from '@techlab/protocol';

const enabled=process.env.TECHLAB_PRACTICE_BROWSER==='1';
test.skip(!enabled,'Requires the separate loopback practice listener; set TECHLAB_PRACTICE_BROWSER=1');

test('practice lobby creates isolated tabletop and reload keeps session and model',async({page,browser})=>{
  await page.goto('/practice');
  await expect(page.getByRole('heading',{name:'Тренировка против ИИ'})).toBeVisible();
  await expect(page.getByLabel('Мой ростер')).toBeVisible();
  await expect(page.getByLabel('Ростер соперника')).toBeVisible();
  await expect(page.getByLabel('Игровое поле')).toBeVisible();
  await page.getByRole('button',{name:'Начать тренировку'}).click();
  await expect(page.getByRole('heading',{name:/Тренировка [A-F0-9]{10}/})).toBeVisible({timeout:20_000});
  await expect(page.getByText(/Версия соперника:/)).toBeVisible();
  const code=(await page.evaluate(()=>JSON.parse(localStorage.getItem('techlab-practice-session')!))).code;
  const response=await page.request.get('/api/practice/sessions/'+code+'/state');
  expect(response.ok()).toBeTruthy();
  expect((await response.json()).practice.modelVersion).toBe('baseline-v1');
  expect((await page.request.get('/api/replays')).status()).toBe(404);
  expect((await page.request.post('/api/create',{data:{}})).status()).not.toBe(200);
  const alien=await browser.newContext();try{
    const unauthenticated=await alien.request.get(new URL('/api/practice/sessions/'+code+'/state',page.url()).href);
    expect(unauthenticated.status()).toBe(401);
  }finally{await alien.close();}
  await page.reload();
  await expect(page.getByRole('heading',{name:'Тренировка '+code})).toBeVisible({timeout:20_000});
  await expect(page.getByText(/Версия соперника:/)).toBeVisible();
});

test('the other seat can choose a different valid mission pair and board',async({page})=>{
  await page.goto('/practice');
  const cfg=await (await page.request.get('/api/practice/config')).json();
  const a=cfg.dispositions[0],b=cfg.dispositions.find((d:string)=>d!==a&&cfg.layouts.some((l:any)=>matchesMissionPair(l.missionPair,[cfg.primary[a][d],cfg.primary[d][a]])));
  expect(b).toBeTruthy();
  const field=cfg.layouts.find((l:any)=>matchesMissionPair(l.missionPair,[cfg.primary[a][b],cfg.primary[b][a]]));
  await page.getByRole('combobox',{name:'Мой ростер',exact:true}).selectOption(cfg.presets[1].id);
  await page.getByRole('combobox',{name:'Ростер соперника',exact:true}).selectOption(cfg.presets[0].id);
  await page.getByRole('combobox',{name:'Моя Force Disposition',exact:true}).selectOption(a);
  await page.getByRole('combobox',{name:'Force Disposition соперника',exact:true}).selectOption(b);
  await page.getByRole('combobox',{name:'Игровое поле',exact:true}).selectOption(field.id);
  await page.getByRole('combobox',{name:'Место игрока',exact:true}).selectOption('2');
  await page.getByRole('button',{name:'Начать тренировку'}).click();
  await expect(page.getByRole('heading',{name:/Тренировка [A-F0-9]{10}/})).toBeVisible({timeout:20_000});
  const session=await page.evaluate(()=>JSON.parse(localStorage.getItem('techlab-practice-session')!));
  expect(session.seat).toBe(2);
  const room=await (await page.request.get('/api/practice/sessions/'+session.code+'/state')).json();
  expect(room.snapshot.armyFactions[2]).toBe(cfg.presets[1].faction);
  expect(room.snapshot.missions.dispositions[2]).toBe(a);
  expect(room.snapshot.missions.dispositions[1]).toBe(b);
  expect(room.snapshot.layout.id).toBe(field.id);
});

test('complete five rounds through browser transport with a scripted human seat',async({page},info)=>{
  test.setTimeout(15*60_000);
  test.skip(process.env.TECHLAB_PRACTICE_FULL_BROWSER!=='1','Full game requires explicitly enabled long browser run');
  const scenario=await loadPracticeScenario();
  await page.goto('/practice');
  const localConfig=await (await page.request.get('/api/practice/config')).json();
  await page.getByRole('button',{name:'Начать тренировку'}).click();
  await expect(page.getByRole('heading',{name:/Тренировка [A-F0-9]{10}/})).toBeVisible({timeout:20_000});
  const session=await page.evaluate(()=>JSON.parse(localStorage.getItem('techlab-practice-session')!)) as {code:string;seat:Seat};
  const endpoint='/api/practice/sessions/'+session.code;
  // Exercise one real tabletop button, then use the same browser transport for
  // the scripted test driver so the thousands of possible board gestures need
  // not be hard-coded into this regression.
  await page.getByRole('button',{name:'Ролл-офф за стороны'}).click({timeout:20_000});
  // The test drives the human side through a real authenticated websocket
  // created in Chromium. The opponent is the actual local policy; the original
  // tabletop remains live, displaying every state and decision received.
  await page.evaluate(({url})=>new Promise<void>((resolve,reject)=>{
    const ws=new WebSocket(url);(window as any).__practiceHumanSocket=ws;
    ws.addEventListener('open',()=>resolve(),{once:true});
    ws.addEventListener('error',()=>reject(new Error('socket error')),{once:true});
  }),{url:new URL(endpoint+'/live',page.url()).href.replace(/^http/,'ws')});
  let count=0,previousVersion=-1,reloaded=false;
  const state=async()=>{
    const resp=await page.request.get(endpoint+'/state');
    expect(resp.ok()).toBeTruthy();
    return await resp.json() as Room&{practice:{problem?:string;modelVersion:string;thinking:boolean}};
  };
  for(let attempts=0;attempts<3000;attempts++){
    const room=await state();
    if(room.snapshot.finished)break;
    if(room.practice.problem)throw Error(room.practice.problem+' at round '+room.snapshot.round+' phase '+room.snapshot.phase);
    if(room.version!==previousVersion&&room.snapshot.firstPlayer)console.log('browser game',room.version,room.snapshot.round,room.snapshot.phase,room.snapshot.active);
    previousVersion=room.version;
    if(!decisionOwners(room.snapshot,scenario.config).includes(session.seat)){await page.waitForTimeout(100);continue;}
    const plan=await choosePracticeAction(room.snapshot,session.seat,{...scenario.config,budgetMs:1000});
    if(!plan)throw Error('No test-driver legal action at '+room.version+' phase '+room.snapshot.phase);
    const command:Command={id:randomUUID(),version:room.version,action:plan.action};
    const submit=()=>page.evaluate(command=>new Promise<{type:string;error?:string;duplicate?:boolean;version?:number}>((resolve,reject)=>{
      const ws=(window as any).__practiceHumanSocket as WebSocket;
      const timer=setTimeout(()=>reject(Error('command timeout')),15_000);
      function listener(e:MessageEvent){const value=JSON.parse(e.data);if(value.id!==command.id||!['ack','error'].includes(value.type))return;
        ws.removeEventListener('message',listener);clearTimeout(timer);resolve(value);}
      ws.addEventListener('message',listener);ws.send(JSON.stringify(command));
    }),command);
    const outcome=await submit();
    if(outcome.type==='error'){
      if(outcome.error?.includes('Состояние изменилось')||outcome.error?.includes('Сейчас решение принимает соперник'))continue;
      throw Error('Rejected human test action '+JSON.stringify(plan.action)+' · '+outcome.error);
    }
    count++;
    if(count===1){
      const again=await submit();expect(again.type).toBe('ack');expect(again.duplicate).toBeTruthy();
      expect(again.version).toBe(outcome.version);
    }
    if(!reloaded&&count>=4){
      reloaded=true;await page.reload();
      await expect(page.getByRole('heading',{name:'Тренировка '+session.code})).toBeVisible({timeout:20_000});
      await page.evaluate(({url})=>new Promise<void>((resolve,reject)=>{
        const ws=new WebSocket(url);(window as any).__practiceHumanSocket=ws;
        ws.addEventListener('open',()=>resolve(),{once:true});ws.addEventListener('error',()=>reject(Error('socket error')),{once:true});
      }),{url:new URL(endpoint+'/live',page.url()).href.replace(/^http/,'ws')});
      expect((await state()).practice.modelVersion).toBe('baseline-v1');
    }
  }
  const final=await state();expect(final.snapshot.finished).toBeTruthy();expect(final.snapshot.round).toBe(5);
  await expect(page.locator('.match-outcome').getByText(/Партия завершена/)).toBeVisible();
  const replay=await page.request.get(endpoint+'/replay'),analysis=await page.request.get(endpoint+'/analysis');
  expect(replay.ok()).toBeTruthy();expect(analysis.ok()).toBeTruthy();
  const data=await replay.json(),report=await analysis.json();expect(data.events.at(-1).after.finished).toBeTruthy();
  expect(report.decisions.length).toBeGreaterThan(10);
  for(const [name,artifact] of [['local-replay.json',data],['local-analysis.json',report],['local-configuration.json',localConfig]] as const){
    const path=info.outputPath(name);
    await writeFile(path,JSON.stringify(artifact));
    await info.attach(name,{path,contentType:'application/json'});
  }
  const picker=page.locator('label.file').filter({hasText:'Открыть файл повтора'}).last().locator('input[type=file]');
  await picker.setInputFiles({name:'local-replay.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.getByRole('button',{name:'Закрыть повтор'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Повтор партии'})).toBeVisible();
  const slider=page.getByLabel('Событие повтора',{exact:true});
  await slider.press('End');
  await expect(slider).toHaveValue(String(data.events.length));
  await page.getByRole('button',{name:'Закрыть повтор'}).click();
  await expect(page.locator('.match-outcome')).toBeVisible();
  console.log('complete local browser game: human scripted decisions',count,'scores',final.snapshot.scores);
});
