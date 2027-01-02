#!/usr/bin/env python3
"""Second disclosed-only paired V4 fit; frozen old model assessed on same
combined validation, and new refit replaces it only under preregistered gain.
Never overwrites old fit artifacts or reads a closed/pilot outcome."""
from __future__ import annotations
import argparse, hashlib, importlib.util, itertools, json, math
from collections import defaultdict
from pathlib import Path
from train_ranker import canonical, immutable, label
from intent_residual_v4_math import fit_residual,score_residual,FEATURE_NAMES,GRID

BASE=Path('.practice-artifacts')
PRE=BASE/'paired-intent-v4-onpolicy-predeclared'/'plan.json'
PRE_SHA='b9372a57968f7f06c37e99ce8617c964b95c8d956ddb0ab941837d8bb7164319'
MODES=('legacy','role')
def sha(b):return hashlib.sha256(b).hexdigest()
def load(p):return json.loads(p.read_bytes())
def check_sha(path,expected):
    if sha(path.read_bytes())!=expected:raise ValueError('checksum mismatch '+str(path))
def old_helpers():
    path=Path(__file__).with_name('paired-intent-v4-fit.py')
    oldplan=load(BASE/'paired-intent-v4-fit'/'plan.json')
    check_sha(path,oldplan['scriptSha256'])
    spec=importlib.util.spec_from_file_location('paired_v4_frozen',path);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod
OLD=old_helpers()
def dataset(path,mode,pre):
    raw=path.read_bytes();h=sha(raw)
    if Path(str(path)+'.sha256').read_text().strip()!=h:raise ValueError('dataset sidecar mismatch')
    d=json.loads(raw);summary=load(path.parent/'summary.json');manifest=load(path.parent/'split.json')
    if d['featureVersion']!=OLD.VERSIONS[mode] or d['featureNames']!=FEATURE_NAMES or d['closedGroupCount']!=0 or summary['datasetSha256']!=h:
        raise ValueError('feature/source mismatch')
    if d['splitManifestSha256']!=pre['combinedSplitManifestSha256'] or manifest['sha256']!=d['splitManifestSha256'] or manifest['parents']!=d['parents']:
        raise ValueError('combined split differs from predeclared')
    if not summary['oldFeatureParity']['exact'] or summary['oldFeatureParity']['uniquePreviews']!=190:raise ValueError('old feature semantics not parity-verified')
    parents={p['parentGameId']:(p['scenarioId'],p['split']) for p in d['parents']}
    if len(parents)!=24 or len(parents)!=len(d['parents']) or any(x[1] not in ('train','validation') for x in parents.values()):raise ValueError('invalid parent split')
    old_path=Path(pre['frozen']['legacyDataset' if mode=='legacy' else 'roleDataset'])
    check_sha(old_path,pre['frozen']['legacyDatasetSha256' if mode=='legacy' else 'roleDatasetSha256'])
    old=load(old_path);old_map={g['id']:g for g in old['groups']};known=set()
    new_count=0
    for g in d['groups']:
        if g['id'] in known or parents.get(g['parentGameId'])!=(g['scenarioId'],g['split']):raise ValueError('duplicate or unassigned group')
        known.add(g['id'])
        if g['id'] in old_map:
            if g!=old_map[g['id']]:raise ValueError('frozen old row altered')
        else:
            if g['provenance']['source']!='role-onpolicy-opportunity-v1':raise ValueError('unexpected additional data')
            new_count+=1
        aa=g['alternatives']
        if len(aa)<2 or len({a['actionId'] for a in aa})!=len(aa) or len({a['outcome']['terminal'] for a in aa})!=1:raise ValueError('noncomparable alternatives')
        for a in aa:
            if len(a['features'])!=len(FEATURE_NAMES) or not all(type(x) in (int,float) and math.isfinite(x) and abs(x)<=1+1e-9 for x in a['features']):raise ValueError('invalid vector')
            if not all(math.isfinite(x) for x in [a['heuristic'],a['outcome']['vpDiff'],a['outcome']['lossDiff']]):raise ValueError('nonfinite')
            if type(a['outcome']['terminal']) is not bool or a['outcome']['terminal'] and a['outcome'].get('win') not in (0,.5,1):raise ValueError('invalid terminal')
    if not old_map.keys()<=known or summary['newGroups']!=new_count:raise ValueError('source coverage differs')
    return d,h,set(old_map)
