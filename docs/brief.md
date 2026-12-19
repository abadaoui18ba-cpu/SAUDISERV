# Build Khayt (خيط): release 1

You are building Khayt (خيط), a system that runs men's tailoring shops and their workshops in Saudi Arabia, starting with the Saudi thobe. It is one system for the computer at the counter, the owner's phone and the workshop tablet. Arabic comes first, English second. Khayt is sold to shops. It is not a marketplace, and customers never install anything: they get private links.

I own this product and I don't write code. You build it; I decide scope and test it. I handle hosting and the accounts with outside providers.

## 1. What you have

- **The prototype.** A clickable HTML/JavaScript prototype that I approved. It is the specification for screens, flows, wording and rules. Link: https://claude.ai/artifact/KHAzAiACHmfzXqyZ9Z4qRK ("Khayt prototype"). If you can read Claude artifacts, read every file from there; if not, ask me to attach the files. It has 13 files (index.html, styles.css, three.min.js, core.js, views.js, studio.js, pro.js, photo.js, mobile.js, ai.js, ops.js, store.js, app.js) and 40 images in `thobe/`. Confirm you have all of them before you start.
- **This repository.** It already contains `marketing/` (launch plan, reels, social posts) and the final logo files in `marketing/brand/`. Don't change anything in `marketing/`.

Where things are in the prototype:

| File | What it holds |
|---|---|
| core.js | Sample shop data: branches, stages (`STG`), roles and permissions (`ROLE`, `PERM`, `PERMS`), garments (`GAR`), add-ons, fabrics, measurements (`MK`), customers, orders, message templates (`MSG`) |
| views.js | Dashboard, orders, production board, fittings, customers, stock, finance, reports, setup |
| studio.js | Design studio: garments (`SG`), option groups with prices (`OG`), presets, cloth, colour codes (`COLS`), buttons, design versions and approval states (`DST`), out-of-date measurements (`dzStale`), workshop sheet |
| photo.js | The realistic thobe view: one base photo plus aligned parts from `thobe/`, recoloured live (`thobePhoto`, `tphLayers`) |
| pro.js | Workshop screen (`V.station`), full-screen customer screen with signature, measurement figure |
| mobile.js | Taking an order on a phone in four steps |
| ai.js | Start page, menus per role (`ROLEV`), free-text design box (keyword rules), measurement sanity check (`measWarn`), dashboard suggestions |
| ops.js | Outside workshops, transfers, workshop link page, statements, fabric model, rolls and dye lots, customer's own cloth, consumption formula (`perM`) |
| app.js | Layout, menu, order page, new-order wizard (`wizPrice`, promised date `suggest`), measurement editing |
| store.js | Browser storage (prototype only) |
| styles.css | The last blocks ("Final brand" and the logo placements) are the current look; earlier blocks hold superseded palettes |

## 2. First steps, in order

1. Read the whole prototype and click through it in a browser, in Arabic and English, on desktop and at 390 px wide. Read `marketing/launch-plan.md`: it lists the features the launch videos promise.
2. Copy the prototype unchanged into `prototype/` in this repository, as the reference.
3. Save this brief as `docs/brief.md`. Create a short `CLAUDE.md` at the root with what every future session needs: what Khayt is, the ground rules in section 3, the stack, how to run, test and seed, and a pointer to the brief.
4. Send me one message with what you understood (10 lines at most), anything in the prototype that contradicts this brief, and those questions from section 13 that still matter. Then start M0 without waiting, using the defaults for anything I haven't answered.

## 3. Ground rules

- The prototype is a specification, not a code base. Port its behaviour, wording and look. Don't copy its architecture: global state, a full re-render on every click, HTML built from strings, functions patched by later files, browser storage. The one exception is the thobe images and the compositing logic in `photo.js`: port that logic into a component.
- Arabic is the default language and layout (right to left). Every screen, message, PDF and error exists in Arabic and English. Use logical CSS properties everywhere (start and end, never left and right).
- All data in the prototype is invented: prices, piece rates, capacities, fabric specs, the fabric consumption formula, the Ramadan date, the weekly and seasonal charts. Use it only to seed a demo shop ("Al Noor Tailoring") for demos and tests. Real shops enter their own data. Never present an invented number as fact.
- Nothing fake in the product. A feature that isn't real yet is hidden, not simulated (section 8).
- Every rule and permission is enforced on the server, not only hidden in the UI.
- No secrets in the repository. `.env.example` lists every variable with a dummy value.
- Small commits. After each milestone, tests pass, types check and lint is clean.

