"""Join only FINAL disclosed exact labels to immutable *pre-label* feature
export. Predeclared feature contrast already insufficient; report actual
conditional outcomes and gate failure, no fitting or runtime artifact."""
from __future__ import annotations
import argparse, collections, hashlib, json, math
from pathlib import Path
ROOT=Path('.practice-artifacts')
PRE=ROOT/'target-aware-competing-endpoint-v1-predeclared/plan.json'
PRE_SHA='73325cc530d8d55e1d32ee91e12d215c495202c34a1b14c812db63b0558b449c'
FEAT=ROOT/'target-aware-endpoint-features-v1/features.json'
FEAT_SHA='d76389536013a06ec6075765c1e1b4e0a51d7ea571fd526da08c24e47e0cb391'
SELECTION=ROOT/'attack-staging-opportunities-v1/selections.json'
SEL_SHA='20b66664326a19f1cb38aa76d357a92985920a9d7eaa0193d4f7b779ffdded4f'
SRC=ROOT/'attack-staging-branches-v1'
SEEDS=[1824003,1824033]
FEATURES=['attackAccessGain','targetMissionDenialAccessGain','safeThreatExposureGain','missionCoverageSafetyGain','assignedTaskCompatibilityGain']
FAMILIES=['attack-staging','mission-staging']
ENDS=['two-opponent-turn-ends','terminal']
def load(p):return json.loads(Path(p).read_bytes())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def avg(q):return math.fsum(q)/len(q) if q else None
def sign(n):return (n>0)-(n<0)
def save(p,x):
    with p.open('x') as f:json.dump(x,f,sort_keys=True,separators=(',',':'),allow_nan=False);f.write('\n')
def choose(row,control):
    if control=='frozenV4':
        if any(a['frozenV4'] is None for a in row['alternatives']):return None
        return min(row['alternatives'],key=lambda a:(-a['frozenV4'],a['actionId']))
    aid=row['controls'][control]
    return next((a for a in row['alternatives'] if a['actionId']==aid),None)
def outcome(a,end):return avg([b['outcome']['win' if end=='terminal' else 'vpDiff'] for b in a['branches']])
def win_metrics(branch):
    w=[q['metrics'] for q in branch['windows'] if q['type']=='endpoint']
    if len(w)!=1:raise ValueError('endpoint witness absent')
    return w[0]
def first_opponent(branch):
    w=[q['metrics'] for q in branch['windows'] if q['type']=='opponent-turn-end' and q.get('number')==1]
    return w[0]['vpDiff'] if len(w)==1 else None
def branch_diag(b):
    x=win_metrics(b);initial=next(q['metrics'] for q in b['windows'] if q['type']=='source')
    control=x['controller'];cb=x['combat'];charges=[e for e in b['combatEvents'] if e['type']=='matched-charge-finished']
    actual_charge=any(e.get('charge',{}).get('successful') and any(z['distance']>1e-7 for z in e.get('displacement',[])) for e in charges)
    return {'vpDiff':b['outcome']['vpDiff'],'win':b['outcome'].get('win'),'materialDiff':b['outcome']['lossDiff'],
     'firstOpponentVP':first_opponent(b),'matchedAttackDeclarations':cb['declarations'],'matchedResolved':cb['resolved'],
     'attributedHits':cb['attributedHits'],'attributedWounds':cb['attributedWounds'],'attributedLosses':cb['attributedLosses'],
     'chargeDeclarations':cb['charges'],'successfulCharges':cb['successfulCharges'],'successfulMatchedChargeDisplacement':actual_charge,
     'unitAlive':x['unitAliveOnBoard'],'unitWounds':x['unitWounds'],'assignedObjectiveMet':x['assignedObjectiveMet'],'objectiveInRange':x['objectiveInRange'],
     'contributing':x['contributing'],'controller':control,'holderUnits':x['holderUnits'],'successorUnits':x['successorUnits'],
     'cpSource':initial['cp'],'cpEndpoint':x['cp'],'materialSource':initial['actualMaterial'],'materialEndpoint':x['actualMaterial']}
