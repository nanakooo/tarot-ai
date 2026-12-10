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
  echo "      从 preview_app.bak.* 同级的备份恢复，或按 .env.example 重新填写 LLM_API_KEY。" >&2
  exit 1
fi
if ! grep -Eq '^LLM_API_KEY=.+' .env; then
  echo "警告：LLM_API_KEY 为空，抽牌后将无法连接解读模型。" >&2
fi

echo "==> 备份当前 preview_app"
TS="$(date +%Y%m%d-%H%M%S)"
BAK="$APP_DIR/preview_app.bak.$TS"
cp -a "$APP_DIR/preview_app" "$BAK"
ls -dt "$APP_DIR"/preview_app.bak.* 2>/dev/null | tail -n +4 | xargs -r rm -rf
echo "备份: $BAK"

echo "==> 重建镜像并启动（host 网络，直接监听 80）"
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
  echo "更新完成 ✅  公网访问: http://39.106.174.56/"
else
  echo "健康检查未通过 ❌" >&2
  echo "查看日志: docker compose -f docker-compose.yml logs --tail=100" >&2
  echo "回滚：rm -rf $APP_DIR/preview_app && cp -a $BAK $APP_DIR/preview_app" >&2
  echo "      cd $APP_DIR/deploy && bash deploy.sh lite" >&2
  exit 3
fi