## 4. Stack (decided; tell me only if you see a real problem)

- TypeScript (strict) everywhere. One Next.js app (App Router, React) for the back office, the counter, the workshop screen and the customer link pages. On phones it is the same app, installable as a PWA. No native app in release 1.
- PostgreSQL with Prisma; migrations committed.
- Tailwind CSS with the brand tokens as CSS variables; right-to-left through logical utilities. An i18n library such as next-intl, with `ar` and `en` message files.
- Sign-in: mobile number plus a one-time code by SMS for owners and staff, rate-limited, with httpOnly session cookies. Workshop tablets: the shop signs the device in once, and each worker uses a 4-digit PIN to take and finish pieces.
- A Postgres-backed job queue (for example pg-boss) for messages and reminders.
- S3-compatible storage for signatures, design images and PDFs (MinIO locally).
- PDFs (invoice, receipt, workshop ticket, order tag) rendered from HTML with headless Chromium, because many PDF libraries break Arabic letter joining.
- Vitest for rules, Playwright for flows. GitHub Actions for lint, typecheck, unit and end-to-end tests.
- Docker and docker-compose for local runs. Keep everything portable: I choose the hosting provider and region later.

## 5. Data model (start here; extend it where the prototype shows a need)

- **Tenant** (one shop business: Arabic and English name, commercial registration number, VAT number, logo, settings) → **Branch** (showroom or workshop) → **Staff** (name, mobile, role, branch, piece rate, daily capacity, PIN).
- Every tenant-owned table has `tenant_id`. All queries go through a scoped data layer, with Postgres row-level security as a second guard. A test proves that a user of shop A can never read or change shop B's data.
- **Roles and permissions:** owner, front desk, cutter, tailor, embroiderer, finisher, quality inspector, driver. Permissions as in `PERM` and `PERMS` (core.js); menus per role as in `ROLEV` (ai.js).
- **Customer** (mobile number, unique per shop; name; home branch; VIP; preferred channel: WhatsApp, SMS or printed receipt only; marketing consent with its date; notes; company account with PO number) → **Profile** (the person who wears it: the customer or a family member such as a son, with a birth year) → **MeasurementSet** (the 9 measures in `MK` plus garment extras; unit cm; who took them and when; an "estimated" flag). A measurement set is never edited: a change creates a new dated set.
- **Catalog:** garment types with base price, fabric metres and work days (`GAR`); design garments and their option groups with price changes (`SG`, `OG`); presets; cloth types; colour codes (`COLS`), trim colours, buttons, patterns; add-ons (`ADD`). Each shop can edit prices and switch options off.
- **Design** (customer, profile, garment, cloth, colour code or custom colour, pattern, options, buttons, trim colour, monogram, version, status: draft, sent, change requested or approved; history). An approved version is an immutable snapshot: options, measurements, price, rendered image, signature, time, and where it was approved (counter screen or link).
- **Order** (number per shop in the A-1049 style; customer and profile; branch; type: new, alteration, rework at no charge, bulk; one or more items, each a design snapshot × quantity; add-ons; rush; promised date; fitting appointment; pickup code; delivery). The prototype shows one garment per order; model items anyway.
- **Stage progress** per item: Order taken → Cutting → Sewing → Embroidery (only with embroidery or a monogram) → Finishing and ironing → Quality check → Ready → Delivered. Each stage has an assignee, and every change goes into an event log (who, what, when).
- **Payment** (amount; method: cash, mada card or bank transfer; who; when), **Invoice** and **CreditNote**, **CashClose** per branch and day.
- **MessageTemplate** (`MSG` in core.js) and **OutboundMessage** (status, provider id, error).
- **AuditLog** for price and discount changes, measurement changes, approvals, payments, refunds, role changes and deletions.

## 6. Business rules (write a test for each)

