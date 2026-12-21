#!/usr/bin/env bash
# Turns on Khayt's emails on the server (decisions 266 to 277): the code that confirms an account's
# email address, and the link to choose a new password. It asks for the API key made at Resend for
# this site's domain, and the sender, writes them into /srv/khayt/.env, and restarts the app. The
# key isn't shown as it is typed or pasted, and goes only into that file. Run it as root, in the
# server's terminal:
#
#   bash /srv/khayt/deploy/set-email.sh
#
# Run it again to change them; leave the key empty to turn emails off (nobody is then asked to
# confirm an address). docs/operations.md, "Emails".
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
  case $sender in
    *"@$domain" | *"@$domain>") ;;
    *) printf 'Note: Resend sends only from a domain verified there; this sender is not on %s.\n' "$domain" ;;
  esac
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
# The settings as they were, to put back if the app doesn't start with the new ones (private too).
backup=$(mktemp "$DIR/.env.XXXXXX")
cp -p "$FILE" "$backup"
trap 'rm -f "$backup"' EXIT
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

cd "$DIR"
if ! docker compose up -d --wait app; then
  cp -p "$backup" "$FILE"
  docker compose up -d --wait app || true
  fail 'The app did not start with these settings, so the earlier ones were put back. See: docker compose logs app'
fi
if [ -n "$key" ]; then
  echo "Done: https://$domain now emails a code to confirm each account's address, and links for forgotten passwords, from $sender."
  echo 'Sign in once to check: the code should arrive within a minute (look in the spam folder too).'
else
  echo 'Done: emails are off.'
fi
