"""Synchronize model manifests with PostgreSQL, preserving prediction history.

    docker compose exec ml python -m scripts.register_models
"""
from contextlib import closing
import json
import os
from pathlib import Path

import psycopg2
from psycopg2.extras import Json


def get_conn():
    return psycopg2.connect(
        host=os.environ.get("DB_HOST", "db"),
        port=int(os.environ.get("DB_PORT", 5432)),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        dbname=os.environ["DB_NAME"],
    )


WEIGHTS = Path(__file__).resolve().parents[1] / "models" / "artifacts" / "weights"
CATEGORIES = ("classification", "regression", "forecasting")


def read_manifests(root: Path):
    # Only the top level of a task contains registry entries. Nested Spark
    # directories can contain arbitrary metadata, including manifest.json.
    for category in CATEGORIES:
        for path in sorted((root / category).glob("*/*.json")):
            if path.name.startswith(".") or path.parent.name.startswith("."):
                continue
            try:
                meta = json.loads(path.read_text(encoding="utf-8-sig"))
            except (OSError, ValueError) as exc:
                raise ValueError(f"Не удалось прочитать {path}: {exc}") from exc
            if isinstance(meta, dict) and meta.get("model"):
                yield path, meta


def build_task(meta: dict, json_path: Path) -> str:
    category = json_path.parent.parent.name
    task = f"{category}_{json_path.parent.name}"
    if category == "forecasting" and meta.get("station") is not None:
        task += f"_{meta['station']}"
    return task


def model_file(meta: dict, json_path: Path) -> Path:
    # Notebooks write a stable model filename next to a timestamped JSON.
    # Older metadata can contain Windows separators or the former root.
    declared = meta.get("model_path") or meta.get("spark_model")
    if declared:
        name = Path(str(declared).replace("\\", "/")).name
        if name in {"", ".", ".."}:
            raise ValueError(f"Некорректный путь модели в {json_path}")
        return json_path.with_name(name)
    return json_path.with_suffix(".joblib")


def extract_metrics(meta: dict) -> dict:
    m = meta.get("metrics")
    if isinstance(m, dict) and m:
        return {k: v for k, v in m.items() if isinstance(v, (int, float))}

    m = meta.get("metrics_at_optimal")
    if isinstance(m, dict) and m:
        return {k: v for k, v in m.items() if isinstance(v, (int, float))}

    out = {}
    mae = meta.get("mae_rf_by_horizon")
    if isinstance(mae, dict) and mae:
        out["mae_avg"] = sum(mae.values()) / len(mae)
    sk = meta.get("skill_rf_by_horizon")
    if isinstance(sk, dict) and sk:
        out["skill_avg"] = sum(sk.values()) / len(sk)
    return out


def register_dataset(cur, task: str, meta: dict) -> int:
    version = str(meta.get("version") or meta.get("saved_at", "unknown"))[:10]
    name = str(meta.get("dataset") or meta.get("station_label") or task)

    # UPSERT: одна строка на (name, version). Разные модели одной задачи
    # переиспользуют один и тот же датасет.
    cur.execute("""
        INSERT INTO datasets (name, version, path, meta)
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (name, version) DO NOTHING
    """, (name, version, meta.get("dataset_path"), Json({})))

    cur.execute("""
        SELECT id FROM datasets WHERE name = %s AND version = %s
    """, (name, version))
    row = cur.fetchone()
    if row is None:
        # сюда мы попасть не должны, но пусть будет явная ошибка
        raise RuntimeError(f"Не удалось получить dataset id для ({name}, {version})")
    return row[0]


def register_model(cur, task: str, meta: dict, json_path: Path):
    model_name = str(meta.get("model") or json_path.stem)
    model_path = str(model_file(meta, json_path))
    metrics = extract_metrics(meta)
    params = meta.get("params") or {}
    version = str(meta.get("saved_at") or json_path.stem)[:19]

    dataset_id = register_dataset(cur, task, meta)
    extra_meta = {k: v for k, v in meta.items()
                  if k not in ("metrics", "params", "metrics_at_optimal")}

    # Match the existing registry key, including records from before the move.
    # Reuse the id so the foreign keys in predictions remain valid.
    cur.execute("""
        UPDATE models SET dataset_id=%s, path=%s, metrics=%s, params=%s,
                          meta=%s, status='inactive'
        WHERE task=%s AND name=%s AND version=%s
        RETURNING id
    """, (dataset_id, model_path, Json(metrics), Json(params), Json(extra_meta),
          task, model_name, version))
    existing = cur.fetchone()
    if existing:
        return existing[0]

    cur.execute("""
        INSERT INTO models
            (task, name, dataset_id, path, metrics, params, meta, status, version)
        VALUES (%s, %s, %s, %s, %s, %s, %s, 'inactive', %s)
        RETURNING id
    """, (task, model_name, dataset_id, model_path,
          Json(metrics), Json(params), Json(extra_meta), version))
    return cur.fetchone()[0]


def pick_active_models(cur):
    rules = {
        "classification": ("f1_macro",  "DESC"),
        "regression":     ("rmse",      "ASC"),
        "forecasting":    ("skill_avg", "DESC"),
    }
    cur.execute("SELECT DISTINCT task FROM models WHERE status='inactive'")
    tasks = [r[0] for r in cur.fetchall()]

    for task in tasks:
        metric = direction = None
        for prefix, (m, d) in rules.items():
            if task.startswith(prefix):
                metric, direction = m, d
                break
        if metric is None:
            continue

        sql = f"""
            SELECT id FROM models
            WHERE task=%s AND status='inactive' AND metrics ? %s
            ORDER BY (metrics->>%s)::float {direction}, id
            LIMIT 1
        """
        cur.execute(sql, (task, metric, metric))
        row = cur.fetchone()
        if not row:
            continue
        best_id = row[0]
        cur.execute("UPDATE models SET status='active' WHERE id=%s", (best_id,))
        print(f"  [{task:40s}] active = id {best_id:3d} ({metric} {direction})")


def sync_registry(cur, manifests):
    """Refresh in a single transaction. An empty mount must not reset the DB."""
    if not manifests:
        raise ValueError("Нет метаданных моделей. Проверьте models/artifacts/weights")
    cur.execute("LOCK TABLE models IN SHARE ROW EXCLUSIVE MODE")
    cur.execute("UPDATE models SET status='archived' WHERE status IN ('active', 'inactive')")
    for path, meta in manifests:
        task = build_task(meta, path)
        register_model(cur, task, meta, path)
    pick_active_models(cur)


def main():
    manifests = list(read_manifests(WEIGHTS))
    print(f"Найдено JSON-метаданных: {len(manifests)}")
    with closing(get_conn()) as conn, conn, conn.cursor() as cur:
        sync_registry(cur, manifests)


if __name__ == "__main__":
    main()
