#!/usr/bin/env bash
# 牌语 · 服务器端一键更新
# 用法：cd /www/wwwroot/shike-meal-planner/deploy && bash update.sh
# 前置：已把 shike-update.zip 上传到 /www/wwwroot/ 并用宝塔解压（覆盖同名文件）。
# 注意：更新包不含 .env，服务器原有密钥配置会被保留。
set -euo pipefail
cd "$(dirname "$0")"

APP_DIR="$(cd .. && pwd)"
echo "应用目录: $APP_DIR"

if [ ! -f .env ]; then
  echo "错误：deploy/.env 不存在。更新包不含密钥，需保留服务器原文件。" >&2
  echo "      从更新前的配置备份恢复，或按 .env.example 重新填写 LLM_API_KEY。" >&2
  exit 1
fi
if ! grep -Eq '^LLM_API_KEY=.+' .env; then
  echo "警告：LLM_API_KEY 为空，抽牌后将无法连接解读模型。" >&2
fi

echo "==> 预检：Dockerfile.lite 是否收录了全部后端模块"
# 新版轻量镜像使用正式 agent/app 源码和 React 构建，不再使用旧 preview_app/knowledge.py。
for rel in agent/app/main.py agent/app/catalog.py agent/app/routes/chat.py agent/requirements.txt knowledge/cards_seed.json frontend/package-lock.json frontend/src/App.jsx preview_app/main.py preview_app/data/tarot_kb.db; do
  if [ ! -f "$APP_DIR/$rel" ]; then echo "更新包缺少 $rel" >&2; exit 2; fi
done

# 本脚本在解压源码后执行，当前文件不是旧版本的可靠备份。
echo "==> 请确认解压前已保留旧源码、配置和数据库备份"

echo "==> 重建镜像并启动（容器监听 3000，宿主端口由 WEB_PORT 控制）"
docker compose -f docker-compose.yml up -d --build --force-recreate --remove-orphans

PORT="$(grep -E '^WEB_PORT=' .env | cut -d= -f2 | tr -d ' "' || true)"
PORT="${PORT:-80}"
echo "==> 等待 http://127.0.0.1:${PORT}/api/health"
OK=no
for i in $(seq 1 45); do
  if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then OK=yes; break; fi
  sleep 2
done

echo
docker compose -f docker-compose.yml ps
echo
if [ "$OK" = yes ]; then
  curl -sS "http://127.0.0.1:${PORT}/api/health"; echo
  echo "更新完成 ✅  本机检查: http://127.0.0.1:${PORT}/api/health"
  # 代码里已带走新的兜底 SQLite 库，但线上走的是 MySQL：牌义修正必须单独导入才生效。
  if [ -f kb_supplement.sql ] && grep -qE '^KB_DRIVER=(mysql|auto)' .env 2>/dev/null; then
    echo
    echo "⚠️  线上用 MySQL，本次更新包含牌义修正，还需导入一次补充 SQL："
    echo "    mysql -u shike_tarot_kb -p shike_tarot_kb < $(pwd)/kb_supplement.sql"
    echo "    （或在宝塔 phpMyAdmin 选中 shike_tarot_kb 后导入 deploy/kb_supplement.sql）"
  fi
else
  echo "健康检查未通过 ❌" >&2
  echo "---- 容器最近 60 行日志 ----" >&2
  docker compose -f docker-compose.yml logs --tail=60 2>&1 | tail -n 60 >&2 || true
  echo "查看日志: docker compose -f docker-compose.yml logs --tail=100" >&2
  echo "回滚：使用解压前的完整源码备份恢复后重新构建；不要删除数据库卷。" >&2
  exit 3
fi
