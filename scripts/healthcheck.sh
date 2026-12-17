#!/usr/bin/env bash
# Polls the app health endpoint for up to 60s (30 tries x 2s). Exit 0 when healthy.
url="${HEALTH_URL:-http://localhost:3000/health}"
for _ in $(seq 1 30); do
  if curl -fs "$url" | grep -q '"status":"ok"'; then
    echo "healthy: $url"
    exit 0
  fi
  sleep 2
done
echo "unhealthy after 60s: $url" >&2
exit 1
