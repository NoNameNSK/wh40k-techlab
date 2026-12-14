import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { distanceToObjective } from '@techlab/protocol';
import { homeObjective } from '../apps/server/ai-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan } from '../apps/server/ai-roster-plan.ts';

const paths=process.argv.slice(2);
const key = m => m.id.split('-').slice(0,2).join('-');
for(const path of paths) {
  const source = JSON.parse(zstdDecompressSync(readFileSync(path)));
  const events = source.events.filter(e => !e.voided);
  for (const seat of [1, 2]) {
    const prior = { legacy:undefined, execution:undefined };
    for (const round of [1, 2, 3, 4, 5]) {
      const event = events.find(e => e.after.firstPlayer && !e.after.preBattle &&
        e.after.active===seat && e.after.phase===1 && !e.after.pending && e.after.round===round);
      if (!event) continue;
      const state = event.after;
      const [roster, other] = await Promise.all([understandRoster(state,seat),understandRoster(state,3-seat)]);
      const opponent = assessOpponent(state,seat,other);
      const describe = task => {
        const unit=roster.units.find(u=>u.id===task.unit);
        const models=(state.models??[]).filter(m=>key(m)===task.unit&&m.position&&m.wounds>0);
        const goal=state.layout?.objectives[task.now.objective];
        const mission=state.missions?.players?.[seat];
        const forced=mission?.active.includes('a-tempting-target')?mission.temptingTarget:undefined;
        const forward=(state.layout?.objectives??[]).flatMap((m,i)=>m.marker&&
          (forced!==undefined?i===forced:i!==homeObjective(state,seat)&&i!==homeObjective(state,3-seat))?[i]:[]);
        const reachable=forward.filter(i=>models.some(m=>unit?.movement!==undefined&&
          distanceToObjective(m,state.layout.objectives[i])<=unit.movement));
        return { id:task.unit, name:task.name, role:task.role, marker:task.now.objective,
          points:unit?.points, distance:goal&&models.length?Math.min(...models.map(m=>distanceToObjective(m,goal))):null,
          ready:models.some(m=>m.oc>0&&!m.battleShocked),
          allBattleShocked:!!models.length&&models.every(m=>m.battleShocked),
          walkingRange:unit?.movement, aliveModels:models.length, reachableByStraightDistance:reachable };
      };
      const summary = {};
      for(const k of ['legacy','execution']){
        const plan=buildRosterTurnPlan(state,roster,prior[k],opponent,false,k==='execution',false);
        prior[k]=plan;
        summary[k]={missions:plan.units.filter(u=>u.role==='mission').map(describe),
          rosterAssignments:plan.units.map(u=>[u.unit,u.role,u.now.objective]),cpReservation:plan.cpReservation};
      }
      const diff = JSON.stringify(summary.legacy.rosterAssignments)!==JSON.stringify(summary.execution.rosterAssignments);
      console.log(JSON.stringify({path:path.split('/').slice(-2).join('/'), event:event.version, round, seat, faction:roster.faction,
        detachment:roster.detachments, primary:prior.legacy.primary, secondary:prior.legacy.secondary,
        changed:diff, missionsChanged:JSON.stringify(summary.legacy.missions)!==JSON.stringify(summary.execution.missions), summary,
        scope:'Frozen Movement opening. Plans recomputed separately each round; geometric distance is not an accepted move or a completed task.'}));
    }
  }
}