def validate_source(summary_path,summary_sha,dataset_sha,branch_plan_sha):
    assert sha(PRE)==PRE_SHA and sha(FEAT)==FEAT_SHA and sha(SELECTION)==SEL_SHA and sha(summary_path)==summary_sha
    pre=load(PRE);feat=load(FEAT);sel=load(SELECTION);summary=load(summary_path);plan=load(SRC/'plan.json')
    assert summary['planSha']==branch_plan_sha and summary['selectionFileSha']==SEL_SHA and summary['splitSha']==pre['sourceSplitSha256'] and summary['noFit']
    assert plan['selectionFileSha']==SEL_SHA and plan['selectorPlanSha']==feat['selectionPlanSha'] and plan['splitSha']==pre['sourceSplitSha256'] and plan['seeds']==SEEDS
    assert summary['datasetSha']==dataset_sha and sha(SRC/'comparisons.json')==dataset_sha and (SRC/'comparisons.json.sha256').read_text().strip()==dataset_sha
    d=load(SRC/'comparisons.json');assert d['closedGroupCount']==0 and d['splitManifestSha256']==pre['sourceSplitSha256'] and len(d['groups'])==summary['groups']
    assert len(sel['selected'])==len(summary['rows'])==feat['selectedCount']==13 and feat['noLabels'] and feat['featureNames']==FEATURES
    cfg={r['parentGameId']:r for r in pre['parents']};fm={r['parentGameId']:r for r in feat['rows']}
    rows=[];excluded=[];covered=set();sources={}
    for s in sel['selected']:
        pid=s['assignment']['parentGameId'];p=cfg[pid];assert p['split']==s['assignment']['split'] and p['family']==s['family']
        row=next(r for r in summary['rows'] if r['parentGameId']==pid);path=SRC/(pid+'.audit.json')
        audit=load(path);sources[str(path)]=sha(path)
        assert audit['selection']==s and audit['row']==row
        if not row['admitted']:
            excluded.append({'parentGameId':pid,'split':p['split'],'family':p['family'],'reason':row.get('failure') or 'incomplete/mismatched endpoint or exact replay','branchReasons':[b.get('reason') for b in audit['branches'] if b['status']!='complete']});continue
        bs=audit['branches'];assert row['verified']==s['index'] and row['exact']==4 and len(bs)==4 and all(b['status']=='complete' and b['exact'] and b['steps'] for b in bs)
        end={b['endpoint'] for b in bs};assert len(end)==1 and next(iter(end)) in ENDS;end=next(iter(end))
        for seed in SEEDS:
            g=next(g for g in d['groups'] if g['parentGameId']==pid and g['seed']==seed)
            assert g['split']==p['split'] and g['scenarioId']==p['scenarioId'] and len(g['alternatives'])==2 and g['decisionId']=='attack-staging-v1-'+str(s['sourceVersion'])
            covered.add(g['id'])
            for a in g['alternatives']:
                b=next(b for b in bs if b['seed']==seed and b['actionId']==a['actionId'])
                action=s['actual'] if a['actionId']==s['actualActionId'] else s['alternative']
                assert b['steps'][0]['actor']==s['actor'] and b['steps'][0]['action']==action and b['outcome']==a['outcome'] and bool(b['outcome']['terminal'])==(end=='terminal')
                assert end=='terminal' or b['opponentWindows']==2
                if pid in fm:assert abs(a['heuristic']-next(x['base'] for x in fm[pid]['alternatives'] if x['actionId']==a['actionId']))<1e-10
        if pid not in fm:
            excluded.append({'parentGameId':pid,'split':p['split'],'family':p['family'],'reason':'pre-label current legal feature preview unavailable'});continue
        f=fm[pid];assert f['sourceVersion']==s['sourceVersion'] and f['sourceMaskSha']==s['maskedObservationSha'] and f['sourcePrefixSha']==s['sourcePrefixSha']
        alternatives=[{**a,'branches':[{**b,'actualDiagnostics':branch_diag(b)} for b in bs if b['actionId']==a['actionId']]} for a in f['alternatives']]
        assert all([b['seed'] for b in a['branches']]==SEEDS for a in alternatives)
        original,alternate=alternatives
        assert original['actionId']==s['actualActionId'] and alternate['actionId']==s['alternativeActionId']
        features=[y-x for x,y in zip(original['features'],alternate['features'])];diff=outcome(alternate,end)-outcome(original,end)
        pairs=[]
        for x,y in zip(original['branches'],alternate['branches']):
            u,v=x['actualDiagnostics'],y['actualDiagnostics'];typ='win' if end=='terminal' else 'vpDiff'
            pairs.append({'seed':x['seed'],'outcomeDelta':v[typ]-u[typ],'vpDelta':v['vpDiff']-u['vpDiff'],
                'resolvedDelta':v['matchedResolved']-u['matchedResolved'],'declarationDelta':v['matchedAttackDeclarations']-u['matchedAttackDeclarations'],
                'successfulChargeDisplacementDelta':int(v['successfulMatchedChargeDisplacement'])-int(u['successfulMatchedChargeDisplacement']),
                'assignedObjectiveMetDelta':int(bool(v['assignedObjectiveMet']))-int(bool(u['assignedObjectiveMet'])),
                'unitAliveDelta':int(v['unitAlive'])-int(u['unitAlive']),'actual':u,'alternate':v})
        rows.append({**f,'endpoint':end,'alternatives':alternatives,'featureContrast':features,'meanOutcomeDelta':diff,'informative':diff!=0,'pairs':pairs})
    assert len(covered)==summary['groups']
    return pre,rows,excluded,sources,summary
