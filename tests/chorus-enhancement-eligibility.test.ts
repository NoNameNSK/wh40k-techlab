import test from 'node:test';
import assert from 'node:assert/strict';
import {initial} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const sisters='Adepta Sororitas',chorus='Chorus of Condemnation';
const cards=[
 ['Exorcist','Exorcist missile launcher','Symphonic Payload (Upgrade)',true],
 ['Sororitas Rhino','Storm bolter','Symphonic Payload (Upgrade)',false],
 ['Canoness with Jump Pack','Power weapon','Clarion of Urgency',true],
 ['Canoness','Blessed blade','Clarion of Urgency',false],
] as const;
for(const [name,weapon,enhancement,eligible] of cards)test('Chorus enhancement eligibility: '+name,async()=>{
 const [unit]=await enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,factionKeywords:[sisters],enhancements:[enhancement],models:{models:{m:{name,number:1,weapons:[{name:weapon,number:1}]}}}}}}));
 const action=(detachment:string)=>({type:'setRoster' as const,roster:[unit],armyFaction:sisters,detachments:[detachment]});
 if(eligible){assert.equal(applyAction(initial,[],1,action(chorus)).state.armies?.[1]?.[0]?.enhancements?.[0],enhancement);}
 else assert.throws(()=>applyAction(initial,[],1,action(chorus)),/улучшение доступно только/);
 assert.throws(()=>applyAction(initial,[],1,action('Hallowed Martyrs')),/Chorus of Condemnation/);
});
