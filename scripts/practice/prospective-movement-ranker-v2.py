"""Prespecified small disclosed movement grid; old validation only negative guard.
No runtime model format or default activation. Parent, not branch, is unit."""
from __future__ import annotations
import argparse,collections,hashlib,importlib.util,json,math
from pathlib import Path
P=Path('.practice-artifacts/prospective-movement-ranker-v2-predeclared/plan.json')
PSHA='d3c6daeb97a4ca0d6adc524837b758a16cc0c52a90341e234969a3fa7ff9a1e5'
F=['taskProgress','assignedObjectiveOCGain','holderCoverageGain','combatOpportunityGain']
def load(p):return json.loads(Path(p).read_bytes())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def save(p,d):
    with Path(p).open('x') as f:json.dump(d,f,sort_keys=True,separators=(',',':'),allow_nan=False);f.write('\n')
def avg(xs):return math.fsum(xs)/len(xs) if xs else None
def dot(a,b):return math.fsum(x*y for x,y in zip(a,b))
def group(ds):
    out=collections.defaultdict(list)
    for d in ds:out[d['parentGameId']].append(d)
    return dict(out)
def label(d,a):return avg([b['outcome']['win' if d['endpoint']=='terminal' else 'vpDiff'] for b in a['branches']])
def vals(d):return [label(d,a) for a in d['alternatives']]
def info(d):a,b=vals(d);return a!=b
def score(a,mode,m=None):
    return a['frozen']+m['cap']*math.tanh(dot(m['weights'],a['features'])) if mode=='candidate' else a[mode]
def choose(d,mode,m=None):
    return min(d['alternatives'],key=lambda a:(-score(a,mode,m),a['actionId']))
def fit(ds,cap,l2):
    if any(d['split']!='train' for d in ds):raise ValueError('validation fitting forbidden')
    ps=group([d for d in ds if info(d)]);w=[0.]*4
    if not ps:raise ValueError('no informative parent')
    for epoch in range(100):
        grad=[0.]*4
        for qs in ps.values():
            for d in qs:
                a,b=d['alternatives'];x,y=vals(d)
                win,lose=(a,b) if x>y else (b,a)
                u,v=win['features'],lose['features'];tu,tv=math.tanh(dot(w,u)),math.tanh(dot(w,v))
                margin=win['frozen']-lose['frozen']+cap*(tu-tv)
                p=1/(1+math.exp(max(-60,min(60,margin))))
                for j in range(4):grad[j]-=p*cap*((1-tu*tu)*u[j]-(1-tv*tv)*v[j])/(len(ps)*len(qs))
        step=.15/math.sqrt(1+epoch/25)
        w=[x-step*(g+l2*x) for x,g in zip(w,grad)]
    return {'cap':cap,'l2':l2,'weights':w,'trainInformativeParents':len(ps),'trainInformativeDecisions':sum(len(q) for q in ps.values())}
def window(a,kind,number=None):
    ret=[]
    for b in a['branches']:
        q=[w['metrics'] for w in b['windows'] if w['type']==kind and (number is None or number==w.get('number'))]
        if len(q)!=1:return None
        ret.append(q[0])
    return ret
def goal(d,a):
    kind=d['goal'].get('kind','objective')
    def metric(q):
        if kind=='attack':
            return {k:avg([r[k] for r in q]) for k in ['unitAliveOnBoard','actualTargetAttackCount','attackStagingConverted']}
        return {**{k:avg([int(r[k]) for r in q]) for k in ['unitAliveOnBoard','inRange','contributing']},
                'assignedObjectiveMet':avg([int(r.get('assignedObjectiveMet',r.get('assignedGoalMet'))) for r in q])}
    ret={'kind':kind,'windows':{}}
    for typ,num in [('own-turn-end',1),('opponent-turn-end',1),('opponent-turn-end',2),('endpoint',None)]:
        q=window(a,typ,num);ret['windows'][str((typ,num))]=metric(q) if q is not None else None
    if kind=='objective':
        q=window(a,'opponent-turn-end',1);r=window(a,'opponent-turn-end',2)
        h=lambda x:bool(x.get('assignedObjectiveMet',x.get('assignedGoalMet')))
        eligible=[(x,y) for x,y in zip(q,r) if h(x)] if q is not None and r is not None else []
        ret['retentionEligiblePairs']=len(eligible);ret['retention']=avg([int(h(y)) for x,y in eligible])
    return ret
