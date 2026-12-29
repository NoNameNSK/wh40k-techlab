#!/usr/bin/env python3
"""Fresh contrast-only, sealed four-preset residual fit. No library/model fitting
or source data I/O occurs unless --fit, exact declaration and finalized data
hash are explicitly supplied. Python standard library, deterministic."""
from __future__ import annotations
import argparse, hashlib, json, math, re
from pathlib import Path

VERSION='fresh-contrast-residual-fit-v1'
FEATURES=['attackAccessGain','targetMissionDenialAccessGain','safeThreatExposureGain','missionCoverageSafetyGain','assignedTaskCompatibilityGain']
FAMILIES=['attack-staging','mission-staging']; SPLITS=['train','validation']
ENDS=['two-opponent-turn-ends','terminal']; SEEDS=[1939003,1939033]
PRESETS=[(1,.2),(1,.5),(2,.2),(2,.5)]; EPS=1e-12
SOURCE_PLAN_SHA='8d99a858e7a09e42f2a267458a685a25fd0431e00993a1d91d4761bfe49e5527'
SOURCE_SPLIT_SHA='459a567c102a944a677ed13e4b9bd5e2e55dcd72b96ad95284d1c1236b7b839e'
SELECTOR_DECL_SHA='81cc49b8fe66dbb2d8b3e53054b3fcf9aa605b69adcc254b573dc20f90f9a26c'
GEN_SCREEN_SHA='a6d3ceefef5436109556281569b46c66fe15132d207f486406ef8ea211b34298'
def canonical(x):return (json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)+'\n').encode()
def sha(b):return hashlib.sha256(b).hexdigest()
def load(p):return json.loads(Path(p).read_bytes())
def require(test,msg):
    if not test: raise ValueError(msg)
def save(p,x):
    with Path(p).open('xb') as f:f.write(canonical(x))
    return sha(canonical(x))
def digest(x):return isinstance(x,str) and re.fullmatch('[a-f0-9]{64}',x) is not None
def num(x,lo=-1e9,hi=1e9):return type(x) in (int,float) and math.isfinite(x) and lo<=x<=hi
def avg(xs):return math.fsum(xs)/len(xs) if xs else None
def uid(s):return '-'.join(s.split('-')[:2])
def terminal_score(b):return b['outcome']['win'] if b['endpoint']=='terminal' else b['outcome']['vpDiff']
def win_at(b,name):
    q=[w['metrics'] for w in b['windows'] if w['type']==name]
    require(len(q)==1,'one exact '+name+' window required');return q[0]
