import assert from 'node:assert/strict';
import {test} from 'node:test';
import {baseDistance,baseDistanceAtMost,type Piece} from '@techlab/protocol';

const piece=(id:string,shape:string,width:number,length:number,position:Piece['position'],angle=0):Piece=>({id,owner:id==='a'?1:2,shape,width,length,position,angle,wounds:1,oc:1,name:id});
test('exact base-distance threshold equals full metric for contacts, rotated outlines, elevations and segmented fallback',()=>{
 const pairs: [Piece,Piece][]=[];
 // Chessboard of near, tangent, overlapping, far and vertical positions:
 // exact original metric at each position and both sides of that boundary.
 for(const aShape of ['round','oval','hull'])for(const bShape of ['round','oval','hull']){
  for(const angle of [0,17,90,137]){
   for(const [dx,dy] of [[0,0],[1,0],[1.5,1.2],[3.1,0],[3.9,1.03],[6,6],[2.000001,0]]){
    const a=piece('a',aShape,aShape==='round'?25:92,aShape==='round'?25:120,{x:20,y:20},angle);
    const b=piece('b',bShape,bShape==='round'?32:60,bShape==='round'?32:90,{x:20+dx,y:20+dy},angle+37);
    pairs.push([a,b]);
   }
  }
 }
 // Exactly round tangent edges and the charge boundaries used by bisection.
 for(const gap of [0,1,1+1e-7,1-1e-7,1.5,1.95,2,2+1e-7,2-1e-7]){
   const a=piece('a','round',25.4,25.4,{x:20,y:20}),b=piece('b','round',25.4,25.4,{x:21+gap,y:20});
   pairs.push([a,b]);
 }
 const a=piece('a','oval',92,120,{x:20,y:20,z:0},90),b=piece('b','round',25,25,{x:23,y:20,z:3.5});
 pairs.push([a,b],[a,{...b,position:{x:23,y:20,z:0}}],[a,{...b,position:null}],
  [{...a,shape:'hull',parts:[{x:1,y:0,width:20,length:60,angle:30},{x:-1,y:0,width:30,length:25,angle:0}]},b],
  [a,{...b,position:{x:23,y:20},shape:'hull',parts:[{x:1,y:0,width:20,length:60,angle:30},{x:-1,y:0,width:30,length:25,angle:0}]}]);
 let comparisons=0;
 for(const [a,b] of pairs){
  const expected=baseDistance(a,b);
  for(const threshold of [0,.5,.75,1,1+1e-7,1+5e-8,1.5,1.95,2,2+5e-8,5,expected,expected-1e-8,expected+1e-8,-1,Number.POSITIVE_INFINITY,Number.NaN]){
    assert.equal(baseDistanceAtMost(a,b,threshold),expected<=threshold,JSON.stringify({a,b,expected,threshold})); comparisons++;
  }
 }
 assert.equal(comparisons,pairs.length*17);
});
