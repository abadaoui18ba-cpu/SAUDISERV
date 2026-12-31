# Status

Release 1 milestones are in `docs/brief.md` section 10. Decisions taken without the owner are in `docs/decisions.md`.

| Milestone | State |
|---|---|
| M0 Foundation | Done |
| M1 Accounts and shop | Done |
| M2 Customers and measurements | Done |
| M3 Design studio and approval | Done |
| M4 Orders | Done |
| M5 Production | Done |
| M6 Pickup, payments and invoices | Done |
| M7 Messages | Done |
| M8 Phone flow | Done |
| M9 Dashboard and hardening | Done |
| Landing page (after release 1’s milestones) | Done |
| Visits and leads (the owner’s request, after the landing page) | Done |
| The server (Hostinger VPS, usekhayt.com) | Live at https://usekhayt.com |
| Email and Google sign-up (the owner's request, after the server) | Done; live |
| Emails: confirming an address, and a forgotten password (the owner's request) | Done; on the live site once the key is typed there with `deploy/set-email.sh` (usekhayt.com is verified at Resend) |
| Khayt's admin console: shops, accounts, activity (the owner's request) | Done; live |
| Fixes from the owner's testing | Done; live |
| The free trial and the subscription (the owner's request) | Done; live |
| Plans and flexible subscriptions (the owner's request) | Done; live |
| Ready for the first campaign: the whole way walked as a new shop, and made smooth (the owner's request) | Done; live |
| The mobile number at sign-up (the owner's request) | Done; live |
| Reaching Khayt from the dashboard, on WhatsApp and by email (the owner's request) | Done; live |
| Seven free days instead of three (the owner's request) | Done; live |
| A knowledge center and search engines (the owner's request) | Done; live |
| The foundation of the business modules (the owner's request) | Done; live |
| E-invoicing with ZATCA, the integration phase (the owner’s request) | Built, and accepted by ZATCA's sandbox; its code is on the live server, off until the server is set up for it; to try in ZATCA's simulation with one real shop |
| Stock: cloth by the roll, held for its orders, cut, counted (the owner’s request) | Done; live; to tick in the middle and top plans |
| Purchasing: suppliers, purchase orders, their invoices, what the shop owes (the owner’s request) | Done; live; to tick in the middle and top plans |
| People: attendance, pay, leave, advances, papers (the owner’s request) | Done; live; to tick in the top plan |
| Accounts: profit, expenses, VAT figures, cash and bank, the accountant's file (the owner’s request) | Done; live; to tick in the middle and top plans |
| Marketing: seasons, campaigns, offers, the loyalty card, families (the owner’s request) | Done; live; to tick in the top plan |
| Products: what a shop sells beside what it makes: prices, counter sales, returns, what is left (the owner’s request) | Done; live; to tick in the console, in the plans that should have it |
| The guide: one film of the whole platform, and the way to it from every page (the owner’s request) | The film is on YouTube (31 December 2026); the way to it is done, and shows once the film's link is typed in the live site's console |
| The landing page: everything in Khayt, section by section (the owner's second design) | Done; live |

The live server runs `main` as it was on 27 December 2026 (8155732), with the products, the landing page's second design and the way to the guide: seen from outside on 31 December (the products' page asks for a sign-in, the landing page is the new one, and there is no film yet, so nothing of it shows). Checked page by page on the 26th, after its owner updated it (a20b7f9 then):
- It says that everything behind it is well (`/api/health/all`). Its 35 public pages open on a computer and on a phone, in both languages, without an error; the shop's pages ask for a sign-in, and the console isn't there for a visitor.
- Its console and its shops can't be opened from here. Instead, a shop made by the version before (17 orders) was updated here in the same way: its five sections were switched on, and the 207 pages that have a link opened without an error. A plan's sections were ticked in the console.
- **Found**: an owner who clicked through to the page of a branch's place, as everybody does, was told to allow the location however often they had. A browser keeps the Permissions-Policy of the page it loaded last, and the tests opened that page by its address. Its links load it afresh now, and the test clicks through; live since the update after. Workers check in from their link, which was never affected.

## The guide

The owner's request (27 December 2026): one video in Arabic that shows the whole platform, from creating an account to every section, on YouTube, and linked inside the platform, so that shops use Khayt without coming back to its team. Decisions 509 to 513.

**The film** (14 minutes 55 seconds, in Arabic, 17 chapters after the opening)
- The app itself, at the counter's computer, on phones and on the workshop's tablet, in a made-up shop with a year and a half of orders; the film says in its opening that the names and numbers are made up. The voice is a Saudi one from ElevenLabs' library (Mansour). No plan's price is in it, and e-invoicing is only mentioned, as it isn't on the live server yet. Khayt's WhatsApp number is in neither the film, its pictures nor its text on YouTube, as the owner asked: it was filmed with the number left empty in the console, which leaves the email alone.
- Shortened on 31 December 2026 from 18 minutes 42 seconds, as the owner asked: less than 15 minutes, which YouTube takes without checking a phone number (its own picture still asks for that). Every chapter is there. What went is small: 14 sentences and the ends of 9 others, such as uploading the logo, the week's list of fittings and the bank's figures; and the voice is 1.12 times quicker. Nothing was filmed or read again.
- The owner has it with its subtitles in Arabic and English, its picture, and the title, description, chapters and tags to paste in YouTube. The owner also has `khayt-v3-sources.zip`, with its scripts, its words, the voice's recordings and how to make it again: ask for it when the film has to change. None of it is in the repository. A film made again needs its own chapter times in `src/domain/guide.ts` (513).
- Checked, again after it was shortened: each sentence beside what is on screen while it is said, and each place where words went; the finished film's sound written down by a machine and laid against the script, no word missing; each subtitle within about a tenth of a second of its words; no picture with the WhatsApp number. How the words are pronounced was left to the owner's ear, who then published it.

**Published** by the owner on 31 December 2026: https://youtu.be/9KgafuFm0lU, on Khayt's own channel, for anyone to see. Read from YouTube that day: the right film (14:55), the chapters in its description at the app's times, and other sites may play it. The console of a copy of the app takes its link, and the guide's page asks YouTube for it at the chapter's second, in both languages. Not seen: the film playing in the page (YouTube takes the build environment for a robot), nor whether it has its subtitles.

**Left, in this order**: these chapter times in `main` (the owner's yes), and with them a small fix found by a test that failed by chance: a design ordered more than once now names its orders from the first to the last; the server updated; then the link pasted in the live site's console. Before the update, a chapter's button would jump to the longer film's time.

**Works**
- **The film's link is pasted in the console** (Subscription, beside the contact). From then on the film shows: on the landing page, on its own page with its chapters (`/guide`), in the knowledge center, on the sign-up page, in a new shop's first steps, and in "Help" above every page of a shop. Without a link nothing of it shows.
- **"Help" plays the chapter on the very page somebody is on**, over it, for everyone in the shop. The owner has Khayt's WhatsApp below it, as before.
- **Nothing is asked of YouTube until somebody presses play**, and the privacy notice says so.

**Checked** (27 December 2026)
- Unit tests of the chapters, of the link in each of the ways YouTube writes it, and of what the app lets into a frame; database tests of the setting.
- A browser test that follows it from nothing to everywhere it shows: a link that isn't YouTube's is refused; the landing page, the guide in both languages, the sign-up page, a shop on its owner's phone and at the front desk; what is asked of YouTube, and when. YouTube itself is stood in for.

**With it, wording put right**: what a cloth lacks to be bought says whether metres or whole rolls are missing; numbers are followed by the right form of the word in Arabic; and the way to the team's page is named as the menu names it.

## Products

The owner's request (26 December 2026): everything shops like these sell beside the thobe, added from the dashboard with a price and a stock, from a ready list or named by the owner. The seventh section, and the only one that isn't in the prototype. Decisions 487 to 508.

**Works**
- **A ready list of 36 items in eight groups**, from what ten Saudi men's shops sell on their own sites: the owner ticks what the shop sells and types its price. **"Other"** is the shop's own item: its name, its price, by the piece or by the metre, with sizes or colours or without, also added in the middle of a sale.
- **Selling at the counter**: choose, or scan a barcode; how it is paid, with the change to give back; the receipt and the tax invoice. For anybody, for a customer of the shop, for a company, or with a thobe's order. The owner may take something off.
- **What comes back**, whole or in part, or is changed for something else: one press writes the credit note and the new sale, and says how much to give back or to take.
- **What is left** of each size in each branch: counts, what came in, what went to another branch, what was damaged or given away. What runs low is on the dashboard. A sale is never stopped by the count.
- **What each item costs and earned**, by month and by showroom, the owner's alone.
- **With the other sections**: purchasing orders them and puts them on the shelf, the accounts count their cost in the month they are sold, e-invoicing sends their invoices, the drawer's close has their money. Any of them can be off.
- **Who sees what**: the owner everything; the front desk sells, takes back, counts and takes in, and never sees what things cost.

**Left out on purpose**: see the end of decisions 487 to 508.

**Checked** (26 December 2026)
- Lint and typecheck clean; 1,161 unit and static tests; 680 database tests in 38 files, 49 of them this section's; 194 browser tests (6 skipped), 8 of them new, on a computer and a phone, against a production build. The four new ones go through a new shop: the ready list and an item of its own, a sale and an exchange at the front desk, a scanner and a supplier's delivery, and two showrooms.
- The screens by eye, in Arabic and English, on a computer and a phone, light and dark; the receipt and the tax invoice of a sale.
- **A made-up shop of 40,000 sales in two years**: the page to sell opens in about a second and a sale is saved in under one; the accounts went from 3 seconds to 0.6 (decision 503).
- **A second reading by somebody who hadn't written it**, for what would go wrong in a real shop: eighteen findings. Sixteen are put right, each with a test where one could be written, and two are as they should be and are now written down (497 and 498). The ones that mattered: today's cost, once typed, changed what was earned on last month's sales; a scanner's Enter could record a sale before the item it had just read; a supplier's invoice for shemaghs counted as cloth, and again when they were sold; choosing another showroom emptied the basket; and goods sent back to a supplier left part of their price in what stayed.
- **It found one mistake that was live**, and it is put right here: in the accounts, a payment of VAT listed its quarters by the name they have in the code. A test now checks every section for words that don't reach the browser.

**Not checked yet**
- With a real barcode scanner and a receipt printer. The tests play the scanner, as something that types and presses Enter.
- By a real shop: whether the list and its sizes are what they sell, and whether one price for all sizes is enough.
- Its invoices with ZATCA's own service: the tests use the stand-in for it.

**Before shops pay for it**: tick it in the console, in the plans that should have it.

## Marketing

The owner's request (26 December 2026), the last of the six sections. Decisions 471 to 482.

**Works**
- **Before Eid**: what the workshop can still sew, what is promised and what is still to come, with the last day to take orders, which the order form then says and holds to. Five dates of the year beside it.
- **Six groups of customers** from the shop's own orders and measurements, and how many of each can get a message.
- **Campaigns** in the owner's words, by the customer's first name, to those who agreed; sent by the provider, or by hand from the shop's own WhatsApp, fifty a day at most; stopped at any moment; what each brought, as an estimate.
- **Offers that apply by themselves** when an order is taken (the fifth thobe, the family, until a day, coming back), and are on the order, the receipt and the tax invoice.
- **A loyalty card** that fills by itself, on the customer's page.
- **Families and occasions**: boys who have grown, and weddings and graduations with the last day to order for them.

**Left out on purpose**: see the end of decisions 471 to 482.

**Checked**
- Lint and typecheck clean. The rules have unit tests; the services 19 database tests, two of them with no provider connected, and the demo shop's own; three browser tests go through a new shop's owner and front desk, an order of five with its offer down to the customer's receipt (and refused once on the way), and every tab of the demo shop, in both languages, on a computer and a phone; one more sends a campaign by hand.
- The screens by eye, in Arabic and English, on a computer and a phone, light and dark; the tax invoice and the receipt of an order with an offer.
- A second reading of the whole section, which found fifteen faults, all put right or written down (decision 482), each with a test where one could be written. The ones that mattered: a loyalty card made longer could take back or give again what was counted, a card past its last day blocked a new one, the front desk could get round Eid's last day by moving an order's date, and a hem counted as an order of thobes.
- A made-up shop of 5,000 customers and 19,000 orders: every page of the sections opened in under a second (one took five the first time, on a busy machine, and not again), and a campaign to 4,700 people was written in two.

**Not checked yet**
- With a WhatsApp provider: none is connected.
- How many of a real shop's customers agreed to offers. A shop that never asked them has nobody to write to at first.

## Accounts

The owner's request (26 December 2026), the fifth of the six sections. Decisions 459 to 470.

**Works**
- **The month, from its sales to its profit**, from the shop's own invoices, cloth cut, wages and expenses; where the money went; six months side by side; how many pieces cover the month's fixed costs; each showroom by itself.
- **Expenses**: typed once, with or without a tax invoice, from the bank, a drawer or cash elsewhere; monthly ones proposed again; taken back when typed by mistake.
- **What each order kept of its price**, the weakest first, and a sum to try a thobe's price with.
- **What customers owe**, by age, with a reminder that opens the shop's own WhatsApp.
- **The VAT return's figures** for a quarter, boxes 1 and 7, with the last day to file. Khayt files nothing.
- **Cash and bank**: what each drawer, the cash elsewhere and the bank hold, what moved, what the shop owes, and the next 45 days with the lowest day.
- **The accountant's file** for a month, and closing it: a closed month's figures don't change.
- It takes in by itself what the shop did before it was switched on, and what the other sections do. Any of them can be off.

**Left out on purpose**: see the end of decisions 459 to 470.

**Checked**
- Lint and typecheck clean. The rules have unit tests; the services 29 database tests, among them that every entry balances, that the ledger can't be changed, and that the accounts of the demo shop say what Finance, Purchasing and People say; one browser test goes through a new shop's first month and the demo shop's tabs, in both languages, on a computer and a phone.
- The screens by eye, in Arabic and English, on a computer and a phone, light and dark.
- A second reading of the whole section, which found twelve faults, all put right, each with a test. The ones that mattered: a purchase invoice whose date was corrected stayed in the wrong quarter of the VAT return; closing one month put the cloth of all the months before it in that one; a payment of VAT made late counted for the wrong quarter; an invoice that came before its goods counted buttons as cloth; and opening the section for the first time in a big shop would have taken over an hour.
- A made-up shop with 32,000 payments and 16,000 invoices: about five seconds the first time, then well under a second a page.

**Not checked yet**
- By an accountant: the list of accounts, and the file in the program they use.
- The VAT figures against a return that a shop really filed.

## People

The owner's request (26 December 2026), the fourth of the six sections. Decisions 447 to 458, and 483 to 486.

**Works**
- **A file for each person**, the owner's alone: how they are paid, basic and housing, residence number, bank account, the day they joined, social insurance, and when their papers end.
- **Attendance from the worker's own phone**: a private link in Arabic, English, Urdu, Bengali or Hindi, no app. The phone's own lock says who, its place at that moment says that they are at the shop; only the distance is kept. Or with their PIN on the workshop's tablet, or by the owner's hand. Nobody is absent before they checked in once themselves.
- **Each branch's hours**, with Ramadan's, days off and the zone around the shop, set by standing in it and pressing a button or by pasting the place from Google Maps. Changed, they hold from the day the owner says; the days before keep theirs.
- **The days the shop is closed**, for the Eids, the national days or its own: nobody is absent on them, and what is worked on them is overtime. Khayt proposes the next ones.
- **The month's pay works itself out**: the wage, the pieces the workshop's screens counted, overtime, absence, insurance and the advance's instalment. The owner changes what they wish, agrees, downloads the wage file, and records it as paid from the bank or a drawer. Each worker reads their payslip on their phone; it prints too. A wage that changes, changes from a month on.
- **Leave and advances**, asked for on the phone and answered by the owner. A leave can be changed after it began. An advance comes back by itself from the pay.
- **Papers**: a reminder before a residence permit or an insurance ends, on the dashboard and in a list.
- **End of service**, as an estimate for a specialist to check; **the production line**: where the thobe waits, and what each worker makes.

**Left out on purpose**: see the end of decisions 447 to 458.

**Checked**
- Lint and typecheck clean. The rules have unit tests, the services 42 database tests, and one browser test goes through the whole of it on a computer and a phone, with a phone's lock and place played by the browser: refused from a kilometre away and when the lock says no, then accepted.
- The screens by eye, in Arabic and English, on a computer, a phone and the workshop tablet; the worker's page in its five languages.

**Not checked yet**
- With real phones: the fingerprint of an iPhone and of a cheap Android phone, and how sure they are of their place inside a mall.
- By a labour adviser, and by speakers of Urdu, Bengali and Hindi.
- The wage file with a bank or with Mudad.

**Before shops pay for it**: tick it in the console, in the top plan.

## Purchasing

The owner's request (26 December 2026), the third of the six sections. Decisions 431 to 446.

**Works**
- **Suppliers**, each with an account: invoices, credit notes, payments, what is owed and what falls due.
- **Purchase orders** (PO-1, PO-2…), with the message to the supplier written in their language to send from the shop's own WhatsApp. What to order is worked out from the stock's minimums and what orders lack.
- **Goods are received** in one go or in parts, roll by roll with the dye lot; the stock has them at once, and says before that what is on its way. A flawed roll goes back for its value or for another, or stays for less.
- **The supplier's invoice** is recorded from its paper and compared with the order. **Payments** from the bank or a drawer, for the invoices due first or for one.
- **The VAT to claim back by quarter**, with the list for the accountant. A record of each supplier: on time, short, flaws.
- **Who sees what**: the owner everything; the cutter receives goods and sees no amount.

**Left out on purpose**: see decision 446.

**Checked**
- Lint and typecheck clean; unit, database and browser tests, on GitHub too (c29799e). The screens by eye, in Arabic and English, on a computer and a phone.

**Not checked yet**: on the live server, and by a real shop with its own suppliers.

**Before shops pay for it**: tick it in the console, in the middle plan and the top one.

## Stock

The owner's request (25 December 2026), the second of the six sections. Decisions 405 to 430.

**Works**
- **The owner switches it on** in Setup, Sections. An empty shop is told the three things to do first: how much cloth a garment takes, its cloths, its rolls.
- **Cloth by the roll and its dye lot**, taken in by the metre or the yard, numbered by itself, with a label to print whose code opens the roll's page. The list says what is in the shop, held, free, and how many thobes it still makes.
- **An order holds its cloth.** The design finds its own cloth, or it is chosen as the order is taken: one of the shop's, the customer's own, or none. When there isn't enough it says so, and the order is taken all the same.
- **The cutter sees which rolls to cut from**, on their screen and the workshop tablet; the printed sheet names the cloth. "Done" records the cut, or they name another roll. A cut nobody could tell is asked for, until somebody says it, a count has it, or nobody knows; a wrong one is put right. A piece the quality check sent back takes only the cloth cut again for it.
- **A count** sets the shelf right under the name of who counted, in one go or roll by roll. Whatever was cut before it is in it, even when it is told afterwards. Cloth found on a roll written as finished goes back on it. Buttons and the rest come off with each thobe that is cut. Offcuts, waste, fast and slow cloth, and a log of every metre that nobody can change.
- **The customer's own cloth**, with what went back to them. It is in the copy of their data, and its words go when they are deleted.
- **Who sees what**: the owner everything; the cutter everything but amounts; the front desk the cloth and what is held.
- **On the dashboard**: orders short of cloth, cloths and supplies running out, cuts to say.
- **In Khayt's console**: the sections of each plan; a shop reads, before it pays, what a plan would take from it.

**Left out on purpose**
- Purchase orders and goods on the way are the purchasing section's; with it on, the stock shows them.
- What each cloth earns, and a forecast for Ramadan: the prototype's figures were invented (decision 417).
- How many metres a thobe takes: no source could be checked, so each shop types its own.
- A price for sewing alone, when the customer brings the cloth: prices stay as they are.

**Checked**
- Lint and typecheck clean; unit tests: 67 files, 839 tests; database tests: 32 files, 498 tests, 42 of them new; browser tests: 174 (6 skipped), 6 of them new, on a computer and a phone, against a production build and the real worker.
- **The stock's pages with each of the eight roles**: "not found" for whoever may not open one. In what the cutter and the front desk receive, on these pages and the others they open, there is nothing of what the cloth cost.
- Two people recording or putting right one cut at once, a form sent twice, a roll that changed while it was being counted; a stock that fails, with the order taken and the stage finished all the same.
- The screens by eye, in Arabic and English, on a computer, a phone and the workshop tablet, the main ones in the dark theme too; the workshop sheet and the rolls' labels as they print.
- **A very big shop** (the demo shop with 40 more cloths, 400 more rolls, 60,000 movements and 1,500 more orders: 500 waiting, 500 cut with no roll said, 500 sent back by the quality check): the stock's pages, an order's page and the dashboard answered in 0.03 to 0.39 seconds, the middle of five tries. The slowest single answer, the dashboard's first, took 0.5.
- The update from the live version, in CI, on a machine of its own.

**What a second review found, and fixed** before any of it reached the live site, each with a test:
- A cut told, put right or taken back after a count took its cloth off twice, or gave back what the count had found gone (427).
- A cut that reached the stock late was taken from the plan of that moment, which may name another roll by then (430).
- A piece the quality check sent back held a second length, and took a second set of supplies (429).
- An order was asked for its roll in the list and not on its own page, and nobody could end the question (428).
- A roll written as finished couldn't be counted, though cloth can turn up on one.
- An order cut from more than twelve rolls lost the thirteenth without a word.
- Rolls sent twice, the second time under another cloth, came in twice.
- A driver who opened an order, and whoever else assigns the workshop's work, were sent its cloth, against 415.
- How long a cloth lasts was worked out from the shop's first day with the stock, and not the cloth's own.

**Two faults of the orders found on the way, and fixed**, live since the update of 26 December 2026:
- A new order refused for one field put its deposit's payment method back to cash, so a deposit paid by card could be saved as cash, and the drawer's count come out wrong.
- A cancellation stopped by a payment recorded meanwhile kept the old amount until the page was reloaded, and put the refund's method back to cash. The page now comes back with the new amount and what was typed.

**Not checked yet**
- On the live server, and by a real shop: its own rolls, a label from a real label printer, its code read with a phone.

**Before shops pay for it**: no plan has the stock until it is ticked in the console (Subscription, then the plan). A shop that used it in its free days would lose it on paying for a plan without it.

## E-invoicing (ZATCA's integration phase)

The owner's request (25 December 2026), the first of the six sections. Decisions 393 to 404; how to turn it on is in docs/operations.md, "E-invoicing".

**Works**
- **Nothing shows until the server is set up for it**, then the owner switches it on in Setup, Sections.
- **Connecting a showroom** with the code from the Fatoora portal, and renewing its certificate.
- **A person's invoice** is stamped with ZATCA's QR code as it is printed, and reported by the worker. **A company's** is cleared before it can be handed over.
- **What needs the owner** is on the dashboard and the E-invoicing page: a company's missing details, a refused invoice, a certificate that ends. Each is put right there and sent again.
- **When ZATCA is down**, the shop goes on selling and the invoices are sent later, in order.
- **The record**: each invoice's documents, fingerprints and answers, and its XML to download.

**Checked**
- Lint and typecheck clean; unit tests: 55 files, 757 tests; database tests: 31 files, 456 tests, 16 of them new; browser tests: 162 (6 skipped), 2 of them new, on a computer and a phone, against a production build and the real worker.
- The invoices of a busy counter stamped at once: no counter value twice, and no break in the chain. Two workers at once: each invoice sent once.
- ZATCA silent, refusing an invoice, refusing the code; a certificate that ended.
- The canonical form and the fingerprint against libxml2, and the certificate request against OpenSSL.
- **ZATCA's standards and guides**, read rule by rule against the code (decision 402). It changed four things: a company's invoice while clearance is off, its date once it is put right, the date of supply on its credit note, and the label of a unified number.
- **On ZATCA's own developer sandbox**, Khayt's services connected a made-up shop, reported, cleared, credited and renewed, without a warning; broken documents were refused. The tests in the repository use a stand-in for ZATCA (`tests/support/zatca.ts`), so that they don't depend on its site.

**Not checked yet**
- `deploy/set-zatca.sh` on the live server. CI has a test of it since 25 December 2026, on a server of its own: the rehearsal, off, then the real one, each time with the same secret.
- With a real certificate: ZATCA's simulation needs a real shop's code from the Fatoora portal. This comes before any shop uses it for real.
- The three questions for a tax adviser (decision 402): the invoice for a deposit, the date of supply, and keeping invoices on a server outside Saudi Arabia.
- The knowledge center's article still says that Khayt doesn't connect to Fatoora, which is true of the live site until it is turned on there.

## The foundation of the business modules

The owner's request (25 December 2026). Decisions 385 to 392; how it works is in docs/modules-architecture.md.

**Works**
- **Nothing changes for a shop** until a section is built and the server is set up for it. All six are built; a shop sees a section once its plan has it and its owner switches it on.
- **Each section can be switched on or off by itself**, by the owner, when the plan gives it. The server checks it on every page and in every service.
- **What happens in a shop is written down** (orders, finished stages, payments, invoices), for the sections to take. The worker hands each one over once, and what the accounts and e-invoicing need waits for them.
- **A test fails when a section reaches into another**, or when Khayt itself comes to need one.

**Checked**
- Lint and typecheck clean; unit tests: 53 files, 736 tests; database tests: 30 files, 440 tests, 22 of them new; browser tests: 160 (6 skipped), on a computer and a phone, against a production build.
- An order from the counter to the handover with every section on, with none, and with each one alone; two jobs at once for one event; a section that fails; a section switched off and on again.
- The database update on the demo shop's data.
- The real worker, with the new jobs.
- With its first real section, e-invoicing, on 25 December 2026; and the update from the live version, in CI, on a machine of its own.

## The knowledge center and search engines

The owner's request (24 December 2026). Decisions 381 to 383.

**Works**
- **Thirteen guides**, each with a short answer on top, a contents list, common questions and, where useful, a table; `/llms.txt` and `/llms-full.txt` for AI tools. At `/knowledge` in Arabic and `/en/knowledge` in English: choosing shop software, opening a shop, pricing, measurements, fabric amount and kinds, design choices, Gulf styles, message templates, the Eid season, the workshop, VAT and e-invoicing. The home page's footer links to them, and each ends with the way to sign up.
- **The home page in English** has its own address, `/en`.
- **Search engines** get every page in both languages in `/sitemap.xml`, each naming its other language, with structured data.

**Not checked yet**
- The articles' wording, by someone who knows the trade and the tax rules; ZATCA's own pages (its site couldn't be opened from the session).
- On the live server, and in Google Search Console.

## Seven free days

The owner's request (24 December 2026): the free trial is 7 days instead of 3. Decision 380.

**Works**
- **A new shop has 7 free days**, and every page says so: the landing page, the sign-up's steps, the welcome page with its clock, the bar above every page and the subscription page. What happens after them is as before.
- **The shops that haven't paid get the same** at the update: 7 days from the start of theirs, which opens again one that locked before its seventh day. Days added by Khayt's team stay when they run longer, and a shop that has paid keeps its dates.
- **The pictures of a shared link** (WhatsApp, Facebook, X) say 7 days, at a new address, so that those sites don't show the ones they kept.

**Checked**
- Lint and typecheck clean; unit tests: 49 files, 704 tests; database tests: 29 files, 418 tests; browser tests: 156, on a computer and a phone, against a production build.
- The update on eight kinds of shops: in its free days, locked for 2 days and for 17, given days by Khayt's team (many, and a few), paid, paid once, and the demo shop. CI updates a server from the live version, and its shop, which signed up for 3 days, has 7 after it.
- The landing page, the sign-up's steps, the welcome page, the subscription page and the bar (5 days left, and the last day), looked at in Arabic and English on a phone and a computer.

**Not checked yet**
- On the live server: its owner updates it.

## Reaching Khayt from the dashboard

The owner's request (24 December 2026): their WhatsApp number, with WhatsApp's icon, and an email address, on the dashboard of whoever has just made an account. Decisions 378 and 379.

**Works**
- **On the dashboard**, under the greeting, a strip with WhatsApp's mark and the number, and the email address, for the shop's owner. Each opens its app with the shop's name already in the message.
- **"Help" with the same mark in the bar above every page**, and both on the page that follows signing up. The same mark stands on the landing page, the sign-in pages and the subscription page.
- **The number and the address are the console's** (Subscription, Contact), or typed on the server with `pnpm contact 05XXXXXXXX you@example.com`. They are nowhere in the code. Until one is typed, nothing shows.

**Checked**
- Lint and typecheck clean; unit tests: 49 files, 702 tests; database tests: 29 files, 416 tests; browser tests: 156, on a computer and a phone, against a production build, with a number and an address typed.
- A new shop's owner on a phone: the strip, the welcome page and the bar, with the shop's name in the message, in Arabic and English; the reception doesn't see them.
- The dashboard, the welcome page, the orders, the landing page, the forgotten password, the subscription page and the console's form, looked at in Arabic and English on a phone (320, 360 and 390 px) and a computer, and in the dark theme.
- `pnpm contact` with a number typed four ways, one of the two alone, and what can't be right, which it refuses. CI runs it on a server of its own, then looks for both on the landing page.

**Not checked yet**
- On the live server: its owner updates it and types the number and the address there. Whether the address has a mailbox can't be seen from here.

## The mobile number at sign-up

The owner's request (24 December 2026): a mobile number on the sign-up form, with no code sent to it, and confirming by email as before. Decisions 376 and 377.

**Works**
- **The form asks for it**, on the sign-up page and at the end of the landing page, and the page that makes a shop for someone who came with Google, or adds one, asks too, filled in when Khayt has it. A Saudi mobile, typed any way; it can't be left empty, and the form says what it is for.
- **Nothing is sent to it and it signs nobody in**: the emailed code stays the one confirmation. The owner changes or removes it in Setup, under Team and roles.
- **Khayt's console shows it** in the shops to call, the shops, a shop's page, the accounts and the spreadsheet: it calls, WhatsApp opens beside it, and the searches find it. The privacy notice says so.
- **A sign-up page that was open during the update still works**: its form makes the shop, without a number.

**Checked**
- Lint and typecheck clean; unit tests: 49 files, 702 tests; database tests: 29 files, 415 tests; browser tests: 156, on a computer and a phone, against a production build.
- The sign-up page (empty, and refused), the landing page's form, the new-shop page, the console's pages and the privacy notice, looked at in Arabic and English on a phone and a computer.
- A sign-up page opened on the live version, sent once this version ran in its place: it made its shop. CI does the same through the server's whole update.

**Not checked yet**
- On the live server: its owner updates it.

## Emails turned on

The owner's request (24 December 2026), after finding the page that said Khayt sends no emails. Decisions 373 to 375.

**Works**
- **No page says that emails are off**: "Forgot your password" on a server without them says that Khayt's team gives a private link, and where to ask for it. A link on a line of its own on the sign-in pages now starts where the text above it does.
- **`deploy/set-email.sh` tries the key first**: it sends a test email through Resend to Resend's own test address, says in words when the key is refused or the domain isn't verified yet, and changes nothing then.
- **The console says when emails stop going out**, first on its page, with the command that prints why, and `/api/health/all` tells a monitoring service.

**Checked**
- Lint and typecheck clean; unit tests: 49 files, 701 tests; database tests: 29 files, 410 tests; browser tests: 154, on a computer and a phone, against a production build.
- "Forgot your password", signing in, signing up and a spent password link, looked at in Arabic and English on a phone and a computer, with emails off and on, with and without a contact typed in the console.
- `deploy/set-email.sh` against stand-ins for Resend and Docker: a key nobody made, a domain that isn't verified, no answer, a sender that isn't one, the app that doesn't start; each time the settings stayed as they were. The key never shows in the list of running programs. CI runs it on a server of its own, from the refusals to the page that asks for an address.
- The same script against Resend itself, with throwaway settings: it refused a made-up key and a domain that isn't verified, in the words above, and took an email from `Khayt <no-reply@usekhayt.com>`, so the domain is verified there.
- Khayt's own emails (the code and the password link, in Arabic and English), sent by the app's code through Resend to its test address: all four were taken, and each one sent again with its key counted once.

**Not checked yet**
- An email in a real inbox, and whether it lands in the spam folder: once the key is typed on the server.

## Ready for the first campaign

The owner's request (December 2026): try everything as a new shop would, from the first visit to a full working day, because posts and ads on social media are about to start, and make sure it goes smoothly. Decisions from 325.

**Works**
- **Signing up**: a form keeps everything that was typed when it is refused, when the connection drops or when Khayt is being updated, and says what to do. A mistyped address (gmial.com) is asked about. On a phone the form is on the first screen.
- **Confirming the address**: the email's button confirms it in the browser that signed up, and anywhere else once the account's password is typed. The welcome page always follows. When Khayt itself can't send the code, the shop opens and the code is asked for a day later.
- **Room for many people at once**: the limits fit phones behind one mobile network, and shops can be made side by side (40 at the same moment in the tests).
- **Shared links and search engines**: a link to Khayt shows its title, line and picture in WhatsApp, X and ads' previews, in the page's language; search engines get robots.txt and a sitemap. A customer's link speaks of their design or order, with nothing of Khayt's.
- **Ads opened inside Instagram, TikTok, Snapchat or Facebook**: Google's button, which can't work there, gives way to the email sign-up, and the console says which app or ad the visit came from even when the link had no tags.
- **A new owner's first steps** now lead to the workshop and the first order, and the WhatsApp number and email address typed in the console show on the landing page and beside the email code.
- **Customer messages**: until an SMS or WhatsApp provider is connected, Khayt writes each message and the shop sends it from its own WhatsApp with one press: on the order's page, the phone's last step, the studio, and a list on the dashboard with the most pressing first. A message says "Sent" only when someone sent it, a changed date or payment changes the waiting ones, and those nobody sent are closed after 3 days. The messages shown as sent before, which reached nobody, are put right when the server is updated.
- **Nothing is booked twice**: when the connection drops after a press, pressing again gives the first answer back, for an order, a payment, a handover, a customer, measurements, a design, the cash close and the rest.
- **A payment recorded wrongly can be put right**, by the owner any time and by whoever recorded it the same day; the wrong entry stays, marked, with why.
- **VAT**: a shop that isn't registered says so once, and nothing then speaks of VAT or tax invoices. Orders that owe a tax invoice and have none are said on the dashboard and listed in Finance with what is missing, and issued together with one press.
- **Sales** on the dashboard are the orders taken, so every shop sees them; the drawer can be closed after midnight for the evening before.
- **Measured again after the order**: when someone with an open order is measured again and a value differs, the order and the customer's page say what changed and ask: use the new measurements, or keep the earlier ones. Once the piece is in the workshop the question says at which stage it is, and the worker's screen says to ask the front desk before going on. The order's sheet and screen follow the answer.
- **A piece sent back says why**: the inspector's reason shows on the worker's screen, the board and the order, until the piece passes that stage again.
- **A worker who leaves, or changes role**, leaves no piece behind: the pieces waiting for them are put back for anyone in that stage, and the owner is told how many.
- **An offer deleted before it went out** takes back the messages still waiting, and says how many.
- **The driver** sees on their list each delivery's address and where it is on the map, and can call or write to the customer from the order. Whoever takes orders can too.
- **"Opened" means a person opened it**: the preview that WhatsApp makes of a link no longer counts as the customer opening it.
- **Someone who is stuck can write to you**: the pages for a locked or paused shop, an account turned off and a forgotten password show the email address and WhatsApp number typed in the console, and My account opens whatever the shop's state. Until a contact, a price or the bank account is typed, the pages say that it isn't there yet instead of asking to write to nobody.
- **Khayt's console** opens on what is still missing before a shop can pay (a contact, the bank account, a plan with a price, emails), with where to add each. A transfer's reference recorded before, for this shop or another, is asked about before it counts again, and a payment sent twice counts once.
- **A customer's number typed wrongly**, once corrected, closes the links that went to the other phone; the open orders' messages wait again for the right one.
- **Updating the server** no longer shows anyone an error page: what people open or send waits a few seconds for the new version, and a form opened before the update can be sent after it. A backup is made first; what stops halfway is undone; a version that doesn't start gives its place back to the one before; and one command goes back a version by hand.
- **When something nobody sees stops** (the files, the messages' worker, the disk, the nightly backup), the console's first page says so first, with the command that puts it right. A monitoring service outside the server can ask the same at `/api/health/all`, and write to you.
- **Backups** are whole or not there, share the files that didn't change so that 30 days of them take far less room, and can be checked on the server with one command, away from what runs. One made before an update comes back working in the new version.
- **Smaller things**: a number pasted with hidden marks is taken; "عبدالله" finds "عبد الله"; searching orders looks in every tab; a customer's page says what they owe; fittings that passed are listed until they are dealt with; the number typed in a search goes with you to the new customer's form; a large photo is made smaller before it is sent as the shop's logo; a pressed button shows that it is working when the connection is slow.

**Checked**
- Lint and typecheck clean; unit tests: 49 files, 700 tests; database tests: 29 files, 409 tests; browser tests: 154, on a computer and a phone, against a production build, with a second copy of the app where shops send their messages themselves.
- The landing page, sign-up, confirmation, welcome and first-steps pages, the pages with messages to send, and the order, customer, fittings, board, workshop and driver's pages, looked at in Arabic and English on a phone and a computer.
- The whole way walked twice on a copy set up like the live server, the second time on the finished version and from an empty database: an ad opened on a phone, sign-up with mistakes, the shop with every price and garment, a team of 8, orders of every kind through the workshop to pickup and delivery, payments, printed documents, the cash close, a second shop in English, the console, the end of the free days, a payment, and everyone back in.
- Under load, with a shop of 20,000 orders beside 300 others: 100 and 120 people opening pages at once all got their page, and 40 forms sent at once by one account didn't hold up another shop. The same pages cost the server a little less than before this work.
- Updating a copy of that database took 6 seconds, and the version before went on working with it, which going back a version depends on.
- The live server's next update, tried on a machine of its own from the version it runs now, with the owner's command, while the site was being used: asked 475 times, it gave no error page, and didn't answer 4 times, in the second in which Caddy itself started afresh. No row was lost, and the shop's owner stayed signed in. Going back to the live version works, and so does an update that can't start: the live version runs on. CI tries this again at every change.
- Not tried here: the real WhatsApp (the tests stand in for its page), a real iPhone, and the browsers inside Instagram, TikTok and Snapchat (stood in for by their descriptions).

## Plans and flexible subscriptions

The owner's request (December 2026): more plans, such as Pro and Enterprise, made from the console, and a flexible plan, such as one workshop and several points of sale. Decisions 312 to 324; running it is in docs/operations.md, "Free days and subscriptions".

**Works**
- **Plans are made in the console** (Subscription, "New plan"): a name in Arabic and English and a line saying who it is for; a price for a month and for a year, either left empty for "price on request"; and what it covers: points of sale (the shop's open showrooms), workshops (its open workshop branches), people in the team and workshop tablets, each left empty for no limit. A plan is shown on the shops' subscription page, or kept for Khayt's team to give (a plan made for one shop). A plan is never deleted: it is retired, and the shops on it keep it until their paid time ends. A change counts from then on: a shop keeps what it paid for until its next payment.
- **A flexible plan** includes some points of sale and workshops and sells more, each at its own price for a month and for a year. For example SAR 149 a month with one workshop and one point of sale, and SAR 39 a month for each other point of sale: a shop with two points of sale pays SAR 188.
- **The price typed before** became the first plan, "Basic", shown and without limits, and the shops that had paid are on it, so nothing they have changes.
- **Confirming a payment** in the console now chooses the plan and, for a flexible plan, how many points of sale and workshops the shop pays for (at first what it has open; fewer is refused). The price shows as it is chosen, also with numbers typed in Arabic digits. While paid time runs, "Change the plan" moves a shop to another plan or other numbers at once, keeping the end of its paid time. Both are in Khayt's record with the plan, the price at the time and the reference.
- **The console** lists the plans with their prices, what they cover and how many shops are on each (opening the shops list on that plan). A shop's page shows its plan and how much of it is used. The shops list filters by plan, and the CSV file has the plan, the points of sale and the workshops.
- **The owner's subscription page** lists the shown plans priced for the shop as it is now (a flexible plan with the extras its open points of sale and workshops need), says which ones cover less than it has open, and marks its current plan with how much of it is used. Choosing a plan gives the amount to transfer and the year's saving, and puts the plan's name in the receipt's email and WhatsApp message. A plan on request offers to ask for its price.
- **The server holds what a plan covers** while paid time runs: opening a showroom or a workshop, adding or bringing back a person, and setting up a workshop tablet are refused beyond the plan, with what the plan covers. Setup shows how much of the plan is used beside the buttons that add, and "Change the plan" in their place once all of it is used. During the free days and in Khayt's demo shop, nothing is limited.
- Arabic and English, computer and phone.

**Checked**
- Lint and typecheck clean. Unit tests: 45 files, 619 tests (new, 16: a plan's checks, its price with extras for a month and a year and the year's saving, whether it covers a shop, the numbers a payment starts from, the room left, and the plan the subscription page starts on). Database tests: 24 files, 333 tests (new: a payment on a plan and on a flexible plan with its numbers and price; fewer than the shop has open, a retired plan and an unknown one refused; changing the plan; the limits on branches, the team and tablets while paid, none during the free days or in the demo shop, and three tablets set up at once with room for one; plans listed, retired and brought back, in Khayt's record; the console's counts per plan and its filter; the database's own checks on a plan, which the app can't delete). Run in this session, all passed but the 12 that store files (designs, the logo, backups): the file storage wasn't running here, and CI runs them.
- Browser flows: 134 (67 at 1440 px, 67 on a 390 px phone). New (2): a flexible plan at both sizes (the console starts at the 2 points of sale the shop has open, prices 3 typed in Arabic digits, warns about and refuses 1, confirms 2 for a year; the shop's page and record; Setup's branches show the use, refuse a third showroom with the plan's words, take the workshop, then offer "Change the plan", which opens the subscription page on the shop's plan). Changed: the free days' flow pays on a plan, with the price shown as it is chosen and the plan in the record; the console's settings flow now makes a flexible plan (a missing name, a price of 0 and an extra without its number refused; Arabic digits; the plan's page and its line in the list), then the bank account and contact, and the locked owner chooses the plan, priced for their 2 points of sale (SAR 188 a month, SAR 1,880 a year, saving SAR 376), with the plan in the receipt's messages, in English and on a phone; the console's CSV columns. Run in this session against the development server: the subscription and console flows (9 passed, 1 skipped as before), and the account, production and security flows, which open Setup's branches, team and tablets (36 passed; the 2 that upload a logo need the file storage). The other flows don't touch plans and weren't run here; CI runs all of them.
- Looked at in Arabic and English, at 1440 px and on a 390 px phone: the console's plans, a new plan's form with its errors, a plan's page, a locked shop's page and a paying one's with the plan picker, the shops on a plan; the owner's subscription page locked (with each plan chosen in turn: a plain one, a flexible one, one on request) and paid; and Setup's shop details, branches and team at the plan's limits. No sideways scroll.
- Found and fixed while testing: the console's plan picker showed its texts' keys instead of its words, and its price ignored numbers typed in Arabic digits, which the server takes.
- Once, the console's accounts list on a phone measured a sideways scroll; it didn't happen again in 5 more runs, and this change doesn't touch that page.

**Not checked yet**
- On the live site, signed in. There, "Basic" holds the price typed before; if none was typed and no shop had paid, there is no plan until one is made in the console.
- A real bank transfer, end to end, and a real phone.

## The free trial and the subscription

The owner's request (December 2026): after sign-up, a page that says the account is made and an email that confirms the address; 3 free days from sign-up (7 since 24 December 2026: "Seven free days", above); then the shop locks until it pays, with a way to subscribe or to contact Khayt. This brings in part of what decisions 224 and 287 had kept out (the trial and paying for Khayt; payment by card stays out). Decisions 293 to 311; running it is in docs/operations.md, "Free days and subscriptions".

**Works**
- **After sign-up**: the page says the account is made, shows the steps (account made, confirm your email, your shop opens free for 3 days) and takes the code from the email. The email has the code and a button that confirms the address in one click. The button confirms the address and nothing else: on another phone or computer it says the address is confirmed and offers sign-in, and the sign-up page left open moves on by itself. Then the welcome page: the shop's trial ticket (its 3 free days, the clock, when they end) and the first three steps. With emails off on the server, the welcome page comes straight after sign-up.
- **During the free days** the owner sees at the top of every page how long is left and "Subscribe", amber on the last day. The rest of the team doesn't. In the 7 days before a paid time ends, the same bar says when it ends.
- **When they end the shop locks** for its whole team: every page goes to the subscription page, which says the shop is locked and its customers, measurements and orders are kept. The owner sees the prices (a month, a year and what the year saves), the bank account with the IBAN to copy, and the email address and WhatsApp number to send the receipt to, with the shop's name already in the message; the rest of the team is asked to tell the owner. The workshop tablet says it is locked, the messages waiting for customers don't go, customers' links keep working, and nothing is deleted. On a phone the page opens on the shop's state, with a button down to how to subscribe.
- **Khayt's console**: a shop's page shows its subscription (free days, paid until, or locked since) with "Confirm a payment" (a month or a year, and the transfer's reference) and "Add free days" (1 to 30). Either opens a locked shop at once, and both are kept in Khayt's activity and the shop's own record. The shops list filters free trial, subscribed and locked; the overview counts them; the CSV file has the state and its dates. The new Subscription page holds the prices, the bank account and the contact; until a price or the account is typed, a locked shop is asked to write to Khayt for it.
- **The landing page** says it: "Try it free for 3 days", "Run your shop on Khayt, free for 3 days.", the trial among the hero's promises, and "What happens after the 3 free days?".
- Shops already on the live site get their 3 free days from the moment the update lands, so none locks the minute it does. Khayt's demo shop never locks.
- Arabic and English, computer and phone.

**Checked**
- Lint and typecheck clean. Unit tests: 44 files, 603 tests (new, 30: the free days and the lock, the dates a payment and added days give, the owner's bar, the console's settings and their checks, the new records' wording, the email's button, and a date with its year). Database tests: 24 files, 323 tests (new, 15: a new shop's free days; the lock on the back office, the workshop tablet and the messages, and not on the demo shop; a payment and added days, what they open and how they follow on, and what is refused; the settings, kept to their forms, that the app can't delete; the console's figures and filters; the email's button: once, for its address, and refused when altered, late, replaced or after too many wrong codes).
- Browser flows: 132 (66 at 1440 px, 66 on a 390 px phone), against the development server and the worker. In the whole run 122 passed and 5 were skipped (the 4 as before, and the settings test on the phone, which checks the phone inside the computer's run). 5 failed, in customer, order, payment and full-day flows this change doesn't touch: the development server ran short of memory and restarted itself mid-run, and each time a form was used before its page had finished loading (one lost the first measure typed). Run again, the 5 passed. New (6): the lock at both sizes (the bar during the free days, the colleague without it; once they end, the owner and a colleague sent to the subscription page from every page, the logo refused, the colleague without the steps, English; in the console, free days refused at 40, then 5 added and the shop open with the bar's new count; a payment refused without a period, then a month with a reference; the record; the owner's page subscribed, and back to the shop without the bar); the settings typed in the console are what a locked shop sees, on the computer (the page without settings first; a price of 0, a short IBAN, a broken address and number refused; what was saved tidied; the prices and the year's saving, the IBAN copied, the email and WhatsApp links with the shop's name; English; on a phone, the button down to the steps); and the email's button at both sizes (an altered link refused; it confirms the address on another browser without signing anyone in there, twice the same; the page left open moves on). Changed: sign-up's steps, the full day's welcome page, the landing page's words, the console's CSV columns.
- Looked at in Arabic and English, at 1440 px and on a 390 px phone: the account-made page, the page the email's button opens, the welcome page, the owner's bar, the locked subscription page for the owner and for a colleague, the subscribed page, the console's overview, the locked shops, a locked shop's page and a paid one's, the Subscription settings, and the landing page's start section and its new question. No sideways scroll.
- Found and fixed while testing: the locked page's empty space (the owner's screenshot): the shop's state and how to subscribe now sit side by side, the steps numbered, the IBAN copied in one tap, and on a phone a button down to the steps; the console's "Paid until" showed no year, which a year's payment needs.

**Not checked yet**
- On the live site, signed in, and the confirmation email from Resend in a real inbox, once emails are on there (`deploy/set-email.sh`).
- A real bank transfer, end to end. Payment by card isn't there: no payment provider is chosen.
- A real phone, and Safari on an iPhone.

## Fixes from the owner's testing

- **The figure follows each measurement as it is typed** (December 2026, decision 292). On a customer's measurement sheet, and in step 2 on the phone, a person not measured yet saw the thobe keep the reference size until all nine measures were typed. Now the length, shoulder, chest and sleeve each shape it as soon as they are typed (the others keep the reference), and each check before cutting shows once both measures it compares are typed. Both catch up when typing pauses for about 0.3 s, so a number on its way doesn't shrink the figure or flash a warning; the labels show each key at once.
  - Checked: lint and types; unit tests, 573 (new: the figure's shape and the warnings from part of a sheet); database tests, 308; the customer, phone, orders, studio and full-day flows at both sizes, with a new check that the figure grows taller once the length alone is typed (it fails against the old code). The figure after each of the nine measures in Arabic and English, on a computer and in the phone flow, and typed key by key: no dip on the way to 160, no warning flashing on the way to 112.
  - Not checked: a real phone or tablet; on the live site.

## Khayt's admin console

The owner's request (December 2026): a simple admin for a SaaS, to manage the clients and the users. Decisions 278 to 291; how to use it and who can is in docs/operations.md, "Khayt's admins and the console".

**Works**
- `/admin`, for Khayt's admins only (`pnpm admin add`, on the server): "Khayt admin" on My account and on the page for choosing a shop opens it. Six sections: Overview, Shops, Accounts, Visits (the leads screens, as before), Activity and Admins. Anyone else gets "not found" at every page, every action and the CSV file.
- **Overview**: the shops (new in 30 days, active this week, quiet, paused), orders and customer messages in the last 30 days, the accounts (new, email to confirm, turned off), how far the shops made in the last 30 days got (a customer, an order, an invoice), the shops to call (new ones still without an order after 3 days; ones that made orders, then went quiet) with their owner's address or number, and the newest shops. Khayt's demo shop is left out of the figures. Each figure opens the list it counts.
- **Shops**: every shop, newest first, with its owner, when it was made and last used, its customers, orders and team, and its state; a search by the shop's or owner's name, address or number; filters with their counts; 50 a page; a CSV file of what the list shows. Never a customer or money.
- **A shop's page**: its figures, details (registration and VAT numbers, branches), team and their accounts; Khayt's notes (kept as written, with who and when); pausing, with a reason only Khayt's team sees: its team can't open it (the page for choosing a shop says it is paused and how to reach Khayt), its workshop tablet stops, its messages to customers don't go; its customers' links keep working and nothing is deleted. Resuming opens it again. The demo shop can't be paused. What Khayt's team did to the shop is at the bottom.
- **Accounts**: everyone who can sign in, with their shops and state (admin, turned off, email to confirm); a search by name, address, number or shop; filters. **An account's page**: how it signs in, its shops, where it is signed in; sign it out everywhere, confirm its address by hand, email it a password link (with emails on; the admin never sees the link), and turn it off after a second step: signed out everywhere, and every way of signing in says it is turned off, until it is turned on again. Admins' accounts, the admin's own included, can't be changed here.
- **Activity**: everything Khayt's team did in the console, newest first, with who, when, the reason and the devices signed out; also narrowed to one shop or account from their pages. The app can add to it, never change it.
- **Admins**: the list, read only, with the commands that change it on the server.
- Arabic and English, computer and phone.

**Checked**
- Lint and typecheck clean. Unit tests: 42 files, 571 tests (new, 31: shops' states, filters, the shops to call, activation, what can be done to an account, searches, notes and reasons). Database tests: 23 files, 308 tests (new, 15: the figures across shops without a customer or money; pausing and everything it stops; notes; turning an account off and on and what it refuses; signing out; confirming; the password email; the activity record; the overview; the CSV's shops; the admins list).
- Browser flows: 126 (63 at 1440 px, 63 on a 390 px phone), 121 passed and 4 skipped as before, against the development server and the worker. In the whole run one payment test failed once on the phone: under the run's load its handover took 4.9 s against a 5 s wait (the handover was recorded and its page then opened); run again alone it passed twice at each size. New (4, the console's two flows at both sizes): the shops, closed to anyone else at every page and the CSV file; an admin finds a shop by its owner's address, a note refused empty then added, a pause refused without a reason then made; its owner is sent to the page for choosing a shop, which says it is paused without the reason; resumed and open again; the record; English; the CSV. The accounts: found by their shop's name, signed out everywhere and signing in again, turned off after the second step (cancelled first): their page goes to sign-in and their password to the turned-off page; turned on again; the record and the activity page; the admin's own account and the admins page. The visits' test now reaches the visits through the console.
- Looked at in Arabic and English, at 1440 px and on a 390 px phone: the overview, the shops, a new shop's page and the demo shop's, the accounts, an account's page and its turning-off step, the activity and the admins. No sideways scroll.
- Found and fixed while testing: the shops and accounts lists repeated the page's title (they now say how many they show); the overview's figures were one uneven block (now shops, then accounts); an owner's Arabic name sat at the far side of its cell in English; the visits' browser test still looked for the old "Visits and leads" button.

**Not checked yet**
- On the live site, signed in.
- Many shops: the lists are worked out from one query over every shop, which is quick for hundreds of shops; thousands would need the search and pages in the database.
- A real phone, and Safari on an iPhone.

## Emails

The owner's request (December 2026): emails that confirm an account's address and reset a forgotten password, through a good provider. Decisions 266 to 277; setting it up on the server is in docs/operations.md, "Emails".

**Works**
- One setting turns emails on: `EMAIL_DRIVER=resend` sends them through Resend, the provider recommended to the owner; `dev` keeps them in `/dev/outbox` (locally and in the tests); unset, Khayt sends none and asks nobody to confirm anything, as before. On the server, `deploy/set-email.sh` asks for Resend's API key without showing it, and for the sender (`Khayt <no-reply@usekhayt.com>` unless another is typed), writes them into `/srv/khayt/.env` and restarts the app; if the app doesn't start, the earlier settings are put back.
- With emails on, an account confirms its address before anything else opens: once signed in it reaches only `/confirm`, and the server treats it as signed out everywhere else. A 6-digit code goes to the address at sign-up, at sign-in, when an address is added in My account, and when the person presses "Send the code" (an account made before emails were on, at its next visit). The page sends a new code, corrects a mistyped address (with the account's password; the new address gets its code at once), and signs out. A code works 15 minutes, with 5 tries; Arabic digits work too.
- Forgot your password: the page asks for the address and emails it a link that sets a new password, once, within an hour, and signs the account out everywhere. It answers the same whether or not an account has the address. A password chosen through an emailed link confirms the address; a link from Khayt's team doesn't.
- Google signs in to an account whose address is confirmed, and is linked to it from then on (decision 269).
- Limits: a minute between codes to one address; 5 an hour and 10 a day per account and per address; 15 wrong codes a day per account; 20 an hour from one network address; 200 an hour across Khayt. Links: 3 an hour and 10 a day per address typed, 10 an hour from one network address, 200 an hour across Khayt, counted apart from the codes.
- The emails are in the language of the page that asked, in plain text and HTML: they name Khayt and the address, say how long the code or the link works, and what to do if the person didn't ask. Replies go to `SUPPORT_EMAIL` when it is set. The privacy notice names Resend while emails go through it.
- `pnpm account confirm <email>` confirms an address by hand, for an inbox that can't receive the code yet (decision 277).

**Checked**
- Lint and typecheck clean. Unit tests: 41 files, 539 tests (new: the code and link limits, the emails' texts and markup, the Resend driver against a stand-in for its API, the settings). Database tests: 22 files, 293 tests (new: 22 for emails: who must confirm, sending, typing and voiding codes, every limit, a mistyped address corrected, links by email and the address they confirm, a team link that doesn't, Google's linking, confirming by hand, the clean-up).
- Browser flows: 122 (61 at 1440 px, 61 on a 390 px phone), 118 passed and 4 skipped as before, against the production build with emails kept in the outbox. New or rewritten: sign-up through `/confirm` (a wrong code, then the right one in Arabic digits); a forgotten password by email (the link works once and confirms the address); an account made before emails were on, confirming at its next visit after correcting a mistyped address; joining a shop with a new account; an account made with a mobile number adding an email address.
- Looked at in Arabic and English, at 1440 px and on a 390 px phone: `/confirm` (before the code, after it, and with a wrong code and the address form open), forgot password (the form, its answer, and the limit's message), a spent password link, My account's hint, and the development outbox with emails. No sideways scroll, the right direction, no console errors.
- Found and fixed while testing: the job worker stopped at start, because a sign-in module it loads imported Next's navigation (CI's browser flows caught it); a corrected address waited a minute for its code; "We sent a new code" showed after the first code too; on a phone, the outbox's messages pushed the page sideways when they held a long link.
- `deploy/set-email.sh`: shellcheck clean (CI runs it too); run here against a copy of the settings with a stand-in for Docker: emails on with the default sender (the file stays readable by root only), the earlier settings put back when the app doesn't start, emails off with an empty key, and a wrong key or sender refused without touching the file.

**Not checked yet**
- Real emails: this session can't reach resend.com, so the Resend driver is tested against a stand-in that answers as Resend's API documents. Whether emails arrive, and land in the inbox rather than spam, shows once the owner's domain is verified at Resend and the script has run.
- On the live site, until `deploy/set-email.sh` has run there.
- A real phone, and Safari on an iPhone.

## Email and Google sign-up

The owner's request (December 2026): a shop signs up with a full name, the shop's name, an email address and a password, or with Google, and signs in the same way; and the owner's own account is an admin. Decisions 254 to 265 (254 reverses 224).

**Works**
- `/sign-up`: the full name, the shop's name, an email address and a password make the account and the shop in one step and open the shop's dashboard. "Continue with Google" makes the account from Google (the name, and the address Google has verified), then asks for the shop's name. The landing page's start section has the same form.
- `/sign-in`: the email address and the password, or Google. A wrong address and a wrong password get the same answer. Too many tries make it wait: 5 wrong passwords for an address in 15 minutes (20 in a day), or 30 from one network address in an hour. New accounts: 10 an hour from one network address, 100 an hour across Khayt.
- Passwords: 8 to 128 characters, not one of the most used, not the email address; kept as scrypt hashes, never sent back to the page; a button shows what was typed.
- My account shows the email address and changes the password, given the current one (the other devices are signed out). A Google account can add a password, and an account made with a mobile number an email address and a password, within 15 minutes of signing in.
- Forgot your password: with emails off, the page says to write to Khayt's team (at `SUPPORT_EMAIL`, when set), and `pnpm account reset-link <email>` prints a link that sets a new password, once, within an hour, and signs the account out everywhere. With emails on, the page emails the link (see Emails).
- The team: the owner makes an invitation link on the person's page in Setup, Team, and sends it (copied, or on WhatsApp from their own phone). It works once, within 7 days; a new link replaces the old one. Its page shows the shop and the role, and joins the account signed in, or one made there (name, email and password, or Google). Changing a person's number no longer disconnects their account.
- Google never takes over an account made with a password: an address that already has one is refused on the Google side, and its owner signs in with the password (decision 258).
- Accounts made with a mobile number sign in with a code at `/sign-in/mobile` (the sign-in page links to it only in development).
- Admins are accounts: `pnpm admin add <email>` makes that account an admin, making it first (without a password) when there is none, and prints the link to choose its password. `setup-server.sh <domain> <email>` does the same.
- Google sign-in is on once a Google Cloud OAuth client exists and `deploy/set-google.sh` has put its ID and secret on the server (docs/operations.md, "Signing in with Google"); until then no Google button shows.

**Checked**
- Lint and typecheck clean. Unit tests: 38 files, 501 tests (new: the email and password rules). Database tests: 21 files, 271 tests (new or rewritten: email accounts, from signing up to the limits, tries sent at once, a password changed or chosen, Google's new account and its refusal, reset links; invitation links, used once, within 7 days, replaced, cancelled, 30 a day, a number changed; the invitation token's policy; admins by account).
- Browser flows: 118 (59 at 1440 px, 59 on a 390 px phone), 114 passed and 4 skipped as before, against the production build. New or rewritten: the sign-up form (the fields asked for, a wrong address, a common password, showing the password, an address already used), a wrong then the right password, the forgot page; a reset link (too short, used once, the other device signed out); a code sign-in then a new shop; an invitation link made, copied and sent on WhatsApp, a new account joining with it and seeing only its sections, and the link closed after; an account signing in on the link's page and joining; a password changed; Google's redirect (state, nonce, PKCE, its cookie), an answer cancelled and one that isn't this browser's.
- Looked at in Arabic and English, at 1440 px and on a 390 px phone: sign-up (empty and with errors), sign-in (with a wrong password), forgot password (with a support address), sign-in by mobile, the new shop's panel, My account, a team member's page with a new link, the invitation's page (signed out, signed in, and spent), the new password's page, and the landing page's start. No sideways scroll, the right direction, no console errors.
- Found and fixed while testing: the link box showed its labels' keys; the password's "too short" error read exactly as the field's hint; `pnpm admin add` now warns when the address already had an account made with a password, which someone else may have made (decision 260).
- CI on GitHub passed all three jobs, on `main` and on the working branch: lint, types and unit tests; the database tests and the browser flows against the production build; both Docker images and the server's stack through Caddy, with the new migration. On `main`, the Docker job's first try stopped because port 443 was already taken on GitHub's machine; it passed when run again.

**Not checked yet**
- Google with a real Google client: the tests stand in for Google's page; Khayt's side (the redirect, the answer's checks) is tested. The button shows once the owner makes the client and runs `deploy/set-google.sh`.
- Addresses are checked, and a forgotten password is reset by email, once emails are on (see Emails); until then both go through Khayt's team.
- On the live server, until `pnpm admin add` with the owner's address.
- A real phone, and Safari on an iPhone.

## The server

The owner's request (December 2026): everything on `main`, deployed to the Hostinger VPS, with the domain usekhayt.com. Decisions 245 to 252; how to run it is in docs/operations.md, "The server".

**Works**
- Khayt is live at https://usekhayt.com (20 December 2026), on the Hostinger VPS (Ubuntu 26.04), from `main`, which is now GitHub's default branch.
- One command, pasted into the server's terminal, puts Khayt on a new Ubuntu server: Docker if missing, the code of `main` in `/srv/khayt`, new random secrets made on the server, the images built, the database migrated, and the database, the file storage, the app, the job worker and Caddy started. Caddy serves the domain over HTTPS with a certificate it gets and renews by itself, and sends `http://` and `www.` to `https://usekhayt.com`. The same command updates. It prints the DNS records to set and, at the end, whether the site answers.
- Every container starts again with the server; logs are kept small; a backup is made every night and kept 30 days on the server.
- Only ports 80 and 443 (Caddy) are open to the internet: the app, the database and the storage listen on the server itself only.

**Checked**
- On the server, run by Claude in Chrome for the owner: the set-up finished in about 5 minutes with every container healthy; `/api/health` answered `{"ok":true}` over HTTPS at the first try; Chrome shows the site with a valid certificate and no warning, and `www.usekhayt.com` leads to it. In DNS only the A record "@" changed, from the parking page's address to the server's; the `www` CNAME, the MX and TXT records and the nameservers were kept; there are no CAA records and no Hostinger firewall.
- The script on Ubuntu 26.04, the system the Hostinger server came with, in a 26.04 system built here: the system packages, Docker from Docker's repository (Docker 29.10, Compose 5.8), the code, the settings, Compose reading them, and the backup folder. That found one difference, fixed: 26.04's `install` refused the backup folder's owner (decision 253).
- The script: shellcheck clean, and its parts tried here: the domain as typed (`https://www.UseKhayt.com/` becomes `usekhayt.com`), the settings file (readable by root only, each secret of the right length, a new domain replacing the old one, an existing file kept), the DNS lines; Compose reads the file it writes and starts the database, the storage, the app, the worker and Caddy.
- Caddy with the server's Caddyfile, in front of a test server: HTTPS, `http://` sent to `https://` (308), `www.` sent to the domain with the path and query kept (301), and a forged `X-Forwarded-For` replaced by the caller's address.
- Lint, typecheck and unit tests pass; nothing in the app changed except where its port is published.
- CI on GitHub passed all three jobs, on `main` and on the working branch. The Docker job now also runs the server's stack as the script does (compose with Caddy, the database migrated by the tools image): the app answered `{"ok":true}` over HTTPS through Caddy, and both redirects held. Browser flows on the production build: 104 passed, 4 skipped, as before.

**Not checked yet**
- From this session: its network doesn't reach usekhayt.com, so the site was checked from the owner's Chrome only.
- No admin for the visits yet: the set-up ran without one. The owner adds their account with `pnpm admin add <email>` in the server's Web console (docs/operations.md).
- The first nightly backup (01:30 server time).
- Backups kept away from the server (decision 251). Shops that find the site sign up with an email address since decision 254; codes by text message wait for an SMS provider (decision 246).

## Visits and leads

The owner's request (December 2026): record each visit to Khayt, every page opened before and after signing in and the time spent on each, to study the leads later. Decisions 232 to 244.

**Works**
- Every page of Khayt that a person opens is recorded, before and after signing in: the page's name (its ids replaced, so `/customers/[id]`), when it opened, how many seconds it stayed on screen (only while the tab is visible), how far down it was scrolled, the language, and the account and shop at the time. Each browser keeps where it first came from (the other site, or the campaign tags of the link, `utm_source` and the rest), its first page, and whether it is a phone, a tablet or a computer. The first account signed in on a browser makes it that account's lead.
- Not recorded: the customers' private links, the admin screens, what is on a page or typed into it, network addresses; browsers that ask not to be followed (Global Privacy Control, Do Not Track), robots, and the browser tests' own browsers.
- The privacy notice has a new last section: what is recorded and why, the cookie, what is never recorded, and whether this browser is recorded, with a button to stop (which deletes at once what was recorded on it) and one to start again. "How long they are kept" says 13 months.
- Khayt's admins (`pnpm admin add <mobile>`, docs/operations.md) open "Visits and leads" from My account or the page for choosing a shop. For the last 7, 30, 90 or 365 days: visitors, new visitors, how many made an account and a shop, the landing page's median time on screen, where new visitors came from, the pages opened most with their median time, and every browser with where it came from, its pages, visits, time on screen, account and shops. A browser's page shows its visits page by page. The period's pages download as a CSV file. Arabic and English, computer and phone. Anyone else gets "not found".
- A page whose time never came (the browser closed too soon) shows "—", not 0:00, and is left out of the medians.
- The nightly retention job deletes pages 13 months after they were opened, and browsers 13 months after their last page.

**Checked**
- Lint and typecheck clean. Unit tests: 37 files, 483 tests (new: the rules for pages, sites, campaigns, robots, devices, the limit per browser, visits and times). Database tests: 21 files, 252 tests (new, 14: recording what the endpoint receives and refusing everything else, linking a browser to its first account and each page to whoever was signed in, the time only growing and never past the time since the page opened, a browser saying no, the 13 months, the admins list the app can't change, the shops' names across shops, and the leads figures).
- Browser flows: 108 (54 on desktop 1440 px, 54 on phone 390 px), 104 passed and 4 skipped as before, against the development server and the worker. New (10): a person's pages and their time recorded, including the time of a page left by loading another, and linked at sign-in; the admin screens closed to others, then open to an admin, in Arabic and English, with the export; the privacy notice's stop and start again; Global Privacy Control; the other tests' browsers not recorded.
- The leads, a browser's page, the privacy notice's new section and My account's button looked at in Arabic and English, at 1440 px and on a 390 px phone: no sideways scroll, and the Arabic line with the English names of the settings reads in the right order.
- Found and fixed while testing: starting again on the privacy notice showed "not recorded" until the next page (decision 243); a campaign's name broke at its hyphen on the phone.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests (252) and browser flows against the production build, with the worker (104 passed, 4 skipped, none run twice); both Docker images built and started.

**Not checked yet**
- A real phone, and Safari on an iPhone.
- The figures with real traffic: so far only test visits. The screens and the export with many thousands of browsers.
- Whether Saudi law asks for consent before the cookie, and the contact address for requests about this record: for the owner's lawyer (decision 236).

## Landing page: everything in Khayt

The owner's second design for the page (December 2026), after the six sections were built. Decisions 514 to 519.

**Works**
- A new part, "Everything in Khayt" (`#modules`, "Sections" in the navigation), after the screens: the seven things every shop has, then the sections one at a time. A section's name, what it is for, five things it does, a small drawing, and its own screens of the demo shop in the page's language, which turn by themselves every few seconds; a screen can be chosen and the turning paused, and it stands still when less motion is asked for.
- The sections shown are those this Khayt has: stock, purchasing, products, people, accounts and marketing always, e-invoicing only where the server is set up for ZATCA. The count in the heading and in the figures follows, and so does the question about Fatoora.
- Khayt in figures, under the tape: the free days, the stages, the sections, the devices, the VAT and "0 apps for your customers", each from the code's own value.
- The three photographs are gone (the rail, the needle, the table). In their place: a rail of six thobes drawn by the app's own figure from designs of the hero, each with an order tag; a seam sewn across under the statement; and a ticket beside the sign-up form saying the free days and what comes after them.
- The words that matter in seven headings are marked; a measure across the top of the page fills as it is read; the band before the approval is dark with a gold button.
- Two more questions: what the sections are, and whether Khayt issues ZATCA's e-invoices (only where it does).
- `pnpm landing:shots` takes the sections' screens too (`public/landing/sections`, 40 pictures). E-invoicing's are taken only where its page answers: on a server set up for it, with the section switched on in the demo shop.

**Checks**
- `pnpm lint`, `pnpm typecheck`: clean. Unit tests: 1106 pass. Database tests: 626 pass.
- Browser flows for the landing page: 18 pass (9 on desktop, 9 on a 390 px phone), with a new one for the sections; the security and knowledge flows pass. The other flows were not run again: nothing they open changed.
- Looked at in Arabic and English at 1360 px, 390 px and 320 px: no sideways scroll, no error in the page.
- Merged with the products and the guide on 27 December 2026, and the products added to it: lint, types and 1,174 unit tests; the page looked at again in Arabic and English at 1360 px and 390 px, with the film's link typed and without. The pictures of the other sections are from before, so their menu has no Products.

**Not checked**
- Safari, Firefox, a real phone and a screen reader.
- What the built page now downloads (the figures under "Landing page" below are from before).
- E-invoicing's two screens show a shop that has not connected a showroom yet: the demo shop has none.

## Landing page

The owner's design (December 2026), as the page a visitor gets at Khayt's own address. Decisions 223 to 231.

**Works**
- `/` shows the landing page to anyone who isn't signed in, in Arabic (right to left) by default and in English with the language switch, on a computer and on a phone. Someone signed in goes to their home screen as before, a workshop tablet to the workshop screen, and the installed app opens on sign-in.
- Its sections, in the design's order and look: the hero with the workshop tag and the thobe on its stage, tilting with the pointer and turning to show its back; the gold tape; why Khayt; the order's thread through the eight stages, with who has the piece at each; the screens; the customer's approval; the messages; the rules; the questions; and starting.
- The workshop tag is live: style, collar, placket, cuffs, pocket and colour are the catalog's codes, and the thobe is the app's own figure, front and back, drawn as the studio draws it. Until the visitor picks something, the hero turns through eight designs made of the tag's choices; with less motion asked for, it stands still.
- The screens are pictures of the demo shop in each language (the dashboard, orders, the design studio, a customer, the production board, the workshop station, and the phone's home), chosen by tabs, and said to be demo data. `pnpm landing:shots` takes them again from the running app after `pnpm db:seed`.
- The approval card works as a customer's link does: approving asks for a signature, then locks version 1 with the time in Riyadh; a change after that makes version 2, which needs a new signature. It says it is a sample, and nothing leaves the page.
- The messages are the shop's default templates with sample values; the rules work: the VAT inside a total, and the Arabic name search however the hamza is typed.
- "Create your shop" goes to the page's own form, which is sign-in's: the mobile number, then the texted code, then the shop's name. "Sign in" opens the sign-in page. (Since decision 254, the form is the sign-up form: "Email and Google sign-up".)
- Left out, because Khayt doesn't do them (decision 224): the design's 3-day free trial with its countdown, the shop locked after it and paying by bank transfer, and signing up with Google or an email and password. The owner decided to keep them out for now.

**Checked**
- Lint and typecheck clean. Unit tests: 36 files, 467 tests (new: the tag offers only the catalog's codes and draws what the studio would; every stage names who has the piece; the search finds names however they are typed). Database tests: 20 files, 238 tests, with the demo shop's seed changed.
- Browser flows: 98 (49 on desktop 1440 px, 49 on phone 390 px), 94 run and 4 skipped as before, against the development server and the worker. In the whole run one of the full day's tests failed once on the phone, its dashboard taking 4.7 s to load under the run's load against a 5 s wait; it passed run again with the landing tests. The landing tests ran three times over without a failure, and once against the production build with the security tests. New: the landing page in Arabic then English, with the demo shop's pictures by tab and the tab kept across the switch; the tag (styles, the placket a tassel collar doesn't take, a colour) and the thobe's name and views; the approval card's signature, lock and new version; the VAT and the search; "Create your shop" reaching the form, and a number the server refuses; someone signed in and the installed app skipping the page. No sideways scroll in either language, and nothing refused by the Content-Security-Policy on any page the tests open.
- The page looked at in Arabic and English, on a 390 px phone and at 1440 px, with and without reduced motion. Amounts and times in Arabic read in the right order (the digits before "ر.س" and "م").
- What the built page downloads: about 650 KB when it opens (half of it the app's own fonts) and about 1 MB scrolled to the end, with the photographs.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build, with the worker (94 passed, 4 skipped, none run twice); both Docker images built and started.

**Not checked yet**
- A real phone, and the page with a screen reader.
- How fast the page loads on a slow connection: only its weight was measured. A phone gets the same pictures as a computer.
- Whether Khayt may use the design's three photographs commercially: the owner's to confirm (decision 226). (No longer asked: the photographs were removed, decision 516.)
- Search engines: the page has its title and description, but no sitemap or social preview picture yet.

## M9 Dashboard and hardening

**Works**
- The dashboard, for the owner and the front desk, from the shop's own data: a greeting by the time in Riyadh; the day's figures (open orders with their pieces, due today, late and at risk, ready to collect with what is left to pay, today's fittings and, for the owner, this week's sales against last week's), each opening what it counts; suggestions, each a plain rule over today's data (a worker overloaded at a stage, with the piece to move in one tap; messages that failed; ready orders not collected; designs with no answer; a design whose measurements are out of date; Ramadan and Eid, from a table of Hijri months); what needs attention; the workshop's pieces per stage and each worker's load against their daily capacity; twelve weeks of sales as a chart, with the figures in a table; designs waiting, today's fittings and orders ready.
- Home screens per role: the owner and the front desk start on the dashboard (on a phone, its "New order" opens the four steps); the workshop's roles on their workshop screen; the driver on the orders that are ready.
- The activity log, the owner's, in Setup: who did what and when, by day, filtered by money, orders, approvals, customers, prices, team, and shop and messages, each entry opening what it is about. Design approvals and wrong PINs are in it; nobody can change or delete a line.
- Personal data (PDPL): the privacy notice at /privacy in both languages, open to anyone; the retention rule every night (customers with nothing at the shop for 5 years are deleted, access-log entries after 2 years); what to do on a breach (`docs/breach-response.md`).
- Backups: `pnpm backup` saves every shop's rows and stored files with their counts and checksums, and removes its own after 30 days; `pnpm restore` loads one into a new, empty database and checks every row and file (`docs/operations.md`).
- The security review (`docs/security.md`): four reviews of the code, 20 findings, each fixed or left with its reason. Among the fixes: customers' pictures read strictly and written again by the server; sign-in codes limited per day and counted by the address the proxy saw; team changes, sign-ups and offers taken one at a time; rework capped at the pieces delivered; wrong PINs counted for a day and logged; the tablet's lock timed on the server; a limited wait at the printer; the example secrets refused by a built app. Every page has a Content-Security-Policy with a new nonce. My account signs out the account's other devices.

**Checked**
- Lint and typecheck clean. Unit tests: 35 files, 457 tests. Database tests: 20 files, 238 tests (new: the dashboard's figures from a shop's rows; the activity log; the retention rule; a backup restored into a new database, row by row, with its file, job, row-level security and the app role's limits; the sign-in limits; the serialized team changes, sign-ups and offers; the rework cap, also with two orders at once; wrong PINs over a day; the tablet's time; the app role unable to create objects; signing out the other devices).
- Browser flows: 86 (43 on desktop 1440 px, 43 on phone 390 px), 82 run and 4 skipped as before, against the development server and the worker. New in M9: a full day in a new shop, in Arabic and in English, on both sizes: the owner sets the price, VAT number, showroom address, a cutter and a tailor with PINs; a new customer is measured and approves a design on the customer screen with a signature; the order with half paid and its tax invoice; the cutter and the tailor on the workshop tablet; finishing and the quality check; the handover with the pickup code and the rest paid; the invoice paid in Finance; the cash close; the dashboard's figures after the order, when it is ready and at the end of the day; the customer's three texts; the activity log. Also the dashboard and where its figures lead, the activity log, the privacy notice, signing out the other devices, and a Content-Security-Policy that refuses nothing on any page the tests open and keeps out a script slipped into a page.
- Screens looked at in Arabic and English, on a 390 px phone and at 1440 px: the dashboard, the activity log, the privacy notice and My account. No screen scrolls sideways.
- CI on GitHub passed all three jobs for each push of the security fixes and for the full day: lint, types and unit tests; the database tests and browser flows against the production build, with the worker (82 passed, 4 skipped); both Docker images built and started, and a backup restored with the tools image.

**Not checked yet**
- A real phone, and the screens with a screen reader.
- A backup copied off a real server and restored there: hosting isn't chosen (`docs/operations.md`, the drill).
- An outside security test: the review read the code. What hosting, the proxy and a text-message provider will need is in `docs/security.md`.
- Real text messages: the development driver keeps them in the outbox.

## M8 Phone flow

**Works**
- The phone's "New" tab opens the prototype's phone app: an order in four steps, each a page with a back button, "Step n / 4", a close button, the tape and the step's main button at the bottom. For the owner and the front desk.
- Step 1, the customer: the mobile number typed in full, in any usual form, opens the customer's card (name, customer since, the people on the account to choose from, where that person's measurements stand, the shop's notes). A number nobody has offers a new customer (name, and the language for messages), made in the staff member's showroom, on WhatsApp, without consent to offers. A customer without a mobile can be made too and collects with the printed receipt. A number that isn't a Saudi mobile is said to be one.
- Step 2, measurements: the nine measures with minus and plus for half a unit, the thobe with the values on it, and the sanity warnings, which never block. Valid saved measurements left as they are are only confirmed and nothing is saved; changed, out-of-date or estimated ones are saved as a new version taken on the customer.
- Step 3, design: the person's open design continued (else a new one) with the prototype's phone choices (Saudi styles, colour, cloth, collar, placket, cuffs, pocket, fit), the thobe front and back staying in view while the choices scroll, and the price with VAT. "Show the customer" opens the customer screen, where the customer approves with a signature, which saves and locks the design; "Staff: continue to the order" goes on.
- Step 4, order: the approved design and the counter's order form: quantity, rush, notes, the deposit with 50% chosen and its method, the suggested promised day, a fitting, delivery and the showroom. Out-of-date measurements refuse the order and send the staff member to measure again, then back to the same design.
- The last screen: the order number, customer, design, total, paid, balance, fitting, promised day and the customer's signature; whether the confirmation message is on its way, or why not; the printed receipt; the order's page; "Next customer".

**Checked**
- Lint and typecheck clean. Unit tests: 26 files, 330 tests (new: minus and plus by half a unit within the limits, and who may take an order on the phone). Database tests: 16 files, 208 tests (5 new: finding a customer by number however it is written, a new or invalid number, only within the shop and only for staff who take orders; the new customer's first person returned; valid measurements only confirmed whatever way they were taken, and out-of-date ones saved again; the person's open design, until it is approved, never another person's or shop's).
- Browser flows: 68 (34 on desktop 1440 px, 34 on phone 390 px), 64 run and 4 skipped as before, against the development server and the worker. New in M8, on the phone and a wide screen: a new customer from the number to the last screen in Arabic (the name required, plus and minus, a colour chosen, approval signed on the customer screen, 50% deposit, the signature and the confirmation on the last screen, the receipt as a PDF, "Next customer"); a customer found by a number with the country code, in English: valid measurements only confirmed (no new version), the design approved, the measurements then out of date so step 4 refuses and sends to step 2, measured again, back to the same design and an order with no deposit; a number that isn't a Saudi mobile, and a customer without one offered the printed receipt. The shell's test now opens the four steps from the New tab.
- Screens looked at in Arabic and English, on a 390 px phone and at 1440 px: each step for a new customer, a customer found with valid measurements, one with a son, one with an open design sent for approval, and one with out-of-date measurements; the customer screen; the last screen. No screen scrolls sideways.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build, with the worker; both Docker images built and started.

**Not checked yet**
- A real phone: the steps were checked in a desktop browser at phone size with touch, not on an iPhone or an Android phone, nor installed as the app.
- The steps with a screen reader.
- The phone's home with today's figures: M9.

## M7 Messages

**Works**
- Setup, "Customer messages" (owner): the five service messages (order confirmed, fitting reminder, delayed, ready, delivered), each with its wording in Arabic and English, buttons for the values it may use, how many text messages it takes once filled in, a switch, and "Original wording"; and the time the fitting reminder goes, the day before.
- The messages go by themselves: the confirmation with the order's link when an order is taken; the fitting reminder the day before at the shop's time, moved or stopped with the fitting; a delay message when the promised day moves later; the ready message with the pickup code and the balance when the last piece passes the quality check (rule 9), stopped if a piece goes back; the thank-you with the receipt at the handover, on the same link. Each starts with the shop's name and goes in the customer's language (a new "Messages in" field on the customer), on their channel; a customer without a number, or who takes the printed receipt only, gets none. The ready and delay messages go between 08:00 and 23:00, offers between 09:00 and 20:00, the others at once.
- Offers (rule 12): the owner writes them in both languages and sends one, after a confirmation with the count, to the customers who agreed to offers, at most once a day each. Every offer ends with a private link that stops the shop's offers: its page asks first, then stops them at once, withdraws the consent with its time, stops the offers still waiting and records it in the audit log. Service messages go on.
- The outbox (owner): every message, newest first, with its status (waiting, sent, delivered, failed, not sent), the customer, the order or design, the channel, the number's last four digits, the text and why one didn't go; filters for waiting and failed; "Try again" and "Don't send".
- The order page's "What the customer sees" tab (the prototype's): the order as the customer's link shows it, the link with "Send again" and "Stop", and the order's messages, which the counter (owner, front desk, driver) can try again or stop.
- The customer's link now shows the order before the handover: its steps, the promised day or an apology when it is late, and once ready the pickup code and the balance; then the receipt.
- Sending: each message's job joins the queue with the change that causes it. The worker checks again that the message should still go (otherwise it is stopped, with the reason), sends it, tries again after 1, 5 and 30 minutes, and keeps the provider's delivery report. Until a provider is chosen messages go to the development outbox, where a delivery can be reported as delivered or not, as a provider would. The design's approval link and the receipt go the same way.
- Customer data: the customer's messages are in their export and are deleted with them; changing a customer's number, channel or consent stops the messages that no longer apply.
- The demo shop: the message history its orders would have, one ready message that didn't arrive (for the outbox to show a failure), and an Eid offer sent to the customers who agreed.

**Checked**
- Lint and typecheck clean. Unit tests: 26 files, 324 tests (now also the default wording, the values each message may and must use, tidying and filling the text, the shop's name first, who gets which message, the sending hours, the reminder's time, what counts as a delay, the order link's expiry, the tries and delivery reports, and the length in text messages for Latin and Arabic). Database tests: 16 files, 203 tests (23 new: the templates, their checks and switches; each message with its exact text, in Arabic and English; delays; reminders moved and stopped; the ready message with the code and the balance, stopped when a piece goes back; the thank-you on the confirmation's link; customers who get no messages and changes to a customer; offers with their checks, audience, daily limit and audit; the link that stops offers; the sender's checks as a message goes; tries, a refusing and a broken provider and a message caught while sending; delivery reports; the outbox and who may use it, isolated from another shop; and the export).
- Browser flows: 62 (31 on desktop 1440 px, 31 on phone 390 px), 58 run and 4 skipped as before, against the development server and the worker. New in M7, in a new shop: the confirmation's wording edited (a missing {link} refused, a value put in with its button, the count of text messages), the delay message switched off and the reminder's time kept, an order taken and its confirmation read from the development outbox word for word; the order's "What the customer sees" tab; a failed message tried again from the order page and sent; a waiting message stopped from the outbox. In another new shop: an offer with a value refused, then sent to the one customer who agreed, in English, ending with its link; the link's page asking, then stopping offers; the shop then showing nobody to send to and the customer's consent withdrawn. The handover flow now opens the receipt from the thank-you message.
- Screens looked at in Arabic and English, desktop and 390 px: Setup "Customer messages", the outbox (all and failed), the page that stops offers (asking, stopped, not found), the order's "What the customer sees" tab at several stages, the customer's link for a ready, a late and a delivered order, and the customer form and page with "Messages in".
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build, with the worker; both Docker images built and started. The two pushes before the browser tests were updated had failed on the M6 handover flow, which still expected the receipt link to have gone at once.

**Not checked yet**
- Real text and WhatsApp messages: no provider is chosen, so every message goes to the development outbox, and delivery reports were made by hand there. The sender names (with "-AD" for offers), WhatsApp's approved templates and the provider's own rules come with the provider (decision 172).
- The hours for offers follow providers' guides; the regulator's own text couldn't be read from here (decision 157).
- An offer to thousands of customers, a full day with the worker running, and the screens with a screen reader.
- How long messages are kept: M9, with the retention rule.

## M6 Pickup, payments and invoices

**Works**
- The order's payments tab: the total, its VAT, what was paid and what is left; every payment with its kind (deposit, payment, refund), method, who took it and when; "Record payment" up to the balance, in cash, by mada card or by bank transfer, before the handover or after it.
- Handover (rule 9): once every piece is ready, the order page asks for the pickup code the customer gives or that is printed on their receipt (Arabic digits accepted), takes the balance or, ticked in so many words, records the rest as owed with the name of whoever handed it over, and marks every piece delivered. The driver confirms a delivery the same way. A customer with a mobile number then gets the receipt link by text message.
- Tax invoices (rule 10, ZATCA's generation phase): each order gets its invoice when it is taken, a simplified tax invoice on the 80 mm roll for a person, a tax invoice on A4 for a company account (its name, address, VAT and purchase order numbers), Arabic and English together, with the QR code. Numbers run INV-1, INV-2… per shop, never skipped or reused, and an invoice never changes. Without the shop's VAT number, the showroom's address or a company's address, the order page says what is missing (with links for the owner) and issues the invoice once all is there. "Start here" has a new step for the showrooms' addresses; companies have an address field.
- Cancelling before cutting now also works for a paid order: everything paid is given back in one refund by the method chosen, and the invoice is cancelled with a credit note (CN-1, CN-2…) that carries the reason.
- The receipt (80 mm PDF), printed by everyone who opens orders: the simplified invoice with the order beneath it and the pickup code until the handover; for a company, the number of its A4 tax invoice.
- The receipt link page on the customer's phone, without signing in: the pieces, the amounts, the payments (no staff names), and the invoice and credit note as PDFs. It works for 90 days; the order page shows when it was sent and opened, sends it again and stops it.
- Finance, for the owner: "Invoices" (a month at a time, with what was invoiced, credited and the VAT; a CSV list and a ZIP of the PDFs named as ZATCA names exported documents), "Balances" (owed first, then due, by showroom, each linked to its payment form) and "Cash close" (per showroom: the money since the last close by method, the float, the cash expected, the count with its difference and reason, what stays in the drawer, and the closes before).
- Deleting a customer who has orders: their orders, payments and invoices stay under a stand-in without a name, number or notes; not while an order is open or anything is owed.
- The demo shop: placeholder VAT and registration numbers and showroom addresses, invoices INV-1 to INV-16 for its orders, its delivered orders handed over and each showroom's evening closes. Every document it prints, and its receipt links, say it is a demo shop with invented data.

**Checked**
- Lint and typecheck clean. Unit tests: 25 files, 303 tests (now also payments up to the balance, the handover's code and the owed rest, the cash close, invoice numbers and kinds, what an invoice needs, VAT shared over the lines to the halala, the QR code's fields read back, the exported file names, the receipt link's expiry, the CSV's quoting and formula guard, and the tax documents and receipt each carrying the QR code of their own fields, escaped, with the demo mark). Database tests: 15 files, 180 tests (now also payments and their limits, the handover and who may do it, balances, cash closes and a close refused once a payment came in, invoices issued with the order and later from the order page, numbers per shop, the frozen copy, the app unable to change or delete an invoice, credit notes with the refund, invoiced once and credited once, Finance's month and its sums, the receipt link sent, opened, sent again, stopped and expired, isolation from another shop, deleting a customer who has orders, and the seed's invoices).
- Browser flows: 58 (29 on desktop 1440 px, 29 on phone 390 px), 54 run and 4 skipped as before, against the development server. New in M6, in a new shop: an alteration taken with the 50% deposit; a payment over the balance refused, then one by mada; once ready, a wrong pickup code refused, part paid and the rest refused until it is ticked as owed; the receipt link read from the text message and opened in a second browser (no referrer, not indexed, no staff names), shown as sent and opened on the order; the owed amount found in Finance and collected from there; the shop's first cash close, refused without a reason for its difference, then closed; the invoice missing the VAT number and the address, both added from the order's links, then issued as INV-1 with its PDF and shown on the customer's link; Finance listing it paid, its CSV row checked to the halala and its ZIP. In the demo shop: the receipt PDF; an order cancelled with its credit note and its PDF; a paid order's cancel form offering the refund; a customer with a cancelled order deleted, the order staying under the stand-in.
- PDFs looked at as images: the receipt (before and after the handover), the simplified invoice, a company's A4 tax invoice and a credit note, Arabic and English together, with the QR code and the demo mark; and a new shop's invoice without the mark.
- Screens looked at in Arabic and English, desktop and 390 px: the order's payments tab with its invoice and receipt link cards, a cancelled order with its credit note, Finance's invoices, a new shop's "Start here" with the addresses step, the showroom and company address fields, the customer deletion page, and the customer's receipt link page.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build; both Docker images built and started.
- Fixed on the way: the receipt link now has the approval link's no-referrer and no-index headers; on a phone, amounts in Finance's figures take a whole row instead of being cut off, and the order's payments fit without scrolling sideways; English texts use curly apostrophes.

**Not checked yet**
- The QR code was checked by reading our own back (its five fields and values), not with ZATCA's VAT app or a validator; printing on a real thermal printer and scanning from paper.
- ZATCA's integration phase (phase 2: XML, cryptographic stamp, clearance and reporting) is not in release 1 (brief section 11); decision 149 says how it can be added.
- Real text messages: no provider is chosen, so receipt links go to the development outbox.
- Partial refunds, discounts after the order and credit notes for part of an order (decision 142).
- The cash close and Finance with months of real payments; with a screen reader.
- The ready message with the pickup code and the balance: done in M7.

## M5 Production

**Works**
- The production board (the prototype's board): a column per stage from "Order taken" to "Ready", each piece most urgent first with its number, rush, rework count, due day, customer, what it is and its worker's first name, and arrows that move it on or back. Below it, each workshop worker's pieces now at their stage against their daily capacity, marked over capacity (with about how many working days of work), nearly full or with room.
- The order's production tab: each piece's stages, done (by whom, when), in progress or waiting, with each stage's worker, chosen there by the owner or the quality inspector. Send to cutting (never a design that isn't approved, rule 4), finish a stage, move back to put a mistake right, pass the quality check to Ready, or send the piece back for rework to an earlier stage with what to redo (rule 8): free, and counted against that stage's worker (rule 5).
- The workshop screen (the prototype's station): the worker's figures (pieces in their queue, finished today, late), their pieces most urgent first with the approved front view, every choice and code, the measurements, the note and the customer's preferences; then the pieces of their stage that nobody has yet. They take a piece, finish it ("Finished. Pass to Sewing"), report a problem, and at the quality check pass it or send it back. Pieces finished are counted, not money (decision 5). The owner and the quality inspector open any worker's screen and give them pieces.
- The workshop tablet: the owner sets a device up from Setup, Team, on the device itself (and is signed out on it). It opens the workers' names by stage, then the chosen worker's 4-digit PIN on large number keys, then their own screen, and locks after 5 minutes without use or with "Lock". A wrong PIN says how many tries are left; after 5 the worker waits 15 minutes, after 10 the owner sets a new PIN. The owner sets and removes PINs on each worker's page (obvious ones refused) and sees and signs out the tablets on the Team page.
- The timeline records every move: sent to cutting, a stage finished and by whom, finished again after rework, moved back, sent back for rework with the reason, a problem reported, a worker chosen or removed.
- Every rule on the server: those who assign work (owner, quality inspector) move and assign any piece; a worker takes and finishes only pieces at their own stage; nothing moves on a cancelled order; a move made from a screen that is out of date is refused, and the screen then shows where the piece is. The workshop roles don't open orders, so their screens name orders without linking them.
- The demo shop: the prototype's workers with their daily capacities, each order's stage history, and the PIN 2468 for every worker (when the seed knows the app's `AUTH_SECRET`).

**Checked**
- Lint and typecheck clean. Unit tests: 21 files, 254 tests (now also the stages and who may move a piece, rule 4, rework only from the quality check, problem reports, the queue's order, load against capacity, PINs typed in Latin or Arabic digits, obvious PINs and the waits after wrong ones). Database tests: 13 files, 155 tests (now also sending to cutting and finishing stages, rule 4 on the approved version, cancelled orders, taking and giving pieces, the order's stages, the quality check passing and sending back, embroidery only for pieces that have it, moving back as a correction, stage, role and staff checks, problems, the board and the load, workers' screens, isolation from another shop, setting tablets up and finding them by token, PINs, the waits and the stop, the worker on a tablet acting as themselves until they lock it, stop using it or lose their PIN, and tablets signed out).
- Browser flows: 56 (28 on desktop 1440 px, 28 on phone 390 px), 52 run and 4 skipped as before, against the development server. New in M5: in the demo shop, an alteration sent to cutting from its order and given to Imran, moved to sewing on the board, given to Rafiq on the workshop screen, a problem reported and shown, finished, finishing done, an empty rework reason refused beside the field, then sent back to sewing for rework, every step in the timeline, and the piece back in Rafiq's queue marked as rework. In a new shop: a cutter added, an obvious PIN refused and another set, an alteration ordered and sent to cutting, the device set up as a tablet (the owner's pages then ask for sign-in, and the start page opens the tablet), a wrong PIN on the keys answered with the tries left, the right one opening the cutter's screen, the piece taken and finished with the count shown, the tablet locked, then signed out by the owner from another device. A device that isn't a tablet says so.
- Screens looked at in Arabic and English, desktop and 390 px: the board, the order's production tab and timeline, the workshop screen (signed in and on the tablet), the tablet's names, PIN, wrong PIN, worker's screen and its answer after finishing, the Team page with its tablets and a worker's page with the PIN card.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build; both Docker images built and started.
- Fixed on the way: a transaction's queries run one after another (the database driver warned about queries started together on its one connection); the board's screen-reader counts no longer make the page scroll sideways; refused fields in the production forms say why beside the field only, and take the focus.

**Not checked yet**
- A real workshop tablet in use for a day (touch, glare, the on-screen keyboard), and the workshop screen with a screen reader.
- The board and the load with hundreds of pieces.
- Prisma's own nested reads still make the database driver warn that a query started while another was running on a transaction's connection. It is inside Prisma 7.10 and harmless with pg 8, which the app keeps (`^8`); pg 9 will need Prisma to change first.
- Messages when a piece is ready or late come with M7; handover with the pickup code comes with M6.

## M4 Orders

**Works**
- A new order in the prototype's three steps: the customer (search, or "New order for …" on the customer's page), what is ordered, then the price and the date. What is ordered: an approved design (also from the studio's "Create order from design", and again later at its approved price), another garment or an alteration from the shop's list, or a delivered piece made again as rework at no charge.
- The price step: quantity (20 or more is a bulk order), add-ons for garments without a design, rush (+30%, about half the days), the note for the workshop (required for alterations and rework), the line with its VAT and the total; the deposit (none, 30%, 50%, the shop's share or all, an amount and how it was paid); the promised date suggested from the garment's days and the workshop's load, which the counter can change; a fitting; delivery by the shop's driver; the showroom.
- Out-of-date measurements block an order from a design or of another garment until the quick check is saved (rule 3); missing or estimated measurements until they are taken. The server checks it again, and every rule of the form.
- Each order gets its number in the A-1049 style, a four-digit pickup code, and a snapshot of what was ordered: the approved design version and its price, the garment and add-ons, and the measurements.
- The orders list: open, late, ready, delivered and all, with counts; sorted by promised date, newest or balance; search by number, name or mobile; a showroom filter; a table on computers and cards on phones.
- The order's page: number, state (not started, in production, at risk, late, ready, delivered, cancelled), rush and type, the progress tape; overview, production stages, measurements, payments and the timeline of every change. While it is open, the counter changes the promised date, books, moves, marks done or cancels the fitting, changes pickup or delivery, and cancels before cutting when nothing was paid, with a reason.
- Printing: the order tag (80 mm receipt roll, no prices or pickup code) and the workshop sheet (A4, a page per piece, with the approved front view, every choice and code, the measurements, the notes and a stage checklist), as PDFs in Arabic or English.
- The fittings page: the next seven days, days off marked, each fitting with its order and stage, opened or marked done there; the orders in production without a fitting, with a button that books the next working day.
- Setup: the order rules (deposit share, rush extra and days, workload weight, working week) in "Branches and rules"; other garments, alterations and add-ons with their prices in "Catalog and prices".
- The customer's page lists their orders; a customer with orders can't be deleted yet (M6), and their download includes the orders. The studio lists the orders made from each design.
- The demo shop has the prototype's orders A-1027 to A-1048 (rush, bulk, alterations, rework, late and at-risk orders, fittings and deposits).

**Checked**
- Lint and typecheck clean. Unit tests: 20 files, 233 tests (now also the order type, prices with add-ons and rush, VAT, the deposit, the suggested working days and dates on the shop's week, fittings, the pickup code, stages and states, filters, cancelling, order numbers typed in Arabic digits, the HTML escaping of the printed documents, and who may print what). Database tests: 12 files, 135 tests (now also taking orders from designs and directly, the price check, rule 3, rework, bulk, every form check at once, the list's filters, counts, search and sort, the driver's view without measurements and the access log, isolation and row-level security on the five new tables, promised date and fitting changes, cancelling, permissions, customer deletion and download with orders, the order settings and direct garments).
- Browser flows: 46 (23 on desktop 1440 px, 23 on phone 390 px), passed against the development server and the production build. New in M4: an alteration from the customer's page with no deposit, refused without saying what to change; its tag and sheet fetched as PDFs (no picture on the sheet); the promised date changed, a fitting after it refused, then booked, found on the fittings page and marked done there; every change in the timeline; the order found in the list by the customer's number; cancelled with a reason, after which it prints nothing (404) and leaves the open list but stays under All; the customer's page showing it cancelled and refusing deletion. A design approved at the counter, its order blocked by out-of-date measurements, the quick check, then two pieces, rush and a 50% deposit by mada: the payment and timeline checked, cancelling refused because something was paid, the workshop sheet carrying the approved picture, and the studio listing the order. A new shop setting a 30% deposit and adding an alteration at 30 riyals, and the counter offering 30% (9 riyals) and recording it.
- The PDFs looked at as images, in Arabic and English: letters joined correctly, right to left in Arabic, the tag 80 mm wide, the sheet one A4 page with and without the picture. The standalone server the Docker image runs printed both.
- Screens looked at in Arabic and English, desktop and 390 px: the new order's steps (with an out-of-date customer, a design, another garment, an alteration), the list, the order's page and its tabs (rush, bulk, rework), the fittings page, Setup's rules and catalog, the customer's page and the studio.
- Fixed on the way: the order form's deposit and toggle pills now lay their input over the whole pill, like the studio's, so a tap anywhere on the pill reaches it (decision 115); the browser tests' clean-up removes the orders of the demo shop's test customers.
- CI on GitHub passed all three jobs: lint, types and unit tests; the database tests and browser flows against the production build; both Docker images built and started, and the app image's Chromium printed an Arabic PDF.

**Not checked yet**
- Printing on real printers: a thermal receipt printer for the 80 mm tag and an office printer for the sheet (checked as PDFs only).
- Chromium inside the Docker image prints in CI; the image's own print routes run only in the standalone build here, since Docker images can't be built in this environment.
- No messages yet: the order confirmation, fitting reminder, delay and ready messages come with M7.
- The suggested date and the list with thousands of orders; with a screen reader.

## M3 Design studio and approval

**Works**
- The studio lists the designs in progress (drafts, sent, change requested) and the latest approvals, and starts a design from a customer search or from the customer's page, for one of their people.
- The editor, as in the prototype: the Saudi and Gulf ready-made styles, cloth, colour by its code (or a code the customer brings), weave, the nine style groups, button and trim colours, and a monogram of up to 4 letters. Beside them, the live front and back view of the thobe with close-ups of the neck and cuff and the measurement labels, the measurement passport, the price lines with VAT, and the workshop sheet as a preview. Nothing is saved until "Save"; saving after the customer has seen a version starts the next one.
- Sending for approval: a private link by text message (to the development outbox until a provider is chosen), shown once in the studio to copy; when it was sent and opened, and until when it works; stopping it; sending again; the design's history.
- The customer's link page on his phone, without signing in, Arabic first: the thobe front and back, every choice and the price; he approves with a signature or asks for a change with a note. The studio shows the request, then the approval with his signature. A stopped, expired or changed link says why, without his name; an address that was never a link says it doesn't work.
- The customer screen at the counter: full screen, in the customer's language, a few choices to try, the whole specification and the signature box. Approving saves and approves in one step, also for a design not saved yet.
- Approval locks the version with its price, the person, their measurements, the signature and a picture of the design. Any edit after that starts a new version that needs approval again, and the link already sent says the design changed.
- Setup → Catalog and prices, for the owner only: the thobe's and the boy's thobe's price and working days; extra charges and what the shop offers for cloth, weave, style options, monogram, colours, buttons and trim, and the ready-made styles. "Start here" has a step for the thobe's price.
- The customer page lists the customer's designs. Deleting a customer removes their designs, signatures and pictures; the customer's download includes the designs.
- The demo shop has the prototype's prices and its designs D-201 to D-206.

**Checked**
- Lint and typecheck clean. Unit tests: 15 files, 178 tests (now also the catalog and the price lines, prices typed in Arabic or Latin digits, the monogram, colour codes, the boy's thobe, the design's states and versions, the link's states, signatures and pictures checked by their bytes). Database tests: 11 files, 110 tests (now also the shop's catalog and who may change it, saving and versions, a stale save, sending with its wait and the daily limit, the link page showing nothing internal and the shop's phone, approval on the link and at the counter with the files stored, a price changed before signing, change requests and their limit, locking, stopped and replaced links, isolation and row-level security on the five new tables, customer deletion with the files, the seed).
- Browser flows: 40 (20 on desktop 1440 px, 20 on phone 390 px), passed against the development server and, in CI, the production build. New in M3: a design started from the customer's page, saved and sent; the link read from the text message and opened in a second browser without signing in (not indexed, no referrer); a change request (an empty note refused) seen in the studio; an approval refused without a signature, then signed; the approved link opened again without the signature; the studio showing the approval with the stored signature; an edit starting version 2, after which the old link says the design changed; a made-up link answering 404; at the counter, the customer screen switched to English while the studio stays in Arabic, a colour chosen on the screen, a signature required, and the design created and approved in one step; a new shop's studio without prices sending the owner to them, wrong values refused, an extra charge saved, every weave switched off refused, the studio pricing the design with the extra, and the "Start here" step done.
- Screens looked at in Arabic and English, desktop and 390 px, light and dark: the studio list and editor, the customer screen at each step, the link page in each state, Setup's catalog, and the customer page's designs.
- Fixed on the way: the Arabic heading font on the customer screen, and the tools now remove a shop's stored files with it (decision 90).
- CI on GitHub passed all three jobs, with the browser flows against the production build. The earlier M3 commits had failed one M0 browser flow, which still expected the studio to be "being built"; it now checks the orders screen.

**Not checked yet**
- Real text messages: no provider is chosen, so the link goes to the development outbox (decision 8).
- Signing with a finger on real phones and tablets, and the link page in Safari and Samsung Internet (checked in Chromium, with touch emulation).
- With a screen reader. A customer who can't draw a signature has no other way to approve yet (decision 82).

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

See `CLAUDE.md` ("Run, test, seed") for local development, the top of `docker-compose.yml` for running everything in containers, and docs/operations.md ("The server") for the live server.

To try the demo shop: sign in with `DEMO_OWNER_MOBILE` (0500000001 in `.env.example`) and read the code on `/dev/outbox`. A new number goes on to create its own shop.

## After release 1: a prototype of the business modules

`prototype-modules/` proposes six sections (e-invoicing, accounts, stock, purchasing, people and pay, customers and marketing) as a clickable prototype, with its research in `docs/modules-research.md` and its notes and open decisions in `docs/modules-prototype.md`. All six are built in the app, on the foundation they stand on (sections above).
