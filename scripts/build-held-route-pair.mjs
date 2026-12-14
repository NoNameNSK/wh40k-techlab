import {readFileSync} from 'node:fs';
const [a,b,to]=process.argv.slice(2);
const action=JSON.parse(readFileSync(a));
const audit=JSON.parse(readFileSync(b));
if(action.beforeEvent!==audit.event||action.actor!==audit.actor)throw Error('Mismatched route audit');
const move=action.decision.action,id=move.id.split('-').slice(0,2).join('-');
const endpoint=move.position??move.moves.find(p=>p.id===move.id)?.position;
const actor=audit.actor;
const stay=audit.entries.find(e=>e.id===id).accepted.filter(option=>
  option.action.position&&option.controllers.every((owner,i)=>i===audit.index||audit.before[i]!==actor||owner===actor));
const distance=row=>Math.hypot(row.action.position.x-endpoint.x,row.action.position.y-endpoint.y);
const best=stay.sort((x,y)=>distance(x)-distance(y))[0];
if(!best)throw Error('No tested same-unit move preserves all held markers');
console.log(JSON.stringify({version:audit.event,actor,best:{eight:{decision:action.decision}},
 primaryReference:{all:{decision:{action:best.action,reason:'Closest tested legal landing to the actual attacking endpoint that still holds the assigned marker'}}},
 evidence:{marker:audit.index,priorControls:audit.before,afterControls:best.controllers,distanceToAttackEndpoint:distance(best),grid:best.source}},null,2));
