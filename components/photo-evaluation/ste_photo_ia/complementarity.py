from __future__ import annotations

import json
import math
import sqlite3
from collections import defaultdict
from pathlib import Path
from statistics import fmean

import numpy as np

from .evaluation import QueryCase, precision_at_k, recall_at_k


Ranking = list[tuple[str, float]]


def query_key(case: QueryCase) -> str:
    return f"{case.domain}|{case.language}|{case.query}"


def load_readonly_index(path: Path) -> dict:
    if not path.is_file():
        raise FileNotFoundError(f"index introuvable: {path}")
    uri = f"{path.resolve().as_uri()}?mode=ro&immutable=1"
    connection = sqlite3.connect(uri, uri=True)
    try:
        models = connection.execute(
            "SELECT model_key,fingerprint_json,dimension FROM models ORDER BY model_key"
        ).fetchall()
        if len(models) != 1:
            raise ValueError(f"l'index doit contenir exactement un modèle, trouvé: {len(models)}")
        model_key, fingerprint_json, dimension = models[0]
        rows = connection.execute(
            "SELECT a.asset_id,e.vector,e.dimension FROM embeddings e "
            "JOIN assets a ON a.asset_id=e.asset_id "
            "WHERE e.model_key=? AND a.state='indexed' ORDER BY a.asset_id",
            (model_key,),
        ).fetchall()
    finally:
        connection.close()
    if not rows:
        raise ValueError(f"index sans embeddings actifs: {path}")
    asset_ids = [row[0] for row in rows]
    if len(asset_ids) != len(set(asset_ids)):
        raise ValueError("asset_id dupliqué dans l'index")
    vectors = []
    for asset_id, blob, row_dimension in rows:
        if row_dimension != dimension:
            raise ValueError(f"dimension incohérente pour {asset_id}: {row_dimension} != {dimension}")
        vector = np.frombuffer(blob, dtype="<f4", count=row_dimension).astype(np.float32, copy=True)
        norm = float(np.linalg.norm(vector))
        if not math.isfinite(norm) or norm <= 0:
            raise ValueError(f"embedding invalide pour {asset_id}")
        vectors.append(vector / norm)
    return {
        "model_key": model_key,
        "fingerprint": json.loads(fingerprint_json),
        "asset_ids": asset_ids,
        "matrix": np.vstack(vectors),
    }


def rank_vector(asset_ids: list[str], matrix: np.ndarray, query_vector: np.ndarray) -> Ranking:
    vector = np.asarray(query_vector, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(vector))
    if not math.isfinite(norm) or norm <= 0:
        raise ValueError("embedding de requête invalide")
    if matrix.ndim != 2 or matrix.shape != (len(asset_ids), vector.size):
        raise ValueError("dimensions incompatibles entre requête et index")
    scores = matrix @ (vector / norm)
    order = sorted(range(len(asset_ids)), key=lambda index: (-float(scores[index]), asset_ids[index]))
    return [(asset_ids[index], float(scores[index])) for index in order]


def reciprocal_rank_fusion(
    rankings: dict[str, list[str]],
    weights: dict[str, float],
    *,
    constant: int = 60,
) -> Ranking:
    if constant < 0:
        raise ValueError("la constante RRF doit être positive ou nulle")
    if not rankings or set(rankings) != set(weights):
        raise ValueError("les poids RRF doivent correspondre exactement aux classements")
    if any(weight < 0 for weight in weights.values()) or sum(weights.values()) <= 0:
        raise ValueError("les poids RRF doivent être positifs avec une somme non nulle")
    expected = set(next(iter(rankings.values())))
    if len(expected) != len(next(iter(rankings.values()))):
        raise ValueError("classement RRF avec doublons")
    fused = {asset_id: 0.0 for asset_id in expected}
    for name, ranked_ids in rankings.items():
        if len(ranked_ids) != len(expected) or set(ranked_ids) != expected:
            raise ValueError("les classements RRF ne couvrent pas le même corpus")
        for rank, asset_id in enumerate(ranked_ids, 1):
            fused[asset_id] += weights[name] / (constant + rank)
    return sorted(fused.items(), key=lambda item: (-item[1], item[0]))


def spearman_rho(first: list[str], second: list[str]) -> float:
    if len(first) != len(second) or set(first) != set(second) or len(first) != len(set(first)):
        raise ValueError("Spearman exige deux permutations du même corpus")
    count = len(first)
    if count < 2:
        return 1.0
    second_ranks = {asset_id: rank for rank, asset_id in enumerate(second, 1)}
    squared = sum((rank - second_ranks[asset_id]) ** 2 for rank, asset_id in enumerate(first, 1))
    return 1.0 - (6.0 * squared) / (count * (count * count - 1))


