"""One fixed four-coefficient movement diagnostic; no runtime/admission path.
Use only sealed disclosed exact branches, average seed outcomes within decision,
equal informative parent weight. Never treat 44 branches as IID examples."""
from __future__ import annotations
import argparse, collections, hashlib, json, math
from pathlib import Path
P=Path('.practice-artifacts/long-horizon-movement-v1-learning-predeclared/plan.json')
PSHA='7a5a3c00e55899b50bb59024ac26e725a8962219015071b443a52b38c2cdc0d9'
FEATURES=['taskProgress','assignedObjectiveOCGain','holderCoverageGain','combatOpportunityGain']
def load(p):
    return json.loads(Path(p).read_bytes())
def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def avg(v):
    return math.fsum(v)/len(v) if v else None
def dot(a,b):
    return math.fsum(x*y for x,y in zip(a,b))
def save(path,data):
    with path.open('x') as f:json.dump(data,f,sort_keys=True,separators=(',',':'),allow_nan=False);f.write('\n')
def label(a,end):
    return avg([b['outcome']['win' if end=='terminal' else 'vpDiff'] for b in a['branches']])
def labels(d):
    return [label(a,d['endpoint']) for a in d['alternatives']]
def informative(d):
    x,y=labels(d);return x!=y
def controls(d,key,w=None):
    if key=='candidate':
        assert w is not None
        return [a['frozen']+.5*math.tanh(dot(w,a['features'])) for a in d['alternatives']]
    return [a[key] for a in d['alternatives']]
def chosen(d,key,w=None):
    vals=controls(d,key,w)
    return min(range(2),key=lambda i:(-vals[i],d['alternatives'][i]['actionId']))
def byparent(ds):
    p=collections.defaultdict(list)
    for d in ds:p[d['parentGameId']].append(d)
    return dict(p)
def fit(ds):
    assert not any(d['split']!='train' for d in ds)
    parents=byparent([d for d in ds if informative(d)])
    w=[0.]*4
    for epoch in range(100):
        grads=[0.]*4
        for parent,qs in parents.items():
            for d in qs:
                a,b=d['alternatives'];x,y=labels(d)
                win,lose=(a,b) if x>y else (b,a)
                f,g=win['features'],lose['features']
                tx,ty=math.tanh(dot(w,f)),math.tanh(dot(w,g))
                margin=win['frozen']-lose['frozen']+.5*(tx-ty)
                p=1/(1+math.exp(max(-60,min(60,margin))))
                for j in range(4):grads[j]-=p*.5*((1-tx*tx)*f[j]-(1-ty*ty)*g[j])/(len(parents)*len(qs))
        step=.15/math.sqrt(1+epoch/25)
        w=[x-step*(g+.1*x) for x,g in zip(w,grads)]
    return w

def first_window(a,kind,number):
    vals=[]
    for b in a['branches']:
        matches=[q['metrics'] for q in b['windows'] if q['type']==kind and q.get('number')==number]
        if len(matches)!=1:return None
        vals.append(matches[0])
    return vals
def goal_stats(a):
    # Actual engine observation only; counts are diagnostics, not fit labels.
    out={}
    for k,n in [('own-turn-end',1),('opponent-turn-end',1),('opponent-turn-end',2)]:
        found=first_window(a,k,n)
        out[k+str(n)]=None if found is None else {
            t:avg([int(m[t]) for m in found]) for t in ['unitAliveOnBoard','inRange','contributing','assignedGoalMet']}
    first=first_window(a,'opponent-turn-end',1);second=first_window(a,'opponent-turn-end',2)
    out['retention']=(avg([int(y['assignedGoalMet']) for x,y in zip(first,second) if x['assignedGoalMet']])
                      if first is not None and second is not None else None)
    out['retentionEligibleSeedCount']=sum(x['assignedGoalMet'] for x in first) if first is not None and second is not None else 0
    return out
def eval_one(d,key,w=None):
    i=chosen(d,key,w);a=d['alternatives'][i];actual=labels(d);best=max(actual)
    first=[first_window(x,'opponent-turn-end',1) for x in d['alternatives']]
    short=[avg([m['vpDiff'] for m in q]) for q in first] if all(q is not None for q in first) else None
    return {'id':d['id'],'parentGameId':d['parentGameId'],'split':d['split'],'endpoint':d['endpoint'],'actionId':a['actionId'],
        'informative':best>min(actual),'optimal':actual[i]==best,'regret':best-actual[i],'value':actual[i],
        'shortVpRegret':max(short)-short[i] if short is not None else None,'goalMetrics':goal_stats(a)}
def evaluate(ds,key,w=None):
    rows=[eval_one(d,key,w) for d in ds];p=byparent(rows)
    def end_stats(group,end):
        sel=[r for r in group if r['endpoint']==end]
        return {'decisions':len(sel),'regret':avg([r['regret'] for r in sel]),'value':avg([r['value'] for r in sel])}
    perparent={k:{e:end_stats(v,e) for e in ['terminal','two-opponent-turn-ends']} for k,v in p.items()}
    parent_balanced={e:{'regret':avg([v[e]['regret'] for v in perparent.values() if v[e]['regret'] is not None]),
                       'meanValue':avg([v[e]['value'] for v in perparent.values() if v[e]['value'] is not None]),
                       'parents':sum(v[e]['decisions']>0 for v in perparent.values())}
                     for e in ['terminal','two-opponent-turn-ends']}
    short=[r for r in rows if r['shortVpRegret'] is not None]
    ip=[r for r in rows if r['informative']]
    return {'decisions':len(rows),'informative':len(ip),'informativeDecisionOptimalRate':avg([int(r['optimal']) for r in ip]),
        'parentBalanced':parent_balanced,'perParent':perparent,'shortOpponentWindowDiagnostics':{'comparable':len(short),'missing':len(rows)-len(short),
           'meanDecisionRegret':avg([r['shortVpRegret'] for r in short])},'rows':rows}

