/** Initial deployment proposals following actual terrain contours, without
 * assuming the contour is parallel to the battlefield. The engine remains
 * the authority on zone legality, terrain collision, and final cohesion. */
import {coherence, fitsBattlefield, overlapsAt, isHidden, hasKeyword, validateTerrain, deploymentZoneIssue,type Snapshot} from '@techlab/protocol';
type Model=NonNullable<Snapshot['models']>[number];
type Point=NonNullable<Model['position']>;
export type DeploymentPlacement={id:string;position:Point;angle:number};
export type DeploymentShape={placements:DeploymentPlacement[];shape:'edge'|'cluster';edgeAngle:number;hidden:number;count:number};
const radius=(m:Model)=>Math.max(m.width,m.length)/50.8;
const canHide=(m:Model)=>hasKeyword(m.keywords,'INFANTRY','BEAST','BEASTS','SWARM');
const delta=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const GAP=.12;
const angle360=(a:number)=>(a+360)%360;
// Conservative radius spacing works for round/oval bases; actual overlap
// checks below reject complex hull/part envelopes, no permission inferred.
function cluster(g:readonly Model[],origin:Point,t:Point,n:Point,rowLimit:number,angle:number,stagger:boolean):DeploymentPlacement[]{
 let row:typeof g=[],rows:Model[][]=[],length=0;
 for(const m of g){
  const width=radius(m)*2;
  if(row.length&&(length+width+GAP>rowLimit)){rows.push([...row]);row=[];length=0;}
  row=[...row,m];length+=width+GAP;
 }
 if(row.length)rows.push([...row]);
 let depth=0;const result:DeploymentPlacement[]=[];
 for(const [i,ms] of rows.entries()){
  const r=Math.max(...ms.map(radius)),w=ms.reduce((v,m)=>v+2*radius(m),0)+(ms.length-1)*GAP;
  let offset=-w/2+(stagger&&i%2?Math.min(.3,r/2):0);
  for(const m of ms){
   const x=offset+radius(m),y=depth+r;
   result.push({id:m.id,position:{x:origin.x+t.x*x+n.x*y,y:origin.y+t.y*x+n.y*y},angle});
   offset+=2*radius(m)+GAP;
  }
  depth+=2*r+GAP;
 }
 return result;
}
/** Geometry-only candidates. Caller must still evaluate zone conditions and
 * apply the same authoritative deployGrid preflight/command as any other
 * proposal. No opponent private roster or unplaced positions are used. */
