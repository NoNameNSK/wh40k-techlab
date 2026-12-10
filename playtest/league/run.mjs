import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [command, number, ...args] = process.argv.slice(2);
const index = Number(number);
const fail = message => { throw new Error(message); };
if (command!=='summarize'&&(!Number.isInteger(index) || index < 1 || index > 50)) fail('Укажите номер матча 1–50');
const id = String(index).padStart(3, '0');
const root = 'playtest/league';
const scratch = join(tmpdir(), 'techlab-listhammer-' + id);
const evidence = join(root, 'evidence', 'game-' + id);
const resultPath = join(root, id + '-result.json');
const exportPath = join('playtest', 'replays', 'player-league-' + id + '.json');
const knownIds = ['d2537efeae366d59b7', '7a64cb97dbe0b1e660'];
const checkpoint = join(scratch, 'league-run.json');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const roomList = () => existsSync(scratch) ? readdirSync(scratch).filter(name => /^[A-F0-9]{10}$/.test(name)) : [];
const tactics = ['baseline', 'central-redundancy', 'quarter-pressure', 'late-shadow'];
function launch(argv, env = process.env) {
  const child = spawn(process.execPath, argv, { env, stdio: 'inherit' });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
}

function nextPlan(previous) {
  const tyranids = previous.scores[1];
  const knights = previous.scores[2];
  const earlyPrimary = previous.rounds[3][1].primary - previous.rounds[1][1].primary;
  const r4Primary = previous.rounds[4][1].primary - previous.rounds[3][1].primary;
  if (earlyPrimary < 18 || previous.tactic === 'baseline') return {
    tactic: 'central-redundancy',
    hypothesis: 'Второй монстр у центральной цели переживёт первый размен без отдачи центральных VP.',
    measure: 'Первичные VP Tyranids в R2 и R3, с контролем на начало и конец хода.',
    baseline: earlyPrimary,
  };
  if (tyranids.secondary < 4 && previous.tactic !== 'quarter-pressure') return {
    tactic: 'quarter-pressure',
    hypothesis: 'Lictor/Neurolictor доберутся до третьей четверти без потери центра.',
    measure: 'Вторичные VP Tyranids и сумма ранней первички, с отдельной записью Engage.',
    baseline: tyranids.secondary,
  };
  return {
    tactic: 'late-shadow',
    hypothesis: 'Shadow in the Warp в R4 помешает Knights довести Secure Asset до лимита и вернёт Tyranids большинство.',
    measure: 'Прирост первичных VP каждой стороны в R4 и число поражённых Battle-shock носителей OC.',
    baseline: { tyranids: r4Primary, knights: knights.primary, knightsR4: previous.rounds[4][2].primary - previous.rounds[3][2].primary },
  };
}

function seriesPlan(previous, game) {
  const next=nextPlan(previous);
  const controlled = game%3===0 && previous.tactic!=='baseline';
  if(!controlled)return { basedOn: previous.room, purpose:'exploration', ...next };
  return { basedOn:previous.room, purpose:'repeat', tactic:previous.tactic,
    hypothesis:'Проверяем повторяемость предыдущего тактического результата на той же раскладке и с теми же ростерами.',
    measure:'Разница VP, первичные R2–R3, вторичные, потери и первый ход. Сравнение по роли защитника и первому ходу.',
    baseline:{ firstPlayer:previous.firstPlayer, defender:previous.defender, score:previous.scores } };
}

