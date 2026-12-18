from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from time import perf_counter


LABELS = ["flower_primary", "flower_visible", "lake", "dog", "waterfall", "person"]


@dataclass(frozen=True)
class QueryCase:
    domain: str
    language: str
    query: str
    labels: tuple[str, ...] = ()
    split: str = "evaluation"


QUERY_CASES = (
    QueryCase("lake", "en", "lake", ("lake",), "calibration"),
    QueryCase("lake", "en", "Photo with a lake", ("lake",)),
    QueryCase("lake", "fr", "lac", ("lake",), "calibration"),
    QueryCase("lake", "fr", "Photo avec un lac", ("lake",)),
    QueryCase("flower", "en", "flower", ("flower_primary", "flower_visible"), "calibration"),
    QueryCase("flower", "en", "yellow flower in a meadow", ("flower_primary", "flower_visible")),
    QueryCase("flower", "fr", "fleur", ("flower_primary", "flower_visible"), "calibration"),
    QueryCase("flower", "fr", "fleur jaune dans une prairie", ("flower_primary", "flower_visible")),
    QueryCase("dog", "en", "dog", ("dog",), "calibration"),
    QueryCase("dog", "en", "dog on a mountain trail", ("dog",)),
    QueryCase("dog", "fr", "chien", ("dog",), "calibration"),
    QueryCase("dog", "fr", "chien sur un sentier de montagne", ("dog",)),
    QueryCase("waterfall", "en", "waterfall", ("waterfall",), "calibration"),
    QueryCase("waterfall", "en", "mountain landscape with a waterfall", ("waterfall",)),
    QueryCase("waterfall", "fr", "cascade", ("waterfall",), "calibration"),
    QueryCase("waterfall", "fr", "paysage de montagne avec une cascade", ("waterfall",)),
    QueryCase("person", "en", "person", ("person",), "calibration"),
    QueryCase("person", "en", "person hiking in the mountains", ("person",)),
    QueryCase("person", "fr", "personne", ("person",), "calibration"),
    QueryCase("person", "fr", "personne en randonnée en montagne", ("person",)),
    QueryCase("negative", "en", "airport", (), "calibration"),
    QueryCase("negative", "en", "submarine"),
    QueryCase("negative", "fr", "aéroport", (), "calibration"),
    QueryCase("negative", "fr", "sous-marin"),
)


def write_ground_truth_template(rows, output: Path) -> int:
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            payload = {
                "asset_id": row["asset_id"],
                "relative_path": row["relative_path"],
                "labels": {label: None for label in LABELS},
                "validated_by_owner": False,
            }
            stream.write(json.dumps(payload, ensure_ascii=False) + "\n")
    return len(rows)


def load_ground_truth(path: Path) -> list[dict]:
    rows = []
    seen = set()
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"GT JSON invalide à la ligne {line_number}: {exc.msg}") from exc
        asset_id = row.get("asset_id")
        if not isinstance(asset_id, str) or not asset_id:
            raise ValueError(f"asset_id absent à la ligne {line_number}")
        if asset_id in seen:
            raise ValueError(f"asset_id dupliqué dans la GT: {asset_id}")
        seen.add(asset_id)
        if row.get("validated_by_owner") is not True:
            raise ValueError(f"GT non validée par le propriétaire à la ligne {line_number}")
        labels = row.get("labels")
        if not isinstance(labels, dict) or any(not isinstance(labels.get(label), bool) for label in LABELS):
            raise ValueError(f"labels GT incomplets à la ligne {line_number}")
        rows.append(row)
    if not rows:
        raise ValueError("GT vide")
    return rows


def evaluate_queries(
    engine,
    ground_truth: list[dict],
    threshold: float | None,
    query_cases: tuple[QueryCase, ...] = QUERY_CASES,
) -> dict:
    expected_ids = {row["asset_id"] for row in ground_truth}
    relevant = {
        label: {row["asset_id"] for row in ground_truth if row["labels"][label]}
        for label in LABELS
    }
    results = []
    for case in query_cases:
        started = perf_counter()
        hits = engine.search_text(
            case.query,
            language=case.language,
            threshold=None,
            top_k=max(10, len(ground_truth)),
        )
        duration_ms = (perf_counter() - started) * 1000
        ranked = [hit.asset_id for hit in hits]
        if set(ranked) != expected_ids:
            raise ValueError("la GT et les embeddings actifs ne couvrent pas exactement les mêmes images")
        threshold_hits = None if threshold is None else [hit for hit in hits if hit.score_cosine >= threshold]
        metrics = {}
        for label in case.labels:
            expected = relevant[label]
            metrics[label] = {
                "relevant_total": len(expected),
                "p_at_5": precision_at_k(ranked, expected, 5),
                "p_at_10": precision_at_k(ranked, expected, 10),
                "r_at_10": recall_at_k(ranked, expected, 10),
                "recall_at_threshold": (
                    None
                    if threshold_hits is None
                    else recall_at_k([hit.asset_id for hit in threshold_hits], expected, len(threshold_hits) or 1)
                ),
            }
        results.append(
            {
                **asdict(case),
                "duration_ms": round(duration_ms, 3),
                "top_10_asset_ids": ranked[:10],
                "metrics": metrics,
                "negative_control": (
                    None
                    if case.labels
                    else {
                        "returned_at_threshold": None if threshold_hits is None else len(threshold_hits),
                        "empty_at_threshold": None if threshold_hits is None else not threshold_hits,
                        "max_score": None if not hits else hits[0].score_cosine,
                    }
                ),
            }
        )
    return {
        "model": asdict(engine.backend.fingerprint),
        "ground_truth_assets": len(ground_truth),
        "threshold": threshold,
        "queries": results,
    }


def precision_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float:
    if k <= 0:
        raise ValueError("k doit être positif")
    return sum(item in relevant_ids for item in ranked_ids[:k]) / k


def recall_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float | None:
    if not relevant_ids:
        return None
    return sum(item in relevant_ids for item in ranked_ids[:k]) / len(relevant_ids)
