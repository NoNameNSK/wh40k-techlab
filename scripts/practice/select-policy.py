#!/usr/bin/env python3
"""Select model or bounded search from the predeclared, disclosed ablation only."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path

def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()

def load(path: Path):
    raw = path.read_bytes()
    return json.loads(raw), sha(raw)

def select(directory: Path) -> dict:
    plan, plan_hash = load(directory / "plan.json")
    report, report_hash = load(directory / "summary.json")
    if plan["type"] != "practice-equal-budget-training-ablation-v2" or report["planHash"] != plan_hash:
        raise ValueError("wrong or changed ablation plan")
    if not report["ablationOnly"] or report["admission"] or plan["modelSha"] != report["modelSha"]:
        raise ValueError("not a disclosed single-model ablation")
    budget = plan["policyBudget"]
    if budget["budgetMs"] != 3000 or budget["maxSimulations"] != 256 or budget != report["policyBudget"]:
        raise ValueError("different budget")
    assignments = {a["id"]: a for a in plan["assignments"]}
    if len(assignments) != 6 or len(report["games"]) != 6 or report["attempted"] != 6:
        raise ValueError("incomplete six-game ablation")
    seen = set()
    rows = []
    for row in report["games"]:
        assignment = row["assignment"]
        aid = assignment["id"]
        if aid in seen or assignment != assignments.get(aid):
            raise ValueError("inconsistent assignment")
        seen.add(aid)
        if not all(row.get(k) for k in ("finished", "replayVerified", "runtimeUnchanged")) or row["illegal"]:
            rows.append((row, None))
            continue
        raw, artifact_hash = load(directory / (aid + ".json"))
        if artifact_hash != row["artifactSha"] or any(raw["summary"].get(key) != value for key, value in row.items() if key not in ("file", "artifactSha")):
            raise ValueError("game artifact integrity mismatch")
        if not row["exactReplay"]["ok"] or row["exactReplay"]["steps"] != row["tapeSteps"]:
            raise ValueError("exact replay proof inconsistent")
        rows.append((row, raw["decisions"]))
    other = {"1": "2", "2": "1"}
    choices = []
    for mode in ("model", "model-search"):
        decisions = []
        outcomes = {"baseline": [], "other": []}
        valid = True
        for row, trace in rows:
            seats = row["assignment"]["seats"]
            seat = next((s for s in seats if seats[s] == mode), None)
            if seat is None:
                continue
            if trace is None:
                valid = False
                continue
            decisions.extend(d for d in trace if str(d["seat"]) == seat)
            rival = other[seat]
            margin = row["scoreboard"][seat]["total"] - row["scoreboard"][rival]["total"]
            outcomes["baseline" if seats[rival] == "baseline" else "other"].append(margin)
        ms = sorted(d["elapsedMs"] for d in decisions)
        p95 = ms[math.ceil(.95 * len(ms))-1] if ms else None
        fallback = sum(d["fallback"] for d in decisions) / len(decisions) if decisions else None
        breaches = sum(d["elapsedMs"] > 3000 or d["simulations"] > 256 for d in decisions)
        valid = valid and all(len(v)==2 for v in outcomes.values()) and p95 is not None and p95 <= 2700 and fallback <= .25 and breaches == 0
        points = lambda margins: sum(1 if m > 0 else .5 if m == 0 else 0 for m in margins)
        choices.append({"mode":mode, "eligible":valid, "baselinePoints":points(outcomes["baseline"]),
            "baselineMargins":outcomes["baseline"], "baselineVpMargin":sum(outcomes["baseline"]),
            "directPoints":points(outcomes["other"]), "directMargins":outcomes["other"],
            "decisionCount":len(decisions), "p95Ms":p95, "fallbackRate":fallback, "budgetBreaches":breaches})
    eligible = [c for c in choices if c["eligible"]]
    picked = sorted(eligible,key=lambda c:(-c["baselinePoints"],-c["baselineVpMargin"],-c["directPoints"],c["p95Ms"],c["mode"]!="model"))
    return {"version":"practice-policy-selection-v1","purpose":"training-only; never admission",
        "planSha256":plan_hash,"reportSha256":report_hash,"modelSha256":plan["modelSha"],
        "criterion":["all four verified participations, zero illegal, p95 <=2700ms, fallback <=.25, zero hard breaches",
            "points vs baseline","sum VP margin vs baseline","direct points","lower p95","plain model"],
        "modes":choices,"selectedMode":picked[0]["mode"] if picked else None,"activeModelChanged":False}

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory",type=Path,required=True)
    args=parser.parse_args()
    result=select(args.directory)
    content=(json.dumps(result,sort_keys=True,indent=2)+"\n").encode()
    out=args.directory/"policy-selection.json"
    if out.exists() and out.read_bytes()!=content:
        raise SystemExit("immutable selection differs")
    if not out.exists():
        with out.open("xb") as file:file.write(content)
    print(content.decode(),end="")
    if result["selectedMode"] is None:raise SystemExit(2)
