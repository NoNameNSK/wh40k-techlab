"""Group-level metrics; tied labels do not inflate informative quality."""
from __future__ import annotations
import math
from train_ranker import label
def metrics(groups,score_fn=None):
    h=[];ih=[];pairs=[];short=[];term=[];change=0;loss=[]
    for g in groups:
        aa=g['alternatives']; base=sorted(aa,key=lambda a:(-a['heuristic'],a['actionId']))[0]
        sc={a['actionId']:(score_fn(a) if score_fn else a['heuristic']) for a in aa}
        pick=sorted(aa,key=lambda a:(-sc[a['actionId']],a['actionId']))[0]
        labels=[label(a) for a in aa]; gap=max(labels)-label(pick)
        h.append(gap==0);change+=pick['actionId']!=base['actionId'];loss.append(pick['outcome']['lossDiff'])
        if len(set(labels))>1:ih.append(gap==0)
        (term if pick['outcome']['terminal'] else short).append(gap)
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                truth=label(a)-label(b)
                if truth:
                    diff=sc[a['actionId']]-sc[b['actionId']]
                    pairs.append(.5 if diff==0 else float(diff*truth>0))
    avg=lambda a:math.fsum(a)/len(a) if a else None
    return {'groups':len(groups),'distinctParents':len({g['parentGameId'] for g in groups}),'informativeGroups':len(ih),'informativePairs':len(pairs),
        'pairwiseAccuracy':avg(pairs),'optimalChoiceRate':avg(h),'informativeOptimalChoiceRate':avg(ih),
        'shortVpRegret':avg(short),'terminalRegret':avg(term),'meanLossDiff':avg(loss),'changedVsBaseline':change}
