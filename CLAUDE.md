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
- Not in release 1 (brief section 11): outside/central workshops and transfers, fabric stock and the consumption formula, expenses and payroll, reports, the customer wardrobe and reorder, other garments' realistic views, 3D, Excel import, ZATCA integration phase, subscription billing, the free-text design assistant.

## Stack

TypeScript (strict) · Next.js App Router · React · PostgreSQL + Prisma (migrations in `prisma/migrations`) · Tailwind CSS with brand tokens as CSS variables · next-intl (`messages/ar.json`, `messages/en.json`) · pg-boss job queue · S3-compatible storage (MinIO locally) · PDFs from HTML with headless Chromium · Vitest (rules) and Playwright (flows) · GitHub Actions · Docker.

Layout: `src/domain` pure business rules (unit-tested) · `src/server` data layer, auth and services (all tenant access goes through the scoped layer; Postgres row-level security is the second guard) · `src/app` routes and server actions · `src/components` UI · `src/worker` job worker · `e2e` Playwright flows.

Multi-tenancy: every tenant-owned table has `tenant_id`, row-level security is enabled and forced, and the app connects as a role without BYPASSRLS. Use `withTenant()` for tenant data; global tables (users, sessions, link tokens, devices) are only read by the auth and link modules.

## Run, test, seed

```bash
pnpm install
cp .env.example .env            # then adjust if needed
docker compose up -d db minio   # Postgres and MinIO
pnpm db:setup                   # create the app database role (once)
pnpm db:migrate                 # apply migrations
pnpm db:seed                    # demo shop "Al Noor Tailoring"
pnpm dev                        # app on http://localhost:3000
pnpm worker                     # job worker (messages, reminders)
```

Checks: `pnpm lint` · `pnpm typecheck` · `pnpm test` (Vitest; integration tests need the database) · `pnpm test:e2e` (Playwright) · `pnpm check` runs lint, typecheck and unit tests.

New migration: edit `prisma/schema.prisma`, then `pnpm db:migrate:dev --name <change>`; add row-level security for any new tenant table in the same migration.
