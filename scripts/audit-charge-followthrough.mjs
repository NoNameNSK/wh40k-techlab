// Compare observed positions and consolidation eligibility on saved legal replays.
import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { chargeFor, consolidationObjectives, distanceToObjective, fightMoveDistance, modelInObjectiveRange,
  pileInTargets } from '@techlab/protocol';
import { effectiveControl } from '../apps/server/ai-policy.ts';

const [id, rawIndex, ...paths] = process.argv.slice(2);
const marker = Number(rawIndex);
const unit = model => model.id.split('-').slice(0, 2).join('-');
for (const path of paths) {
  const replay = JSON.parse(zstdDecompressSync(readFileSync(path)));
  const events = replay.events.filter(e => !e.voided && e.version >= replay.forkedAt);
  if (events[0]?.version !== replay.forkedAt) throw new Error('Expected a replay with its exact frozen prefix');
  const [start] = events, [actor] = id.split('-').map(Number);
  let prior, rows = [];
  for (const event of events) {
    const s = event.after, objective = s.layout?.objectives[marker];
    const models = (s.models ?? []).filter(m => m.position && m.wounds > 0 && unit(m) === id);
    if (!objective) throw new Error('Layout missing requested marker');
    const control = effectiveControl(s)[marker];
    const roll = chargeFor(s, id);
    const stat = { controller: control.controller, contributors: [...new Set(control.contributing.map(k => k.split('-').slice(0, 2).join('-')))],
      alive: models.length, models: models.map(m => ({ id: m.id, position: m.position, wounds: m.wounds,
        markerDistance: distanceToObjective(m, objective), onMarker: modelInObjectiveRange(m, objective) })) };
    const moved = JSON.stringify(stat.models.map(m => m.position)) !== prior?.positions;
    const held = JSON.stringify([stat.controller, stat.contributors]);
    const stage = [s.round, s.active, s.phase].join(':');
    const ownFight = s.round === start.after.round && s.active === actor && s.phase === 4 && models.length > 0;
    const geometry = ownFight ? { possibleObjectiveIndices: consolidationObjectives(s, models).map(x => x.index),
      alternateEnemyGroups: [...pileInTargets(s, models, Math.max(...models.map(m => fightMoveDistance(s, m)))).groups.keys()] } : undefined;
    const next = { stage, held, positions: JSON.stringify(stat.models.map(m => m.position)),
      wounds: JSON.stringify(stat.models.map(m => m.wounds)), possible: JSON.stringify(geometry), charge: roll?.successful ?? null };
    if (!prior || stage !== prior.stage || held !== prior.held || moved || next.wounds !== prior.wounds ||
        next.possible !== prior.possible || next.charge !== prior.charge) {
      rows.push({ version: event.version, stage, label: event.label, ...stat, geometry, charged: next.charge });
    }
    prior = next;
  }
  console.log(JSON.stringify({ source: path.split('/').slice(-2).join('/'), seed: replay.seed, at: replay.forkedAt,
    unit: id, marker, rows, scope: 'Marker geometry on actual replay snapshots. Consolidation helper returns eligibility, not a full movement route witness.' }));
}
