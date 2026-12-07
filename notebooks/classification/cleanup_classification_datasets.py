#!/usr/bin/env python3
"""Inventory/delete ONLY known dataset locations for the eight classification notebooks.
Default is preview. Run only after all training kernels using these datasets are stopped.
No recursive deletion of data/, models/, artifacts/, spark-state/ or global Kaggle cache.
"""
import argparse
import os
import re
import json
import shutil
from pathlib import Path

TASKS = {'iris','flight_delays','network_intrusion','accident_severity','arxiv_multilabel',
         'yelp_reviews','amazon_hierarchical','higgs_fuzzy'}
DATA_DIRS = {'iris','flight-delays','flight_delays','cicids2017','network-intrusion-dataset',
             'us-accidents','us_accidents','arxiv','yelp','yelp-dataset','amazon_hierarchical','higgs_fuzzy'}
PARQUET = {'flights_clean.parquet','intrusion_clean.parquet','accidents_clean.parquet','accidents_split_80_10_10.parquet'}
HANDLES = {('usdot','flight-delays'),('chethuhn','network-intrusion-dataset'),
           ('sobhanmoosavi','us-accidents'),('cornell-university','arxiv'),('yelp-dataset','yelp-dataset')}
ENV_PATHS = ('ARXIV_JSON','YELP_JSON','AMAZON_HIERARCHICAL_DIR','HIGGS_DIR','HIGGS_FILE','CICIDS_KAGGLE_HANDLE','KAGGLEHUB_CACHE')
# Known raw filenames, not generic names like data.csv, train.csv, model.parquet or 1/.
EXACT_FILES = {'flights.csv','iris.csv','arxiv-metadata-oai-snapshot.json','yelp_academic_dataset_review.json',
               'higgs.csv','higgs.csv.gz','meta_amazon_fashion.jsonl.gz','meta_office_products.jsonl.gz',
               'meta_software.jsonl.gz','meta_amazon_fashion.jsonl','meta_office_products.jsonl','meta_software.jsonl'}
RAW_RE = re.compile(r'^(?:us_accidents(?:_[a-z0-9_-]+)?\.csv(?:\.gz)?|(?:monday|tuesday|wednesday|thursday|friday)-workinghours[^/]*\.csv(?:\.gz)?|arxiv-metadata-oai-snapshot\.json\.gz|yelp_academic_dataset_review\.json(?:l)?\.(?:gz|zst|bz2|xz)|yelp_normalized_[a-f0-9]+\.jsonl)$',re.I)
PROTECTED_NAMES = {'lab.json','report.json','results.json','index.json','manifest.json','metrics_all_models.csv','metadata','lab_best','artifacts','models','.git'}
PROTECTED_SUFFIX = {'.joblib','.pkl','.pickle','.onnx','.pt','.pth','.safetensors','.h5','.keras','.ckpt','.npz'}


def real_no_link(p):
    p = Path(os.path.abspath(p))
    # Reject symlinks at any component, even if they resolve inside the allowed tree.
    return p.exists() and not any(q.is_symlink() for q in (p,*p.parents))


def check_tree(p):
    if not real_no_link(p):
        return 'symlink or missing path'
    if p.name.lower() in PROTECTED_NAMES or p.suffix.lower() in PROTECTED_SUFFIX:
        return 'protected artifact/model name'
    if not p.is_dir():
        return None
    if os.path.ismount(p):
        return 'mount point'
    for root, dirs, files in os.walk(p, followlinks=False):
        for name in dirs + files:
            q = Path(root) / name
            if q.is_symlink() or os.path.ismount(q):
                return f'symlink/mount inside: {q}'
            if name.lower() in PROTECTED_NAMES or q.suffix.lower() in PROTECTED_SUFFIX:
                return f'possible artifact/model inside: {q}'
    return None


def disk_bytes(p):
    if p.is_file():
        return p.stat().st_blocks * 512
    total = 0
    for root, _, files in os.walk(p, followlinks=False):
        for f in files:
            try:
                total += (Path(root)/f).lstat().st_blocks * 512
            except FileNotFoundError:
                pass
    return total


def known_file(p):
    s=p.name.lower()
    if s.endswith('.part'):
        s=s[:-5]
    return s in EXACT_FILES or bool(RAW_RE.fullmatch(s))


