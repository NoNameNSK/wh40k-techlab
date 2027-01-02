#!/usr/bin/env python3
"""Offline disclosed V2 residual-ranking experiment, no runtime or admission changes."""
from __future__ import annotations
import argparse, hashlib, json, math
from pathlib import Path
from train_ranker import load_dataset, canonical, immutable, label, normalize, FEATURES, FEATURE_VERSION

def sha(raw): return hashlib.sha256(raw).hexdigest()
def avg(xs): return math.fsum(xs)/len(xs) if xs else None
GRID=[.25,.5,1.]
EPOCHS=100
LR=.15
L2=.10

def residual_score(a, model):
    x=normalize(a["features"],model["mean"],model["scale"])
    return a["heuristic"]+model["cap"]*math.tanh(math.fsum(v*w for v,w in zip(x,model["weights"])))

def evaluate(groups, model=None):
    groups_hit=[]; informative_hit=[]; accuracy=[]; short=[]; terminal=[]; changed=0
    for g in groups:
        aa=g["alternatives"]
        baseline=sorted(aa,key=lambda a:(-a["heuristic"],a["actionId"]))[0]
        scores={a["actionId"]:(residual_score(a,model) if model else a["heuristic"]) for a in aa}
        best=sorted(aa,key=lambda a:(-scores[a["actionId"]],a["actionId"]))[0]
        labels=[label(a) for a in aa]; target=max(labels); gap=target-label(best)
        groups_hit.append(gap==0)
        changed+=best["actionId"]!=baseline["actionId"]
        (terminal if best["outcome"]["terminal"] else short).append(gap)
        if len(set(labels))>1:informative_hit.append(gap==0)
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                truth=label(a)-label(b)
                if not truth:continue
                pred=scores[a["actionId"]]-scores[b["actionId"]]
                accuracy.append(.5 if pred==0 else float(pred*truth>0))
    return {"groups":len(groups),"informativeGroups":len(informative_hit),"informativePairs":len(accuracy),
        "pairwiseAccuracy":avg(accuracy),"optimalChoiceRate":avg(groups_hit),"informativeOptimalChoiceRate":avg(informative_hit),
        "shortVpRegret":avg(short),"terminalRegret":avg(terminal),"choicesChangedVsHeuristic":changed}

def fit(groups, cap):
    rows=[a["features"] for g in groups for a in g["alternatives"]]
    mean=[avg([r[i] for r in rows]) for i in range(len(FEATURES))]
    scale=[max(1e-6,math.sqrt(avg([(r[i]-mean[i])**2 for r in rows]))) for i in range(len(FEATURES))]
    pairs=[]; informative=0
    for g in groups:
        local=[]
        aa=g["alternatives"]
        for i,a in enumerate(aa):
            for b in aa[i+1:]:
                if label(a)==label(b):continue
                win,loss=(a,b) if label(a)>label(b) else (b,a)
                local.append((normalize(win["features"],mean,scale),normalize(loss["features"],mean,scale),win["heuristic"]-loss["heuristic"]))
        if local:
            informative+=1
            pairs.extend((x,y,prior,1/len(local)) for x,y,prior in local)
    if not pairs:raise ValueError("no informative training pairs")
    w=[0.]*len(mean)
    for epoch in range(EPOCHS):
        grad=[0.]*len(w)
        for x,y,prior,pairw in pairs:
            tx,ty=math.tanh(math.fsum(a*b for a,b in zip(x,w))),math.tanh(math.fsum(a*b for a,b in zip(y,w)))
            margin=prior+cap*(tx-ty)
            p=1./(1+math.exp(max(-60.,min(60.,margin))))
            for j in range(len(w)):
                grad[j]-=pairw*p*cap*((1-tx*tx)*x[j]-(1-ty*ty)*y[j])
        step=LR/math.sqrt(1+epoch/25)
        w=[a-step*(g/informative+L2*a) for a,g in zip(w,grad)]
    return {"version":"practice-offline-residual-v1","featureVersion":FEATURE_VERSION,"featureNames":FEATURES,
            "cap":cap,"mean":mean,"scale":scale,"weights":w,"epochs":EPOCHS,"learningRate":LR,"l2":L2,"trainingPairs":len(pairs)}

def run(dataset,out,rules):
    # Plan written before fitting; source is explicitly disclosed V7 only.
    data,digest=load_dataset(dataset,rules)
    if data["closedGroupCount"]!=0 or any(g["split"] not in ("train","validation") for g in data["groups"]):
        raise ValueError("closed labels not allowed")
    train=[g for g in data["groups"] if g["split"]=="train"]
    val=[g for g in data["groups"] if g["split"]=="validation"]
    if len(train)!=64 or len(val)!=48:raise ValueError("expected the frozen V7 augmented split")
    out.mkdir(parents=True,exist_ok=True)
    plan={"version":"practice-residual-offline-plan-v1","purpose":"training-only ablation; no runtime admission",
          "datasetSha256":digest,"selectorSha256":sha(Path(__file__).read_bytes()),"gridCaps":GRID,"epochs":EPOCHS,"lr":LR,"l2":L2,
          "prior":"unscaled fixed original heuristic; residual cap*tanh(w*x), train-only normalization",
          "selection":["terminal regret no worse than baseline","minimum short VP regret","higher informative pair accuracy","smaller cap",
              "strict gain relative to baseline required before nomination"]}
    raw=canonical(plan);immutable(out/"plan.json",raw)
    base=evaluate(val);results=[]
    for cap in GRID:
        model=fit(train,cap);model["datasetSha256"]=digest;model["rulesVersion"]=rules;model["splitManifestSha256"]=data["splitManifestSha256"]
        metric=evaluate(val,model);model["metrics"]={"train":evaluate(train,model),"validation":metric}
        assert all(abs(residual_score(a,model)-a["heuristic"])<=cap+1e-9 for g in train+val for a in g["alternatives"])
        path=out/f"residual-cap-{str(cap).replace('.','p')}.json"; model_raw=canonical(model);immutable(path,model_raw)
        results.append({"cap":cap,"artifact":path.name,"sha256":sha(model_raw),"metrics":model["metrics"]})
    eligible=[r for r in results if r["metrics"]["validation"]["terminalRegret"]<=base["terminalRegret"]]
    ordered=sorted(eligible,key=lambda r:(r["metrics"]["validation"]["shortVpRegret"],-r["metrics"]["validation"]["pairwiseAccuracy"],r["cap"]))
    best=ordered[0] if ordered else None
    gain=bool(best and (best["metrics"]["validation"]["shortVpRegret"]<base["shortVpRegret"] or
          (best["metrics"]["validation"]["shortVpRegret"]==base["shortVpRegret"] and best["metrics"]["validation"]["pairwiseAccuracy"]>base["pairwiseAccuracy"])))
    report={"version":"practice-residual-offline-result-v1","planSha256":sha(raw),"baseline":base,"models":results,
        "selected":best["artifact"] if gain else None,"strictValidationGain":gain,"runtimeChanged":False,"activeModelChanged":False,
        "limitation":"same exposed validation parents; no human or independent full-game evidence; model format intentionally not loadable by active runtime"}
    immutable(out/"report.json",canonical(report))
    return report

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--dataset",type=Path,required=True);p.add_argument("--out",type=Path,required=True);p.add_argument("--rules-version",required=True)
    a=p.parse_args();print(json.dumps(run(a.dataset,a.out,a.rules_version),indent=2))
