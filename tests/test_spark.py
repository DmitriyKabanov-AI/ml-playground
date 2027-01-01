from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import yaml

from spark import install_dependencies as installer

ROOT = Path(__file__).resolve().parents[1]
REQUIREMENTS = ROOT / "requirements.txt"


class ContainerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        config = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
        cls.services = config["services"]

    def test_spark_services_share_root_stage(self):
        dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        self.assertRegex(dockerfile, r"(?m)^FROM apache/spark:\S+ AS spark$")
        self.assertIn("install_dependencies.py spark /tmp/requirements.txt", dockerfile)
        for name in ("spark-master", "spark-worker", "spark-history"):
            build = self.services[name]["build"]
            self.assertEqual(build, {"context": ".", "dockerfile": "Dockerfile", "target": "spark"})

    def test_master_is_ready_before_workers_start(self):
        master = self.services["spark-master"]
        self.assertIn("7077", " ".join(master["healthcheck"]["test"]))
        for name in ("spark-worker", "spark-history"):
            self.assertEqual(self.services[name]["depends_on"]["spark-master"]["condition"],
                             "service_healthy")

    def test_bind_mounts_preserve_urls_and_worker_paths(self):
        for name in ("spark-master", "spark-worker", "api"):
            suffix = ":ro" if name == "api" else ""
            self.assertIn("./models/artifacts:/app/models/artifacts" + suffix, self.services[name]["volumes"])
        web = self.services["web"]
        self.assertIn("./models/artifacts:/usr/share/nginx/html/artifacts:ro", web["volumes"])
        self.assertTrue(any(v.startswith("/usr/share/nginx/html/artifacts/weights:ro") for v in web["tmpfs"]))

    def test_worker_packages_share_driver_constraints(self):
        with patch.object(installer.subprocess, "run") as run:
            installer.install("spark", REQUIREMENTS)
        packages = run.call_args_list[1].args[0]
        self.assertEqual(packages[:4], [sys.executable, "-m", "pip", "install"])
        driver = REQUIREMENTS.read_text(encoding="utf-8").splitlines()
        for spec in packages[4:]:
            self.assertIn(spec, driver)
        self.assertTrue(any(s.startswith("scikit-learn==") for s in packages))
        self.assertTrue(any(s.startswith("pyarrow>=") for s in packages))
        self.assertFalse(any(s.startswith(("uvicorn", "jupyter", "pyspark")) for s in packages))

    def test_missing_dependency_stops_the_build(self):
        with patch.object(Path, "read_text", return_value="numpy==2.1.3"):
            with self.assertRaisesRegex(ValueError, "scikit-learn"):
                installer.worker_requirements(REQUIREMENTS)

    def test_torch_cpu_is_installed_only_for_ml_and_spark(self):
        for target in ("api", "spark", "ml"):
            with self.subTest(target=target), patch.object(installer.subprocess, "run") as run:
                installer.install(target, REQUIREMENTS)
                commands = [call.args[0] for call in run.call_args_list]
                self.assertTrue(any("--no-deps" in cmd and "xgboost>=2.0" in cmd for cmd in commands))
                cpu = [cmd for cmd in commands if installer.TORCH in cmd]
                self.assertEqual(len(cpu), int(target != "api"))
                if cpu:
                    self.assertIn(installer.CPU_INDEX, cpu[0])
