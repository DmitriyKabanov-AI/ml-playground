import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.migrate_legacy_layout import migrate


class MigrationTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.old = Path(temporary.name) / "old"
        self.new = Path(temporary.name) / "new"

        def write(root, relative, value):
            path = root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(value, encoding="utf-8")

        self.write = write
        write(self.old, "docker-compose.yml", "services: {}")
        write(self.old, ".env", "TOKEN=server-value")
        write(self.old, "data/retained.csv", "one,two")
        write(self.old, "spark-state/events/log", "event")
        write(self.old, "artifacts/classification/iris/lab.json", '{"run": "old"}')
        write(self.old, "models/classification/iris/pipeline/old-part", "old")
        write(self.old, "models/artifacts/classification/iris/lab.json", '{"run": "current"}')
        write(self.old, "models/artifacts/weights/classification/iris/pipeline/current-part", "new")
        write(self.old, "artifacts/classification/credit_fraud/lab.json", "{}")
        write(self.old, "models/regression/retired/weights.pkl", "obsolete")
        write(self.old, "notebooks/unused.ipynb", "{}")
        write(self.old, "artifacts/index.json", json.dumps({"tasks": [
            {"id": "iris", "report": "artifacts/classification/iris/lab.json",
             "charts_dir": "artifacts/classification/iris"},
            {"id": "retired", "report": "artifacts/classification/credit_fraud/lab.json",
             "charts_dir": "artifacts/classification/credit_fraud"},
        ]}))
        write(self.new, "tests/test_spark.py", "")
        write(self.new, ".env", "TOKEN=repository-default")
        write(self.new, "models/notebooks/classification/iris/01.ipynb", "{}")
        write(self.new, "models/artifacts/index.json", '{"tasks": []}')

    def test_migration_preserves_current_results_and_original_source(self):
        migrate(self.old, self.new)
        self.assertEqual((self.new / ".env").read_text(), "TOKEN=server-value")
        self.assertTrue((self.new / "data/retained.csv").is_file())
        self.assertTrue((self.new / "spark-state/events/log").is_file())
        report = self.new / "models/artifacts/classification/iris/lab.json"
        self.assertEqual(json.loads(report.read_text()), {"run": "current"})
        pipeline = self.new / "models/artifacts/weights/classification/iris/pipeline"
        self.assertEqual([p.name for p in pipeline.iterdir()], ["current-part"])
        for path in ("artifacts", "notebooks", "models/regression",
                     "models/artifacts/classification/credit_fraud"):
            self.assertFalse((self.new / path).exists(), path)
        self.assertTrue((self.old / "models/regression/retired/weights.pkl").is_file())
        index = json.loads((self.new / "models/artifacts/index.json").read_text())
        self.assertEqual([task["id"] for task in index["tasks"]], ["iris"])

    def test_refuses_to_migrate_over_source(self):
        with self.assertRaises(ValueError):
            migrate(self.old, self.old)
