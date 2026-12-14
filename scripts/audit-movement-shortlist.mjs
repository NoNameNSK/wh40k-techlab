import { readFileSync } from 'node:fs';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { candidates, decisionHistory, effectiveControl, playerView, movementPrimaryForecast } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { auditCombatHold } from './audit-combat-hold.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';
const [filename, version] = process.argv.slice(2);
const events = JSON.parse((filename.endsWith('.zst') ? zstdDecompressSync : gunzipSync)(readFileSync(filename))).events.filter(e => !e.voided && e.version <= Number(version));
const board = events.at(-1)?.after;
if (events.at(-1)?.version !== Number(version) || !board || board.phase !== 1 || board.pending || board.preBattle) {
  throw Error('Fixture must point to an open movement window');
}
const actor = board.active;
const turnStart = events.find(e => e.after.active === actor && e.after.round === board.round &&
  e.after.phase === 0 && !e.after.preBattle)?.after ?? board;
const state = playerView(board, actor);
const frame = { state, actor, turnStart: playerView(turnStart, actor), profile: 'territory', layouts: [board.layout],
  missions: board.missions.pack, automaticMissionScoring: true, ...decisionHistory(events, state, actor) };
let evidence;
const choices = candidates({ ...frame, tacticalPolicy: process.env.TECHLAB_AUDIT_KEEP_MISSION === '1' ?
  { ...activeTacticalPolicy, reserveMissionMoveSlot: true } : activeTacticalPolicy, auditMovement: result => { evidence = result; } });
if (!evidence) throw Error('No movement audit produced');
const memo = new Map();
function inspect({ action }) {
  const key = JSON.stringify(action);
  if (memo.has(key)) return memo.get(key);
  let result;
  if (action.type === 'moveUnit' || action.type === 'reformUnit') {
    try {
      const { state: after } = withRecordedMatchRandom([], () => applyAction(board, [], actor, action, frame.layouts, frame.missions), true);
      result = { controllers: effectiveControl(after).map(m => m.controller),
        realizedBoard: movementPrimaryForecast(frame, after), pending: after.pending?.type ?? null, after };
    } catch (error) {
      if (!(error instanceof MatchError || error instanceof UnrecordedMatchRoll)) throw error;
    }
  }
  memo.set(key, result ?? null);
  return result;
}
const pools = {
  eight: evidence.rows.filter(r => r.checkedInEight),
  sixteen: evidence.rows.filter(r => r.retainedRank && r.retainedRank <= 16),
  retained: evidence.rows.filter(r => r.retainedRank),
  all: evidence.rows,
};
const summarize = (rows, missionFirst = false) => {
  const earnedAndHeld = row => row.currentVP + row.heldVP - row.lostOnReply;
  const ordered = [...rows].sort((a, b) => (missionFirst ? earnedAndHeld(b) - earnedAndHeld(a) : 0) || b.checkedScore - a.checkedScore || (a.retainedRank ?? Infinity) - (b.retainedRank ?? Infinity) || a.rawRank - b.rawRank);
  const row = ordered.find(r => inspect(r.decision));
  if (!row) return null;
  const { action, reason, movement } = row.decision;
  const { after, ...reducer } = inspect(row.decision);
  return { ...row, decision: { action, reason, movement }, reducer,
    checkedMs: Math.round(rows.reduce((sum, r) => sum + r.checkedMs, 0)), examined: rows.length };
};
const first = choices.find(decision => decision.movement && inspect(decision));
const best = Object.fromEntries(Object.entries(pools).map(([key, rows]) => [key, summarize(rows)]));
const primaryReference = Object.fromEntries(Object.entries(pools).map(([key, rows]) => [key, summarize(rows, true)]));
const combat = process.env.TECHLAB_AUDIT_COMBAT === '1' && best.eight ? auditCombatHold(frame, inspect(best.eight.decision).after) : undefined;
const meaningful = best.eight && best.all && best.all.checkedScore - best.eight.checkedScore >= .25;
console.log(JSON.stringify({ file: filename.split('/').slice(-2).join('/'), version: Number(version),
  actor, round: board.round, firstPlayer: board.firstPlayer, mission: board.missions.players[actor].primary,
  factions: board.rosterFactions ?? board.armyFactions, generated: evidence.generated, retained: evidence.retained,
  timings: evidence.timings, first: first?.action,
  checkedOutsideOrdinaryEight: evidence.rows.filter(r => r.checkedInEight && (r.retainedRank ?? Infinity) > 8).map(r => ({ rawRank: r.rawRank, retainedRank: r.retainedRank, heldVP: r.heldVP, action: r.decision.action })), best, primaryReference, combat,
  diagnostic: !meaningful ? 'no-meaningful-score-gap' : !best.all.retainedRank ? 'pruned-per-unit' :
    best.all.retainedRank > 8 ? 'pruned-global-eight' : 'check-order-or-tie',
}));
