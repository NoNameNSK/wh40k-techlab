export type Outcome={arm:string;delta:number;reply:number;resources:number;flags:number;commands:number;changes:number;actions:string};
export const value=(o:Outcome)=>o.delta+1.5*o.resources+o.flags;
export function more(groups:Outcome[][]){
  if(groups.length<4)return true;
  if(groups.length>=12)return false;
  if(groups.length%4)return true;
  // Spend more when the leading non-baseline choice is close to a rival
  // and the paired gap varies appreciably across streams.
  const n=groups.length;
  const ranked=groups[0].map((_,i)=>{
    const y=groups.map(g=>value(g[i])-value(g[0]));
    return {i,y,mean:y.reduce((a,b)=>a+b,0)/n};
  }).sort((a,b)=>b.mean-a.mean);
  const best=ranked[0];
  return ranked.slice(1).some(other=>{
    const gap=best.mean-other.mean;
    const se=Math.sqrt(best.y.reduce((s,v,i)=>s+(v-other.y[i]-gap)**2,0)/(n*(n-1)));
    return se>.75 && gap<1.5*se;
  });
}