def coverage(rows):
    output={}
    for split in ['train','validation']:
        output[split]={}
        for family in FAMILIES:
            q=[r for r in rows if r['split']==split and r['family']==family]
            indices=[0,1] if family=='attack-staging' else [3,4]
            contrast=lambda r:any(abs(r['featureContrast'][i])>1e-12 for i in indices)
            output[split][family]={'admitted':len(q),'informativeParents':sum(r['informative'] for r in q),'scenarios':len({r['scenarioId'] for r in q}),'allContrastParents':sum(contrast(r) for r in q),
             'informativeContrastParents':sum(r['informative'] and contrast(r) for r in q)}
    return output
def control_metrics(rows):
    res={}
    for control in ['recordedLegacy','generationOnlyPair','generationOnlyActual','frozenV4']:
        out=[]
        for r in rows:
            a=choose(r,control)
            if a is None:continue
            val=outcome(a,r['endpoint']);labels=[outcome(x,r['endpoint']) for x in r['alternatives']]
            out.append({'parentGameId':r['parentGameId'],'endpoint':r['endpoint'],'actionId':a['actionId'],'regret':max(labels)-val,'value':val,'informative':r['informative'],'optimal':val==max(labels)})
        res[control]={'matched':len(out),'unmatched':len(rows)-len(out),'informativeAccuracy':avg([int(x['optimal']) for x in out if x['informative']]),
          **{e:{'parentCount':sum(x['endpoint']==e for x in out),'regret':avg([x['regret'] for x in out if x['endpoint']==e]),'meanValue':avg([x['value'] for x in out if x['endpoint']==e])} for e in ENDS},'rows':out}
    return res
def outcome_summary(rows):
    pairs=[p for r in rows for p in r['pairs']]
    return {'parents':len(rows),'seedPairs':len(pairs),'featureContrastNonzeroParents':sum(any(abs(x)>1e-12 for x in r['featureContrast']) for r in rows),
      'outcomeMeanWorseTieBetter':[sum(sign(r['meanOutcomeDelta'])==s for r in rows) for s in [-1,0,1]],
      'outcomeSeedWorseTieBetter':[sum(sign(p['outcomeDelta'])==s for p in pairs) for s in [-1,0,1]],
      **{m:[sum(sign(p[m])==s for p in pairs) for s in [-1,0,1]] for m in ['declarationDelta','resolvedDelta','successfulChargeDisplacementDelta','assignedObjectiveMetDelta','unitAliveDelta']}}
def run(args):
    pre,rows,excluded,sources,summary=validate_source(SRC/'summary.json',args.summary_sha,args.dataset_sha,args.branch_plan_sha)
    cov=coverage(rows);g=pre['coverageGate']
    enough=all(sum(c['admitted'] for c in fam.values())>=g['minAdmittedEachSplit'] and all(c['informativeParents']>=g['minInformativeDistinctParentsPerFamilyPerSplit'] and c['scenarios']>=g['minDistinctScenariosPerFamilyPerSplit'] and c['informativeContrastParents']>=2 for c in fam.values()) for fam in cov.values())
    if enough:raise ValueError('Unexpected coverage pass contradicts sealed feature-only proof: no fit without separate audit')
    metrics={s:{f:{'controls':control_metrics([r for r in rows if r['split']==s and (f=='all' or r['family']==f)]),'pairedOutcomes':outcome_summary([r for r in rows if r['split']==s and (f=='all' or r['family']==f)])} for f in FAMILIES+['all']} for s in ['train','validation']}
    # Persist only compact branch diagnostics, not raw steps or private fields.
    clean=[{**r,'alternatives':[ {k:v for k,v in a.items() if k!='branches'} for a in r['alternatives']]} for r in rows]
    result={'version':'target-aware-endpoint-outcomes-v1','predeclaredPlanSha':PRE_SHA,'featureDatasetSha':FEAT_SHA,'selectionSha':SEL_SHA,'sourceSummarySha':args.summary_sha,'sourceDatasetSha':args.dataset_sha,'sourceBranchPlanSha':args.branch_plan_sha,'verifiedAuditHashes':sources,'coverage':cov,'excluded':excluded,'fitAllowed':False,'nomination':None,
      'metrics':metrics,'decisions':clean,'noRuntimeChange':True,'noIndependentData':True}
    args.out.mkdir(parents=True,exist_ok=True);save(args.out/'report.json',result);print(json.dumps({k:result[k] for k in ['coverage','excluded','fitAllowed','nomination']}))
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--summary-sha',required=True);ap.add_argument('--dataset-sha',required=True);ap.add_argument('--branch-plan-sha',required=True);ap.add_argument('--out',type=Path,required=True);args=ap.parse_args();run(args)
