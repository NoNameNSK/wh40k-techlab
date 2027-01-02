import { randomBytes,randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setImmediate as yieldTurn } from 'node:timers/promises';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import { command, initial, matchesMissionPair, phases, coherenceCasualtyUnits, currentFightMovement, fightOrder,
  type Command, type Layout, type MissionPack, type Room, type Roster, type Seat, type Snapshot } from '@techlab/protocol';
import { armyReference, detachmentSelection } from '../army-reference.ts';
import { gdcMissionCards } from '../gdc-files.ts';
import { MatchError } from '../match.ts';
import { secondaryScoringOptions } from '../mission-options.ts';
import { maskSnapshot, publicStep } from '../replay-view.ts';
import { candidateCoverage, decisionOwners, isPracticeAction } from './candidates.ts';
import { automatedActionAllowed, PracticeSimulator, type PracticeConfig } from './simulator.ts';
import type { LoadedAnyPracticeModel } from './intent-model.ts';
import type { EvaluationBudget } from './evaluation.ts';

export type PracticePreset = { id:string; name:string; roster:Roster; faction:string; detachment:string; disposition:string };
export type LocalPracticeVersion = { id:string; fingerprint:string; rulesVersion:string; model?:LoadedAnyPracticeModel;
  admission:'baseline'|'verified'; search?:boolean; budget?:EvaluationBudget };
export type LocalPracticeDecision = { action:Command['action']; explanation:string[]; elapsedMs:number; fallback:boolean; simulations:number };
export interface LocalPracticeOptions {
  config:PracticeConfig;
  presets:readonly PracticePreset[];
  versions:readonly LocalPracticeVersion[];
  activeVersion:string;
  choose:(snapshot:Snapshot,seat:Seat,options:{layouts:Layout[];missionPack?:MissionPack;budgetMs:number;maxSimulations?:number;search?:boolean;model?:LoadedAnyPracticeModel})=>Promise<LocalPracticeDecision|undefined>;
  decisionBudgetMs?:number;
  maxSessions?:number;
}
type PracticeRoom = Room & { practice:{modelVersion:string; rulesVersion:string; thinking:boolean; problem?:string; human:Seat} };
type Session = {
  code:string; secret:string; simulator:PracticeSimulator; human:Seat; bot:Seat;
  version:LocalPracticeVersion; sockets:Set<WebSocket>; commands:Map<string,number>; queue:Promise<unknown>;
  thinking:boolean; stopped?:string; scheduled:boolean; consecutiveBot:number; decisions:{version:number;round:number;phase:number;decision:LocalPracticeDecision}[];
};
const opposite=(s:Seat):Seat=>s===1?2:1;
const codeSchema=z.string().regex(/^[A-F0-9]{10}$/);
const createSchema=z.strictObject({
  humanRoster:z.string().min(1).max(100), botRoster:z.string().min(1).max(100),
  humanDisposition:z.string().min(1).max(100), botDisposition:z.string().min(1).max(100),
  layout:z.string().min(1).max(100), humanSeat:z.union([z.literal(1),z.literal(2)]),
  modelVersion:z.string().min(1).max(200).optional(),
});
/** A second listener must not trust proxy headers or DNS-rebinding hosts.
 * The normal room service never imports/registers this API. */