def declaration():
    return {'version':VERSION,'sourceScriptSha256':sha(Path(__file__).read_bytes()),'sourceParentPlanSha256':SOURCE_PLAN_SHA,
      'sourceSplitSha256':SOURCE_SPLIT_SHA,'selectorDeclarationSha256':SELECTOR_DECL_SHA,'generationOnlyScreenSha256':GEN_SCREEN_SHA,
      'features':FEATURES,'seeds':SEEDS,'presets':[{'cap':c,'l2':l} for c,l in PRESETS],
      'objective':'equal informative TRAIN parent pairwise logistic preference loss + (l2/2)*sum(w^2); baseline unchanged; score=base+cap*tanh(dot(w,raw features))',
      'steps':100,'lr':.15,'lrDecay':'sqrt(1+epoch/25), epoch zero based','initialWeights':[0]*5,'normalization':'none raw [-1,1]',
      'labels':'parent average of both fixed seed branches, VP margin nonterminal or terminal win score; exact ties omitted from training, retained in evaluation; no magnitude weighting',
      'population':'all24 frozen parents,12/12 split,6/6 each family; all exact branches complete same endpoint or exclude parent, no replacement',
      'coverage':{'admittedPerSplit':6,'informativePerFamilySplit':3,'scenariosPerFamilySplit':2,'informativeRelevantFeatureContrastPerFamilySplit':2},
      'controls':['recordedLegacy','generationOnlyPair','generationOnlyActualMatchedDiagnostic'],
      'heldGate':{'strictPrimaryRegretVsBoth':True,'terminalNonworseOverallAndFamily':True,'vpRegretNonworseByFamily':True,
        'improvedDistinctParentsPerControl':2,'improvedBothFamiliesPerControl':True,'maxIndividualParentVpDegradation':2,
        'terminalParentNoDegradation':True,'actualGenerationMatchedSubsetNonworseWhenMinPerFamily':3,
        'actualPlanExecutionPerFamilyNonworseVsBoth':True,'assignedGoalAndHolderRetentionAggregateNonworseVsBoth':True,
        'noNewLossOfInitiallyHeldAssignedObjectiveVsEitherControl':True},
      'executionDefinition':{'attack':'at least one matched RESOLVED attack with exact source-target pool attribution and actual positive hit/wound/loss, OR matched successful charge with nonzero actual displacement; declarations/movement alone never',
        'mission':'end assigned objective actual living source contributor and own controller (deny: non-enemy controller with source contributing), OR genuine source-holder successor on own-controlled objective, when source itself held initially; no range-only/sticky/suggested replacement',
        'goalSafety':'actual assigned objective own control with living holder when it had own control+living holder initially; aggregate assigned objective execution and retention on parents where defined; no new loss of initialized hold against either control'},
      'tieBreak':'score desc (exact float equality), action SHA ascending; preset selection primary held regret, represented terminal regret, minimum family informative accuracy descending, cap ascending, L2 descending',
      'noCoverageRelaxation':True,'noOldHeldOrIndependentInputs':True,'noRuntimePromotion':True}
def parse_dataset(dataset,parent_plan):
    require(dataset['version']=='fresh-contrast-fit-input-v1','wrong normalized data schema')
    require(dataset['sourceParentPlanSha256']==SOURCE_PLAN_SHA and dataset['sourceSplitSha256']==SOURCE_SPLIT_SHA and dataset['selectorDeclarationSha256']==SELECTOR_DECL_SHA,'wrong presealed source lineage')
    for k in ['selectionSha256','branchPlanSha256','branchSummarySha256','featureExportSha256']:require(digest(dataset[k]),'missing source digest '+k)
    require(dataset['preLabelCoveragePassed'] is True and dataset['fullyFinalized'] is True and dataset['noIndependentInputs'] is True,'prelabel/finalization barrier')
    require(dataset['seeds']==SEEDS and dataset['featureNames']==FEATURES,'seed/feature contract')
    require(dataset['generationOnlyScreenSha256']==GEN_SCREEN_SHA and dataset['generationOnlyScreenPassed'] is True,'generation screen gate not proven')
    assigned={x['parentGameId']:x for x in parent_plan['assignments']};rows=dataset['rows'];require(len(rows)==len(assigned)==24,'all 24 parent dispositions required')
    seen=set();admitted=[];excluded=[]
    for row in rows:
        pid=row['parentGameId'];require(pid in assigned and pid not in seen,'unknown/duplicate parent');seen.add(pid);a=assigned[pid]
        for k in ['split','family','scenarioId','actor']:require(row[k]==a[k],'sealed assignment drift '+pid+' '+k)
        if not row['admitted']:
            require(type(row['reason']) is str and bool(row['reason']) and not row.get('alternatives'),'excluded parent must not carry partial labels')
            excluded.append({'parentGameId':pid,'split':row['split'],'family':row['family'],'reason':row['reason']});continue
        require(row['admitted'] is True and row['sourceExact'] is True and row['firstActionsExact'] is True,'unproved source/first actions')
        for k in ['sourcePrefixSha256','sourceMaskSha256','sourceFileSha256','branchAuditSha256','featureRowSha256']:require(digest(row[k]),'missing provenance '+k)
        require(type(row['sourceVersion']) is int and row['sourceVersion']>2,'source version')
        require(isinstance(row['sourceUnit'],str) and row['sourceUnit'].startswith(str(row['actor'])+'-'),'source unit ownership')
        if row['family']=='attack-staging':require(isinstance(row['targetUnit'],str) and row['targetUnit'].startswith(str(3-row['actor'])+'-'),'fixed enemy target')
        if row['family']=='mission-staging':require(type(row['assignedObjective']) is int and row['assignedObjective']>=0 and row['assignedTask'] in ['hold','capture','deny','mission'],'fixed assigned mission')
        alts=row['alternatives'];require(len(alts)==2 and len({x['actionId'] for x in alts})==2 and row['recordedLegacyActionId'] in [x['actionId'] for x in alts],'exact pair/recorded control')
        endpoint_types=set()
        for alt in alts:
            require(digest(alt['actionId']) and num(alt['base']) and len(alt['features'])==5 and all(num(v,-1,1) for v in alt['features']),'finite exact five raw features and prior')
            require(len(alt['branches'])==2 and sorted(b['seed'] for b in alt['branches'])==SEEDS,'both common seeds')
            for b in alt['branches']:
                require(b['status']=='complete' and b['exact'] is True and b['endpoint'] in ENDS and b['actionId']==alt['actionId'] and digest(b['tapeSha256']),'unproved or mismatched actual endpoint')
                endpoint_types.add(b['endpoint']);out=b['outcome']
                require(num(out['vpDiff'],-999,999) and type(out['terminal']) is bool and out['terminal']==(b['endpoint']=='terminal'),'actual outcome type')
                if b['endpoint']=='terminal':require(out['win'] in [0,.5,1] and type(out['win']) in (int,float),'actual terminal label')
                else:require(b['opponentWindows']==2 and 'win' not in out,'must be exact second opponent window')
                source=win_at(b,'source');end=win_at(b,'endpoint')
                require(source.get('objective')==row['assignedObjective'] and end.get('objective')==row['assignedObjective'],'assigned objective drift')
                execution(row,b) # validates actual proof fields, not score direction
        require(len(endpoint_types)==1,'mixed endpoint labels forbidden')
        for b in [b for alt in alts for b in alt['branches']]:
            require(win_at(b,'source')==win_at(alts[0]['branches'][0],'source'),'same source evidence')
        row={**row,'endpoint':next(iter(endpoint_types)),'alternatives':sorted(alts,key=lambda a:a['actionId'])}
        admitted.append(row)
    return admitted,excluded
