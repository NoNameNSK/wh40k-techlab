import {utility} from '../../apps/server/practice/team-position.ts';
export const prior=[0,0,0,1,.6,-1,1,-1,1,1,.5,.2,.7,.5];
export function fit(train:{x:number[];y:number}[]){
  const weights=prior.slice();
  // Regularized regression in VP, anchored to tactical priors for rare joint actions.
  for(let pass=0;pass<300;pass++)for(let j=0;j<weights.length;j++){
    const lambda=j===0?0:24;
    let xx=lambda,xy=lambda*prior[j];
    for(const {x,y} of train){
      xx+=x[j]*x[j];
      xy+=x[j]*(y-utility(weights,x)+weights[j]*x[j]);
    }
    weights[j]=xy/xx;
  }
  return weights;
}
