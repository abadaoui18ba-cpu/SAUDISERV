# Security

What keeps each shop's data to itself and its people, what the security review of M9 found and
changed, what it left as it is and why, and what to do when the deployment changes. Running the
system is in `docs/operations.md`, an incident in `docs/breach-response.md`, personal data in
`docs/privacy.md`. The numbers in brackets are decisions in `docs/decisions.md`.

## How it was reviewed

In M9 (December 2026), four reviews read the code, each from one side:

1. **Signing in**: codes, their limits, sessions and cookies, the workshop tablet and its PINs.
2. **Permissions and shops**: every server action and route, the roles, the shop-scoped data layer
   and row-level security.
3. **Customers' links**: approval, receipt and offer links, what each page shows and what it lets
   someone do.
4. **Files, printed documents and the database**: uploads, stored pictures, printing to PDF, SQL,
   the database setup and the dependencies.

Each finding was checked in the code before it was changed, and each change came with tests (for
the races, a test that fails without the lock). The pages also got their Content-Security-Policy
(below), and the browser tests fail on any page that breaks it.

## What guards the system

**Shops never see each other's data.**

- Every table a shop owns has the shop's id, and the app reaches those tables only through
  `withTenant()`, which names the shop for the transaction (`src/server/tenant.ts`).
- PostgreSQL's row-level security is on and forced on all of them, as a second guard: the app
  connects as `khayt_app`, a role that can't get around it, can't create tables, functions or
  schemas, and can't change or delete the activity log, the access log, payments, invoices,
  approvals or cash closes (`scripts/db-setup.ts`). Orders are cancelled, never deleted.
- Every reference between a shop's tables carries the shop's id, so a row can't point into another
  shop.
- Tests: one fails when a shop table lacks row-level security; others make two shops with a row in
  every table and check that neither can read or change the other's.
- A customer's link knows only its token: the page reads that one link, then works in that link's
  shop (`src/server/links.ts`, `src/server/receipts.ts`).

**Each person does only what their role allows.** Roles are owner, reception, cutter, tailor,
embroiderer, finisher, quality check and driver. The server decides who is asking from the session
cookie, never from the form, and each service checks the role before it reads or writes; pages hide
what a role can't do, but the server refuses it anyway. Values a page puts into its forms are
checked again as they arrive, since a changed request can send anything. Every change goes through
a server action, which Next.js refuses when a browser sends it from another site (and the session
cookie doesn't go with another site's requests anyway); the app's other routes only read, apart
from noting a download in the access log.

**Signing in** has no passwords.

- A 6-digit code goes by text message. It lasts 5 minutes and allows 5 tries.
- A number gets at most 5 codes an hour and 10 a day, and no more after 15 wrong codes in a day. A
  network address gets 30 an hour. Across Khayt, numbers that never signed in get 200 an hour (213).
- Codes and network addresses are kept only as keyed hashes.
- A session is a random 256-bit token in a cookie scripts can't read (HttpOnly, SameSite=Lax,
  Secure over https). The database keeps only its SHA-256, so a copy of the database signs no one
  in.
- A session ends after 30 days unused or 90 days in all; a person the owner deactivates is out at
  their next request; My account signs out every other device at once (219).

**The workshop tablet** is set up by the owner on the device. Workers sign in on it with a PIN,
kept as a keyed hash bound to the person. The tablet locks after 5 minutes without an action, timed
on the server (217). Wrong PINs count for a day and each one is in the activity log: every fifth
makes the worker wait 15 minutes, and the tenth stops the PIN until the owner sets a new one (216).

**Customers' links** are 256 bits, made from `AUTH_SECRET` and the link's id; the database keeps
only their SHA-256. A link page sends no referrer and asks search engines to leave it out. A link
does one thing: approve one version of one design with a signature or ask for a change; see one
order and its documents; or stop offers. The shop can stop a link, and links expire (approval 14
days, receipt 90).

**Pages in the browser.**

