#!/usr/bin/env python3
"""Удаление только Network Intrusion/HIGGS и старых имён перенумерованных notebook.
По умолчанию dry run; запускать после распаковки архива в существующий проект.
"""
import argparse
import json
import os
from pathlib import Path
import shutil

TASKS = ("network_intrusion", "higgs_fuzzy")
RENAME = {
    "04_accident_severity_multiclass.ipynb": "03_accident_severity_multiclass.ipynb",
    "05_arxiv_multilabel.ipynb": "04_arxiv_multilabel.ipynb",
    "06_yelp_reviews_ordinal.ipynb": "05_yelp_reviews_ordinal.ipynb",
    "07_hierarchical_amazon.ipynb": "06_hierarchical_amazon.ipynb",
}
RETIRED = ("03_network_intrusion.ipynb", "08_fuzzy_higgs.ipynb")
PATHS = [
    "frontend/app/network-intrusion",
    "frontend/app/fuzzy",
    "frontend/components/intrusion",
    "frontend/components/classification/FuzzyPage.tsx",
    "frontend/components/classification/HiggsCollisionLaboratory.tsx",
    "frontend/components/classification/HiggsEventSpace.tsx",
    "frontend/public/higgs-collision-worker.js",
    "frontend/out/network-intrusion",
    "frontend/out/fuzzy",
    "frontend/out/network-intrusion.html",
    "frontend/out/fuzzy.html",
]
for task in TASKS:
    PATHS += [
        f"artifacts/classification/{task}",
        f"models/classification/{task}",
        f"data/spark_cache/classification_runs/{task}",
        f"data/{task}",
        f"data/spark_cache/{task}",
    ]
PATHS += ["data/HIGGS.csv.gz", "data/HIGGS.csv",
          "data/spark_cache/intrusion_clean.parquet"]

def checked(root, relative):
    p = root / relative
    # Не следовать симлинкам/ junction в родительских папках.
    if not p.parent.resolve().is_relative_to(root):
        raise RuntimeError(f"Вне проекта: {p}")
    return p

def link(p):
    return p.is_symlink() or getattr(p, "is_junction", lambda: False)()

def size(p):
    if link(p):
        return 0
    if p.is_file():
        return p.stat().st_size
    total = 0
    for folder, dirs, files in os.walk(p, followlinks=False):
        dirs[:] = [d for d in dirs if not link(Path(folder)/d)]
        for f in files:
            fp = Path(folder)/f
            if not link(fp):
                total += fp.stat().st_size
    return total

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--apply", action="store_true", help="Подтвердить удаление")
    args = parser.parse_args()
    root = args.project.resolve()
    nb = root / "notebooks/classification"
    if not (root/"docker-compose.yml").is_file() or not (root/"frontend/app/page.tsx").is_file():
        parser.error("Укажите корень существующего ML Playground")
    for new in RENAME.values():
        p = nb/new
        if not p.is_file():
            parser.error(f"Сначала распакуйте обновление: нет {p}")
        json.loads(p.read_text(encoding="utf-8-sig"))
    names = list(RETIRED) + list(RENAME)
    targets = PATHS + [f"notebooks/classification/{n}" for n in names]
    targets += [f"notebooks/classification/.ipynb_checkpoints/{Path(n).stem}-checkpoint.ipynb" for n in names]
    paths = []
    for rel in targets:
        p = checked(root, rel)
        if p.exists() or link(p):
            if link(p) or not p.resolve().is_relative_to(root):
                print(f"SKIP (link/junction): {rel}")
                continue
            if p.is_dir():
                # Do not recurse into nested symlinks/junctions during deletion.
                for folder, ds, fs in os.walk(p, followlinks=False):
                    if any(link(Path(folder)/name) for name in ds+fs):
                        raise RuntimeError(f"Вложенная ссылка, требуется ручная проверка: {rel}")
            paths.append((p,size(p)))
    idx_path = checked(root, "artifacts/index.json")
    idx = None
    if idx_path.exists() and not link(idx_path):
        old = json.loads(idx_path.read_text(encoding="utf-8-sig"))
        if isinstance(old, dict) and isinstance(old.get("tasks"), list):
            new = [t for t in old["tasks"] if not (isinstance(t,dict) and t.get("id") in TASKS)]
            if len(new) != len(old["tasks"]):
                idx = {**old, "tasks":new}
                print("UPDATE artifacts/index.json (только две удаляемые задачи)")
    for p,n in paths:
        print(f"{'DELETE' if args.apply else 'WOULD DELETE'} {p.relative_to(root)}   {n:,} B")
    print(f"Объём файлов: {sum(n for _,n in paths):,} B. Фактическое освобождение диска может отличаться.")
    if not args.apply:
        print("Dry run: ничего не изменено. Завершите активные kernels/Spark-задачи, проверьте список, затем повторите с --apply.")
        return
    for p,_ in paths:
        if p.is_dir():
            shutil.rmtree(p)
        else:
            p.unlink()
    if idx is not None:
        tmp=idx_path.with_name("index.json.retired.tmp")
        with tmp.open("x", encoding="utf-8") as f:
            json.dump(idx,f,ensure_ascii=False,indent=2)
            f.write("\n")
        os.replace(tmp,idx_path)
    print("Готово. Пересоберите web: docker compose up -d --build --no-deps web")

if __name__ == "__main__":
    main()
