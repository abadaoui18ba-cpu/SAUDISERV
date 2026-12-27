#!/usr/bin/env bash
# Turns on e-invoicing with ZATCA on the server (decision 401): it asks which of ZATCA's
# environments the showrooms are connected to, writes it into /srv/khayt/.env, and restarts the app
# and the worker. The secret that seals the showrooms' stamping keys is made here, once, and never
# shown or replaced: without it every showroom has to be connected again, so it goes with the
# backups. Run it as root, in the server's terminal:
#
#   bash /srv/khayt/deploy/set-zatca.sh
#
# docs/operations.md, "E-invoicing".
set -euo pipefail

# shellcheck source=deploy/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
[ -f "$FILE" ] || fail "There is no $FILE yet: run deploy/setup-server.sh first."

printf 'Which of ZATCA'"'"'s environments?\n'
printf '  simulation   a rehearsal: a shop'"'"'s real registration, invoices that do not count\n'
printf '  production   the real one\n'
printf '  off          no e-invoicing (only while no showroom is connected to the real one)\n\n'
read -rp 'Type one of the three: ' environment
environment=${environment//[[:space:]]/}
case $environment in
  simulation | production) ;;
  off)
    if grep -q '^ZATCA_ENV=production$' "$FILE"; then
      fail 'E-invoicing is on for real here: the connected showrooms'"'"' invoices must reach ZATCA, so this does not turn it off.'
    fi
    ;;
  *) fail 'Type simulation, production or off.' ;;
esac
if [ "$environment" = simulation ] && grep -q '^ZATCA_ENV=production$' "$FILE"; then
  fail 'E-invoicing is on for real here: going back to the rehearsal would stop the shops'"'"' real invoices.'
fi

one_at_a_time
keep_settings
secret=$(sed -n 's/^EINV_KEY_SECRET=//p' "$FILE")
if [ "$environment" = off ]; then
  # The secret stays, under another name that the app does not read: the keys it sealed need it.
  [ -z "$secret" ] || set_value EINV_KEY_SECRET_KEPT "$secret"
  set_value EINV_KEY_SECRET ''
  set_value ZATCA_ENV ''
else
  [ -n "$secret" ] || secret=$(sed -n 's/^EINV_KEY_SECRET_KEPT=//p' "$FILE")
  [ -n "$secret" ] || secret=$(openssl rand -base64 48 | tr -d '\n')
  set_value EINV_KEY_SECRET "$secret"
  set_value EINV_KEY_SECRET_KEPT ''
  set_value ZATCA_ENV "$environment"
fi

use_settings
docker compose up -d worker
if [ "$environment" = off ]; then
  echo 'Done: e-invoicing is off.'
else
  echo "Done: owners now find e-invoicing under Setup, Sections ($environment)."
  echo "Keep a copy of $FILE where the backups are: it holds the secret that opens the showrooms' stamping keys."
fi
