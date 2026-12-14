import { readFileSync } from 'node:fs';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { effectiveControl } from '../apps/server/ai-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan } from '../apps/server/ai-roster-plan.ts';
const [oldPath, newPath, side = '1'] = process.argv.slice(2);
const actor = Number(side);
const pair = [oldPath, newPath].map(path => JSON.parse((path.endsWith('.zst') ? zstdDecompressSync : gunzipSync)(readFileSync(path))).events.filter(e => !e.voided));
const rivals = 3 - actor;
async function evidence(events) {
  let plan;
  const rows = [];
  for (const round of [1, 2, 3, 4, 5]) {
    const index = events.findIndex(({ after }) =>
      after.active === actor && after.phase === 1 && after.round === round && !after.preBattle && !after.pending);
    if (index < 0) continue;
    const opening = events[index].after;
    const owner = await understandRoster(opening, actor);
    const opponent = assessOpponent(opening, actor, await understandRoster(opening, rivals));
    plan = buildRosterTurnPlan(opening, owner, plan, opponent, false, true);
    const rivalStart = events.findIndex(({ after }, i) => i > index && after.active === rivals);
    const next = rivalStart >= 0 ? events.findIndex(({ after }, i) => i > rivalStart && after.active === actor) : -1;
    const terminal = events.at(-1).after;
    const ownTerminal = rivalStart < 0 && terminal.finished ? terminal : undefined;
    const beforeReply = rivalStart >= 0 ? events[rivalStart].after : ownTerminal;
    const afterReply = next >= 0 ? events[next].after : terminal.finished && rivalStart >= 0 ? terminal : undefined;
    const nextMovement = next < 0 ? undefined : events.slice(next).find(({ after }) =>
      after.active === actor && after.phase === 1 && after.round === afterReply.round && !after.pending);
    const count = s => s ? effectiveControl(s).filter(goal => goal.controller === actor).length : null;
    const taskReport = s => plan.units.filter(u => u.now.objective !== undefined).flatMap(u => {
      const goal = effectiveControl(s)[u.now.objective];
      return goal?.controller === actor && goal.contributing.some(id => id.startsWith(u.unit + '-'))
        ? [{ unit: u.unit, role: u.role, target: u.now.objective }] : [];
    });
    const markerDetails = s => s ? effectiveControl(s).map((goal,index) => ({ index, controller:goal.controller,
      oc:goal.oc, contributors:[...new Set(goal.contributing.map(id=>id.split('-').slice(0,2).join('-')))] })) : null;
    const owned = s => s ? effectiveControl(s).flatMap((goal,index)=>goal.controller===actor?[index]:[]) : null;
    const before = owned(beforeReply), after = owned(afterReply);
    const primary = s => s.scores?.[actor]?.primary ?? 0;
    const turn = round * 2 + actor;
    rows.push({ round, openingEvent:events[index].version, opening: count(opening),
      beforeReply: count(beforeReply), afterReply: count(afterReply), ownTerminal: Boolean(ownTerminal),
      beforeMarkers: markerDetails(beforeReply), afterMarkers: markerDetails(afterReply),
      retained: before && after ? before.filter(index=>after.includes(index)) : null,
      lost: before && after ? before.filter(index=>!after.includes(index)) : null,
      gained: before && after ? after.filter(index=>!before.includes(index)) : null,
      startingTasks: taskReport(opening), beforeTasks: beforeReply ? taskReport(beforeReply) : null,
      afterTasks: afterReply ? taskReport(afterReply) : null,
      missionActions:beforeReply ? (beforeReply.primaryObjectiveActions ?? []).filter(row=>row.owner===actor&&row.turn===turn) : null,
      linkTokens:beforeReply ? (beforeReply.missionObjectiveTokens ?? []).filter(row=>row.owner===actor&&row.kind==='link') : null,
      primaryEOTDelta: beforeReply ? primary(beforeReply)-primary(opening) : null,
      primaryDeltaEOTtoNextMovement: beforeReply && nextMovement ? primary(nextMovement.after)-primary(beforeReply) : null });
  }
  return { rows, final: events.at(-1).after.scores, finished: events.at(-1).after.finished ?? false };
}
const [old, current] = await Promise.all(pair.map(evidence));
function comparable(e) {
  const s = e.after;
  return JSON.stringify([s.round,s.active,s.phase,s.firstPlayer,s.layout?.id,s.models,s.pending,s.scores,s.missions]);
}
const firstDifference = pair[0].findIndex((event, index) => !pair[1][index] || comparable(event) !== comparable(pair[1][index]));
console.log(JSON.stringify({ actor, versions: pair.map(events => events.length), firstDifferenceIndex: firstDifference < 0 ? (pair[0].length === pair[1].length ? null : Math.min(...pair.map(p=>p.length))) : firstDifference,
  rolePlanEvidence:'role assignment recomputed from each movement opening (not a log of later replans)',
  old, current }, null, 2));
