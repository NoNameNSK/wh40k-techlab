import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fitsBattlefield} from '@techlab/protocol';
test('rotated FRAME rectangle accepts exact four table edges and rejects a real protrusion',()=>{
 const hull={shape:'hull' as const,width:185,length:190};
 for(const angle of [0,90,180,270]){
  const x=(angle%180===0?hull.width:hull.length)/50.8;
  const y=(angle%180===0?hull.length:hull.width)/50.8;
  for(const [point,out] of [[{x,y:20},{x:x-.05,y:20}],[{x:60-x,y:20},{x:60-x+.05,y:20}],
    [{x:30,y},{x:30,y:y-.05}],[{x:30,y:44-y},{x:30,y:44-y+.05}]])
  {assert.equal(fitsBattlefield(hull,point,angle),true,JSON.stringify({angle,point}));assert.equal(fitsBattlefield(hull,out,angle),false,JSON.stringify({angle,out}));}
 }
});
