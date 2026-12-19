# Decisions taken without the owner

Brief section 13: decide, write it here, keep going. Each entry says what was decided and why. Anything here can be reversed; say which one and it becomes a task.

## Where the prototype and the brief disagree (sent to the owner on 2026-12-19)

The brief wins unless the owner says otherwise.

1. **Handover with a balance due.** The prototype refuses it; rule 9 lets staff record the payment or mark the balance as owed. Handover is allowed with "owed", logged with the staff member's name.
2. **Colour of "Late".** The prototype uses the red problem colour; section 9 makes late `#A8430B`. Late is `#A8430B`; red `#B3261E` stays for problems such as a failed quality check.
3. **Deposit.** The prototype records a 50% cash deposit automatically. The deposit is a real step: amount (50% by default, a shop setting), payment method, or no deposit.
4. **"Pay online" on the order-status page.** Hidden: there is no online payment in release 1.
5. **Earnings on the workshop screen.** Payroll is out of release 1, so the screen shows pieces finished, not money.
6. **Promised date.** The prototype's "working days" are calendar days. Work days are counted on the shop's working week, Saturday to Thursday by default.
7. **Launch-plan promises outside release 1** (fabric reserved per order and "thobes left in a roll"; one-tap reorder). Left out until the owner decides; the posts would need reworking.
8. **SMS and WhatsApp provider.** Not chosen yet, so sign-in codes and customer messages go to a development outbox page (section 8). A real shop can't sign in until a provider is connected.
9. **Domain.** None yet: the app runs on localhost, and the public address will be a setting.
10. **Thobe images.** Used while the owner confirms they may be used commercially.

## Product choices (M0)

11. **Menus per role** follow the prototype's `ROLEV`: the owner sees every section; front desk sees dashboard, orders, design studio, customers and fittings; the workshop roles (cutter, tailor, embroiderer, finisher, quality inspector) see the workshop screen and the production board, and start on the workshop screen. The prototype's separate "Mobile app" entry becomes the phone layout itself (M8). The prototype has no driver view: the driver sees orders only, matching their permissions (payment and handover).
12. **Phones get bottom tabs** (brief M0; the prototype scrolls the side menu sideways instead). Owner and front desk: Home, Orders, New order, Customers, More. Workshop roles: Workshop screen, Production, More. Driver: Orders, More. "More" lists every other section the role may open. The switch happens at the prototype's breakpoint: side menu from 901 px wide.
13. **Screens that aren't built yet** show a short "being built" note naming the milestone that delivers them, so the menu can be tested as it grows. It simulates nothing, and by the end of release 1 every such screen is either real or gone.
14. **Language and theme** are remembered on the device (cookies), not in the web address. Arabic is the default; the theme follows the device until someone picks one. Customer link pages will carry their own language (M3).
15. **Fonts are served by the app itself** (no calls to Google Fonts): nothing about the shop's users leaks to a third party, and the installed app works on a weak connection.
16. **Demo shop.** "Al Noor Tailoring" has a fixed id and is marked as a demo; `pnpm db:seed` replaces it each time and touches no other shop. Its numbers are the prototype's invented ones.
17. **Formats.** Gregorian dates, Latin digits in both languages, "ر.س" / "SAR", money stored in halalas, time zone Asia/Riyadh.

## Technical choices (M0)