def inventory(project, container_only):
    candidates = set()
    manual = set()
    bases = []
    cache_roots = set()
    env = {k: os.environ[k] for k in ENV_PATHS if os.environ.get(k)}
    if not container_only:
        bases = [project/'data', project/'data/spark_cache', project/'models/.spark_cache',
                 project/'spark-state/events/spark_cache']
        # Only known cache trees; never scan all models or all artifacts.
        for base in bases:
            if not real_no_link(base) or not base.is_dir():
                continue
            for d in (base, base/'raw'):
                if not real_no_link(d) or not d.is_dir():
                    continue
                for p in d.iterdir():
                    if p.is_dir() and p.name.lower() in DATA_DIRS | PARQUET | TASKS:
                        candidates.add(p)
                    elif p.is_file() and known_file(p):
                        candidates.add(p)
                    elif p.name.lower() in ('airlines.csv','airports.csv'):
                        # Companion tables are only removed automatically inside a task-specific directory.
                        manual.add(p)
            # Old Amazon vector runs and new per-run directories, only named task + UUID.
            for task in TASKS:
                task_root = base/'classification_runs'/task
                if real_no_link(task_root) and task_root.is_dir():
                    for p in task_root.iterdir():
                        if not p.is_dir() or not re.fullmatch(r'[0-9a-f]{32}',p.name) or p.is_symlink():
                            continue
                        try:
                            marker = json.loads((p/'.classification_run.json').read_text(encoding='utf-8'))
                            if marker == {'task':task,'run_id':p.name}:
                                candidates.add(p)
                            else:
                                manual.add(p)
                        except (OSError,ValueError):
                            manual.add(p)
            cache_roots.add(base/'kagglehub')
            # Detect exact filenames inside old copied version dirs or other nonstandard placements.
            # Such paths require review, and are not added to deletion automatically.
            for root, dirs, files in os.walk(base, followlinks=False):
                dirs[:] = [d for d in dirs if d.lower() not in PROTECTED_NAMES and not (Path(root)/d).is_symlink()]
                for name in files:
                    p=Path(root)/name
                    if known_file(p): manual.add(p)
        # Read only dataset path assignments from .env; never source the file or print credentials.
        dotenv = project/'.env'
        if dotenv.is_file():
            for line in dotenv.read_text(encoding='utf-8',errors='replace').splitlines():
                match=re.match(r'^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$',line)
                if match and match[1] in ENV_PATHS and match[2]:
                    env.setdefault(match[1],match[2].strip('"\''))
        cache_roots.update([Path('/root/.cache/kagglehub'),Path.home()/'.cache/kagglehub'])
        if Path('/home').is_dir():
            cache_roots.update(p/'.cache/kagglehub' for p in Path('/home').iterdir() if p.is_dir() and not p.is_symlink())
    else:
        # Container-only cache. The /app and /opt/spark/data binds are handled on host.
        cache_roots.add(Path('/root/.cache/kagglehub'))
        cache_roots.add(Path.home()/'.cache/kagglehub')
    custom = env.get('KAGGLEHUB_CACHE')
    if custom:
        p=Path(custom).expanduser()
        if p.is_absolute() and real_no_link(p):
            # Custom paths are inventory-only unless already one of the known cache locations.
            if p not in cache_roots: manual.add(p)
    for cache in cache_roots:
        datasets=cache/'datasets'
        if not real_no_link(datasets) or not datasets.is_dir():
            continue
        for owner in datasets.iterdir():
            if owner.is_symlink() or not owner.is_dir():
                continue
            for ds in owner.iterdir():
                if (owner.name.lower(),ds.name.lower()) in HANDLES:
                    candidates.add(ds)
    # Avoid duplicates when an exact task directory already covers a file.
    candidates={p for p in candidates if not any(a in candidates for a in p.parents)}
    manual={p for p in manual if p not in candidates and not any(a in candidates for a in p.parents)}
    # Explicit file/dir overrides may be outside project; print them, do not delete them automatically.
    return sorted(candidates),sorted(manual),env


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--project',type=Path,default=Path('/opt/ml-playground'))
    ap.add_argument('--container-cache',action='store_true',help='Only private Kaggle cache inside ml-playground')
    ap.add_argument('--apply',action='store_true',help='Actually remove only explicitly allowed paths')
    args=ap.parse_args()
    if not args.container_cache and not (args.project/'docker-compose.yml').is_file():
        ap.error('Project root must contain docker-compose.yml')
    candidates,manual,env=inventory(args.project.resolve(),args.container_cache)
    allowed=[]; total=0
    for p in candidates:
        problem=check_tree(p)
        if problem:
            print('SKIP:',p,'|',problem)
            continue
        size=disk_bytes(p); total+=size; allowed.append(p)
        print('DELETE' if args.apply else 'WOULD DELETE',f'{size/1024**3:9.3f} GiB',p)
    print(f'\nAllowed paths: {len(allowed)} | approximate allocated space: {total/1024**3:.3f} GiB')
    if manual:
        print('\nREVIEW ONLY (never automatically deleted):')
        for p in manual: print(p)
    if env:
        print('\nDataset overrides (review only, no automatic deletion):')
        for k,v in sorted(env.items()): print(k,'=',v)
    if not args.apply:
        print('\nPreview only. Stop all training kernels, review the list, then repeat with --apply.')
        return
    for p in allowed:
        problem=check_tree(p)
        if problem:
            raise RuntimeError(f'Path changed after preview: {p}: {problem}')
        if p.is_dir(): shutil.rmtree(p)
        else: p.unlink()
        print('REMOVED:',p)
    print('Finished. Model weights, artifacts, DB, Docker volumes and other task datasets were not targeted.')

if __name__=='__main__': main()