function knightPlan(previous) {
  if (!previous) return { tactic: 'asset-baseline', hypothesis: 'Castellan выполняет Secure Asset, Errant прикрывает подход к №1.' };
  const tyranids = previous.scores[1];
  const knights = previous.scores[2];
  const engage = previous.engage?.filter(event => event.seat === 1).reduce((sum, event) => sum + event.vp, 0) ?? tyranids.secondary;
  if (engage >= 4 || previous.knights?.tactic === 'asset-relay') return {
    tactic: 'flank-intercept', basedOn: previous.room, previousFirstPlayer: previous.firstPlayer,
    hypothesis: 'Armiger сдержит фланговых Lictor до того, как они заработают Engage, а тяжёлые Knights сохранят контроль двух целей.',
    measure: 'VP Tyranids за Engage, раунд первого Engage, первичные VP Knights, сохранность Armiger.',
    baseline: { tyranidsSecondary: tyranids.secondary, engage, knightsPrimary: knights.primary },
  };
  return {
    tactic: 'asset-relay', basedOn: previous.room, previousFirstPlayer: previous.firstPlayer,
    hypothesis: 'Мобильный Armiger страхует Secure Asset на малорисковой цели, освобождая Castellan для более важного направления.',
    measure: 'Первичные VP Knights в R2–R4, раунд достижения 45, поздний контроль центральной цели.',
    baseline: { knightsPrimary: knights.primary, knightsR3: previous.rounds[3][2].primary },
  };
}

function analyze(previous, result, plan) {
  const tyranids = result.scores[1];
  const knights = result.scores[2];
  const previousGap = previous.scores[1].primary + previous.scores[1].secondary - previous.scores[2].primary - previous.scores[2].secondary;
  const observedGap = tyranids.primary + tyranids.secondary - knights.primary - knights.secondary;
  const rounds = Object.values(result.rounds).map(r => (r[1].primary + r[1].secondary) + '–' + (r[2].primary + r[2].secondary));
  const analysis = { ...plan, room: result.room, previousGap, observedGap, rounds, firstPlayer: result.firstPlayer,
    firstPlayerChanged: previous.firstPlayer !== result.firstPlayer,
    observed: { earlyPrimary: result.rounds[3][1].primary - result.rounds[1][1].primary,
      tyranidsSecondary: tyranids.secondary,
      tyranidsR4: result.rounds[4][1].primary - result.rounds[3][1].primary,
      knightsR4: result.rounds[4][2].primary - result.rounds[3][2].primary },
    losses: { tyranids: result.losses[1].points, knights: result.losses[2].points },
    next: nextPlan(result) };
  return analysis;
}

function median(values) {
  const ordered=[...values].sort((a,b)=>a-b);
  const middle=Math.floor(ordered.length/2);
  return ordered.length%2 ? ordered[middle] : (ordered[middle-1]+ordered[middle])/2;
}

function summarize() {
  const results=readdirSync(root).filter(name=>/^\d{3}-result\.json$/.test(name)).sort().map(name=>read(join(root,name)));
  const groups=new Map();
  for(const match of results) {
    const defender=match.defender??read(match.replay).events.at(-1).after.setup.defender;
    for(const seat of [1,2]) {
      const other=seat===1?2:1;
      const strategy=seat===1?match.tactic:match.knights?.tactic??'asset-baseline';
      const context={ seat, strategy, movedFirst:seat===match.firstPlayer, defender:seat===defender, map:match.map,
        opponentStrategy:seat===1?match.knights?.tactic??'asset-baseline':match.tactic };
      const key=JSON.stringify(context);
      if(!groups.has(key))groups.set(key,{ context, matches:[] });
      const scores=match.scores[seat];
      const opposing=match.scores[other];
      groups.get(key).matches.push({ game:match.index, room:match.room,
        vpGap:scores.primary+scores.secondary-opposing.primary-opposing.secondary });
    }
  }
  const output={ verified:results.length, cohorts:[...groups.values()].map(({context,matches})=>({
    ...context, games:matches.length, medianVpGap:median(matches.map(match=>match.vpGap)),
    interpretation:matches.length===1?'Одиночное наблюдение':'Число проверенных игр в сравнимых условиях',
    matches,
  })) };
  const path=join(root,'statistics.json');
  const draft=path+'.'+process.pid+'.tmp';
  write(draft,output);
  renameSync(draft,path);
}

