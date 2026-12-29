#!/usr/bin/env python3
"""Training-only role-aware intent V4 residual fit. No sealed evaluator or runtime dependencies."""
from __future__ import annotations
import argparse, hashlib, json, math
from pathlib import Path
from train_ranker import canonical, immutable, label, normalize
from residual_ranking_helper_v3 import metrics

def sha(b):return hashlib.sha256(b).hexdigest()
def avg(xs):return math.fsum(xs)/len(xs) if xs else None
GRID=[(cap,l2) for cap in (.5,1.,2.) for l2 in (.01,.10)]
NAMES=['movementIntent','attackIntent','missionIntent','resourceIntent','passIntent',
 'assignedTask','taskProgress','assignedObjectiveOCGain','weightedControlGain','holderCoverageGain','replacementProgress',
 'holdingRisk','combatOpportunityGain','expectedDamageFraction','singleTargetRemovalProbability','singleTargetEstimateAvailable',
 'targetMaterialFraction','targetMissionInterference','targetFocus','targetSupport','missionActionStarted','cpSpent',
 'reserveShortfallGain','advanceAttackCost']

def score(a,model):
    x=normalize(a['features'],model['mean'],model['scale'])
    return a['heuristic']+model['cap']*math.tanh(math.fsum(v*w for v,w in zip(x,model['weights'])))

def check_dataset(path):
    b=path.read_bytes(); h=sha(b); side=Path(str(path)+'.sha256')
    if not side.exists() or side.read_text().strip()!=h:raise ValueError('dataset checksum mismatch')
    d=json.loads(b)
    if d['featureVersion']!='practice-role-intent-v4' or d['featureNames']!=NAMES or d.get('closedGroupCount')!=0:
        raise ValueError('wrong intent schema')
    pp={p['parentGameId']:(p['scenarioId'],p['split']) for p in d['parents']}
    if len(pp)!=len(d['parents']) or any(x[1] not in ('train','validation') for x in pp.values()):
        raise ValueError('duplicate/closed parent')
    known=set(); comparison_keys=set()
    for g in d['groups']:
        if g['id'] in known or pp.get(g['parentGameId'])!=(g['scenarioId'],g['split']):
            raise ValueError('duplicate/unassigned/closed group')
        known.add(g['id'])
        if 'decisionId' in g and 'seed' in g:
            ck=(g['parentGameId'],g['decisionId'],g['seed'],g.get('opponentVersion'))
            if ck in comparison_keys:raise ValueError('duplicated comparison')
            comparison_keys.add(ck)
        aa=g['alternatives']
        if len(aa)<2 or len({a['actionId'] for a in aa})!=len(aa):raise ValueError('noncomparable alternatives')
        if len({a['outcome']['terminal'] for a in aa})!=1:raise ValueError('mixed endpoint')
        for a in aa:
            if len(a['features'])!=len(NAMES) or not all(type(x) in (int,float) and math.isfinite(x) and abs(x)<=1+1e-9 for x in a['features']):
                raise ValueError('bad intent feature')
            if not math.isfinite(a['heuristic']) or not math.isfinite(a['outcome']['vpDiff']) or not math.isfinite(a['outcome']['lossDiff']):
                raise ValueError('bad score')
            if type(a['outcome']['terminal']) is not bool or a['outcome']['terminal'] and a['outcome'].get('win') not in (0,.5,1):
                raise ValueError('bad terminal label')
    return d,h

def fit(train,cap,l2):
    rows=[a['features'] for g in train for a in g['alternatives']]
    mean=[avg([r[i] for r in rows]) for i in range(len(NAMES))]
    scale=[max(1e-6,math.sqrt(avg([(r[i]-mean[i])**2 for r in rows]))) for i in range(len(NAMES))]
    pairs=[]; informative=0
    for g in train:
        aa=g['alternatives'];local=[]
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                if label(a)==label(b):continue
                win,loss=(a,b) if label(a)>label(b) else (b,a)
                local.append((normalize(win['features'],mean,scale),normalize(loss['features'],mean,scale),win['heuristic']-loss['heuristic']))
        if local:
            informative+=1;pairs.extend((x,y,p,1/len(local)) for x,y,p in local)
    if not pairs:raise ValueError('no informative train pair')
    w=[0.]*len(mean)
    for epoch in range(100):
        grad=[0.]*len(w)
        for x,y,prior,pairw in pairs:
            tx,ty=math.tanh(math.fsum(a*b for a,b in zip(x,w))),math.tanh(math.fsum(a*b for a,b in zip(y,w)))
            p=1/(1+math.exp(max(-60.,min(60.,prior+cap*(tx-ty)))))
            for j in range(len(w)):grad[j]-=pairw*p*cap*((1-tx*tx)*x[j]-(1-ty*ty)*y[j])
        step=.15/math.sqrt(1+epoch/25)
        w=[a-step*(g/informative+l2*a) for a,g in zip(w,grad)]
    return {'version':'practice-role-intent-residual-v4','featureVersion':'practice-role-intent-v4','featureNames':NAMES,'roleAllocation':'role-aware-candidate',
        'cap':cap,'l2':l2,'epochs':100,'learningRate':.15,'mean':mean,'scale':scale,'weights':w,'trainingPairs':len(pairs)}