def metadata(d,old_ids):
    old={'groups':[g for g in d['groups'] if g['id'] in old_ids]}
    result=OLD.source_metadata(old);cache={}
    for g in d['groups']:
        if g['id'] in old_ids:continue
        p=g['provenance'];path=Path(p['sourceAuditPath'])
        if not str(path).startswith('.practice-artifacts/role-onpolicy-opportunity-v1/'):raise ValueError('unexpected new audit path')
        if path not in cache:
            raw=path.read_bytes()
            if sha(raw)!=p['sourceAuditSha256']:raise ValueError('new audit SHA drift')
            cache[path]=json.loads(raw)
        rec=cache[path]['result']
        if rec['sourceVersion']!=p['sourceVersion'] or not any(q['id']==g['id'] for q in rec['groups']):raise ValueError('new sample mismatch')
        result[g['id']]={'phase':str(rec['observation']['phase']),'round':str(rec['observation']['round']),
            'family':'+'.join(sorted({OLD.family(a['action']) for a in rec['alternatives']})),'source':p['source'],
            'parent':g['parentGameId'],'scenario':g['scenarioId'],'split':g['split']}
    return result
def metrics(groups,scores,incumbent,old_ids):
    return {'all':OLD.evaluate(groups,scores,incumbent),'historical':OLD.evaluate([g for g in groups if g['id'] in old_ids],scores,incumbent),
        'newOnpolicy':OLD.evaluate([g for g in groups if g['id'] not in old_ids],scores,incumbent)}
def better(row,base):
    return (row['terminalRegret'] is not None and base['terminalRegret'] is not None and row['terminalRegret']<=base['terminalRegret'] and
      row['shortVpRegret'] is not None and base['shortVpRegret'] is not None and
      (row['shortVpRegret']<base['shortVpRegret'] or row['shortVpRegret']==base['shortVpRegret'] and (row['pairwiseAccuracy'] or 0)>(base['pairwiseAccuracy'] or 0)))