def control_metric(row,b):
    seat=row['actor'];enemy=3-seat;source=win_at(b,'source');end=win_at(b,'endpoint');unit=row['sourceUnit'];objective=row['assignedObjective']
    if objective is None:return None,None
    def status(q):
        require(q['controller'] in [None,1,2] and type(q['contributing']) is bool and type(q['unitAliveOnBoard']) is bool and type(q['objectiveInRange']) is bool,'actual goal geometry evidence')
        for k in ['objectiveContributors','holderUnits','sourceHolders','successorUnits']:require(type(q[k]) is list and len(q[k])==len(set(q[k])) and all(isinstance(x,str) and x.startswith(str(seat)+'-') for x in q[k]),'actual contributor identity')
        holders=set(q['holderUnits']);contributors={uid(x) for x in q['objectiveContributors']}
        require(holders==contributors and q['contributing']==(unit in holders),'holder/contribution evidence mismatch')
        if q['contributing']:require(q['unitAliveOnBoard'] and q['objectiveInRange'],'living actual assigned contributor required')
        return bool(q['controller']==seat and holders),holders
    startHeld,startUnits=status(source);endHeld,endUnits=status(end)
    require(set(source['sourceHolders'])==startUnits and set(end['sourceHolders'])==startUnits,'source holder lineage mismatch')
    expectedSuccessor=endUnits-startUnits-{unit} if end['controller']==seat and not end['contributing'] else set()
    require(set(end['successorUnits'])==expectedSuccessor,'actual successor lineage mismatch')
    direct=end['contributing'] and (end['controller']!=enemy if row['assignedTask']=='deny' else end['controller']==seat)
    replacement=startHeld and unit in startUnits and endHeld and bool(expectedSuccessor)
    goal=int(direct or replacement)
    return goal, int(endHeld) if startHeld else None
