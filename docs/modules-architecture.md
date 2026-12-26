# The business sections as modules

How e-invoicing (`einv`), products (`retail`), stock (`stock`), purchasing (`buy`), accounts (`books`), people (`team`) and marketing (`reach`) stay separate. The prototype works this way (`prototype-modules/js/modules.js`). The foundation (decisions 385 to 392), e-invoicing (393 to 404), the stock (405 to 430), purchasing (431 to 446), people (447 to 458), the accounts (459 to 470), marketing (471 to 482) and products (487 to 508), which the prototype doesn't have, are built in the app.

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
| Products | Nothing is sold at the counter but orders. The sales there were stay among the shop's receipts, tax invoices and money, and in the accounts with what they cost. Purchasing orders cloth and supplies only; products on their way arrive with their invoice, and on no shelf. |
| Stock | Orders are taken without a word about the cloth; cost comes from the order's metres and the listed price; receiving goods records only the invoice. On return it says which orders were cut meanwhile, until a count. |
| Purchasing | Stock takes rolls in directly, and products are taken in on their own page; the owner types a supplier's invoice as an expense, with its VAT. |
| Accounts | Payroll and purchasing pay from a drawer or the bank as before. Money movements wait, and enter the accounts when they are switched on. |
| People | Wages are typed as an expense, and the accounts ask for one figure: what making a thobe costs. |
| Marketing | The customer's page and the order messages stay, and offers go from Setup, Messages as before. Orders keep the offers they took. |

## What passes between them

| Event | Taken by | If that one is off |
| --- | --- | --- |
| An invoice was issued | e-invoicing | kept until it is on |
| An order was cut | stock | the stock says so later, and asks for a count |
| A worker finished a stage | people | nothing: the workshop screen keeps the pieces |
| Money came in / went out | accounts | kept until it is on |
| A count set a roll right, or a roll was written off | accounts | kept until it is on |
| Goods arrived, or went back | stock, products | they stay out of it: a count is asked for later |
| A supplier's invoice was recorded, a supplier was paid | accounts | kept until it is on |

An order taken or cancelled tells the stock nothing: what is held follows from the open orders themselves (decision 409), and the cloth is chosen in the order form, through the stock's port.

## In the app

