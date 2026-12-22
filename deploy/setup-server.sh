#!/usr/bin/env bash
# Puts Khayt on a new Ubuntu or Debian server (a VPS), or updates it there. Run it as root, with the
# site's domain name, in the server's terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/abadaoui18ba-cpu/SAUDISERV/main/deploy/setup-server.sh | bash -s -- example.com
#
# Optionally add the email address of someone from Khayt's team who may open the admin console (pnpm admin add;
# it prints a link to choose the account's password when the account is new):
#
#   curl -fsSL .../deploy/setup-server.sh | bash -s -- example.com you@example.com
#
# It installs Docker if it is missing, puts the code of the main branch in /srv/khayt, writes
# /srv/khayt/.env with new random secrets the first time (and keeps it after), builds the images,
# migrates the database, and starts the database, the file storage, the app, the job worker and
# Caddy, which serves the domain over HTTPS. It also makes a backup every night, kept 30 days.
# Run it again, with or without the domain, to update to the latest main:
#
#   bash /srv/khayt/deploy/setup-server.sh
#
# An update makes a backup before it touches the database, and the site keeps running on the version
# before until the new one is ready; when the new one doesn't start, the one before runs again.
# docs/operations.md, "The server".
set -euo pipefail

REPO=${KHAYT_REPO:-https://github.com/abadaoui18ba-cpu/SAUDISERV.git}
BRANCH=${KHAYT_BRANCH:-main}
DIR=${KHAYT_DIR:-/srv/khayt}
APT=(apt-get -o DPkg::Lock::Timeout=600 -y -qq)

say() { printf '\n== %s\n' "$*"; }
fail() {
  printf '\nStopped: %s\n' "$*" >&2
  exit 1
}

# The domain as the person typed it, without https://, a path or www.
domain_of() {
  local d=${1,,}
  d=${d#http://}
  d=${d#https://}
  d=${d%%/*}
  d=${d#www.}
  printf '%s' "$d"
}

# This server's own address on the internet, as the route out says (empty when it can't tell).
own_ipv4() {
  { ip -4 route get 1.1.1.1 2> /dev/null || true; } | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); break } }'
}

# What to set where the domain's DNS records are kept.
dns_records() {
  local domain=$1 ip=${2:-the address of this server}
  cat << EOF
In the DNS records of $domain, keep two records of type A, named "@" and "www", both pointing to $ip,
and delete any other A or AAAA record named "@" or "www".
EOF
}

install_docker() {
  # Docker's own packages, from Docker's apt repository (docs.docker.com/engine/install).
  local os codename
  # shellcheck source=/dev/null
  os=$(. /etc/os-release && printf '%s' "${ID:-}")
  # shellcheck source=/dev/null
  codename=$(. /etc/os-release && printf '%s' "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}")
  case $os in ubuntu | debian) ;; *) fail "Docker is missing, and this script installs it on Ubuntu and Debian only (this is $os)." ;; esac
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$os/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "$(dpkg --print-architecture)" "$os" "$codename" > /etc/apt/sources.list.d/docker.list
  "${APT[@]}" update
  "${APT[@]}" install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

add_swap() {
  # Building the app needs more memory than the smallest servers have.
  [ -n "$(swapon --noheadings 2>/dev/null)" ] && return
  [ -e /swapfile ] && return
  say 'Adding 2 GB of swap'
  if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile > /dev/null && swapon /swapfile; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  else
    rm -f /swapfile
    echo 'This server refuses swap; carrying on without it.'
  fi
}

get_code() {
  if [ -d "$DIR/.git" ]; then
    say "Updating the code in $DIR ($BRANCH)"
    git -C "$DIR" fetch --quiet origin "$BRANCH"
    if [ -n "$(git -C "$DIR" status --porcelain --untracked-files=no)" ]; then
      git -C "$DIR" stash push --quiet --message "Put aside by setup-server.sh on $(date -u +%F)"
      echo "Changes made to the code on this server were put aside: git -C $DIR stash list"
    fi
    git -C "$DIR" checkout --quiet -B "$BRANCH" FETCH_HEAD
  elif [ -e "$DIR" ] && [ -n "$(ls -A "$DIR")" ]; then
    fail "$DIR exists and isn't Khayt's code. Move it away, or set KHAYT_DIR to another folder."
  else
    say "Getting the code into $DIR ($BRANCH)"
    git clone --quiet --branch "$BRANCH" "$REPO" "$DIR"
  fi
  echo "Version: $(git -C "$DIR" log -1 --format='%h %s')"
}

# Letters and digits only, so they fit in a database address as they are.
secret() {
  local value
  value=$(openssl rand -hex "$1")
  [ ${#value} = $(($1 * 2)) ] || fail 'openssl made no random value.'
  printf '%s' "$value"
}

# What this script wrote before shops could send their customers' messages themselves.
OLD_SMS_NOTE='# No SMS provider yet: sign-in codes wait on /dev/outbox?key=<DEV_OUTBOX_KEY>.'
SMS_NOTE='# No provider sends texts or WhatsApp messages yet: Khayt writes each one, and the shop sends it from its own WhatsApp.'

write_env() {
  local domain=$1 file="$DIR/.env"
  if [ -f "$file" ]; then
    if grep -qxF "$OLD_SMS_NOTE" "$file"; then
      sed -i -e "s|^$OLD_SMS_NOTE\$|$SMS_NOTE|" -e 's/^SMS_DRIVER=dev$/SMS_DRIVER=hand/' -e '/^DEV_OUTBOX_KEY=/d' "$file"
      echo "Shops now send their customers' messages themselves, from their own WhatsApp (SMS_DRIVER=hand)."
    fi
    local current
    current=$(sed -n 's/^DOMAIN=//p' "$file")
    if [ -n "$domain" ] && [ "$domain" != "$current" ]; then
      sed -i -e "s|^DOMAIN=.*|DOMAIN=$domain|" -e "s|^APP_URL=.*|APP_URL=https://$domain|" "$file"
      echo "The domain is now $domain (it was ${current:-not set})."
    fi
    return
  fi
  [ -n "$domain" ] || fail 'Give the domain name the first time: ... | bash -s -- example.com'
  say 'Writing .env with new random secrets'
  local owner_password app_password storage_secret auth_secret
  owner_password=$(secret 24)
  app_password=$(secret 24)
  storage_secret=$(secret 24)
  auth_secret=$(secret 32)
  (
    umask 077
    cat > "$file" << EOF
# Written by deploy/setup-server.sh on $(date -u +%F). It holds this server's secrets: it stays on
# this server, and goes nowhere else. Every setting is explained in .env.example.
COMPOSE_PROFILES=app,public
DOMAIN=$domain
APP_URL=https://$domain
TRUSTED_PROXY_HOPS=1

POSTGRES_DB=khayt
POSTGRES_USER=khayt
POSTGRES_PASSWORD=$owner_password
APP_DB_PASSWORD=$app_password

S3_REGION=us-east-1
S3_BUCKET=khayt
S3_ACCESS_KEY_ID=khayt-storage
S3_SECRET_ACCESS_KEY=$storage_secret

AUTH_SECRET=$auth_secret

$SMS_NOTE
SMS_DRIVER=hand

NEXT_TELEMETRY_DISABLED=1
EOF
  )
}

# The addresses of the forms in the pages are made from this key, built into the app: kept from one
# version to the next, a form somebody has open during an update can still be sent after it.
forms_key() {
  grep -q '^NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=.' "$DIR/.env" || set_value NEXT_SERVER_ACTIONS_ENCRYPTION_KEY "$(openssl rand -base64 32)"
}

# Building a version takes a few GB. When they aren't free, what earlier builds left goes first, with
# the version before the one that runs (which takes its place at the end of this update).
ROOM_GB=6
free_gb() { df --output=avail --block-size=1G "$(docker info --format '{{.DockerRootDir}}')" | tail -n 1 | tr -dc '0-9'; }
make_room() {
  if [ "$(free_gb)" -ge "$ROOM_GB" ]; then return; fi
  say 'Little space on the disk: removing what earlier builds left'
  docker image rm khayt-{app,worker,tools}:next khayt-{app,worker}:previous > /dev/null 2>&1 || true
  docker image prune -f > /dev/null
  docker builder prune -af > /dev/null
  [ "$(free_gb)" -ge "$ROOM_GB" ] || fail "The disk has $(free_gb) GB free, and building needs $ROOM_GB. Nothing was changed. docs/operations.md, \"When the disk fills\"."
}

check_ports() {
  # Caddy needs ports 80 and 443. A web server or a hosting panel that came with the server holds them.
  [ -n "$(docker compose ps --quiet proxy 2> /dev/null)" ] && return
  if ss -ltnH 2> /dev/null | awk '$4 ~ /:(80|443)$/ { busy = 1 } END { exit !busy }'; then
    ss -ltnp | grep -E ':(80|443) ' || true
    fail 'Another program already uses port 80 or 443 (above). Choose a plain Ubuntu system for the server (24.04 or 26.04), or stop that program, then run this again.'
  fi
}

backups_folder() {
  # The tools container writes as uid 1000, which usually has no name on the server: Ubuntu 26.04's
  # install (uutils) refuses such an owner, chown takes it.
  mkdir -p "$DIR/backups"
  chown 1000:1000 "$DIR/backups"
  chmod 700 "$DIR/backups"
}

# Before the database changes, on a server that already has Khayt's tables: what to come back to.
backup_first() {
  local there
  # shellcheck disable=SC2016 # the container's own variables
  there=$(docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA' <<< "SELECT to_regclass('public._prisma_migrations') IS NOT NULL;") \
    || fail 'The database does not answer: docker compose logs db'
  if [ "$there" != t ]; then return; fi
  say 'A backup before the update'
  if [ -n "${KHAYT_NO_BACKUP:-}" ]; then
    echo 'Left out, as KHAYT_NO_BACKUP asks.'
    return
  fi
  docker compose run --rm -T -v "$DIR/backups:/app/backups" tools pnpm -s backup < /dev/null \
    || fail 'The backup could not be made (the lines above say why), so nothing was changed: the site runs as before.'
}

# The version now running, by the name of its commit that the images carry; empty for one made before they did.
version_of() { docker inspect --format '{{ index .Config.Labels "khayt.version" }}' "$1" 2> /dev/null || true; }

# Gives the new version's images the name that runs, and keeps the ones it replaces, which
# deploy/previous.sh goes back to.
take_over() {
  local service container
  for service in app worker; do
    container=$(docker compose ps --all --quiet "$service" 2> /dev/null | head -n 1 || true)
    if [ -n "$container" ] && [ "$(version_of "$container")" != "$KHAYT_VERSION" ]; then
      docker tag "$(docker inspect --format '{{ .Image }}' "$container")" "khayt-$service:previous"
    fi
  done
  for service in app worker tools; do docker tag "khayt-$service:next" "khayt-$service:latest"; done
}

install_backups() {
  cat > /etc/cron.d/khayt-backup << EOF
# Khayt: a backup of everything every night at 01:30 server time (04:30 in Riyadh on a UTC server),
# into $DIR/backups, which keeps 30 days. Copy them off this server too (docs/operations.md).
30 1 * * * root cd $DIR && docker compose run --rm -T -v $DIR/backups:/app/backups tools pnpm -s backup >> /var/log/khayt-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/khayt-backup
}

wait_for_https() {
  local domain=$1
  for _ in $(seq 1 18); do
    if curl -fsS --max-time 10 "https://$domain/api/health" > /dev/null 2>&1; then return 0; fi
    sleep 5
  done
  return 1
}

main() {
  [ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
  command -v apt-get > /dev/null || fail 'This script knows Ubuntu and Debian only.'

  local domain='' admin=${2:-}
  if [ -n "${1:-}" ]; then
    domain=$(domain_of "$1")
    # localhost: to try it on one's own machine, as CI does, with a certificate Caddy makes itself.
    [[ $domain = localhost || $domain =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]] || fail "Not a domain name: $1"
  fi

  # An update starts from the version already on the server: the rest is the new version's work.
  if [ -z "${KHAYT_CODE_READY:-}" ]; then
    if ! command -v git > /dev/null || ! command -v curl > /dev/null; then
      say 'System packages'
      DEBIAN_FRONTEND=noninteractive "${APT[@]}" update
      DEBIAN_FRONTEND=noninteractive "${APT[@]}" install ca-certificates curl git
    fi
    get_code
    KHAYT_CODE_READY=yes exec bash "$DIR/deploy/setup-server.sh" "$@"
  fi
  # shellcheck source=deploy/common.sh
  . "$DIR/deploy/common.sh"
  one_at_a_time

  local ip
  ip=$(own_ipv4)
  if [ -n "$domain" ]; then
    say 'While this runs (it takes a while), point the domain at this server'
    dns_records "$domain" "$ip"
  fi

  export DEBIAN_FRONTEND=noninteractive
  say 'System packages'
  "${APT[@]}" update
  "${APT[@]}" install ca-certificates curl git openssl iproute2 cron
  if ! command -v docker > /dev/null || ! docker compose version > /dev/null 2>&1; then
    say 'Installing Docker'
    install_docker
  fi
  systemctl enable --now docker > /dev/null 2>&1 || true
  systemctl enable --now cron > /dev/null 2>&1 || true
  add_swap

  write_env "$domain"
  forms_key
  domain=$(sed -n 's/^DOMAIN=//p' "$DIR/.env")
  cd "$DIR"

  check_ports
  make_room
  say 'Building the images (10 to 20 minutes the first time)'
  # Under a name of their own until the database is ready for them: whatever stops this before then,
  # the version that runs stays the one that starts.
  KHAYT_VERSION=$(git log -1 --format=%h)
  export KHAYT_VERSION KHAYT_TAG=next
  docker compose --profile tools --profile app build --pull
  docker compose pull --quiet db storage proxy

  say 'Database and file storage'
  docker compose up -d --wait db storage
  backups_folder
  backup_first
  say 'Database set-up and migrations'
  docker compose run --rm -T tools pnpm -s db:migrate < /dev/null \
    || fail 'The database could not be updated (the lines above say why): what stopped halfway was undone, and the site runs the version before. Run this again; if it stops here again, send those lines to whoever develops Khayt.'

  say 'Starting the app, the job worker and Caddy'
  take_over
  unset KHAYT_TAG
  if ! start_khayt; then
    docker compose logs --tail 30 app worker || true
    go_back || fail 'Khayt does not start (its last lines are above): docker compose logs app worker'
    fail 'The new version did not start (its last lines are above), so the version before runs again. Nothing is lost. Send those lines to whoever develops Khayt.'
  fi
  # Caddy reads its file when it starts: this makes it take a changed one now, without a pause.
  docker compose exec -T proxy caddy reload --config /etc/caddy/Caddyfile < /dev/null > /dev/null 2>&1 || docker compose restart proxy
  # What the version before the previous one left, and what no build used for a week.
  docker image prune -f > /dev/null || true
  docker builder prune -f --filter until=168h > /dev/null || true

  install_backups

  if [ -n "$admin" ]; then
    say 'Admin for the console'
    docker compose run --rm -T tools pnpm -s admin add "$admin" < /dev/null || echo "Could not add $admin; try: cd $DIR && docker compose run --rm tools pnpm admin add you@example.com"
  fi

  local dns reachable=no
  dns=$(getent ahostsv4 "$domain" 2> /dev/null | awk 'NR == 1 { print $1 }' || true)

  say "Checking https://$domain"
  if [ -z "$ip" ] || [ "$dns" = "$ip" ]; then
    wait_for_https "$domain" && reachable=yes
  fi
  if [ $reachable = yes ]; then
    printf '\nKhayt is live at https://%s\n' "$domain"
  else
    cat << EOF

Khayt runs on this server, but https://$domain doesn't reach it yet: the domain points at ${dns:-nothing}.
$(dns_records "$domain" "$ip")
Caddy gets the certificate by itself once they point here (minutes, sometimes a few hours): nothing
else to run.
EOF
  fi
  cat << EOF

Shops sign up at https://$domain/sign-up with an email address and a password.
Khayt's admin console (/admin): cd $DIR && docker compose run --rm tools pnpm admin add you@example.com
A forgotten password:           cd $DIR && docker compose run --rm tools pnpm account reset-link their@example.com
"Continue with Google":         bash $DIR/deploy/set-google.sh
Emails, with Resend:            bash $DIR/deploy/set-email.sh
Confirm an address by hand:     cd $DIR && docker compose run --rm tools pnpm account confirm their@example.com
Update to the latest version:   bash $DIR/deploy/setup-server.sh
Back to the version before it:  bash $DIR/deploy/previous.sh
The app's log:                  cd $DIR && docker compose logs --tail 100 app
Backups:                        $DIR/backups, every night, kept 30 days
Check that the last one works:  bash $DIR/deploy/check-backup.sh
Keep a copy off this server of: $DIR/backups and $DIR/.env
EOF
}

# One line: once main is done, bash reads nothing more of this file, which get_code may have replaced.
main "$@"; exit
