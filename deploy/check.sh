#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
MODE="${1:-lite}"
[ "$MODE" = "full" ] && FILE="docker-compose.full.yml" || FILE="docker-compose.yml"
WEB_PORT=$(grep -E '^WEB_PORT=' .env 2>/dev/null | cut -d= -f2 | tr -d ' "' || true)
WEB_PORT="${WEB_PORT:-80}"
echo "=== 容器状态 ==="
docker compose -f "$FILE" ps
echo
echo "=== /api/health ==="
curl -sS --max-time 5 "http://127.0.0.1:${WEB_PORT}/api/health" || echo "无响应"
echo
echo "=== 最近日志 ==="
docker compose -f "$FILE" logs --tail=30
