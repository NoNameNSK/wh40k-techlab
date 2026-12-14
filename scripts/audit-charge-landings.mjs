// Read-only inventory: compare legal endpoints, never substitute for a replay.
import { readFileSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { isDeepStrictEqual as equal } from 'node:util';
const persisted = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
import { chargeFor, chargeTargetUnits, inMeleeRange } from '@techlab/protocol';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [file, output, ...versions] = process.argv.slice(2);
const events = JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e => !e.voided);
const selected = new Set(versions.map(Number));
const normalize = id => id.split('-').slice(0, 2).join('-');
const profile = { ...activeTacticalPolicy, version: 'legacy-primary-reference', exactPrimaryMovement: false, objectiveHoldReply: false };
const legal = (state, history, actor, action, dice = []) => {
  try {
    return withRecordedMatchRandom([...dice], () => applyAction(state, history, actor, action, [state.layout], state.missions.pack), true);
  } catch (e) {
    if (!(e instanceof MatchError || e instanceof UnrecordedMatchRoll)) throw e;
    return { issue: e.message };
  }
};
function options(rolled, history, actor, roundOpen) {
  const view = playerView(rolled, actor);
  return candidates({ state: view, actor, turnStart: playerView(roundOpen, actor),
    ...decisionHistory(history, view, actor), layouts: [rolled.layout], missions: rolled.missions.pack, tacticalPolicy: profile,
    automaticMissionScoring: true, autoFinish: true, movementSearch: 'rollout', profile: 'territory' });
}

for (const [i, event] of events.entries()) {
  if (!i || (selected.size && !selected.has(event.version)) || !event.label.startsWith('Чардж · ')) continue;
  const prev = events[i - 1], start = prev.after, actor = start.active;
  const base = { at: prev.version, rolledAt: event.version, actor, round: start.round, label: event.label };
  const report = row => console.log(JSON.stringify({ ...base, ...row }));
  const entry = Object.entries(event.after.charges ?? {}).find(([k, r]) =>
    chargeFor(event.after, k) === r && !r.moved && !r.rerolled && !r.countercharge && !chargeFor(start, k));
  if (start.phase !== 3 || start.pending || event.after.pending || event.actor !== actor || !entry) {
    report({ unavailable: 'No uninterrupted regular successful declaration' }); continue;
  }
  const [unit, observed] = entry, targets = chargeTargetUnits(observed);
  const members = start.models.filter(m => m.position && m.wounds > 0 && normalize(m.id) === unit);
  const raw = observed.dice[0] + observed.dice[1];
  if (!members.length || !targets.length || raw < 5 || event.label.includes('Miracle Dice')) {
    report({ unavailable: 'Unsupported declaration or raw roll under 5' }); continue;
  }
  const action = { type: 'rollCharge', id: members[0].id, targets };
  const trail = events.slice(0, i);
  const opening = trail.find(e => e.after.active === actor && e.after.round === start.round && e.after.phase === 0 && !e.after.preBattle)?.after ?? start;
  const roll = dice => legal(start, trail, actor, action, dice);
  const actual = roll(observed.dice);
  const comparable = actual.state && equal(persisted(chargeFor(actual.state, unit)), observed);
  if (!comparable) { report({ unavailable: actual.issue ?? 'Reconstructed declaration differs from recorded Charge', observed, reconstructed: actual.state && persisted(chargeFor(actual.state, unit)) }); continue; }
  const rolledTrail = trial => [...trail, { ...event, label: trial.label, after: trial.state }];
  const actualTrail = rolledTrail(actual);
  function endpoint(reply) {
    if (!reply || reply.action.type !== 'reformUnit' || normalize(reply.action.id) !== unit) return;
    const applied = legal(actual.state, actualTrail, actor, reply.action);
    if (!applied.state || !chargeFor(applied.state, unit)?.successful || applied.state.pending) return;
    const placed = applied.state.models.filter(m => m.position && m.wounds > 0);
    const defenders = placed.filter(m => m.owner !== actor && targets.includes(normalize(m.id)));
    const attackers = placed.filter(m => normalize(m.id) === unit);
    const movement = attackers.map(m => {
      const old = members.find(a => a.id === m.id).position;
      return { id: m.id, distance: Math.hypot(m.position.x - old.x, m.position.y - old.y, (m.position.z ?? 0) - (old.z ?? 0)) };
    });
    return { decision: reply, directFighters: attackers.filter(m => inMeleeRange(m, defenders)).map(m => m.id), movement,
      ownMarkerContributors: effectiveControl(applied.state).flatMap((r, index) =>
        r.contributing.some(id => normalize(id) === unit) ? [index] : []),
      controllers: effectiveControl(applied.state).map(r => r.controller), label: applied.label };
  }
  const first = options(actual.state, actualTrail, actor, opening)[0];
  const regular = endpoint(first);
  if (!regular) { report({ raw, unavailable: 'Normal highest-ranked action is not a deterministic regular landing', first: first?.action.type }); continue; }
  const alternate = [];
  for (const less of [2, 1]) {
    const n = raw - less, dice = [Math.floor(n / 2), Math.ceil(n / 2)], trial = roll(dice);
    if (!trial.state || trial.state.pending || chargeFor(trial.state, unit)?.moved !== false) continue;
    const low = options(trial.state, rolledTrail(trial), actor, opening)[0];
    const fit = endpoint(low);
    if (!fit) continue;
    alternate.push({ sampledAtRaw: n, ...fit,
      changed: !equal(regular.decision.action, fit.decision.action),
      sameDirectFighters: equal(regular.directFighters, fit.directFighters),
      sameControl: equal(regular.controllers, fit.controllers),
      isShorter: Math.max(...fit.movement.map(m => m.distance)) < Math.max(...regular.movement.map(m => m.distance)) - .05 });
  }
  const chosen = alternate.find(a => a.changed && a.sameDirectFighters && a.isShorter);
  report({ raw, unit, unitName: members[0].unit, targets, regular, alternate, chosenAtRaw: chosen?.sampledAtRaw ?? null,
    scope: 'Frozen ordinary charge. Alternate selected at lower sampled budget but re-applied with the actual recorded dice. Direct engagement is not predicted damage.' });
  if (output !== '-' && chosen) {
    const d = { action, reason: 'Recorded charge target and two original dice' };
    const spec = { version: prev.version, actor, best: { eight: { decision: d, openingDice: observed.dice } },
      primaryReference: { all: { decision: d, openingDice: observed.dice, followCharge: chosen.decision.action } } };
    writeFileSync(`${output}-${prev.version}.json`, JSON.stringify(spec, null, 2) + '\n');
  }
}
