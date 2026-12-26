# Personal data (PDPL)

Names, mobile numbers and body measurements are personal data under Saudi Arabia's Personal Data
Protection Law (PDPL). In law, each **shop is the controller** of its customers' and staff's data:
it decides what is kept and why. **Khayt is its processor**: it keeps the data for the shop and
uses it for nothing else. This page lists what the law asks, what Khayt does about each point, and
what is still open. It was checked against current sources on 20 December 2026 (listed at the end).

This is not legal advice. Before the first real shop signs up, a Saudi lawyer should read the
privacy notice and this page.

## What the law asks and what Khayt does

| The law asks | What Khayt does | Where |
|---|---|---|
| A privacy notice before data is collected, in a language the person understands, saying what is collected, why, on what basis, who receives it, how long it is kept, and the person's rights (PDPL article 12 and SDAIA's privacy policy guideline) | A public notice in Arabic and English for the customers of every shop and for their staff. Every customer link (approval, receipt, offers) and the sign-in screens link to it. Its periods are read from the retention rule, so it always says what the system does. | `/privacy` (`src/app/privacy/page.tsx`) |
| Consent for marketing, proof of it, and a free, simple way to withdraw it (Implementing Regulations articles 28 and 29) | Offers go only to customers whose consent is recorded, with its date; every offer ends with a link that stops offers in one tap without signing in; the shop can withdraw it on the customer's page. The audit log records each change. | Decisions 57, 157 to 161 |
| The right to access and to a copy | The owner downloads everything kept about a customer as one file: details, people, the whole measurement history, designs with their approvals and signatures, orders (with the cloth each piece is made from, and the cloth they brought), payments, invoices and messages. | Customer page, "Download data" (decisions 59 and 426) |
| The right to correct | The owner and the front desk change a customer's details; measurements get a new version, the old ones stay in the history. | Customer page |
| The right to destruction | The owner deletes a customer for good: details, people, measurements, designs and the pictures and signatures of their approvals. Tax invoices and their orders stay, without the customer's name, number or measurements, or the words typed about cloth they brought, as tax law asks. Not while an order is open or money is owed. | Customer page, "Delete" (decisions 59, 147 and 426) |
| Answering a request within 30 days | The notice tells customers to ask the shop, in person or by phone, and that the law gives it 30 days. Download and deletion take a minute. | `/privacy` |
| Destroying data once its purpose has ended (PDPL article 18) | The retention rule, applied every night (below), and backups kept 30 days. | `src/domain/retention.ts`, `src/server/retention.ts`, `scripts/backup.ts` |
| Security: access only by those who need it | Staff sign in with a code sent to their own mobile, workshop workers with a PIN on the shop's own tablet; each role opens only its sections and every permission is checked on the server; each shop's data is kept apart by the database itself (row-level security), and tests check it; a customer's link can't be guessed, and approval and receipt links expire. | `docs/decisions.md`, `tests/db/rls-coverage.db.test.ts` |
| A record of who accessed personal data | The access log records each opening of a customer (once per person every 10 minutes) and each download; the owner sees it on the customer page. The activity log (Setup) shows who changed what. | Decisions 58 and 202 |
| Notifying SDAIA of a breach within 72 hours, and the people affected without undue delay when it may harm them (Implementing Regulations article 24) | The breach-response note: what the operator and the shop do, hour by hour, with the commands to contain it. | `docs/breach-response.md` |
| Other people's details | A supplier's contact person, mobile and IBAN are kept for buying from them and paying them, seen by the shop's owner alone, and never written in the activity log. A supplier isn't deleted (its invoices are VAT records), but the person, the mobile and the IBAN can be emptied. | Purchasing, a supplier's page (decisions 431 and 445) |
| The shop's own workers | With People on, the shop keeps their attendance, wage, payslips, advances, leave, identity number, bank account and the days their papers end: seen by its owner alone, and each worker's own by them. Their place is compared with the shop's as they check in and forgotten: only the distance is kept. The phone's own lock says who they are; no fingerprint or face reaches Khayt. A sick leave says only its days, never the illness. The worker's page says all this before it records anything, in their language. Kept while the shop uses Khayt, as its labour records; the activity log has their changes without a figure somebody typed about them. | People, the worker's page, `/privacy` (decisions 447, 448 and 450) |
| Sensitive data, children | Body measurements are not among the law's sensitive data (health, genetic or biometric data used to identify someone, beliefs, origin, criminal records). Children appear only as a customer's family members, given by the parent with a birth year. | |

