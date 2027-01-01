import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import api_reports


class ReportTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        replacement = patch.object(api_reports, "ARTIFACTS", self.root)
        replacement.start()
        self.addCleanup(replacement.stop)

    def write(self, name, data):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")
        return path

    def test_legacy_confusion_and_task_alias(self):
        self.write("classification/iris/results.json", {
            "classification": {"confusion": ["4 2", "0 6"], "classes": ["a", "b"]},
        })
        result = api_reports.get_report("classification_iris_balanced")
        self.assertEqual(result["confusion"], [[4, 2], [0, 6]])
        self.assertEqual(result["classes"], ["a", "b"])

    def test_lab_report_and_republish(self):
        task = "classification_flight_delays"
        self.assertIsNone(api_reports.get_report(task))
        path = "classification/flight_delays/lab.json"
        for name in ("RF", "GBT"):
            self.write(path, {"models": [{"name": name}]})
            self.assertEqual(api_reports.get_report(task)["models"], [{"name": name}])

    def test_station_uses_shared_weather_report(self):
        self.write("weather/cities/stations.json", {"horizons": [1, 7]})
        self.assertEqual(api_reports.get_report("forecasting_weather_27612"), {"horizons": [1, 7]})

    def test_regression_falls_back_to_report_if_results_invalid(self):
        self.write("regression/housing/results.json", {}).write_text("{", encoding="utf-8")
        self.write("regression/housing/report.json", {"mae": 0.3})
        self.assertEqual(api_reports.get_report("regression_housing"), {"mae": 0.3})

    def test_rejects_unknown_categories_and_path_components(self):
        for name in ("other", "weights_iris", "regression_../secret", "classification_/tmp"):
            self.assertEqual(api_reports._candidate_paths(name), [])
