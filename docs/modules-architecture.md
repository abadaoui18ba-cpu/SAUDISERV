# The business sections as modules

How e-invoicing (`einv`), stock (`stock`), purchasing (`buy`), accounts (`books`), people (`team`) and marketing (`reach`) stay separate. The prototype works this way (`prototype-modules/js/modules.js`). The foundation (decisions 385 to 392) and e-invoicing (393 to 402) are built in the app; the other five are not, and each is the owner's decision.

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
| E-invoicing | Invoices are issued as before, and not sent. By law a shop registered for VAT must have it once its date has come. |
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

## In the app

| Part | Where |
| --- | --- |
| The six names, what a plan gives, which events each takes, whose events wait | `src/domain/modules/index.ts` |
| The modules that are built (e-invoicing), each by its port | `src/server/modules/registry.ts` |
| Is it on; switching; asking another module | `src/server/modules/gate.ts`: `moduleStates()`, `assertModule()`, `switchModule()`, `portOf()` |
| Pages | `requireModule()` in `src/server/viewer.ts` |
| Saying what happened | `emit()` in `src/server/modules/events.ts` |
| Handing it over, in the worker | `src/server/modules/delivery.ts` |
| Work of a module's own outside a transaction, such as calling ZATCA | a port's `work()`, asked for with `queueWork()`, run by `doWork()`; `sweep()` finds each hour what was lost |
| What a module adds to the base's screens | a port's `papers()` (an invoice's printed copy), `attention()` (the dashboard's suggestions) |
| The owner's switches | Setup, Sections: `/settings/sections` |
| E-invoicing | `src/domain/modules/einv`, `src/server/modules/einv`, `/e-invoicing`; tables `einv_units`, `einv_invoices`, `einv_documents`, `einv_answers` |
| Tables | `tenant_modules`, `shop_events`, `event_takes`; `packs.modules`, `tenants.pack_modules` |
| Tests | `tests/static/modules.test.ts` (kept apart), `tests/db/modules.db.test.ts` (each alone, all, none), `tests/db/einv.db.test.ts` |

The events so far: `order.taken`, `order.cancelled`, `order.handed_over`, `piece.stage_done`, `payment.recorded`, `invoice.issued`. An order was cut is `piece.stage_done` at the stage `cut`; money in and out are both `payment.recorded`, by the sign of the amount. A short count and goods arriving come with the modules that say them.

## Adding a module

1. Its rules in `src/domain/modules/<name>/`, its services in `src/server/modules/<name>/`, its screens in `src/components/modules/<name>/`. Its tables are tenant tables like any other (CLAUDE.md).
2. `src/server/modules/<name>/port.ts` exports its port: `take()` for the events it takes, and what other modules may ask. Add it to `PORTS`.
3. Every page and action starts with `requireModule('<name>')` beside its permission check, and every service with `assertModule(tx, '<name>')`.
4. The menu, links and dashboard show it only when `moduleStates()` says it is running.
5. With the first module that isn't in every plan: the plan's modules in the console's plan form (e-invoicing is in every plan, `EVERY_PLAN`).
6. Run its flow with every other module off, and with every one on.