## The retention rule

Applied every night at 03:47 Riyadh time by the worker, shop by shop (`src/domain/retention.ts`):

- **Customers** with nothing at the shop for **5 years** (no order, payment, design, measurement or
  change to their details) are deleted as if they had asked. Their orders, payments and tax
  invoices stay under the stand-in without a name. Not while an order is open or money is owed: those
  customers wait, and the job tries again the next night. The activity log says "deleted after 5
  years without activity", done by Khayt.
- **Messages** to customers are deleted **12 months** after they were made, once they have gone,
  failed or were stopped.
- **Access-log entries** are deleted after **2 years**. The app's own database role can't delete
  from the access log; one database function can, and only entries older than two years.
- **Backups** are kept **30 days**, so whatever is deleted is gone from them too by then: `pnpm
  backup` removes its own older backups, and the operator gives copies kept elsewhere, and a managed
  database's snapshots, the same limit (`docs/operations.md`). A copy taken off the server is
  encrypted. A restore brings back customers deleted since the backup; the operator lists them and
  the shop deletes them again.
- **Kept on purpose**: tax invoices, credit notes, payments and their orders (VAT records), and the
  audit log, which holds ids and the names of fields, never a customer's details. Staff stay while
  the shop uses Khayt, so its records say who did what.
- **Workers' attendance, pay and papers** stay while the shop uses Khayt: the labour law makes the shop keep them. A
  lawyer should say after how long they may go once somebody has left.
- **Already in place**: sign-in codes go after a day, ended sessions at once, the development outbox
  after a week; customer links expire (approval 14 days, receipt 90 days).
- **The server's logs** can hold a customer's details when a query fails (`docs/security.md`), so
  the host keeps them as privately as the database and not longer than the backups: an update removes
  them, so the server is updated at least once a month (`docs/operations.md`).

## Open questions for the owner

1. **Where the data is stored.** It depends on hosting (brief section 13). The PDPL limits sending
   personal data outside the Kingdom; hosting in Saudi Arabia avoids the question. Once hosting is
   chosen, the privacy notice should say where the data is kept, and, if outside the Kingdom, the
   transfer rules apply.
2. **Who Khayt is.** The notice names Khayt but no company, address or contact, because none is
   known yet. Add the operating company's name and a contact for data questions (a data protection
   officer, if one is appointed) when they exist.
3. **The agreement with each shop.** A controller must use processors that give enough guarantees;
   Khayt's terms of service should say what it does with the shop's data (this page can be the basis).
4. **Registration with SDAIA.** The National Data Governance Platform asks some controllers to
   register (public bodies, those whose main activity is processing personal data, those processing
   sensitive data). A tailoring shop seems not to be among them; a lawyer should confirm, and say
   whether Khayt itself must register.
5. **The draft amendments.** In October 2026 SDAIA put amendments to the Implementing Regulations to
   public consultation: among them, telling SDAIA of every breach (not only one that may harm),
   treating an unanswered request as refused, and keeping proof of consent. Nothing here needs to
   change for the proof of consent (it is recorded with its date). Check the final text when it is
   adopted.

## Sources

The law and regulations as summarised by: Clyde & Co
(clydeco.com/en/insights/2026/10/sdaia-publishes-draft-amendments-to-the-pdpl), Akin Gump
(akingump.com/en/insights/alerts/saudi-data-and-ai-authority-proposes-amendments-to-implementing-regulations-of-the-pdpl-10-key-proposed-changes),
Al Tamimi (tamimi.com/news/sdaia-opens-public-consultation-on-proposed-amendments-to-the-pdpl-implementing-regulation/),
Baker McKenzie on SDAIA's breach notification guidance
(insightplus.bakermckenzie.com/bm/data-technology/saudi-arabia-publishes-guidance-on-data-breach-notification),
Al Tamimi's observations on registering with the platform
(tamimi.com/news/observations-and-tips-on-data-issues-in-ksa/), and the firms' PDPL guides of CMS,
DLA Piper, Morgan Lewis, PwC Middle East, Bird & Bird, Reed Smith and Securiti. SDAIA's own pages
(sdaia.gov.sa) could not be read from the development environment; read them, and its Personal Data
Breach Incidents Procedural Guide, before going live.
