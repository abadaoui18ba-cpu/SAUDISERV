# Breach response

What to do when customers' or staff's personal data may have been seen, taken, changed or lost by
someone who shouldn't have: a stolen phone that was signed in, a leaked password or key, a shop's
data shown to another shop, a copy of the database or of the stored files getting out.

Two parties act. **The person running Khayt** (the operator: Khayt is each shop's processor) finds,
contains and investigates, and tells the shops. **Each shop affected** (the controller) tells SDAIA
and its customers, with the facts the operator gives it. See `docs/privacy.md` for the roles.

Commands run from the project folder, which is `/srv/khayt` on the server. There, `psql` and `pnpm`
are in the tools container: `docker compose run --rm tools sh -c 'psql "$DATABASE_OWNER_URL"'` opens
the database, to paste the SQL below into (`\q` leaves), and `pnpm …` is
`docker compose run --rm tools pnpm …`. `psql` connects as the database owner (`DATABASE_OWNER_URL`),
never as the app's role. Row-level security also applies to the owner unless it is a superuser, so
the commands for one shop set the shop first and name it, which works either way.

## In the first hour: contain

1. **Write down** when it was found, by whom and what was seen. From now on, note every step with
   its time: SDAIA will ask.
2. **Keep the evidence before anything deletes it.** Every night the worker deletes sign-in codes over
   a day old, ended sessions, and messages and access-log entries by the retention rule
   (`docs/privacy.md`). If those may matter, copy them first, for example:

   ```bash
   docker compose run --rm -T tools sh -c 'psql "$DATABASE_OWNER_URL" -c "\copy (SELECT * FROM sessions) TO STDOUT CSV HEADER"' > sessions.csv
   docker compose run --rm -T tools sh -c 'psql "$DATABASE_OWNER_URL" -c "\copy (SELECT * FROM sign_in_codes) TO STDOUT CSV HEADER"' > sign_in_codes.csv
   ```

   Keep the app's and the worker's logs (`docker compose logs app worker > logs.txt`) before any
   update or change of settings, which removes them, and don't delete or rebuild a server that may
   have been broken into: take a snapshot of it.
3. **Stop it**, by what happened:
   - **A person who should no longer get in** (a lost phone, someone who left): the shop's owner
     deactivates them in Setup, Team. They are out at their next request. A workshop tablet: the
     owner signs it out from the workshop page.
   - **A lost phone whose owner stays**: the person signs in on another device and uses "Sign out
     the other devices" in My account, which ends every session of theirs but that one. If the
     phone number went with it, they get the number back from their carrier first: codes go to it.
   - **Sign everyone out, in every shop** (sessions are not kept by shop):

     ```sql
     DELETE FROM sessions;
     ```

   - **One shop's customer links and workshop tablets** (replace the id; the shop's id is in
     `tenants`):

     ```sql
     BEGIN;
     SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true);
     UPDATE design_links SET revoked_at = now() WHERE tenant_id = app_current_tenant() AND revoked_at IS NULL;
     UPDATE order_links SET revoked_at = now() WHERE tenant_id = app_current_tenant() AND revoked_at IS NULL;
     DELETE FROM workshop_devices WHERE tenant_id = app_current_tenant();
     COMMIT;
     ```

     For every shop, run the same in a loop:

     ```sql
     DO $$
     DECLARE shop uuid;
     BEGIN
       FOR shop IN SELECT id FROM tenants LOOP
         PERFORM set_config('app.tenant_id', shop::text, true);
         UPDATE design_links SET revoked_at = now() WHERE tenant_id = shop AND revoked_at IS NULL;
         UPDATE order_links SET revoked_at = now() WHERE tenant_id = shop AND revoked_at IS NULL;
         DELETE FROM workshop_devices WHERE tenant_id = shop;
       END LOOP;
     END $$;
     ```

     The shop sends a customer a new link from the design or order page when needed.
   - **A leaked secret**: change it where the app is hosted, on the server in `/srv/khayt/.env`, then
     start what uses it again: `docker compose up -d`.

     | Secret | What changing it does |
     |---|---|
     | `AUTH_SECRET` | Every customer link made before stops working; workshop workers' PINs stop working (the owner gives new ones in Team); codes already sent stop working. Signed-in people stay signed in: delete the sessions as well. |
     | The app role's password (`APP_DB_PASSWORD`; in `DATABASE_URL`) | Run `pnpm db:setup` after changing it, which gives the role the new password. |
     | The owner's password (`POSTGRES_PASSWORD`; in `DATABASE_OWNER_URL`) | First in the database (`ALTER ROLE khayt PASSWORD '…';`), then in `.env`: Postgres reads the setting only when it is new. |
     | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | On the server, the storage takes the new ones from `.env`. Elsewhere, make new keys in the storage service and remove the old ones. |
     | The SMS or WhatsApp provider's key | Make a new one in the provider's console. |
     | `DEV_OUTBOX_KEY` | Change it; it only opens the development outbox, which a server with real shops doesn't have. |

   - **A server or the database broken into**: take the app and the worker offline, keep the server
     for investigation, change every secret above, and start clean servers from the last backup
     made before the break-in (`docs/operations.md`).

