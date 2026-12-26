# Khayt (خيط)

Khayt runs men's tailoring shops and their workshops in Saudi Arabia, starting with the Saudi thobe: customers and measurements, design and customer approval, orders, the workshop, pickup, payments and tax invoices. One web app serves the counter computer, the owner's phone (installable PWA) and the workshop tablet. Arabic first, English second. It is sold to shops; it is not a marketplace. Customers never install anything: they get private links.

The full brief is `docs/brief.md`. Read it before any milestone work. Progress is in `docs/status.md`; decisions taken without the owner are in `docs/decisions.md`.

## Ground rules

- `prototype/` is the approved specification for screens, flows, wording and rules. Port behaviour, wording and look; never its architecture (global state, string-built HTML, re-render on click, patched functions, browser storage). Exception: the thobe images and the compositing logic from `prototype/photo.js`, ported into a component.
- Arabic is the default language and layout (RTL). Every screen, message, PDF and error exists in `ar` and `en`. Use logical CSS only (start/end, `ms-`/`me-`/`ps-`/`pe-`/`start-`/`end-`), never left/right. A test enforces this.
- Prototype data is invented. Use it only for the demo shop seed ("Al Noor Tailoring"). Never present an invented number as fact.
- Nothing fake in the product: a feature that isn't real yet is hidden, not simulated (brief section 8).
- Every rule and permission is enforced on the server, not only hidden in the UI.
- No secrets in the repo. `.env.example` lists every variable with a dummy value.
- Small commits. After each milestone: tests pass, types check, lint is clean, `docs/status.md` updated.
- Don't change anything in `marketing/` or `prototype/`.
- Not in release 1 (brief section 11): outside/central workshops and transfers, the consumption formula (a thobe's metres worked out from its measurements; the stock itself is in: decisions 405 to 430), expenses and reports, the customer wardrobe and reorder, other garments' realistic views, 3D, Excel import, subscription billing by card or a payment provider (the 7 free days, the lock, payments by bank transfer confirmed by Khayt's team, and the plans made in the console are in: decisions 293 to 324 and 380), the free-text design assistant.

## Stack

TypeScript (strict) · Next.js 16 App Router (`proxy.ts` replaces middleware; its docs for this version are in `node_modules/next/dist/docs`) · React 19 · PostgreSQL + Prisma (migrations in `prisma/migrations`) · Tailwind CSS with brand tokens as CSS variables · next-intl (`messages/ar.json`, `messages/en.json`) · pg-boss job queue · S3-compatible storage (Versity S3 Gateway locally; MinIO no longer ships images) · PDFs from HTML with headless Chromium · Vitest (rules) and Playwright (flows) · GitHub Actions · Docker.

There is no formatter: keep the code's style (single quotes, lines up to about 180 characters) and don't run Prettier.

Layout: `src/domain` pure business rules (unit-tested) · `src/server` data layer, auth and services (all tenant access goes through the scoped layer; Postgres row-level security is the second guard) · `src/app` routes and server actions · `src/components` UI · `src/worker` job worker · `e2e` Playwright flows.

Multi-tenancy: every tenant-owned table has `tenant_id`, row-level security is enabled and forced, and the app connects as a role without BYPASSRLS. Use `withTenant()` for tenant data; global tables (users, sessions, sign-in codes, email codes, the counted password tries and sign-ups, the dev outbox) are only read by the auth module, and the visits tables (visitors, page_views, admins: Khayt's own record, decisions 232 to 244) only by `src/server/tracking.ts`, `src/server/leads.ts` and `src/server/admins.ts`. Khayt's admin console (`/admin`, decisions 278 to 291) reads across shops only through `src/server/admin/`: figures from `app_admin_shops()`, the owners' mobile numbers from `app_owner_mobiles()` (decision 377), a shop's own page inside `withTenant()`, and its own global tables (admin_notes, admin_events, append-only). Khayt's subscription settings (`subscription_settings`, one row: bank account, contact; decisions 293 to 311) and its plans (`packs`, never deleted; decisions 312 to 324) are read only by `src/server/subscription.ts` and written only by `src/server/admin/subscription.ts`; the signs of life of the worker, the backups, Khayt's emails and the outside monitor (`system_beats`, decisions 371 and 375) only by `src/server/health.ts` and `scripts/backup.ts`; a shop's free days, paid time, plan and the numbers it paid for are columns of `tenants`, and `getViewer()` refuses a locked shop as it does a paused one. What a plan covers is counted and held by `src/server/limits.ts`: a service that opens a branch, adds a person or sets up a tablet calls `overLimit()` in its transaction (it takes the plan's lock). A customer link page knows only its token: `src/server/links.ts` reads that one link row through the `link_by_token` policy, then works in the shop with `withTenant()`.

Conventions for a new tenant table (`tests/db/rls-coverage.db.test.ts` fails when one of the first three is missing):
- `tenantId String @default(dbgenerated("app_current_tenant()")) @map("tenant_id") @db.Uuid`, `@@unique([tenantId, id])`, and every reference to another tenant table is composite: `fields: [tenantId, xId], references: [tenantId, id]`.
- In its migration: `SELECT app_enable_tenant_rls('table_name');` (enables and forces row-level security with the `tenant_isolation` policy).
- Add the model name to `TENANT_MODELS` in `src/server/tenant.ts`.
- Add a row for it to `createShop()` in `tests/db/helpers.ts`, so the isolation tests cover it.
- `pnpm db:migrate` re-runs `scripts/db-setup.ts`, which grants the app role access to new tables. Tables the app must not change or delete from (like `audit_logs`) get a REVOKE there.

Every migration only adds to the database: the version before goes on running while it is applied, and an update can go back to it (decision 370). Removing or renaming a column waits for a later version, once nothing reads it. A migration's file runs as one transaction, so no `COMMIT`, `CONCURRENTLY` or `VACUUM` in it (`tests/static/migrations.test.ts`): one that was cut off is undone, and `pnpm db:migrate` runs it again.

The six business sections are modules (docs/modules-architecture.md, decisions 385 to 392); of them, e-invoicing with ZATCA (`einv`), the stock (`stock`), purchasing (`buy`) and people (`team`) are built. A module's files are in a folder of its name in `src/domain/modules`, `src/server/modules` and `src/components/modules`. None imports another, the base imports none (`tests/static/modules.test.ts`): ask with `portOf()`, or with `askModule()` from the base's own work, which goes on when the module fails. Its pages start with `requireModule()` (that the section works; who may open it is a second check), its services with `assertModule()`. A service of the base that takes an order, moves money, finishes a stage or issues an invoice says so with `emit(tx, kind, id, at)`; a new way to do one of these says it too. Work outside a transaction, such as a call to another service, is a port's `work()`, asked for with `queueWork()`. What a module writes about a customer is in the copy of their data and goes when they are deleted, whether it is on or off: its port's `keptAbout()` and `forget()` (decision 426). `audit_logs` can't be changed, so what somebody typed about a person never goes in it.

E-invoicing (decisions 393 to 404, docs/operations.md) is there only with `ZATCA_ENV` and `EINV_KEY_SECRET`. A showroom's unit (`einv_units`) is locked with `lockUnit()` before it stamps, one counter value at a time; the documents are canonical XML written by `src/domain/modules/einv/xml.ts`: change nothing there without checking the hash. An invoice's printed copy asks the module (`papers`), and one that is `uncleared` never goes to a customer. Tests use the stand-in for ZATCA in `tests/support/zatca.ts`; browser tests start it on `E2E_ZATCA_PORT`.

The stock (decisions 405 to 430) is at `/stock`: cloth in whole centimetres, supplies in thousandths of their unit. What is left changes only by adding a row to `stock_moves` or `stock_supply_moves` (a trigger does the sum, and refuses any other change): never update `left_cm`, and put a mistake right with another movement. A cut told after a count changes nothing on a roll measured since: every movement of a cut is made by `movesOf()` (`src/domain/modules/stock/counted.ts`) and says when it was cut (`cut_at`); what nobody said yet is `src/server/modules/stock/unsaid.ts` alone. What is held isn't stored: `standingOf()` (`src/domain/modules/stock/standing.ts`) works it out from the open orders. The stock never stops an order or the workshop. Locks go in this order: the order, the cloth, the supplies. A plan's sections are ticked in the console (420); a paid shop has those its plan had when it paid.

Purchasing (decisions 431 to 446) is at `/purchasing`. A purchase order's state isn't stored: `stateOf()` works it out from what came (`buy_moves`, append-only: goods in, back, changed, kept for less). What a supplier is owed is `loadAccount()`: bills less credit notes and payments, never a stored figure. It writes nothing in the stock itself: `goods.ts` asks the stock's port (`takeIn()`, `takeOut()`…) in the same transaction, and the stock's pages ask purchasing's (`onTheWay()`, `cameWith()`). Locks go in this order: the purchase order, the supplier, the stock's, the drawer. The cutter sees orders without amounts (433), and the activity log never has a supplier's contact person, mobile, IBAN or note (445).

People (decisions 447 to 458) is at `/people`, the owner's alone; a worker's own page is `/w/<token>`, in five languages whose words are in `src/domain/modules/team/words.ts`, not in `messages/`. A mark of attendance is made by `addMark()` alone, which works out its working day; a wrong one is undone, never deleted. A place is compared and forgotten: only the distance is stored. Every write about a month's pay or an advance holds the person or the month (`lockPerson()`, `lockMonth()`); a payslip is never worked out again once agreed to. The worker's page asks whether the section works in each function of `phone.ts` (`tests/static/modules.test.ts`), and the key of a phone is tied to `APP_URL`'s host, so a browser test needs the app to run with an `APP_URL` of its own port.

Forms go through `useServerAction()` (decision 333); a `<select>` in one gets its choice as `defaultValue`, never `value`, or React puts the first choice back when the form is refused (`tests/static/forms.test.ts`). A service that saves something from a form is wrapped in `saveOnce()` with the form's `send()` (decisions 347 and 349): pressed again after the connection dropped, it saves once. What a page must still say once its form is gone goes through `?done=`. Prices say "VAT included", and tax invoices exist, only in a shop registered for VAT (`vatStatus()`, decision 350).

The knowledge center (`/knowledge`, `/en/knowledge`) is articles in `src/content/knowledge`, each in both languages: add one to `index.ts` and the sitemap, `/llms.txt` and `/llms-full.txt` have it. Each opens with a short answer and ends with common questions (decision 384). A public page with an address per language is listed in `src/i18n/urls.ts`; link to it with a plain `<a>` (decisions 381 to 383).

Money is integer halalas; dates Gregorian; digits Latin in both languages; time zone Asia/Riyadh. Job data carries ids only; a handler loads what it needs inside `withTenant()`.

Printed documents (order tag, workshop sheet) are HTML templates in `src/server/documents`, written with the escaping `html` tag (Next.js refuses `react-dom/server` in route handlers), and printed to PDF by `src/server/pdf.ts` with headless Chromium. Link to a PDF route with a plain `<a>`, never `next/link`, whose prefetch would make the document.

## Run, test, seed

```bash
pnpm install
cp .env.example .env              # then adjust if needed
docker compose up -d db storage   # Postgres and S3-compatible storage
pnpm db:migrate                   # app database role, grants, migrations (pnpm db:setup redoes only the role and grants)
pnpm db:seed                      # demo shop "Al Noor Tailoring" (replaces only that shop, and its stored files)
pnpm dev                          # app on http://localhost:3000
pnpm worker                       # job worker (messages, reminders)
pnpm backup [folder]              # whole system into <folder>/<time>/; pnpm restore <that folder> into a new database (docs/operations.md)
pnpm admin add <email>            # Khayt's admins, who open the console at /admin: shops, accounts, visits (also list, remove; a mobile number works too)
pnpm contact <05…> <email>        # how shops reach Khayt's team, on WhatsApp and by email: the console's Subscription contact, shown on the owner's dashboard and the landing page (decisions 378 and 379)
pnpm account reset-link <email>   # a link that sets a new password, for someone who forgot theirs (with emails off: with them on, the forgot page emails it)
pnpm account confirm <email>      # confirms an address by hand, for an inbox that can't receive the code yet
pnpm account set-email <05…> <email>  # an email address, and a link to choose a password, for an account made with a mobile number (no texted codes without a provider)
pnpm landing:shots [address]      # the landing page's pictures of the demo shop, from the running app, after pnpm db:seed
pnpm share:pictures               # the pictures a shared link to Khayt shows (public/brand/share-*.jpg) and favicon.ico, after a change to the landing's title, its button (which says the free days) or its phone picture
```

Everything in containers: see the top of `docker-compose.yml` (`Dockerfile` targets `app` and `tools`). Health check: `GET /api/health` (the database), `GET /api/health/all` (also the storage, the worker, the disk, the backups and the emails: for a monitoring service, decision 371).

The live server (a Hostinger VPS, usekhayt.com) runs `main`: `deploy/setup-server.sh <domain>` installs or updates it, with Caddy in front for HTTPS (`deploy/Caddyfile`, compose profile `public`); its secrets are made on the server, in `/srv/khayt/.env`, and never leave it (docs/operations.md, "The server"); `deploy/previous.sh` goes back to the version before, and `deploy/check-backup.sh` checks that the last backup can be restored (decisions 370 and 372; CI runs all three on a machine of its own, and on another tries the live server's next update from the version it runs: `LIVE` in `ci.yml`, to move on after each update of the server); `deploy/set-email.sh` turns its emails on with the owner's Resend API key, once Resend has taken a test email with it (decision 374), and `deploy/set-google.sh` its Google sign-in.

The workshop tablet: on the device, the owner uses Setup, Team, "Set up this device"; it then opens only `/workshop` until the owner signs it out from that page (or its `khayt_device` cookie is cleared). The demo shop's workers' PIN is 2468 when the seed runs with the app's `AUTH_SECRET`.

Printing locally uses the Chromium Playwright installs (`pnpm exec playwright install chromium`), or the one `CHROMIUM_PATH` names.

Signing in locally: a shop signs up at `/sign-up` with an email address and a password, and signs in at `/sign-in` (the mobile number it gives there is only the owner's contact, `staff.mobile`: nobody checked it, so it never goes in `users.mobile`, which signs in; decision 376); the demo shop's owner, `DEMO_OWNER_MOBILE`, signs in at `/sign-in/mobile` with a code, and every SMS goes to `/dev/outbox` (`SMS_DRIVER=dev`, as in `.env.example`). With `EMAIL_DRIVER=dev` (as in `.env.example`) emails go there too: a new account confirms its address with the code emailed there, and the forgot page's link lands there; with it unset, Khayt sends no email and asks nobody to confirm. "Continue with Google" shows only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; the browser tests give the app made-up ones and stand in for Google's page. The browser tests' browsers say "Playwright" in their description, so their pages aren't recorded as visits (e2e/tracking.spec.ts uses a person's). The browser tests need the demo shop seeded with that number; they create shops, and customers in the demo shop (with their designs and orders), under made-up 0509 numbers and `e2e-…@example.com` addresses, and remove them (with their stored files, and the password tries and sign-ups counted for the test browsers' network addresses) at the start of the next run, so never point them at a database with real shops.

Customer messages: `SMS_DRIVER` says who sends them. `hand` (the default, and the live server's until a provider is connected; decisions 342 to 346) has no provider: a message waits with `by_hand` true and no job, someone at the shop sends it from their own WhatsApp (`src/components/messages`, `changeByHand()`), and texted sign-in codes and offers are closed. `dev` keeps them in the outbox, as the tests expect. The demo shop always uses `dev`. A change that makes a waiting message old calls `refreshOrderMessages()`.

Checks: `pnpm lint` · `pnpm typecheck` · `pnpm test` (Vitest: `test:unit`, and `test:db` which needs the database, and no `pnpm worker` running on it: the worker would send the messages the tests expect waiting) · `pnpm test:e2e` (Playwright, desktop and 390 px phone; starts `pnpm dev` on port 3100 unless `E2E_PORT` names a running server; `e2e/by-hand.spec.ts` runs only when `E2E_HAND_PORT` names a second copy running with `SMS_DRIVER=hand`, as in CI) · `pnpm check` runs lint, typecheck and unit tests. CI (`.github/workflows/ci.yml`) runs all of them and builds and smoke-tests both Docker images.

Prisma refuses `migrate reset` from an AI agent without the owner's consent: don't bypass that; drop and recreate test data instead.

New migration: edit `prisma/schema.prisma`, then `pnpm db:migrate:dev --name <change>`; add row-level security for any new tenant table in the same migration.
