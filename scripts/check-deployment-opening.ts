import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { baseDistance, boardModelProfile, hasKeyword, replay, sightGeometry, totalPoints, visibleToShooter,
  type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, playerView, type Decision } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string' }, seed: { type: 'string', default: '1717' }, 'probe-movement': { type: 'boolean' },
} });
const seed = Number(values.seed);
if (!values.out || !positionals.length || !Number.isSafeInteger(seed)) {
  throw Error('Use --out DIRECTORY [--seed INTEGER] REPLAY ...');
}
const out = values.out;
await mkdir(out, { recursive: true });

const other = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');

function attackRank(decision: Decision, targets: Set<string>) {
  const action = decision.action;
  if (action.type === 'proposeShot' && targets.has(unitOf(action.target))) return 2;
  if (action.type === 'rollCharge' && action.targets?.some(target => targets.has(unitOf(target)))) return 1;
  return 0;
}

function firingMovementRank(state: Snapshot, decision: Decision, targets: Set<string>) {
  const { action } = decision;
  if (!values['probe-movement'] || (action.type !== 'moveUnit' && action.type !== 'reformUnit')) return 0;
  const models = state.models ?? [];
  const mover = models.find(model => model.id === action.id);
  if (!mover?.position) return 0;
  const selected = unitOf(mover.id);
  const hostile = models.filter(model => model.position && model.wounds > 0 && targets.has(unitOf(model.id)));
  const changes = action.type === 'reformUnit' ? new Map(action.moves.map(move => [move.id, move])) :
    new Map(models.filter(model => unitOf(model.id) === selected && model.position).map(model => [model.id, {
      position: { ...model.position!, x: model.position!.x + action.position.x - mover.position!.x,
        y: model.position!.y + action.position.y - mover.position!.y }, angle: model.angle,
    }]));
  const after = models.map(model => changes.has(model.id) ? { ...model, ...changes.get(model.id)! } : model);
  return after.filter(model => changes.has(model.id)).reduce((score, model) => {
    const range = Math.max(0, ...(boardModelProfile(state, model)?.weapons ?? []).map(weapon => weapon.range ?? 0));
    if (!range) return score;
    const sight = sightGeometry(state.layout, after, model, model.id);
    return score + hostile.filter(target => baseDistance(model, target) <= range && visibleToShooter(state, model, target, sight)).length;
  }, 0);
}

function runOpening(record: ReturnType<typeof replay.parse>, startIndex: number, focus: boolean) {
  return withEvaluationSeed(seed, () => {
    const events: MatchEvent[] = record.events.slice(0, startIndex + 1);
    let state: Snapshot = events.at(-1)!.after;
    const initial = state;
    const attacker = state.active;
    const defender = other(attacker);
    const tracked = (initial.models ?? []).filter(model => model.owner === defender && model.position && model.wounds > 0);
    const large = new Set(tracked.filter(model => hasKeyword(model.keywords, 'MONSTER', 'VEHICLE')).map(model => unitOf(model.id)));
    const actions: { event: number; actor: Seat; action: Decision['action']; label: string }[] = [];
    const errors = new Set<string>();
    const turnStart = events.find(event => event.after.firstPlayer && !event.after.preBattle &&
      event.after.active === attacker && event.after.round === 1 && event.after.phase === 0)?.after ?? initial;
    for (let step = 0; step < 350 && state.active === attacker && !state.finished; step++) {
      errors.clear();
      const seats = state.phase === 4 ? [defender, attacker] : [attacker, defender];
      const advanced = seats.some(actor => {
        const choices = candidates({ state: playerView(state), turnStart: playerView(turnStart), actor,
          ...decisionHistory(events, state, actor), autoFinish: true, profile: 'territory',
          layouts: state.layout ? [state.layout] : [], missions: state.missions?.pack });
        if (focus && actor === attacker) {
          const rank = choices.map(decision => ({ decision, score: attackRank(decision, large) + firingMovementRank(state, decision, large) }));
          choices.splice(0, choices.length, ...rank.sort((a, b) => b.score - a.score).map(option => option.decision));
        }
        return choices.some(({ action, reason }) => {
          try {
            const result = applyAction(state, events, actor, action, state.layout ? [state.layout] : [], state.missions?.pack);
            state = result.state;
            const version = (events.at(-1)?.version ?? 0) + 1;
            const label = result.label + (reason ? ' · ИИ: ' + reason : '');
            events.push({ version, actor, label, after: state, voided: false });
            actions.push({ event: version, actor, action, label });
            return true;
          } catch (error) {
            if (!(error instanceof MatchError)) throw error;
            errors.add(`${action.type}: ${error.message}`);
            return false;
          }
        });
      });
      if (!advanced) break;
    }
    const units = [...new Set(tracked.map(model => unitOf(model.id)))].map(unit => {
      const models = tracked.filter(model => unitOf(model.id) === unit);
      const remaining = models.map(model => state.models?.find(next => next.id === model.id)?.wounds ?? 0);
      return { unit, name: models[0].unit, large: large.has(unit), killed: remaining.filter(wounds => wounds <= 0).length,
        woundsLost: models.reduce((sum, model, index) => sum + Math.max(0, model.wounds - remaining[index]), 0) };
    });
    return { events, actions, units, attacker, defender, complete: state.active !== attacker || !!state.finished,
      errors: [...errors], vp: totalPoints(state.scores?.[attacker]) - totalPoints(initial.scores?.[attacker]) };
  });
}

for (const input of positionals) {
  const bytes = await readFile(input);
  const record = replay.parse(JSON.parse((input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8')));
  const index = record.events.findIndex(event => event.after.firstPlayer && !event.after.preBattle &&
    !event.after.pending && event.after.round === 1 && event.after.phase === 1);
  if (index < 0) throw Error('Replay lacks a completed first deployment: ' + input);
  const file = basename(input).replace(/-replay\.json(?:\.gz)?$/, '');
  const cases = [];
  for (const focus of [false, true]) {
    const { events, ...measure } = runOpening(record, index, focus);
    const output = join(out, `${file}-${focus ? 'large-targets' : 'ordinary'}-replay.json.gz`);
    await writeFile(output, gzipSync(JSON.stringify({ ...record, events: events.map(event => ({ ...event, after: playerView(event.after) })) })));
    cases.push({ ...measure, focus, replay: output });
  }
  await writeFile(join(out, `${file}-opening.json`), JSON.stringify({ seed, input, deploymentEvent: record.events[index].version, cases }, null, 2));
  console.log(JSON.stringify({ input, cases: cases.map(({ focus, complete, units }) => ({
    focus, complete, woundsLost: units.reduce((sum, unit) => sum + unit.woundsLost, 0), damaged: units.filter(unit => unit.woundsLost),
  })) }));
}
