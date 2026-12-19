# Status

Release 1 milestones are in `docs/brief.md` section 10. Decisions taken without the owner are in `docs/decisions.md`.

| Milestone | State |
|---|---|
| M0 Foundation | Done |
| M1 Accounts and shop | Done |
| M2 Customers and measurements | Done |
| M3 Design studio and approval | Next |
| M4 Orders | Not started |
| M5 Production | Not started |
| M6 Pickup, payments and invoices | Not started |
| M7 Messages | Not started |
| M8 Phone flow | Not started |
| M9 Dashboard and hardening | Not started |

## M2 Customers and measurements

**Works**
- The counter starts from the customer's number: a whole number opens the customer; a number nobody has offers "New customer, take measurements" with the number filled in. Search by name works whatever the spelling of أ/إ/آ, ة/ه, ى/ي and diacritics, and by part of a number; Arabic digits are accepted.
- Customer details: name, number (optional: without one the customer collects with the printed receipt), branch, channel (WhatsApp, SMS, printed receipt only), marketing consent with its date, VIP, preferences and notes, and a company account with its VAT and purchase order numbers. A number belongs to one customer of the shop; the form links to the one who has it.
- The people a customer orders for (self, son, father, a company's standard sizes…), with birth year and age.
- Measurements as in the prototype: the nine measures beside the thobe figure with numbered labels and dimension lines, in centimetres or inches. The sanity warnings show as the values are typed and never block. Every save is a new dated version with who recorded it and how; the change from the previous version shows beside each value; earlier versions open on the figure.
- The measurement passport: valid, out of date (12 months, 6 for a child) or not measured; the quick check of length, chest and sleeve brings out-of-date measurements back.
- For the owner: download of a customer's data (JSON), deletion on request with confirmation, and the access log of who opened or downloaded it.
- The prototype's eight demo customers in "Al Noor Tailoring", one of them out of date.

**Checked**
- Lint and typecheck clean. Unit tests: 12 files, 135 tests (search and number formats, measurement parsing, units and limits, the warnings, the out-of-date rule, the quick check, contact rules, the figure's proportions). Database tests: 10 files, 75 tests (customers, people and measurement versions; a number in use; consent dates; branch checks; search in Arabic, by number and with wildcards typed; isolation between shops and row-level security on the four new tables; permissions per role; the access log; download and deletion; seed).
- Browser flows: 34 (17 on desktop 1440 px, 17 on phone 390 px), passed against the development server and the production build. They cover the counter flow from a new number to saved measurements (a mistyped sleeve warned but saved, the corrected version with its change, the same values refused), finding the customer again by name and by number in Arabic digits; inches and back, an earlier version on the figure, a son added; out-of-date measurements brought back by the quick check; a number already in use; the owner's download (its content checked) and deletion; the front desk measuring but refused the download and deletion; no sideways scrolling.
- Screens looked at in Arabic and English, desktop and 390 px, light and dark, and compared with the prototype's customers screen.
- The browser tests found one bug, fixed: after a quick check, the measurement form still showed the old values.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build; both Docker images built and started.

**Not checked yet**
- The figure on real tablets and phones (checked in Chromium only).
- Search speed with thousands of customers (decision 65).
- With a screen reader.
- From section 7, still to come in M9: the privacy notice, the retention rule, the breach-response note and the check of current SDAIA requirements.

## M1 Accounts and shop

**Works**
- Sign-in and sign-up with the mobile number and a 6-digit code by SMS. Until a provider is chosen, every text goes to `/dev/outbox`. Wrong codes count down, then lock; codes expire; a new code waits 60 seconds; limits per number and per network address. Arabic digits are accepted.
- After the code: the person's shops, invitations to join or decline, or a new shop (with its first branch, up to 5 shops per person).
- My account: the number, the current shop and role, switching shop, language and theme kept on the account (applied when signing in on another device), signing out.
- Setup, for the owner only, refused by the server to everyone else:
  - Team and roles: add and edit people (names, mobile, role, branch, daily pieces for workshop roles, still working here), send or cancel invitations, stop someone's access, and the permissions of each role.
  - Branches and rules: add, edit and close branches; VAT shown as a rule.
  - Shop details: names, commercial registration, VAT number, and the logo (upload, replace, remove), kept in S3-compatible storage.
- "Start here" steps on the owner's dashboard.
- Each role sees and opens only its own sections; any other page answers "not found".
- The shell shows the shop and the person signed in.

**Checked**
- Lint and typecheck clean. Unit tests: 8 files, 83 tests (phone numbers, code limits, registration and VAT numbers, roles and the last-owner rule, images checked by their bytes, no left/right CSS, Arabic/English text parity). Database tests: 9 files, 51 tests (codes and limits, sessions, sign-up, invitations across shops, isolation and row-level security on the new tables, logo storage with permissions and isolation, the scoped layer loaded twice, seed, queue, counters).
- Browser flows: 24 (12 on desktop 1440 px, 12 on phone 390 px), passed against the development server, the production build, and the standalone server the Docker image runs. They cover sign-up with a code (wrong code, Arabic digits), a new shop, sign-out; an invitation accepted in a second browser, where the front desk gets "not found" on Setup; a new branch; shop details with their checks; a logo refused when not a picture, then stored, shown and removed; language and theme saved on the account; no sideways scrolling on any new screen; and the M0 shell flows, now signed in.
- Screens looked at in Arabic and English, desktop and 390 px, light and dark.
- CI on GitHub passed all three jobs: the database tests and browser flows ran against the production build with S3-compatible storage, and both Docker images built and started.

**Not checked yet**
- Real SMS delivery: no provider is chosen, so no text leaves the app.
- The per-address code limit behind the production proxy (depends on hosting).
- Logo storage on a cloud S3 service: checked on the Versity S3 Gateway only.
- With a screen reader: the flows find every field and button by its label, but no screen reader was run.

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
- CI on GitHub passed all three jobs, including the Docker job, which builds both images from the Dockerfile as committed, migrates and seeds from the `tools` image and checks the `app` image's health.

**Not checked yet**
- File storage: the storage container runs, but the app stores no files yet (done in M1: the shop logo).

## Running it

See `CLAUDE.md` ("Run, test, seed") for local development, and the top of `docker-compose.yml` for running everything in containers.

To try the demo shop: sign in with `DEMO_OWNER_MOBILE` (0500000001 in `.env.example`) and read the code on `/dev/outbox`. A new number goes on to create its own shop.
