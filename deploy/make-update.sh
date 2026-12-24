#!/usr/bin/env bash
# 生成源码更新包。服务端使用 Dockerfile 按锁文件构建，不再使用过期的 preview_app/static。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
OUT="${UPDATE_ZIP_OUT:-$ROOT/shike-update.zip}"
python - "$ROOT" "$OUT" <<'PY'
from pathlib import Path
import sys, zipfile
root, out = Path(sys.argv[1]), Path(sys.argv[2])
# 只打包明确允许的源码与公共知识库，不包含真实 .env、node_modules、Git 或运行时数据。
files = [
    '.dockerignore', '.env.example', 'README.md', 'docker-compose.yml', 'docker-compose.full.yml',
    'agent/Dockerfile', 'agent/requirements.txt', 'knowledge/cards_seed.json',
    'preview_app/main.py', 'preview_app/data/tarot_kb.db',
    'frontend/package.json', 'frontend/package-lock.json', 'frontend/index.html',
    'frontend/vite.config.js', 'frontend/Dockerfile', 'frontend/.dockerignore', 'frontend/nginx.conf',
    'backend/Dockerfile', 'backend/.dockerignore', 'backend/pom.xml',
    'deploy/.env.example', 'deploy/Dockerfile.lite', 'deploy/docker-compose.yml',
    'deploy/docker-compose.full.yml', 'deploy/deploy.sh', 'deploy/update.sh',
    'deploy/make-update.sh', 'deploy/README.md', 'deploy/bt-http.conf', 'deploy/bt-site.conf',
    'deploy/kb_schema_seed.sql', 'deploy/kb_supplement.sql', 'deploy/kb_iching.sql',
]
for name in ('agent/app', 'frontend/src', 'frontend/public', 'backend/src'):
    files += [p.relative_to(root).as_posix() for p in (root / name).rglob('*')
              if p.is_file() and '__pycache__' not in p.parts and not p.name.startswith('.') and p.suffix != '.pyc']
missing = [name for name in files if not (root / name).is_file()]
if missing:
    raise SystemExit('缺少构建文件：' + ', '.join(missing))
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for name in sorted(set(files)):
        z.write(root / name, 'shike-meal-planner/' + name)
print('已生成源码更新包：', out)
PY
echo '服务器：备份旧目录与数据库后，将源码包解压并运行 docker compose up -d --build。不要覆盖真实 .env。'