def annotation_consistency(ground_truth: list[dict]) -> dict:
    contradictions = [
        {
            "asset_id": row["asset_id"],
            "relative_path": row.get("relative_path"),
        }
        for row in ground_truth
        if row["labels"]["flower_primary"] and not row["labels"]["flower_visible"]
    ]
    return {
        "rows": len(ground_truth),
        "validated": sum(row.get("validated_by_owner") is True for row in ground_truth),
        "label_counts": {
            label: sum(row["labels"][label] for row in ground_truth)
            for label in ground_truth[0]["labels"]
        },
        "flower_primary_true_visible_false": contradictions,
        "flower_visible_true_primary_false": sum(
            row["labels"]["flower_visible"] and not row["labels"]["flower_primary"]
            for row in ground_truth
        ),
    }


def ranking_metrics(
    rankings: dict[str, Ranking],
    cases: tuple[QueryCase, ...],
    ground_truth: list[dict],
    *,
    split: str,
) -> dict:
    relevant_by_label = _relevant_by_label(ground_truth)
    rows = []
    by_domain: dict[str, list[dict]] = defaultdict(list)
    negative = []
    for case in cases:
        if case.split != split:
            continue
        ranking = rankings[query_key(case)]
        ranked_ids = [asset_id for asset_id, _score in ranking]
        if not case.labels:
            negative.append({"language": case.language, "query": case.query})
            continue
        for label in case.labels:
            relevant = relevant_by_label[label]
            metrics = {
                "p_at_5": precision_at_k(ranked_ids, relevant, 5),
                "p_at_10": precision_at_k(ranked_ids, relevant, 10),
                "r_at_10": recall_at_k(ranked_ids, relevant, 10),
            }
            row = {
                "domain": case.domain,
                "language": case.language,
                "query": case.query,
                "label": label,
                "relevant_total": len(relevant),
                **metrics,
            }
            rows.append(row)
            by_domain[case.domain].append(metrics)
    return {
        "split": split,
        "positive_query_label_pairs": len(rows),
        "negative_queries": negative,
        "macro": _mean_metrics(rows),
        "by_domain": {domain: _mean_metrics(values) for domain, values in sorted(by_domain.items())},
        "by_query": rows,
    }


def calibrate_threshold(
    rankings: dict[str, Ranking],
    cases: tuple[QueryCase, ...],
    ground_truth: list[dict],
    *,
    splits: tuple[str, ...] = ("calibration",),
) -> dict:
    relevant_by_label = _relevant_by_label(ground_truth)
    positives = [case for case in cases if case.split in splits and case.labels]
    negatives = [case for case in cases if case.split in splits and not case.labels]
    if not positives or not negatives:
        raise ValueError("calibration positive et négative requise")
    negative_max = max(score for case in negatives for _asset_id, score in rankings[query_key(case)])
    floor = float(np.nextafter(np.float32(negative_max), np.float32(math.inf)))
    candidates = {floor}
    candidates.update(
        score
        for case in positives
        for _asset_id, score in rankings[query_key(case)]
        if score > negative_max
    )
    best = None
    for threshold in sorted(candidates):
        quality = _threshold_quality(rankings, positives, relevant_by_label, threshold)
        choice = (
            quality["macro_f1"],
            quality["macro_recall"],
            quality["macro_precision"],
            -threshold,
        )
        if best is None or choice > best[0]:
            best = (choice, threshold, quality)
    assert best is not None
    threshold = best[1]
    negative_results = [
        {
            "language": case.language,
            "query": case.query,
            "max_score": rankings[query_key(case)][0][1],
            "returned": sum(score >= threshold for _asset_id, score in rankings[query_key(case)]),
        }
        for case in negatives
    ]
    return {
        "source_splits": list(splits),
        "threshold": threshold,
        "negative_max_score": negative_max,
        "margin_above_negative_max": threshold - negative_max,
        "candidate_count": len(candidates),
        **best[2],
        "negative_controls": negative_results,
    }


def threshold_evaluation(
    rankings: dict[str, Ranking],
    cases: tuple[QueryCase, ...],
    ground_truth: list[dict],
    threshold: float,
    *,
    split: str,
) -> dict:
    relevant_by_label = _relevant_by_label(ground_truth)
    positives = [case for case in cases if case.split == split and case.labels]
    negatives = [case for case in cases if case.split == split and not case.labels]
    return {
        "split": split,
        **_threshold_quality(rankings, positives, relevant_by_label, threshold),
        "negative_controls": [
            {
                "language": case.language,
                "query": case.query,
                "max_score": rankings[query_key(case)][0][1],
                "returned": sum(score >= threshold for _asset_id, score in rankings[query_key(case)]),
                "empty": not any(score >= threshold for _asset_id, score in rankings[query_key(case)]),
            }
            for case in negatives
        ],
    }