1. The counter starts from the customer's mobile number. Typing it opens the customer and their profiles, or creates a new customer. Accept `05XXXXXXXX` and `+9665XXXXXXXX`; store the number in E.164. A customer without a phone is allowed and collects with the printed receipt.
2. Measurements are shown on the thobe figure with numbered labels and saved with who took them and when. On save, show the sanity warnings from `measWarn` (ai.js). They warn and never block.
3. Measurements are out of date after 365 days for adults, after 180 days for children, or when marked estimated (`dzStale`, studio.js). Out-of-date measurements block creating an order from a design until a quick re-check is saved.
4. Design price = garment base price + option prices + cloth premium + add-ons. "Send for approval" sends a private link. The customer approves with a signature or asks for a change with a note. Approval locks the design; any edit starts a new version that needs approval again. The workshop never starts cutting an unapproved design.
5. An order is created from an approved design, or directly for alterations, rework, bulk orders and garments without a design. The default deposit is 50% (a shop setting). Rush costs ×1.3 and takes about half the days. Twenty pieces or more is a bulk order. Rework is free and counts against quality.
6. The promised date is suggested from the garment's work days plus the current load against tailor capacity (`suggest`, app.js). Treat that formula as a first heuristic and make its inputs shop settings. The person at the counter can always change the date.
7. Late means past the promised date and not ready. At risk means due within a day with three or more stages left. Both show on the dashboard and the board.
8. The workshop screen shows each worker their next piece with every code (collar, placket, cuffs, pockets, colour code, buttons, monogram) and the measurements, plus a Done button. Quality check can send a piece back to an earlier stage, which counts as rework.
9. When an order is ready, the customer gets a message with the pickup code and the balance. Handing over needs the pickup code (or the printed receipt) and records payment of the balance or marks it as owed.
10. Prices include 15% VAT; VAT = total × 15 / 115. Store money as integer halalas. Individuals get a simplified tax invoice; company accounts get a tax invoice with their name and VAT number. Invoice numbers are sequential per shop and never reused; refunds are credit notes.
11. Customer link pages (approval, order status, receipt) need no login. They use an unguessable token that expires and can be revoked, and they never show internal notes, worker names, costs or margins.
12. Marketing messages go only to customers who opted in, and each one lets them opt out. Service messages (confirmed, fitting reminder, delayed, ready, delivered) follow the shop's settings.
13. Searching by name or number works in Arabic regardless of أ/إ/آ, ة/ه, ى/ي and diacritics.

## 7. Saudi requirements (check the current official rules; don't rely on memory)

- **ZATCA e-invoicing:** release 1 produces invoices that meet the generation phase, QR code included. Design the invoice model so the integration phase (XML, hash chain, cryptographic stamp, reporting to ZATCA) can be added without rework. Read ZATCA's current specification before you build it, and tell me which version you followed.
- **Personal Data Protection Law:** names, mobile numbers and body measurements are personal data. Provide an Arabic privacy notice, consent for marketing, export and deletion of a customer's data on request, a retention rule, an access log and a breach-response note. Check the current SDAIA requirements and list what you implemented.
- Gregorian dates by default. Numbers and measurements use Latin digits in both languages, as in the prototype. Currency: "ر.س" in Arabic, "SAR" in English.

## 8. What the prototype only pretends to do

| In the prototype | In the product |
|---|---|
| WhatsApp and SMS messages | Real, through a provider adapter. Until I choose a provider, a development adapter writes to an outbox page |
| Approval link, signature, order-status page | Real links and pages |
| Payments | Recorded at the counter. No online payment in release 1 |
| Tax invoices | Real and ZATCA-compliant (section 7) |
| Free-text design box ("assistant") | Keyword matching only. Leave it out of release 1 (section 12) |
| Measurement warnings, dashboard suggestions | Keep them as plain rules, and call them suggestions, not AI |
| 3D view | A rough form, not a real thobe. Leave it out |
| Weekly and seasonal charts in reports | Invented series. Compute everything from real data |
| "View as" role switch, "Reset sample data", browser storage | Real accounts and a database |
| "Start here" page | A demo landing page. In the product it becomes first-run setup (branches, staff, prices) |
| Ramadan countdown | A hard-coded date. Use a configurable table of Hijri dates |

## 9. Look and feel

