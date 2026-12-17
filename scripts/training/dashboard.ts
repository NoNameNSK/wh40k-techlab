import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync,writeFileSync,readdirSync } from 'node:fs';
import { join,extname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { latest } from './coordinator.ts';
import type { TrainingJournal } from './journal.ts';
import type { Fit,Plan,Result } from './cycle.ts';
import type { FitProgress } from './fit-cache.ts';
import type { Status } from '../../apps/server/ai-channel.ts';

const token=()=>randomBytes(32).toString('hex');
const page='release/training-web';
export function state(j:TrainingJournal,number?:number) {
  const current=latest(j);
  const id=number??current?.id;
  const row=id?j.db.prepare('SELECT * FROM cycles WHERE id=?').get(id):undefined;
  const plan:Plan|undefined=row?JSON.parse(j.read(String(row.manifest)).toString()):undefined;
  const server=j.get<(Status&{time:number})|null>('server',null);
  const jobs=id?j.jobs(id):[];
  const stage=String(row?.stage??'collect');
  const fitRow=jobs.find(x=>x.stage==='fit');
  const fit:Fit|undefined=fitRow?.output?JSON.parse(j.read(fitRow.output).toString()):undefined;
  const totals=j.db.prepare(`SELECT count(*) AS games,
      count(*) FILTER(WHERE stage='replay') AS training,
      count(*) FILTER(WHERE stage='validate') AS validation
    FROM jobs WHERE status='complete' AND stage IN ('replay','validate','tournament','verify')`).get()!;
  const progress={
    games:Number(totals.games),training:Number(totals.training),validation:Number(totals.validation),
    replay:jobs.filter(job=>job.stage==='replay').length,
    validate:jobs.filter(job=>job.stage==='validate').length,
    fit:fitRow?.status,accepted:fit?.accepted,positions:fit?.samples.length,independent:fit?.independent.length,
    failures:jobs.filter(job=>job.status==='failed').map(job=>({stage:job.stage,reason:job.reason})),
  };
  const games=jobs.filter(x=>x.stage!=='fit'&&(x.status==='running'||x.output)).map(job=>{
    const result:Result|undefined=job.output?JSON.parse(j.read(job.output).toString()):undefined;
    const m=result?.match;
    return {id:job.id,stage:job.stage,status:job.status,game:JSON.parse(job.input).game,scenario:m?.scenario,
      opponent:m?.baselineVersion,score:m?.score,replay:m?.replayHash,
      delta:m?m.score[m.candidateSeat-1]-m.score[2-m.candidateSeat]:undefined};
  });
  const series=games.some(g=>g.stage==='verify')?'verify':'tournament';
  const scores=games.filter(g=>g.stage===series&&g.delta!==undefined).map(g=>g.delta!);
  const wins=scores.filter(d=>d>0).length;
  const history=j.db.prepare("SELECT * FROM history WHERE event NOT IN ('complete','collect') ORDER BY seq DESC LIMIT 150").all()
    .map(e=>({time:Number(e.time),event:String(e.event),details:JSON.parse(String(e.details))}));
  const fitProgress=fitRow?j.get<FitProgress|undefined>('fit-progress:'+fitRow.id,undefined):undefined;
  return {id,stage,progress,fitProgress,group:plan?.group,base:plan?.base.version,candidate:fit?.candidate.version??plan?.current.version,
    value:fit?.candidate[fit.group],old:plan&&plan.base[plan.group],manual:j.get('manual',false),paused:j.get('paused',''),
    wait:j.get('wait',''),offline:j.get('offline',false),retry:j.get('retry',0),missing:j.get('missing',[]),
    last:j.db.prepare('SELECT event,time FROM history ORDER BY seq DESC LIMIT 1').get(),
    saving:j.get('saving',false),resources:j.get('resources',{ram:0,disk:0,cpu:0,peak:0}),
    running:j.db.prepare("SELECT count(*) AS n FROM jobs WHERE status='running'").get()!.n,
    server:server?{time:server.time,version:server.policy?.version,generation:server.generation,receipt:server.receipt}:undefined,
    scores:scores.length?{n:scores.length,wins,draws:scores.filter(x=>x===0).length,
      losses:scores.filter(x=>x<0).length,mean:scores.reduce((n,x)=>n+x,0)/scores.length}:undefined,
    games,history:history.filter(x=>x.details.cycle===id||['transition','delivery','refused'].includes(x.event)),
    positions:fit?.samples.concat(fit.independent).map(p=>({replay:p.replay,event:p.event,verdict:p.verdict,preferred:p.preferred,
      horizon:p.horizon,baseline:p.baseline,
      options:p.options.map(o=>({action:o.decision.action.type,reward:o.reward,outcomes:o.outcomes,
        shot:o.decision.action.type==='proposeShot' ? o.decision.action.attacker+' → '+o.decision.action.target : undefined}))})),
    cycles:j.db.prepare('SELECT id,stage FROM cycles ORDER BY id DESC').all()};
}
export function dashboard(j:TrainingJournal,home:string,port:number){
  let login=token();
  const sessions=new Map<string,{csrf:string;expires:number}>();
  function issue() {
    login=token();
    writeFileSync(join(home,'open.url'),'[InternetShortcut]\r\nURL=http://127.0.0.1:'+port+'/#'+login+'\r\n',{mode:0o600});
  }
  let cached:{hash:string;events:any[]}|undefined;
  const http=createServer((req,res)=>{
    const host='127.0.0.1:'+port;
    const h=req.headers;
    const url=req.url??'';
    const fail=(code=403)=>{res.writeHead(code);res.end();};
    const send=(data:unknown)=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data));};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(h.host!==host||req.socket.remoteAddress!=='127.0.0.1'||Object.keys(h).some(k=>/^(forwarded|x-forwarded-|x-real-ip|via)/.test(k))||
        (h.origin||req.method!=='GET')&&h.origin!=='http://'+host) return fail();
    try{
      if(req.method==='GET'&&(url==='/'||/^\/assets\/[\w.-]+$/.test(url))){
        const path=join(page,url==='/'?'index.html':url);
        const content:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
        res.setHeader('Content-Type',(content[extname(path)]??'application/octet-stream')+'; charset=utf-8');
        res.end(readFileSync(path));return;
      }
      if(url==='/session'&&req.method==='POST'&&h['x-open']===login){
        issue();
        const id=token(),csrf=token();
        sessions.set(id,{csrf,expires:Date.now()+12*3600000});
        res.setHeader('Set-Cookie','ncf='+id+'; SameSite=Strict; HttpOnly; Path=/');
        return send({csrf});
      }
      const session=sessions.get(h.cookie?.match(/(?:^|; *)ncf=([a-f0-9]{64})(?:;|$)/)?.[1]??'');
      if(!session||session.expires<Date.now()) return fail();
      if(req.method==='POST'){
        if(h['x-csrf']!==session.csrf||!['/pause','/resume'].includes(url)) return fail();
        const manual=url==='/pause';
        if(manual!==j.get('manual',false)) j.transaction(()=>{
          j.set('manual',manual);j.set('saving',manual);j.log(manual?'pause':'resume',{});
        });
        return send({manual});
      }
      if(req.method!=='GET') return fail();
      const status=url.match(/^\/status(?:\/(\d+))?$/);
      if(status) return send({...state(j,Number(status[1])||undefined),csrf:session.csrf});
      const watch=url.match(/^\/watch\/([a-f0-9]{64})(?:\/(\d+))?$/);
      if(!watch) return fail(404);
      const id=watch[1];
      const row=j.db.prepare('SELECT j.status,r.hash,r.removed FROM jobs j LEFT JOIN replays r USING(id) WHERE j.id=?').get(id);
      if(!row) return fail(404);
      if(row.removed) return send({removed:true});
      if(row.hash){
        const hash=String(row.hash);
        if(cached?.hash!==hash) cached={hash,events:JSON.parse(gunzipSync(j.read(hash)).toString()).events};
        const events=cached.events;
        const index=Math.min(events.length,Math.max(1,Number(watch[2])||events.length));
        return send({event:index,total:events.length,state:events[index-1].after,
          labels:events.slice(Math.max(0,index-15),index).map(e=>e.label)});
      }
      const folder=join(home,'attempts');
      const dir=readdirSync(folder).find(d=>d.startsWith(id+'-'));
      if(!dir) return send({});
      send(JSON.parse(readFileSync(join(folder,dir,'live.json'),'utf8')));
    }catch{fail(404);}
  });
  http.listen(port,'127.0.0.1',()=>{
    const address=http.address();
    if(address&&typeof address!=='string') port=address.port;
    issue();
  });
  return http;
}
