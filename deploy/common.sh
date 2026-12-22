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

# Before 22 December 2026, messages to customers went only to a page of Khayt's own, the one way
# (SMS_DRIVER=dev) the versions made until then know. Since then the shop sends them itself, from its
# own WhatsApp (hand).
OLD_SMS_NOTE='# No SMS provider yet: sign-in codes wait on /dev/outbox?key=<DEV_OUTBOX_KEY>.'
SMS_NOTE='# No provider sends texts or WhatsApp messages yet: Khayt writes each one, and the shop sends it from its own WhatsApp.'

# The settings this server got from such a version, as a newer one needs them. Any other stays as it is.
messages_from_the_shop() {
  grep -qxF "$OLD_SMS_NOTE" "$FILE" || return 0
  sed -i -e "s|^$OLD_SMS_NOTE\$|$SMS_NOTE|" -e 's/^SMS_DRIVER=dev$/SMS_DRIVER=hand/' -e '/^DEV_OUTBOX_KEY=/d' "$FILE"
  echo "Shops now send their customers' messages themselves, from their own WhatsApp (SMS_DRIVER=hand)."
}

# And the other way, for going back to such a version, which doesn't start with hand.
messages_as_before() {
  grep -qxF "$SMS_NOTE" "$FILE" || return 0
  sed -i -e "s|^$SMS_NOTE\$|$OLD_SMS_NOTE|" -e 's/^SMS_DRIVER=hand$/SMS_DRIVER=dev/' "$FILE"
}

# The version of an image or a container, by the name of its commit; empty for one made before
# 22 December 2026, when they began to carry it.
version_of() { docker inspect --format '{{ index .Config.Labels "khayt.version" }}' "$1" 2> /dev/null || true; }

# Starts what changed, and waits until the app answers and the worker runs jobs: two minutes at
# most, less when one of them keeps stopping, so that a version that doesn't work gives way soon.
# The proxy comes last: until the app answers, it holds the requests that wait for it.
start_khayt() {
  docker compose up -d app worker || { sleep 5 && docker compose up -d app worker; } || return 1
  local restarts
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 5 http://127.0.0.1:3000/api/health > /dev/null 2>&1 \
      && docker compose exec -T worker node -e "fetch('http://127.0.0.1:3199/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" < /dev/null > /dev/null 2>&1; then
      docker compose up -d --remove-orphans
      return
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
  if [ -z "$(version_of khayt-app:previous)" ]; then messages_as_before; fi
  docker tag khayt-app:previous khayt-app:latest
  docker tag khayt-worker:previous khayt-worker:latest
  start_khayt
}
