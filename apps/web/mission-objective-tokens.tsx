import { useState } from 'react';
import { sensorMarkerSetupOptions, sensorMission, cpTurn, deathTrapAreas, inside, missionTokenLabels, objectiveAreas, objectiveMissionActions, objectiveMissionRules, objectiveMissionTokenKind, surveilActions,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';

export function SensorMarkerSetup({snapshot,seat,connected,act}:{
 snapshot:Snapshot;seat:Seat;connected:boolean;act:(action:Command['action'])=>unknown
}){
 const [chosen,setChosen]=useState<number[]>([]);
 const options=sensorMarkerSetupOptions(snapshot,seat);
 if(!options)return null;
 const selected=chosen.filter(area=>options.areas.includes(area));
 return <fieldset><legend>Locate and Deny · выберите {options.count} областей операции</legend>
   {options.areas.map(area=><label key={area}><input type="checkbox" checked={selected.includes(area)}
     disabled={!connected||(!selected.includes(area)&&selected.length>=options.count)}
     onChange={e=>setChosen(old=>e.target.checked?[...old,area]:old.filter(x=>x!==area))}/>Область {area+1}</label>)}
   <button type="button" disabled={!connected||selected.length!==options.count}
     onClick={()=>act({type:'chooseSensorOperationMarkers',areas:selected})}>Разместить маркеры операции</button>
 </fieldset>;
}
export function MissionObjectiveTokenToolbar({ snapshot, seat, connected, act }: {
  snapshot: Snapshot; seat: Seat; connected: boolean; act: (action: Command['action']) => unknown;
}) {
  const [selected, setSelected] = useState(0);
  const points = snapshot.layout?.objectives;
  if (!points?.length || !snapshot.missions?.players) return null;
  const objective = points[selected] ? selected : 0;
  const kind = objectiveMissionTokenKind(snapshot, seat);
  const count = snapshot.missionObjectiveTokens?.filter(token => token.owner === seat && token.objective === objective && token.kind === kind).length ?? 0;
  const options = objectiveMissionActions(snapshot, seat).filter(option => option.objective === objective);
  const surveil = surveilActions(snapshot, seat);
  const surveilled = (snapshot.surveilActions ?? []).filter(entry => entry.turn === cpTurn(snapshot));
  const locked = sensorMission(snapshot.missions.players[seat]?.primary) || kind === 'trap' || kind === 'link' || kind === 'decoy' || kind === 'consecrated' || kind === 'triangulated' || kind === 'intel' || snapshot.missions.players[seat]?.primary === 'Surveil the Foe' || !connected || !!snapshot.finished || !!snapshot.finalScoring ||
    !!snapshot.pending && (snapshot.pending.type !== 'transition' || !!snapshot.pending.endTurn);
  return <details className="mission-token-controls">
    <summary>Токены миссии</summary>
    <div className="actions">
      <select aria-label="Точка для токена миссии" value={objective} onChange={event => setSelected(Number(event.target.value))}>
        {points.map((point, index) => <option key={index} value={index}>{point.name}</option>)}
      </select>
      {options.map(option => <button key={option.unit} type="button" disabled={!connected} onClick={() =>
        act({ type: 'beginObjectiveMissionAction', unit: option.unit, objective })}>{option.name} · {option.unitName}</button>)}
      {surveil.map(option => <button key={option.unit + ':' + option.target} type="button" disabled={!connected} onClick={() =>
        act({ type: 'beginSurveil', unit: option.unit, target: option.target })}>Surveil the Foe · {option.unitName} ({option.unit}) → {option.targetName} ({option.target})</button>)}
      {(snapshot.consecrationUnits ?? []).filter(unit => unit.startsWith(seat + '-')).map(unit =>
        <span key={unit} className="status-pill">Consecration · {snapshot.models?.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit} ({unit})</span>)}
      {surveilled.map(entry => <span key={entry.target} className="status-pill">Surveilled · {(snapshot.models ?? []).find(model => model.id.startsWith(entry.target + '-'))?.unit ?? entry.target} ({entry.target})</span>)}
      <button type="button" disabled={locked || count > 0 && kind !== 'link'}
        onClick={() => act({ type: 'setMissionObjectiveToken', objective, present: true })}>Поставить {missionTokenLabels[kind]}</button>
      <button type="button" disabled={locked || !count}
        onClick={() => act({ type: 'setMissionObjectiveToken', objective, present: false })}>Снять свой токен{count > 1 ? ` (${count})` : ''}</button>
    </div>
  </details>;
}

export function MissionObjectiveTokenOverlay({ snapshot }: { snapshot?: Snapshot }) {
  if (!snapshot?.layout) return null;
  const pending = (snapshot.primaryObjectiveActions ?? []).filter(action => action.turn === cpTurn(snapshot) && action.completed === undefined &&
    snapshot.unitActions?.[action.unit] === action.turn && snapshot.interruptedUnitActions?.[action.unit] !== action.turn);
  const tokens = [
    ...(snapshot.missionObjectiveTokens ?? []).map(token => ({ ...token, pending: false, label: missionTokenLabels[token.kind] })),
    ...pending.map(action => ({ ...action, pending: true, label: objectiveMissionRules[action.mission].action })),
  ];
  const traps = snapshot.deathTraps ?? [];
  const trapAreas = traps.length ? deathTrapAreas(snapshot.layout) : [];
  const sensor = snapshot.sensorOperationMarkers ?? [];
  const choices=([1,2] as const).flatMap(n=>sensorMarkerSetupOptions(snapshot,n)?.areas??[]);
  if (!tokens.length && !traps.length && !sensor.length && !choices.length) return null;
  return <svg className="mission-objective-tokens" viewBox="0 0 60 44" preserveAspectRatio="none" role="img" aria-label="Токены миссии на карте">
    {/* Numbered areas make the setup and end-turn choices correspond to the map. */}
    {choices.map(area=>{
      const zone=snapshot.layout?.terrainAreas?.[area];if(!zone?.length)return null;
      const center=zone.reduce((p,q)=>({x:p.x+q.x/zone.length,y:p.y+q.y/zone.length}),{x:0,y:0});
      const point=inside(center,zone)?center:zone[0];
      return <g key={'sensor-option:'+area} className="mission-token-side-1 is-pending" transform={'translate('+point.x+' '+point.y+')'} aria-label={'Доступная область '+(area+1)}><circle r={.86}/><text textAnchor="middle" dominantBaseline="central">{area+1}</text></g>;
    })}
    {sensor.map(({area,owner})=>{
      const zone=snapshot.layout?.terrainAreas?.[area];
      if(!zone?.length)return null;
      const center=zone.reduce((p,q)=>({x:p.x+q.x/zone.length,y:p.y+q.y/zone.length}),{x:0,y:0});
      const point=inside(center,zone)?center:zone[0];
      return <g key={'sensor:'+area+':'+owner} className={'mission-token-side-'+owner}
        transform={'translate('+point.x+' '+point.y+')'} aria-label={'Область '+(area+1)+' · Маркер операции '+owner}>
        <title>Область {area+1} · Маркер операции · Игрок {owner}</title>
        <circle r={.86}/><text textAnchor="middle" dominantBaseline="central">{area+1}</text>
      </g>;
    })}
    {traps.map(({ area, owner }) => {
      const zone = trapAreas[area]?.area;
      if (!zone?.length) return null;
      const center = zone.reduce((p, q) => ({ x: p.x + q.x / zone.length, y: p.y + q.y / zone.length }), { x: 0, y: 0 });
      const point = inside(center, zone) ? center : zone[0];
      return <g key={'trap:'+area+':'+owner} className={'mission-token-side-' + owner}
        transform={'translate(' + point.x + ' ' + point.y + ')'} aria-label={'Область ' + (area + 1) + ' · Booby Trap'}>
        <title>Область {area + 1} · Игрок {owner} · Booby Trap</title>
        <circle r={.86} /><text textAnchor="middle" dominantBaseline="central">1</text>
      </g>;
    })}
    {snapshot.layout.objectives.flatMap((objective, index) => {
      const marks = tokens.filter(token => token.objective === index);
      const points = objectiveAreas(objective).flat();
      const center = objective.marker ?? (points.length ? {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      } : undefined);
      if (!marks.length || !center) return [];
      const x = Math.max(2, Math.min(58, center.x));
      const y = center.y < 5 ? center.y + 2.3 : center.y - 2.3;
      return ([1, 2] as const).flatMap(owner => {
        const owned = marks.filter(mark => mark.owner === owner);
        if (!owned.length) return [];
        const dx = marks.some(mark => mark.owner !== owner) ? owner === 1 ? -1 : 1 : 0;
        return [<g key={index + ':' + owner} className={'mission-token-side-' + owner + (owned.every(mark => mark.pending) ? ' is-pending' : '')}
          transform={'translate(' + (x + dx) + ' ' + y + ')'} aria-label={objective.name + ' · ' + owned.map(mark => mark.label).join(', ')}>
          <title>{objective.name} · Игрок {owner} · {owned.map(mark => mark.label + (mark.pending ? ' (выполняется)' : '')).join(', ')}</title>
          <circle r={.86} /><text textAnchor="middle" dominantBaseline="central">{owned.length}</text>
        </g>];
      });
    })}
  </svg>;
}