| Part | Where |
| --- | --- |
| The seven names, what a plan gives, which events each takes, whose events wait | `src/domain/modules/index.ts` |
| The modules that are built, each by its port | `src/server/modules/registry.ts` |
| Is it on; switching; asking another module | `src/server/modules/gate.ts`: `moduleStates()`, `assertModule()`, `switchModule()`, `portOf()` |
| The base asking a module inside its own work | `askModule()`: when the module fails, only its own part is undone, and the order is taken or the stage finished all the same |
| Where a module's pages start, and for whom | `MODULE_HOME` in `src/domain/modules/index.ts`: the menu shows the ones that work |
| Which sections a plan gives | ticked in the console's plan form: `plannedModules()`, `packs.modules`; those of every plan are `EVERY_PLAN` |
| Pages | `requireModule()` in `src/server/viewer.ts` |
| Saying what happened | `emit()` in `src/server/modules/events.ts` |
| Handing it over, in the worker | `src/server/modules/delivery.ts` |
| Work of a module's own outside a transaction, such as calling ZATCA | a port's `work()`, asked for with `queueWork()`, run by `doWork()`; `sweep()` finds each hour what was lost |
| What a module adds to the base's screens | a port's `papers()` (an invoice's printed copy), `attention()` (the dashboard's suggestions); the stock's `clothOffers()` and `readCloth()` (the order form), `clothOf()` (the order's page, its workshop sheet, the cutter's card) and `cutterDone()` (what the cutter says with "Done") |
| The owner's switches | Setup, Sections: `/settings/sections` |
| E-invoicing | `src/domain/modules/einv`, `src/server/modules/einv`, `/e-invoicing`; tables `einv_units`, `einv_invoices`, `einv_documents`, `einv_answers` |
| Products | `src/domain/modules/retail`, `src/server/modules/retail`, `src/components/modules/retail`, `/products`; tables `retail_items`, `retail_sizes`, `retail_costs`, `retail_shelf`, `retail_moves`; the sale itself is the base's, an order handed over as it is taken: `sellTx()` and `takeBackTx()` in `src/server/sales.ts`, `orders.counter` |
| Stock | `src/domain/modules/stock`, `src/server/modules/stock`, `src/components/modules/stock`, `/stock`; tables `stock_cloths`, `stock_rolls`, `stock_moves`, `stock_items`, `stock_needs`, `stock_supplies`, `stock_supply_moves` |
| Purchasing | `src/domain/modules/buy`, `src/server/modules/buy`, `src/components/modules/buy`, `/purchasing`; tables `buy_suppliers`, `buy_orders`, `buy_lines`, `buy_receipts`, `buy_moves`, `buy_bills`, `buy_payments` |
| People | `src/domain/modules/team`, `src/server/modules/team`, `src/components/modules/team`, `/people`, and the worker's own page `/w/<token>`; tables `team_files`, `team_papers`, `team_places`, `team_phones`, `team_marks`, `team_leaves`, `team_asks`, `team_advances`, `team_adjusts`, `team_payrolls`, `team_payslips` |
| Accounts | `src/domain/modules/books`, `src/server/modules/books`, `src/components/modules/books`, `/accounts`; tables `books_lines`, `books_expenses`, `books_moves`, `books_closes`, `books_reminders`, `books_figures`; the accounts' names and what balances are the base's, `src/domain/ledger.ts` |
| Marketing | `src/domain/modules/reach`, `src/server/modules/reach`, `src/components/modules/reach`, `/marketing`; tables `reach_seasons`, `reach_campaigns`, `reach_offers`, `reach_uses`, `reach_occasions`; what an offer takes off is the base's, `src/domain/offer.ts` and `order_items.discount` |
| What the order form and the customer's page ask marketing | its port's `offersFor()` and `tookOffer()`, `eidOrders()`, `ofCustomer()` (the card and the occasions) |
| What the stock and purchasing ask each other | the stock's `goods()`, `takeIn()`, `takeOut()`, `putBack()`, `rollsNow()`, `priceRolls()`; purchasing's `onTheWay()` and `cameWith()` (decisions 434 and 440) |
| What purchasing and the accounts ask the products | `goods()` (what may be ordered, and what is low), `shelfIn()`, `shelfOut()`, `shelfBack()`, `shelfUndo()`, `priceShelf()`; `goodsByMonth()` (what the sold ones cost) |
| What the base asks the products | `stillAt()` (a branch with some on its shelves isn't closed), `soldBefore()` (the day what stays of an older sale was sold, for the sales by week) |
| A customer's copy of their data, and their deletion | a port's `keptAbout()` and `forget()`, asked of every section, on or off (decision 426) |
| Tables | `tenant_modules`, `shop_events`, `event_takes`; `packs.modules`, `tenants.pack_modules` |
| Tests | `tests/static/modules.test.ts` (kept apart), `tests/db/modules.db.test.ts` (each alone, all, none), `tests/db/einv.db.test.ts`, `tests/db/retail.db.test.ts`, `tests/db/stock.db.test.ts`, `tests/db/purchasing.db.test.ts`, `tests/db/people.db.test.ts`, `tests/db/books.db.test.ts`, `tests/db/reach.db.test.ts`; `e2e/einv.spec.ts`, `e2e/retail.spec.ts`, `e2e/stock.spec.ts`, `e2e/purchasing.spec.ts`, `e2e/people.spec.ts`, `e2e/books.spec.ts`, `e2e/reach.spec.ts` |

The events so far: `order.taken`, `order.cancelled`, `order.handed_over`, `piece.stage_done`, `payment.recorded`, `invoice.issued`, the stock's own `stock.adjusted`, and purchasing's `bill.recorded` and `supplier.paid`. An order was cut is `piece.stage_done` at the stage `cut`; money in and out are both `payment.recorded`, by the sign of the amount; a count and a write-off are both `stock.adjusted`. Goods that arrive are said by nobody: purchasing puts them in the stock and on the products' shelves itself, through their ports, in the same transaction. A sale at the counter says what an order says: taken, handed over, paid, invoiced.

## Adding a module

1. Its rules in `src/domain/modules/<name>/`, its services in `src/server/modules/<name>/`, its screens in `src/components/modules/<name>/`. Its tables are tenant tables like any other (CLAUDE.md).
2. `src/server/modules/<name>/port.ts` exports its port: `take()` for the events it takes (`atOnce` for those whose part is the same whichever event it is, so that what waited is taken at one go), and what other modules may ask. Add it to `PORTS`.
3. Every page and action starts with `requireModule('<name>')` beside its permission check, and every service with `assertModule(tx, '<name>')`.
4. The menu, links and dashboard show it only when `moduleStates()` says it is running.
5. The console's plan form offers it by itself once it is in `PORTS`, unless it is in `EVERY_PLAN`. Its name is `activity.modules.<name>` and its line `sections.about.<name>` in both languages.
6. When it writes something about a customer: `keptAbout()` gives it for the copy of their data, `forget()` takes it out when they are deleted, and its entries in the activity log never have it (decision 426).
7. Run its flow with every other module off, and with every one on.
