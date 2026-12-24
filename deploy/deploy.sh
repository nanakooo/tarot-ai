#!/usr/bin/env bash
# 牌语 · 宝塔/自有服务器一键部署
# 用法：
#   bash deploy.sh lite                 # 方案 A：轻量单服务（推荐 2核1G）
#   bash deploy.sh lite --with-swap     # 顺手加 2GB swap
#   bash deploy.sh full --with-swap     # 方案 B：完整四服务（务必加 swap 或升级内存）
set -euo pipefail

cd "$(dirname "$0")"
MODE="${1:-lite}"
SWAP="no"
WITH_SWAP="no"
for arg in "$@"; do
  [ "$arg" = "--with-swap" ] && WITH_SWAP="yes"
done

if [ "$MODE" != "lite" ] && [ "$MODE" != "full" ]; then
  echo "用法: bash deploy.sh [lite|full] [--with-swap]" >&2
  exit 1
fi

echo "==> 检查 Docker"
if ! command -v docker >/dev/null 2>&1; then
  echo "未检测到 Docker。请在宝塔「软件商店」安装 Docker 管理器，或执行：" >&2
  echo "  curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "当前 Docker 缺少 compose 插件，请升级 Docker 或安装 docker-compose-plugin" >&2
  exit 1
fi

echo "==> 检查配置文件"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "已生成 deploy/.env，请先填写 LLM_API_KEY（讯飞密钥）再重新运行本脚本。"
  echo "  vi /www/wwwroot/shike-meal-planner/deploy/.env"
  exit 2
fi
if ! grep -Eq '^LLM_API_KEY=.+' .env; then
  echo "警告：LLM_API_KEY 未填写，抽牌后无法连接解读模型。"
  echo "      填好密钥后执行 bash deploy.sh $MODE 即可重新启动。"
fi

MEM_MB=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)
echo "==> 物理内存: ${MEM_MB}MB"
if [ "$MODE" = "full" ] && [ "$MEM_MB" -lt 1800 ] && [ "$WITH_SWAP" = "no" ]; then
  echo "警告：完整架构在低于 2GB 内存时容易被 OOM 杀掉，建议加 --with-swap 或升级内存。" >&2
fi

if [ "$WITH_SWAP" = "yes" ]; then
  if [ "$(id -u)" != "0" ]; then
    echo "创建 swap 需要 root，请用 root 执行或去掉 --with-swap" >&2
    exit 1
  fi
  if [ ! -f /swapfile ]; then
    echo "==> 创建 2GB swap"
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    sysctl -w vm.swappiness=30 >/dev/null || true
  else
    swapon /swapfile 2>/dev/null || true
    echo "==> /swapfile 已存在，已启用"
  fi
fi

if [ "$MODE" = "lite" ]; then
  COMPOSE_FILE="docker-compose.yml"
else
  COMPOSE_FILE="docker-compose.full.yml"
fi

echo "==> 构建并启动（$COMPOSE_FILE）"
docker compose -f "$COMPOSE_FILE" up -d --build --remove-orphans

echo "==> 等待服务就绪"
WEB_PORT=$(grep -E '^WEB_PORT=' .env | cut -d= -f2 | tr -d ' "' || true)
if [ "$MODE" = "lite" ]; then WEB_PORT="${WEB_PORT:-80}"; else WEB_PORT="${WEB_PORT:-4173}"; fi
OK="no"
for i in $(seq 1 30); do
  if curl -fsS --max-time 3 "http://127.0.0.1:${WEB_PORT}/api/health" >/dev/null 2>&1; then
    OK="yes"
    break
  fi
  sleep 2
done

echo
echo "==> 容器状态"
docker compose -f "$COMPOSE_FILE" ps
echo
if [ "$OK" = "yes" ]; then
  echo "健康检查通过 ✅"
  echo "   本机访问: http://127.0.0.1:${WEB_PORT}"
  echo "   默认本机绑定，请通过 HTTPS 反向代理访问；显式 WEB_BIND=0.0.0.0 才能直接公网访问。"
  echo "   推荐做法: 宝塔新建站点 → 反向代理到 http://127.0.0.1:${WEB_PORT} → 申请 SSL"
else
  echo "健康检查未通过，请查看日志：docker compose -f $COMPOSE_FILE logs --tail=100" >&2
  exit 3
fi
echo
echo "常用命令："
echo "   查看日志: docker compose -f $COMPOSE_FILE logs -f"
echo "   重启:     bash deploy.sh $MODE"
echo "   停止:     docker compose -f $COMPOSE_FILE down"
