import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { battleTurnIndex, closeDeepStrikeOptions, initial, mayEnterReserveInFirstRound, sporeMineProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

function reserveState(round: number, early = false): Snapshot {
  const own = applyAction(initial, [], 1, {type:'setRoster', detachments:['Daemonic Incursion'], roster:[
    {name:'Reserve', models:[{...sporeMineProfile,name:'Reserve',rules:['Deep Strike'],keywords:['Legiones Daemonica','Khorne']}]},
    {name:'Bloodthirster', models:[{...sporeMineProfile,name:'Bloodthirster',keywords:['Legiones Daemonica','Khorne','Character']}]},
  ]}).state;
  const s = applyAction(own, [], 2, {type:'setRoster', roster:[{name:'Enemy',models:[{...sporeMineProfile,name:'Enemy'}]}]}).state;
  s.models![1].position={x:16,y:12};
  s.models![2].position={x:12,y:21};
  const before: Snapshot={...s,round,firstPlayer:1,active:1,phase:1,setup:{sideWinner:1,defender:1,ready:[1,2],
    formations:{1:{reserves:[0],deepStrike:[0],passengers:[]},2:{reserves:[],passengers:[]}}}};
  return early?{...before,earlyGateIngress:{'1-0':battleTurnIndex(before)}}:before;
}

async function mount(page: Page, s: Snapshot) {
  const dist=process.env.TECHLAB_RESERVE_UI_WEB_DIST;
  test.skip(!dist,'Set TECHLAB_RESERVE_UI_WEB_DIST to a built app');
  const code='RESERVE001';
  await page.route('http://localhost:4249/**', route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/')return route.fulfill({path:join(dist!,'index.html')});
    if(pathname==='/api/rooms/'+code+'/layouts')return route.fulfill({path:'tests/fixtures/layouts.json'});
    if(pathname==='/api/rooms/'+code+'/mission-pack')return route.fulfill({json:{
      pack:JSON.parse(readFileSync('tests/fixtures/missions.json','utf8')),
    }});
    if(pathname.startsWith('/api/rooms/'+code+'/army-reference/'))return route.fulfill({json:{
      core:[],profiles:[],factions:[],unmatchedDetachments:[],coreUnavailable:false,factionUnavailable:false,
    }});
    if(/^\/assets\/[\w.-]+$/.test(pathname))return route.fulfill({path:join(dist!,pathname)});
    return route.fulfill({status:404,json:{}});
  });
  await page.addInitScript(value=>localStorage.setItem('techlab-session',JSON.stringify({code:value,seat:1})),code);
  await page.routeWebSocket('**/api/rooms/'+code+'/live',socket=>socket.send(JSON.stringify({
    type:'state',room:{code,version:1,snapshot:s,seats:2,events:[]},
  })));
  await page.goto('http://localhost:4249/');
  await page.getByRole('button',{name:'Reserve · Reserve · 1-0-0-0',exact:true}).click();
}

test('round one reserve toolbar does not offer unavailable Deep Strike modes', async ({page})=>{
  const s=reserveState(1);
  expect(closeDeepStrikeOptions(s,1,'1-0-0-0')).toContain('Warp Rifts');
  expect(mayEnterReserveInFirstRound(s,'1-0-0-0')).toBe(false);
  await mount(page,s);
  await expect(page.getByText('Выход из резерва доступен со второго раунда',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Режим Deep Strike')).toHaveCount(0);
});

for(const [round,early] of [[2,false],[1,true]] as const) test('legal reserve arrival offers Warp Rifts: round '+round,async ({page})=>{
  const s=reserveState(round,early);
  if(early)expect(mayEnterReserveInFirstRound(s,'1-0-0-0')).toBe(true);
  await mount(page,s);
  const menu=page.getByLabel('Режим Deep Strike');
  await expect(menu).toBeVisible();
  await menu.selectOption('Warp Rifts');
  await expect(menu).toHaveValue('Warp Rifts');
});