def execution(row,b):
    goal,retained=control_metric(row,b)
    if row['family']=='mission-staging':
        require(goal is not None,'mission goal witness unavailable')
        return {'execution':goal,'goal':goal,'holderRetained':retained,'matchedResolved':0,'matchedDeclaration':0,'matchedChargeDisplacement':0}
    events=b['combatEvents'];require(type(events) is list,'actual matched combat events required')
    u=row['sourceUnit'];t=row['targetUnit'];seat=row['actor']
    def pairs(x):
        return [(uid(y['attacker']),uid(y['target'])) for y in [x,*x.get('additionalWeapons',[])]]
    resolved=declarations=charge=success=0
    for event in events:
        typ=event['type'];require(type(event['version']) is int and event['version']>row['sourceVersion'],'actual event version')
        if typ=='matched-attack-declaration':
            require((u,t) in pairs(event['action']),'matched declaration target/source mismatch');declarations+=1
        elif typ=='matched-attack-resolved':
            pending=event['pending'];require(pending['player']==seat and (u,t) in pairs(pending),'matched resolution target/source mismatch')
            resolved+=1
            if event['poolAttribution']=='exact-all-matched':
                require(all(p==(u,t) for p in pairs(pending)) and all(num(event[k],0,1e9) for k in ['hits','wounds','losses']),'nonexact pool or invalid actual hit/wound/loss')
                if any(event[k]>0 for k in ['hits','wounds','losses']):success=1
            else:
                require(event['poolAttribution']=='mixed/unresolved' and all(event[k] is None for k in ['hits','wounds','losses']),'unknown attribution cannot count as success')
        elif typ=='matched-charge-finished':
            c=event['charge'];targets=[*c.get('targets',[]),*([c['target']] if c.get('target') else [])]
            require(t in [uid(x) for x in targets] and all(uid(x['id'])==u and num(x['distance'],0,1e4) for x in event['displacement']),'matched charge target/source mismatch')
            if c.get('successful') is True and any(x['distance']>1e-7 for x in event['displacement']):charge+=1;success=1
        elif typ=='matched-charge-declaration':
            a=event['action'];targets=[*a.get('targets',[]),*([a['target']] if a.get('target') else [])]
            require(uid(a['id'])==u and t in [uid(x) for x in targets],'matched charge declaration mismatch')
        else:raise ValueError('unknown actual combat evidence type '+typ)
    return {'execution':success,'goal':goal,'holderRetained':retained,'matchedResolved':resolved,'matchedDeclaration':declarations,'matchedChargeDisplacement':charge}
def label(row,a):return avg([terminal_score(b) for b in a['branches']])
def preference(row):
    a,b=row['alternatives'];d=label(row,a)-label(row,b)
    return (d>0)-(d<0)
def score(a,c,w):return a['base']+c*math.tanh(math.fsum(a*b for a,b in zip(a['features'],w)))
def fit(rows,c,l2):
    rows=sorted([r for r in rows if preference(r)],key=lambda r:r['parentGameId']);require(bool(rows),'empty informative train')
    w=[0.]*5
    for epoch in range(100):
        grads=[]
        for row in rows:
            a,b=row['alternatives'];y=preference(row);za=math.tanh(math.fsum(x*v for x,v in zip(a['features'],w)));zb=math.tanh(math.fsum(x*v for x,v in zip(b['features'],w)))
            delta=y*(a['base']-b['base']+c*(za-zb));sig=math.exp(-delta)/(1+math.exp(-delta)) if delta>=0 else 1/(1+math.exp(delta))
            grads.append([-y*sig*c*((1-za*za)*x-(1-zb*zb)*z) for x,z in zip(a['features'],b['features'])])
        rate=.15/math.sqrt(1+epoch/25)
        w=[v-rate*(math.fsum(g[i] for g in grads)/len(grads)+l2*v) for i,v in enumerate(w)]
    require(all(math.isfinite(v) for v in w),'nonfinite fit');return w
