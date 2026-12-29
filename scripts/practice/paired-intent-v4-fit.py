#!/usr/bin/env python3
"""Paired disclosed V4 residual fit. Never reads a closed result or runtime.
Fit each prior separately with the exact same frozen labels and parent split;
nomination requires strict validation gain over corrected legacy heuristic."""
from __future__ import annotations
import argparse, hashlib, json, math
from collections import defaultdict
from pathlib import Path
from train_ranker import canonical, immutable, label
from intent_residual_v4_math import fit_residual, score_residual, FEATURE_NAMES, GRID

def sha(b):return hashlib.sha256(b).hexdigest()
def avg(xs):return math.fsum(xs)/len(xs) if xs else None
VERSIONS={'legacy':'practice-legacy-corrected-intent-v4','role':'practice-role-intent-v4'}
PINNED={'legacy':'cd893b0878e36d12b32a4748c7a4d4f5df738f52dc922cebce4ad3362398b477',
        'role':'801fd5a43ef17804a2db219c33aa24d8ce71760baf1c296b2b0a2fec20a5c314'}

def dataset(path, mode):
    raw=path.read_bytes(); digest=sha(raw)
    if digest!=PINNED[mode] or Path(str(path)+'.sha256').read_text().strip()!=digest:raise ValueError('pinned dataset checksum mismatch')
    d=json.loads(raw); manifest=json.loads((path.parent/'split.json').read_bytes())
    if d['featureVersion']!=VERSIONS[mode] or d['featureNames']!=FEATURE_NAMES or d['closedGroupCount']!=0:
        raise ValueError('feature schema or source split mismatch')
    if manifest['sha256']!=d['splitManifestSha256'] or manifest['parents']!=d['parents']:raise ValueError('split manifest mismatch')
    parents={p['parentGameId']:(p['scenarioId'],p['split']) for p in d['parents']}
    if len(parents)!=18 or len(parents)!=len(d['parents']) or any(x[1] not in ('train','validation') for x in parents.values()):raise ValueError('invalid parent split')
    known=set()
    for g in d['groups']:
        if g['id'] in known or parents.get(g['parentGameId'])!=(g['scenarioId'],g['split']):raise ValueError('duplicate or unassigned source group')
        known.add(g['id'])
        aa=g['alternatives']
        if len(aa)<2 or len({a['actionId'] for a in aa})!=len(aa) or len({a['outcome']['terminal'] for a in aa})!=1:raise ValueError('noncomparable alternatives')
        for a in aa:
            if len(a['features'])!=len(FEATURE_NAMES) or not all(type(x) in (int,float) and math.isfinite(x) and abs(x)<=1+1e-9 for x in a['features']):raise ValueError('invalid intent vector')
            if not all(math.isfinite(x) for x in [a['heuristic'],a['outcome']['vpDiff'],a['outcome']['lossDiff']]):raise ValueError('nonfinite')
            if type(a['outcome']['terminal']) is not bool or a['outcome']['terminal'] and a['outcome'].get('win') not in (0,.5,1):raise ValueError('invalid terminal')
    if len(known)!=150 or d['excluded']:raise ValueError('unexpected source coverage')
    return d,digest

def paired_labels(d):
    return [{k:g[k] for k in ['id','parentGameId','scenarioId','split','seed']}|{'alternatives':[{'actionId':a['actionId'],'outcome':a['outcome']} for a in g['alternatives']]} for g in d['groups']]

def family(action):
    t=action['type']
    if t=='proposeShot':return 'melee' if action.get('mode')=='melee' else 'shooting'
    if t=='rollMeleeAttacks':return 'melee'
    if t=='rollCharge':return 'charge'
    if t in ('moveUnit','reformUnit','placeModel','arriveUnit','positionSelection','scoutMove','finishFallBack','finishProximityMove','rollAdvance','declareFallBack'):return 'movement'
    if t.startswith(('request','pass','skip','decline','finishReaction')):return 'pass'
    if t.startswith(('begin','designateBeacon','assignBurdenGuards','settleTurnMissions','selectTemptingTarget','drawSecondaries')):return 'mission'
    if 'Stratagem' in t or 'reroll' in t.lower():return 'resource'
    return 'other'

