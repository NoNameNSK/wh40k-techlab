"""Paired role/legacy V4 bounded residual math; train-only, fixed grid."""
from __future__ import annotations
import math
from train_ranker import label,normalize
GRID=[(cap,l2) for cap in (.5,1.,2.) for l2 in (.01,.10)]
FEATURE_NAMES=['movementIntent','attackIntent','missionIntent','resourceIntent','passIntent',
 'assignedTask','taskProgress','assignedObjectiveOCGain','weightedControlGain','holderCoverageGain','replacementProgress',
 'holdingRisk','combatOpportunityGain','expectedDamageFraction','singleTargetRemovalProbability','singleTargetEstimateAvailable',
 'targetMaterialFraction','targetMissionInterference','targetFocus','targetSupport','missionActionStarted','cpSpent',
 'reserveShortfallGain','advanceAttackCost']
def avg(xs):return math.fsum(xs)/len(xs) if xs else None
def score_residual(a,model):
    x=normalize(a['features'],model['mean'],model['scale'])
    return a['heuristic']+model['cap']*math.tanh(math.fsum(v*w for v,w in zip(x,model['weights'])))
def fit_residual(train,cap,l2,mode):
    if mode not in ('legacy','role') or (cap,l2) not in GRID:raise ValueError('not preregistered grid')
    if any(g['split']!='train' for g in train):raise ValueError('nontrain parent input')
    rows=[a['features'] for g in train for a in g['alternatives']]
    mean=[avg([r[i] for r in rows]) for i in range(len(FEATURE_NAMES))]
    scale=[max(1e-6,math.sqrt(avg([(r[i]-mean[i])**2 for r in rows]))) for i in range(len(FEATURE_NAMES))]
    pairs=[];informative=0
    for g in train:
        aa=g['alternatives'];local=[]
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                if label(a)==label(b):continue
                win,loss=(a,b) if label(a)>label(b) else (b,a)
                local.append((normalize(win['features'],mean,scale),normalize(loss['features'],mean,scale),win['heuristic']-loss['heuristic']))
        if local:informative+=1;pairs.extend((x,y,p,1/len(local)) for x,y,p in local)
    if not pairs:raise ValueError('no informative train pairs')
    w=[0.]*len(mean)
    for epoch in range(100):
        grad=[0.]*len(w)
        for x,y,prior,pairw in pairs:
            tx,ty=math.tanh(math.fsum(a*b for a,b in zip(x,w))),math.tanh(math.fsum(a*b for a,b in zip(y,w)))
            p=1/(1+math.exp(max(-60.,min(60.,prior+cap*(tx-ty)))))
            for j in range(len(w)):grad[j]-=pairw*p*cap*((1-tx*tx)*x[j]-(1-ty*ty)*y[j])
        step=.15/math.sqrt(1+epoch/25)
        w=[a-step*(g/informative+l2*a) for a,g in zip(w,grad)]
    scheme='legacy-corrected' if mode=='legacy' else 'role'
    return {'version':'practice-'+scheme+'-intent-residual-v4','featureVersion':'practice-'+scheme+'-intent-v4','featureNames':FEATURE_NAMES,
      'roleAllocation':'legacy' if mode=='legacy' else 'role-aware-candidate','cap':cap,'l2':l2,'epochs':100,'learningRate':.15,
      'mean':mean,'scale':scale,'weights':w,'trainingPairs':len(pairs)}
