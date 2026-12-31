#!/usr/bin/env bash
#
# Put a backup back.
#
#   ops/restore.sh /mnt/extra/backups/rescramble/20261231T034700Z
#
# The server stops for a few seconds. What it had until then is kept next to it in the volume,
# in a folder called before-restore-<time>, so a restore can be undone. Delete that folder once
# all is well: it holds personal data too.
set -euo pipefail

CONTAINER="${RESCRAMBLE_CONTAINER:-rescramble-backend}"
from="${1:-}"
[[ -f "$from/scores.db.gz" && -f "$from/accounts.db.gz" ]] || { echo "usage: ops/restore.sh <backup folder>" >&2; exit 1; }
gzip -t "$from"/*.gz
from="$(cd "$from" && pwd)"
image="$(docker inspect -f '{{.Image}}' "$CONTAINER")"

if [[ "${2:-}" != "--yes" ]]; then
  read -r -p "Replace the scores and accounts of $CONTAINER with $(basename "$from")? Type yes: " answer
  [[ "$answer" == yes ]] || { echo "Nothing changed."; exit 1; }
fi

docker stop "$CONTAINER" >/dev/null
trap 'docker start "$CONTAINER" >/dev/null && echo "$CONTAINER is running again."' EXIT
docker run --rm --network none --user root --entrypoint sh --volumes-from "$CONTAINER" -v "$from:/from:ro" "$image" -c '
  set -e
  cd /app/data
  old="before-restore-$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -m 700 "$old"
  for f in scores.db accounts.db; do
    gunzip -c "/from/$f.gz" > ".new-$f"
    for part in "$f" "$f-wal" "$f-shm"; do [ ! -e "$part" ] || mv "$part" "$old/"; done
    mv ".new-$f" "$f"
    chown app:app "$f"
  done
  chmod 600 accounts.db
  chown -R app:app "$old"
  echo "Restored. The former files are in /app/data/$old."'
