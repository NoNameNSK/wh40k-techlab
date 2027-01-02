export const tactics=['reformUnit','proposeShot','rollCharge'] as const;
export type Tactic=typeof tactics[number];
export type Trial={seed:number;version:number;id:string;kind:Tactic;x:number[];mean:number;se:number;n:number};
export type Specialists={training:number[];validation:number[];weights:Record<Tactic,number[]>};

// A common percentile couples the two branches without consuming any game dice.
// Double the budget while the sign is uncertain. Keep a floor for rare tails.
export function adaptivePair(seed:number,a:(u:number)=>number,b:(u:number)=>number){
  let n=0,mean=0,m2=0,se=Infinity;
  for(let limit=16;limit<=256;limit*=2){
    while(n<limit){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const u=seed/4294967296;
      const y=b(u)-a(u);
      if(!Number.isFinite(y))throw Error('Invalid tactical return');
      const delta=y-mean;
      mean+=delta/++n;
      m2+=delta*(y-mean);
    }
    se=Math.sqrt(Math.max(0,m2)/(n*(n-1)));
    if(Math.abs(mean)>2*se+.1||n>=64&&se<.025)break;
  }
  return {mean,se,n};
}

export function predict(weights:number[],x:number[]){
  if(weights.length!==x.length)throw Error('Wrong specialist feature count');
  return weights.reduce((v,w,i)=>v+w*x[i],0);
}

// No intercept: swapping original and challenger must negate the prediction.
// Fit each position once, irrespective of how many samples it needed.
export function fitSpecialist(rows:Trial[]){
  if(!rows.length||new Set(rows.map(r=>r.kind)).size!==1)throw Error('Expected one tactic');
  const w=rows[0].x.map(()=>0);
  for(let pass=0;pass<150;pass++){
    let change=0;
    for(let j=0;j<w.length;j++){
      let xx=.5,xy=0;
      for(const {x,mean} of rows){
        xx+=x[j]*x[j];
        xy+=x[j]*(mean-predict(w,x)+w[j]*x[j]);
      }
      change=Math.max(change,Math.abs(xy/xx-w[j]));
      w[j]=xy/xx;
    }
    if(change<1e-7)break;
  }
  if(!w.every(Number.isFinite))throw Error('Invalid weights');
  return w;
}

// Shooting features 4 and 5 are the expected primary swing from a wipe
// and the wipe probability of the turn plan's priority target.
export function acceptTactic(kind:Tactic,x:number[],gain:number,adjusted:boolean,requireEvidence=false){
  if(gain<=.35)return false;
  // Threat and staging are correlated proxies. Require independent evidence
  // of better scoring, control, mission progress or reduced incoming fire.
  if(requireEvidence&&kind==='reformUnit'&&Math.max(x[0],x[1],x[4],-x[5],-x[6])<=1e-8)return false;
  if(adjusted&&kind==='proposeShot'&&x[5]<0&&x[4]<=0)return false;
  return true;
}