def complementarity_metrics(
    sentence_rankings: dict[str, Ranking],
    siglip_rankings: dict[str, Ranking],
    cases: tuple[QueryCase, ...],
    ground_truth: list[dict],
    *,
    split: str,
) -> dict:
    relevant_by_label = _relevant_by_label(ground_truth)
    per_query = []
    label_rows = []
    for case in cases:
        if case.split != split or not case.labels:
            continue
        key = query_key(case)
        sentence = [asset_id for asset_id, _score in sentence_rankings[key]]
        siglip = [asset_id for asset_id, _score in siglip_rankings[key]]
        top_sentence = set(sentence[:10])
        top_siglip = set(siglip[:10])
        per_query.append(
            {
                "domain": case.domain,
                "language": case.language,
                "query": case.query,
                "full_spearman_rho": spearman_rho(sentence, siglip),
                "top_10_jaccard": len(top_sentence & top_siglip) / len(top_sentence | top_siglip),
            }
        )
        for label in case.labels:
            relevant = relevant_by_label[label]
            sentence_relevant = top_sentence & relevant
            siglip_relevant = top_siglip & relevant
            label_rows.append(
                {
                    "domain": case.domain,
                    "language": case.language,
                    "label": label,
                    "relevant_total": len(relevant),
                    "sentence_only_relevant_at_10": len(sentence_relevant - siglip_relevant),
                    "siglip_only_relevant_at_10": len(siglip_relevant - sentence_relevant),
                    "shared_relevant_at_10": len(sentence_relevant & siglip_relevant),
                    "oracle_union_r_at_10": len(sentence_relevant | siglip_relevant) / len(relevant),
                    "best_single_r_at_10": max(len(sentence_relevant), len(siglip_relevant)) / len(relevant),
                }
            )
    return {
        "split": split,
        "mean_full_spearman_rho": fmean(row["full_spearman_rho"] for row in per_query),
        "mean_top_10_jaccard": fmean(row["top_10_jaccard"] for row in per_query),
        "sentence_only_relevant_at_10": sum(row["sentence_only_relevant_at_10"] for row in label_rows),
        "siglip_only_relevant_at_10": sum(row["siglip_only_relevant_at_10"] for row in label_rows),
        "shared_relevant_at_10": sum(row["shared_relevant_at_10"] for row in label_rows),
        "mean_oracle_union_r_at_10": fmean(row["oracle_union_r_at_10"] for row in label_rows),
        "mean_best_single_r_at_10": fmean(row["best_single_r_at_10"] for row in label_rows),
        "oracle_headroom": fmean(
            row["oracle_union_r_at_10"] - row["best_single_r_at_10"] for row in label_rows
        ),
        "by_query": per_query,
        "by_query_label": label_rows,
    }


def flower_visible_sensitivity(
    rankings: dict[str, Ranking],
    cases: tuple[QueryCase, ...],
    ground_truth: list[dict],
    *,
    split: str,
) -> dict:
    official = {
        row["asset_id"] for row in ground_truth if row["labels"]["flower_visible"]
    }
    hypothetical = official | {
        row["asset_id"] for row in ground_truth if row["labels"]["flower_primary"]
    }
    official_rows = []
    hypothetical_rows = []
    for case in cases:
        if case.split != split or case.domain != "flower":
            continue
        ranked = [asset_id for asset_id, _score in rankings[query_key(case)]]
        official_rows.append(_single_relevance_metrics(ranked, official))
        hypothetical_rows.append(_single_relevance_metrics(ranked, hypothetical))
    return {
        "split": split,
        "official_flower_visible_total": len(official),
        "hypothetical_total_if_owner_confirms_primary_implies_visible": len(hypothetical),
        "official_macro": _mean_metrics(official_rows),
        "hypothetical_macro": _mean_metrics(hypothetical_rows),
        "ground_truth_modified": False,
    }


def _relevant_by_label(ground_truth: list[dict]) -> dict[str, set[str]]:
    return {
        label: {row["asset_id"] for row in ground_truth if row["labels"][label]}
        for label in ground_truth[0]["labels"]
    }


def _single_relevance_metrics(ranked_ids: list[str], relevant: set[str]) -> dict:
    return {
        "p_at_5": precision_at_k(ranked_ids, relevant, 5),
        "p_at_10": precision_at_k(ranked_ids, relevant, 10),
        "r_at_10": recall_at_k(ranked_ids, relevant, 10),
    }


def _mean_metrics(rows: list[dict]) -> dict:
    if not rows:
        return {"p_at_5": None, "p_at_10": None, "r_at_10": None}
    return {
        name: fmean(row[name] for row in rows if row[name] is not None)
        for name in ("p_at_5", "p_at_10", "r_at_10")
    }


def _threshold_quality(
    rankings: dict[str, Ranking],
    cases: list[QueryCase],
    relevant_by_label: dict[str, set[str]],
    threshold: float,
) -> dict:
    rows = []
    for case in cases:
        predicted = {
            asset_id for asset_id, score in rankings[query_key(case)] if score >= threshold
        }
        for label in case.labels:
            relevant = relevant_by_label[label]
            true_positive = len(predicted & relevant)
            precision = true_positive / len(predicted) if predicted else 0.0
            recall = true_positive / len(relevant) if relevant else 0.0
            f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
            rows.append({"precision": precision, "recall": recall, "f1": f1})
    return {
        "macro_precision": fmean(row["precision"] for row in rows),
        "macro_recall": fmean(row["recall"] for row in rows),
        "macro_f1": fmean(row["f1"] for row in rows),
    }