function localRequest(request:FastifyRequest, requireOrigin=false){
  const address=request.socket.remoteAddress;
  if(address && address!=='127.0.0.1' && address!=='::1' && address!=='::ffff:127.0.0.1')
    throw new MatchError('Тренировка доступна только на локальном компьютере',403);
  let parsed:URL;
  try { parsed=new URL('http://'+request.headers.host); } catch { throw new MatchError('Недопустимый адрес',403); }
  if(!['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)) throw new MatchError('Недопустимый адрес',403);
  if(requireOrigin){
    try { const origin=new URL(request.headers.origin??'http://invalid');
      if(origin.protocol!=='http:'||origin.host!==parsed.host)throw Error();
    }catch{throw new MatchError('Недопустимый источник',403);}
  }
}
const cookieKey=(code:string)=>'techlab_practice_'+code;
const cookie=(request:FastifyRequest,code:string)=>request.headers.cookie?.split(';').map(x=>x.trim())
  .find(x=>x.startsWith(cookieKey(code)+'='))?.slice(cookieKey(code).length+1);
const send=(socket:WebSocket,payload:unknown)=>{if(socket.readyState===1)socket.send(JSON.stringify(payload));};
const policyInput=(action:Command['action'],state:Snapshot)=>action.type==='endMatch'?
  !!state.finalScoring&&action.reason==='Завершено пять раундов':automatedActionAllowed(action)&&isPracticeAction(action);
const replayFrame=(state:Snapshot)=>{const visible=maskSnapshot(state);delete visible.rosterSources;return visible;};

export async function registerLocalPracticeApi(app:FastifyInstance,options:LocalPracticeOptions){
  if(!options.config.missionPack?.stagedSelection)throw Error('Local practice currently requires the supported staged mission pack');
  const pack=options.config.missionPack;
  const models=new Map<string,LocalPracticeVersion>();
  for(const v of options.versions){
    if(v.rulesVersion!==options.config.rulesVersion||models.has(v.id)||!/^([a-f0-9]{64})$/.test(v.fingerprint) ||
      v.admission==='verified'&&(!v.model||!v.budget||v.model.rulesVersion!==v.rulesVersion||v.model.sha256!==v.fingerprint) ||
      v.admission==='baseline'&&v.model)throw Error('Invalid/incompatible practice model version '+v.id);
    models.set(v.id,structuredClone(v));
  }
  if(!models.has(options.activeVersion))throw Error('Active model must be in accepted registry');
  let activeVersion=options.activeVersion, closing=false;
  const sessions=new Map<string,Session>();
  const presets=new Map(options.presets.map(v=>[v.id,structuredClone(v)]));
  const budget=options.decisionBudgetMs??1000;
  const maxSessions=options.maxSessions??8;
  if(!Number.isSafeInteger(maxSessions)||maxSessions<1||!Number.isSafeInteger(budget)||budget<1)throw Error('Invalid practice server limits');
  function requireSession(request:FastifyRequest&{params:{code:string}}){
    const code=codeSchema.parse(request.params.code), session=sessions.get(code);
    if(!session||cookie(request,code)!==session.secret)throw new MatchError('Требуется локальная сессия тренировки',401);
    return session;
  }
  function projection(s:Session):PracticeRoom{
    const events=s.simulator.publicHistory().map(({after,...event})=>event);
    return {code:s.code,seats:2,version:s.simulator.version,snapshot:s.simulator.observe(s.human),events,
      practice:{modelVersion:s.version.id,rulesVersion:s.version.rulesVersion,thinking:s.thinking,problem:s.stopped,human:s.human}};
  }
  function publish(s:Session){if(!s.sockets.size)return;const payload={type:'state',room:projection(s)};
    for(const socket of s.sockets)send(socket,payload);}
  function owner(s:Session,seat:Seat){return decisionOwners(s.simulator.observe(seat),s.simulator.config).includes(seat);}
  function transact<T>(s:Session,perform:()=>Promise<T>):Promise<T>{
    const promise=s.queue.then(perform,perform);s.queue=promise.catch(()=>undefined);return promise;
  }
  function schedule(s:Session){
    if(closing||s.scheduled||s.thinking||s.stopped||s.simulator.finished||!owner(s,s.bot))return;
    s.scheduled=true;
    setImmediate(()=>{s.scheduled=false;void runBot(s);});
  }
  async function runBot(s:Session){
    if(closing||s.thinking||s.stopped||s.simulator.finished||!owner(s,s.bot))return;
    s.thinking=true;publish(s);
    try{
      // Yield after each decision; human simultaneous approvals may advance
      // version while a bot plan runs. Never send the stale choice.
      for(let j=0;j<16&&!closing&&!s.simulator.finished&&owner(s,s.bot);j++){
        if(s.consecutiveBot>=256||s.decisions.length>=Math.min(3000,s.version.budget?.maxDecisionsPerGame??3000)){
          s.stopped='Достигнут предельный объём решений соперника; тренировка остановлена для разбора зависания.';
          break;
        }
        const version=s.simulator.version;
        const observed=s.simulator.observe(s.bot);
        const start=performance.now();
        const decision=await options.choose(observed,s.bot,{layouts:s.simulator.config.layouts,
          missionPack:pack,budgetMs:s.version.budget?.decisionMs??budget,
          maxSimulations:s.version.budget?.maxSimulationsPerDecision,search:s.version.search,model:s.version.model});
        if(version!==s.simulator.version){await yieldTurn();continue;}
        if(!decision||!policyInput(decision.action,observed)){
          s.stopped='Нет проверенного решения позиции '+version+'; тренировка приостановлена без пропуска правила.';
          break;
        }
        await transact(s,async()=>{
          if(closing||version!==s.simulator.version||!owner(s,s.bot))return;
          await s.simulator.dispatch(s.bot,decision.action,{version});
          s.consecutiveBot++;s.decisions.push({version:s.simulator.version,round:observed.round,phase:observed.phase,
            decision:{action:structuredClone(decision.action),explanation:[...decision.explanation],elapsedMs:performance.now()-start,
              fallback:decision.fallback,simulations:decision.simulations}});
        });
        publish(s);await yieldTurn();
      }
    }catch(error){
      // Visible error is useful but must not echo private snapshot data.
      s.stopped='Соперник остановлен: не удалось применить легальную команду в позиции '+s.simulator.version+'.';
      app.log.warn({message:error instanceof Error?error.message:String(error)},'Local practice decision rejected');
    }finally{s.thinking=false;publish(s);if(!s.stopped)schedule(s);}
  }
  app.setErrorHandler((error,request,reply)=>{
    if(error instanceof MatchError)return reply.code(error.status).send({error:error.message});
    if(error instanceof z.ZodError)return reply.code(400).send({error:'Некорректные параметры тренировки'});
    request.log.error(error);return reply.code(500).send({error:'Не удалось выполнить действие тренировки'});
  });
  app.addHook('onRequest',async(request)=>{localRequest(request,request.method!=='GET'&&request.method!=='HEAD');});
  await app.register(websocket,{options:{maxPayload:524288}});
  app.get('/api/practice/config',()=>({
    presets:[...presets.values()].map(({id,name,faction,detachment,disposition,roster})=>({id,name,faction,detachment,disposition,
      units:roster.map(u=>u.name),points:roster.reduce((total,u)=>total+(u.points??0),0)})),
    dispositions:pack.dispositions,primary:pack.primary,
    layouts:options.config.layouts.map(({id,name,missionPair,variant})=>({id,name,missionPair,variant})),
    versions:[...models.values()].map(({id,admission,rulesVersion,fingerprint,search,budget})=>({id,admission,rulesVersion,fingerprint,search,budget})),activeVersion,
  }));
  app.post('/api/practice/models/active',async request=>{
    const {version}=z.strictObject({version:z.string()}).parse(request.body);
    if(!models.has(version))throw new MatchError('Версия не допущена к тренировке',400);
    activeVersion=version;return {activeVersion};
  });
  app.get('/api/mission-cards',()=>gdcMissionCards());
  app.post('/api/practice/create',async(request,reply)=>{
    if(sessions.size>=maxSessions)throw new MatchError('Лимит локальных тренировок. Перезапустите локальный сервер для очистки.',429);
    const choice=createSchema.parse(request.body);
    const a=presets.get(choice.humanRoster),b=presets.get(choice.botRoster),v=models.get(choice.modelVersion??activeVersion);
    if(!a||!b||!v||!pack.dispositions.includes(choice.humanDisposition)||!pack.dispositions.includes(choice.botDisposition))
      throw new MatchError('Выберите поддерживаемые ростеры, миссии и версию',400);
    const pair:[string,string]=[pack.primary[choice.humanDisposition][choice.botDisposition],pack.primary[choice.botDisposition][choice.humanDisposition]];
    const selected=options.config.layouts.find(layout=>layout.id===choice.layout&&matchesMissionPair(layout.missionPair,pair));
    if(!selected)throw new MatchError('Раскладка не поддерживает выбранные миссии',400);
    const support=candidateCoverage({1:a.roster,2:b.roster},{1:[a.detachment],2:[b.detachment]});
    if(!support.supported)throw new MatchError('Неподдерживаемый ростер для тренировки: '+support.issues.join('; '),400);
    const config={...options.config,layouts:[selected]};
    const simulator=new PracticeSimulator(config, initial,randomBytes(4).readUInt32LE());
    const human=choice.humanSeat,bot=opposite(human);
    for(const [seat,preset,disposition] of [[human,a,choice.humanDisposition],[bot,b,choice.botDisposition]] as const){
      // Parse the normal game command schema: imported roster faction and
      // disposition must be official enum values, not arbitrary local strings.
      const action=command.parse({id:randomUUID(),version:simulator.version,action:{type:'setRoster',
        roster:structuredClone(preset.roster),armyFaction:preset.faction,detachments:[preset.detachment],dispositions:[disposition]}}).action;
      await simulator.dispatch(seat,action);
    }
    for(const [seat,disposition] of [[human,choice.humanDisposition],[bot,choice.botDisposition]] as const)
      await simulator.dispatch(seat,{type:'chooseDisposition',disposition});
    await simulator.dispatch(1,{type:'chooseLayout',id:selected.id});
    const code=randomBytes(5).toString('hex').toUpperCase(),secret=randomBytes(32).toString('base64url');
    const session:Session={code,secret,simulator,human,bot,version:structuredClone(v),sockets:new Set(),commands:new Map(),
      queue:Promise.resolve(),thinking:false,scheduled:false,consecutiveBot:0,decisions:[]};
    sessions.set(code,session);
    reply.header('Set-Cookie',cookieKey(code)+'='+secret+'; Path=/api/practice/sessions/'+code+'; HttpOnly; SameSite=Strict; Max-Age=2592000');
    reply.header('Cache-Control','no-store');
    schedule(session);
    return {code,seat:human,modelVersion:v.id};
  });
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/state',async(request,reply)=>{
    reply.header('Cache-Control','no-store');return projection(requireSession(request));
  });
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/layouts',request=>
    requireSession(request).simulator.config.layouts.map(({id,name,missionPair,variant})=>({id,name,missionPair,variant})));
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/mission-pack',request=>({pack:requireSession(request).simulator.config.missionPack??null}));
  app.get<{Params:{code:string;player:string}}>('/api/practice/sessions/:code/army-reference/:player',request=>{
    const s=requireSession(request),state=s.simulator.observe(s.human),seat=z.enum(['1','2']).parse(request.params.player)==='1'?1:2;
    return armyReference(state.armies?.[seat],state.rosterDetachments?.[seat],state.armyFactions?.[seat]);
  });
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/detachments',async request=>{
    const s=requireSession(request),state=s.simulator.observe(s.human);
    const [one,two]=await Promise.all(([1,2] as const).map(seat=>
      detachmentSelection(state.armies?.[seat],state.rosterDetachments?.[seat],state.armyFactions?.[seat])));
    return {1:one,2:two};
  });
  function secondaryChoices(s:Session){
    const state=s.simulator.observe(s.human);
    const actor=s.human,version=s.simulator.version,pending=state.pending;
    if(!state.firstPlayer||state.finished||state.finalScoring||state.phase!==4||coherenceCasualtyUnits(state).length||
      currentFightMovement(state)||fightOrder(state).next)return {version,options:[]};
    if(pending?.type==='transition'&&(pending.opponentSecondariesPending&&actor!==state.active||pending.activeMissionReviewDone&&actor===state.active))
      return {version,options:[]};
    const opening=s.simulator.events().find(e=>!e.voided&&e.after.round===state.round&&e.after.active===state.active&&e.after.phase===0&&!e.after.preBattle)?.after;
    const allowPartial=pending?.type==='transition'&&!!pending.endTurn&&!!pending.missionsSettled&&!pending.reaction;
    return {version,options:secondaryScoringOptions(state,actor,opening??state,undefined,{allowPartial})
      .filter(o=>o.card!=='plunder'||allowPartial)};
  }
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/secondary-scoring',request=>secondaryChoices(requireSession(request)));
  function humanActionAllowed(s:Session,action:Command['action']){
    // The ordinary tabletop sends explicit optional refusals in approvals.
    // These do not award points and are validated against active cards by the engine.
    if(action.type==='approve'&&action.declineSecondaries!==undefined)
      return policyInput({...action,declineSecondaries:undefined},s.simulator.observe(s.human));
    // A human may click an engine-computed achievement, never invent a score.
    // Require the exact card and amount from the same authoritative scorer.
    if(action.type==='scoreSecondary')return secondaryChoices(s).options.some(o=>o.card===action.card&&o.points===action.points);
    return policyInput(action,s.simulator.observe(s.human));
  }
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/replay',async(request,reply)=>{
    const s=requireSession(request);
    const events=s.simulator.events().map(e=>{
      const {version,actor,voided,label}=publicStep(e);
      return {version,actor,voided,label,after:replayFrame(e.after)};
    });
    return reply.header('Content-Disposition','attachment; filename="practice-'+s.code+'.json"').header('Cache-Control','no-store')
      .send({format:1,initial:replayFrame(s.simulator.tape().initial),events});
  });
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/analysis',async(request,reply)=>{
    const s=requireSession(request);
    if(!s.simulator.finished)throw new MatchError('Объяснения соперника доступны после партии',409);
    reply.header('Cache-Control','no-store');
    return {modelVersion:s.version.id,rulesVersion:s.version.rulesVersion,scores:s.simulator.observe(s.human).scores,
      decisions:s.decisions.map(({version,round,phase,decision})=>({version,round,phase,action:decision.action.type,
        explanation:decision.explanation,elapsedMs:decision.elapsedMs,fallback:decision.fallback,simulations:decision.simulations}))};
  });
  app.get<{Params:{code:string}}>('/api/practice/sessions/:code/live',{websocket:true,
    preValidation:async request=>{localRequest(request,true);requireSession(request);}},(socket,request)=>{
    const session=requireSession(request);session.sockets.add(socket);
    send(socket,{type:'state',room:projection(session)});schedule(session);
    socket.on('close',()=>session.sockets.delete(socket));
    socket.on('error',()=>session.sockets.delete(socket));
    socket.on('message',async raw=>{
      let id:string|undefined;
      try{
        const payload=JSON.parse(raw.toString());
        // Tabletop drag preview is client-only in local practice. It changes no
        // state and is never sent to the bot.
        if(payload?.type==='movementPreview')return;
        if(payload?.type==='templates')return send(socket,{type:'error',error:'Шаблоны не используются в тренировке'});
        const message=command.parse(payload);id=message.id;
        await transact(session,async()=>{
          const previous=session.commands.get(message.id);
          if(previous!==undefined){send(socket,{type:'ack',id:message.id,version:previous,duplicate:true});return;}
          if(message.version!==session.simulator.version)throw new MatchError('Состояние изменилось, повторите команду',409);
          if(!owner(session,session.human))throw new MatchError('Сейчас решение принимает соперник',409);
          if(!humanActionAllowed(session,message.action)||['setRoster','setRosterDetachments','chooseLayout','chooseDisposition'].includes(message.action.type))
            throw new MatchError('В тренировке недоступна ручная коррекция или изменение выбранного сценария',400);
          await session.simulator.dispatch(session.human,message.action,{version:message.version,human:true});
          const version=session.simulator.version;
          session.commands.set(message.id,version);
          session.stopped=undefined;session.consecutiveBot=0;
          publish(session);send(socket,{type:'ack',id:message.id,version,duplicate:false});
        });
        schedule(session);
      }catch(error){
        send(socket,{type:'error',id,error:error instanceof MatchError?error.message:'Команда тренировки отклонена',
          modelId:error instanceof MatchError?error.modelId:undefined});
        send(socket,{type:'state',room:projection(session)});
      }
    });
  });
  app.addHook('onClose',async()=>{closing=true;for(const session of sessions.values()){
    session.stopped='Локальный сервер завершён';for(const socket of session.sockets)socket.close(1001);
  }});
  return { sessions, getActiveVersion:()=>activeVersion };
}
