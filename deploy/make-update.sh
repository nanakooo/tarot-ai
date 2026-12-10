#!/usr/bin/env bash
# 牌语 · 本地一键生成「服务器更新包」
# 用法（Windows Git Bash / macOS / Linux）: bash deploy/make-update.sh
# 产出: shike-update.zip（工作区根目录，并同步一份到 D:\shike-update.zip）
# 说明：会自动重新构建前端并同步到 preview_app/static；包内不含 .env / 任何密钥。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> 1/3 构建前端 (npm run build)"
( cd frontend && npm run build )

echo "==> 2/3 同步 frontend/dist -> preview_app/static（仅覆盖，不删除任何文件）"
mkdir -p preview_app/static
cp -R frontend/dist/. preview_app/static/

echo "==> 3/3 生成 shike-update.zip"
# 最终包统一落到 D:\shike-update.zip。若源码本身在 D 盘，直接写该文件，
# 避免应用目录里再多留一份同名 zip（上次误传应用目录里的包就栽在这）。
if [ -d /d ] && [ "${ROOT#/d/}" != "$ROOT" ]; then
  OUT="${UPDATE_ZIP_OUT:-/d/shike-update.zip}"
else
  OUT="${UPDATE_ZIP_OUT:-$ROOT/shike-update.zip}"
fi
python - "$ROOT" "$OUT" <<'PY'
import os, sys, zipfile
root, out = sys.argv[1], sys.argv[2]
files = []
for rel in [
    'preview_app/main.py',
    'preview_app/knowledge.py',
    'preview_app/requirements.txt',
    'preview_app/data/tarot_kb.db',
    'deploy/Dockerfile.lite',
    'deploy/docker-compose.yml',
    'deploy/deploy.sh',
    'deploy/update.sh',
    'deploy/README.md',
    'deploy/kb_schema_seed.sql',
    'knowledge/cards_seed.json',
]:
    p = os.path.join(root, rel)
    if not os.path.isfile(p):
        raise SystemExit('缺少文件: ' + rel)
    files.append(p)
# 只打 index.html 实际引用的 assets + 全部牌图，零删除、不清理任何目录。
# dist 里若残留历史构建的旧 JS/CSS，不会被带进包（避免线上加载到旧版）。
import re
static = os.path.join(root, 'frontend', 'dist')
index_html = os.path.join(static, 'index.html')
with open(index_html, 'r', encoding='utf-8') as f:
    html = f.read()
referenced = set(re.findall(r'(?:src|href)="[/]?(assets/[^"]+)"', html))
static_files = [index_html]
for rel in sorted(referenced):
    p = os.path.join(static, rel)
    if not os.path.isfile(p):
        raise SystemExit('index.html 引用的资源不存在: ' + rel)
    static_files.append(p)
cards = os.path.join(static, 'cards')
for base, dirs, names in os.walk(cards):
    for name in names:
        static_files.append(os.path.join(base, name))
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in files:
        rel = os.path.relpath(p, root).replace('\\', '/')
        z.write(p, 'shike-meal-planner/' + rel)
    for p in static_files:
        rel = os.path.relpath(p, static).replace('\\', '/')
        z.write(p, 'shike-meal-planner/preview_app/static/' + rel)
print('打包文件数:', len(files) + len(static_files))
PY

if [ -d /d ] && [ "$OUT" != "/d/shike-update.zip" ]; then
  cp "$OUT" /d/shike-update.zip
  echo "已同步: D:\\shike-update.zip"
fi

echo
echo "更新包: $OUT  ($(du -h "$OUT" | cut -f1))"
echo
echo "服务器侧三步："
echo "  1) 宝塔「文件」上传 shike-update.zip 到 /www/wwwroot/，右键解压到 /www/wwwroot"
echo "  2) cd /www/wwwroot/shike-meal-planner/deploy"
echo "  3) bash update.sh"
