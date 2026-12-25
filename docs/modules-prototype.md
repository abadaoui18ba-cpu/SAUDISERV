# Business modules: a prototype

`prototype-modules/` is a clickable prototype of six sections proposed for Khayt after release 1, each cut for a thobe tailoring shop: e-invoicing (ZATCA's integration phase), accounts, stock, purchasing, people and pay, customers and marketing. It is a proposal for the owner to look at, not a specification yet and not part of the product: nothing in `src/` reads it, and lint, the type check and the Docker images leave it out.

Open `prototype-modules/index.html` in a browser (no build, no server). Arabic first, English from the button at the top; light and dark; the phone layout below 900 px.

## What each section shows

| Section | What it shows | Worth trying |
| --- | --- | --- |
| The shop today | One page that reads every section and lists what needs the owner | Follow a card to its section |
| E-invoicing | A showroom's connection to Fatoora in four steps, what the authority accepted or refused, putting a refused invoice right, the credit note, working through an internet outage, the rules in plain words | Connect Al Malqa; put INV-1844 right; try an outage |
| Accounts | The month from sales to profit, expenses, each order's margin after its cloth, supplies and piece pay, what customers owe, the VAT return's two boxes, cash and bank, the accountant's file | Add an expense; read A-1026's margin |
| Stock | Cloth by the roll and dye lot, cloth held for orders, the roll each piece is cut from, supplies, the count, customers' own cloth, cloth for Ramadan | Record a cut; count a cloth |
| Purchasing | What to order, the purchase order and its message to the supplier, receiving roll by roll, the supplier's invoice and paying it | Receive PO-0113; pay its invoice |
| People and pay | Today's attendance, the worker's phone (zone, his language, the phone's own lock), payroll from pieces, advances, leave, papers that expire | The worker's phone in Urdu; approve the payroll |
| Customers and marketing | The Eid plan from the workshop's capacity, groups of customers from the shop's data, a WhatsApp campaign with consent and sending hours, offers, loyalty, ratings | Change the last Eid order day; make a campaign |

A second layer adds a tab to each section (`js/more.js`): readiness for ZATCA; pricing a thobe from its cost, the cash ahead over 45 days and the daily cash close; offcuts, cloth used a thobe and the roll label; the suppliers' record and returns; the production line with its bottleneck and a what-if before Eid, the worker's requests from his phone and the final settlement; the customer's private page under the shop's name and logo, with reorder, loyalty and a gift link; and the week in one WhatsApp message to the owner.

A third layer (`js/more2.js`) adds: the deposit and its invoice, two ways, side by side (the question of decision 136, for a tax adviser); the two showrooms' profit and the month's break-even; fast and slow cloth; comparing suppliers' quotes and making the purchase order from the chosen one; the week's shifts, Ramadan and overtime included; families and occasions; and, on the About page, a proposal of who sees what.

Plans (`js/plans.js`, the "Plans" page): a proposal of three plans, Starter, Growth and Pro, saying which section and which page of it each holds, with first prices and limits that nobody measured against the market. E-invoicing and the customer's page are in every plan; stock, purchasing and accounts come together in Growth; attendance, payroll and marketing in Pro. The page previews the prototype as a shop on a plan: what the plan does not hold shows with a lock that says which plan has it. It also shows one order's journey through the sections, and the decisions waiting for the owner. The same file adds the search over every section (the `/` key), the "connected to this section" links under each page, and the browser's back button.

The owner approved the three plans and their split on 25 December 2026; the prices stay first figures until shops are asked. A fourth layer (`js/more3.js`) adds: previewing as another person of the shop (accountant, front desk, workshop lead: each sees only his sections and pages, and the accountant changes nothing), from the name at the foot of the menu; the shop's own subscription page (what it uses of its plan, moving up by bank transfer that Khayt's team confirms, moving down refused while the shop uses more than the smaller plan covers); and a new shop's first week, step by step.

A fifth layer (`js/more4.js`) adds a live order ("Try a live order"): one order from the front desk to handover, whose five steps really change the other sections' figures (cloth held and cut, the invoice, the cash, the piece pay, the month's profit). It also adds the record of who did what, and makes each role's limits hold inside the pages: the workshop lead sees no amounts, in a message to a supplier or a form's field either, the front desk sees no suppliers' prices and only the expenses paid in cash, and a button a role may not use is not drawn.

