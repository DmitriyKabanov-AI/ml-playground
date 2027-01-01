"""Read reports published by the notebooks under models/artifacts."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional

PROJECT_ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = PROJECT_ROOT / "models" / "artifacts"


def _read_json(p: Path) -> Optional[dict]:
    try:
        with p.open("r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _candidate_paths(task: str) -> list[Path]:
    match = re.fullmatch(r"(classification|regression|forecasting)_([a-zA-Z0-9_]+)", task)
    if not match:
        return []
    cat, tail = match.groups()
    if cat == "forecasting" and re.fullmatch(r"weather(?:_\d+)?", tail):
        return [ARTIFACTS / "weather" / "cities" / "stations.json"]
    names: list[str] = [tail]
    if cat == "classification" and "_" in tail:
        names.append(tail.rsplit("_", 1)[0])

    out: list[Path] = []
    for name in names:
        # Keep the existing API shape for projects with a dedicated results file.
        for fname in ("results.json", "report.json"):
            out.append(ARTIFACTS / cat / name / fname)
        if cat == "classification":
            out.append(ARTIFACTS / cat / name / "lab.json")
    return out


def _parse_confusion(raw: Any) -> list[list[int]]:
    if not raw:
        return []
    if isinstance(raw[0], list):
        return [[int(x) for x in row] for row in raw]
    return [[int(x) for x in str(row).split()] for row in raw]


def _normalize_classification(raw: dict) -> dict:
    src = raw.get("classification", raw)
    return {
        "classes": src.get("classes", []),
        "features": src.get("features", []),
        "confusion": _parse_confusion(src.get("confusion", [])),
        "models": src.get("models", []),
        "roc": src.get("roc", []),
        "importance": src.get("importance", []),
        "cv": src.get("cv", []),
        "points": src.get("points", []),
    }


def get_report(task: str) -> Optional[dict[str, Any]]:
    for p in _candidate_paths(task):
        data = _read_json(p)
        if isinstance(data, dict) and data:
            cat = task.split("_", 1)[0]
            if cat == "classification":
                return _normalize_classification(data)
            return data  # regression / forecasting — pass-through
    return None