- Every page has a Content-Security-Policy with a new nonce (`src/server/csp.ts`): only the app's
  own scripts run, nothing frames a page, forms post only to the app and nothing is fetched from
  another site.
- Every response also says not to guess file types, not to be framed, not to share a window or a
  file with another site, and not to use the camera, microphone, location or payments. Over https,
  browsers are told to come back only over https.
- Text from the data is always escaped, on pages and in printed documents.

**Files.**

- The logo is uploaded only by the owner: PNG, JPEG or WebP, recognised from its first bytes (never
  SVG), at most 1 MB and 16 to 4000 pixels a side.
- A customer's signature and approved picture must each be a PNG of its exact size. The server reads
  its pixels and stores a PNG it writes itself, so the bytes a customer sent never reach anyone's
  browser or the printer (212).
- Files sit in private storage under the shop's folder and are served only by the app, after the
  same checks as the page that shows them.

**Printing.** Headless Chromium turns our escaped HTML into PDFs (`src/server/pdf.ts`). Each document
has every network request refused and runs no script, and the browser gets none of the server's
secrets. Two documents print at once and twenty may wait; customers' links have their own turn of
one at a time and three waiting, so they can't hold up the shop (218).

**The activity log** records who changed what in each shop, and the app can't change or delete it.
The owner reads it in Setup. **Backups** are made every night and kept 30 days; a copy taken off the
server is encrypted, and their restore is tested by CI and by a drill (210, 211, 372;
`docs/operations.md`).

**Settings.** No secrets are in the repository. The built app refuses to start with the example
`AUTH_SECRET` or the example `DEV_OUTBOX_KEY` (220). The development outbox, which shows sign-in
codes, works only with a development driver (for texts or for emails), and without its key only
under `pnpm dev`. With no driver chosen for texts there is no outbox and no texted code: the shops
send their messages themselves (342, 345, 346).

## What the review found, and what changed

| | Finding | What changed | Decision | Commit |
|---|---|---|---|---|
| M1 | A crafted signature or picture could claim another size, or inflate to hundreds of megabytes, and stop the server. | Strict PNG reading of the exact size, with a cap on the pixels; the server stores what it writes itself. A link that can no longer approve is refused before the files are read. | 212 | 3fc1701 |
| M2 | The limit per network address read an entry of `X-Forwarded-For` that the caller writes. | It reads the entry the proxy wrote (`TRUSTED_PROXY_HOPS`); requests from one address, then for one number, are taken one at a time. | 213 | 35116f6 |
| M3 | The hourly limits allowed about 219,000 code guesses a year against a million codes. | Limits per day; about 5,500 guesses a year. | 213 | 35116f6 |
| M4 | The pictures customers sent reached the printing Chromium, which ran without its sandbox and with the server's secrets in its environment. | Pictures are written again by the server; the printer runs no script and gets none of the secrets. | 212 | 3fc1701 |
| M5 | Text messages someone else pays for: two sign-ups or invitations at once could pass the limits; each offer could go once a day; a shop's name could hold a web address. | Sign-ups and team changes are taken one at a time; one offer a day per shop; no web addresses in shop names. | 214 | 313465c |
| L1 | Two owners taking each other's role at once could leave a shop without one. | Team changes are taken one at a time. | 214 | 313465c |
| L2 | A fitting could be closed with an outcome the page never offers. | Only "done" or "cancelled" is accepted. | | 3c8f709 |
| L3 | Values the pages bind into forms could make the server fail when changed. | Each is checked as it arrives. | | 3c8f709 |
| L4 | Each rework order was checked against the pieces delivered on its own, so a delivered thobe could be made again any number of times. | All rework orders together take at most the pieces delivered. | 215 | c4d89a9 |
| L5 | Someone who knows a number can stop it getting codes for a day. | Accepted, below. | 213 | |
| L6 | The development outbox opened without its key in any run but production, and compared the key in a way that can be timed. | Without its key only under `pnpm dev`; compared in constant time. | 220 | f32b012 |
| L7 | The tablet timed its 5 minutes on its own clock, and every page view renewed them. | Timed on the server; only actions renew them. | 217 | 6c0f456 |
| L8 | A right PIN wiped the wrong ones, and only the pauses were logged. | Wrong PINs count for a day; each is logged. | 216 | 5cf144a |
| L9 | A deployment that kept the example `AUTH_SECRET` would work; a lost phone stayed signed in. | The example values are refused; My account signs out the other devices. | 219, 220 | e399d66, 54dd3ed |
| L10 | Anyone with a receipt link could make the server print without limit. | The printer's wait is limited, and links have their own turn. | 218 | dbeb27f |
| L11 | A stopped link still shows the shop's name, logo and phone. | Accepted, below. | | |
| L12 | Locally, compose published the database and storage on every network. | On this computer only. | 220 | 4d4c89e |
| L13 | `pnpm audit` reported a high advisory in a package under Prisma's command line. | An override takes the fixed version; the audit is clean. | 220 | 993b52a |
| L14 | A failed query's values can reach the server's log. | Accepted, below. | | |
| L15 | Every role could create objects in the database's schema (PostgreSQL 16 already forbids it). | The setup takes that right from everyone but the owner, and a test checks it. | 220 | ff8a254 |

