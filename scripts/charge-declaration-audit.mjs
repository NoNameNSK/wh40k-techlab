import {chargeDistance,chargeLimit,eligibleChargeTargets,ignoresVerticalInMove,movementPhaseKey} from '@techlab/protocol';
import {declaredChargeModifiers} from '../apps/server/charge-modifiers.ts';
export function rawDeclarationThreshold(state,actor,members,target){
 const modifiers=declaredChargeModifiers(state,actor,members,[target]);
 const canReach=total=>eligibleChargeTargets(state,actor,members,chargeLimit({...modifiers,
   phase:movementPhaseKey(state),targets:[target],dice:[Math.floor(total/2),Math.ceil(total/2)],moved:false})).has(target);
 let lo=2,hi=13;
 while(lo<hi){const mid=(lo+hi)>>>1;if(canReach(mid))hi=mid;else lo=mid+1;}
 return lo<=12?lo:null;
}

// The full target legality check does not depend on the raw roll except
// for the final distance limit. Fetch it once and bound the same geometry.
export function singleLookupChargeThreshold(state,actor,members,target){
 const mods=declaredChargeModifiers(state,actor,members,[target]);
 const limit=total=>chargeLimit({...mods,phase:movementPhaseKey(state),targets:[target],
   dice:[Math.floor(total/2),Math.ceil(total/2)],moved:false});
 const enemies=eligibleChargeTargets(state,actor,members,limit(12)).get(target);
 if(!enemies)return null;
 const horizontal=enemies.map(m=>({...m,position:{...m.position,z:0}}));
 const distance=Math.min(...members.map(m=>ignoresVerticalInMove(state,m)&&m.position
   ?chargeDistance([{...m,position:{...m.position,z:0}}],horizontal)
   :chargeDistance([m],enemies)));
 let lo=2,hi=12;
 while(lo<hi){const mid=(lo+hi)>>>1;if(distance<=limit(mid)+1e-7)hi=mid;else lo=mid+1;}
 return lo;
}
