import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initial, layout, type Room, type Snapshot } from '@techlab/protocol';
import { Board } from '../battlefield';
import { Approval } from '../approval';
import { MovementGuides } from '../movement-guides';
import type { HudPreset, Shot } from '../battle-hud';
import '../style.css';

const field = layout.parse({ id: 'hud-check', name: 'HUD check', terrain: [],
  objectives: [{ name: 'Центр', marker: { x: 20, y: 20 } }, { name: 'Удалённая цель', marker: { x: 55, y: 40 } }] });
const models: NonNullable<Snapshot['models']> = [
  { id: '1-0-0-0', name: 'Гвардеец', unit: 'Гвардия', owner: 1, position: { x: 19, y: 20 }, movement: 6,
    diameter: 32, width: 32, length: 32, shape: 'round', wounds: 3, maxWounds: 3, oc: 2, keywords: ['INFANTRY'] },
  { id: '2-0-0-0', name: 'Дозорный', unit: 'Дозор', owner: 2, position: { x: 21, y: 20 }, movement: 6,
    diameter: 32, width: 32, length: 32, shape: 'round', wounds: 4, maxWounds: 4, oc: 2, keywords: ['INFANTRY'] },
];
const shot: Shot = { type: 'shot', player: 1, attacker: models[0].id, target: models[1].id, weapon: 0, approvals: [1] };
const seed: Snapshot = { ...initial, layout: field, models, firstPlayer: 1, active: 1, round: 2, phase: 2,
  objectiveState: [{ controller: 1, secured: 1, securedControl: 5 }, { controller: null }] };
function Fixture() {
  const [pending, setPending] = useState<Shot>();
  const [hud, setHud] = useState<HudPreset>('field');
  const [painted, setPainted] = useState(false);
  const [action, setAction] = useState('');
  const snapshot = { ...seed, pending: pending ?? null };
  const room = { code: 'HUDTEST', version: 1, events: [], snapshot } as unknown as Room;
  return <>
    <div className="actions">
      <button type="button" onClick={() => setPending(shot)}>Открыть атаку</button>
      <button type="button" onClick={() => setHud('measure')}>Измерения</button>
      <label><input type="checkbox" checked={painted} onChange={e => setPainted(e.target.checked)} /> Фактура стола</label>
    </div>
    <output data-action>{action}</output>
    <Board layout={field} models={models} snapshot={snapshot} hud={hud} viewer={2} painted={painted} />
    <div style={{ position: 'relative', height: 220 }}>
      <MovementGuides guide={{ entries: [{ model: models[0], remaining: 3 }], anchorId: models[0].id, group: false, waypoints: [] }}
        boardModels={models} candidate={{ x: 25, y: 20 }} committed={false} layout={field} />
    </div>
    {pending && <Approval room={room} pending={pending} me={2} connected
      act={choice => { setAction(choice.type); setPending(undefined); }} />}
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