def run(legacy_path,role_path,out):
    check_sha(PRE,PRE_SHA);pre=load(PRE)
    sources={'legacy':dataset(legacy_path,'legacy',pre),'role':dataset(role_path,'role',pre)}
    legacy,_,old_ids=sources['legacy'];role,_,old_role=sources['role']
    if OLD.paired_labels(legacy)!=OLD.paired_labels(role) or legacy['parents']!=role['parents'] or old_ids!=old_role:raise ValueError('paired labels/partitions differ')
    meta=metadata(legacy,old_ids)
    old_model_path=Path(pre['frozen']['nominatedModel']);check_sha(old_model_path,pre['frozen']['nominatedModelSha256']);old_model=load(old_model_path)
    if old_model['featureVersion']!=legacy['featureVersion'] or old_model['datasetSha256']!=pre['frozen']['legacyDatasetSha256'] or old_model['roleAllocation']!='legacy':
        raise ValueError('frozen model lineage mismatch')
    new_info={}
    for split in ('train','validation'):
        gs=[g for g in legacy['groups'] if g['split']==split and g['id'] not in old_ids]
        new_info[split]={'groups':len(gs),'informative':sum(len(set(label(a) for a in g['alternatives']))>1 for g in gs),
                        'parents':len({g['parentGameId'] for g in gs}),
                        'informativePairs':sum(label(a)!=label(b) for g in gs for a,b in itertools.combinations(g['alternatives'],2))}
    refit_allowed=all(q['informative']>0 for q in new_info.values())
    plan={'version':'paired-intent-v4-onpolicy-fit-v1','predeclaredPlanSha256':PRE_SHA,'purpose':'disclosed combined development only, no independent admission',
      'datasetHashes':{m:h for m,(d,h,ids) in sources.items()},'splitManifestSha256':legacy['splitManifestSha256'],'pairedLabelSha256':sha(canonical(OLD.paired_labels(legacy))),
      'frozenModelSha256':pre['frozen']['nominatedModelSha256'],'scriptSha256':sha(Path(__file__).read_bytes()),'mathSha256':sha(Path(__file__).with_name('intent_residual_v4_math.py').read_bytes()),
      'frozenHelperSha256':sha(Path(__file__).with_name('paired-intent-v4-fit.py').read_bytes()),'refitAllowed':refit_allowed,'newDataCoverage':new_info,
      'predeclaredSelection':pre['selection'],'grid':[{'cap':c,'l2':l} for c,l in GRID]}
    out.mkdir(parents=True,exist_ok=True);immutable(out/'plan.json',canonical(plan))
    incumbent=OLD.score_rows(legacy['groups']);controls={};scores={}
    for mode,(d,h,ids) in sources.items():
        sc=OLD.score_rows(d['groups']);scores[mode+'-prior']=sc
        controls[mode]={'train':metrics([g for g in d['groups'] if g['split']=='train'],sc,incumbent,old_ids),
                        'validation':metrics([g for g in d['groups'] if g['split']=='validation'],sc,incumbent,old_ids)}
    frozen_scores=OLD.score_rows(legacy['groups'],old_model);scores['frozen']=frozen_scores
    frozen_entry={'mode':'legacy','artifact':'frozen-legacy-cap-2.0-l2-0.01.json','sha256':pre['frozen']['nominatedModelSha256'],
      'cap':old_model['cap'],'l2':old_model['l2'],'kind':'frozen-old-training-dataset',
      'metrics':{split:metrics([g for g in legacy['groups'] if g['split']==split],frozen_scores,incumbent,old_ids) for split in ('train','validation')}}
    immutable(out/frozen_entry['artifact'],old_model_path.read_bytes())
    grid=[]
    if refit_allowed:
        for mode,(d,h,ids) in sources.items():
            train=[g for g in d['groups'] if g['split']=='train'];val=[g for g in d['groups'] if g['split']=='validation']
            for cap,l2 in GRID:
                m=fit_residual(train,cap,l2,mode);m['rulesVersion']=d['rulesVersion'];m['datasetSha256']=h;m['splitManifestSha256']=d['splitManifestSha256']
                sc=OLD.score_rows(d['groups'],m)
                # Preserve exact established V4 model artifact schema:
                # model.metrics train/validation each *aggregate* same keys as original.
                met={split:metrics([g for g in d['groups'] if g['split']==split],sc,incumbent,old_ids) for split in ('train','validation')}
                m['metrics']={split:met[split]['all'] for split in ('train','validation')}
                first=val[0];m['parity']=[{'actionId':a['actionId'],'features':a['features'],'heuristic':a['heuristic'],'score':sc[first['id']][a['actionId']]} for a in first['alternatives']]
                assert all(abs(sc[g['id']][a['actionId']]-a['heuristic'])<=cap+1e-9 for g in d['groups'] for a in g['alternatives'])
                name=f'{mode}-cap-{cap}-l2-{l2}.json';raw=canonical(m);immutable(out/name,raw);scores[name]=sc
                grid.append({'mode':mode,'artifact':name,'sha256':sha(raw),'cap':cap,'l2':l2,'kind':'combined-refit','metrics':met})
    base=controls['legacy']['validation']['all'];frozen_val=frozen_entry['metrics']['validation']['all']
    frozen_eligible=better(frozen_val,base)
    eligible=[r for r in grid if better(r['metrics']['validation']['all'],base) and (not frozen_eligible or better(r['metrics']['validation']['all'],frozen_val))]
    eligible.sort(key=lambda r:(r['metrics']['validation']['all']['shortVpRegret'],-(r['metrics']['validation']['all']['pairwiseAccuracy'] or 0),
        -(r['metrics']['validation']['all']['informativeOptimalChoiceRate'] or 0),r['cap'],-r['l2'],r['mode']!='legacy'))
    chosen=eligible[0] if eligible else frozen_entry if frozen_eligible else None
    if chosen:
        mode=chosen['mode'];d,h,_=sources[mode];sc=frozen_scores if chosen is frozen_entry else scores[chosen['artifact']]
        val=[g for g in d['groups'] if g['split']=='validation'];train=[g for g in d['groups'] if g['split']=='train']
        chosen={**chosen,'validationStrata':OLD.strata(val,sc,incumbent,meta),'trainStrata':OLD.strata(train,sc,incumbent,meta)}
        parity={'version':'practice-v4-paired-parity-v1','artifact':chosen['artifact'],'modelSha256':chosen['sha256'],'datasetSha256':h,
                'trainingDatasetSha256':old_model['datasetSha256'] if chosen['kind'].startswith('frozen') else h,
                'mode':mode,'featureVersion':d['featureVersion'],'featureNames':FEATURE_NAMES,
                'rows':[{'groupId':g['id'],'actionId':a['actionId'],'features':a['features'],'heuristic':a['heuristic'],'score':sc[g['id']][a['actionId']]} for g in d['groups'] for a in g['alternatives']]}
        raw=canonical(parity);immutable(out/'all-row-parity.json',raw);chosen['allRowParitySha256']=sha(raw)
    report={'version':'paired-intent-v4-onpolicy-fit-result','planSha256':sha(canonical(plan)),'refitAllowed':refit_allowed,'newDataCoverage':new_info,
      'dataCoverage':{'parents':len(legacy['parents']),'groups':len(legacy['groups']),'labelIdentical':True},
      'controls':controls,'frozenModel':frozen_entry,'frozenEligibleAgainstLegacy':frozen_eligible,'grid':grid,
      'eligibleRefitCount':len(eligible),'nomination':chosen,'activePolicyChanged':False,'noClosedData':True}
    immutable(out/'report.json',canonical(report))
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--legacy',type=Path,required=True);p.add_argument('--role',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();r=run(a.legacy,a.role,a.out)
    print(json.dumps({'newDataCoverage':r['newDataCoverage'],'frozenEligible':r['frozenEligibleAgainstLegacy'],'eligibleRefitCount':r['eligibleRefitCount'],
        'nomination':r['nomination'] and {k:r['nomination'][k] for k in ['mode','kind','artifact','sha256','metrics','allRowParitySha256']},
        'legacy':r['controls']['legacy']['validation'],'frozen':r['frozenModel']['metrics']['validation']},indent=2))
