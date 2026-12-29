#!/usr/bin/env python3
"""Predeclare and execute a small train/validation-only L2 comparison.

Never opens evaluation/closed data; never edits the incumbent pointer. The
selection plan is written before the assembled dataset exists. A nominated
hypothesis is not a promoted/verified opponent.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

from train_ranker import canonical, immutable, load_dataset, FEATURE_VERSION

GRID = [
    {"id": "l2-default", "artifact": "candidate.json", "epochs": 100, "learningRate": .15, "l2": .01},
    {"id": "l2-strong", "artifact": "candidate-l2-0p10.json", "epochs": 100, "learningRate": .15, "l2": .10},
    {"id": "l2-weak", "artifact": "candidate-l2-0p001.json", "epochs": 100, "learningRate": .15, "l2": .001},
]
RULE = [
    "minimum validation shortVpRegret",
    "higher validation pairwiseAccuracy",
    "strongest L2",
    "lexical candidate ID only as deterministic final tie break",
]


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def selection_plan(directory: Path, trainer: Path) -> dict:
    league = json.loads((directory / "plan.json").read_text())
    return {
        "version": "practice-ranker-selection-v1",
        "leagueFingerprint": league["fingerprint"],
        "rulesVersion": league["rulesVersion"],
        "featureVersion": FEATURE_VERSION,
        "trainerSha256": digest(trainer.read_bytes()),
        "selectorSha256": digest(Path(__file__).read_bytes()),
        "assignedParentCount": len(league["assignments"]),
        "grid": GRID,
        "criterion": RULE,
        "promotion": False,
        "closedData": "not used",
    }


def run(directory: Path, plan_only: bool) -> dict:
    trainer = Path(__file__).with_name("train_ranker.py")
    proposed = selection_plan(directory, trainer)
    plan_file = directory / "ranker-selection-plan.json"
    plan_sha_file = directory / "ranker-selection-plan.json.sha256"
    if plan_only:
        if (directory / "examples.json").exists():
            raise ValueError("cannot predeclare selection after assembled data exists")
        raw = canonical(proposed)
        immutable(plan_file, raw)
        immutable(plan_sha_file, (digest(raw) + "\n").encode("ascii"))
        return {"predeclared": True, "planSha256": digest(raw)}
    raw = plan_file.read_bytes()
    if digest(raw) != plan_sha_file.read_text().strip() or canonical(proposed) != raw:
        raise ValueError("selection plan/source integrity mismatch")
    summary = json.loads((directory / "summary.json").read_text())
    if (summary["planFingerprint"] != proposed["leagueFingerprint"] or
        summary["plannedGames"] != proposed["assignedParentCount"] or
        summary["finishedGames"] != summary["plannedGames"] or
        summary["pendingGames"] or summary["incompleteGames"]):
        raise ValueError("all predeclared parent games must finish before grid selection")
    dataset = directory / "examples.json"
    data, dataset_sha = load_dataset(dataset, proposed["rulesVersion"])
    if dataset_sha != summary["datasetSha256"]:
        raise ValueError("dataset differs from completed league summary")
    metrics: list[dict] = []
    common_baseline = None
    for spec in proposed["grid"]:
        path = directory / spec["artifact"]
        proc = subprocess.run(
            [sys.executable, str(trainer), "--dataset", str(dataset), "--output", str(path),
             "--rules-version", proposed["rulesVersion"], "--epochs", str(spec["epochs"]),
             "--learning-rate", str(spec["learningRate"]), "--l2", str(spec["l2"])],
            capture_output=True, text=True, timeout=600, check=True,
        )
        result = json.loads(proc.stdout)
        raw_model = path.read_bytes()
        model_sha = digest(raw_model)
        model = json.loads(raw_model)
        if (model_sha != result["modelSha256"] or
            model_sha != Path(str(path) + ".sha256").read_text().strip() or
            model["datasetSha256"] != dataset_sha or
            model["featureVersion"] != proposed["featureVersion"] or
            model["rulesVersion"] != proposed["rulesVersion"]):
            raise ValueError("model integrity or version mismatch")
        baseline = model["metrics"]["validation"]["heuristic"]
        if common_baseline is not None and baseline != common_baseline:
            raise ValueError("validation baseline changed across candidates")
        common_baseline = baseline
        validation = model["metrics"]["validation"]["learned"]
        short_regret = validation["shortVpRegret"]
        if type(short_regret) not in (int, float) or not math.isfinite(short_regret):
            raise ValueError("no valid short-VP validation labels; no nomination")
        metrics.append({
            **spec, "sha256": model_sha, "metrics": model["metrics"],
            "training": model["training"],
        })
    def quality(row: dict) -> tuple:
        validation = row["metrics"]["validation"]["learned"]
        accuracy = validation["pairwiseAccuracy"]
        return (
            validation["shortVpRegret"],
            -(accuracy if accuracy is not None else -1),
            -row["l2"], row["id"],
        )
    nominated = sorted(metrics, key=quality)[0]
    val = nominated["metrics"]["validation"]["learned"]
    base_acc = common_baseline["pairwiseAccuracy"]
    val_acc = val["pairwiseAccuracy"]
    validation_better = (
        val["shortVpRegret"] < common_baseline["shortVpRegret"]
        or (val["shortVpRegret"] == common_baseline["shortVpRegret"] and
            val_acc is not None and (base_acc is None or val_acc > base_acc))
    )
    selected = {
        "version": "practice-ranker-selection-result-v1",
        "selectionPlanSha256": digest(raw),
        "leagueFingerprint": proposed["leagueFingerprint"],
        "rulesVersion": proposed["rulesVersion"],
        "featureVersion": proposed["featureVersion"],
        "datasetSha256": dataset_sha,
        "grid": metrics,
        "nominated": {"id": nominated["id"], "artifact": nominated["artifact"], "sha256": nominated["sha256"]},
        "validationBetterThanHeuristic": validation_better,
        "independentEvaluationRequired": True,
        "activeModelChanged": False,
        "closedData": "not used",
    }
    immutable(directory / "ranker-selection.json", canonical(selected))
    immutable(directory / "ranker-selection.json.sha256", (digest(canonical(selected))+"\n").encode("ascii"))
    return selected


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", required=True, type=Path)
    parser.add_argument("--plan-only", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.directory.resolve(), args.plan_only), sort_keys=True))
    except (ValueError, OSError, KeyError, subprocess.SubprocessError) as exc:
        parser.exit(2, f"selection rejected: {exc}\n")
