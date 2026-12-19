# Status

Release 1 milestones are in `docs/brief.md` section 10. Decisions taken without the owner are in `docs/decisions.md`.

| Milestone | State |
|---|---|
| M0 Foundation | Done |
| M1 Accounts and shop | Next |
| M2 Customers and measurements | Not started |
| M3 Design studio and approval | Not started |
| M4 Orders | Not started |
| M5 Production | Not started |
| M6 Pickup, payments and invoices | Not started |
| M7 Messages | Not started |
| M8 Phone flow | Not started |
| M9 Dashboard and hardening | Not started |

## M0 Foundation

**Works**
- The app shell in Arabic (default, right to left) and English: side menu on desktop with the prototype's seam and knots, bottom tabs on phones, "More" for the remaining sections, language switch, light and dark theme, logo, favicon and installable-app icons.
- Menus per role, enforced on the server: opening a section the role may not see answers "not found". Until sign-in exists (M1), every visitor is treated as the owner.
- Sections that later milestones deliver show which milestone brings them.
- Database: shop, branch, staff, garment types, add-ons, message templates, counters and audit log, each locked to its shop by row-level security and by the scoped data layer; the app's database role can't bypass either.
- Demo shop "Al Noor Tailoring" (3 branches, 11 staff, 7 garment types, 4 add-ons, 6 message templates): `pnpm db:seed`.
- Job worker (`pnpm worker`) on the database queue; it has no jobs yet (messages arrive in M7).
- Health check at `/api/health`.
- Docker: `app` and `tools` images and a docker-compose file for the database, file storage, app and worker. CI on GitHub Actions: lint, types, unit tests, database tests, browser flows on desktop and phone, and both Docker images.

**Checked**
- Lint, typecheck, 10 test files (42 tests): tenant isolation, row-level security on every shop table, links between shop tables that always carry the shop, the scoped layer (also with that layer switched off, to prove the tests catch it), counters, seed, queue, roles and menus, the ban on left/right CSS, and Arabic/English message parity.
- Browser flows (Playwright) on desktop 1440 px and phone 390 px, against the development server and against the production server in the Docker image: language default and switch, theme, side menu and tabs, current page marking, 404, touch targets of at least 44 px, health check.
- Screens looked at in Arabic and English, desktop and 390 px, light and dark.
- Docker, on a fresh database: the `tools` image applied the migrations, seeded the demo shop and ran the worker (it stops cleanly); the `app` image served the pages and its health check (200 with the database up, 503 with a wrong password).

**Not checked yet**
- CI has not run on GitHub yet. Its Docker job is the first real test of one line: this sandbox can't reach Debian's package server, so the local image test used the full Node base image instead of installing OpenSSL into the slim one.
- File storage: the storage container runs, but the app doesn't store files until M3.

## Running it

See `CLAUDE.md` ("Run, test, seed") for local development, and the top of `docker-compose.yml` for running everything in containers.
