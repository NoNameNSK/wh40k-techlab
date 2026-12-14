import { distanceToObjective, enemyWithin, fitsBattlefield, inMeleeRange, modelInObjectiveRange,
  movementCharacteristic, objectiveAreas, overlapsAt, routeLength, validateTerrain,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from './match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from './match-random.ts';

type Action = Command['action'];
type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Contest = { action: Action; state: Snapshot };
export type PolygonContestProbe = { routes: number; placements: number; winner?: Contest; viable?: Contest };
const distance = (p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y);
const unitOf = (id:string)=>id.split('-').slice(0,2).join('-');
const wrap = (angle:number)=>(angle+360)%360;

/** A small witness search, not an estimate that the opponent will move here.
 * The callback decides whether an accepted whole-unit move changes control.
 * A missing witness does not assert that the objective is safe. */
export function probePolygonContest(snapshot: Snapshot, objective: number, requiredOC: number,
    changesControl: (after:Snapshot)=>boolean, maxRoutes = 12): PolygonContestProbe {
  const out:PolygonContestProbe={routes:0,placements:0};
  const layout=snapshot.layout, goal=layout?.objectives[objective], actor:Seat=snapshot.active;
  if(!layout||!goal||snapshot.phase!==1||!snapshot.firstPlayer||snapshot.preBattle||snapshot.finished||snapshot.pending||
     !Number.isFinite(requiredOC)||requiredOC<=0||!maxRoutes)return out;
  const polygons=objectiveAreas(goal);
  if(!polygons.length)return out;
  const groups=new Map<string,(Model & {position:Point})[]>();
  const field=(snapshot.models??[]).filter((m):m is Model & {position:Point}=>Boolean(m.position)&&m.wounds>0);
  const rivals=field.filter(m=>m.owner!==actor);
  for(const model of field)if(model.owner===actor){
    const k=unitOf(model.id), members=groups.get(k)??[];
    members.push(model);groups.set(k,members);
  }
  const shortlisted=[...groups.values()].filter(g=>g.length===1).map(([model])=>({model,
    budget:movementCharacteristic(snapshot,model,true),gap:distanceToObjective(model,goal)}))
    .filter(({model,budget,gap})=>!model.battleShocked&&model.oc>=requiredOC&&gap<=budget&&
      gap>0&&!inMeleeRange(model,rivals)).sort((a,b)=>a.gap-b.gap).slice(0,2);
  for(const {model,budget} of shortlisted){
    let foundForModel = false;
    const origin=model.position, heading=model.angle??0;
    const points:Point[]=[];
    for(const poly of polygons)for(const [i,a] of poly.entries()){
      const b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y,span=dx*dx+dy*dy;
      if(span<1e-8)continue;
      const t=Math.max(0,Math.min(1,((origin.x-a.x)*dx+(origin.y-a.y)*dy)/span));
      points.push({...a,z:origin.z},{x:a.x+t*dx,y:a.y+t*dy,z:origin.z});
    }
    const seedPoints=new Map<string,Point>();
    for(const p of points.sort((a,b)=>distance(a,origin)-distance(b,origin))){
      seedPoints.set(p.x.toFixed(2)+':'+p.y.toFixed(2),p);
      if(seedPoints.size>=6)break;
    }
    const others=field.filter(m=>m.id!==model.id);
    const rotations=model.shape==='round'?[0]:[0,30,-30];
    for(const p of seedPoints.values()){
      const l=distance(origin,p);
      if(l<1e-7)continue;
      for(const pull of [2.2,1.1,.55,0]){
        const position={...p,x:p.x+(origin.x-p.x)*pull/l,y:p.y+(origin.y-p.y)*pull/l};
        const span=distance(origin,position);
        if(span<.05||span>budget)continue;
        for(const offset of rotations){
          const angle=wrap(heading+offset);
          out.placements++;
          if(!modelInObjectiveRange({...model,position,angle},goal)||!fitsBattlefield(model,position,angle)||
             overlapsAt(model,position,angle,others)||enemyWithin(model,position,angle,others,1)||
             validateTerrain(layout,model,position,angle,[]).length)continue;
          for(const detour of [0,-1.5,1.5]){
            const waypoints=detour?[{...origin,x:(origin.x+position.x)/2-(position.y-origin.y)*detour/span,
              y:(origin.y+position.y)/2+(position.x-origin.x)*detour/span}]:undefined;
            if(waypoints&&routeLength(origin,[...waypoints,position])>budget)continue;
            if(out.routes>=Math.min(12,maxRoutes))return out;
            out.routes++;
            const action:Action={type:'reformUnit',id:model.id,moves:[{id:model.id,position,angle,waypoints}]};
            try{
              const after=withRecordedMatchRandom([],()=>applyAction(snapshot,[],actor,action,[layout],snapshot.missions?.pack).state,true);
              if(after.pending||after.active!==actor||after.phase!==1)continue;
              if(!modelInObjectiveRange((after.models??[]).find(m=>m.id===model.id)??model,goal))continue;
              foundForModel = true;
              out.viable??={action,state:after};
              if(changesControl(after)){out.winner={action,state:after};return out;}
              // Different landings by a single challenger add no more OC to
              // the observed marker once an accepted landing contributes.
              break;
            }catch(error){
              if(!(error instanceof MatchError||error instanceof UnrecordedMatchRoll))throw error;
            }
          }
          if(foundForModel)break;
        }
        if(foundForModel)break;
      }
      if(foundForModel)break;
    }
  }
  return out;
}
