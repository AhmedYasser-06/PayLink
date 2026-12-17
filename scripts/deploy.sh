#!/usr/bin/env bash
# Deploys the full stack locally. Keeps the running images as :previous so a failed deploy can roll back.
set -euo pipefail
cd "$(dirname "$0")/.."

# Tag what is running now (our own paylink-* images only) as :previous
for svc in $(docker compose config --services); do
  cid=$(docker compose ps -q "$svc")
  [ -n "$cid" ] || continue
  img=$(docker inspect -f '{{.Config.Image}}' "$cid")
  case "$img" in
    paylink-*) docker tag "$(docker inspect -f '{{.Image}}' "$cid")" "${img%%:*}:previous" && echo "saved ${img%%:*}:previous" ;;
  esac
done

docker compose up -d --build

if ! bash scripts/healthcheck.sh; then
  echo "deploy failed health check, rolling back" >&2
  bash scripts/rollback.sh || echo "rollback failed too, see docs/deployment.md (manual rollback)" >&2
  exit 1
fi
echo "deploy ok"
