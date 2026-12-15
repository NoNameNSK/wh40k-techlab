#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const [command, rawRoom, arg, payload] = process.argv.slice(2);
const code = rawRoom?.toUpperCase();
const usage = 'node scripts/local-codex-game.mjs status ROOM | wait ROOM [seconds|until-turn] | choices ROOM VERSION | query ROOM VERSION JSON_ARRAY | act ROOM VERSION JSON_ACTION';
async function main() {
  if (!/^[A-F0-9]{10}$/.test(code ?? '') || !['status','wait','choices','query','act'].includes(command)) throw Error(usage);
  const port = process.env.TECHLAB_CODEX_PORT ?? process.env.PORT ?? '4233';
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw Error('Некорректный локальный порт');
  const host = process.env.TECHLAB_CODEX_IPV6 === '1' ? '[::1]' : '127.0.0.1';
  let token;
  try { token = (await readFile(new URL('../.techlab-local-codex/token', import.meta.url), 'utf8')).trim(); }
  catch { throw Error('В этом проекте не запущен локальный режим Codex'); }
  const local = 'http://' + host + ':' + port + '/api/local-codex/' + code;
  const send = async data => {
    const res = await fetch(local, {method:'POST', redirect:'error', signal:AbortSignal.timeout(35_000),
      headers:{'Authorization':'Bearer '+token, 'Content-Type':'application/json'}, body:JSON.stringify(data)});
    const content = await res.json();
    if (!res.ok) throw Error('HTTP ' + res.status + ': ' + (content.error ?? 'команда отклонена'));
    return content;
  };
  if (command === 'status') return send({op:'status'});
  if (command === 'wait') {
    const seconds = arg === 'until-turn' ? Infinity : Number(arg ?? 15);
    if (arg !== 'until-turn' && (!Number.isInteger(seconds) || seconds < 1 || seconds > 60)) {
      throw Error('wait: от 1 до 60 секунд или until-turn');
    }
    const end = Date.now() + seconds * 1000;
    let state;
    do {
      state = await send({op:'status'});
      if (state.state !== 'player' || Date.now() >= end) return state;
      await delay(1000);
    } while (true);
  }
  const version = Number(arg);
  if (!/^\d+$/.test(arg ?? '') || !Number.isSafeInteger(version) || (command !== 'choices' && !payload)) throw Error(usage);
  if (command === 'choices') return send({op:command,version});
  let json = payload;
  if (payload === '-') {
    process.stdin.setEncoding('utf8');
    json = '';
    for await (const chunk of process.stdin) {
      json += chunk;
      if (json.length > 500_000) throw Error('Слишком большой JSON действия');
    }
  }
  const data = JSON.parse(json);
  return send(command === 'query' ? {op:command, version, queries:data} : {op:command, version, action:data});
}
try { console.log(JSON.stringify(await main())); }
catch (error) { console.error(error.cause?.code === 'ECONNREFUSED' ? 'Локальный сервер NadvalCyberFly не отвечает' : error.message); process.exitCode=1; }