def valid(d,seeds):
    assert d['split'] in ('train','validation') and len(d['alternatives'])==2
    assert d['endpoint'] in ('terminal','two-opponent-turn-ends')
    for a in d['alternatives']:
        assert a['type'] in ('reformUnit','request') and len(a['features'])==4 and all(math.isfinite(x) and abs(x)<=1+1e-9 for x in a['features'])
        assert abs(a['frozen']-a['heuristic'])<=2+1e-9 and math.isfinite(a['frozen'])
        assert [b['seed'] for b in a['branches']]==seeds and all(b['exact'] and b['endpoint']==d['endpoint'] for b in a['branches'])
        assert all(bool(b['outcome']['terminal'])==(d['endpoint']=='terminal') for b in a['branches'])
    assert sorted(a['type'] for a in d['alternatives'])==['reformUnit','request']
def run(dataset,expected,out):
    assert sha(P)==PSHA and sha(dataset)==expected
    p=load(P);d=load(dataset);assert d['noFit'] and d['predeclaredPlanSha256']==PSHA and d['featureNames']==FEATURES and d['frozenModelSha256']==p['frozenModelSha256']
    assert d['splitManifestSha256']==p['sourceSplitSha256']
    ds=d['decisions'];assert len({x['id'] for x in ds})==len(ds)
    assert set(x['id'] for x in ds)|set(x['id'] for x in d['excluded'])==set(p['fixedDecisionIds'])
    for x in ds:
        assert x['parentGameId'] in p['fixedParentIdsBySplit'][x['split']]
        valid(x,p['newSeeds'])
    subsets={s:[x for x in ds if x['split']==s] for s in ['train','validation']}
    cover={s:{'decisions':len(q),'parents':len(byparent(q)),'informativeDecisions':sum(informative(x) for x in q),
         'informativeParents':len(byparent([x for x in q if informative(x)]))} for s,q in subsets.items()}
    controls_report={s:{m:evaluate(q,m) for m in ['heuristic','frozen']} for s,q in subsets.items()}
    gate=p['exploratoryGate'];enough=all(cover[s]['informativeParents']>=gate['minInformative'+k+'Parents'] and cover[s]['informativeDecisions']>=gate['minInformative'+k+'Decisions'] for s,k in [('train','Train'),('validation','Validation')])
    result={'version':'movement-long-horizon-probe-result-v1','datasetSha256':expected,'planSha256':PSHA,'coverage':cover,'excluded':d['excluded'],
       'controls':controls_report,'fitAllowed':enough,'nomination':None,'exploratoryPass':False,'noRuntimeChange':True}
    if enough:
        w=fit(subsets['train'])
        candidate={s:evaluate(q,'candidate',w) for s,q in subsets.items()}
        c=candidate['validation'];comparisons={}
        for model in ['heuristic','frozen']:
            b=controls_report['validation'][model]
            es='two-opponent-turn-ends' if c['parentBalanced']['two-opponent-turn-ends']['parents'] else 'terminal'
            strict=c['parentBalanced'][es]['regret']<b['parentBalanced'][es]['regret']-1e-12
            deltas={}
            for parent,row in c['perParent'].items():
                deltas[parent]={end:row[end]['regret']-b['perParent'][parent][end]['regret'] for end in row if row[end]['regret'] is not None}
            nonworse=all(x<=1e-12 for q in deltas.values() for x in q.values())
            improved=sum(any(x<-1e-12 for x in q.values()) for q in deltas.values())
            comparisons[model]={'strictLongImprovement':strict,'allRepresentedEndpointParentNonworse':nonworse,'improvedParents':improved,'parentRegretDeltas':deltas,
             'pass':strict and nonworse and improved>=2}
        result.update(weights=w,candidate=candidate,comparisons=comparisons,exploratoryPass=all(q['pass'] for q in comparisons.values()))
    # Diagnostic seed agreement is explicit; both seeds never independent rows.
    result['seedAgreement']=[{'id':x['id'],'split':x['split'],'signs':[(a>b)-(a<b) for a,b in zip(
        [z['outcome']['win' if x['endpoint']=='terminal' else 'vpDiff'] for z in x['alternatives'][0]['branches']],
        [z['outcome']['win' if x['endpoint']=='terminal' else 'vpDiff'] for z in x['alternatives'][1]['branches']])]} for x in ds]
    out.mkdir(parents=True,exist_ok=True)
    save(out/'report.json',result)
    print(json.dumps({k:result[k] for k in ['coverage','fitAllowed','nomination','exploratoryPass']}))
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--dataset',type=Path,required=True);ap.add_argument('--dataset-sha',required=True);ap.add_argument('--out',type=Path,required=True);a=ap.parse_args();run(a.dataset,a.dataset_sha,a.out)
