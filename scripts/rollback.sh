#!/usr/bin/env bash
# Puts the :previous images back as the compose image tags and restarts without building.
set -euo pipefail
cd "$(dirname "$0")/.."

for img in $(docker compose config --images | grep '^paylink-' | sort -u); do
  repo="${img%%:*}"
  if ! docker image inspect "$repo:previous" >/dev/null 2>&1; then
    echo "no $repo:previous image to roll back to (first deploy?)" >&2
    exit 1
  fi
  docker tag "$repo:previous" "$img"
  echo "restored $img from $repo:previous"
done

docker compose up -d --no-build
bash scripts/healthcheck.sh
echo "rollback ok"
