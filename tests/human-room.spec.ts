import { test, expect } from '@playwright/test';
import pg from 'pg';
import { connect } from './room-client';

test('создание отклоняет устаревшие режимы без резервирования места', async ({request}) => {
  const db = process.env.ROOM_TEST_DATABASE && new pg.Pool({connectionString:process.env.ROOM_TEST_DATABASE});
  const counts = async () => db && (await db.query(
    'SELECT (SELECT count(*) FROM rooms), (SELECT count(*) FROM seats) AS seats, (SELECT count(*) FROM sessions) AS sessions'
  )).rows[0];
  try {
    const before = await counts();
    for (const data of [{practice:'tyranids'}, {codex:true}, {modelProvider:'deepseek'}, {opponent:{source:'random'}},
      {practice:'listhammer'}, {recentRosterIds:[]}, {lastRosterFaction:'Tyranids'}, {localBots:true}]) {
      const response=await request.post('/api/create',{data});
      expect(response.status()).toBe(400);
      expect(response.headers()['set-cookie']).toBeUndefined();
    }
    for (const url of ['/api/self-play','/api/local-codex/create']) {
      expect((await request.post(url)).status()).toBe(404);
    }
    expect(await counts()).toEqual(before);
    const room=await request.post('/api/create',{data:{}});
    expect(await room.json()).toMatchObject({seat:1});
    if (before) expect(await counts()).toEqual(Object.fromEntries(Object.entries(before).map(([k,v])=>[k,String(Number(v)+1)])));
  } finally {
    if (db) await db.end();
  }
});

test('два игрока сохраняют очки после восстановления и подтверждают финал', async ({browser,baseURL}) => {
  const first=await browser.newContext(), second=await browser.newContext();
  const {code}=await (await first.request.post('/api/create')).json();
  const a=await connect(first.request,baseURL!,code);
  expect(a.current().seats).toBe(1);
  const {recovery,seat}=await (await second.request.post('/api/join',{data:{code}})).json();
  expect(seat).toBe(2);
  const b=await connect(second.request,baseURL!,code);
  await expect.poll(()=>a.current().seats).toBe(2);
  const v=a.current().version;
  await a.send({type:'proposeScore',category:'primary',value:4},v);
  await expect.poll(()=>b.current().snapshot.scores?.[1]?.primary).toBe(4);
  await b.send({type:'request'},v,/изменилось/);
  await a.send({type:'endMatch',reason:'Финал'},v+1);
  await a.send({type:'approve'},v+2,/.+/);
  b.close();
  await second.clearCookies();
  expect((await second.request.get('/api/rooms/'+code+'/replay')).status()).toBe(401);
  const restored=await second.request.post('/api/recover',{data:{recovery}});
  expect(await restored.json()).toEqual({code,seat:2});
  const back=await connect(second.request,baseURL!,code);
  expect(back.current().snapshot.scores?.[1]?.primary).toBe(4);
  await back.send({type:'approve'},v+2);
  await expect.poll(()=>a.current().version).toBe(v+3);
  const file=await (await second.request.get('/api/rooms/'+code+'/replay')).json();
  expect(file.events.at(-1).after.scores[1].primary).toBe(4);
  a.close();
  back.close();
  await Promise.all([first.close(),second.close()]);
});

test('игрок вручную заменяет несовместимую диспозицию и подтверждает её отдельно',async({page,baseURL})=>{
  const {code}=await (await page.request.post('/api/create')).json();
  const peer=await page.context().browser()!.newContext();
  await peer.request.post('/api/join',{data:{code}});
  const a=await connect(page.request,baseURL!,code);
  const b=await connect(peer.request,baseURL!,code);
  const {rosterFixture}=await import('./fixture-roster');
  const roster=await rosterFixture('tyranids');
  await a.send({...roster,dispositions:['Disruption']},a.current().version);
  await expect.poll(()=>b.current().version).toBe(a.current().version);
  await b.send(roster,b.current().version);
  await page.addInitScript(code=>localStorage.setItem('techlab-session',JSON.stringify({code,seat:1})),code);
  await page.route('**/mission-pack',async route=>{
    const response=await route.fetch();
    const {pack}=await response.json();
    await route.fulfill({json:{pack:{...pack,dispositions:['Take and Hold','Reconnaissance']}}});
  });
  await page.goto('/');
  const dialog=page.getByRole('dialog',{name:/Force Disposition/});
  const replace=dialog.getByRole('button',{name:'Заменить диспозиции в ростере'});
  await expect(replace).toBeDisabled();
  await dialog.getByLabel('Take and Hold').check();
  await replace.click();
  await expect.poll(()=>a.current().snapshot.armyDispositions?.[1]).toEqual(['Take and Hold']);
  expect(a.current().snapshot.missions?.dispositionQueued).toBeUndefined();
  await dialog.getByRole('button',{name:'Подтвердить Force Disposition'}).click();
  await expect.poll(()=>b.current().snapshot.missions?.dispositionQueued).toContain(1);
  expect(b.current().snapshot.missions?.privateDispositions).toBeUndefined();
  a.close(); b.close(); await peer.close();
});
