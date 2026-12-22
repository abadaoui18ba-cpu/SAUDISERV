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

# shellcheck source=deploy/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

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

one_at_a_time
keep_settings
set_value GOOGLE_CLIENT_ID "$id"
set_value GOOGLE_CLIENT_SECRET "$secret"

use_settings
if [ -n "$id" ]; then
  echo "Done: the sign-in and sign-up pages of https://$domain now show \"Continue with Google\"."
else
  echo 'Done: Google sign-in is off.'
fi