- Follow the prototype's current look. The last blocks of `prototype/styles.css` ("Final brand" and the logo placements) override everything above them, which holds older navy-and-yellow and black-and-saffron palettes.
- Tokens: bisht ink `#16130F` (text, logo, primary buttons); thobe white `#FBF9F4` (backgrounds); zari gold `#A87412` (the logo's dot and one highlight per screen); zari light `#E0B04A` (on dark only); zari text `#8F6208` (gold words on white); calico `#F1EDE4` (panels); chalk grey `#6B6359` (secondary text); lines `#E7E1D6`. Status: ready `#1F7A4D`, in work `#2F5D8A`, late `#A8430B`, problem `#B3261E`. Gold never carries a status. The dark-theme values are in the same CSS block.
- Fonts: Alexandria for Arabic headlines, IBM Plex Sans Arabic for Arabic text, Inter for Latin text and numbers.
- Logo: `marketing/brand/khayt-wordmark.svg`, its reversed version and the icons in the same folder; the favicon is in the prototype's index.html. Don't redraw the logo.
- Thobe visuals: reuse `prototype/thobe/*.webp` and the compositing in `photo.js`. Release 1 needs the realistic view for the thobe only; other garments can stay simple drawings or be hidden.
- WCAG AA contrast, visible keyboard focus, 44 px touch targets on phones and tablets.

## 10. Release 1 milestones

Finish each milestone before starting the next. At the end of each one: tests, typecheck and lint pass; you ran the app and looked at the new screens in Arabic and English, on desktop and at 390 px; `docs/status.md` is updated; you committed and pushed. Then tell me in a few lines what works, what you checked and what you didn't.

- **M0 Foundation:** project, CI, Docker, database, i18n, tokens, logo, layout (side menu on desktop, bottom tabs on phones), demo shop seed.
- **M1 Accounts and shop:** sign-up with a phone code, shop profile, branches, staff invitations, roles and permissions, language and theme.
- **M2 Customers and measurements:** search by number or name, profiles, measurement history on the figure, sanity warnings, the out-of-date rule, preferences, consent.
- **M3 Design studio and approval:** thobe options, presets, colour codes, cloth, buttons, monogram; live front and back view with measurement labels; price; versions; full-screen customer screen with signature; approval link page; change requests; locking.
- **M4 Orders:** new order (from a design or direct), deposit, rush, fitting appointments, promised date, pickup code; order list with filters; order page with timeline; printable order tag and workshop ticket.
- **M5 Production:** board by stage, assignment, workshop screen with worker PIN, quality check and rework, load against capacity.
- **M6 Pickup, payments and invoices:** payments, balance, handover with pickup code, invoices and credit notes with QR code, receipt link, daily cash close.
- **M7 Messages:** editable Arabic and English templates, provider adapter, consent and opt-out, outbox with delivery status. Triggers: confirmed, fitting reminder, delayed, ready, delivered.
- **M8 Phone flow:** the prototype's "Mobile app": take an order on a phone in four steps (customer, measurements, design, approval → order).
- **M9 Dashboard and hardening:** KPIs and rule-based suggestions from real data, home screens per role, audit log screen, backups with a tested restore, a security review, and end-to-end tests of a full day (new customer → approval → order → workshop → pickup → invoice → cash close) in both languages.

Release 1 is done when a real shop can run a full day on it and two shops' data never mix.

## 11. Not in release 1 (don't build these until I ask)

Outside and central workshops with transfers, delivery notes, the workshop link page and statements (ops.js); fabric stock, rolls and dye lots, reservations, purchase orders, the customer's own cloth and the consumption formula (`perM`, which a real tailor must check first); expenses, receivables ageing and piece-rate payroll; reports; the customer's wardrobe and one-tap reorder; realistic views of the other garments; 3D; importing customers from Excel; the ZATCA integration phase; Khayt's own subscription billing.

## 12. Later: the design assistant

When I ask for it: turn a free-text Arabic or English description (for example "سكري قلاب كبك جبزور مخفي") into design options. Use the Claude API through the official TypeScript SDK (`@anthropic-ai/sdk`) with the model `claude-opus-5-5` and structured output limited to the catalog's option codes. Call it from the server only, with the key from the environment. Read the claude-api skill before you write that code. The person at the counter always confirms the result.

## 13. Ask me only about these (defaults in brackets)

1. Hosting provider and region [stay portable; I deploy].
2. SMS and WhatsApp provider [development adapter until I choose].
3. Domain name [none yet; use localhost].
4. Commercial use of the thobe images, which were generated with the ElevenLabs image API on my account [use them; I will confirm].
5. Anything that would change the scope of release 1.

For everything else, decide, write the decision in `docs/decisions.md`, and keep going.