def select(row,control,c=0,w=None):
    a=row['alternatives']
    if control=='recordedLegacy':return next(q for q in a if q['actionId']==row['recordedLegacyActionId'])
    if control=='generationOnlyActualMatchedDiagnostic':return next((q for q in a if q['actionId']==row.get('generationOnlyActualActionId')),None)
    if control=='generationOnlyPair':return min(a,key=lambda q:(-q['base'],q['actionId']))
    return min(a,key=lambda q:(-score(q,c,w),q['actionId']))
def evaluated(rows,control,c=0,w=None):
    out=[]
    for r in rows:
        a=select(r,control,c,w)
        if a is None:continue
        values=[execution(r,b) for b in a['branches']];y=label(r,a);best=max(label(r,x) for x in r['alternatives'])
        out.append({'parentGameId':r['parentGameId'],'scenarioId':r['scenarioId'],'family':r['family'],'endpoint':r['endpoint'],'actionId':a['actionId'],
          'regret':best-y,'label':y,'informative':preference(r)!=0,'optimal':best==y,'branchExecution':values,
          'execution':avg([v['execution'] for v in values]),'goal':avg([v['goal'] for v in values if v['goal'] is not None]),
          'holderRetained':avg([v['holderRetained'] for v in values if v['holderRetained'] is not None])})
    return out
def coverage(rows):
    cov={}
    for split in SPLITS:
        cov[split]={}
        for fam in FAMILIES:
            q=[r for r in rows if r['split']==split and r['family']==fam];inform=[r for r in q if preference(r)];coords=[0,1] if fam==FAMILIES[0] else [3,4]
            contrast=lambda r:any(abs(r['alternatives'][0]['features'][i]-r['alternatives'][1]['features'][i])>EPS for i in coords)
            cov[split][fam]={'admitted':len(q),'informative':len(inform),'scenarios':len({r['scenarioId'] for r in q}),'informativeContrasts':sum(contrast(r) for r in inform)}
    enough=all(sum(c['admitted'] for c in fam.values())>=6 and all(c['informative']>=3 and c['scenarios']>=2 and c['informativeContrasts']>=2 for c in fam.values()) for fam in cov.values())
    return cov,enough
def metrics(out):
    result={}
    for fam in ['all',*FAMILIES]:
        q=[r for r in out if fam=='all' or r['family']==fam]
        result[fam]={'parents':len(q),'informativeAccuracy':avg([int(r['optimal']) for r in q if r['informative']]),'execution':avg([r['execution'] for r in q]),
          'goal':avg([r['goal'] for r in q if r['goal'] is not None]),'holderRetained':avg([r['holderRetained'] for r in q if r['holderRetained'] is not None]),
          **{e:{'parents':sum(r['endpoint']==e for r in q),'regret':avg([r['regret'] for r in q if r['endpoint']==e])} for e in ENDS}}
    return result
def gate(model_rows,controls):
    issues=[];m=metrics(model_rows);primary=ENDS[0] if m['all'][ENDS[0]]['parents'] else ENDS[1]
    def nonworse(new,old):return (new is None and old is None) or (new is not None and old is not None and new<=old+EPS)
    def higher(new,old):return nonworse(old,new)
    for name in ['recordedLegacy','generationOnlyPair']:
        old=controls[name];o=metrics(old);old_map={r['parentGameId']:r for r in old};improved=[]
        if not m['all'][primary]['regret']<o['all'][primary]['regret']-EPS:issues.append(name+' strict primary regret')
        for family in ['all',*FAMILIES]:
            for end in ENDS:
                if not nonworse(m[family][end]['regret'],o[family][end]['regret']):issues.append(name+' '+family+' '+end+' regret')
            for field in ['execution','goal','holderRetained']:
                if not higher(m[family][field],o[family][field]):issues.append(name+' '+family+' '+field)
        for r in model_rows:
            q=old_map[r['parentGameId']];d=r['regret']-q['regret']
            if d<-EPS:improved.append(r['family'])
            if d>(2 if r['endpoint']==ENDS[0] else 0)+EPS:issues.append(name+' individual '+r['parentGameId'])
            if not higher(r['holderRetained'],q['holderRetained']):issues.append(name+' new loss of source hold '+r['parentGameId'])
        if len(improved)<2 or set(improved)!=set(FAMILIES):issues.append(name+' distinct held improvement both families')
    matched=controls['generationOnlyActualMatchedDiagnostic']
    if all(sum(r['family']==f for r in matched)>=3 for f in FAMILIES):
        ids={r['parentGameId'] for r in matched};q=metrics([r for r in model_rows if r['parentGameId'] in ids]);o=metrics(matched)
        for fam in ['all',*FAMILIES]:
            for e in ENDS:
                if not nonworse(q[fam][e]['regret'],o[fam][e]['regret']):issues.append('actual generation matched '+fam+' '+e)
    return issues,primary
