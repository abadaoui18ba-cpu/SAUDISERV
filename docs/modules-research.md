# Research for the business modules (24 December 2026)

What was looked up before drawing the prototype in `prototype-modules/`: ZATCA's integration phase, Saudi labour rules, the thobe trade, and what competing products offer.

**How far to trust it.** The research sessions could search the web but could not open pages (the session's network refused the sites), so every point comes from search-result extracts, not from a page read in full. Each point says where it came from. Before any of this becomes a rule in the product, read the official text it names. The prototype uses these figures as sample settings a shop can change, never as fixed facts.

Tags: **[official]** an extract of a government page · **[secondary]** a law firm, vendor or newspaper · **[anecdotal]** a shop page, classified ad, forum or single quote · **[recalled]** remembered from the standard, not re-checked.

## 1. ZATCA e-invoicing, integration phase

- **Wave 25**: VAT-taxable revenue above SAR 187,500 in any of 2022 to 2025; integrate by 1 February 2027; announced 24 July 2026. [official] https://zatca.gov.sa/en/MediaCenter/News/Pages/Wave25-E-invoicing.aspx · https://www.spa.gov.sa/N2640754
- Wave 24 was above SAR 375,000, due 30 June 2026. No wave 26 was found. Shops not registered for VAT issue no tax invoices and stay outside.
- **Connecting a device** [official manual extract + recalled]: the owner signs in to the Fatoora portal, chooses to onboard a new solution unit, and gets a one-time code per unit, valid 1 hour. The software makes a key pair and a certificate request, gets a compliance certificate, sends sample documents (for a unit that issues both kinds: tax invoice, credit note and debit note, each standard and simplified, six in all), then gets the production certificate. Renewal needs a new code. The certificate's validity period was not confirmed: show its own expiry date.
- **Certificate request fields** [recalled]: unit name; serial `1-solution|2-model|3-serial`; the 15-digit VAT number; branch name; organisation name; country SA; invoice types as four digits (1100 = both, 0100 = simplified only); branch address; business category.
- **Simplified invoices (to individuals)**: signed by the software, QR printed, handed to the customer at once, then reported within 24 hours. Offline: keep issuing, queue, send later. Answers: reported; reported with warnings (accepted, fix the cause); not reported with errors (correct and send again). Late reporting is warning BR-KSA-98. [official titles + recalled]
- **Standard invoices (to companies)**: cleared in real time before the buyer gets them; the document ZATCA returns, with its stamp and QR, is the legal invoice. Not cleared means it is not an invoice. [secondary + recalled]
- **Kept for every invoice** [recalled]: UUID, invoice number, counter value (one counter per unit, never reset), the previous invoice's hash, its own hash, the QR, and the XML (UBL 2.1). The QR carries 9 tags: seller, VAT number, time, total, VAT, XML hash, signature, public key, and for simplified invoices the authority's signature of that key.
- **Type codes** [recalled]: 388 invoice, 381 credit note, 383 debit note, 386 prepayment; subtype 01 standard, 02 simplified. A credit note names the original invoice and gives a reason (BR-KSA-56, BR-KSA-17).
- **Deposits**: VAT is due on a deposit when it is received [secondary]. The forum practice is a prepayment invoice (386) at the deposit, and at pickup an invoice for the whole garment with a prepayment line that deducts it. **Khayt today issues one invoice for the whole order when it is taken (decision 136), which also puts the VAT at the earliest point; whether phase 2 accepts that or wants the 386 route must be settled with a tax adviser before the integration is built.**
- **Common rejections** (numbers to check against the XML standard, section 13.3): seller VAT number not 15 digits starting and ending with 3 (BR-KSA-40); seller address incomplete, building number not 4 digits, postal code not 5 (BR-KSA-09/37/66); buyer name missing on a standard invoice (BR-KSA-42); Saudi buyer's address incomplete (BR-KSA-63); credit note without its original or reason; totals that don't add up to two decimals; a broken hash chain.
- **Forbidden in a solution** [official FAQ extract]: anonymous access, no session management, changing or deleting an issued invoice or the log, more than one invoice sequence, changing the system time, exporting the stamping key, resetting the counter.
- **Fines** [official titles + secondary]: a warning first, then SAR 1,000, 5,000, 10,000 and 40,000 for repeats. Secondary sources conflict (some say up to 50,000).
- **VAT return**: quarterly up to SAR 40M a year, due the last day of the month after the quarter [official]. A small shop fills box 1 (standard-rated sales), box 7 (standard-rated purchases) and reads the net VAT due [recalled]. Registration is mandatory above SAR 375,000 a year, voluntary from 187,500.

## 2. Labour rules a small shop meets

- **Hours**: 8 a day or 48 a week; 6 a day or 36 a week in Ramadan for Muslim workers, same pay; a break after 5 hours at most; Friday the paid rest day. Overtime: the hourly wage plus 50% of the basic wage; holiday and rest-day work is overtime. [official + secondary] https://www.hrsd.gov.sa/شروط-العمل-وظروفه
- **Since February 2025**: time off instead of overtime pay if the worker agrees; probation at most 180 days; notice 30 days from the worker, 60 from the employer. [official]
- **Piece work is in the law**: Article 90 (paid weekly in proportion when a job lasts over two weeks) and Article 96 (leave pay, end of service and compensation are worked out on the average of what the worker earned on actual working days in the last year). [official] https://hrsd.gov.sa/ar/knowledge-centre/articles/312
- **Wage Protection (Mudad)**: every private establishment, down to one worker; wages go to a bank account or salary card, never cash. The wage file: ID or iqama number, basic, housing, other earnings, deductions, net; a row is refused when net ≠ basic + housing + other − deductions. Basic must match the wage registered with GOSI. [official] https://www.hrsd.gov.sa/ministry-services/services/رفع-ملف-حماية-الأجور Deadlines and fines were not confirmed.
- **Deductions**: repaying an advance, at most 10% of the wage; all deductions, never more than half. [official] https://www.hrsd.gov.sa/knowledge-centre/articles/311
- **GOSI**: non-Saudis, 2% occupational hazards paid by the employer only. Saudis insured before July 2024: 9.75% from the worker and 11.75% from the employer. Saudis who joined later pay a pension share that steps up each July (10% each side from July 2026). [secondary; GOSI table garbled, verify]
- **Leave**: 21 days a year, 30 after five years; sick leave 30 days full pay, 60 at three quarters, 30 unpaid. Private-sector holidays: Eid al-Fitr 4 days, Eid al-Adha 4 days, National Day (23 September), Founding Day (22 February). [secondary]
- **End of service**: half a month's wage per year for the first five years, a month per year after; on resignation a third after 2 years, two thirds after 5, all after 10. [official + secondary]
- **Expatriate paperwork**: iqama SAR 650 a year, work permit SAR 100 a year, levy SAR 700 to 800 a month per expatriate [anecdotal]. Small establishments (9 workers or fewer, owner full-time) have 2 to 4 expatriates free of the levy, **an exemption reported to end on 21 January 2027** [official + secondary; renewal unknown]. Late iqama renewal: SAR 500, then 1,000. Contracts are documented on Qiwa's unified template. The municipality has its own conditions for tailoring shops (Balady licence). A health certificate for tailors was not confirmed.
- **Saudization**: no decision for men's tailoring was found.
- **Attendance products**: Jisr, ZenHR and Hadir offer check-in by phone inside a set zone; ZenHR uses the phone's own lock so it stores no fingerprint. Prices seen: about SAR 5 to 30 per employee a month [anecdotal].
- **Personal data law**: biometric data is sensitive and needs explicit consent. Whether location is still listed as sensitive is unclear after the 2023 amendment. Design answer: no stored fingerprints, location taken only at check-in, a notice the worker accepts, a PIN as the fallback.
- **Pay in the trade** [anecdotal]: tailors SAR 2,000 to 4,375 a month; SAR 12 to 30 a thobe to the tailor against a sewing charge of SAR 50 to 120; 1 to 2 thobes a day normally, 3 to 5 before Eid.

## 3. The thobe trade

- **The roll (طاقة)** is 25 yards, about 22.5 m, 58 inches wide (called عرضين), and makes about 7 adult thobes. Wholesalers also sell a carton of 10 rolls (for example 6 white and 4 سكري), and a cut thobe length of 3.5 m. One listing says 25 metres, so the roll's length is typed, never assumed. [anecdotal, several shops] https://kahraman.sa · https://alesayitextiles.com · https://altamimitex.net
- **Metres per thobe at 58 inches** [shop guides]: adult 3.5 m; 160 to 180 cm long, about 4 m; over 180 cm, 4.25 m; children 1.5 m (under 100 cm), 2 m (110 to 120), 2.5 m (125 to 130); boys 3 to 3.25 m.
- **Origins asked for by name**: ياباني first (mills تويوبو Toyobo and شيكيبو Shikibo; lines such as "7 أصفار", "نص واقف"), كوري as the cheaper near-substitute, صيني economy, إندونيسي in wholesale ads.
- **Roll prices seen** [anecdotal, undated]: Korean SAR 320 to 399, Japanese 452 to 499 and up to 1,420 in Jeddah; a carton of 10 Korean rolls 2,645. Winter English wool (Dormeuil) about SAR 609 a metre.
- **Other materials** (a trade supplier's categories, مردن): حشوات for the collar, cuff and placket; طقاطق (snaps); أزرار and كبكات; سحابات; خيوط in cones of 3,000 and 5,000 yards; خيوط تطريز; أكياس.
- **Counter words**: ياقة (سادة، قلاب، قلاب صيني); كم (سادة، كبك); جبزور (زرار باين، مخفي، سحاب); جيب (صدر، جوال، قلم); colours أبيض ناصع، سكري, and in winter كحلي، رصاصي، بني، زيتي. Styles: سعودي، كويتي، قطري، إماراتي، عماني.
- **Seasons**: the rush starts in Sha'ban; one founder says 70% of thobes are made in the three months around Ramadan [anecdotal]. Shops stop taking Eid orders anywhere from mid-Ramadan to 5 days before Eid: it is each shop's own date. Ramadan prices rise 20% to 45% in some reports. National dress is required in secondary schools, so August has a school season. Winter brings coloured and wool thobes, strongest in the central region. In 2027 winter and Ramadan fall together.
- **2027 dates** (astronomical, a day either way by the moon sighting): Ramadan from 8 February; Founding Day 22 February; Eid al-Fitr 9 or 10 March; Arafat and Eid al-Adha 15 and 16 May; school starts 22 August; National Day 23 September.
- **Prices** [anecdotal]: sewing only SAR 120 to 350; with cloth 150 to 650; bundles such as 3 thobes for 850 or "4 and 1 free" for 1,080. Lead time 5 to 7 working days, 10 in season; rush 24 to 48 hours.
- **The sector** [secondary, estimates conflict]: about 15,164 active commercial registrations for men's Arab tailoring at the end of 2025 (seen once, not confirmed); 10,000 municipal licences in 2019; a market of SAR 8 to 16 billion and 40 to 50 million thobes a year; 3 to 4 thobes a man.
- **Not confirmed**: credit terms with wholesalers, deposit customs, shop hours, how often embroidery is sent out.

## 4. Competing products

Read from search extracts of each vendor's page; a "?" means nothing was seen, not that the feature is missing.

| Product | Stock and purchasing | Accounting | HR | Marketing | Phase 2 said outright | Price seen |
|---|---|---|---|---|---|---|
| Tella (تله) | suppliers, stock count, fabric stock on the top plan | accounts, reports | ? | WhatsApp campaigns, online store | no | SAR 124 / 249 / 458 a month |
| Moein (معين) | stock, cost and profit per order | general ERP | ERP module | "customer communication" | no | not published |
| Thobio / Kabak | stock | "administrative and accounting" | ? | ? | ? | ? |
| Altarzy (الترزي) | stores, purchases | accounts, VAT reports | employees | ? | no | ? |
| Lotus Pro | fabric and materials | beside its ERP | commissions | ? | no | not published |
| Khayyat (خياط) | low-stock alerts, use per fabric | invoices | ? | SMS and WhatsApp at each stage | **yes** | SAR 149 a month |
| Yaqa (ياقة) | fabric stock | invoices | ? | an assistant that answers with the shop's figures | **yes**, all plans | ? |
| Mofaseel | fabric stock, ready goods | invoices, reports | ? | WhatsApp notices | no | SAR 65 / 160 a month |
| Thobk | cloth deducted when the order is made | invoices | roles | "ready" notice | no | SAR 499 / 999 a year |
| Daftra's tailoring page | fabric and materials | full accounting | general HR | ? | e-invoices | about SAR 99 to 199 a month |

**What none of them showed**: cloth tracked by the roll with metres per thobe and offcuts; purchasing as a flow (order, receipt, supplier balance, due dates); piece-rate pay fed from production into payroll; attendance by phone with a zone, iqama expiry, the wage-protection file, end of service; help with the VAT return or handing the books to an accountant; consent records and sending hours for marketing; marketing by season and by the customer's own history; cost and margin per thobe.

## 5. Around the shop

- **Accounting tools**: Qoyod's Excel import takes entries, customers, suppliers, products and stock counts but not sales or purchase invoices; its API is on the higher plan. Wafeq has an API where another system posts invoice data. So a handover file for the accountant is the safe first step. [secondary]
- **Payments**: electronic payments were 85% of individuals' retail payments in 2025, led by mada [official, SAMA]. Gateway fees seen: mada about 1%, credit cards 2.6% to 3% plus SAR 1 [secondary].
- **WhatsApp** (looked up again on 25 December 2026): third-party guides that copy Meta's card of 1 October 2026 give, for Saudi Arabia and before VAT, SAR 0.2159 a marketing message and SAR 0.0401 a utility, authentication or service message ([Bottletech](https://bottletech.net/resources/whatsapp-business-api-pricing-calculator), [Reflekt Lab](https://reflektlab.ai/blog/whatsapp-business-api-pricing/)). They report that since that date a utility message inside the 24-hour window is charged too, and replies are free only for the first 1,000 a month for each number ([Wati](https://www.wati.io/en/blog/whatsapp-service-message-pricing/), [SleekFlow](https://sleekflow.io/blog/whatsapp-business-price)); some markets' rates change on 1 January 2027. Providers' monthly fees: 360dialog from €49 a number, Taqnyat between SAR 600 and 980, sources differing ([Manifest](https://blog.getmanifest.ai/best-whatsapp-bsp-uae-saudi/), [Chatmitra](https://chatmitra.com/blog/best-whatsapp-api-provider-saudi-arabia/)) [secondary]. Meta's own pages could not be opened from here: read its card before announcing a price.
- **SMS rules (CST)**: advertising sender names end in "-AD"; no advertising between 22:00 and 08:00; a recipient can block advertisers and still get service messages [secondary].
- **Reach**: WhatsApp is used by over 94% of users; Snapchat reports 26 million monthly users in the Kingdom; Instagram about 22 million [secondary].
- **Personal data law and marketing**: consent before promotional messages and a simple opt-out in each one; fines up to SAR 5 million; SDAIA has ruled on marketing without consent, notably in retail. Draft amendments (consultation closed 5 November 2026) would require keeping proof of consent. [secondary]