Message costs (`js/more5.js`): "What messages cost" on the Plans page works out what a shop's WhatsApp messages cost Khayt on each plan, with every rate and assumption in a field to change. Approved by the owner on 25 December 2026: 500, 1,200 and 3,000 order messages a month included in the three plans; campaign messages sold as credit at SAR 0.35 each, VAT included; the link built directly with Meta, with one Khayt number for order messages on Starter and Growth and the shop's own number on Pro. The orders a month and the messages an order takes are assumptions. The shop's side is "Message credit" under Customers and marketing: buying credit is an expense in the accounts, and a campaign larger than the credit is refused.

What follows from those decisions (`js/more6.js`):
- **Which number**: "Message credit" shows whose number the messages leave from, and on Pro walks through connecting the shop's own. Until it is connected order messages leave from Khayt's number and campaigns are refused. To check when this is built: whether the shop can keep the WhatsApp app on that number, and Meta's rules for one number writing for many shops.
- **Replies**: the customers' messages, each routed to the shop whose message was answered; a free-form reply only within 24 hours, an approved wording after that.
- **Credit** opens once Khayt's team confirms the transfer, as the subscription does.
- **Khayt's side**: seven shops' income, message cost and what is left, who may be leaving, who has outgrown a plan, what a rise in Meta's rates does, and a sum for any number of shops. Every shop there except the demo one is invented for this page, and none is a customer.

Modularity (`js/modules.js`, asked for by the owner on 25 December 2026): the six sections are separate modules. Each can be switched off alone from the Plans page ("Switch sections on and off") and the rest carries on. How it works, and how to build it in the app: `docs/modules-architecture.md`. The check is `node prototype-modules/check/modules.cjs prototype-modules <plan 0|1|2> <ar|en>`: it draws every page in all 64 combinations, takes an order from start to finish in each, and then changes a closed section's figures to see that no other page notices.

## What is true and what is not

- Every figure, name, price and identifier is invented. The shop is the demo shop, Al Noor Tailoring.
- Nothing is sent anywhere: no ZATCA, no bank, no WhatsApp. The authority's answers are sample ones.
- The rules the screens quote (ZATCA dates and refusal codes, Ramadan hours, the cap on advance deductions, social insurance shares, WhatsApp prices, roll sizes) come from `docs/modules-research.md`. That research read search-result extracts, not the official texts in full, so each rule needs checking with a tax adviser, a labour-law specialist or a shop owner before it becomes a rule of the product.
- The code is prototype code (global state, string-built pages), like `prototype/`. Port the behaviour and the wording, never the architecture.

## How it was checked

A script loaded every page and tab in both languages with no script errors, and another clicked through the main flows in Arabic and English at 1360 px and 390 px: connecting a showroom (with its refusals), fixing and re-sending an invoice, a credit note, an outage, a cut, a purchase order, receiving and paying, an expense, a settled debt, a deposit, closing the month, the phone check-in inside and outside the zone, approving the payroll, an advance above the 10% cap refused, a renewed paper, the Eid cut-off, a campaign and a closed complaint. No page scrolled sideways at either width. Screens were looked at in light and dark. It was not tried on a real phone or in Safari.

## Decisions for the owner

1. The deposit: one invoice for the whole order when it is taken (decision 136, as today) or a prepayment invoice then a final one. It changes what goes to ZATCA. A tax adviser's question.
2. The ZATCA link: built directly against Fatoora, or through an approved provider. Wave 25 (revenue above SAR 187,500) is due on 1 February 2027.
3. Attendance: a web link that relies on the phone's own lock (what the prototype assumes: nothing to install, no fingerprint stored), or an app.
4. Accounts: the prototype stops at the owner's profit and a file for the accountant, with no general ledger.
5. Messages: which WhatsApp provider, and whether the shop pays per message or the plan includes them.
6. Which plan holds each section.

All six sections are outside release 1 (CLAUDE.md, "Not in release 1"), so building any of them is the owner's call. A proposed order: e-invoicing first (it has a legal date), then stock and purchasing, attendance and payroll, accounts (it reads from the three before), marketing (it waits for a message provider).
