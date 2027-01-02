import {movementCharacteristic, type Seat, type Snapshot} from '@techlab/protocol';
import type {Action} from '../../apps/server/practice/simulator.ts';

// Lab hypothesis: intercept a flank approach to our deployment zone.
// This is a proposed endpoint only. The simulator still decides legality.
export function screenProposal(s:Snapshot, seat:Seat, action:Action):Action|undefined {
  if (action.type!=='reformUnit' || action.moves.length!==1 || s.phase!==1 ||
      s.active!==seat || s.pending || !s.setup?.defender || !s.layout?.zones) return;
  const own = s.models?.find(m=>m.id===action.id && m.owner===seat);
  if (!own?.position) return;
  const zone = s.layout.zones[s.setup.defender===seat?'defender':'attacker'];
  if (!zone.length) return;
  const home = zone.reduce((p,v)=>({x:p.x+v.x/zone.length,y:p.y+v.y/zone.length}),{x:0,y:0});
  let best = Infinity, proposal:Action|undefined;
  for (const foe of s.models??[]) {
    if (foe.owner===seat || !foe.position || !foe.wounds) continue;
    const dx=home.x-foe.position.x, dy=home.y-foe.position.y, length=Math.hypot(dx,dy);
    if (!length) continue;
    const ux=dx/length, uy=dy/length;
    const x=own.position.x-foe.position.x, y=own.position.y-foe.position.y;
    // A model already in the corridor should not be pulled off its task.
    if (Math.abs(x*uy-y*ux)<Math.abs(x*ux+y*uy)) continue;
    const step=Math.min(length,movementCharacteristic(s,foe)*.7);
    const position={x:foe.position.x+ux*step,y:foe.position.y+uy*step};
    const travel=Math.hypot(position.x-own.position.x,position.y-own.position.y);
    if (travel>movementCharacteristic(s,own,true) || travel>=best) continue;
    best=travel;
    proposal={type:'reformUnit',id:own.id,moves:[{id:own.id,position,angle:own.angle??0}]};
  }
  return proposal;
}
