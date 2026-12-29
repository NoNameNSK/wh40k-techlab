#!/usr/bin/env python3
"""Train a deterministic, CPU-only pairwise linear ranker on local practice data.

No network, no untrusted code deserialization, no automatic version promotion.
The closed tournament is never accepted in the training payload. This script
uses only Python's standard library; the identical inference equation is in
apps/server/practice/learning.ts.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import tempfile
from pathlib import Path
from typing import Any

FEATURE_VERSION = "practice-features-v2"
FEATURES = [
    "scoreDiff", "primaryDiff", "secondaryDiff", "projectedVpDiff",
    "controlDiff", "cpDiff", "materialDiff", "mobilityDiff", "synergyDiff",
    "lossRisk", "roleFit", "taskFeasibility", "enemyReplyRisk", "roundsRemaining",
]
LIMIT = 12.0
ID_RE = re.compile(r"^[A-Za-z0-9_.:@/-]{1,160}$")
SHA_RE = re.compile(r"^[a-f0-9]{64}$")


def check_object(raw: Any, required: set[str], optional: set[str] = frozenset()) -> dict:
    if not isinstance(raw, dict) or not required <= raw.keys() or raw.keys() - (required | optional):
        raise ValueError(f"unexpected/missing fields (required {sorted(required)})")
    return raw


def opaque(value: Any) -> str:
    if not isinstance(value, str) or not ID_RE.fullmatch(value):
        raise ValueError("expected opaque identifier")
    return value


def digest(value: Any) -> str:
    if not isinstance(value, str) or not SHA_RE.fullmatch(value):
        raise ValueError("expected SHA-256")
    return value


def number(value: Any) -> float:
    if type(value) not in (float, int) or not math.isfinite(value) or abs(value) > 1e9:
        raise ValueError("expected finite bounded number")
    return float(value)


def features(value: Any) -> list[float]:
    if not isinstance(value, list) or len(value) != len(FEATURES):
        raise ValueError("incompatible feature vector")
    return [number(x) for x in value]


def duplicate_guard(items: list[tuple]) -> dict:
    result = {}
    for k, v in items:
        if k in result:
            raise ValueError("duplicate JSON key")
        result[k] = v
    return result


def read_json(raw: bytes) -> dict:
    return json.loads(raw, object_pairs_hook=duplicate_guard,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("nonfinite JSON number")))


def canonical(value: Any) -> bytes:
    return (json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def immutable(path: Path, raw: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", delete=False) as tmp:
        temporary = Path(tmp.name)
        tmp.write(raw)
        tmp.flush()
        os.fsync(tmp.fileno())
    try:
        try:
            os.link(temporary, path)
        except FileExistsError:
            if path.read_bytes() != raw:
                raise ValueError(f"immutable artifact differs: {path}")
    finally:
        temporary.unlink(missing_ok=True)


def load_dataset(path: Path, expected_rules: str) -> tuple[dict, str]:
    raw = path.read_bytes()
    actual_hash = hashlib.sha256(raw).hexdigest()
    if digest(Path(str(path) + ".sha256").read_text().strip()) != actual_hash:
        raise ValueError("dataset checksum mismatch")
    data = check_object(read_json(raw), {
        "version", "featureVersion", "featureNames", "rulesVersion", "splitManifestSha256",
        "parents", "groups", "excluded", "closedGroupCount",
    })
    if data["version"] != "practice-comparisons-v1" or data["featureVersion"] != FEATURE_VERSION or data["featureNames"] != FEATURES:
        raise ValueError("incompatible dataset feature version/order")
    if opaque(data["rulesVersion"]) != opaque(expected_rules):
        raise ValueError("incompatible dataset rules version")
    digest(data["splitManifestSha256"])
    if type(data["closedGroupCount"]) is not int or data["closedGroupCount"] < 0:
        raise ValueError("invalid closed group count")
    assignments = {}
    for p in data["parents"]:
        check_object(p, {"parentGameId", "scenarioId", "split"})
        parent, scenario, split = opaque(p["parentGameId"]), opaque(p["scenarioId"]), p["split"]
        if split not in ("train", "validation"):
            raise ValueError("closed parent is forbidden in training payload")
        if parent in assignments:
            raise ValueError("duplicate or intersecting parent: " + parent)
        assignments[parent] = (scenario, split)
    ids, fingerprints = set(), set()
    for g in data["groups"]:
        check_object(g, {
            "id", "parentGameId", "scenarioId", "rulesVersion", "generatorVersion",
            "opponentVersion", "split", "decisionId", "seed", "alternatives",
        })
        group_id = opaque(g["id"])
        parent = opaque(g["parentGameId"])
        scenario = opaque(g["scenarioId"])
        if g["split"] not in ("train", "validation") or assignments.get(parent) != (scenario, g["split"]):
            raise ValueError("unassigned or intersecting parent: " + parent)
        if opaque(g["rulesVersion"]) != expected_rules:
            raise ValueError("mixed rules versions")
        opaque(g["generatorVersion"])
        opponent = opaque(g["opponentVersion"])
        decision = opaque(g["decisionId"])
        seed = g["seed"]
        if type(seed) is not int or not 0 <= seed <= 0xffffffff:
            raise ValueError("invalid seed")
        fingerprint = (parent, decision, seed, opponent)
        if group_id in ids or fingerprint in fingerprints:
            raise ValueError("duplicate comparison")
        ids.add(group_id)
        fingerprints.add(fingerprint)
        alternatives = g["alternatives"]
        if not isinstance(alternatives, list) or not 2 <= len(alternatives) <= 64:
            raise ValueError("invalid comparison size")
        action_ids, endpoints = set(), set()
        for a in alternatives:
            check_object(a, {"actionId", "features", "heuristic", "outcome"})
            action_id = opaque(a["actionId"])
            if action_id in action_ids:
                raise ValueError("duplicate alternative")
            action_ids.add(action_id)
            features(a["features"])
            number(a["heuristic"])
            outcome = check_object(a["outcome"], {"vpDiff", "lossDiff", "terminal"}, {"win"})
            number(outcome["vpDiff"])
            number(outcome["lossDiff"])
            terminal = outcome["terminal"]
            if type(terminal) is not bool:
                raise ValueError("invalid terminal flag")
            endpoints.add(terminal)
            if terminal:
                if type(outcome.get("win")) not in (int, float) or outcome["win"] not in (0, 0.5, 1):
                    raise ValueError("invalid terminal win label")
            elif "win" in outcome:
                raise ValueError("nonterminal win label")
        if len(endpoints) != 1:
            raise ValueError("mixed endpoints in exported comparison")
    for e in data["excluded"]:
        check_object(e, {"id", "reason"})
        excluded_id = opaque(e["id"])
        if excluded_id in ids:
            raise ValueError("duplicate excluded comparison")
        ids.add(excluded_id)
        if e["reason"] not in ("incomplete", "mixed-endpoint", "too-few-alternatives"):
            raise ValueError("invalid exclusion reason")
    # Sorting here protects reproducibility even from harmless reordering.
    for g in data["groups"]:
        g["alternatives"].sort(key=lambda a: a["actionId"])
    data["groups"].sort(key=lambda g: g["id"])
    return data, actual_hash


def label(a: dict) -> float:
    """Win is primary for a finished match, VP difference for a short episode.

    Material loss remains a separately reportable measurement, not a tie-break
    target that could make a player prefer kills over the mission.
    """
    out = a["outcome"]
    return float(out["win"] if out["terminal"] else out["vpDiff"])


def normalize(vector: list[float], mean: list[float], scale: list[float]) -> list[float]:
    return [max(-LIMIT, min(LIMIT, (x - m) / s)) for x, m, s in zip(vector, mean, scale)]


def score(vector: list[float], model: dict) -> float:
    # Deliberately use the same accumulation order as TypeScript inference.
    total = 0.0
    for x, w in zip(normalize(vector, model["mean"], model["scale"]), model["weights"]):
        total += x * w
    return total


def evaluate(groups: list[dict], model: dict, heuristic: bool) -> dict:
    ranks = []
    pair_correct = 0.0
    pair_count = 0
    regrets: dict[str, list[float]] = {"terminal": [], "short": []}
    outcomes: dict[str, list[float]] = {"terminal": [], "short": []}
    loss: list[float] = []
    for group in groups:
        candidates = group["alternatives"]
        scores = {a["actionId"]: float(a["heuristic"]) if heuristic else score(a["features"], model) for a in candidates}
        ordered = sorted(candidates, key=lambda a: (-scores[a["actionId"]], a["actionId"]))
        selected = ordered[0]
        endpoint = "terminal" if selected["outcome"]["terminal"] else "short"
        optimal = max(label(a) for a in candidates)
        regrets[endpoint].append(optimal - label(selected))
        outcomes[endpoint].append(label(selected))
        loss.append(selected["outcome"]["lossDiff"])
        ranks.append(optimal == label(selected))
        for i, a in enumerate(candidates):
            for b in candidates[i + 1:]:
                truth = label(a) - label(b)
                if truth == 0:
                    continue
                predicted = scores[a["actionId"]] - scores[b["actionId"]]
                pair_count += 1
                pair_correct += 0.5 if predicted == 0 else float(predicted * truth > 0)
    def average(values: list[float]) -> float | None:
        return math.fsum(values) / len(values) if values else None
    return {
        "groups": len(groups), "distinctParents": len({g["parentGameId"] for g in groups}),
        "pairCount": pair_count, "pairwiseAccuracy": pair_correct / pair_count if pair_count else None,
        "optimalChoiceRate": sum(ranks) / len(ranks) if ranks else None,
        "terminalRegret": average(regrets["terminal"]), "terminalGroups": len(regrets["terminal"]),
        "shortVpRegret": average(regrets["short"]), "shortGroups": len(regrets["short"]),
        "terminalMeanOutcome": average(outcomes["terminal"]), "shortMeanVpDiff": average(outcomes["short"]),
        "meanLossDiff": average(loss),
    }


def train(data: dict, data_sha: str, epochs: int, lr: float, l2: float, max_pairs: int) -> dict:
    train_groups = [g for g in data["groups"] if g["split"] == "train"]
    validation_groups = [g for g in data["groups"] if g["split"] == "validation"]
    if not train_groups or not validation_groups:
        raise ValueError("both train and validation groups are required")
    raw_rows = [a["features"] for g in train_groups for a in g["alternatives"]]
    n = len(raw_rows)
    mean = [math.fsum(r[i] for r in raw_rows) / n for i in range(len(FEATURES))]
    scale = [max(1e-6, math.sqrt(math.fsum((r[i] - mean[i]) ** 2 for r in raw_rows) / n))
             for i in range(len(FEATURES))]
    pairs: list[tuple[list[float], float]] = []
    contributing_groups = 0
    for g in train_groups:
        alternatives = g["alternatives"]
        normalized = [normalize(a["features"], mean, scale) for a in alternatives]
        differences: list[list[float]] = []
        for i, a in enumerate(alternatives):
            for j in range(i + 1, len(alternatives)):
                b = alternatives[j]
                difference = label(a) - label(b)
                if difference == 0:
                    continue
                positive, negative = (i, j) if difference > 0 else (j, i)
                differences.append([x - y for x, y in zip(normalized[positive], normalized[negative])])
        if differences:
            contributing_groups += 1
            weight = 1.0 / len(differences)
            if len(pairs) + len(differences) > max_pairs:
                raise ValueError("pair limit exceeded; explicitly reduce dataset or increase --max-pairs within budget")
            pairs.extend((diff, weight) for diff in differences)
    if not pairs:
        raise ValueError("no informative training pairs")
    weights = [0.0] * len(FEATURES)
    for epoch in range(epochs):
        grad = [0.0] * len(weights)
        for diff, pair_weight in pairs:
            margin = sum(w * x for w, x in zip(weights, diff))
            # Negative logistic derivative for preferring the winning variant.
            p = 1.0 / (1.0 + math.exp(max(-60.0, min(60.0, margin))))
            for j, x in enumerate(diff):
                grad[j] -= p * x * pair_weight
        step = lr / math.sqrt(1.0 + epoch / 25.0)
        weights = [w - step * (g / contributing_groups + l2 * w) for w, g in zip(weights, grad)]
    model = {
        "version": "practice-linear-ranker-v1",
        "featureVersion": FEATURE_VERSION, "featureNames": FEATURES,
        "rulesVersion": data["rulesVersion"], "splitManifestSha256": data["splitManifestSha256"],
        "datasetSha256": data_sha, "weights": weights, "mean": mean, "scale": scale, "limit": LIMIT,
        "training": {"algorithm": "pairwise-logistic", "epochs": epochs, "learningRate": lr, "l2": l2, "pairCount": len(pairs)},
        "metrics": {},
        "parity": [],
    }
    model["metrics"] = {
        "train": {"heuristic": evaluate(train_groups, model, True), "learned": evaluate(train_groups, model, False)},
        "validation": {"heuristic": evaluate(validation_groups, model, True), "learned": evaluate(validation_groups, model, False)},
        "excludedGroups": len(data["excluded"]), "closedGroupsOmitted": data["closedGroupCount"],
    }
    # Only validation features, deterministic test vectors, no state or hidden fields.
    group = validation_groups[0]
    model["parity"] = [{"actionId": a["actionId"], "features": a["features"], "score": score(a["features"], model)}
                       for a in group["alternatives"]]
    return model


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--rules-version", required=True)
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--learning-rate", type=float, default=0.15)
    parser.add_argument("--l2", type=float, default=0.01)
    parser.add_argument("--max-pairs", type=int, default=1_000_000)
    args = parser.parse_args()
    if not 1 <= args.epochs <= 1000 or not 0 < args.learning_rate <= 1 or not 0 <= args.l2 <= 100 or not 1 <= args.max_pairs <= 10_000_000:
        parser.error("training parameters exceed explicit bounds")
    try:
        dataset, data_sha = load_dataset(args.dataset, args.rules_version)
        model = train(dataset, data_sha, args.epochs, args.learning_rate, args.l2, args.max_pairs)
        raw = canonical(model)
        model_sha = hashlib.sha256(raw).hexdigest()
        immutable(args.output, raw)
        immutable(Path(str(args.output) + ".sha256"), (model_sha + "\n").encode("ascii"))
        print(json.dumps({"modelSha256": model_sha, "datasetSha256": data_sha, "metrics": model["metrics"]}, ensure_ascii=False, sort_keys=True))
    except (ValueError, OSError, TypeError, KeyError, OverflowError) as exc:
        parser.exit(2, f"training rejected: {exc}\n")


if __name__ == "__main__":
    main()
