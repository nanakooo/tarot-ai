#!/bin/bash
set -euo pipefail
umask 077
cd /www/wwwroot/tarot-ai-ui-v7-20261222
store=/opt/tarot-releases
mkdir -p "$store"
exec 9>"$store/lock"
flock -n 9
if [[ ${SSH_ORIGINAL_COMMAND:-} == check ]]; then
  echo ready
  exit
fi
read -r revision digest
[[ $revision =~ ^[0-9a-f]{40}$ && $digest =~ ^[0-9a-f]{64}$ ]]
dir=$(mktemp -d "$store/$revision.XXXXXXXX")
head -c 150000000 > "$dir/source.tar.gz"
echo "$digest  $dir/source.tar.gz" | sha256sum -c -
mkdir "$dir/source"
tar -xzf "$dir/source.tar.gz" -C "$dir/source" --no-same-owner
compose=(docker compose -p tarot-ui-v5 -f docker-compose.yml -f compose.override.yml)
old=$("${compose[@]}" ps -q shike)
test -n "$old"
image=tarot-ai:release-$revision
docker build -t "$image" -f "$dir/source/deploy/Dockerfile.lite" "$dir/source"
docker run --rm --entrypoint python "$image" -c 'import preview_app.main,sqlite3; db=sqlite3.connect("preview_app/data/tarot_kb.db"); assert db.execute("pragma integrity_check").fetchone()[0]=="ok"'
docker inspect -f '{{.Image}}' "$old" > "$dir/previous-image"
cp compose.override.yml "$dir/previous.yml"
sed -E "s|^([ ]*image: ).*|\\1$image|; /:\/srv\/frontend\/dist:ro/d" compose.override.yml > "$dir/next.yml"
grep -F "$image" "$dir/next.yml"
"${compose[@]}" config -q
docker compose -p tarot-ui-v5 -f docker-compose.yml -f "$dir/next.yml" config -q
rollback() {
  cp "$dir/previous.yml" compose.override.yml
  "${compose[@]}" up -d --no-build --pull never shike
}
trap rollback EXIT
cp "$dir/next.yml" compose.override.yml
"${compose[@]}" up -d --no-build --pull never shike
for i in {1..30}; do
  if curl -fsS --max-time 4 http://127.0.0.1:4173/api/health | python3 -c 'import json,sys;k=json.load(sys.stdin)["knowledge"];assert k["available"] and k["driver"]=="sqlite" and k["cards"]>0' &&
    curl -fsS --max-time 4 http://127.0.0.1:4173/ | grep -q 'assets/'; then
    trap - EXIT
    echo "Deployed $revision"
    exit 0
  fi
  sleep 2
done
exit 1