Before these, in the same milestone: the Content-Security-Policy with a nonce for every page
(a579b41).

## Left as it is, and why

- **Stopping a number for a day (L5).** Someone who knows a person's number can use up its codes,
  and the person can't sign in on a new device until the next day. Devices already signed in carry
  on, and the person sees the codes they didn't ask for. Any limit per number allows this; without
  one, codes could be guessed (213).
- **What a stopped link shows (L11).** Only the shop's public name, logo and phone, so the customer
  can call the shop. Nothing about the customer or the order.
- **Values in the server's log (L14).** When a query fails, the database library writes its values
  into the error, whatever its settings, and the error goes to the server's log. A visitor never
  sees it, only that something went wrong. The logs must be kept as privately as the database, and
  not longer than the backups.
- **Chromium's own sandbox is off.** It needs user namespaces, which containers usually refuse. What
  it prints is ours: escaped HTML, our fonts, the QR codes it draws and pictures the server wrote. If
  the host allows user namespaces, it can be turned on.
- **The logo isn't written again.** Only the owner uploads it, its type comes from its first bytes,
  and it never reaches the printer.
- **The session cookie has no `__Host-` prefix.** The cookie already belongs to the app's host only,
  and is Secure over https. The prefix would also stop a site on another host of the same domain
  from setting it. Deploy the app on a host name where nobody else runs a site under the same
  domain, or add the prefix then (it signs everyone out once).
- **Some read-only services check no role of their own.** The shop's branches, its profile, the
  setup checklist, an order's production and the workshop's workers return only what every member
  of the shop sees, and the pages that use them check the role first.
- **No budget of texts per shop yet.** The development driver sends nothing. Before real messages
  go out, see below.

## When the deployment changes

- **Hosting.** One proxy in front of the app, serving https, and the app reachable only through it;
  `TRUSTED_PROXY_HOPS` set to the number of proxies (`docs/operations.md`, In front of the app). The
  database and the storage are never reachable from the internet.
- **Settings.** An `AUTH_SECRET` of the deployment's own, kept like the database password; no
  `DEV_OUTBOX_KEY` where real shops work.
- **A text-message provider.** Set `SMS_DRIVER` to it; until there is one it is `hand` (342): real
  shops never run on the development driver. Before sign-ups open to the public, add a budget of texts per shop per day and an alert on
  new shops that send many (214).
- **Logs.** Kept as privately as the database, and not longer than the backups. On the server Docker
  keeps about the last 100 MB of each container's log, and an update, which makes the containers
  again, removes the ones before: update at least once a month (`docs/operations.md`, "Updating").
- **Backups.** Copied off the server encrypted, and the restore drill run (`docs/operations.md`).
- **Before each release.** CI passes (tests, browser tests, both images), and `pnpm audit` reports
  nothing high.
