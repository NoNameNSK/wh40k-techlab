import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, beaconScoringWindow, type Snapshot } from '@techlab/protocol';
test('Beacon action waits for the settled end-of-turn mission review', () => {
 const state: Snapshot = { ...initial, firstPlayer:1,active:2,round:3,phase:4,pending:null };
 assert.equal(beaconScoringWindow(state),false);
 const transition = { type:'transition' as const, approvals:[], reaction:null };
 assert.equal(beaconScoringWindow({...state,pending:transition}),false);
 assert.equal(beaconScoringWindow({...state,pending:{...transition,endTurn:true}}),false);
 assert.equal(beaconScoringWindow({...state,pending:{...transition,endTurn:true,missionsSettled:true}}),true);
 assert.equal(beaconScoringWindow({...state,pending:{...transition,endTurn:true,missionsSettled:true,reaction:1}}),false);
 assert.equal(beaconScoringWindow({...state,phase:3,pending:{...transition,endTurn:true,missionsSettled:true}}),false);
});