def source_metadata(d):
    # All audit paths are pinned from the sealed dataset. They are disclosed
    # comparison artifacts, not independent outcomes.
    cache={}; metadata={}
    for g in d['groups']:
        p=g['provenance']; path=Path(p['sourceAuditPath'])
        if not str(path).startswith(('.practice-artifacts/league-v6/comparisons/','.practice-artifacts/opportunity-v1/','.practice-artifacts/diversity-opportunity-v1/','.practice-artifacts/diversity-movement-opportunity-v1/')):
            raise ValueError('non-disclosed audit path')
        if path not in cache:
            raw=path.read_bytes()
            if sha(raw)!=p['sourceAuditSha256']:raise ValueError('source audit drift')
            cache[path]=json.loads(raw)
        raw=cache[path]
        rec=next((x for x in raw['content']['comparisons'] if any(q['id']==g['id'] for q in x['groups'])),None) if p['source']=='v6' else raw['result']
        if rec is None or rec['sourceVersion']!=p['sourceVersion'] or not any(q['id']==g['id'] for q in rec['groups']):raise ValueError('source sample mismatch')
        metadata[g['id']]={'phase':str(rec['observation']['phase']),'round':str(rec['observation']['round']),
            'family':'+'.join(sorted({family(a['action']) for a in rec['alternatives']})),'source':p['source'],
            'parent':g['parentGameId'],'scenario':g['scenarioId'],'split':g['split']}
    return metadata

def score_rows(groups,model=None):
    return {g['id']:{a['actionId']:(score_residual(a,model) if model else a['heuristic']) for a in g['alternatives']} for g in groups}

def evaluate(groups,scores,legacy_scores):
    all_best=[];informative_best=[];pairs=[];short=[];terminal=[];loss=[];short_out=[];term_out=[];win=defaultdict(int);change=0;regret_delta=[]
    for g in groups:
        aa=g['alternatives'];sc=scores[g['id']];legacy=legacy_scores[g['id']]
        pick=min(aa,key=lambda a:(-sc[a['actionId']],a['actionId']))
        incumbent=min(aa,key=lambda a:(-legacy[a['actionId']],a['actionId']))
        labels=[label(a) for a in aa]; gap=max(labels)-label(pick)
        regret_delta.append(label(incumbent)-label(pick))
        all_best.append(gap==0);change+=pick['actionId']!=incumbent['actionId'];loss.append(pick['outcome']['lossDiff'])
        if len(set(labels))>1:informative_best.append(gap==0)
        if pick['outcome']['terminal']:
            terminal.append(gap);term_out.append(label(pick));win[str(label(pick))]+=1
        else:short.append(gap);short_out.append(label(pick))
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                truth=label(a)-label(b)
                if truth:
                    pred=sc[a['actionId']]-sc[b['actionId']]
                    pairs.append(.5 if pred==0 else float(pred*truth>0))
    return {'groups':len(groups),'distinctParents':len({g['parentGameId'] for g in groups}),
      'informativeGroups':len(informative_best),'informativePairs':len(pairs),'pairwiseAccuracy':avg(pairs),
      'optimalChoiceRate':avg(all_best),'informativeOptimalChoiceRate':avg(informative_best),
      'shortVpRegret':avg(short),'shortGroups':len(short),'shortMeanVpDiff':avg(short_out),
      'terminalRegret':avg(terminal),'terminalGroups':len(terminal),'terminalMeanWinScore':avg(term_out),
      'terminalLabels':dict(sorted(win.items())),'meanLossDiff':avg(loss),'changedVsCorrectedLegacy':change}
def strata(groups,scores,legacy_scores,metadata):
    result={}
    for key in ('parent','scenario','phase','family','source','round'):
        batches=defaultdict(list)
        for g in groups:batches[metadata[g['id']][key]].append(g)
        result[key]={k:evaluate(v,scores,legacy_scores) for k,v in sorted(batches.items())}
    return result

