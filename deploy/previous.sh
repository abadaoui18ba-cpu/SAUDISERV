#!/usr/bin/env bash
# Goes back to the version of Khayt that ran before the last update, when the new one has a problem
# that can't wait. Nothing is lost: the database, the files and the settings stay as they are. Run
# it as root, in the server's terminal:
#
#   bash /srv/khayt/deploy/previous.sh
#
# The next update brings the newest version again. docs/operations.md, "Updating".
set -euo pipefail

# shellcheck source=deploy/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[ "$(id -u)" = 0 ] || fail 'Run this as root (the server terminal in Hostinger signs in as root).'
[ -f "$FILE" ] || fail "There is no $FILE yet: run deploy/setup-server.sh first."

one_at_a_time
cd "$DIR"
go_back || fail 'There is no earlier version on this server, or it does not start: docker compose logs --tail 100 app worker'
echo 'Khayt runs the version before the last update again.'
echo "When the problem is fixed, update as usual: bash $DIR/deploy/setup-server.sh"
