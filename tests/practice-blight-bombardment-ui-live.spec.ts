import {test,expect} from '@playwright/test';
import Fastify from 'fastify';
import staticFiles from '@fastify/static';
import {fileURLToPath} from 'node:url';
import {matchesMissionPair,type Seat} from '@techlab/protocol';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {registerLocalPracticeApi} from '../apps/server/practice/local-api.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {blightUiFixture,blightUiOption} from './fixtures/practice-blight-bombardment-ui.ts';

test('local Blight Bombardment human browser: both prompt and radial send exact authoritative choices',async({browser})=>{
 test.skip(process.env.TECHLAB_BLIGHT_PRACTICE_BROWSER!=='1','Requires built web client and isolated loopback service');
 test.setTimeout(120_000);
 const scenario=await loadPracticeScenario(),presets=([1,2] as const).map(seat=>({...scenario.seats[seat],id:'seat'+seat,name:'Seat '+seat}));
 const first=presets[0].disposition,second=presets[1].disposition,pair:[string,string]=[scenario.missionPack.primary[first][second],scenario.missionPack.primary[second][first]],layout=scenario.layouts.find(l=>matchesMissionPair(l.missionPair,pair))!;
 const app=Fastify(),registry=await registerLocalPracticeApi(app,{config:scenario.config,presets,versions:[{id:'baseline-v1',fingerprint:'a'.repeat(64),rulesVersion:scenario.config.rulesVersion,admission:'baseline'}],activeVersion:'baseline-v1',choose:async()=>undefined});
 await app.register(staticFiles,{root:fileURLToPath(new URL('../apps/web/dist/',import.meta.url)),index:false});
 app.get('/practice',(_request,reply)=>reply.sendFile('index.html'));
 const base=await app.listen({host:'127.0.0.1',port:0});
 try{
  for(const [seat,hidden,radial] of [[1,false,false],[2,false,true],[2,true,false],[1,true,true]] as [Seat,boolean,boolean][]){
   const enemy=seat===1?2:1;
   const ctx=await browser.newContext({baseURL:base,viewport:{width:1440,height:1000}});
   try{
    const created=await ctx.request.post('/api/practice/create',{headers:{Origin:base},data:{humanRoster:'seat1',botRoster:'seat2',humanDisposition:first,botDisposition:second,layout:layout.id,humanSeat:seat}});
    expect(created.ok()).toBeTruthy();const saved=await created.json(),session=registry.sessions.get(saved.code)!;
    for(let i=0;i<100&&session.thinking;i++)await new Promise(r=>setTimeout(r,10));
    // Test-only seed in the real API's isolated registry, never an exposed
    // endpoint or actual user's game. The browser uses real authenticated WS.
    const state=blightUiFixture(seat,hidden),option=blightUiOption(state,seat);
    const sim=new PracticeSimulator({...scenario.config,layouts:[state.layout!],missionPack:scenario.missionPack},state,12345,10);
    session.simulator=sim;session.stopped=undefined;
    await ctx.addInitScript(saved=>localStorage.setItem('techlab-practice-session',JSON.stringify(saved)),saved);
    const page=await ctx.newPage(),frames:any[]=[];
    page.on('websocket',ws=>ws.on('framesent',event=>{try{frames.push(JSON.parse(String(event.payload)));}catch{}}));
    await page.goto('/practice');
    const dialog=page.getByRole('dialog',{name:'Blight Bombardment'});
    await expect(dialog).toBeVisible({timeout:20_000});
    if(radial){
      await dialog.getByRole('button',{name:'Свернуть',exact:true}).click();
      const token=page.getByLabel('Игровое поле').getByRole('button',{name:'Lord of Virulence '+seat+'-0-0-0',exact:true});
      await token.click();
      await expect(page.getByRole('button',{name:'Blight Bombardment · Hidden',exact:true})).toHaveCount(0);
      if(hidden)await page.getByRole('button',{name:'Blight Bombardment · нет видимых целей',exact:true}).click();
      else{
        await expect(page.getByRole('button',{name:'Blight Bombardment · нет видимых целей',exact:true})).toHaveCount(0);
        await page.getByRole('button',{name:'Blight Bombardment · Mixed',exact:true}).click();
      }
    }else{
      await expect(dialog.getByRole('button',{name:'Hidden',exact:true})).toHaveCount(0);
      if(hidden){
        await expect(dialog.getByRole('button',{name:'Visible',exact:true})).toHaveCount(0);
        await expect(dialog.getByRole('button',{name:'Mixed',exact:true})).toHaveCount(0);
        await dialog.getByRole('button',{name:'нет видимых целей',exact:true}).click();
      }else{
        await expect(dialog.getByRole('button',{name:'нет видимых целей',exact:true})).toHaveCount(0);
        await dialog.getByRole('button',{name:'Visible',exact:true}).click();
      }
    }
    await expect.poll(()=>sim.version).toBe(11);
    const target=hidden?undefined:enemy+(radial?'-2':'-1');
    const expected={type:'markForTimedEffect',id:seat+'-0-0-0',rule:'Blight Bombardment',...(target?{target}:{})};
    const action=frames.find(f=>f.action?.type==='markForTimedEffect')?.action;
    expect(action).toEqual(expected);expect(sim.events()[0].action).toEqual(expected);
    expect(sim.snapshot().timedEnemyMarks?.[option.key]?.target).toBe(target);
    expect(sim.snapshot().timedEnemyMarks?.[option.key]).toBeDefined();
    console.log('real local human browser',JSON.stringify({seat,hidden,radial,action,version:sim.version,successorSha:contentHash(sim.snapshot())}));
   }finally{await ctx.close();}
  }
 }finally{await app.close();}
});