def run(legacy_path,role_path,out):
    sources={'legacy':dataset(legacy_path,'legacy'),'role':dataset(role_path,'role')}
    legacy,_=sources['legacy']; role,_=sources['role']
    if paired_labels(legacy)!=paired_labels(role) or legacy['parents']!=role['parents'] or legacy['splitManifestSha256']!=role['splitManifestSha256']:
        raise ValueError('paired dataset labels/action IDs/parents differ')
    metadata=source_metadata(legacy)
    plans={mode:json.loads((path.parent/'plan.json').read_text()) for mode,path in [('legacy',legacy_path),('role',role_path)]}
    if plans['legacy']['pairedAssessment']!=plans['role']['pairedAssessment']:raise ValueError('different preregistration')
    out.mkdir(parents=True,exist_ok=True)
    plan={'version':'paired-intent-v4-fit-v1','purpose':'disclosed train/validation only, not holdout and not promotion',
        'datasetHashes':{m:h for m,(d,h) in sources.items()},'splitManifestSha256':legacy['splitManifestSha256'],
        'pairedLabelSha256':sha(canonical(paired_labels(legacy))),'sourcePlans':{m:sha((p.parent/'plan.json').read_bytes()) for m,p in [('legacy',legacy_path),('role',role_path)]},
        'scriptSha256':sha(Path(__file__).read_bytes()),'mathSha256':sha(Path(__file__).with_name('intent_residual_v4_math.py').read_bytes()),
        'priorControls':['corrected legacy','role-aware no residual'],'predeclared':plans['legacy']['pairedAssessment'],
        'diagnostics':['parent','scenario','phase','family','source','round'],
        'nomination':['terminal regret <= corrected legacy','short VP regret strictly lower OR equal short regret and strictly higher informative pairwise accuracy than corrected legacy',
          'rank eligible by short VP regret, higher informative pair accuracy, higher informative optimal rate, smaller cap, stronger l2, prefer legacy on final tie']}
    immutable(out/'plan.json',canonical(plan))
    legacy_scores=score_rows(legacy['groups'])
    controls={}; grid=[]; scores_by_id={}
    for mode,(d,h) in sources.items():
        train=[g for g in d['groups'] if g['split']=='train']; val=[g for g in d['groups'] if g['split']=='validation']
        if not train or not val:raise ValueError('missing train/validation')
        base_scores=score_rows(d['groups'])
        controls[mode]={'train':evaluate(train,base_scores,legacy_scores),'validation':evaluate(val,base_scores,legacy_scores),
                        'validationStrata':strata(val,base_scores,legacy_scores,metadata)}
        for cap,l2 in GRID:
            m=fit_residual(train,cap,l2,mode)
            m['rulesVersion']=d['rulesVersion'];m['datasetSha256']=h;m['splitManifestSha256']=d['splitManifestSha256']
            sc=score_rows(d['groups'],m)
            met={'train':evaluate(train,sc,legacy_scores),'validation':evaluate(val,sc,legacy_scores)}
            m['metrics']=met
            first=val[0]
            m['parity']=[{'actionId':a['actionId'],'features':a['features'],'heuristic':a['heuristic'],'score':sc[first['id']][a['actionId']]} for a in first['alternatives']]
            assert all(abs(sc[g['id']][a['actionId']]-a['heuristic'])<=cap+1e-9 for g in d['groups'] for a in g['alternatives'])
            name=f'{mode}-cap-{cap}-l2-{l2}.json';raw=canonical(m);immutable(out/name,raw)
            entry={'mode':mode,'artifact':name,'sha256':sha(raw),'cap':cap,'l2':l2,'metrics':met}
            grid.append(entry);scores_by_id[name]=sc
    base=controls['legacy']['validation']
    def passes(row):
        m=row['metrics']['validation']
        return (m['terminalRegret'] is not None and base['terminalRegret'] is not None and m['terminalRegret']<=base['terminalRegret'] and
                m['shortVpRegret'] is not None and base['shortVpRegret'] is not None and
                (m['shortVpRegret']<base['shortVpRegret'] or m['shortVpRegret']==base['shortVpRegret'] and
                 (m['pairwiseAccuracy'] or 0)>(base['pairwiseAccuracy'] or 0)))
    eligible=[r for r in grid if passes(r)]
    eligible.sort(key=lambda r:(r['metrics']['validation']['shortVpRegret'],-(r['metrics']['validation']['pairwiseAccuracy'] or 0),
        -(r['metrics']['validation']['informativeOptimalChoiceRate'] or 0),r['cap'],-r['l2'],r['mode']!='legacy'))
    best=eligible[0] if eligible else None
    chosen=None
    if best:
        d,_=sources[best['mode']]; rows=d['groups']; sc=scores_by_id[best['artifact']]
        chosen={**best,'validationStrata':strata([g for g in rows if g['split']=='validation'],sc,legacy_scores,metadata),
                'trainStrata':strata([g for g in rows if g['split']=='train'],sc,legacy_scores,metadata)}
        parity={'version':'practice-v4-paired-parity-v1','artifact':best['artifact'],'modelSha256':best['sha256'],'datasetSha256':sources[best['mode']][1],
            'mode':best['mode'],'featureVersion':d['featureVersion'],'featureNames':FEATURE_NAMES,'rows':[
              {'groupId':g['id'],'actionId':a['actionId'],'features':a['features'],'heuristic':a['heuristic'],'score':sc[g['id']][a['actionId']]}
              for g in rows for a in g['alternatives']]}
        pr=canonical(parity);immutable(out/'all-row-parity.json',pr);chosen['allRowParitySha256']=sha(pr)
    report={'version':'paired-intent-v4-fit-result','planSha256':sha(canonical(plan)),
      'dataCoverage':{'parents':len(legacy['parents']),'groups':len(legacy['groups']),'labelIdentical':True},
      'controls':controls,'grid':grid,'eligibleCount':len(eligible),'nomination':chosen,'activePolicyChanged':False,'noClosedData':True}
    immutable(out/'report.json',canonical(report))
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--legacy',type=Path,required=True);p.add_argument('--role',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();r=run(a.legacy,a.role,a.out);print(json.dumps({'eligibleCount':r['eligibleCount'],'nomination':r['nomination'] and {k:r['nomination'][k] for k in ('mode','artifact','sha256','metrics','allRowParitySha256')},'controls':{k:v['validation'] for k,v in r['controls'].items()}},indent=2))
