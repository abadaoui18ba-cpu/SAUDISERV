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