18. **Versions.** Next.js 16.5, React 19.3, Prisma 7.10 (8.0 is still a release candidate), TypeScript 6.0 (Next's lint rules don't support a newer one yet), ESLint 9 (the Next and React plugins don't declare ESLint 10 support yet), Node 22.
19. **File storage, locally.** MinIO no longer publishes Docker images, so docker-compose runs the Versity S3 Gateway (Apache-2.0) instead. The app only speaks the S3 protocol, so any S3-compatible storage works in production.
20. **Keeping shops apart, three layers.** (a) Every query on shop data goes through `withTenant()`, which adds the shop to every query and refuses to write another shop's rows. (b) Postgres row-level security, enabled and forced on every shop table, with the shop taken from the transaction. (c) The app connects as a database role that can't bypass row-level security, can't change or delete the audit log and can't delete shops; migrations and the demo seed use the owner role. Links between shop tables include the shop id, so a row can't point at another shop's row. Tests cover each layer.
21. **Job queue.** pg-boss, in its own `pgboss` schema owned by the app role, so it can upgrade its own tables without the right to create schemas. Jobs carry ids only, never personal data.
22. **Health check.** `GET /api/health` answers 200 when the database answers, 503 otherwise; the Docker image uses it.
23. **Docker.** One Dockerfile with two images: `app` (the Next.js standalone server, non-root) and `tools` (migrations, seed and the worker). The full content-security policy comes with the security review (M9); basic security headers are on from M0.

## Product choices (M1)

24. **Sign-in is the mobile number and a 6-digit code by SMS**, for owners and staff alike; no passwords. A code lasts 5 minutes and allows 5 tries; a new one can be sent after 60 seconds, at most 5 an hour per number and 30 an hour per network address. Sign-up starts the same way: a number without a shop goes on to create one.
25. **Until an SMS provider is chosen** every text goes to `/dev/outbox` (decision 8). On a production build that page stays closed unless `DEV_OUTBOX_KEY` is set and given as `?key=…`, so a test deployment can be tried before a provider is connected.
26. **Sessions** last 90 days at most and end after 30 days without use. Signing out ends the session on that device only.
27. **One person, several shops** (a group of shops, or someone who works in two): the shop is chosen after the code and can be changed from My account. One person may create up to 5 shops.
28. **Staff join by invitation.** The owner adds the person with their mobile number and sends an invitation: one SMS in Arabic and English with the sign-in address. The person joins when they sign in with that number and accept. The same person can be invited again after 10 minutes; a shop sends at most 30 invitations a day (each will be a paid SMS once a provider is connected).
29. **Changing a person's number stops their access** until they are invited at the new number, so a number passed on to someone else can't open the shop. Stopping access keeps the person in the team list, with their history.
30. **A shop always keeps an active owner who can sign in**: the last one can't lose access, be made inactive or change role. A branch can't be closed while active people work in it, and the last open branch can't be closed.
31. **A new shop starts with one branch**, "الفرع الرئيسي" / "Main branch", which the owner renames or adds to.
32. **Setup has three tabs in release 1**: Team and roles, Branches and rules, Shop details (names, commercial registration, VAT number, logo). The prototype's other Setup tabs (catalog and prices, messages, operations) come with the milestones that use them. The "Rules" card shows only VAT for now (15%, included in prices).
33. **Left out of the team form**: the prototype's piece rate (payroll is out of release 1, decision 5) and the stock and reports permissions (neither is in release 1). The workshop PIN and tablet pairing come with the workshop screen (M5).
34. **"Start here" on the owner's dashboard**: shop details, adding people, sending invitations, as the prototype's step cards. Each step turns "done" by itself; the owner can hide the list.
35. **Language and theme follow the person**: they are kept on the account and applied when the person signs in on another device. On a device, its own cookie decides, so a switch takes effect at once.
36. **The shop logo** is a PNG, JPEG or WebP picture of up to 1 MB and 16 to 4000 px a side, checked by its content rather than its name. SVG is refused because it can carry scripts. Only the shop's signed-in staff can load it.
37. **Number fields** (mobile, code, registration numbers) are written left to right and stay aligned to the left in Arabic, as in the prototype.

## Technical choices (M1)

38. **Account tables are global** (users, sessions, sign-in codes, the development outbox) and only the auth module reads them. A person's place in a shop is a `staff` row holding their user id, under row-level security. Two read-only policies let a signed-in person see their own staff rows and the invitations to their number across shops, and the names of those shops; nothing else.
39. **Secrets at rest**: the session cookie is a random 256-bit token (http-only, `Secure` when the app's address is https) and the database keeps only its SHA-256, so a copy of the database can't sign anyone in. Codes and network addresses are kept as keyed hashes (HMAC with `AUTH_SECRET`).
40. **The per-address code limit trusts the proxy**: it reads the first `X-Forwarded-For` entry or `X-Real-IP`. In production the proxy in front of the app must set these (a hosting question); without them the per-number limits still apply.
41. **Forms are checked on the server only** (React server actions): one set of rules, the same answer with or without JavaScript, and the typed values come back with the errors.
42. **Files** go to S3-compatible storage through the AWS SDK. The bucket is created on first use, and the storage settings are checked when a file is first stored, so the app starts without them. Each upload gets a new key and the old file is deleted, so a logo can be cached for a year under its versioned address. Form uploads may be up to 2 MB.
43. **The scoped data layer's marker is shared between module copies** (Next.js loads route handlers and pages separately); a test loads the module twice to prove it.
44. **Browser tests** sign in through the real code screens with made-up 0509 numbers and read the codes from the development outbox. Tests that only read the demo shop get a session written straight to the database, so they don't use up the code limits. Each run first removes what the previous run left. They must never run against a database with real shops.

## Product choices (M2)

45. **One name per customer**, typed in any script, as the customer likes to be called (the prototype's Arabic and English pair of every name is demo data). Search by name ignores أ/إ/آ/ٱ, ة/ه, ى/ي, diacritics and tatweel; numbers may be typed with Arabic digits.
46. **The counter's number.** A whole number (05…, +9665…, 009665…, with or without spaces) opens that customer at once; a number nobody has offers "New customer, take measurements" with the number filled in. Three digits or more list the customers whose number contains them. Lists show the 50 most recently changed; more means typing more.
47. **Numbers are masked** (+966 5• ••• 4821) in lists and on the customer page, as in the prototype; the full number is in the details form.
48. **A customer without a phone** collects with the printed receipt: their channel is "Printed receipt only" and marketing consent can't be given.
49. **People (profiles).** A new customer starts with "Self"; a company account starts empty and adds its people or standard sizes. Up to 20 people per customer. A person added by mistake can be removed while they have no measurements. The age shows beside the relation when the birth year is known ("Son, 11 years", as in the prototype).
50. **A child** is a person under 18 by birth year (Riyadh calendar year): their measurements are valid for 6 months instead of 12. Without a birth year a person counts as an adult.
51. **Measurements** are kept in millimetres; each must be between 10 and 250 cm (the database checks it too), with one decimal, typed with a point, a comma or the Arabic decimal mark. Centimetres or inches is a choice per device; a value shown in inches and left untouched keeps its exact millimetres when saved.
52. **A save always makes a new dated version** with who recorded it ("Recorded by", the person signed in) and how it was taken: on the customer, from his own thobe, or estimated. The same values taken the same way are refused while the current version is still valid; out-of-date or estimated ones can be saved again as they are, which renews them.
53. **The sanity warnings** are the prototype's (`measWarn`), shown as the values are typed; they never block a save.
54. **Earlier versions** open on the figure for reference, read-only; changes start from the current version. Beside each value is the change from the version before.
55. **Out of date** (brief rule 3): after 365 days for an adult, 180 for a child, or when estimated. The measurement passport says so and offers the prototype's quick check: length, chest and sleeve measured again in centimetres (20 to 220 cm) and saved with the other six as a new version dated today; a change of more than 3 cm recommends a full re-measure. Estimated measurements can't be quick-checked: the customer must be measured. The block on making an order from out-of-date measurements is built with the design studio and orders (M3, M4).
56. **Preferences and notes** (up to 500 characters) are for the shop only; the customer never sees them.
57. **Marketing consent** is its own yes or no, with the date it was given or withdrawn. The audit log records the change and which fields changed, never the customer's details.
58. **Access log** (brief section 7): opening a customer (once per person per 10 minutes) and downloading their data are recorded; the owner sees the latest entries on the customer page.
59. **Download and deletion on request** (PDPL) are the owner's. The download is a JSON file with the details, people and the whole measurement history in centimetres. Deletion removes the customer, their people and measurements for good; the logs keep only ids. Tax invoices (M6) must be kept by law, so from M6 deletion will keep them.
60. **Who does what.** The owner and the front desk open customers and add people; taking measurements needs the "measure" permission (owner and front desk in the prototype's roles); the workshop roles and the driver don't open customers.
61. **Hidden until real:** the prototype's "New order" button, order count, lifetime value, balance due and order history on the customer page arrive with orders (M4) and payments (M6).
62. **Demo customers** are the prototype's eight. "Majed" keeps a 430-day-old version, as in the prototype, to show the out-of-date state. The school's channel is WhatsApp instead of the prototype's email (email is not a channel in release 1).
63. **Garment extras.** A measurement version holds the thobe's nine measures. The brief's "garment extras" (measures other garments need) are added with the first garment that needs them; until then other garments use the same nine.
64. **Planned for M9** with the rest of section 7: the Arabic privacy notice, the retention rule, the breach-response note and the check of current SDAIA requirements.

## Technical choices (M2)

65. **Search** matches a normalized copy of the name and the number in E.164, within the shop. A trigram index waits until a shop has enough customers to need it. LIKE wildcards in what is typed are escaped.
66. **Measurement versions can't be changed or deleted by the app** (as the audit log): a correction is a new version. Deleting a customer removes their versions through the database's cascade.
67. **The figure** is the prototype's photo compositing (`photo.js`) ported into a canvas component, with numbered labels and dimension lines; the images are served from `public/thobe` (decision 10).
68. **After a quick check** the page reloads with the result in the address, since the check leaves the page once the measurements are valid again.