function writeMatchSummary(result, plan, previous) {
  const tag=String(result.index).padStart(3,'0');
  const path=join(root, tag+'-'+result.room+'.md');
  if(existsSync(path))return;
  const army=seat=>seat===1?'Tyranids':'Imperial Knights';
  const total=score=>score.primary+score.secondary;
  const gap=total(result.scores[1])-total(result.scores[2]);
  const priorGap=previous ? total(previous.scores[1])-total(previous.scores[2]) : undefined;
  const roundLine=Object.values(result.rounds).map(round=>total(round[1])+'–'+total(round[2])).join(', ');
  const engage=result.engage.filter(event=>event.seat===1);
  const earlyPrimary=result.rounds[3][1].primary-result.rounds[1][1].primary;
  const r4Primary=result.rounds[4][1].primary-result.rounds[3][1].primary;
  const context=previous&&previous.firstPlayer===result.firstPlayer&&previous.defender===result.defender&&previous.map===result.map
    ? 'В предыдущей партии были те же роли, порядок и раскладка.' : 'При сравнении учитываем стартовые условия предыдущей партии.';
  const hypothesis=plan?.hypothesis??'Базовый игровой план';
  const plannedNext=nextPlan(result);
  const finalCP=[1,2].map(seat=>result.scores[seat].cp);
  const lines=[
    '# '+tag+' · Tyranids '+total(result.scores[1])+' — Imperial Knights '+total(result.scores[2]),'',
    'Защищались '+army(result.defender)+', первыми ходили '+army(result.firstPlayer)+'. В повторе зафиксировано '+
      result.events+' игровых действий и '+result.scoredWithReason+' начислений с причинами. Браузерные экспорты совпали.','',
    '- Счёт по раундам — '+roundLine+'. Разница для Tyranids '+gap+' VP'+
      (priorGap===undefined?'':', ранее '+priorGap+' VP')+'. '+context,
    '- Проверка плана Tyranids. '+hypothesis+' Получено '+earlyPrimary+
      ' первичных VP за R2–R3 и '+r4Primary+' первичных VP в R4.',
    '- Проверка плана Imperial Knights. '+result.knights.hypothesis+
      ' Knights закончили с '+result.scores[2].primary+' первичных. Tyranids получили '+
      engage.reduce((sum,event)=>sum+event.vp,0)+' VP за Engage'+
      (engage.length?' (первое начисление в R'+engage[0].round+')':'')+'.',
    '- Потери отрядов по полной стоимости составили '+result.losses[1].points+' pts у Tyranids и '+result.losses[2].points+
      ' pts у Knights. Осталось '+finalCP.join(' и ')+' CP соответственно.',
    '- Следующий кандидат на проверку. '+plannedNext.hypothesis+' '+plannedNext.measure,'',
    '[Машинные метрики](./'+tag+'-result.json) · [Тактический журнал](../replays/player-league-'+tag+
      '.md) · [Повтор](../replays/player-league-'+tag+'.json).','',
  ];
  writeFileSync(path,lines.join('\n'),{flag:'wx'});
}

function registerResult(result) {
  if(result.index<15)return;
  const registry=join(root,'registry.md');
  const tag=String(result.index).padStart(3,'0');
  const current=readFileSync(registry,'utf8');
  const prefix='## Партия '+tag+' · '+result.room;
  if(current.includes(prefix))return;
  const verified=readdirSync(root).filter(name=>/^\d{3}-result\.json$/.test(name)).length;
  const scores=[1,2].map(seat=>result.scores[seat].primary+result.scores[seat].secondary);
  const headline='Завершено **'+verified+'/50**. Последний проверенный итог — партия '+tag+
    '. [Статистика по тактике, первому ходу и стороне](./statistics.json).';
  const section=prefix+'\n\n- Tyranids '+scores[0]+' — Imperial Knights '+scores[1]+
    '. [Разбор](./'+tag+'-'+result.room+'.md) · [Метрики](./'+tag+'-result.json) · [Повтор](../replays/player-league-'+tag+'.json).\n\n';
  const footer='[Общий план серии]';
  const updated=current.replace(/^Завершено .+$/m,headline).replace(footer,section+footer);
  const draft=registry+'.'+process.pid+'.tmp';
  writeFileSync(draft,updated,{flag:'wx'});
  renameSync(draft,registry);
}