def ev_one(d,mode,m=None):
    a=choose(d,mode,m);y=label(d,a);v=vals(d)
    short=[window(x,'opponent-turn-end',1) for x in d['alternatives']]
    short_label=[avg([z['vpDiff'] for z in q]) for q in short] if all(q is not None for q in short) else None
    i=d['alternatives'].index(a)
    return {'id':d['id'],'parentGameId':d['parentGameId'],'endpoint':d['endpoint'],'goal':d['goal'],'bucket':d.get('bucket'),
        'actionId':a['actionId'],'type':a['type'],'score':score(a,mode,m),'informative':min(v)!=max(v),'optimal':y==max(v),'regret':max(v)-y,'value':y,
        'shortVpRegret':max(short_label)-short_label[i] if short_label is not None else None,'goalDiagnostics':goal(d,a),'meanMaterialDiff':avg([b['outcome']['lossDiff'] for b in a['branches']]),
        'historicalExecution':d['historicalExecution']}
ENDS=['two-opponent-turn-ends','terminal']
def evaluate(ds,mode,m=None):
    rows=[ev_one(d,mode,m) for d in ds];p=group(rows)
    def stat(q,e):
        a=[x for x in q if x['endpoint']==e];return {'decisions':len(a),'regret':avg([x['regret'] for x in a]),'value':avg([x['value'] for x in a])}
    per={k:{e:stat(v,e) for e in ENDS} for k,v in p.items()}
    agg={e:{'parents':sum(r[e]['decisions']>0 for r in per.values()),'regret':avg([r[e]['regret'] for r in per.values() if r[e]['regret'] is not None]),
            'meanValue':avg([r[e]['value'] for r in per.values() if r[e]['value'] is not None])} for e in ENDS}
    informative=[r for r in rows if r['informative']];short=[r['shortVpRegret'] for r in rows if r['shortVpRegret'] is not None]
    return {'rows':rows,'decisions':len(rows),'parents':len(p),'informativeDecisions':len(informative),'informativeAccuracy':avg([int(r['optimal']) for r in informative]),
        'parentBalanced':agg,'perParent':per,'shortDiagnostics':{'comparable':len(short),'missing':len(rows)-len(short),'regret':avg(short)}}
def compare(c,b,historical=False):
    deltas={parent:{e:q[e]['regret']-b['perParent'][parent][e]['regret'] for e in ENDS if q[e]['regret'] is not None} for parent,q in c['perParent'].items()}
    agg={e:c['parentBalanced'][e]['regret']-b['parentBalanced'][e]['regret'] for e in ENDS if c['parentBalanced'][e]['regret'] is not None}
    tol=1e-12
    term=agg.get('terminal',0)<=tol
    parent_ok=all(x<=(2+tol if e==ENDS[0] else tol) for row in deltas.values() for e,x in row.items())
    improved=sum(any(x<-tol for x in row.values()) for row in deltas.values())
    primary=ENDS[0] if ENDS[0] in agg else 'terminal'
    passed=(term and parent_ok and agg.get(ENDS[0],0)<=1+tol) if historical else (term and parent_ok and agg.get(primary,0)<-tol and improved>=2)
    return {'pass':passed,'parentRegretDeltas':deltas,'parentBalancedDeltas':agg,'improvedParents':improved,'primary':primary}
def coverage(ds):return {'decisions':len(ds),'parents':len(group(ds)),'informativeDecisions':sum(info(x) for x in ds),'informativeParents':len(group([x for x in ds if info(x)]))}
def check(d,seeds):
    assert d['split'] in ['train','validation'] and d['endpoint'] in ENDS and len(d['alternatives'])==2
    assert sorted(a['type'] for a in d['alternatives'])==['reformUnit','request']
    for a in d['alternatives']:
        assert len(a['features'])==4 and all(math.isfinite(x) and abs(x)<=1+1e-9 for x in a['features'])
        assert math.isfinite(a['frozen']) and abs(a['frozen']-a['heuristic'])<=2+1e-9
        assert [b['seed'] for b in a['branches']]==seeds and all(b['exact'] and b['endpoint']==d['endpoint'] and bool(b['outcome']['terminal'])==(d['endpoint']=='terminal') for b in a['branches'])