## In the first day: find out what happened

Who opened or downloaded which customers, and when (one shop; downloads are `customer.export`):

```sql
BEGIN;
SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true);
SELECT a.at, s.name_ar, s.mobile, a.action, a.customer_id
  FROM access_logs a JOIN staff s ON s.tenant_id = a.tenant_id AND s.id = a.staff_id
 WHERE a.tenant_id = app_current_tenant() AND a.at >= '2026-12-01'
 ORDER BY a.at;
COMMIT;
```

The shop's owner sees the same people's changes in Setup, Activity log (role changes, devices set up,
deletions, payments). A person's sessions, with their browser:

```sql
SELECT s.created_at, s.last_seen_at, s.user_agent
  FROM sessions s JOIN users u ON u.id = s.user_id
 WHERE u.mobile = '+966500000000'
 ORDER BY s.created_at;
```

Then write down, for each shop: what data (names, mobile numbers, measurements, designs and
signatures, invoices), how many customers, which ones, from when to when, and whether it may harm
them (for example calls or messages pretending to be the shop, or fraud).

## Within 72 hours: tell

1. **The operator tells each affected shop's owner** at once, by phone and in writing: what
   happened, when it was found, which data and which of its customers (the list from the queries),
   what was done, what is still unknown, and who to call.
2. **The shop tells SDAIA within 72 hours** of becoming aware, through the National Data Governance
   Platform, following SDAIA's Personal Data Breach Incidents Procedural Guide, when the breach may
   harm the people or their rights: a description, when and how it happened, the kinds and number
   of people and data affected, the likely consequences, what was done to contain it and to stop it
   happening again, and a contact. Register on the platform before going live: a law firm reports
   that some organisations could not register in time and sent the first notice by email to SDAIA's
   National Data Management Office within the 72 hours. (A draft amendment of October 2026 would
   require telling SDAIA of every breach, harm or not; check whether it has been adopted.)
3. **The shop tells the customers affected** without undue delay when it may harm them, in their
   language and in plain words: what happened, which of their details, what they can do, and who to
   ask. Khayt has no message to all customers in release 1 (offers go only to those who agreed, and
   aren't for this), so the shop calls them or writes to them another way. The operator can give
   the shop their names and numbers:

   ```sql
   BEGIN;
   SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true);
   SELECT name, mobile FROM customers WHERE tenant_id = app_current_tenant() AND id = ANY('{...}'::uuid[]);
   COMMIT;
   ```

## Afterwards

- Fix the cause and check the fix; if data was changed or lost, restore it from the backups
  (`docs/operations.md`).
- Write the record and keep it: the times (found, contained, SDAIA told, customers told), what
  happened, the data and people affected, and every step taken. SDAIA may ask for it.
- Change what would have caught it sooner, and note the change in `docs/decisions.md`.