function verify(room) {
  if (!/^[A-F0-9]{10}$/.test(room ?? '')) fail('Укажите код комнаты');
  const folder = join(scratch, room);
  const one = readFileSync(join(folder, 'replay-player-1.json'));
  const two = readFileSync(join(folder, 'replay-player-2.json'));
  if (!one.equals(two) || !one.equals(readFileSync(exportPath))) fail('Два браузерных экспорта и сохранённый повтор должны совпасть');
  const { events, format } = JSON.parse(one.toString('utf8'));
  const final = events.at(-1)?.after;
  if (format !== 1 || final?.round !== 5 || !final.finished ||
      !events.at(-1).label.startsWith('Партия завершена: Завершено пять раундов')) fail('Нет подтверждённого финала пяти раундов');
  if (events.some((event, i) => i > 0 && event.version !== events[i - 1].version + 1)) fail('Нарушен порядок событий');
  let previousScores;
  let scoredWithReason = 0;
  for (const event of events) {
    const scores = event.after.scores;
    if (previousScores && scores && [1, 2].some(seat =>
      scores[seat].primary > previousScores[seat].primary || scores[seat].secondary > previousScores[seat].secondary)) {
      if (!/ VP · \S/.test(event.label)) fail('В событии ' + event.version + ' увеличились VP без записанной причины');
      scoredWithReason++;
    }
    previousScores = scores;
  }
  const declaration = read(join(root, 'evidence', 'declarations', room + '.json'));
  if (declaration.room !== 'Комната ' + room || declaration.listIds.join(',') !== knownIds.join(',')) fail('Нет предбоевого подтверждения двух проверенных ростеров');
  const result = { index, room, events: events.length, scoredWithReason, firstPlayer: final.firstPlayer, map: final.layout.id,
    defender: final.setup.defender,
    listIds: knownIds, replay: exportPath, sha256: createHash('sha256').update(one).digest('hex'),
    tactic: existsSync(checkpoint) ? read(checkpoint).tactic : args[1] ?? 'baseline',
    knights: existsSync(checkpoint) ? read(checkpoint).knights ?? knightPlan() : knightPlan(),
    picks: declaration.oath, scores: final.scores, rounds: {}, losses: {} };
  const engage = events.flatMap(event => {
    const match = /^Игрок ([12]) · вторичная миссия Engage on All Fronts · \+(\d+) VP/.exec(event.label);
    return match ? [{ seat: Number(match[1]), vp: Number(match[2]), round: event.after.round, event: event.version }] : [];
  });
  result.engage = engage;
  for (const seat of [1, 2]) {
    const roster = read(join(root, knownIds[seat - 1] + '.json')).roster;
    const army = final.armies[seat];
    const normalizeKeywords = units => units.map(unit => ({ ...unit,
      models: unit.models.map(model => ({ ...model, keywords: model.keywords.map(keyword => keyword.toUpperCase()) })) }));
    if (index === 1 && seat === 1) {
      // Match 001 used the enhancement's 4++ manually before the import field was added.
      const profile = roster.find(unit => unit.name === 'Norn Assimilator').models[0];
      if (!profile.rules.includes('Synaptoprescience') || profile.invulnerable !== 4) fail('Не совпал проверенный Synaptoprescience');
      delete profile.invulnerable;
    }
    if (army.reduce((sum, unit) => sum + unit.points, 0) !== 2000 ||
      !isDeepStrictEqual(normalizeKeywords(army), normalizeKeywords(roster))) fail('Состав, экипировка или профиль повтора отличаются от проверенного ростера');
    const destroyed = army.flatMap((unit, slot) => {
      const models = final.models.filter(model => model.owner === seat && Number(model.id.split('-')[1]) === slot);
      return models.length && models.every(model => model.wounds === 0) ? [{ name: unit.name, points: unit.points }] : [];
    });
    result.losses[seat] = { points: destroyed.reduce((sum, unit) => sum + unit.points, 0), destroyed };
    for (let round = 1; round <= 5; round++) {
      if (![0, 1, 2, 3, 4].every(phase => events.some(e => e.after.round === round &&
        e.after.active === seat && e.after.phase === phase && e.after.firstPlayer && !e.after.preBattle))) fail('Пропущен ход или фаза');
      const roundEnd = events.findLast(e => e.after.round === round).after;
      result.rounds[round] = roundEnd.scores;
    }
  }
  if (!existsSync(resultPath)) write(resultPath, result);
  else if (read(resultPath).sha256 !== result.sha256) fail('Этот номер серии уже относится к другому повтору');
  const summaryPlan=join(root,id+'-plan.json');
  const previousResult=join(root,String(index-1).padStart(3,'0')+'-result.json');
  writeMatchSummary(result,existsSync(summaryPlan)?read(summaryPlan):undefined,
    existsSync(previousResult)?read(previousResult):undefined);
  registerResult(result);
  const knightsAnalysis = join(root, id + '-knights-analysis.json');
  if (result.knights.basedOn && !existsSync(knightsAnalysis)) {
    const earlier = Array.from({ length: index - 1 }, (_, i) => join(root, String(index - i - 1).padStart(3, '0') + '-result.json'))
      .filter(existsSync).map(read);
    const sameFirstPlayer = earlier.filter(match => match.firstPlayer === result.firstPlayer && match.map === result.map);
    const matching = sameFirstPlayer.find(match => (match.defender ??
      read(match.replay).events.at(-1).after.setup.defender) === result.defender);
    write(knightsAnalysis, {
      ...result.knights,
      room, firstPlayer: result.firstPlayer, defender: result.defender,
      nearestMatchWithSameDeploymentAndFirstPlayer: matching ? { room: matching.room, knightsPrimary: matching.scores[2].primary,
        tyranidsSecondary: matching.scores[1].secondary, knightsR3: matching.rounds[3][2].primary } : null,
      observed: { engage: engage.filter(event => event.seat === 1),
        knightsPrimary: final.scores[2].primary,
        roundReached45: Object.keys(result.rounds).find(round => result.rounds[round][2].primary === 45) ?? null,
        knightsR3: result.rounds[3][2].primary,
        armigerLost: result.losses[2].destroyed.filter(unit => unit.name === 'Armiger Warglaive').length },
    });
  }
  summarize();
  console.log(JSON.stringify(result, null, 2));
}

