import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock

from scripts import register_models as registry


class RegistryTests(unittest.TestCase):
    def test_scan_only_model_manifests(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            task = root / "classification/iris"
            (task / "lab_best").mkdir(parents=True)
            data = {"model": "RF", "metrics": {"f1_macro": 0.9}}
            valid = task / "iris_2026.json"
            for path in (valid, task / "lab_best/manifest.json", root / "index.json"):
                path.write_text(json.dumps(data), encoding="utf-8")
            (task / "report.json").write_text('{"models": []}', encoding="utf-8")
            self.assertEqual(list(registry.read_manifests(root)), [(valid, data)])

    def test_station_id_and_metrics(self):
        path = Path("forecasting/weather/station.json")
        meta = {"station": 20107, "mae_rf_by_horizon": {"1": 2, "2": 4},
                "skill_rf_by_horizon": {"1": 0.25, "2": 0.75}}
        self.assertEqual(registry.build_task(meta, path), "forecasting_weather_20107")
        self.assertEqual(registry.extract_metrics(meta), {"mae_avg": 3, "skill_avg": 0.5})

    def test_only_numeric_metrics_are_indexed(self):
        meta = {"metrics": {"rmse": 1.2, "nested": [1, 2], "name": "RF"}}
        self.assertEqual(registry.extract_metrics(meta), {"rmse": 1.2})

    def test_model_path_resolves_next_to_new_manifest(self):
        path = registry.WEIGHTS / "classification/iris/iris_20261006.json"
        meta = {"model_path": r"models\classification\iris\iris_gradboost.joblib"}
        self.assertEqual(registry.model_file(meta, path), path.parent / "iris_gradboost.joblib")
        self.assertEqual(registry.model_file({}, path), path.with_suffix(".joblib"))
        self.assertEqual(registry.model_file({"spark_model": "models/x_spark"}, path), path.parent / "x_spark")

    def test_empty_mount_does_not_change_database(self):
        cursor = Mock()
        with self.assertRaises(ValueError):
            registry.sync_registry(cursor, [])
        cursor.execute.assert_not_called()

    def test_existing_version_keeps_primary_key(self):
        cursor = Mock()
        cursor.fetchone.side_effect = [(3,), (17,)]
        path = registry.WEIGHTS / "regression/walmart/run.json"
        key = registry.register_model(cursor, "regression_walmart", {"model": "RF"}, path)
        self.assertEqual(key, 17)
        self.assertNotIn("INSERT INTO models", str(cursor.execute.call_args_list))
