#!/usr/bin/env bash
# Checks that the last backup can be restored, without touching what runs: it goes into a database
# and a storage bucket made for this, which are removed at the end. Run it as root, in the server's
# terminal, every three months and before anything big (docs/operations.md, "The drill"):
#
#   bash /srv/khayt/deploy/check-backup.sh
set -euo pipefail

# shellcheck source=deploy/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
[ -f "$FILE" ] || fail "There is no $FILE yet: run deploy/setup-server.sh first."
one_at_a_time
cd "$DIR"

last=$(find backups -mindepth 1 -maxdepth 1 -type d -name '2*Z' -printf '%f\n' 2> /dev/null | sort | tail -n 1)
[ -n "$last" ] || fail "There is no backup in $DIR/backups yet: one is made every night."
needed=$(($(du -s --block-size=1G "backups/$last" | cut -f 1) * 3 + 3))
free=$(df --output=avail --block-size=1G "$DIR" | tail -n 1 | tr -dc '0-9')
[ "$free" -ge "$needed" ] || fail "The disk has $free GB free, and this check needs about $needed. docs/operations.md, \"When the disk fills\"."

as_owner() { docker compose run --rm -T tools sh -c "psql \"\$DATABASE_OWNER_URL\" -v ON_ERROR_STOP=1 -qc '$1'" < /dev/null; }
tidy() {
  as_owner 'DROP DATABASE IF EXISTS khayt_drill WITH (FORCE)'
  docker compose exec -T storage rm -rf /data/khayt-drill < /dev/null
}

echo "Restoring the backup $last into a database of its own"
tidy
trap tidy EXIT
as_owner 'CREATE DATABASE khayt_drill'
# shellcheck disable=SC2016 # the container's own variables
docker compose run --rm -T -v "$DIR/backups:/app/backups:ro" -e S3_BUCKET=khayt-drill tools sh -c '
  export DATABASE_OWNER_URL="${DATABASE_OWNER_URL%/*}/khayt_drill" DATABASE_URL="${DATABASE_URL%/*}/khayt_drill"
  pnpm -s restore "backups/$1"' sh "$last" < /dev/null \
  || fail "This backup can't be restored (the lines above say why). Send them to whoever develops Khayt, and keep the older backups."
printf '\nThe backup %s can be restored: every row and every file came back. The copy made to check it is removed.\n' "$last"
