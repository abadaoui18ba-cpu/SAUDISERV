# The business sections as modules

How e-invoicing (`einv`), stock (`stock`), purchasing (`buy`), accounts (`books`), people (`team`) and marketing (`reach`) stay separate. The prototype works this way (`prototype-modules/js/modules.js`). The part about the app is a proposal: nothing of it is built, and building it is the owner's decision.

## The rules

1. **Khayt as it is today is the base, and is always on**: customers, orders, the cloth list and its prices, the workshop screen, payments, invoices, the customer's page and order messages. It never needs a module.
2. **No module needs another.** Each has an answer for when any other is off (table below).
3. **A module never writes into another.** It says what happened; each module that is on does its own part.
4. **A module reads another only through a port**, which answers from that module, from a figure the owner typed, or says it doesn't know.
5. **A module that is off leaves no trace**: no menu entry, link, button, figure, alert or search result. Its data is kept.
6. **Two separate questions**: does the plan hold it, and does the shop use it. A module works only when both are yes.

## When one is off

| Off | The others |
| --- | --- |
| E-invoicing | Invoices are issued and kept as not sent. By law a shop registered for VAT must have it once its date has come. |
| Stock | Orders are taken without checking the cloth; cost comes from the order's metres and the listed price; receiving goods records only the invoice. On return it asks for a count. |
| Purchasing | Stock takes rolls in directly; the owner types the quarter's suppliers' invoices for the VAT return. |
| Accounts | Payroll and purchasing don't check a balance. Money movements wait, and enter the accounts when they are switched on. |
| People | The accounts ask for two figures: the month's wages, and what making a thobe costs. |
| Marketing | The customer's page, order messages, replies and ratings stay. |

## What passes between them

| Event | Taken by | If that one is off |
| --- | --- | --- |
| An order was taken | stock, e-invoicing | nothing to do |
| An order was cut | stock | stock asks for a count later |
| A worker finished a stage | people | nothing: the workshop screen keeps the pieces |
| Money came in / went out | accounts | kept until it is on |
| The count came up short | accounts | kept until it is on |
| Goods arrived | stock | stock asks for a count later |

## Where the app stands

- Ready: the domain rules are separate from the server and the pages; every shop's data goes through `withTenant()`; there is a job queue; plans exist.
- Missing: a plan counts branches, people and tablets only, and holds no list of modules; there is no record of events for other parts to take.

## Proposal for the app

- A `tenant_modules` table (shop, module, on since, off since), and the modules a plan holds on `packs`. One `requireModule()` on the server, in every page, action and job of a module, beside the permission check.
- One folder for each module in `src/domain` and `src/server`, exporting its port from one file. A test, like the one for logical CSS, fails when a module imports anything else from another, or when the base imports a module.
- An `events` table (tenant-owned, append-only, ids only), written in the same transaction as the change. The worker hands each event to the modules that are on, once each; what waits for the accounts stays until they are on.
- Money is only ever recorded by the accounts from events, so switching a module on or off can't count an amount twice.
- The tests run the order's journey with everything on, everything off, and each module alone.
