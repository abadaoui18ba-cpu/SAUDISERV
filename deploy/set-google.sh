#!/usr/bin/env bash
# Turns on "Continue with Google" on the server (decision 263). It asks for the ID and the secret of
# the OAuth client made in Google Cloud for this site, writes them into /srv/khayt/.env, and
# restarts the app. The secret isn't shown as it is typed or pasted, and goes only into that file.
# Run it as root, in the server's terminal:
#
#   bash /srv/khayt/deploy/set-google.sh
#
# Run it again to change them; leave both empty to turn Google sign-in off. docs/operations.md,
# "Signing in with Google".
set -euo pipefail

DIR=${KHAYT_DIR:-/srv/khayt}
FILE="$DIR/.env"

fail() {
  printf '\nStopped: %s\n' "$*" >&2
  exit 1
}

[ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
[ -f "$FILE" ] || fail "There is no $FILE yet: run deploy/setup-server.sh first."
domain=$(sed -n 's/^DOMAIN=//p' "$FILE")
[ -n "$domain" ] || fail "$FILE names no DOMAIN: run deploy/setup-server.sh with the domain first."

printf 'In Google Cloud (APIs & Services, Credentials), the OAuth client ID of type "Web application" needs:\n'
printf '  Authorized JavaScript origins:  https://%s\n' "$domain"
printf '  Authorized redirect URIs:       https://%s/api/auth/google/callback\n\n' "$domain"

read -rp 'Client ID (it ends with .apps.googleusercontent.com): ' id
read -rsp 'Client secret (not shown as you type or paste it): ' secret
echo
id=${id//[[:space:]]/}
secret=${secret//[[:space:]]/}

if [ -n "$id$secret" ]; then
  [[ $id =~ ^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$ ]] || fail 'That is not a client ID: it ends with .apps.googleusercontent.com.'
  [[ $secret =~ ^[A-Za-z0-9_-]{10,}$ ]] || fail 'That is not a client secret: copy it again from Google Cloud.'
fi

# Puts KEY=value in .env in place of its line (no line when the value is empty), keeping the file private.
set_value() {
  local key=$1 value=$2 tmp
  tmp=$(mktemp "$DIR/.env.XXXXXX")
  grep -v "^$key=" "$FILE" > "$tmp" || true
  if [ -n "$value" ]; then printf '%s=%s\n' "$key" "$value" >> "$tmp"; fi
  chmod 600 "$tmp"
  mv "$tmp" "$FILE"
}
set_value GOOGLE_CLIENT_ID "$id"
set_value GOOGLE_CLIENT_SECRET "$secret"

cd "$DIR"
docker compose up -d --wait app
if [ -n "$id" ]; then
  echo "Done: the sign-in and sign-up pages of https://$domain now show \"Continue with Google\"."
else
  echo 'Done: Google sign-in is off.'
fi
