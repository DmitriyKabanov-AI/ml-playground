#!/usr/bin/env bash
# Run from a fresh clone located alongside the existing installation.
set -Eeuo pipefail

root="$(realpath -e -- "${1:-/opt/ml-playground}")"
stage="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
if [[ "$root" == "$stage" || "$root" == "/" || "$stage" == "$root/"* || "$root" == "$stage/"* ]]; then
    echo "Use a separate fresh checkout alongside the existing project." >&2
    exit 1
fi
test -f "$root/.env"
test -f "$root/docker-compose.yml"
test -f "$stage/tests/test_spark.py"
test -d "$stage/models/notebooks"
test -d "$stage/models/artifacts"
git -C "$stage" log -1 --oneline
test -z "$(git -C "$stage" status --porcelain --untracked-files=no)"

# Keep the existing Compose project name so its PostgreSQL and Jupyter
# named volumes remain attached even if COMPOSE_PROJECT_NAME was customized.
project="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' ml-db 2>/dev/null || true)"
project="${project:-$(basename -- "$root")}"
backup="${root}-backup-$(date +%Y%m%d-%H%M%S)-$$"
compose=(docker compose --project-name "$project" --project-directory "$root" --file "$root/docker-compose.yml" --profile spark)
services=(ml api web spark-worker spark-history spark-master)
stopped=0
swapped=0

recover() {
    code=$?
    if (( code != 0 )); then
        if (( stopped && ! swapped )); then
            if [[ ! -e "$root" && -d "$backup" ]]; then
                mv -T -- "$backup" "$root"
            fi
            if [[ -d "$root" ]]; then
                "${compose[@]}" start "${services[@]}" || true
            fi
        fi
        echo "Update failed. Check the preceding error. Paths: $root $stage $backup" >&2
    fi
}
trap recover EXIT

echo "Ensure all notebooks and Spark jobs in ML Playground have finished."
df -h "$root" "$stage"
"${compose[@]}" config --quiet
stopped=1
"${compose[@]}" stop "${services[@]}"

# Do not remove anything from the live tree until all required data is copied.
python3 "$stage/scripts/migrate_legacy_layout.py" --source "$root"
docker compose --project-name "$project" --project-directory "$stage" --file "$stage/docker-compose.yml" --profile spark config --quiet

# Move the complete former project out of the live path, including any
# untracked files, old notebooks, outputs, configs and local Git changes.
cd -- "$(dirname -- "$root")"
test ! -e "$backup"
mv -T -- "$root" "$backup"
mv -T -- "$stage" "$root"
swapped=1
echo "Old project backup: $backup"

cd -- "$root"
"${compose[@]}" build ml api spark-worker web
"${compose[@]}" up -d --no-build
"${compose[@]}" exec -T -w /app ml python -m unittest discover -s /app/tests -t /app -v
"${compose[@]}" ps
echo "Backup preserved at $backup. Do not remove it until the application is verified."
