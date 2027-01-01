"""Verify the frontend's task list and notebook paths without running training."""
import ast
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOKS = ROOT / "models" / "notebooks"
ARTIFACTS = ROOT / "models" / "artifacts"
# The UI uses short tab names. Persisted task IDs also name the project folders.
TABS = {
    "classification": {
        "flights": "flight_delays",
        "iris": "iris",
        "accidents": "accident_severity",
        "arxiv": "arxiv_multilabel",
        "yelp": "yelp_reviews",
        "hierarchical": "amazon_hierarchical",
    },
    "regression": {"property": "housing", "diamonds": "outliers", "walmart": "walmart"},
}


def code_cells(path):
    for cell in json.loads(path.read_bytes())["cells"]:
        if cell["cell_type"] == "code":
            yield ast.parse("".join(cell["source"]), filename=str(path))


class ProjectLayoutTests(unittest.TestCase):
    def test_projects_match_frontend(self):
        page = (ROOT / "frontend/app/page.tsx").read_text(encoding="utf-8")
        for group, tabs in TABS.items():
            with self.subTest(group=group):
                self.assertEqual(set(re.findall(rf"/{group}\?tab=(\w+)", page)), set(tabs))
                projects = {p.parent.name for p in (NOTEBOOKS / group).glob("*/*.ipynb")}
                self.assertEqual(projects, set(tabs.values()))
        self.assertIn("/weather?page=", page)
        self.assertEqual({p.parent.name for p in (NOTEBOOKS / "forecasting").glob("*/*.ipynb")}, {"weather"})

    def test_notebooks_parse_and_resolve_output_paths(self):
        paths = sorted(NOTEBOOKS.glob("*/*/*.ipynb"))
        self.assertEqual(len(paths), 14)
        for path in paths:
            with self.subTest(notebook=path.name):
                category, slug, _ = path.relative_to(NOTEBOOKS).parts
                # Select only the root finder and path declarations, never data or model code.
                bindings = {"Path": Path, "PROJECT": ROOT}
                for tree in code_cells(path):
                    for stmt in tree.body:
                        if isinstance(stmt, ast.FunctionDef) and stmt.name == "find_project_root":
                            exec(compile(ast.Module([stmt], []), str(path), "exec"), bindings)
                        if isinstance(stmt, ast.Assign) and isinstance(stmt.targets[0], ast.Name):
                            name = stmt.targets[0].id
                            if name in {"TASK", "ART_DIR", "ARTIFACTS_DIR", "MODEL_DIR"}:
                                bindings[name] = eval(compile(ast.Expression(stmt.value), str(path), "eval"), bindings)
                self.assertEqual(bindings["find_project_root"](path.parent), ROOT)
                if category == "forecasting":
                    if "spark" in path.stem:
                        self.assertEqual(bindings["ARTIFACTS_DIR"], ARTIFACTS / "weather/cities")
                else:
                    self.assertEqual(bindings["TASK"], slug)
                    self.assertEqual(bindings["ART_DIR"], ARTIFACTS / category / slug)
                    self.assertEqual(bindings["MODEL_DIR"], ARTIFACTS / "weights" / category / slug)

    def test_public_index_links_resolve(self):
        index = json.loads((ARTIFACTS / "index.json").read_bytes())
        self.assertTrue(index["tasks"])
        for task in index["tasks"]:
            with self.subTest(task=task["id"]):
                report = Path(task["report"])
                self.assertEqual(report.parts[0], "artifacts")
                self.assertTrue((ROOT / "models" / report).is_file())
                self.assertTrue((ROOT / "models" / task["charts_dir"]).is_dir())
                if task["id"] == "weather_forecasting":
                    self.assertEqual(report.as_posix(), "artifacts/weather/cities/leaderboards.json")
                else:
                    self.assertTrue((NOTEBOOKS / Path(*report.parts[1:-1])).is_dir())

    def test_report_and_weight_folders_belong_to_current_projects(self):
        for root in (ARTIFACTS, ARTIFACTS / "weights"):
            for folder in root.glob("*/*"):
                if not folder.is_dir() or folder.parent.name == "weights":
                    continue
                with self.subTest(folder=folder):
                    project = folder.relative_to(root)
                    if project == Path("weather/cities"):
                        project = Path("forecasting/weather")
                    self.assertTrue(any((NOTEBOOKS / project).glob("*.ipynb")))

    def test_weather_console_files(self):
        for name in ("cities", "stations", "leaderboards"):
            self.assertTrue(json.loads((ARTIFACTS / "weather/cities" / f"{name}.json").read_bytes()))