def run(dataset,out):
    d,h=check_dataset(dataset)
    train=[g for g in d['groups'] if g['split']=='train'];val=[g for g in d['groups'] if g['split']=='validation']
    if not train or not val:raise ValueError('missing train/validation')
    out.mkdir(parents=True,exist_ok=True)
    plan={'version':'practice-role-intent-residual-v4-predeclared','purpose':'disclosed comparison data only; never admission',
          'datasetSha256':h,'scriptSha256':sha(Path(__file__).read_bytes()),'metricHelperSha256':sha(Path(__file__).with_name('residual_ranking_helper_v3.py').read_bytes()),
          'grid':[{'cap':a,'l2':b} for a,b in GRID],'epochs':100,'lr':.15,'primary':'fixed role-aware heuristic + cap*tanh(residual); normalize train only; only real VP/win labels',
          'selection':['terminal regret no worse than baseline','minimum short VP regret','higher pairwise accuracy on informative pairs','higher informative optimal rate','smaller cap','stronger l2',
                       'strict short-regret or pairwise validation gain required']}
    raw=canonical(plan);immutable(out/'plan.json',raw);base=metrics(val)
    strategy_sha=sha(Path('apps/server/practice/strategy.ts').read_bytes())
    results=[]
    for cap,l2 in GRID:
        m=fit(train,cap,l2);m['rulesVersion']=d['rulesVersion'];m['datasetSha256']=h;m['splitManifestSha256']=d['splitManifestSha256'];m['strategySha256']=strategy_sha
        met={'train':metrics(train,lambda a:score(a,m)),'validation':metrics(val,lambda a:score(a,m))}
        m['metrics']=met
        m['parity']=[{'actionId':a['actionId'],'features':a['features'],'heuristic':a['heuristic'],'score':score(a,m)} for a in val[0]['alternatives']]
        assert all(abs(score(a,m)-a['heuristic'])<=cap+1e-9 for g in d['groups'] for a in g['alternatives'])
        output=out/(f'cap-{cap}-l2-{l2}.json')
        b=canonical(m);immutable(output,b)
        results.append({'artifact':output.name,'sha256':sha(b),'cap':cap,'l2':l2,'metrics':met})
    eligible=[r for r in results if (r['metrics']['validation']['terminalRegret'] or 0)<=(base['terminalRegret'] or 0)]
    ordered=sorted(eligible,key=lambda r:(r['metrics']['validation']['shortVpRegret'] if r['metrics']['validation']['shortVpRegret'] is not None else math.inf,
        -(r['metrics']['validation']['pairwiseAccuracy'] or 0),-(r['metrics']['validation']['informativeOptimalChoiceRate'] or 0),r['cap'],-r['l2']))
    best=ordered[0] if ordered else None
    bm=best['metrics']['validation'] if best else None
    gain=bool(bm and base['shortVpRegret'] is not None and bm['shortVpRegret'] is not None and
       (bm['shortVpRegret']<base['shortVpRegret'] or bm['shortVpRegret']==base['shortVpRegret'] and (bm['pairwiseAccuracy'] or 0)>(base['pairwiseAccuracy'] or 0)))
    report={'version':'practice-role-intent-residual-v4-result','datasetSha256':h,'planSha256':sha(raw),
        'baseline':base,'grid':results,'strictValidationGain':gain,'nominated':{'artifact':best['artifact'],'sha256':best['sha256']} if gain else None,
        'activeModelChanged':False,'noClosedData':True,'strategySha256':strategy_sha,'currentPrior':'role-aware heuristic; never legacy comparison',
        'validationBySource':{k:metrics([g for g in val if g.get('provenance',{}).get('source','unknown')==k]) for k in set(g.get('provenance',{}).get('source','unknown') for g in val)}}
    immutable(out/'report.json',canonical(report));return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dataset',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();print(json.dumps(run(a.dataset,a.out),indent=2))