if (command === 'series') {
  const last = Number(args[0] ?? 50);
  if (index < 2 || !Number.isInteger(last) || last < index || last > 50) fail('Используйте series <первый> <последний>, от 2 до 50');
  for (let game = index; game <= last; game++) {
    const tag = String(game).padStart(3, '0');
    const previousTag = String(game - 1).padStart(3, '0');
    const previous = read(join(root, previousTag + '-result.json'));
    const planPath = join(root, tag + '-plan.json');
    const plan = existsSync(planPath) ? read(planPath) : seriesPlan(previous, game);
    if (!existsSync(planPath)) write(planPath, plan);
    if (plan.basedOn !== previous.room) fail('Гипотеза опирается на другой предыдущий матч');
    const gameResult = join(root, tag + '-result.json');
    if (!existsSync(gameResult)) {
      console.log('Матч ' + tag + ' · ' + plan.hypothesis + ' ' + plan.measure);
      const code = await launch([process.argv[1], 'run', String(game), plan.tactic]);
      if (code !== 0) fail('Серия остановилась на матче ' + tag + '. Следующая комната не создавалась.');
    }
    const result = read(gameResult);
    if (result.tactic !== plan.tactic) fail('Заявленная поправка не совпала с тактикой в сыгранной партии');
    const analysisPath = join(root, tag + '-analysis.json');
    if (!existsSync(analysisPath)) write(analysisPath, analyze(previous, result, plan));
  }
} else if (command === 'summarize') {
  summarize();
} else if (command === 'verify') {
  verify(args[0]);
} else if (command === 'run' || command === 'resume') {
  const resume = command === 'resume';
  if(!resume&&existsSync(join(root,'stop-before-'+id))){
    fail('Запланированная пауза между матчами перед '+id+'. Новая комната не создана.');
  }
  const tactic = resume ? read(checkpoint).tactic : args[0];
  if (!tactics.includes(tactic)) fail('Выберите тактическую поправку: ' + tactics.join(', '));
  if (existsSync(resultPath) || existsSync(exportPath)) fail('Номер уже имеет повтор. Используйте verify.');
  const rooms = roomList();
  if (!resume && (rooms.length || existsSync(checkpoint))) fail('Этот номер уже запущен. Разберите состояние, затем используйте resume.');
  if (resume && (!rooms.includes(args[0]) || args[1] !== '--phase-boundary')) {
    fail('Для resume укажите комнату и --phase-boundary после проверки фактического состояния. Незавершённые броски требуют ручного восстановления.');
  }
  mkdirSync(scratch, { recursive: true });
  const previousFile = join(root, String(index - 1).padStart(3, '0') + '-result.json');
  if (!resume && index > 1 && !existsSync(previousFile)) fail('Сначала подтвердите предыдущий матч');
  const previous = index > 1 ? read(previousFile) : undefined;
  const currentPlanPath = join(root, id + '-plan.json');
  const repeat = existsSync(currentPlanPath) && read(currentPlanPath).purpose==='repeat';
  const knights = resume ? read(checkpoint).knights ?? knightPlan()
    : repeat&&previous?.knights ? { ...previous.knights, basedOn:previous.room, purpose:'repeat',
      previousFirstPlayer:previous.firstPlayer,
      baseline:{ knightsPrimary:previous.scores[2].primary, tyranidsSecondary:previous.scores[1].secondary,
        engage:previous.engage?.filter(event=>event.seat===1).reduce((sum,event)=>sum+event.vp,0) } }
    : knightPlan(previous);
  if (!resume) {
    write(checkpoint, { index, tactic, knights, started: new Date().toISOString(), listIds: knownIds });
    write(join(root, id + '-knights-plan.json'), knights);
  }
  const env = { ...process.env, TECHLAB_TEST_SERVER: 'external', PLAYWRIGHT_CHANNEL: 'msedge',
    TECHLAB_ARMAGEDDON_TEST: '1', TECHLAB_PLAYER_LEAGUE: '1', TECHLAB_PLAYER_VIEWPORT: '1440',
    TECHLAB_LEAGUE_GAME: String(index), TECHLAB_LEAGUE_TACTIC: tactic, TECHLAB_LEAGUE_KNIGHTS_TACTIC: knights.tactic, TECHLAB_LEAGUE_SCRATCH: scratch,
    TECHLAB_SAVED_ARMIES: join(root, knownIds[0] + '.json'), PORT: '4233' };
  for (const key of ['TECHLAB_COMPETITIVE_RESUME', 'TECHLAB_PLAYER_SWAP', 'TECHLAB_PLAYER_TEST_PROFILES',
    'TECHLAB_PLAYER_REAL_ROSTERS', 'TECHLAB_REAL_SETUP_ONLY', 'TECHLAB_PLAYER_SERIES', 'TECHLAB_PLAYER_VARIANT',
    'TECHLAB_RECOVER_R5_ERRANT', 'TECHLAB_RECOVER_EMISSARY_DEMISE', 'TECHLAB_RECOVER_EMISSARY_FIGHT',
    'TECHLAB_RECOVER_CASTELLAN_FIGHT','TECHLAB_RECOVER_UNROLLED_FIGHT']) delete env[key];
  if (resume) env.TECHLAB_COMPETITIVE_RESUME = join(scratch, args[0]);
  const output = evidence + (resume ? '-resume-' + Date.now() : '-runner');
  const code = await launch(['node_modules/@playwright/test/cli.js', 'test',
    'tests/agent-player-armageddon.spec.ts', '--reporter=line', '--output', output], env);
  if (code !== 0) fail('Матч не засчитан. Сессии и журнал сохранены в ' + scratch + ', диагностика в ' + output);
  const [room] = roomList();
  if (roomList().length !== 1) fail('Нужна ровно одна сохранённая комната для этого номера');
  verify(room);
} else {
  fail('Команды: series <первый> <последний>, run <номер> <тактика>, resume <номер> <комната> --phase-boundary, verify <номер> <комната>');
}
