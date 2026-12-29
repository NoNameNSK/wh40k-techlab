#!/usr/bin/env python3
"""Predeclared V3 ablation guard and mode selection; training-only."""
from __future__ import annotations
import argparse, importlib.util, json, hashlib
from pathlib import Path
p=Path(__file__).with_name("select-policy.py")
spec=importlib.util.spec_from_file_location("select_policy",p)
base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
parser=argparse.ArgumentParser();parser.add_argument('--directory',type=Path,required=True)
args=parser.parse_args();d=args.directory
result=base.select(d)
report=json.loads((d/'summary.json').read_text())
if report.get('modelFeatureVersion')!='practice-intent-prototype-v3':raise ValueError('V3 ablation required')
records={c['mode']:c for c in result['modes']}
for mode,c in records.items():
    ds=[]
    for g in report['games']:
        if not (g['finished'] and g['replayVerified'] and g['runtimeUnchanged'] and not g['illegal']):continue
        raw=json.loads((d/(g['assignment']['id']+'.json')).read_text())
        seats=g['assignment']['seats']
        for seat,m in seats.items():
            if m==mode:ds.extend(x for x in raw['decisions'] if str(x['seat'])==seat)
    scored=sum(bool(x.get('intentScored')) for x in ds)
    explicit_fallback=sum(bool(x.get('intentFallback')) for x in ds)
    share=scored/len(ds) if ds else 0
    maximum=max([abs(x.get('intentResidual',0) or 0) for x in ds],default=0)
    c.update(intentScored=scored,intentScoredRate=share,intentFallback=explicit_fallback,maxAbsResidual=maximum)
    c['eligible']=c['eligible'] and explicit_fallback==0 and share>=.5 and maximum<=2+1e-9
eligible=sorted([c for c in records.values() if c['eligible']],key=lambda c:(-c['baselinePoints'],-c['baselineVpMargin'],-c['directPoints'],c['p95Ms'],c['mode']!='model'))
result['version']='practice-intent-policy-selection-v1'
result['criterion'].insert(1,'V3 selected actions intent-scored >=50%; zero explicit intent fallback; bound <=2')
result['selectedMode']=eligible[0]['mode'] if eligible else None
result['selectorSha256']=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
raw=(json.dumps(result,sort_keys=True,indent=2)+'\n').encode();target=d/'intent-policy-selection.json'
if target.exists() and target.read_bytes()!=raw:raise ValueError('immutable selection differs')
if not target.exists():
    with target.open('xb') as f:f.write(raw)
print(raw.decode(),end='')
if not eligible:raise SystemExit(2)