def run(path,expected,out):
    assert sha(P)==PSHA and sha(path)==expected
    p=load(P);data=load(path);assert data['noFit'] and data['predeclaredPlanSha256']==PSHA and data['featureNames']==F and data['frozenModelSha256']==p['controlModelSha256']
    old,new=data['historical'],data['prospective'];assert len(old)==11 and len(set(x['parentGameId'] for x in new))==len(new) and not set(x['parentGameId'] for x in old)&set(x['parentGameId'] for x in new)
    allowed={x['parentGameId']:x['split'] for s in p['sources'] for x in s['parents']}
    for d in new:
        assert d['parentGameId'] in allowed and allowed[d['parentGameId']]==d['split']
        check(d,d['seeds'])
    for d in old:check(d,[1197651,1197699])
    sets={f'{s}-{t}':[d for d in q if d['split']==t] for s,q in [('old',old),('prospective',new)] for t in ['train','validation']}
    train=sets['old-train']+sets['prospective-train'];cover={k:coverage(v) for k,v in sets.items()};cover['combined-train']=coverage(train)
    g=p['coverageGate']
    enough=(cover['prospective-train']['parents']>=g['minExactAdmittedPerProspectiveSplit'] and cover['prospective-validation']['parents']>=g['minExactAdmittedPerProspectiveSplit'] and
      cover['prospective-train']['informativeParents']>=g['minInformativeDistinctProspectiveTrainParents'] and cover['prospective-validation']['informativeParents']>=g['minInformativeDistinctProspectiveValidationParents'] and
      cover['combined-train']['informativeParents']>=g['minCombinedInformativeTrainParents'])
    controls={k:{c:evaluate(v,c) for c in ['heuristic','frozen']} for k,v in sets.items()}
    result={'version':'prospective-movement-ranker-v2-result','planSha256':PSHA,'datasetSha256':expected,'coverage':cover,'fitAllowed':enough,'controls':controls,
        'excluded':data['excluded'],'grid':[],'nomination':None,'noRuntimeChange':True,'noIndependentData':True}
    out.mkdir(parents=True,exist_ok=True)
    eligible=[]
    if enough:
        for setting in p['model']['grid']:
            m=fit(train,setting['cap'],setting['l2'])
            reports={k:evaluate(v,'candidate',m) for k,v in sets.items()}
            comparisons={k:{b:compare(reports[k],controls[k][b],k=='old-validation') for b in ['heuristic','frozen']} for k in ['old-validation','prospective-validation']}
            accepted=all(x['pass'] for v in comparisons.values() for x in v.values())
            row={'model':m,'metrics':reports,'comparisons':comparisons,'eligible':accepted}
            name=f'cap-{m["cap"]}-l2-{m["l2"]}.json';save(out/name,row);row['artifact']=name;row['artifactSha256']=sha(out/name)
            result['grid'].append(row)
            if accepted:eligible.append(row)
    if eligible:
        def key(row):
            metrics=row['metrics']['prospective-validation'];p=metrics['parentBalanced']
            pri=p[ENDS[0]]['regret'];term=p['terminal']['regret']
            return (pri if pri is not None else term,term if term is not None else 0,-(metrics['informativeAccuracy'] or 0),row['model']['cap'],-row['model']['l2'])
        r=min(eligible,key=key)
        result['nomination']={'artifact':r['artifact'],'sha256':r['artifactSha256'],'scope':'disclosed follow-up full-game screen only, external non-runtime model'}
    result['seedAgreement']=[{'id':d['id'],'split':d['split'],'source':'historical' if d in old else 'prospective',
      'signs':[(x>y)-(x<y) for x,y in zip(*[[b['outcome']['win' if d['endpoint']=='terminal' else 'vpDiff'] for b in a['branches']] for a in d['alternatives']])]} for d in old+new]
    save(out/'report.json',result);print(json.dumps({k:result[k] for k in ['coverage','fitAllowed','nomination']}))
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--dataset',type=Path,required=True);ap.add_argument('--dataset-sha',required=True);ap.add_argument('--out',type=Path,required=True);a=ap.parse_args();run(a.dataset,a.dataset_sha,a.out)
