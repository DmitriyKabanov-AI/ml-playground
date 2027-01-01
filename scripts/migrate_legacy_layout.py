"""Copy active server results into a fresh checkout, leaving the old tree intact.

Run after stopping ML Playground and before replacing its project directory.
The source stays available as a backup, including unused projects.
"""
from pathlib import Path
import argparse
import json
import shutil
import subprocess


def copy_item(source: Path, destination: Path) -> None:
    if source.is_symlink():
        raise ValueError(f"Refusing a symbolic link as a migration source: {source}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    if source.is_dir():
        destination.mkdir(exist_ok=True)
        # GNU cp preserves times, permissions and relative links; use reflinks
        # on supporting Linux filesystems to avoid copying large model files.
        subprocess.run(["cp", "-a", "--reflink=auto", str(source) + "/.",
                        str(destination) + "/"], check=True)
    elif source.is_file():
        subprocess.run(["cp", "-a", "--reflink=auto", str(source), str(destination)], check=True)


def copy_project(source: Path, destination: Path) -> None:
    # Each Spark pipeline or versioned explorer directory must come from
    # one source. Never combine files from different runs in that directory.
    if source.is_symlink() or destination.is_symlink():
        raise ValueError(f"Unexpected linked project folder: {source} -> {destination}")
    for item in sorted(source.iterdir()):
        if item.is_symlink():
            print(f"Skipped linked artifact (retained in old project): {item}")
            continue
        dest = destination / item.name
        if dest.is_symlink():
            raise ValueError(f"Unexpected linked destination: {dest}")
        if item.is_dir() and dest.is_dir():
            shutil.rmtree(dest)
        copy_item(item, dest)


def project_paths(root: Path):
    notebooks = root / "models/notebooks"
    for category in ("classification", "regression", "forecasting"):
        for project in sorted((notebooks / category).glob("*")):
            if project.is_dir() and any(project.glob("*.ipynb")):
                yield Path(category) / project.name


def public_path(value):
    if not isinstance(value, str):
        return None
    path = Path(value.replace("\\", "/"))
    if path.parts[:2] == ("models", "artifacts"):
        path = Path(*path.parts[1:])
    if path.parts[:1] != ("artifacts",) or ".." in path.parts:
        return None
    return path


def merge_index(source, target, active):
    index_path = target / "models/artifacts/index.json"
    current = json.loads(index_path.read_text(encoding="utf-8-sig"))
    entries = {}
    valid_projects = {Path("artifacts") / project for project in active}
    # The current weather console consumes weather/cities, not the old
    # RusWeather-GF report in forecasting/weather.
    valid_projects.discard(Path("artifacts/forecasting/weather"))
    valid_projects.add(Path("artifacts/weather/cities"))

    indexes = [current]
    for path in (source / "artifacts/index.json", source / "models/artifacts/index.json"):
        if path.is_file():
            try:
                indexes.append(json.loads(path.read_text(encoding="utf-8-sig")))
            except ValueError:
                print(f"Skipped invalid index (retained in old project): {path}")
    for index in indexes:
        if not isinstance(index, dict):
            continue
        for entry in index.get("tasks", []):
            if not isinstance(entry, dict):
                continue
            path = public_path(entry.get("report"))
            charts = public_path(entry.get("charts_dir"))
            if path is None or charts is None:
                continue
            project = Path(*path.parts[:3])
            if project not in valid_projects:
                continue
            if not (target / "models" / path).is_file() or not (target / "models" / charts).is_dir():
                continue
            entry = dict(entry, report=path.as_posix(), charts_dir=charts.as_posix())
            if "lab" in entry:
                lab = public_path(entry["lab"])
                if lab is not None and (target / "models" / lab).is_file():
                    entry["lab"] = lab.as_posix()
                else:
                    entry.pop("lab")
            entries[project] = entry
    current["tasks"] = list(entries.values())
    index_path.write_text(json.dumps(current, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def migrate(source: Path, target: Path):
    source, target = source.resolve(), target.resolve()
    if source == target or source in target.parents or target in source.parents:
        raise ValueError("The source and fresh checkout must be separate project directories.")
    if not (source / "docker-compose.yml").is_file() or not (source / ".env").is_file():
        raise ValueError("The source must be an ML Playground installation with .env")
    active = list(project_paths(target))
    if not active or not (target / "tests/test_spark.py").is_file():
        raise ValueError("The destination does not contain the new project structure.")

    for name in (".env", "data", "spark-state"):
        path = source / name
        if path.exists():
            copy_item(path, target / name)

    for project in active:
        if project.parts[0] == "forecasting":
            continue
        for relative, destination in (
            (Path("artifacts") / project, Path("models/artifacts") / project),
            (Path("models") / project, Path("models/artifacts/weights") / project),
            (Path("models/artifacts") / project, Path("models/artifacts") / project),
            (Path("models/artifacts/weights") / project, Path("models/artifacts/weights") / project),
        ):
            if (source / relative).is_dir():
                print(f"{relative} -> {destination}", flush=True)
                copy_project(source / relative, target / destination)
    for relative in ("artifacts/weather/cities", "models/artifacts/weather/cities"):
        if (source / relative).is_dir():
            copy_project(source / relative, target / "models/artifacts/weather/cities")
    merge_index(source, target, active)
    print("Migration complete. The original project is intact.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    args = parser.parse_args()
    migrate(args.source, Path(__file__).resolve().parents[1])
