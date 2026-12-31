#!/usr/bin/env bash
#
# Back up the leaderboard and the accounts of the running game.
#
#   ops/backup.sh           take a backup, check it, drop those that are too old
#   ops/backup.sh --check   only say whether the newest backup is recent and readable
#
# Each backup is a folder with scores.db.gz and accounts.db.gz. The copies are taken with
# SQLite's own online backup, so they are consistent while people are playing. A folder only
# gets its final name after everything in it has been unpacked and compared.
#
# accounts.db holds email addresses and password hashes: only the owner can read the backups,
# and they are deleted after KEEP_DAYS. The privacy note (privacy.html) promises that, so
# change both together.
set -euo pipefail
umask 077

DIR="${RESCRAMBLE_BACKUP_DIR:-/mnt/extra/backups/rescramble}"
CONTAINER="${RESCRAMBLE_CONTAINER:-rescramble-backend}"
KEEP_DAYS=30

say() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
fail() { say "FAILED: $*" >&2; exit 1; }

if [[ "${1:-}" == "--check" ]]; then
  newest="$(find "$DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -printf '%f\n' 2>/dev/null | sort | tail -1)"
  [[ -n "$newest" ]] || fail "there is no backup in $DIR"
  gzip -t "$DIR/$newest"/scores.db.gz "$DIR/$newest"/accounts.db.gz || fail "$newest cannot be read"
  [[ -n "$(find "$DIR/$newest" -maxdepth 0 -mmin -1620)" ]] || fail "the newest backup is older than 27 hours: $newest"
  say "ok: $newest"
  exit 0
fi

# A disk that is not mounted would quietly fill the one underneath
[[ "$DIR" != /mnt/* ]] || mountpoint -q "$(cut -d/ -f1-3 <<<"$DIR")" || fail "the backup disk is not mounted"
mkdir -p "$DIR"
exec 9>"$DIR/.lock"
flock -n 9 || fail "another backup is running"
[[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" == true ]] || fail "$CONTAINER is not running"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
part="$DIR/.part-$stamp"
snap="/app/data/.backup-$stamp"
cleanup() { docker exec "$CONTAINER" rm -rf "$snap" >/dev/null 2>&1 || true; rm -rf "$part"; }
trap cleanup EXIT
mkdir "$part"

# Copies inside the container, checked there. Prints: file, sha256, rows.
report="$(docker exec -i -e SNAP="$snap" "$CONTAINER" node - <<'NODE'
const fs = require('fs'), crypto = require('crypto'), Database = require('better-sqlite3');
const dir = process.env.SNAP;
fs.mkdirSync(dir, { mode: 0o700 });
(async () => {
  for (const [file, table] of [['scores.db', 'scores'], ['accounts.db', 'users']]) {
    const live = new Database(`/app/data/${file}`, { readonly: true, fileMustExist: true });
    await live.backup(`${dir}/${file}`);
    const copy = new Database(`${dir}/${file}`);
    copy.pragma('journal_mode = DELETE'); // one file, nothing left beside it
    const state = copy.pragma('integrity_check', { simple: true });
    if (state !== 'ok') throw new Error(`${file}: ${state}`);
    const rows = copy.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;
    copy.close();
    console.log(file, crypto.createHash('sha256').update(fs.readFileSync(`${dir}/${file}`)).digest('hex'), rows);
  }
})().catch((err) => { console.error(err.message); process.exit(1); });
NODE
)" || fail "the copy could not be made"

summary=""
while read -r file sum rows; do
  docker exec "$CONTAINER" cat "$snap/$file" | gzip -9 > "$part/$file.gz"
  [[ "$(gunzip -c "$part/$file.gz" | sha256sum | cut -d' ' -f1)" == "$sum" ]] || fail "$file did not arrive in one piece"
  summary+=" $file: $rows rows."
done <<<"$report"
[[ -s "$part/scores.db.gz" && -s "$part/accounts.db.gz" ]] || fail "a file is missing"
mv "$part" "$DIR/$stamp"

# Only folders this script made, and never the newest one
find "$DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' ! -name "$stamp" -mtime +"$((KEEP_DAYS - 1))" -exec rm -rf {} +
say "saved $DIR/$stamp.$summary $(find "$DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' | wc -l) kept."
