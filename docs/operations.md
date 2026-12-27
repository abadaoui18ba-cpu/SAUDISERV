# Operations

What the person running Khayt does by hand. Commands run from the project folder; `psql` connects
as the database owner (`DATABASE_OWNER_URL` in `.env`), never as the app's role.

## The server

Khayt runs on one server (a VPS: Hostinger's, decision 245) with Docker Compose: the database, the
file storage, the app, the job worker and Caddy, which serves the domain over HTTPS. The server runs
the `main` branch. Only Caddy is reachable from the internet (ports 80 and 443); the database, the
storage and the app listen on the server itself only. Every container starts again with the server.

### Putting it on a new server

On a new Ubuntu server (24.04 or 26.04, the plain system, without a web panel, which would hold ports
80 and 443), in its terminal (in Hostinger: VPS, Manage, Web console), as root, with the domain name and, optionally, the email address of someone
from Khayt's team who may open the admin console ("Khayt's admins and the console"):

```bash
curl -fsSL https://raw.githubusercontent.com/abadaoui18ba-cpu/SAUDISERV/main/deploy/setup-server.sh | bash -s -- usekhayt.com you@example.com
```

`deploy/setup-server.sh` installs Docker if it is missing (from Docker's own apt repository), adds
2 GB of swap if the server has none (building the app needs it), puts the code in `/srv/khayt`,
writes `/srv/khayt/.env` with new random secrets the first time, builds the images, migrates the
database, starts everything, adds the admin, and sets the nightly backup. The first run takes 10 to
20 minutes. At the start it prints the DNS records to set, and at the end whether
`https://<domain>` answers.

The domain's DNS records (in Hostinger: Domains, the domain, DNS records): two records of type A,
named `@` and `www`, both pointing to the server's IPv4 address, and no other A or AAAA record
with those names (a parking page's records would send visitors, and the certificate's check,
elsewhere). Caddy gets the certificate from Let's Encrypt by itself once they point at the server
(minutes, sometimes a few hours, for DNS to change), renews it, sends `http://` to `https://` and
`www.` to the domain itself (`deploy/Caddyfile`).

### The server's secrets

`/srv/khayt/.env` holds them: the database owner's and the app's passwords, the storage key,
`AUTH_SECRET`, Google's client secret once Google sign-in is on, and Resend's API key once emails
are on. They are made on the server (`openssl rand`, or typed into
`deploy/set-google.sh` and `deploy/set-email.sh`), the file is readable by
root only, and they go nowhere else: not into the repository, not into a chat. Keep a
copy of the file somewhere safe that isn't this server (a password manager): the backups don't hold
it, and one restored with another `AUTH_SECRET` loses the customers' links and the workers' PINs
("Settings"). In an existing `.env` the script changes only the domain, when it is given a different
one, and adds what a new version needs.

### Updating

```bash
bash /srv/khayt/deploy/setup-server.sh
```

It takes the latest `main` and builds it while the site goes on with the version before. Then it
makes a backup, updates the database and starts the new version. Nobody gets an error page while the
app restarts: what they open or send waits for it, a few seconds (`deploy/Caddyfile`), and a form
somebody had open can still be sent after the update. Changes made to the code on the server are put
aside (`git stash list`), never lost.

Choose a quiet hour all the same: when the database or Caddy has an update of its own that day, it
starts afresh too, and for those few seconds a page may not open, or say to try again.

Update at least once a month, even without news of a new version: it also brings the security fixes
of the programs Khayt stands on, and removes the old logs (`docs/privacy.md`).

Whatever stops the update leaves the site running, and its last lines say what to do (decision 370):

- **Too little room to build**: it first removes what earlier builds left; if that isn't enough, see
  "When the disk fills".
- **The backup fails**: nothing was changed. When the server itself has a backup of today at
  Hostinger, `KHAYT_NO_BACKUP=yes bash /srv/khayt/deploy/setup-server.sh` goes on without one.
- **The database can't be updated**: what stopped halfway is undone, and the version before runs on.
  Run the update again; if it stops at the same place, send its last lines to whoever develops Khayt.
- **The new version doesn't start** within two minutes: the version before takes its place again.

(Developers: CI tries the live server's next update before its owner does, from the version it runs.
Once the server is updated, move `LIVE` on to that version in `.github/workflows/ci.yml`.)

A server installed before December 2026's messages update has the older script, which doesn't hand
over to the new one: for that one update, run the newest script itself.

```bash
curl -fsSL https://raw.githubusercontent.com/abadaoui18ba-cpu/SAUDISERV/main/deploy/setup-server.sh | bash
```

### Going back to the version before

When an update brought a problem that can't wait for the next one:

```bash
bash /srv/khayt/deploy/previous.sh
```

It takes a few seconds, and nothing is lost: the database, the files and the settings stay as they
are, and only the program goes back, one version. The next update brings the newest version again.
(Developers: this works because a migration only adds to the database; see `CLAUDE.md`.)

### When the disk fills

A full disk stops the database, so the console warns below 8 GB free ("Being told when something
stops"). What is on it: `df -h /`, `docker system df` and `du -sh /srv/khayt/backups`.

- **What earlier updates left**: each update removes it, except the version before the one that
  runs. By hand: `docker image prune -f; docker builder prune -af` (the next update then takes longer).
- **Backups**, 30 of them: the files that didn't change are kept once for all, and each holds its own
  compressed copy of the database. None is made when it would leave less than 2 GB free.
- **The shops' own data** grows with them: when it is what fills the disk, the server needs a
  larger one (in Hostinger: VPS, the plan).

### Being told when something stops

The console's first page shows, under "The server", whether the file storage, the job worker, the
disk, the nightly backup and Khayt's emails work, and what to do when one doesn't (decisions 371 and
375). But nobody looks at it all day, and it can't open when the server itself is off. So someone
outside has to look:

1. Make an account at a service that watches websites (an "uptime monitor"; check that the plan you
   choose may be used by a business).
2. Give it this address to open every five minutes, and your email address (or phone) to tell:
   `https://usekhayt.com/api/health/all`

It answers 200 while everything works, and 503 with the names of what doesn't, for example
`{"ok":false,"down":["backup"]}`:

| Name | What stopped | What to do, from `/srv/khayt` |
|---|---|---|
| `database` | The app can't read its database: nobody can work. | `docker compose ps`, then `docker compose logs --tail 50 db` |
| `storage` | Logos, signatures and design pictures. | `docker compose restart storage` |
| `worker` | No sign of life for 10 minutes: messages wait, and nothing is deleted at night. | `docker compose restart worker` |
| `disk` | Less than 8 GB free. | "When the disk fills" |
| `backup` | None for a day and a half. | `tail -n 20 /var/log/khayt-backup.log`, then make one ("Every night") |
| `emails` | The last one couldn't go out; the next one that does clears it. | `docker compose logs --no-log-prefix app \| grep '\[email\] not sent' \| tail -n 5`, then "Emails" |

No answer at all means that the server, or its way to the internet, is down: look in Hostinger. Once
a service asks, "Being told when Khayt stops" leaves the console's list of what is still to set up;
it comes back a day after the last question.

### Every day on the server

From `/srv/khayt`:

```bash
docker compose ps                                                        # what runs
docker compose logs --tail 100 app                                       # the app's log (also worker, proxy, db, storage)
docker compose run --rm tools pnpm admin add you@example.com             # an admin, who opens the console at /admin (also list, remove)
docker compose run --rm tools pnpm contact 05XXXXXXXX you@example.com    # how shops reach you, on WhatsApp and by email ("Free days and subscriptions")
docker compose run --rm tools pnpm account reset-link their@example.com  # a new password for someone who forgot theirs
docker compose run --rm tools pnpm account confirm their@example.com     # an address confirmed by hand ("Emails")
docker compose run --rm tools pnpm account set-email 05XXXXXXXX their@example.com  # an email address for an account made with a mobile number
```

Shops sign up with an email address and a password, or with Google ("Accounts and signing in").
Until an SMS provider is chosen (decision 8), nobody signs in with a texted code: an account made
earlier with a mobile number gets an email address and a link to choose its password with the last
command above, once you know it is its owner who asks (decision 345).

### The shops' messages to their customers

Until a provider sends texts and WhatsApp messages (`SMS_DRIVER=hand`, as the script sets it), each
shop sends its messages itself, from its own WhatsApp: Khayt writes them and shows them where the
work is (decision 342). Nothing needs doing on the server.

The demo shop, for showing Khayt, is optional on the server; it replaces only that shop:
`docker compose run --rm -e DEMO_OWNER_MOBILE=05XXXXXXXX tools pnpm db:seed` (the number signs in
as its owner).

### The nightly backup

`/etc/cron.d/khayt-backup` makes it at 01:30 server time (04:30 in Riyadh on a server set to UTC),
in `/srv/khayt/backups`, and keeps 30 days there; its log is `/var/log/khayt-backup.log`. It is on
the same server, so it doesn't survive the server: keep a copy elsewhere ("Backups"). To check that the last one can be restored, without touching what runs ("The drill"):

```bash
bash /srv/khayt/deploy/check-backup.sh
```

## In front of the app

The app expects one proxy in front of it (a load balancer, or the server that holds the TLS
certificate), and must be reachable only through it. On the server above, that is Caddy, which
replaces any `X-Forwarded-For` the caller sent with the caller's address:

- It serves HTTPS and passes the requests on to the app. `APP_URL` starts with `https://`, which
  marks cookies Secure and sends Strict-Transport-Security.
- It adds the address it was reached from to the end of `X-Forwarded-For` (most load balancers do
  so by themselves; nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).
  `TRUSTED_PROXY_HOPS` is the number of such proxies, 1 by default: the sign-in limits per network
  address read the entry that many places from the end. If it counts too many, every caller looks
  like the first proxy and they share one limit; too few, and a caller can write their own address
  before the proxy's and escape the limit.

## Settings

`.env.example` lists every setting. Each deployment has its own `AUTH_SECRET`, random and at least
32 characters (`openssl rand -base64 48`), kept as secret as the database password: it makes the
customers' private links (whoever has it and a link's id can make that link) and keys the hashes of
sign-in codes, PINs and network addresses. The built app refuses to work with the example value,
and with the example `DEV_OUTBOX_KEY` (only a test server has one). Changing `AUTH_SECRET` later stops every customer link sent
before, makes every worker's PIN stop matching (the owner sets new ones) and ends the sign-in codes
waiting to be typed; nobody is signed out and no data is lost.

## Accounts and signing in

A shop signs up at `/sign-up` with the owner's full name, the shop's name, a mobile number, an email
address and a password, or with "Continue with Google" when it is on (below), and signs in at
`/sign-in` with the address and the password, or with Google (decisions 254 to 265). The number is
only for Khayt's team to reach the owner: nothing is sent to it, and it signs nobody in (376). The
owner adds their team from Setup, Team: each person's page makes an invitation link, which the owner
sends (copied, or on WhatsApp); it works once, for 7 days.

Until emails are on ("Emails", below), an address typed at sign-up isn't checked, and nothing is
given on the strength of an address alone: a new password, and an admin, go through the people who
run Khayt. Once they are on, every address is confirmed with an emailed code before its account
opens Khayt, and the forgot-password page emails the link itself.

### A forgotten password

With emails on, the page "Forgot your password?" asks for the account's address and emails it a
link (decision 268). Without them, it tells the person to write to Khayt's team. Either way it
shows how: the email address and the WhatsApp number typed in the console (Subscription, "The bank
account and the contact"), which the pages of a paused shop and of an account turned off show too
(decision 364). Khayt's team can make a link: once you know it is the
account's owner who asks (call the shop's number, for example), make it and send it to them
yourself:

```bash
docker compose run --rm tools pnpm account reset-link their@example.com
```

The link sets a new password; it works once, for an hour, and signs the account out on every
device. `SUPPORT_EMAIL` in `.env` is the address these pages use while none is typed in the console.

### Signing in with Google

Optional: without it, the pages show no Google button. It needs an OAuth client in Google Cloud,
made once with a Google account of Khayt's:

1. At https://console.cloud.google.com, make a project (for example "Khayt").
2. Google Auth Platform (or APIs & Services, OAuth consent screen): the app's name (Khayt), a
   support email, Audience "External", the authorized domain (`usekhayt.com`) and the privacy
   notice's address (`https://usekhayt.com/privacy`). Then publish the app ("In production"):
   while it is "Testing", only the test users listed there can sign in. Khayt asks only for the
   person's name and email address (`openid`, `email`, `profile`), which Google doesn't review.
3. Clients (or APIs & Services, Credentials), "Create client": type "Web application",
   Authorized JavaScript origins `https://usekhayt.com`, Authorized redirect URIs
   `https://usekhayt.com/api/auth/google/callback`. Keep the window with the client ID and secret
   open.
4. On the server, run this and paste the ID, then the secret, when it asks (the secret isn't shown,
   and goes only into `/srv/khayt/.env`):

```bash
bash /srv/khayt/deploy/set-google.sh
```

It restarts the app; the sign-in and sign-up pages then show "Continue with Google". Run it again
to change them; leave both empty to turn it off. Google makes a new account for a new address. An
address that already has an account made with a password signs in to that account when the address
was confirmed (decision 269); otherwise Google is refused there, and the person signs in with the
account's password (decision 258).

### Emails

Khayt emails two things only (decisions 266 to 277): a 6-digit code that confirms an account's
email address, and a link to choose a new password. A shop's messages to its customers stay on SMS
and WhatsApp. `EMAIL_DRIVER` chooses how: unset, no emails, and nobody is asked to confirm
anything; `dev` keeps them on `/dev/outbox` (development and the tests); `resend` sends them
through Resend (free up to 3,000 emails a month and 100 a day, then $20 a month for 50,000; its
data is kept in the United States).

To turn them on, once, with Khayt's own Resend account:

1. At https://resend.com, make the account. Under Domains, add `usekhayt.com`.
2. In Hostinger's DNS for `usekhayt.com`, add the records Resend lists, exactly as shown (on
   `resend._domainkey` and `send`; sometimes another, for DMARC). They change nothing for the site
   or any mailbox of the domain.
3. Wait until Resend says "Verified" for the domain (minutes, sometimes a few hours).
4. Under API Keys, make a key with "Sending access" for `usekhayt.com`. Keep the window open: the
   key is shown once.
5. On the server, run this, paste the key when it asks (it isn't shown, and goes only into
   `/srv/khayt/.env`), and press Enter for the sender `Khayt <no-reply@usekhayt.com>`:

```bash
bash /srv/khayt/deploy/set-email.sh
```

It first sends a test email through Resend, to an address Resend keeps for that (decision 374). If
Resend refuses the key, or the domain isn't verified yet, it says so and changes nothing. Then it
restarts the app, and puts the earlier settings back if the app doesn't start with the new ones.
From then on, a new account confirms its address before it opens Khayt; an account made earlier is
asked at its next visit, and presses "Send the code" (the page also corrects a mistyped address,
with the account's password). Replies to Khayt's emails go to the email address typed in the console,
or to `SUPPORT_EMAIL` while there is none. Run
the script again to change the key or the sender; leave the key empty to turn emails off.

An account whose address you know is right, but whose inbox can't receive the code yet (an address
on `usekhayt.com` before its mailbox works, say), can be confirmed by hand:

```bash
docker compose run --rm tools pnpm account confirm their@example.com
```

Resend's dashboard (Emails) shows each email sent, delivered or bounced. When one couldn't go out,
the person is told on the page to try again, and a new shop opens without its code (asked for a day
later); the console's first page says so until one goes out, with the command that prints why from
the app's log (`[email] not sent through resend`):

- `daily_quota_exceeded` or `monthly_quota_exceeded`: Resend's free plan is used up. Take its paid
  plan at https://resend.com, under Settings, Billing.
- `API key is invalid`, or a domain that isn't verified: run `set-email.sh` again with a key that works.

## E-invoicing

ZATCA's integration phase (decisions 393 to 404). Off until the server is set up for it: nothing of it shows in any shop.

**Turning it on**: in the server's terminal, as root:

```bash
bash /srv/khayt/deploy/set-zatca.sh
```

It asks for the environment: `simulation` (a rehearsal, with a shop's real registration, for invoices that don't count) or `production` (the real one). It makes the secret that seals the showrooms' stamping keys (`EINV_KEY_SECRET`) the first time, and never replaces it. **Keep a copy of `/srv/khayt/.env` with the backups**: a database restored without that secret can't stamp, and every showroom has to be connected again. From production it goes neither back nor off, as the shops' invoices must reach ZATCA. Start with `simulation`, and with one shop.

**In a shop**: the owner switches it on in Setup, Sections, then connects each showroom in E-invoicing with a code from the Fatoora portal (fatoora.zatca.gov.sa), which works once and for an hour. The server has to reach `gw-fatoora.zatca.gov.sa`.

**When ZATCA doesn't answer**, the worker tries again by itself, and looks every hour for what was left behind. The invoices wait on the shop's E-invoicing page, and the shop goes on selling. The worker has to run: a person's invoice must be reported within 24 hours.

**Going back a version** (`deploy/previous.sh`) to one from before e-invoicing: the invoices issued with it have no stamp. Update again the same day: the worker finds them within the hour, stamps them and sends them, and a person's is due within 24 hours. A showroom has to have been connected before they were issued, and it looks 30 days back.

**Restoring a backup** brings a showroom's counter back to an earlier value, while ZATCA has seen the later ones. Khayt has no answer to that of its own yet: ask ZATCA's support how the showroom should go on before it issues another invoice.

**Trying it on a computer**: `ZATCA_ENV=sandbox` with any code of 6 digits goes to ZATCA's sandbox, which only takes a shop whose VAT number is 399999999900003. With `ZATCA_URL` it goes to the stand-in of the tests: `pnpm exec tsx --conditions=react-server tests/support/zatca-server.ts 4010`, whose code is 123456.

## The Hijri months

The dashboard's Ramadan and Eid notices (decision 196) read `hijri_months`: the first day of each
Hijri month from 1447 to 1461 AH (2025 to 2039), by the Umm al-Qura calendar. The app can't change
the table.

When the moon sighting moves the start of a month, correct its row, for example Ramadan 1448
starting a day later than the calendar says:

```sql
UPDATE hijri_months SET starts_on = '2027-02-09' WHERE year = 1448 AND month = 9;
```

Eid al-Fitr is the first day of month 10 (Shawwal). Before 1461 AH ends, add the next years' rows
the same way (`INSERT INTO hijri_months (year, month, starts_on) VALUES (...)`), one per month.

## Khayt's admins and the console

Khayt's own team works in the admin console at `/admin` (decisions 278 to 291):

- **Overview**: the shops (new, active this week, quiet, paused), orders and messages in the last
  30 days, the accounts (new, email to confirm, turned off), how far the shops made in the last 30
  days got (a customer, an order, an invoice), and the shops to call: new ones still without an
  order after 3 days, and ones that made orders and then went quiet. Khayt's demo shop is left out.
- **Reaching an owner**: their mobile number, as they typed it when they made the shop (decisions
  376 and 377), is beside their email address in the shops to call, the list of shops and a shop's
  page; press it to call, or WhatsApp beside it. Nobody checked it: no code is sent to it. Shops made
  before the form asked for it have none until the owner adds theirs in Setup, under Team and roles.
- **Shops**: every shop with its owner, when it was made and last used, and its figures (never its
  customers or its money); a search by the shop's or owner's name, address or number; filters; a CSV
  file of what the list shows. A shop's page has its details and team, Khayt's notes about it (kept
  as written), and **pausing**: with a reason only Khayt's team sees, its team can't open it, its
  workshop tablet stops and its messages to customers don't go; its customers' links still work and
  nothing is deleted. Resuming opens it again. The demo shop can't be paused.
- **Accounts**: everyone who can sign in, with their shops; a search by name, address, number or
  shop. An account's page shows how it signs in and where it is signed in, and can sign it out
  everywhere, confirm its address by hand, email it a password link (with emails on; the admin never
  sees the link), and **turn it off**: signed out everywhere, and every way of signing in says it is
  turned off, until it is turned on again. Admins' accounts, the admin's own included, can't be
  changed here.
- **Subscription**: the prices, the bank account and the contact that shops see when they
  subscribe (below).
- **Visits**: the visits and leads below.
- **Activity**: everything Khayt's team did in the console, with who, when and why; nobody can
  change it.
- **Admins**: the list, read only.

Anyone who isn't an admin gets "not found" at every page of the console. An admin is an account,
named by its email address (or by its mobile number, for an account made with a sign-in code), on a
list that only these commands change, on the server (the app can read the list, never change it;
decisions 260 and 286):

```bash
pnpm admin add you@example.com     # with Docker: docker compose run --rm tools pnpm admin add you@example.com
pnpm admin list
pnpm admin remove you@example.com
```

When no account has that address yet, `add` makes one, without a password, and prints a link to
choose it (it works once, for an hour; `pnpm account reset-link` makes another). When an account has
the address and hasn't confirmed it, whoever signed up with it may not own it: its password is taken
away, it is signed out everywhere, and the command prints the link to choose a new one. Send that
link to the person yourself. They then sign in with that account as usual: a button on My account,
and on the page for choosing a shop, opens the console.

### Free days and subscriptions

Every shop has 7 free days from the moment it is made (decisions 293 to 311 and 380). When they end, the
shop locks: its team is sent to its subscription page, its workshop tablet and its messages to
customers stop, and nothing is deleted. Its owner pays by bank transfer and sends Khayt the receipt;
Khayt's team then opens the shop in the console. Khayt's demo shop never locks. Shops made before
there was a trial got their free days from the moment that update reached the server. The free days
were 3 until 24 December 2026: the update that made them 7 gives every shop that hasn't paid 7 days
from its start, and opens again one that locked before its seventh day.

Once, before the first shop subscribes, set up what shops see on their subscription page in the
console's **Subscription** section (decisions 312 to 324):

- **The plans**, with **New plan**: a name in Arabic (and in English), a line saying who it is for,
  the price of a month and of a year in riyals, VAT included (a period left empty is "price on
  request": the shop is asked to write to Khayt for it), and what the plan covers: points of sale
  (the shop's open showrooms), workshops (its open workshop branches), people in the team and
  workshop tablets, each left empty for no limit. A **flexible plan** also prices each point of sale
  or workshop beyond those it includes, for a month and for a year: "one workshop, several points of
  sale" is 1 workshop with no extra price, and 1 point of sale with a price for each other one. A
  plan is shown on every shop's subscription page, or not shown, for Khayt's team to give (a plan
  made for one shop at its own price). A change counts from then on: a shop keeps what it paid for
  until its next payment. A plan is never deleted: **Retire** it, and it is no longer shown or given,
  while the shops on it keep it until their paid time ends.
- **The sections of each plan** (decisions 420 and 421), in the same form: tick those it should have
  (products, stock, purchasing, accounts, people, marketing). A plan made before a section existed
  doesn't give it, so do this right after the update that brings one: a shop that used it in its free
  days loses it when it pays for a plan without it (what it recorded is kept, and its subscription
  page says so beforehand). E-invoicing isn't ticked: every plan has it. A shop that is already paying gets a section you tick
  later with its next payment, or at once with **Change the plan**, on the same plan.
- **The bank account and the contact**, below the plans: the bank's name, the account holder's
  name, the IBAN, and the email address and WhatsApp number that receive the receipts. What is left
  empty doesn't show: without an IBAN the page asks the owner to write to Khayt, and without an email
  address it uses `SUPPORT_EMAIL`. A change shows on every shop's page at once. The contact is also
  what each shop's owner finds on their dashboard and in the bar above every page (decision 378), and
  what the landing page, a paused shop, an account turned off and a forgotten password show. The
  number is a WhatsApp chat, so use one that Khayt's team answers, and the address must be a mailbox
  that exists. The same two can be typed on the server: `pnpm contact 05XXXXXXXX you@example.com`
  ("Every day on the server") saves them, or only the one given; with nothing it says what they are.

The console's first page, "Still to set up", lists what is missing of all this, and whether emails
are on; it goes once nothing is.

The update that brought plans made a first plan, "Basic" (الأساسية), from the price typed before,
without limits, and put the shops that had paid on it, so nothing they have changes. With no price
typed and no payment before it, there is no plan until one is made, and a locked shop is asked to
write to Khayt for the price.

When a shop's transfer arrives, open the shop in the console (Shops, then its name; the filters find
the locked ones, those in their free days and those on a plan) and, under **Confirm a payment**,
choose the plan; for a flexible plan, how many points of sale and workshops the shop pays for (it
starts at what the shop has open, and fewer is refused); a month or a year; and type the bank's
reference. The console shows the price as you choose. The shop opens at once. The time paid for
follows on from what the shop already has (the rest of its free days or of its paid time), so paying
early loses nothing. A reference that Khayt's record already has, for this shop or another, is asked
about first: tick "It's another transfer" only when the bank really shows two. While a shop's paid
time runs, **Change the plan** moves it to another plan or
other numbers (an extra point of sale in the middle of a year, a move to a bigger plan): it applies
at once and the paid time keeps its end; what it costs is agreed with the shop and transferred
outside the app, so type its reference. **Add free days** gives a shop with no paid time running 1
to 30 more days. All three are kept in Khayt's record (Activity), with the plan, the price at that
moment and the dates.

While its paid time runs, a shop opens no more than its plan covers: opening a showroom or a
workshop, adding or bringing back a person, or setting up a workshop tablet beyond the plan's
numbers is refused, on the server, with what the plan covers, and Setup shows how much of it is
used and a way to change the plan. During the free days, and in Khayt's demo shop, nothing is
limited.

The console has no undo: a payment confirmed by mistake is taken back as the database's owner,
putting the shop's paid time back to empty, without a plan, if it was its first payment, or to the
date the payment before it ran to (both are in Khayt's record; a plan it changed is put back with
**Change the plan**), with a note on the shop saying why. The shop's id is in its address in the
console. On the server, from `/srv/khayt`:

```bash
docker compose run --rm tools sh -c 'psql "$DATABASE_OWNER_URL"'
```

```sql
-- A first payment. A renewal: UPDATE tenants SET paid_until = '<that date>' WHERE id = '<shop id>';
UPDATE tenants SET paid_until = NULL, pack_id = NULL, pack_points_of_sale = NULL, pack_workshops = NULL, pack_team = NULL, pack_tablets = NULL
 WHERE id = '<shop id>';
```

The owner sees how long is left at the top of every page during the free days, and in the last 7
days of a paid time. With emails on, a new account confirms its address (a code, or the button in
the email) before its free days' welcome page; with emails off, the welcome page comes straight
after sign-up.

### The guide's video

One film shows the whole platform (decisions 509 to 513). It is on YouTube; the app has only its link.

1. Put the video on YouTube, as **Public** or **Unlisted**: a private one plays for nobody. Leave "Allow embedding" on. If YouTube asks, it is **not** made for children.
2. In the console: Subscription, "The guide's video", paste the link its Share button gives, and save.
3. Open `/guide` on the site and press play.

It shows to everyone at once. To take it away, empty the field and save. The chapters' times in the app are this film's: a new film needs its own in `src/domain/guide.ts` before its link is typed.

### The visits

Khayt records the pages each browser opens and how long each stays on screen (decisions 232 to
244). The console's Visits section (`/admin/leads`) shows the visitors, where they came from, who
made an account and a shop, each browser's pages, and a CSV export. The nightly retention job
deletes each page 13 months after it was opened. The privacy notice tells visitors what is recorded
and lets each browser stop it; requests about this record come to the contact typed in the console
(Subscription), which the landing page shows.

## Backups

`pnpm backup [folder]` makes one new folder (default `backups/<time>/`) with the whole system: the
database with every shop (without the job queue, which a restore rebuilds), every stored file (logos,
signatures, design pictures) and `manifest.json`, which counts each table's rows and lists each
file's checksum. It holds every shop's personal data.

Until everything is in it, the folder's name ends with `.unfinished`; a backup that fails removes it,
and the next one removes what a server that went off left. A stored file that the backup before
already has is shared with it on the disk (a hard link) once its checksum is checked: copying a
backup's folder elsewhere copies the whole file. No backup is made when it would leave less than 2 GB
free. The one that is made is noted for the console and the outside monitor (decisions 371 and 372).

What it needs:

- `DATABASE_OWNER_URL` naming a role that reads every shop: a superuser, or a role with BYPASSRLS
  (row-level security is forced, so owning the tables isn't enough). It refuses to make a partial
  backup.
- PostgreSQL's `pg_dump` and `pg_restore` of the server's major version, no other: an older
  `pg_dump` refuses the server, and a newer `pg_restore` sends settings it doesn't know. On Debian
  and Ubuntu they are found in `/usr/lib/postgresql/<version>/bin` (package
  `postgresql-client-16`), elsewhere first in `PATH`; the commands stop and say so when the version
  differs. The tools image has them for PostgreSQL 16; for another server, build it with
  `--build-arg PG_MAJOR=17`.
- The storage settings in `.env` (`S3_*`), as the app has them.

### Every night

Run it after the night's jobs (the retention job runs at 03:47 Riyadh time), for example at 04:30
Riyadh time (01:30 UTC) from cron on a machine that reaches the database and the storage:

```cron
30 1 * * * cd /srv/khayt && pnpm -s backup /var/backups/khayt >> /var/log/khayt-backup.log 2>&1
```

With Docker: `docker compose run --rm -v ./backups:/app/backups tools pnpm backup` (the container
runs as uid 1000, which must be able to write to `./backups`). On the server, `deploy/setup-server.sh`
sets this up ("The server").

Then:

- Copy each new backup off the server, encrypted (for example with `age` or `gpg`, or into an
  encrypted bucket at another provider), readable only by the people who run Khayt. Nothing does this
  by itself yet: it needs an account elsewhere. Until then, what survives the server is Hostinger's own
  backup of the whole VPS (weekly, on by default; daily as an option), kept apart from it:
  [How to back up or restore a VPS server](https://www.hostinger.com/support/1583232-how-to-back-up-or-restore-a-vps-server/).
- Keep backups 30 days, as the privacy notice says (`RETENTION.backupDays`): what is deleted from
  Khayt must be gone from every backup by then. `pnpm backup` removes the older backups in its own
  folder; give copies kept elsewhere the same limit (a lifecycle rule on the bucket).
- A managed database's own snapshots or point-in-time recovery are worth having too; set them to
  keep 30 days or less.
- Check the log: a failed backup prints why and exits with an error.

### Restoring

A restore goes into a new, empty database, never over the one in use.

1. Stop the app and the worker.
2. Make a new database on a PostgreSQL server of the same major version or newer (with that
   version's client tools), with an owner role of the same name as before (`khayt`, unless you
   changed it: one policy names it). The app's role is shared by the whole server and is set up
   again by the restore.
3. Point `DATABASE_URL` and `DATABASE_OWNER_URL` at the new database (same users and passwords), and
   the `S3_*` settings at the bucket to fill (the same one, or a new one).
4. `pnpm restore <backup folder>`. It checks the backup's checksum, loads the database, compares
   every table's row count with the backup's, brings a backup made before an update up to this
   version of Khayt, gives the app's role its grants and limits again, puts every file back, and
   queues the messages still waiting to go. It refuses a database that already has tables.
5. Move the numbering past what the shops gave out after the backup (next section), then start the
   app and the worker, check `/api/health`, and open a shop's order with its design picture.

On the server, from `/srv/khayt`, with the name of the backup's folder in the third command (the
passwords come from `.env` by themselves):

```bash
docker compose stop app worker
docker compose run --rm tools sh -c 'psql "$DATABASE_OWNER_URL" -c "CREATE DATABASE khayt_restored"'
docker compose run --rm -v ./backups:/app/backups tools sh -c '
  export DATABASE_OWNER_URL="${DATABASE_OWNER_URL%/*}/khayt_restored" DATABASE_URL="${DATABASE_URL%/*}/khayt_restored"
  pnpm restore backups/2026-12-20T01-30-00-000Z'
```

Then move the numbering (next section), put `POSTGRES_DB=khayt_restored` in `.env` in place of its
line, and start everything on it: `docker compose up -d`. The old database stays beside it, under its
name, until it is dropped by hand. CI goes through these same steps for each change.

### If the whole server is lost

Restore Hostinger's backup of the VPS, if it is recent enough: it brings back everything as it was
that day. Otherwise, with a copy of a backup's folder and of `.env`:

1. Put Khayt on a new server ("Putting it on a new server") and point the domain's records at it.
2. In the new `/srv/khayt/.env`, put the old file's `AUTH_SECRET` in place of the new one, and its
   Google and Resend lines if it had them. Leave the new passwords as they are.
3. Copy the backup's folder into `/srv/khayt/backups`, give it to the tools
   (`chown -R 1000:1000 /srv/khayt/backups`), and restore it as above.

### What a restore doesn't bring back

Everything after the backup is missing: orders, payments, invoices, measurements and messages made
since. Shops must re-enter what they need, and two things need care before they start again.

**The numbering.** Order, invoice, credit note and design numbers would start again from the
backup's, and an invoice number must never be given twice. If the old database can still be read,
run this on it to get the statements to run on the restored one:

```sql
SELECT format('BEGIN; SELECT set_config(''app.tenant_id'', %1$L, true); '
           || 'INSERT INTO counters (tenant_id, name, value, updated_at) VALUES (%1$L, %2$L, %3$s, now()) '
           || 'ON CONFLICT (tenant_id, name) DO UPDATE SET value = greatest(counters.value, EXCLUDED.value), updated_at = now(); COMMIT;',
           tenant_id, name, value)
  FROM counters ORDER BY tenant_id, name;
```

If it can't, ask each shop for the last order and invoice numbers it gave out and write those
statements by hand: the shop's id, the counter (`'order'`, `'invoice'`, `'credit_note'` or
`'design'`) and the last number given out.

**Customers deleted since.** A customer deleted at their request after the backup is back in the
restored database, and must be deleted again (those the retention rule deleted go again on their own
that night). If the old database can still be read, this lists them, after the backup's `createdAt`
(in its `manifest.json`); give each shop's owner its list (the customer's page, Delete):

```sql
SELECT t.name_en AS shop, a.entity_id AS customer, a.at
  FROM audit_logs a JOIN tenants t ON t.id = a.tenant_id
 WHERE a.action = 'customer.deleted' AND a.after->>'reason' IS DISTINCT FROM 'retention'
   AND a.at > '2026-12-20T01:30:00Z'
 ORDER BY shop, a.at;
```

### The drill

Every three months, before anything big, and after upgrading PostgreSQL, check on the server that the
last backup can be restored:

```bash
bash /srv/khayt/deploy/check-backup.sh
```

It restores it into a database and a bucket of its own (`khayt_drill`, `khayt-drill`), never the ones
in use, says whether every row and file came back, and removes both. The tests and CI do the same for
each change (`tests/db/backup.db.test.ts`, the job "Server script").
