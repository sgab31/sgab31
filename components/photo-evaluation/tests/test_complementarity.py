from __future__ import annotations

import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import numpy as np

from ste_photo_ia.complementarity import (
    annotation_consistency,
    calibrate_threshold,
    load_readonly_index,
    query_key,
    reciprocal_rank_fusion,
    spearman_rho,
    threshold_evaluation,
)
from ste_photo_ia.evaluation import LABELS, QUERY_CASES, QueryCase


class ComplementarityTests(unittest.TestCase):
    def test_person_queries_and_protocol_split(self):
        person = [case for case in QUERY_CASES if case.domain == "person"]
        self.assertEqual(len(QUERY_CASES), 24)
        self.assertEqual(len(person), 4)
        self.assertEqual({case.language for case in person}, {"en", "fr"})
        self.assertTrue(all(case.labels == ("person",) for case in person))
        self.assertEqual(sum(case.split == "calibration" for case in QUERY_CASES), 12)
        self.assertEqual(sum(case.split == "evaluation" for case in QUERY_CASES), 12)

    def test_weighted_rrf_uses_ranks_and_is_deterministic(self):
        source = {
            "siglip2": ["b", "c", "a"],
            "sentence_clip": ["a", "b", "c"],
        }
        balanced = reciprocal_rank_fusion(source, {"siglip2": 0.5, "sentence_clip": 0.5})
        weighted = reciprocal_rank_fusion(source, {"siglip2": 0.8, "sentence_clip": 0.2})
        self.assertEqual([row[0] for row in balanced], ["b", "a", "c"])
        self.assertEqual([row[0] for row in weighted], ["b", "c", "a"])
        self.assertAlmostEqual(spearman_rho(["a", "b", "c"], ["a", "b", "c"]), 1.0)
        self.assertAlmostEqual(spearman_rho(["a", "b", "c"], ["c", "b", "a"]), -1.0)

    def test_threshold_calibration_separates_holdout(self):
        calibration_positive = QueryCase("person", "en", "person", ("person",), "calibration")
        calibration_negative = QueryCase("negative", "en", "airport", (), "calibration")
        evaluation_positive = QueryCase("person", "en", "person hiking", ("person",), "evaluation")
        evaluation_negative = QueryCase("negative", "en", "submarine", (), "evaluation")
        cases = (
            calibration_positive,
            calibration_negative,
            evaluation_positive,
            evaluation_negative,
        )
        rankings = {
            query_key(calibration_positive): [("a", 0.9), ("b", 0.1)],
            query_key(calibration_negative): [("b", 0.4), ("a", 0.3)],
            query_key(evaluation_positive): [("a", 0.8), ("b", 0.2)],
            query_key(evaluation_negative): [("b", 0.5), ("a", 0.1)],
        }
        truth = [
            self._truth("a", person=True),
            self._truth("b", person=False),
        ]
        calibration = calibrate_threshold(rankings, cases, truth)
        self.assertGreater(calibration["threshold"], 0.4)
        self.assertTrue(all(row["returned"] == 0 for row in calibration["negative_controls"]))
        evaluation = threshold_evaluation(
            rankings, cases, truth, calibration["threshold"], split="evaluation"
        )
        self.assertEqual(evaluation["macro_recall"], 1.0)
        self.assertEqual(evaluation["negative_controls"][0]["returned"], 1)
        operational = calibrate_threshold(
            rankings, cases, truth, splits=("calibration", "evaluation")
        )
        self.assertGreater(operational["threshold"], 0.5)
        self.assertTrue(all(row["returned"] == 0 for row in operational["negative_controls"]))

    def test_readonly_index_does_not_change_database(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "index.sqlite3"
            connection = sqlite3.connect(path)
            try:
                connection.execute(
                    "CREATE TABLE models(model_key TEXT,fingerprint_json TEXT,dimension INTEGER)"
                )
                connection.execute(
                    "CREATE TABLE assets(asset_id TEXT,state TEXT)"
                )
                connection.execute(
                    "CREATE TABLE embeddings(asset_id TEXT,model_key TEXT,vector BLOB,dimension INTEGER)"
                )
                fingerprint = {
                    "model_id": "test/model",
                    "revision": "1",
                    "license": "test",
                    "dimension": 2,
                    "preprocessing_id": "test",
                    "normalization": "l2",
                    "weights_sha256": None,
                }
                connection.execute(
                    "INSERT INTO models VALUES(?,?,?)",
                    ("test/model@1", json.dumps(fingerprint), 2),
                )
                connection.execute("INSERT INTO assets VALUES('a','indexed')")
                vector = np.asarray([3.0, 4.0], dtype="<f4")
                connection.execute(
                    "INSERT INTO embeddings VALUES(?,?,?,?)",
                    ("a", "test/model@1", vector.tobytes(), 2),
                )
                connection.commit()
            finally:
                connection.close()
            before = hashlib.sha256(path.read_bytes()).hexdigest()
            loaded = load_readonly_index(path)
            after = hashlib.sha256(path.read_bytes()).hexdigest()
            self.assertEqual(before, after)
            self.assertEqual(loaded["asset_ids"], ["a"])
            np.testing.assert_allclose(loaded["matrix"][0], [0.6, 0.8])

    def test_annotation_consistency_reports_without_mutation(self):
        truth = [self._truth("a", flower_primary=True, flower_visible=False)]
        before = json.dumps(truth, sort_keys=True)
        result = annotation_consistency(truth)
        self.assertEqual(len(result["flower_primary_true_visible_false"]), 1)
        self.assertEqual(before, json.dumps(truth, sort_keys=True))

    @staticmethod
    def _truth(asset_id: str, **enabled: bool) -> dict:
        return {
            "asset_id": asset_id,
            "relative_path": f"{asset_id}.jpg",
            "labels": {label: enabled.get(label, False) for label in LABELS},
            "validated_by_owner": True,
        }


if __name__ == "__main__":
    unittest.main()