def run(args):
    declared=declaration();require(sha(Path(args.prereg).read_bytes())==args.prereg_sha256 and load(args.prereg)==declared,'immutable prereg mismatch')
    require(sha(Path(args.parent_plan).read_bytes())==SOURCE_PLAN_SHA,'presealed parent plan mismatch')
    parent_plan=load(args.parent_plan)
    require(sha(Path(args.dataset).read_bytes())==args.dataset_sha256,'final normalized dataset SHA mismatch')
    rows,excluded=parse_dataset(load(args.dataset),parent_plan)
    cov,enough=coverage(rows);out=Path(args.out);out.mkdir(parents=True,exist_ok=False)
    result={'version':VERSION,'preregSha256':args.prereg_sha256,'datasetSha256':args.dataset_sha256,'coverage':cov,'excluded':excluded,
      'fitAllowed':enough,'nomination':None,'presets':[],'noRuntimeActivation':True}
    if not enough:
        save(out/'report.json',result);return
    train=[r for r in rows if r['split']=='train'];held=[r for r in rows if r['split']=='validation']
    controls={name:evaluated(held,name) for name in ['recordedLegacy','generationOnlyPair','generationOnlyActualMatchedDiagnostic']}
    result['heldControls']={name:{'metrics':metrics(rs),'rows':rs} for name,rs in controls.items()}
    candidates=[]
    for c,l2 in PRESETS:
        w=fit(train,c,l2);held_rows=evaluated(held,'candidate',c,w);m=metrics(held_rows);issues,primary=gate(held_rows,controls)
        p={'cap':c,'l2':l2,'weights':w,'trainMetrics':metrics(evaluated(train,'candidate',c,w)),'heldMetrics':m,'heldRows':held_rows,'issues':issues,'eligible':not issues}
        result['presets'].append(p)
        if not issues:
            key=(m['all'][primary]['regret'],m['all'][ENDS[1]]['regret'] if m['all'][ENDS[1]]['parents'] else 0,
                 -min(m[f]['informativeAccuracy'] for f in FAMILIES),c,-l2)
            candidates.append((key,p))
    if candidates:
        p=min(candidates,key=lambda x:x[0])[1]
        result['nomination']={'cap':p['cap'],'l2':p['l2'],'weights':p['weights'],'requiresSeparateDisclosedWholeGameScreenAndIndependent15x4':True}
        # Deliberately no runtime model artifact: a separate screened
        # integration must reproduce feature calculation/score parity.
    save(out/'report.json',result)
if __name__=='__main__':
    ap=argparse.ArgumentParser();sub=ap.add_subparsers(dest='mode',required=True);decl=sub.add_parser('declare');decl.add_argument('--out',required=True)
    fit_parser=sub.add_parser('fit');fit_parser.add_argument('--prereg',required=True);fit_parser.add_argument('--prereg-sha256',required=True);fit_parser.add_argument('--parent-plan',required=True);fit_parser.add_argument('--dataset',required=True);fit_parser.add_argument('--dataset-sha256',required=True);fit_parser.add_argument('--out',required=True)
    args=ap.parse_args()
    if args.mode=='declare':print(save(args.out,declaration()))
    else:run(args)