export function deploymentContourShapes(s:Snapshot,g:readonly Model[],stopped=()=>false,limit=24,target?:Point):DeploymentShape[]{
 if(!s.layout||!g.length||limit<=0)return [];
 const ids=new Set(g.map(m=>m.id)),others=(s.models??[]).filter(m=>m.position&&m.wounds>0&&!ids.has(m.id));
 const ownZone=g[0].owner===s.setup?.defender?s.layout.zones?.defender:s.layout.zones?.attacker;
 const home=ownZone?.length?{x:ownZone.reduce((v,p)=>v+p.x,0)/ownZone.length,y:ownZone.reduce((v,p)=>v+p.y,0)/ownZone.length}:{x:30,y:22};
 const areas=s.layout.terrainAreas??[];
 const eligible=g.every(canHide);
 const edges=areas.flatMap((poly,area)=>poly.map((a,i)=>{
   const b=poly[(i+1)%poly.length],length=delta(a,b);
   return {a,b,length,area,i,mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
 })).filter(e=>e.length>=.6).sort((l,r)=>delta(l.mid,target??home)-delta(r.mid,target??home)||l.area-r.area||l.i-r.i);
 const output:DeploymentShape[]=[],seen=new Set<string>();
 const shapeRank=(p:DeploymentShape)=>target?delta({x:p.placements.reduce((n,m)=>n+m.position.x,0)/p.count,y:p.placements.reduce((n,m)=>n+m.position.y,0)/p.count},target)-p.hidden/p.count: -p.hidden;
 const finish=()=>output.sort((a,b)=>shapeRank(a)-shapeRank(b)).slice(0,limit);
 const keyOf=g[0].id.split('-').slice(0,2).join('-');
 const size=g.reduce((v,m)=>v+2*radius(m)+GAP,0), maxDiameter=Math.max(...g.map(m=>2*radius(m)));
 if(target&&eligible){
  const floors=s.layout.terrain.flatMap(t=>t.platforms??[]).sort((a,b)=>{
   const center=(p:Point[])=>({x:p.reduce((n,x)=>n+x.x,0)/p.length,y:p.reduce((n,x)=>n+x.y,0)/p.length});
   return delta(center(a.polygon),target)-delta(center(b.polygon),target);
  });
  for(const floor of floors){
   if(stopped())return finish();
   const center={x:floor.polygon.reduce((n,p)=>n+p.x,0)/floor.polygon.length,y:floor.polygon.reduce((n,p)=>n+p.y,0)/floor.polygon.length};
   for(const a of [0,45,90,135])for(const width of [Math.max(maxDiameter,Math.sqrt(g.length)*maxDiameter),size/2]){
    if(stopped())return finish();
    const angle=a*Math.PI/180,t={x:Math.cos(angle),y:Math.sin(angle)},n={x:-t.y,y:t.x},origin={x:center.x-n.x*Math.sqrt(g.length)*maxDiameter/2,y:center.y-n.y*Math.sqrt(g.length)*maxDiameter/2};
    const placements=cluster(g,origin,t,n,width,a,true),projected=g.map((m,j)=>({...m,position:placements[j].position,angle:placements[j].angle}));
    const occupied=[...others,...projected];
    if(deploymentZoneIssue(s,g[0].owner,keyOf,occupied)||!coherence(projected)||projected.some(m=>!fitsBattlefield(m,m.position!,m.angle)||overlapsAt(m,m.position!,m.angle,occupied)||validateTerrain(s.layout!,m,m.position!,m.angle,[]).length))continue;
    const hidden=projected.filter(m=>isHidden(s,m)).length;
    output.push({placements,shape:'cluster',edgeAngle:a,hidden,count:g.length});
   }
  }
 }
 for(const e of edges){
  if(stopped())break;
  const t={x:(e.b.x-e.a.x)/e.length,y:(e.b.y-e.a.y)/e.length};
  const normals=[{x:-t.y,y:t.x},{x:t.y,y:-t.x}].sort((a,b)=>delta({x:e.mid.x+a.x,y:e.mid.y+a.y},home)-delta({x:e.mid.x+b.x,y:e.mid.y+b.y},home));
  const angle=angle360(Math.atan2(t.y,t.x)*180/Math.PI);
  const widths=[Math.min(e.length-.12,size),Math.min(e.length-.12,Math.max(maxDiameter,Math.sqrt(g.length)*maxDiameter*1.2)), Math.min(e.length-.12,Math.max(maxDiameter,Math.sqrt(g.length)*maxDiameter*.8))].filter(w=>w>=maxDiameter);
  for(const fraction of [.5,.25,.75,.125,.875])for(const n of normals)for(const [i,w] of [...new Set(widths)].entries())for(const inset of eligible?[.08,.75,1.5,-.75,-1.5,-2.5]:[.08,.45,1.1]){
   if(stopped())return finish();
   // An explicit offset leaves touching distance tolerance rather than
   // making models sit exactly on a wall or faking clearance at the edge.
   const origin={x:e.a.x+(e.b.x-e.a.x)*fraction+n.x*inset,y:e.a.y+(e.b.y-e.a.y)*fraction+n.y*inset};
   const p=cluster(g,origin,t,n,w,angle,i>0);
   const key=p.map(m=>Math.round(m.position.x*100)+':'+Math.round(m.position.y*100)+':'+m.angle.toFixed(2)).join('|');
   if(seen.has(key))continue;seen.add(key);
   const projected=g.map((m,j)=>({...m,position:p[j].position,angle:p[j].angle}));
   const occupied=[...others,...projected];
   if(deploymentZoneIssue(s,g[0].owner,keyOf,occupied)||!coherence(projected))continue;
   if(projected.some(m=>!fitsBattlefield(m,m.position!,m.angle)||overlapsAt(m,m.position!,m.angle,occupied)||validateTerrain(s.layout!,m,m.position!,m.angle,[]).length))continue;
   const hidden=projected.filter(m=>isHidden(s,m)).length;
   // Expose only proposals with per-model Hidden when all are eligible;
   // otherwise both sides of the terrain edge remain available for LOS ranking.
   if(!target&&eligible&&hidden===0)continue;
   output.push({placements:p,shape:i===0&&size<=w+GAP?'edge':'cluster',edgeAngle:angle,hidden,count:g.length});
   if(output.length>limit*4){output.sort((a,b)=>shapeRank(a)-shapeRank(b));output.length=limit*2;}
  }
 }
 return finish();
}
