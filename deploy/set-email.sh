#!/usr/bin/env bash
# Turns on Khayt's emails on the server (decisions 266 to 277): the code that confirms an account's
# email address, and the link to choose a new password. It asks for the API key made at Resend for
# this site's domain, and the sender, and has Resend take one test email with them (decision 374).
# Only then does it write them into /srv/khayt/.env and restart the app. The key isn't shown as it
# is typed or pasted, and goes only into that file. Run it as root, in the server's terminal:
#
#   bash /srv/khayt/deploy/set-email.sh
#
# Run it again to change them; leave the key empty to turn emails off (nobody is then asked to
# confirm an address). docs/operations.md, "Emails".
set -euo pipefail

# shellcheck source=deploy/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# One email with this key and sender, to the address Resend keeps for tests: only Resend can say that
# the key works and that the sender's domain is verified there. curl reads the key from a file of its
# own: on its command line, everyone on the server could see it.
try_email() {
  local from=${sender//\\/\\\\} site=${sender##*@} answer said
  site=${site%>}
  printf '\nTrying them with a test email...\n'
  answer=$(curl -sS --max-time 20 --config <(printf 'header = "Authorization: Bearer %s"\n' "$key") \
    -A khayt -H 'Content-Type: application/json' -w '\n%{http_code}' \
    --data "{\"from\":\"$from\",\"to\":[\"delivered@resend.dev\"],\"subject\":\"Khayt\",\"text\":\"Emails are being turned on for $domain.\"}" \
    "${KHAYT_RESEND:-https://api.resend.com}/emails") || fail "Nothing was changed: Resend didn't answer. Run this again in a few minutes."
  if [ "${answer##*$'\n'}" = 200 ]; then return; fi
  said=$(sed -n 's/.*"message" *: *"\([^"]*\)".*/\1/p' <<< "$answer")
  case $said in
    *'not verified'*) fail "Nothing was changed: $site isn't verified at Resend yet. https://resend.com/domains shows the DNS records it needs, and says \"Verified\" once it finds them (minutes, sometimes a few hours). Then run this again." ;;
    *'API key'*) fail 'Nothing was changed: Resend refuses this key. Make a new one with "Sending access" at https://resend.com/api-keys, then run this again.' ;;
    *) fail "Nothing was changed: Resend refused the test email. It says: ${said:-$answer}" ;;
  esac
}

[ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
[ -f "$FILE" ] || fail "There is no $FILE yet: run deploy/setup-server.sh first."
domain=$(sed -n 's/^DOMAIN=//p' "$FILE")
[ -n "$domain" ] || fail "$FILE names no DOMAIN: run deploy/setup-server.sh with the domain first."

printf 'At resend.com, under Domains, %s must say "Verified"; the API key needs "Sending access".\n' "$domain"
printf 'Once emails are on, every account confirms its email address with a code before it opens Khayt.\n\n'

read -rsp 'Resend API key (it starts with re_; not shown as you type or paste it): ' key
echo
key=${key//[[:space:]]/}

sender=''
if [ -n "$key" ]; then
  [[ $key =~ ^re_[A-Za-z0-9_]{10,}$ ]] || fail 'That is not a Resend API key: it starts with re_. Copy it again from resend.com, API Keys.'
  default="Khayt <no-reply@$domain>"
  read -rp "Sender, an address on $domain [$default]: " sender
  sender=${sender:-$default}
  # What the app accepts (isSender in src/server/env.ts): an address, or a name of up to 80
  # characters, one space and the address in < >. The app wouldn't start with anything else.
  address="[A-Za-z0-9.!#\$%&'*+/=?^_\`{|}~-]{1,64}@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+"
  name_and_address="^[^<>\"]{1,80} <$address>\$"
  address_only="^$address\$"
  [[ $sender =~ $name_and_address || $sender =~ $address_only ]] || fail "That is not a sender: type an address, or a name and the address in < >, like Khayt <no-reply@$domain>."
  try_email
fi

one_at_a_time
keep_settings
if [ -n "$key" ]; then
  set_value EMAIL_DRIVER resend
  set_value RESEND_API_KEY "$key"
  # In quotes: the name and the address are one value, with a space and < > in it.
  set_value EMAIL_FROM "\"$sender\""
else
  set_value EMAIL_DRIVER ''
  set_value RESEND_API_KEY ''
  set_value EMAIL_FROM ''
fi

use_settings
if [ -n "$key" ]; then
  echo "Done: https://$domain now emails a code to confirm each account's address, and links for forgotten passwords, from $sender."
  echo 'Sign in once to check: the code should arrive within a minute (look in the spam folder too).'
else
  echo 'Done: emails are off.'
fi
