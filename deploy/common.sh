# shellcheck shell=bash
# What the scripts of this folder share: they read this file from beside them.

DIR=${KHAYT_DIR:-/srv/khayt}
FILE="$DIR/.env"

fail() {
  printf '\nStopped: %s\n' "$*" >&2
  exit 1
}

# One script at a time: a second one would change the code, the settings or the images under the first.
one_at_a_time() {
  exec 9> /run/khayt.lock
  flock -n 9 || fail 'Another update or change of settings is running on this server, maybe in another window. Wait for it to end, then run this again.'
}

# Puts KEY=value in the server's .env in place of its line (no line when the value is empty). A
# complete new file, which only root reads, takes the old one's place at once: on a full disk
# nothing changes.
set_value() {
  local key=$1 value=$2 new
  new=$(mktemp "$FILE.XXXXXX") || fail "Nothing was changed: no file can be written in $DIR. Is the disk full? df -h $DIR"
  if awk -v start="$key=" 'index($0, start) != 1' "$FILE" > "$new" \
    && { [ -z "$value" ] || printf '%s=%s\n' "$key" "$value" >> "$new"; } \
    && chmod 600 "$new" && mv "$new" "$FILE"; then
    return
  fi
  rm -f "$new"
  fail "$FILE is as it was: the new one could not be written. Is the disk full? df -h $DIR"
}

# Keeps the settings as they are now: they come back when the script stops before use_settings ends.
keep_settings() {
  BEFORE=$(mktemp "$FILE.XXXXXX") || fail "Nothing was changed: no file can be written in $DIR. Is the disk full? df -h $DIR"
  if ! cp -p "$FILE" "$BEFORE"; then
    rm -f "$BEFORE"
    fail "Nothing was changed: $FILE could not be copied first. Is the disk full? df -h $DIR"
  fi
  trap 'mv "$BEFORE" "$FILE"' EXIT
}

# Restarts the app with the new settings; with the ones kept when it doesn't start.
use_settings() {
  cd "$DIR" || fail "There is no folder $DIR."
  if docker compose up -d --wait app; then
    trap - EXIT
    rm -f "$BEFORE"
    return
  fi
  trap - EXIT
  mv "$BEFORE" "$FILE"
  docker compose up -d --wait app || true
  fail 'The app did not start with these settings, so the earlier ones were put back. See: docker compose logs app'
}

# Starts what changed, and waits until the app answers and the worker runs jobs: two minutes at
# most, less when one of them keeps stopping, so that a version that doesn't work gives way soon.
start_khayt() {
  docker compose up -d --remove-orphans || { sleep 5 && docker compose up -d --remove-orphans; } || return 1
  local restarts
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 5 http://127.0.0.1:3000/api/health > /dev/null 2>&1 \
      && docker compose exec -T worker node -e "fetch('http://127.0.0.1:3199/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" < /dev/null > /dev/null 2>&1; then
      return 0
    fi
    restarts=$(docker compose ps --all --quiet app worker | xargs -r docker inspect --format '{{ .RestartCount }}' | sort -n | tail -n 1)
    if [ "${restarts:-0}" -ge 3 ]; then return 1; fi
    sleep 2
  done
  return 1
}

# Starts the version that ran before the last update again, from the images that update kept.
go_back() {
  docker image inspect khayt-app:previous khayt-worker:previous > /dev/null 2>&1 || return 1
  docker tag khayt-app:previous khayt-app:latest
  docker tag khayt-worker:previous khayt-worker:latest
  start_khayt
}
