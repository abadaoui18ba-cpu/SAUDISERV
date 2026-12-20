# Operations

What the person running Khayt does by hand. Commands run from the project folder; `psql` connects
as the database owner (`DATABASE_OWNER_URL` in `.env`), never as the app's role.

## The server

Khayt runs on one server (a VPS: Hostinger's, decision 245) with Docker Compose: the database, the
file storage, the app, the job worker and Caddy, which serves the domain over HTTPS. The server runs
the `main` branch. Only Caddy is reachable from the internet (ports 80 and 443); the database, the
storage and the app listen on the server itself only. Every container starts again with the server.

### Putting it on a new server

On a new Ubuntu server (24.04 or 26.04, the plain system, without a web panel, which would hold ports
80 and 443), in its terminal (in Hostinger: VPS, Manage, Web console), as root, with the domain name and, optionally, the mobile number of someone
from Khayt's team who may see the visits:

```bash
curl -fsSL https://raw.githubusercontent.com/abadaoui18ba-cpu/SAUDISERV/main/deploy/setup-server.sh | bash -s -- usekhayt.com 05XXXXXXXX
```

`deploy/setup-server.sh` installs Docker if it is missing (from Docker's own apt repository), adds
2 GB of swap if the server has none (building the app needs it), puts the code in `/srv/khayt`,
writes `/srv/khayt/.env` with new random secrets the first time, builds the images, migrates the
database, starts everything, adds the admin, and sets the nightly backup. The first run takes 10 to
20 minutes. At the start it prints the DNS records to set, and at the end whether
`https://<domain>` answers.

The domain's DNS records (in Hostinger: Domains, the domain, DNS records): two records of type A,
named `@` and `www`, both pointing to the server's IPv4 address, and no other A or AAAA record
with those names (a parking page's records would send visitors, and the certificate's check,
elsewhere). Caddy gets the certificate from Let's Encrypt by itself once they point at the server
(minutes, sometimes a few hours, for DNS to change), renews it, sends `http://` to `https://` and
`www.` to the domain itself (`deploy/Caddyfile`).

### The server's secrets

`/srv/khayt/.env` holds them: the database owner's and the app's passwords, the storage key,
`AUTH_SECRET` and `DEV_OUTBOX_KEY`. They are made on the server (`openssl rand`), the file is
readable by root only, and they go nowhere else: not into the repository, not into a chat. Keep a
copy of the file somewhere safe: a backup restored with another `AUTH_SECRET` loses the customers'
links and the workers' PINs ("Settings"). The script never changes an existing `.env`, except the
domain when it is given a different one.

### Updating

```bash
bash /srv/khayt/deploy/setup-server.sh
```

It takes the latest `main`, builds, migrates and restarts what changed; the site is unavailable for
a few seconds while the app restarts. Changes made to the code on the server are put aside
(`git stash list`), never lost.

### Every day on the server

From `/srv/khayt`:

```bash
docker compose ps                                       # what runs
docker compose logs --tail 100 app                      # the app's log (also worker, proxy, db, storage)
docker compose run --rm tools pnpm admin add 05XXXXXXXX # an admin for the visits (also list, remove)
grep DEV_OUTBOX_KEY .env                                # the key of /dev/outbox, while no SMS provider is connected
```

Until an SMS provider is chosen (decision 8), sign-in codes go to `/dev/outbox`, which opens only
as `https://<domain>/dev/outbox?key=<DEV_OUTBOX_KEY>`: whoever has the key can sign in with any
number, so it stays with the people who run Khayt. Shops that find the site can't finish signing up
until then (decision 246).

The demo shop, for showing Khayt, is optional on the server; it replaces only that shop:
`docker compose run --rm -e DEMO_OWNER_MOBILE=05XXXXXXXX tools pnpm db:seed` (the number signs in
as its owner).

The nightly backup (`/etc/cron.d/khayt-backup`, 01:30 server time, 04:30 in Riyadh on a server set
to UTC) writes to `/srv/khayt/backups` and keeps 30 days there; its log is
`/var/log/khayt-backup.log`. It is on the same server, so it doesn't survive the server: copy it
elsewhere ("Backups").

## In front of the app

The app expects one proxy in front of it (a load balancer, or the server that holds the TLS
certificate), and must be reachable only through it. On the server above, that is Caddy, which
replaces any `X-Forwarded-For` the caller sent with the caller's address:

- It serves HTTPS and passes the requests on to the app. `APP_URL` starts with `https://`, which
  marks cookies Secure and sends Strict-Transport-Security.
- It adds the address it was reached from to the end of `X-Forwarded-For` (most load balancers do
  so by themselves; nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).
  `TRUSTED_PROXY_HOPS` is the number of such proxies, 1 by default: the sign-in limits per network
  address read the entry that many places from the end. If it counts too many, every caller looks
  like the first proxy and they share one limit; too few, and a caller can write their own address
  before the proxy's and escape the limit.

## Settings

`.env.example` lists every setting. Each deployment has its own `AUTH_SECRET`, random and at least
32 characters (`openssl rand -base64 48`), kept as secret as the database password: it makes the
customers' private links (whoever has it and a link's id can make that link) and keys the hashes of
sign-in codes, PINs and network addresses. The built app refuses to work with the example value,
and with the example `DEV_OUTBOX_KEY`. Changing `AUTH_SECRET` later stops every customer link sent
before, makes every worker's PIN stop matching (the owner sets new ones) and ends the sign-in codes
waiting to be typed; nobody is signed out and no data is lost.

## The Hijri months

The dashboard's Ramadan and Eid notices (decision 196) read `hijri_months`: the first day of each
Hijri month from 1447 to 1461 AH (2025 to 2039), by the Umm al-Qura calendar. The app can't change
the table.

When the moon sighting moves the start of a month, correct its row, for example Ramadan 1448
starting a day later than the calendar says:

```sql
UPDATE hijri_months SET starts_on = '2027-02-09' WHERE year = 1448 AND month = 9;
```

Eid al-Fitr is the first day of month 10 (Shawwal). Before 1461 AH ends, add the next years' rows
the same way (`INSERT INTO hijri_months (year, month, starts_on) VALUES (...)`), one per month.

## Khayt's admins and the visits

Khayt records the pages each browser opens and how long each stays on screen (decisions 232 to
244). Only Khayt's admins see them, at `/admin/leads`: the visitors, where they came from, who made
an account and a shop, each browser's pages, and a CSV export. An admin is a mobile number on a
list that only these commands change (the app can read the list, never change it):

```bash
pnpm admin add 05XXXXXXXX       # with Docker: docker compose run --rm tools pnpm admin add 05XXXXXXXX
pnpm admin list
pnpm admin remove 05XXXXXXXX
```

The person then signs in with that number as usual: a button on My account, and on the page for
choosing a shop, opens the visits. Anyone else gets "not found" there. The nightly retention job
deletes each page 13 months after it was opened. The privacy notice tells visitors what is recorded
and lets each browser stop it; requests about this record need a contact address, which Khayt
doesn't publish yet.

## Backups

`pnpm backup [folder]` makes one new folder (default `backups/<time>/`) with the whole system: the
database with every shop (without the job queue, which a restore rebuilds), every stored file (logos,
signatures, design pictures) and `manifest.json`, which counts each table's rows and lists each
file's checksum. It holds every shop's personal data.

What it needs:

- `DATABASE_OWNER_URL` naming a role that reads every shop: a superuser, or a role with BYPASSRLS
  (row-level security is forced, so owning the tables isn't enough). It refuses to make a partial
  backup.
- PostgreSQL's `pg_dump` and `pg_restore` of the server's major version, no other: an older
  `pg_dump` refuses the server, and a newer `pg_restore` sends settings it doesn't know. On Debian
  and Ubuntu they are found in `/usr/lib/postgresql/<version>/bin` (package
  `postgresql-client-16`), elsewhere first in `PATH`; the commands stop and say so when the version
  differs. The tools image has them for PostgreSQL 16; for another server, build it with
  `--build-arg PG_MAJOR=17`.
- The storage settings in `.env` (`S3_*`), as the app has them.

### Every night

Run it after the night's jobs (the retention job runs at 03:47 Riyadh time), for example at 04:30
Riyadh time (01:30 UTC) from cron on a machine that reaches the database and the storage:

```cron
30 1 * * * cd /srv/khayt && pnpm -s backup /var/backups/khayt >> /var/log/khayt-backup.log 2>&1
```

With Docker: `docker compose run --rm -v ./backups:/app/backups tools pnpm backup` (the container
runs as uid 1000, which must be able to write to `./backups`). On the server, `deploy/setup-server.sh`
sets this up ("The server").

Then:

- Copy each new backup off the server, encrypted (for example with `age` or `gpg`, or into an
  encrypted bucket at another provider), readable only by the people who run Khayt.
- Keep backups 30 days, as the privacy notice says (`RETENTION.backupDays`): what is deleted from
  Khayt must be gone from every backup by then. `pnpm backup` removes the older backups in its own
  folder; give copies kept elsewhere the same limit (a lifecycle rule on the bucket).
- A managed database's own snapshots or point-in-time recovery are worth having too; set them to
  keep 30 days or less.
- Check the log: a failed backup prints why and exits with an error.

### Restoring

A restore goes into a new, empty database, never over the one in use.

1. Stop the app and the worker.
2. Make a new database on a PostgreSQL server of the same major version or newer (with that
   version's client tools), with an owner role of the same name as before (`khayt`, unless you
   changed it: one policy names it). The app's role is shared by the whole server and is set up
   again by the restore.
3. Point `DATABASE_URL` and `DATABASE_OWNER_URL` at the new database (same users and passwords), and
   the `S3_*` settings at the bucket to fill (the same one, or a new one).
4. `pnpm restore <backup folder>`. It checks the backup's checksum, loads the database, gives the
   app's role its grants and limits again, puts every file back, queues the messages still waiting
   to go, and compares every table's row count with the backup's. It refuses a database that
   already has tables.
5. Move the numbering past what the shops gave out after the backup (next section), then start the
   app and the worker, check `/api/health`, and open a shop's order with its design picture.

With Docker, make the database and restore into it (then set `POSTGRES_DB=khayt_restored` in `.env`
before `docker compose --profile app up -d`):

```bash
docker compose run --rm tools sh -c 'psql "$DATABASE_OWNER_URL" -c "CREATE DATABASE khayt_restored"'
docker compose run --rm -v ./backups:/app/backups \
  -e DATABASE_OWNER_URL=postgresql://khayt:OWNER_PASSWORD@db:5432/khayt_restored \
  -e DATABASE_URL=postgresql://khayt_app:APP_PASSWORD@db:5432/khayt_restored \
  tools pnpm restore backups/2026-12-20T01-30-00-000Z
```

### What a restore doesn't bring back

Everything after the backup is missing: orders, payments, invoices, measurements and messages made
since. Shops must re-enter what they need, and two things need care before they start again.

**The numbering.** Order, invoice, credit note and design numbers would start again from the
backup's, and an invoice number must never be given twice. If the old database can still be read,
run this on it to get the statements to run on the restored one:

```sql
SELECT format('BEGIN; SELECT set_config(''app.tenant_id'', %1$L, true); '
           || 'INSERT INTO counters (tenant_id, name, value, updated_at) VALUES (%1$L, %2$L, %3$s, now()) '
           || 'ON CONFLICT (tenant_id, name) DO UPDATE SET value = greatest(counters.value, EXCLUDED.value), updated_at = now(); COMMIT;',
           tenant_id, name, value)
  FROM counters ORDER BY tenant_id, name;
```

If it can't, ask each shop for the last order and invoice numbers it gave out and write those
statements by hand: the shop's id, the counter (`'order'`, `'invoice'`, `'credit_note'` or
`'design'`) and the last number given out.

**Customers deleted since.** A customer deleted at their request after the backup is back in the
restored database, and must be deleted again (those the retention rule deleted go again on their own
that night). If the old database can still be read, this lists them, after the backup's `createdAt`
(in its `manifest.json`); give each shop's owner its list (the customer's page, Delete):

```sql
SELECT t.name_en AS shop, a.entity_id AS customer, a.at
  FROM audit_logs a JOIN tenants t ON t.id = a.tenant_id
 WHERE a.action = 'customer.deleted' AND a.after->>'reason' IS DISTINCT FROM 'retention'
   AND a.at > '2026-12-20T01:30:00Z'
 ORDER BY shop, a.at;
```

### The drill

Every three months, and after upgrading PostgreSQL, restore the latest backup into a scratch
database, as above, and check that `pnpm restore` ends with "every count as in the backup"; then drop
the scratch database. The tests do the same for each change (`tests/db/backup.db.test.ts`).
