import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, type Snapshot, type Command } from '@techlab/protocol';
import { memoizedMovementPreview } from '../apps/server/ai-movement-preview-cache.ts';

test('the same movement preview is cached only for the same opening board and active seat', () => {
  const opening:Snapshot={...initial,firstPlayer:2,active:2,phase:1};
  let count=0;
  const choose=memoizedMovementPreview((_a,board)=>{count++;return board;},opening);
  const move:Command['action']={type:'moveUnit',id:'2-0-0-0',position:{x:9,y:16}};
  assert.equal(choose(move),opening);
  assert.equal(choose({...move}),opening);
  assert.equal(count,1);
  const alternate={...opening};
  assert.equal(choose(move,alternate),alternate);
  assert.equal(choose(move,opening,1),opening);
  assert.equal(count,3);
});
test('unavailable movement is cached but coordinate changes are checked separately',()=>{
  const opening:Snapshot={...initial,firstPlayer:2,active:2,phase:1};
  let count=0;
  const choose=memoizedMovementPreview(()=>{count++;return undefined;},opening);
  const move:Command['action']={type:'moveUnit',id:'2-0-0-0',position:{x:9,y:16}};
  assert.equal(choose(move),undefined);
  assert.equal(choose(move),undefined);
  assert.equal(choose({...move,position:{x:9.5,y:16}}),undefined);
  assert.equal(count,2);
});

test('the explicitly supplied public view has a separate cache, never sharing hidden state',()=>{
  const opening:Snapshot={...initial,firstPlayer:2,active:2,phase:1};
  const publicView={...opening};
  let count=0;
  const choose=memoizedMovementPreview((_a,board)=>{count++;return board;},opening,publicView);
  const move:Command['action']={type:'moveUnit',id:'2-0-0-0',position:{x:9,y:16}};
  assert.equal(choose(move,publicView),publicView);
  assert.equal(choose(move,opening),opening);
  assert.equal(choose(move,publicView),publicView);
  assert.equal(choose(move,opening),opening);
  assert.equal(count,2);
});
