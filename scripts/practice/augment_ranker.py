#!/usr/bin/env python3
"""Training-only augmentation: V6 parents + curriculum train, unchanged V6 validation.

The curriculum validation stratum is reported separately and is not part of
model selection. No closed data, no active model mutation, no runtime imports.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

from train_ranker import (
    canonical, immutable, load_dataset, evaluate, FEATURE_VERSION, FEATURES,
)

GRID = [
    {"id": "aug-l2-default", "artifact": "candidate-l2-0p01.json", "epochs": 100, "learningRate": .15, "l2": .01},
    {"id": "aug-l2-strong", "artifact": "candidate-l2-0p10.json", "epochs": 100, "learningRate": .15, "l2": .10},
    {"id": "aug-l2-weak", "artifact": "candidate-l2-0p001.json", "epochs": 100, "learningRate": .15, "l2": .001},
]


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def object_digest(value: object) -> str:
    # Source objects contain opaque ASCII IDs. TS manifest hashes canonical
    # JSON without a trailing LF; dataset fingerprints use exact file bytes.
    return digest(canonical(value).rstrip(b"\n"))


def read_hashed(path: Path) -> tuple[dict, str]:
    raw = path.read_bytes()
    sha = digest(raw)
    if sha != Path(str(path) + ".sha256").read_text().strip():
        raise ValueError(f"SHA mismatch: {path}")
    return json.loads(raw), sha


def verify_split(root: Path, dataset: dict) -> tuple[dict, str]:
    raw = (root / "split.json").read_bytes()
    manifest = json.loads(raw)
    if manifest["version"] != "practice-split-v1" or object_digest({
        "version": manifest["version"], "parents": manifest["parents"]
    }) != manifest["sha256"] or manifest["sha256"] != dataset["splitManifestSha256"]:
        raise ValueError(f"split manifest integrity mismatch: {root}")
    if manifest["parents"] != dataset["parents"]:
        raise ValueError(f"parent assignments differ from exported data: {root}")
    return manifest, digest(raw)


def inspect_sources(v6: Path, curriculum: Path) -> dict:
    v6_selection, selection_sha = read_hashed(v6 / "ranker-selection.json")
    if v6_selection["version"] != "practice-ranker-selection-result-v1" or v6_selection["activeModelChanged"] or v6_selection["closedData"] != "not used":
        raise ValueError("invalid V6 selection")
    rules = v6_selection["rulesVersion"]
    v6_data, v6_sha = load_dataset(v6 / "examples.json", rules)
    curriculum_data, curriculum_sha = load_dataset(curriculum / "comparisons.json", rules)
    if v6_data["closedGroupCount"] or curriculum_data["closedGroupCount"]:
        raise ValueError("closed dataset not accepted")
    if v6_sha != v6_selection["datasetSha256"]:
        raise ValueError("V6 source selected from another dataset")
    roots = {"v6": v6, "curriculum": curriculum}
    datasets = {"v6": v6_data, "curriculum": curriculum_data}
    manifests = {name: verify_split(roots[name], data) for name, data in datasets.items()}
    count = {name: {s: sum(g["split"] == s for g in data["groups"]) for s in ("train", "validation")}
             for name, data in datasets.items()}
    if count != {"v6": {"train": 48, "validation": 48}, "curriculum": {"train": 16, "validation": 8}}:
        raise ValueError(f"unexpected source group counts: {count}")
    all_parents: dict[str, dict] = {}
    source_parents: dict[str, str] = {}
    groups_seen = set()
    decisions_seen = set()
    for name, data in datasets.items():
        if data["featureVersion"] != FEATURE_VERSION or data["featureNames"] != FEATURES:
            raise ValueError("incompatible sources")
        for parent in data["parents"]:
            key = parent["parentGameId"]
            if key in all_parents:
                raise ValueError(f"intersecting parent across sources: {key}")
            all_parents[key] = parent
            source_parents[key] = name
        for g in data["groups"]:
            fingerprint = (g["parentGameId"], g["decisionId"], g["seed"], g["opponentVersion"])
            if g["id"] in groups_seen or fingerprint in decisions_seen:
                raise ValueError(f"duplicate source decision/group: {g['id']}")
            groups_seen.add(g["id"])
            decisions_seen.add(fingerprint)
    scenario_names = {name: {p["scenarioId"] for p in data["parents"]} for name, data in datasets.items()}
    if scenario_names["v6"] & scenario_names["curriculum"]:
        raise ValueError("cross-source scenario overlap")
    parents = sorted(all_parents.values(), key=lambda p: p["parentGameId"])
    body = {"version": "practice-split-v1", "parents": parents}
    combined_manifest = {**body, "sha256": object_digest(body)}
    artifact = v6_selection["nominated"]["artifact"]
    if Path(artifact).name != artifact:
        raise ValueError("invalid selected V6 artifact")
    original_model, original_sha = read_hashed(v6 / artifact)
    if original_sha != v6_selection["nominated"]["sha256"] or original_model["datasetSha256"] != v6_sha:
        raise ValueError("V6 model lineage mismatch")
    if original_model["rulesVersion"] != rules or original_model["featureVersion"] != FEATURE_VERSION:
        raise ValueError("incompatible V6 model")
    sources = {
        "v6": {
            "datasetSha256": v6_sha, "splitManifestSha256": manifests["v6"][0]["sha256"],
            "splitFileSha256": manifests["v6"][1],
            "leaguePlanSha256": digest((v6 / "plan.json").read_bytes()),
            "leagueFingerprint": v6_selection["leagueFingerprint"],
            "selectionSha256": selection_sha,
            "referenceArtifact": artifact, "referenceModelSha256": original_sha,
            "groups": count["v6"],
        },
        "curriculum": {
            "datasetSha256": curriculum_sha, "splitManifestSha256": manifests["curriculum"][0]["sha256"],
            "splitFileSha256": manifests["curriculum"][1],
            "planFileSha256": digest((curriculum / "plan.json").read_bytes()),
            "summaryFileSha256": digest((curriculum / "summary.json").read_bytes()),
            "groups": count["curriculum"],
        },
    }
    return {
        "sourceData": datasets, "sourceParents": source_parents,
        "manifest": combined_manifest, "sources": sources,
        "rulesVersion": rules, "referenceModel": original_model,
    }


def make_dataset(source: dict, groups: list[dict], excluded: list[dict]) -> dict:
    return {
        "version": "practice-comparisons-v1", "featureVersion": FEATURE_VERSION, "featureNames": FEATURES,
        "rulesVersion": source["rulesVersion"], "splitManifestSha256": source["manifest"]["sha256"],
        "parents": source["manifest"]["parents"], "groups": sorted(groups, key=lambda g: g["id"]),
        "excluded": sorted(excluded, key=lambda e: e["id"]), "closedGroupCount": 0,
    }


def write_dataset(path: Path, payload: dict) -> str:
    raw = canonical(payload)
    sha = digest(raw)
    immutable(path, raw)
    immutable(Path(str(path) + ".sha256"), (sha + "\n").encode("ascii"))
    return sha


def lineages(source: dict) -> dict:
    result = []
    for name, dataset in source["sourceData"].items():
        for group in dataset["groups"]:
            usage = "augmented-train" if group["split"] == "train" else ("v6-selection-validation" if name == "v6" else "curriculum-diagnostic-only")
            result.append({"source": name, "groupId": group["id"], "parentGameId": group["parentGameId"],
                           "scenarioId": group["scenarioId"], "split": group["split"], "usage": usage,
                           "sourceGroupSha256": object_digest(group)})
    return {"version": "practice-augmentation-lineage-v1", "sources": source["sources"],
            "combinedManifestSha256": source["manifest"]["sha256"],
            "parents": [{"source": source["sourceParents"][p["parentGameId"]], **p} for p in source["manifest"]["parents"]],
            "groups": sorted(result, key=lambda g: g["groupId"])}


def build_plan(source: dict, trainer: Path) -> dict:
    return {
        "version": "practice-augmentation-selection-v1",
        "sources": source["sources"], "combinedManifestSha256": source["manifest"]["sha256"],
        "rulesVersion": source["rulesVersion"], "featureVersion": FEATURE_VERSION,
        "trainerSha256": digest(trainer.read_bytes()), "augmenterSha256": digest(Path(__file__).read_bytes()),
        "grid": GRID,
        "groupWeighting": "equal per informative group as in V6 trainer; no synthetic duplicates",
        "fit": {"v6Train": 48, "curriculumTrain": 16},
        "selectionValidation": {"v6Validation": 48, "unchanged": True},
        "diagnosticValidation": {"curriculumValidation": 8, "notUsedForSelection": True},
        "criterion": ["minimum V6 validation short VP regret", "higher V6 validation pairwise accuracy",
                      "strongest L2", "lexical ID as final tie"],
        "reference": "pinned unaugmented V6 nominated model and heuristic",
        "promotion": False, "closedData": "not used",
    }


def choose(models: list[dict]) -> dict:
    def key(row: dict):
        v = row["v6Validation"]
        regret, acc = v["shortVpRegret"], v["pairwiseAccuracy"]
        if type(regret) not in (int, float) or not math.isfinite(regret):
            raise ValueError("no finite V6 validation regret")
        return regret, -(acc if acc is not None else -1), -row["l2"], row["id"]
    return sorted(models, key=key)[0]


def compare(a: dict, b: dict) -> bool:
    return a["shortVpRegret"] < b["shortVpRegret"] or (
        a["shortVpRegret"] == b["shortVpRegret"] and a["pairwiseAccuracy"] is not None and
        (b["pairwiseAccuracy"] is None or a["pairwiseAccuracy"] > b["pairwiseAccuracy"])
    )


def run(v6: Path, curriculum: Path, output: Path, plan_only: bool) -> dict:
    source = inspect_sources(v6, curriculum)
    trainer = Path(__file__).with_name("train_ranker.py")
    proposed = build_plan(source, trainer)
    plan_path = output / "selection-plan.json"
    plan_bytes = canonical(proposed)
    plan_sha = digest(plan_bytes)
    if plan_only:
        if (output / "augmentation-selection.json").exists():
            raise ValueError("cannot declare grid after fitting")
        immutable(plan_path, plan_bytes)
        immutable(Path(str(plan_path) + ".sha256"), (plan_sha + "\n").encode())
        immutable(output / "split.json", canonical(source["manifest"]))
        lineage = canonical(lineages(source))
        immutable(output / "lineage.json", lineage)
        immutable(output / "lineage.json.sha256", (digest(lineage) + "\n").encode())
        return {"predeclared": True, "planSha256": plan_sha, "lineageSha256": digest(lineage)}
    plan, stored_sha = read_hashed(plan_path)
    if stored_sha != plan_sha or plan != proposed:
        raise ValueError("source or predeclared grid changed")
    manifest = json.loads((output / "split.json").read_text())
    if manifest != source["manifest"]:
        raise ValueError("combined parent split changed")
    lineage, lineage_sha = read_hashed(output / "lineage.json")
    if lineage != lineages(source):
        raise ValueError("source lineage changed")
    v6_data = source["sourceData"]["v6"]
    school_data = source["sourceData"]["curriculum"]
    v6_val = [g for g in v6_data["groups"] if g["split"] == "validation"]
    curriculum_train = [g for g in school_data["groups"] if g["split"] == "train"]
    curriculum_val = [g for g in school_data["groups"] if g["split"] == "validation"]
    merged = make_dataset(source, v6_data["groups"] + curriculum_train, v6_data["excluded"] + school_data["excluded"])
    dataset_path = output / "examples.json"
    dataset_sha = write_dataset(dataset_path, merged)
    diag_path = output / "curriculum-validation.json"
    diag_sha = write_dataset(diag_path, make_dataset(source, curriculum_val, []))
    checked, actual_sha = load_dataset(dataset_path, source["rulesVersion"])
    if dataset_sha != actual_sha or [g for g in checked["groups"] if g["split"] == "validation"] != v6_val:
        raise ValueError("V6 validation groups modified")
    diag, actual_diag_sha = load_dataset(diag_path, source["rulesVersion"])
    if diag_sha != actual_diag_sha or diag["groups"] != curriculum_val:
        raise ValueError("curriculum diagnostics modified")
    original = source["referenceModel"]
    reference = {
        "v6Validation": evaluate(v6_val, original, False),
        "curriculumValidation": evaluate(curriculum_val, original, False),
        "heuristicV6Validation": evaluate(v6_val, original, True),
        "heuristicCurriculumValidation": evaluate(curriculum_val, original, True),
        "sha256": source["sources"]["v6"]["referenceModelSha256"],
    }
    rows = []
    for spec in proposed["grid"]:
        artifact = output / spec["artifact"]
        proc = subprocess.run([sys.executable, str(trainer), "--dataset", str(dataset_path),
                               "--output", str(artifact), "--rules-version", source["rulesVersion"],
                               "--epochs", str(spec["epochs"]), "--learning-rate", str(spec["learningRate"]),
                               "--l2", str(spec["l2"])], capture_output=True, text=True, timeout=600, check=True)
        model, model_sha = read_hashed(artifact)
        if model_sha != json.loads(proc.stdout)["modelSha256"] or model["datasetSha256"] != dataset_sha:
            raise ValueError("trained model hash/data lineage mismatch")
        v6_metrics = evaluate(v6_val, model, False)
        if v6_metrics != model["metrics"]["validation"]["learned"] or reference["heuristicV6Validation"] != model["metrics"]["validation"]["heuristic"]:
            raise ValueError("validation metrics differ from fixed V6 set")
        rows.append({**spec, "sha256": model_sha, "training": model["training"], "train": model["metrics"]["train"],
                     "v6Validation": v6_metrics, "curriculumValidation": evaluate(curriculum_val, model, False)})
    selected = choose(rows)
    result = {
        "version": "practice-augmentation-result-v1", "selectionPlanSha256": plan_sha, "lineageSha256": lineage_sha,
        "sources": source["sources"], "rulesVersion": source["rulesVersion"], "featureVersion": FEATURE_VERSION,
        "datasetSha256": dataset_sha, "curriculumDiagnosticSha256": diag_sha,
        "trainGroups": sum(g["split"] == "train" for g in checked["groups"]),
        "v6ValidationGroups": len(v6_val), "curriculumDiagnosticGroups": len(curriculum_val),
        "reference": reference, "grid": rows,
        "nominated": {k: selected[k] for k in ("id", "artifact", "sha256")},
        "betterThanV6OnValidation": compare(selected["v6Validation"], reference["v6Validation"]),
        "betterThanHeuristicOnValidation": compare(selected["v6Validation"], reference["heuristicV6Validation"]),
        "curriculumUsedForSelection": False, "independentEvaluationRequired": True,
        "activeModelChanged": False, "closedData": "not used",
    }
    raw = canonical(result)
    immutable(output / "augmentation-selection.json", raw)
    immutable(output / "augmentation-selection.json.sha256", (digest(raw) + "\n").encode())
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--v6", required=True, type=Path)
    parser.add_argument("--curriculum", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--plan-only", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.v6.resolve(), args.curriculum.resolve(), args.output.resolve(), args.plan_only), sort_keys=True))
    except (ValueError, OSError, KeyError, subprocess.SubprocessError) as exc:
        parser.exit(2, f"augmentation rejected: {exc}\n")
