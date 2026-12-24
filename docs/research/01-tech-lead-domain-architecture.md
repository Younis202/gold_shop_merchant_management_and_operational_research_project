# Gold Shop System — Tech Lead Research: Domain, Architecture & Operational Research

**Character:** Very senior Design Tech Lead (principal engineer + product architect)
**Date:** 2026-12-23 (Africa/Cairo)
**Subject:** A real, sellable product for a single Egyptian gold-shop merchant (محل دهب / صاغة) who today records everything in a huge paper ledger (الدفتر), on a street of ~50 shops where reportedly only 1 has a system.
**Constitution inherited from Sindibad reference (as briefed):** never fabricate data, verify by doing, honest disclosure, one query layer, audit chain, RBAC, i18n RTL Arabic, bento design system. This report follows it: every external claim is cited, uncertainty is labelled, and anything not verified is marked **NEEDS CONFIRMATION**.

> **Honest disclosure up front:** The two cloned repos were not executed (execution-risk check). Sindibad facts below come from the parent brief, not from running it. The gold repo's only file was a Facebook recovery dump, not a design reference — so no design claims are derived from it. Prices/fees quoted from market sites on 2026-12-23 are *indicative, same-day, source-dependent* — two sources disagreed by hundreds of EGP/gram on the same day (see §1.3). Do not hard-code any of them.

---

## 0. Executive verdict (read this first)

1. **This is not a generic POS and not a generic ERP.** A gold shop's true inventory unit is **grams of fine gold**, not pieces and not EGP. Money is a *translation* of grams at today's price. Any system that stores only money (like a normal accounting program) will silently lie the moment the gram price moves. The core invention is a **dual ledger: grams ledger + money ledger, posted together, never edited, only reversed.**
2. **The paper ledger's real job** is not "recording sales" — it is answering three questions the owner trusts no one else with: *How many grams do I own right now, per karat? Who owes me grams/money (workshops, suppliers, customers)? Did today's drawer + vault reconcile to the gram?* Phase 1 must answer those three faster and more provably than the دفتر, or the merchant will keep the دفتر and abandon us.
3. **Recommended stack (Dec 2026):** Next.js 16.x (App Router, React 19) + TypeScript + Tailwind 4 + Base UI (continuity with Sindibad) as a **PWA**, PostgreSQL (17/18) + Prisma 7 as system of record, **local-first offline outbox in IndexedDB/SQLite-WASM on the counter device** with server-authoritative posting, deployed as one small VPS/container per tenant cluster (or managed Postgres) — **not** Tauri-first, **not** Electric/PowerSync in Phase 1. Rationale and tradeoffs in §5.
4. **Phase 1 sellable core is narrow:** daily price board, piece registry with printed tags, sale / scrap-buy (كسر) / exchange (تبديل) invoices with correct مصنعية+دمغة+VAT-on-making math, supplier/workshop gram accounts, customer أمانات/حجز, cash drawer + daily closing (إغلاق يومي) by weight and cash, owner phone dashboard, audit chain, backups/export. Everything else — ETA e-receipt automation, RFID, OR optimisation, e-commerce, full double-entry accounting — is Phase 2/3 or explicitly *not built*.
5. **Operational Research is valuable only after 60–90 days of clean gram data.** Ship the *instrumentation* in Phase 1 (every event timestamped, categorised, weighed), ship two honest OR rules early (gold-position hedge band + dead-stock راكد detector), and defer forecasting/pricing optimisation until data exists. Selling "AI forecasting" on day one to a paper-ledger shop would be exactly the AI slop the user forbade.
6. **Compliance is a moving target and a sales weapon if handled honestly:** VAT 14% applies to مصنعية only (not metal value) on agreed averages; ETA e-invoice (B2B) is broadly mandatory and e-receipt (B2C) has phased in by activity/region — gold/silver workshops were named in an early phase for Greater Cairo/Alexandria, and in July 2026 the sector was discussing activation. Whether *this* shop, in *its* governorate, is currently obligated must be confirmed with its accountant / ETA obligation lookup before we promise anything (§3).

---

## 1. Egyptian gold retail domain mechanics

### 1.1 Karats, purity, and the only conversion that matters

Legal hallmarked karats in Egypt include 24, 21, 18, and 14; a piece that does not match a legal karat is refused hallmarking until corrected. Purity marks: 24k ≈ 999.9‰, 21k = 875‰, 18k = 750‰, 14k ≈ 582.5‰ [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/). 21k is the most widespread in Egypt and is the karat of the جنيه الذهب; 18k is harder for daily wear but carries a higher مصنعية-to-metal ratio because making charge per gram can be similar while metal value per gram is ~1/7 lower [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/); [Dahab Misr](https://dahabmisr.com/).

Conversion is exact arithmetic, not estimation:

```
price(karat) = price(24k) × purity(karat)      purity: 21k=0.875, 18k=0.750, 14k≈0.583
fine_grams   = gross_net_grams × purity
equiv_21k_grams = fine_grams / 0.875 = net_grams × purity / 0.875
```

Source for the price conversion rule: [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/). **Design consequence:** store *both* native-karat grams (what is physically in the vault, per karat — never converted away) *and* derived fine/21k-equivalent grams (for position/hedging). GoldTag's pitch makes the same point: vault balance per karat at actual weight, "no conversion and no estimate" [GoldTag](https://goldtag-app.netlify.app/en/), while Goldfay reports each karat in grams *and* its 21k equivalent [Goldfay](https://www.goldfay.com/?lang=en). We need both views; they answer different questions.

**Which equivalent?** Egyptian suppliers/workshops commonly settle in 21k-equivalent grams (Goldfay: supplier/workshop balance "in grams (21K equivalent) and money" [Goldfay](https://www.goldfay.com/?lang=en)), while fine (24k) grams are the universal hedge unit. **NEEDS CONFIRMATION with the merchant:** does *his* street settle workshop accounts in 21k-equivalent or fine grams? The schema must support a per-counterparty settlement unit; defaulting wrong will make every balance look wrong to him.

### 1.2 مصنعية (making charge), دمغة, VAT — the invoice anatomy

A correct Egyptian gold invoice separates four lines: metal value, مصنعية, VAT, and دمغة (hallmark fee) [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs); [Dahab Chart](https://www.dahabchart.com/gold-invoice-and-hallmark-guide).

```
metal_value   = net_weight_g × sell_price_per_gram(karat, today)
making        = net_weight_g × making_charge_per_gram(piece)     [or fixed / % — see below]
vat           = 14% × making_tax_base                              [NOT 14% × total]
hallmark_fee  = net_weight_g × damgha_per_gram                     [if not already inside making]
total         = metal_value + making + vat + hallmark_fee − discount
```

- **مصنعية** is per-gram by default, set by each shop/factory by design complexity — detailed pieces cost more than a plain chain/bangle (غويشة), bars (سبائك) carry the lowest مصنعية [Gramaty](https://gramaty.app/calculator). It is *not* a unified official price; the gold division stated in Dec 2026 that each establishment sets its own and coordinating it would violate competition law [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/). Indicative Dec-2026 market ranges (source-dependent, do not hard-code): new 21k jewellery ~150–300 EGP/g, new 18k ~200–400 EGP/g, company جنيه ~120–170 EGP/g, used 21k ~30–80 EGP/g [NGM Egypt gold](https://gold.ngmisr.com/gold-21). Goldfay supports making charge per gram, fixed amount, or percentage [Goldfay](https://www.goldfay.com/?lang=en) — we must too, because some pieces (a ring with stones, a branded item) are not honestly priced per gram.
- **VAT 14% on مصنعية only**, never on metal value, per the protocol between the Federation of Chambers and the Tax Authority [Gramaty](https://gramaty.app/calculator); [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs). Crucial subtlety: tax is computed on **agreed average making charges**, not necessarily the shop's actual charge. For 1 Jul 2026–30 Jun 2027 the averages were raised ~10% to **64.41 EGP/g for 21k and ~96.64 EGP/g for 18k** (before tax), per Customs tariff circular 33/2026 as reported by Al-Mal [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs); corroborated by [Egypt Gold Price](https://egyptgoldprice.com/ar/blog/reading-egyptian-gold-receipt-vat-damgha/) and [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/). The trader pays it when hallmarking new pieces, before sale [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs). **Design consequence:** the system needs *two* VAT concepts — (a) VAT shown/charged on the customer invoice, (b) VAT settlement basis on averages at دمغة time — and a config table `tax_average_making_charge(karat, valid_from, valid_to, egp_per_gram)` that an accountant can update annually. Conflating them is how software creates tax exposure. **NEEDS ACCOUNTANT CONFIRMATION** for how this shop actually presents it.
- **دمغة** is a per-gram government fee for assay + hallmark stamp by مصلحة دمغ المصوغات والموازين (Ministry of Supply) [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs). **Uncertainty, honestly:** sources conflict — one cites ~1.60 EGP/g attributed to a former authority head (undated), another guide puts it at 8–11 EGP/g [Egypt Gold Price](https://egyptgoldprice.com/ar/blog/reading-egyptian-gold-receipt-vat-damgha/), and no official published fee table was found; the authority head said in Oct 2026 fees are set by law and laser hallmarking is still under study [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs). **Therefore: دمغة per gram is a shop-configurable parameter with effective dates, never a constant in code.**

### 1.3 Daily gram price, buy/sell spread, and why the price board is a controlled input

Every shop has two prices at the same moment: sell price (what the customer pays for metal, before مصنعية) and buy price (what the shop pays the citizen for كسر/used). On 3 Dec 2026 one Cairo update showed 21k buy 5,715 vs sell 5,765 EGP — a 50 EGP/g spread (57 for 24k, 400 for the جنيه) [Egy2Day](https://www.egy2day.com/%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d8%a7%d9%84%d9%85%d8%b3%d8%aa%d8%b9%d9%85%d9%84-%d9%83%d9%8a%d9%81-%d9%8a%d8%ad%d8%b3%d8%a8-%d8%b3%d8%b9%d8%b1%d9%87-%d8%a7%d9%84%d8%b9%d9%8a%d8%a7%d8%b1-%d8%b9%d9%86%d8%af-%d8%a7%d9%84%d8%a8%d9%8a%d8%b9/). Same-day sources on 23 Dec 2026 disagreed materially (21k sell quoted ~5,625–5,980 across sites) [Dahab Misr](https://dahabmisr.com/); [Arbah Bank](https://arbahbank.com/gold-price-egypt-2026-12-23/); [NGM](https://gold.ngmisr.com/) — which proves the point: **there is no single official retail gram price to scrape and trust.** Local price = global ounce (LBMA Gold Price, ICE Benchmark Administration, two daily auctions) converted at bank USD/EGP, plus a local market premium (علاوة) that widens in seasons [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/); [Iqraa24](https://www.iqraa24.com/106109/%d8%a3%d9%81%d8%b6%d9%84-%d9%88%d9%82%d8%aa-%d9%84%d8%b4%d8%b1%d8%a7%d8%a1-%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d9%81%d9%8a-%d9%85%d8%b5%d8%b1-2026-%d9%85%d9%88%d8%a7%d8%b3%d9%85-%d8%a7%d9%84%d8%b7%d9%84/).

**Design consequence:** the daily price board is a *merchant-controlled, permissioned, timestamped, audited* input (owner/manager sets sell+buy per karat, or enters 21k and derives others by purity with manual override per karat — exactly Goldfay's model [Goldfay docs](https://www.goldfay.com/docs.php?lang=en)). An external feed may *suggest*, never silently post. Every invoice snapshots the price used; revaluing history at today's price is a report, never a rewrite. Intraday price changes must be supported (multiple price-board versions per day), because a 6% intraday move was reported on 23 Dec 2026 by one source [NGM](https://gold.ngmisr.com/).

### 1.4 كسر / ذهب مستعمل (scrap & used), تبديل (exchange), فصوص (stones)

- **كسر** is not literally broken gold; it is any gold the shop will treat as raw material to melt/rework — broken pieces, outdated models, single earrings [EgyptRates](https://egyptrates.live/broken-gold-kasr-pricing/). It is bought by net weight × buy price of its karat, مصنعية is never refunded, and an additional deduction may apply for melting/refining/margin/karat risk [GoldUp2Date](https://goldup2date.com/guides/selling-scrap-gold/); [Eyarak](https://eyarak.org/scrap-gold-price-egypt). Indicative deduction bands from one guide: sealed bars/coins 1–3%, good hallmarked plain jewellery 3–6%, old/worn/unclear-hallmark 6–10% [GoldUp2Date](https://goldup2date.com/guides/selling-scrap-gold/) — **label: guide estimates, shop-specific; system must record deduction as explicit EGP/g or % with reason, never hide it in weight.**
- **مستعمل (used, resalable)** is distinct from كسر: a sound piece in a demanded model may be bought higher and re-displayed, sometimes with low مصنعية on resale (~30–80 EGP/g for 21k in one Dec-2026 table [NGM](https://gold.ngmisr.com/gold-21)). **Design consequence:** scrap-buy invoice needs a disposition per line: `melt (كسر)` vs `resale (مستعمل)` vs `repair-then-resale`. Melt goes to loose-metal balance; resale becomes a tagged piece. Mixing them destroys both inventory truth and margin analysis.
- **تبديل / استبدال (exchange):** old piece credited at buy price (often with smaller/no deduction, especially if bought from same shop with invoice), new piece charged at sell price + full new مصنعية; customer pays the difference [GoldUp2Date](https://goldup2date.com/guides/selling-scrap-gold/); [Eyarak](https://eyarak.org/scrap-gold-price-egypt). **Design consequence:** exchange is *one customer encounter, two linked documents* (scrap-buy + sale) with a net settlement — see the hand-to-hand constraint in §1.8. Never net the grams away invisibly; both legs post to the gram ledger.
- **فصوص / أحجار (stones):** stone weight is deducted from gross weight before metal calculation; stones have no melt value (real diamonds assessed separately); some shops estimate stone weight as a % — a dispute source [GoldUp2Date](https://goldup2date.com/guides/selling-scrap-gold/); [Egy2Day](https://www.egy2day.com/%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d8%a7%d9%84%d9%85%d8%b3%d8%aa%d8%b9%d9%85%d9%84-%d9%83%d9%8a%d9%81-%d9%8a%d8%ad%d8%b3%d8%a8-%d8%b3%d8%b9%d8%b1%d9%87-%d8%a7%d9%84%d8%b9%d9%8a%d8%a7%d8%b1-%d8%b9%d9%86%d8%af-%d8%a7%d9%84%d8%a8%d9%8a%d8%b9/). Solder (لحام), clasps, non-gold parts similarly reduce net. **Design consequence:** every piece/line stores `gross_mg, stone_mg, other_deduction_mg, net_mg` separately, plus stone description/count and whether stones were returned to customer. A single "weight" field is a fraud/dispute generator.

### 1.5 شبكة, سبائك, جنيهات — product families with different economics

- **شبكة (bridal set):** the wedding purchase — multiple pieces, budget-driven (e.g. "50,000 EGP buys ~8.62g of 21k before مصنعية/دمغة" at late-Nov-2026 prices [Youm7](https://www.youm7.com/Article/NewsPrint/7634096)). System needs: set/bundle grouping, budget-to-grams calculator at today's board, reservation against a wedding date, partial payment tracking (see حجز). This is a *sales workflow*, not just a category.
- **سبائك (bars, 24k):** investment product, lowest مصنعية per gram, مصنعية/g falls as bar weight rises, with cashback (كاش باك) on buyback by issuer; serial number + assay card matching and sealed packaging matter [GoldPrice.day](https://goldprice.day/articles/how-to-buy-gold-safely); [Akhbar El Gomhuria](https://akhbarelgomhuria.com/services/gold/). **Design consequence:** bars/coins are *serialised units* (issuer, serial, weight, cashback terms), not loose grams. Selling a bar without recording serial destroys buyback trust.
- **جنيه ذهب:** 8g of 21k (half 4g, quarter 2g); George جنيه 7.98g 22k exists as a distinct item [Dahab Misr](https://dahabmisr.com/); [Arbah Bank](https://arbahbank.com/gold-price-egypt-2026-12-23/). Company جنيهات carry مصنعية ~120–170 EGP/g indicative [NGM](https://gold.ngmisr.com/gold-21); old/baladi جنيهات trade closer to metal. **Design consequence:** coin type is master data with nominal weight/karat, actual weighed weight still recorded.

### 1.6 Workshops & suppliers (ورش وموردين) — accounts in grams

The merchant rarely buys finished pieces purely for cash. The classic cycle: merchant sends كسر/loose gold to a workshop (ورشة) or buys pieces from a supplier/factory, owing **grams** (metal) plus **money** (مصنعية), settling partly in grams (returning scrap), partly in cash, over time. Goldfay models exactly this: each supplier/workshop balance in grams (21k-equivalent) and money; received pieces post automatically; scrap sent for casting, making charges, treasury payments, and settling gold balances in money are separate movements [Goldfay](https://www.goldfay.com/?lang=en). FlowSense similarly treats karigar (workshop) accounts, advance metal issue, weight reconciliation on return, and wastage per job as first-class [FlowSense](https://www.flowsense.solutions/jewellery-erp-software).

Key sub-mechanics the system must capture:
- **Issue (صرف ذهب للورشة):** grams out, karat, purpose (تصنيع موديل X / صب / إصلاح), expected return weight, agreed مصنعية/g, due date.
- **Return (استلام):** pieces in (tagged), actual weight vs issued weight → **فاقد/هالك (wastage/loss)** explicit in mg and %, within agreed tolerance or charged.
- **Supplier purchase:** pieces in at agreed مصنعية/g; metal owed in grams until settled by scrap return or cash at an agreed price-fixing (تثبيت سعر) moment. *Price-fixing date is economically decisive* — owing 100g is not owing a fixed EGP amount until fixed.
- **NEEDS CONFIRMATION:** this merchant's actual workshop terms (tolerance %, مصنعية settlement, who bears دمغة). Do not assume.

### 1.7 أمانات, حجز/تقسيط, مرتجعات, إصلاحات

- **أمانات (deposits/custody):** customer gold held for repair or safekeeping must never enter shop stock. Goldfay: numbered barcoded receipt, due date, repair fee to treasury on return, per-customer held gold tracked separately [Goldfay](https://www.goldfay.com/?lang=en). **Invariant: custody grams are a liability register, excluded from owned position, included in vault physical count with a separate subtotal.**
- **حجز (reservation) / تقسيط (instalments):** piece reserved with deposit (عربون), balance later; price fixed or floating? grams fixed? **NEEDS CONFIRMATION** — shops differ, and gold-for-gold/deferred rules (below) constrain design. System must record: piece locked (unavailable for sale), deposit, agreed total or formula, expiry, forfeiture/extension policy as configured by owner.
- **مرتجعات (returns):** return of a sold piece — same piece/tag, condition check, مصنعية refund policy (often not refunded or partially), price basis (original invoice vs today). Must be a reversal document linked to original sale, never a delete.
- **إصلاحات (repairs):** intake weight/photo, work description, fee, promised date, weight out vs in (added gold charged by gram). Overlaps أمانات; one custody register with type flag.

### 1.8 The hand-to-hand constraint (يداً بيد) — a domain rule with schema consequences

Goldfay explicitly separates sales and scrap-purchase invoices, each paid on the spot, "compliant with the hand-to-hand rule for trading gold," with credit off by default [Goldfay](https://www.goldfay.com/?lang=en); its guide repeats: sale or scrap purchase, each alone, no gold-for-gold in one invoice [Goldfay docs](https://www.goldfay.com/docs.php?lang=en). This reflects the well-known fiqh/commercial rule against deferred gold-for-gold/money exchange. **We are not issuing a religious ruling** — but product-wise: default workflow = immediate settlement, separate documents for buy/sell legs, credit/instalment features behind owner-enabled flags with explicit warnings, and *never* a design that forces the merchant into a structure he considers impermissible. **NEEDS CONFIRMATION:** how this merchant handles حجز/تقسيط in practice.

### 1.9 Daily stocktake by weight (جرد يومي), theft/loss, seasons

- **جرد:** physical count = scan/weigh every tagged piece + loose metal per karat + custody, compared to book balance; variance in pieces and mg, approved with a security code (GoldTag model [GoldTag](https://goldtag-app.netlify.app/en/)). Barcode stocktake flags missing/extra/weight mismatch immediately [ERIONT](https://eriont.com/blog/barcode-system-for-jewellery-shops-2026/). Daily full جرد of hundreds of pieces by hand is exactly what the دفتر makes painful; tag-scanning makes it minutes.
- **Theft/loss/shrinkage:** tag-swap, weight shaving, unrecorded scrap buys, discount abuse, price-board manipulation. Controls are systemic: scale-captured weight (no typing), tag weight cross-check at sale, max-discount per salesperson + manager approval [Goldfay](https://www.goldfay.com/?lang=en), audit chain, CCTV timestamp overlay is an enterprise extra [GpsyPro](https://gpsypro.com/products/jewellery-management-software) — not Phase 1.
- **Seasons:** demand rises in summer wedding season, Eid al-Fitr/Eid al-Adha, Ramadan (saving/gifting), and New Year; it cools after major seasons; in Egypt the *local premium* widens in season more than the ounce moves [Iqraa24](https://www.iqraa24.com/106109/%d8%a3%d9%81%d8%b6%d9%84-%d9%88%d9%82%d8%aa-%d9%84%d8%b4%d8%b1%d8%a7%d8%a1-%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d9%81%d9%8a-%d9%85%d8%b5%d8%b1-2026-%d9%85%d9%88%d8%a7%d8%b3%d9%85-%d8%a7%d9%84%d8%b7%d9%84/); traders expected only a limited 10–12% Eid/wedding uplift in a weak market, with demand concentrated in bars/coins for saving [Masrawy](https://www.masrawy.com/news/news_economy/details/2026/5/11/2986485). **Honest label:** no published monthly Egyptian series quantifies seasonality precisely [Iqraa24](https://www.iqraa24.com/106109/%d8%a3%d9%81%d8%b6%d9%84-%d9%88%d9%82%d8%aa-%d9%84%d8%b4%d8%b1%d8%a7%d8%a1-%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d9%81%d9%8a-%d9%85%d8%b5%d8%b1-2026-%d9%85%d9%88%d8%a7%d8%b3%d9%85-%d8%a7%d9%84%d8%b7%d9%84/) — so seasonality must be learned from *this shop's* data (§6.5), with Hijri-calendar features (Ramadan/Eids move ~11 days/year), not hard-coded Gregorian months.

### 1.10 How the paper ledger (الدفتر) actually works — and its failure modes

*Reconstructed from the domain + competitor "instead of the notebook and calculator" positioning [GoldTag](https://goldtag-app.netlify.app/en/); must be validated by sitting with this merchant and photographing (with permission) his actual دفتر structure before building migration. Label: **fieldwork required**.*

Typical دفتر structure (hypothesis to verify):
1. **Daily page:** date, gram price(s), sales lines (piece description, weight, karat, مصنعية, total, paid/remaining), scrap buys, expenses, drawer total.
2. **Supplier/workshop pages:** one page per ورشة/مورد, grams in/out running balance, money balance, settlements.
3. **Customer pages:** حجز/باقي/أمانات/إصلاحات.
4. **Stock pages:** pieces by category/karat with weights; crossed out when sold.
5. **Owner's mental ledger:** the real position — he *knows* roughly his grams; the دفتر is backup and dispute evidence.

Failure modes (each maps to a product feature):
| Failure | Consequence | System answer |
|---|---|---|
| Arithmetic on calculator, copied by hand | Small errors compound; مصنعية/VAT/discount mistakes eat profit [GoldTag](https://goldtag-app.netlify.app/en/) | Computed invoices, no manual totals |
| Weight transcribed wrong (3.45 vs 3.54) | Gram leak invisible until جرد, then unexplainable | Scale capture + tag weight cross-check |
| No per-piece identity | Can't prove which piece sold/missing; جرد = re-weigh everything | Tag + barcode/QR per piece, photo |
| Balances only as running totals | One missed line corrupts every later balance; no audit trail | Append-only postings, balances derived |
| Grams and money mixed in one column | Position unknown when price moves; false "profit" | Dual ledger (§1.11) |
| Only owner can read it | Shop stops when owner absent; employee fraud undetectable | RBAC + owner phone view |
| Fire/theft/water | Business memory destroyed | Backups + export (§5.6) |
| No category/age data | راكد (dead stock) invisible; capital frozen in wrong models | Piece age + turnover analytics (§6) |
| Disputes (weight, stones, مصنعية) | He-said/she-said with customer/workshop | Printed invoice with all lines separated [Dahab Chart](https://www.dahabchart.com/gold-invoice-and-hallmark-guide) |

### 1.11 Dual accounting: grams ledger + money ledger, pure-gold conversion, hedging

This is the intellectual core. Every event posts **both** legs atomically:

```
Sale of 10.000g 21k piece, making 150 EGP/g, board sell 5,645 / buy 5,625 (illustrative)
  Grams ledger:  inventory_21k        −10.000g   (fine −8.750g)
  Money ledger:  cash/bank            +58,160 EGP approx (metal 56,450 + making 1,500 + VAT-on-making* + damgha − discount)
  Margin view:   making margin (real, price-independent)  vs  metal revaluation (price-dependent)
```
*VAT basis per §1.2 — shown simplified.

**Profit must be decomposed, always:**
- **مصنعية profit** = making charged − making paid to workshop − دمغة/VAT settlement − discounts. This is the shop's true operating edge.
- **Spread profit** = (sell board − buy board) captured on turnover.
- **Price-movement gain/loss** = owned fine grams × Δprice. This is *not* operating profit; it reverses. Goldfay's claim to "separate gold price profit from making profit" [Goldfay](https://www.goldfay.com/?lang=en) is exactly the right feature — and the دفتر cannot do it.

**Gold position (مركز الذهب):**
```
owned_fine_g   = Σ inventory net_g × purity  + loose_metal_fine_g
owed_fine_g    = Σ supplier/workshop gram balances (converted to fine)
custody_fine_g = أمانات (excluded from owned)
net_position_fine_g = owned − owed          ← the number that must be hedged/managed
cash_position_egp   = drawer + bank + wallets − money payables
```
**Hedging intuition:** if the shop sells 100g today for cash and does not replace the grams (buy كسر / order from workshop / buy bars), it is *short gold*: a price rise makes restocking dearer than the sale. If it holds excess grams bought with borrowed/needed cash, it is *long* and illiquid. The merchant already hedges intuitively by keeping his gram balance roughly constant — the system makes it explicit with a target band (§6.2). No derivatives, no speculation advice: physical replacement discipline.


---

## 2. Existing jewellery/gold ERP & POS products

### 2.1 Egypt/Arab-focused (the real competitors)

**Goldfay (جولدفاي)** — the benchmark to beat. Arabic/English, Egypt/Saudi/UAE, Windows offline app + online multi-branch edition + online store. Features: scale-connected weight capture with stability indicator, separate sale/scrap invoices (hand-to-hand), making charge per gram/fixed/% with tax on making or total by country, inventory by karat in grams + 21k equivalent, barcoded pieces + loose weight, scale-based stock counts, supplier/workshop gram+money accounts, أمانات with barcoded receipt, shift closing with cash count vs system, optional full accounting (chart of accounts, journals, trial balance), staff permissions + max discount + manager approval, 13 reports, Egypt e-receipt/e-invoice + Saudi ZATCA integration claims, 0.001g precision claim [Goldfay](https://www.goldfay.com/?lang=en); [Goldfay guide](https://www.goldfay.com/docs.php?lang=en); [Shrkty](https://www.shrkty.com/%D8%A8%D8%B1%D9%86%D8%A7%D9%85%D8%AC-%D8%A5%D8%AF%D8%A7%D8%B1%D8%A9-%D9%85%D8%AD%D9%84%D8%A7%D8%AA-%D8%A7%D9%84%D8%B0%D9%87%D8%A8-%D9%88%D8%A7%D9%84%D9%85%D8%AC%D9%88%D9%87%D8%B1%D8%A7%D8%AA?lang=en). Pricing signal: search snippet showed **1,000 EGP/month** [Goldfay](https://www.goldfay.com/?lang=en) — **label: snippet-level, verify current pricing/plans directly before using in any pitch.** 14-day free trial.

**GoldTag** — Arabic-market ERP pitch: tag with weight/karat printed so piece stays untouched in display, sold by barcode scan; vault per karat; customer/supplier money+gold balances with overdue flags; barcode stock counts with lot counting and security-code approval; printed invoice with weight/karat/making/discount/paid/remaining; 15-day trial with installation+training [GoldTag](https://goldtag-app.netlify.app/en/). Pricing not found in fetched snippet — **unknown, do not invent.**

### 2.2 Global / India-heavy jewellery ERP (feature ceiling, wrong fit)

- **FlowSense:** live-rate pricing, piece-level stone tracking, hallmark/HUID, karigar + bullion purchases, monthly schemes, old-gold exchange, GST/VAT, purity-segregated metal ledger, omnichannel (POS/wholesale/web/WhatsApp), margin by karat/category/designer/counter/salesperson [FlowSense](https://www.flowsense.solutions/jewellery-erp-software).
- **ZSolTech:** touch POS, component pricing with live karat rates, dual-axis stock (weight + piece/barcode), diamond 4C, manufacturing issue/recovery/wastage, multi-branch sync, daily karat master with rate history, gold-savings schemes [ZSolTech](https://www.zsoltech.com/features).
- **GpsyPro / InventoryPlus / CognicSys (RFID tier):** 0.001g RS-232/USB scale sync, UHF RFID tray audits (50+ pieces in ~2s claimed), rat-tail/dumbbell tags, anti-tag-swap weight cross-check, karigar ledgers [GpsyPro](https://gpsypro.com/products/jewellery-management-software); [InventoryPlus](https://inventoryplus.in/jewelry-rfid-software/); [CognicSys](https://cognicsys.com/services/jewellery-inventory-management-software/). **Label: vendor claims, India/HUID/GST-centric.**

### 2.3 Gaps for a small Egyptian shop (where we win)

1. **Onboarding from paper:** competitors assume pieces already tagged/weighed. Nobody sells a *دفتر migration service* (opening balances by weight, piece-by-piece tagging day, parallel-run week). For a street where 49/50 have no system, migration *is* the product.
2. **Trust/owner-absence:** phone-first owner view in plain Arabic ("grams owned, drawer, who owes what, today's making profit") vs ERP dashboards built for accountants.
3. **Offline + power reality:** Windows-offline (Goldfay) solves counter offline but not owner-remote; pure cloud fails when internet/power cuts. Hybrid local-first counter + cloud owner view is the gap (§5).
4. **OR/decision layer:** competitors report history; none (in fetched material) gives hedge-band alerts, راكد capital-freeze costing, or مصنعية pricing experiments. That's our differentiation — *after* core trust.
5. **Honest compliance:** e-invoicing claims are marketing bullets; a guided, accountant-verified ETA setup with clear obligation status is sellable trust.
6. **Price sensitivity:** at ~1,000 EGP/month competitor anchor, a single shop needs visible daily value (one prevented gram error ≈ thousands of EGP at ~5,600 EGP/g 21k). Sell error-prevention + جرد time, not "digital transformation."

---

## 3. Egypt compliance — verify, don't promise

> This section is research, not legal/tax advice. Every item marked ⚖️ needs the shop's accountant/lawyer confirmation before customer-facing claims.

### 3.1 مصلحة دمغ المصوغات والموازين (Hallmark & Weights Authority)
- Traders/factories/shops/importers were urged in Nov 2026 to complete registration with the Authority; documents: tax card copy, commercial register copy, owner national ID, responsible manager ID; registration fee reported as 70 EGP; branches include Cairo, Hurghada, Qena, Tanta, Beni Suef, Obour, Alexandria [Youm7](https://www.youm7.com/Article/NewsPrint/7613457).
- Authority assays and hallmarks pieces; non-conforming karat pieces are refused [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/). Laser hallmarking still under study, no final decision/timetable as of Oct 2026 reporting [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs).
- **Product implication:** store shop registration data, hallmark status per piece (`مدموغة / غير مدموغة / قيد الدمغ`), and دمغة fee parameter (§1.2). ⚖️ Confirm current registration obligation/deadline for this shop's governorate.

### 3.2 VAT treatment
- 14% on مصنعية only, on agreed averages (64.41 EGP/g 21k, 96.64 EGP/g 18k for Jul 2026–Jun 2027), paid by trader at hallmarking [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs); [Gramaty](https://gramaty.app/calculator).
- ⚖️ Confirm: invoice presentation (VAT line on actual vs average), treatment of used/كسر resale, bars/coins, repair fees, and whether shop is VAT-registered. Config-driven tax engine, effective-dated.

### 3.3 ETA e-invoicing (B2B) & e-receipt (B2C)
- Two systems on ETA platform: e-invoice for B2B/B2G (UUID + digital signature), e-receipt for B2C/POS (QR, sent immediately or within 24h) [Nexus/Skyline guide](https://nexus.alskyline.com/ar/guides/egypt-e-invoice-and-e-receipt-mandate); [MB Alfa guide](https://www.mbalfa.com/ar/blog/egypt-eta-e-receipt-guide).
- E-receipt obligation phases by activity/region under Ministerial Decree 230/2022 as amended; **gold & silver jewellery (المشغولات الذهبية والفضية) was in Phase 4 for Greater Cairo & Alexandria from 15 Jul 2023** per MB Alfa's phase table [MB Alfa](https://www.mbalfa.com/ar/blog/egypt-eta-e-receipt-guide). DataValue's guide stresses obligation is by named taxpayer lists per decree and warns against viral misreadings of Decree 281/2025 (it did *not* itself lower a threshold) [DataValue](https://datavalue.solutions/ar/%D9%81%D8%a7%d8%aa%d9%88%d8%b1%d8%a9-%d8%a5%d9%8a%d8%b5%d8%a7%d9%84-%d8%a5%d9%84%d9%83%d8%aa%d8%b1%d9%88%d9%86%d9%8a-%d9%85%d8%b5%d8%b1-2026/). Nexus claims a VAT-registration threshold cut to 250,000 EGP from 1 Jan 2026 [Nexus](https://nexus.alskyline.com/ar/guides/egypt-e-invoice-and-e-receipt-mandate) — **conflicting secondary sources; ⚖️ verify against ETA official obligation lookup + accountant. Do not quote either in a pitch as settled.**
- Sector activation was still being discussed in July 2026 between the gold division and Tax Authority, with no confirmed mandatory e-receipt date found for all gold shops as of Oct 2026 [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs); another guide notes a Tax Authority statement that all taxpayers are obligated to e-invoicing and a July 2026 plan to generalise e-invoice/e-receipt in the sector, completion unconfirmed [Dahab Al Youm](https://dahabalyoum.com/guides/gold-purchase-invoice/).
- **Product implication:** Phase 1 = invoice data model ETA-ready (tax registration number, item codes, VAT breakdown, QR payload placeholder, immutable document UUIDs). Phase 2 = ETA integration (signing token/seal, submission queue with retry, rejection handling) *only after* obligation + credentials confirmed. Selling "ETA compliant" before integration testing against ETA sandbox would be fabrication.

### 3.4 Invoice content (consumer trust + dispute proof)
Shop name/address/tax or register number, date, piece description + condition (new/used), weight, karat, gram price, مصنعية/g + total, VAT on making separately, دمغة, total, stamp [Dahab Chart](https://www.dahabchart.com/gold-invoice-and-hallmark-guide); [GoldPrice.day](https://goldprice.day/articles/how-to-buy-gold-safely). Absence of invoice doesn't legally bar resale but makes verification harder, per a Supply Ministry advisor [Dahab Al Youm](https://dahabalyoum.com/guides/gold-purchase-invoice/) — another reason scrap-buy must record seller ID + piece photo + hallmark state (anti-stolen-goods hygiene; ⚖️ confirm any police/authority reporting duty for scrap purchases).

---

## 4. Hardware reality

| Device | Phase | Integration | Notes |
|---|---|---|---|
| Precision scale 0.001g (RS-232/USB) | 1 (manual entry fallback) | Web Serial (Chrome/Edge desktop) | Goldfay/GpsyPro/InventoryPlus all centre scale capture [Goldfay](https://www.goldfay.com/?lang=en); [GpsyPro](https://gpsypro.com/products/jewellery-management-software). Stability lock, gross/stone/net. |
| Tag/label printer (rat-tail/dumbbell) | 1 | ESC/POS or vendor driver via print bridge | QR preferred over 1D: encodes tag+HUID-equivalent+karat+weight+design [ERIONT](https://eriont.com/blog/barcode-system-for-jewellery-shops-2026/). Thermal tag printers e.g. Zebra/TSC/Honeywell class [ERIONT](https://eriont.com/blog/barcode-system-for-jewellery-shops-2026/) — Egypt pricing **NEEDS local quotes**. |
| Barcode/QR scanner (USB HID) | 1 | Keyboard-wedge, zero integration | Phone camera as backup scanner (Goldfay does this [Goldfay docs](https://www.goldfay.com/docs.php?lang=en)). |
| Thermal receipt 80mm | 1 | ESC/POS bytes via Web Serial/WebUSB or OS print | Arabic shaping on cheap thermals is the classic trap — render receipt as raster image or use printer with Arabic codepage; test on actual unit. |
| Cash drawer | 1 | ESC/POS drawer-kick via receipt printer | Drawer opens only on posted cash transaction + audit event. |
| A4 invoice printer | 1 (existing) | Browser print CSS | For شبكة/سبائك formal invoices. |
| RFID UHF tray/handheld | 3 | Vendor SDK bridge | Tray audit in seconds claimed [InventoryPlus](https://inventoryplus.in/jewelry-rfid-software/); tag cost per piece + reader cost unjustified for one small shop until piece count >~1,000 and جرد pain proven. Barcode first. |
| XRF analyser | — | — | Large shops use XRF/ultrasound [GoldPrice.day](https://goldprice.day/articles/how-to-buy-gold-safely); not our software scope, record assay result manually. |

**Browser hardware limits (hard facts):** Web Serial/WebUSB are Chromium-only (Chrome/Edge desktop; no Firefox/Safari), require HTTPS + user gesture; WebUSB on Windows may need driver swap breaking other printing, Web Serial keeps OS driver for USB-serial devices [ProxyNodes](https://www.proxynodes.com/guides/webusb-web-serial-receipt-printing); Web Serial in Chrome/Edge 89+ [PortFlow](https://dev.to/hamdyelbatal122/portflow-bridging-laravel-with-the-physical-world-serial-hardware-iot-sensors-thermal-printers-46f8). **Consequence:** counter terminal = Chrome/Edge on Windows mini-PC (what shops already have), owner phone = PWA without hardware. If Safari/iPad counter is ever required, need a local print/scale bridge agent — Phase 2 option, not Phase 1 promise.

**Offline-first needs:** internet cuts, power cuts, router failure must not stop selling or lose a posted invoice. Requirements: counter app fully usable offline for sale/scrap/exchange/custody with local price board snapshot; every document gets client-generated UUID + local sequence; sync queue with server idempotency; conflict rule = server accepts append-only documents, rejects only true conflicts (same piece sold twice → second sale blocked locally by piece state, flagged on sync if raced across devices). UPS for counter PC + scale is an ops recommendation, not software.

**Phone-first owner:** owner checks position/drawer/approvals from phone; approvals (discount over limit, جرد variance, price board change) as push/WhatsApp-deep-link notifications. WhatsApp is the merchant's real OS — invoice copy to customer via WhatsApp share is Phase 1 (manual share), automated WhatsApp Business API is Phase 2 (cost/approval).

---

## 5. Architecture decision — December 2026

### 5.1 Verified version landscape (labelled by source quality)
- **Next.js 16** shipped 21 Oct 2025, Active LTS, React 19.2 features, Node 20.9+, Turbopack default, `proxy.ts` replaces middleware; 16.3 Aug 2026, 16.5 Dec 2026 per secondary tracking checked against nextjs.org/npm [Shakewell versions](https://shakewell.agency/blog/nextjs-versions-support-policy/); [Shakewell upgrade](https://shakewell.agency/blog/nextjs-16-upgrade-guide/). Sindibad already on Next 16.3.5/React 19.2 (parent brief) — continuity is real.
- **Prisma 7 + Postgres** is a current mainstream pairing (Prisma 7.9–7.10 with pg adapter in late-2026 starters [Achromatic](https://www.achromatic.dev/changelog/august-2026-nextjs-typescript-upgrade); [Selfhost Recipes](https://selfhostrecipes.com/full-stacks/t3-stack-prisma)). **PostgreSQL 18** exists in 2026 stacks [racing-game research](https://github.com/nikzz3/racing-game/blob/HEAD/docs/research/best-tech-stack-2026.md) — pin exact minors at scaffold time from official release pages, don't trust this report's numbers blindly.
- **Electric** = read-path sync only (Postgres logical replication → shapes over HTTP); writes go through your API, you build reconciliation [TechnologySage](https://www.technologysage.com/electricsql-vs-powersync-vs-replicache/); [Kanopy Labs](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first). Also reported: Electric joined Databricks, hosted cloud winding down [Kanopy Labs](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first) — vendor-risk flag.
- **PowerSync** = bidirectional, SQLite on device, upload queue to your API, sync rules/streams per user [TechnologySage](https://www.technologysage.com/electricsql-vs-powersync-vs-replicache/); server moved Apache 2.0 / self-hostable per Kanopy [Kanopy Labs](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first).
- **Tauri 2.0** stable 2 Oct 2024, web frontend + Rust core, OS WebView, desktop+mobile, SQL plugin via sqlx [Tauri](https://tauri.app/blog/tauri-20/); 2.x line continued through 2026 (2.12 Sep 2026 per secondary [cloudparts](https://cloudparts.dev/technologies/tauri/)).

### 5.2 Options compared

| Criterion | A. Next.js PWA + Postgres + offline outbox ★ | B. PowerSync local-first | C. Tauri desktop + SQLite (+sync later) | D. Electric read-sync |
|---|---|---|---|---|
| Counter offline sale | Yes, via outbox + local cache | Yes, native | Yes, native | Partial (writes DIY) |
| Owner phone remote | Yes, same app | Yes | No (separate app) | Yes |
| Multi-branch/tenant | Postgres row tenancy, proven | Yes, sync rules complexity | Hard | Yes |
| Hardware (scale/printer) | Web Serial Chrome/Edge | Web Serial if web; native if RN | Native serial, best | Web Serial |
| Team velocity (Sindibad skills) | Highest — same stack | New sync paradigm | Rust + packaging/signing/updater | New paradigm |
| Ops cost small shop | 1 VPS/container + managed PG | + PowerSync service | Installer support per shop PC | + Electric service |
| Risk | Outbox conflict logic is ours to test | Vendor/service dependency | Distribution, updates, no remote owner | Read-only writes gap, vendor shift |
| Time to sellable Phase 1 | Fastest | Medium | Medium-slow | Slow |

### 5.3 Recommendation: Option A, with PowerSync as a Phase-3 escape hatch

**Stack:** Next.js 16.x App Router + React 19 + TypeScript (strict) + Tailwind 4 + Base UI + RTL Arabic-first i18n; PostgreSQL 17/18 + Prisma 7 (driver adapter); Zod-validated server actions / route handlers as the *one query/mutation layer* (Sindibad constitution); PWA (installable, service worker, IndexedDB outbox + read cache for price board, pieces, balances); object storage for piece photos (S3-compatible); background jobs for ETA submission, backups, notifications.

**Why not "modernest" maximalism:** the user asked for modernest tech *in service of value*. A sync engine or Rust shell that delays the first reconciled جرد by months is slop with better branding. Option A is modern where it matters (React 19, Next 16, Postgres, typed end-to-end, local-first outbox) and boring where money/grams demand boredom (append-only ledger, integer arithmetic, server-authoritative posting).

**Deployment/cost shape (estimates, verify at purchase):** single small VPS or container platform + managed Postgres with PITR backups; per-shop marginal cost dominated by support/onboarding, not compute, until hundreds of tenants. Multi-tenancy: shared DB, `tenant_id` on every row + Postgres RLS as defence-in-depth, branch as sub-scope. **Never** one DB per shop in Phase 1 (migration/backup hell), never shared tables without tenant scoping tests.

### 5.4 Layered architecture

```mermaid
flowchart TB
  subgraph Clients
    Counter["Counter PWA (Chrome/Edge Windows)\nscale + tag printer + scanner + drawer"]
    Owner["Owner phone PWA\nposition / drawer / approvals"]
    Cust["Customer receipt\nprint / WhatsApp share / QR"]
  end
  subgraph Edge["Local-first layer (counter device)"]
    Cache["IndexedDB read cache\nprice board, pieces, balances"]
    Outbox["Append-only outbox\nUUID docs, idempotency keys"]
    HW["Hardware adapters\nWeb Serial scale/printer, HID scanner"]
  end
  subgraph Server["Next.js 16 server (one mutation/query layer)"]
    Auth["Auth + RBAC + branch scope"]
    Domain["Domain services\nPricing · Invoicing · GramLedger · MoneyLedger\nCustody · Workshops · Stocktake · Closing"]
    Audit["Audit chain (hash-linked events)"]
    Jobs["Jobs: ETA queue · backups · notifications · OR snapshots"]
  end
  subgraph Data
    PG[("PostgreSQL\nappend-only postings + derived balances")]
    Obj[("Object storage\npiece / custody / ID photos")]
  end
  Counter --> Cache --> Outbox --> Domain
  Counter --> HW
  Owner --> Auth --> Domain
  Domain --> PG
  Domain --> Audit --> PG
  Domain --> Obj
  Jobs --> PG
  Domain --> Cust
```

**Layer rules:** UI never computes money/grams (renders server/domain results; offline UI uses the *same* shared TypeScript domain package for provisional totals, server recomputes authoritatively on sync and flags any delta); domain services are pure functions over integer mg/piasters; persistence only via Prisma repositories; every mutation = one transaction posting gram+money+audit together or none.

### 5.5 Domain model & invariants

**Entities:** Tenant, Branch, User, Role, PriceBoard(versioned), Karat, Category, Piece(tag, photo, gross/stone/net mg, karat, category, supplier, making charge basis, hallmark status, state), LooseMetalBalance(derived), Customer, Supplier, Workshop, CounterpartyGramAccount, Invoice(sale/scrap/exchange-leg/return), InvoiceLine, Payment(cash/card/transfer/wallet, drawer), CustodyItem(أمانة/إصلاح), Reservation(حجز), WorkshopJob(issue/return/wastage), StocktakeSession/Count, DailyClosing, Expense, GramPosting, MoneyPosting, AuditEvent, TaxConfig(effective-dated), DocumentSequence.

**Invariants (enforced in DB + domain tests, not UI):**
1. **Weight = integer milligrams (mg). Money = integer piasters (قرش). Never float.** Display rounds; storage never does. 0.001g precision aligns with competitor/hardware claims [Goldfay](https://www.goldfay.com/?lang=en); [GpsyPro](https://gpsypro.com/products/jewellery-management-software).
2. Karat purity as rational (875/1000, 750/1000, 9999/10000, 583/1000 approx for 14k — store exact ‰ per karat master).
3. Piece state machine: `in_stock → reserved → sold | in_custody | at_workshop | melted | returned_to_stock`; sold piece cannot be sold again; custody piece is not owned stock.
4. Every invoice line snapshots: board version, sell/buy price, weight breakdown, making basis, VAT basis, دمغة — history never reprices.
5. Gram postings sum to zero per transfer (inventory ↔ workshop ↔ customer ↔ melt); money postings balance per document.
6. No update/delete on posted documents; corrections = reversal + new document, both audited.
7. Discount above role limit requires manager approval event; price-board change requires owner/manager; جرد variance approval requires security code/PIN (cf. GoldTag [GoldTag](https://goldtag-app.netlify.app/en/)).
8. Offline documents carry client UUID + device sequence; server deduplicates by UUID (idempotent sync); piece double-sale race → second document quarantined for owner resolution, never silently accepted.

**Auth/RBAC:** Owner (all, price board, approvals, exports), Manager (board, approvals, closing), Sales (sell/reserve, capped discount), Cashier (payments, drawer, closing count), Viewer/Accountant (read + tax exports). PIN-fast-switch on shared counter terminal + full password for owner phone; session/device registry; every action attributed — the دفتر's anonymity is a feature we remove carefully (explain to staff as protection, not surveillance).

### 5.6 Backups, audit, security
Nightly automated DB backup + PITR where managed Postgres allows; weekly tenant export (Excel/PDF + raw JSON) the owner can keep — data portability as trust feature; restore drill tested, not assumed. Audit chain: hash-linked append-only events (actor, device, before/after, document UUID) per Sindibad constitution. Photos/IDs encrypted at rest, access-logged (scrap seller IDs are sensitive PII — minimise retention, ⚖️ confirm legal need).

---

## 6. Operational Research modules (formulas, inputs, decisions, failure modes)

> Principle: OR advises, owner decides. Every module shows inputs + formula + "when this misleads" in-product (ⓘ plain Arabic). No black-box scores.

### 6.1 Inventory by karat/category — reorder point + safety stock (adapted)
Inputs: daily gram sales by category×karat (μ, σ), workshop lead time L days, service level z.
```
ROP_g = μ·L + z·σ·√L        SafetyStock_g = z·σ·√L
OrderUpTo_g = ROP_g + μ·review_period
```
Standard (s,Q)/ROP form [Wikantik inventory theory](https://blog.wikantik.com/dothemath/entry/inventory-theory-eoq-newsvendor-safety-stock-pooling-visually). **Decision:** when to issue كسر to workshop / order models. **Misleads:** when demand is wedding-lumpy (σ inflated), price spikes freeze demand, or category taxonomy is messy. Show ROP in grams *and* EGP at today's board.

### 6.2 Gold-position hedging rule (the flagship OR rule)
```
net_fine_g = owned_fine_g − owed_fine_g
target_band = [T_low, T_high] fine grams (owner-set, e.g. ±5% of typical stock)
if net_fine_g < T_low:  alert "short X g — replace via كسر buy / workshop return / bars before price moves"
replacement_gap_egp = (T_target − net_fine_g) × board_buy_price_24k
daily_position_pnl = net_fine_g × Δboard_price   (labelled revaluation, not profit)
```
**Decision:** same-day replacement discipline; cash-vs-gold allocation. **Misleads:** if owed grams will be settled in cash at fixed price (then they're money, not grams — model settlement type per balance), or custody mistakenly included (invariant prevents).

### 6.3 Making-charge pricing optimisation (experiment, not auto-pricing)
Inputs: per category, مصنعية/g charged, discount given, sell-through days, conversion (quotes vs sales if logged).
```
making_margin_g = charged_making_g − workshop_making_g − damgha_g − vat_settlement_g
elasticity_estimate = Δln(units sold) / Δln(effective making)   [only with enough variation]
```
**Decision:** raise/lower مصنعية by category, discount guardrails. **Misleads:** confounded by season/price level/model mix; small samples. Ship as A/B-style report ("categories where discount >X didn't shorten days-to-sell"), never auto-change prices.

### 6.4 Assortment / ABC by gram-turnover
```
turnover_g = grams sold (12m) / avg grams stocked
gmroi_proxy = making_margin_egp (12m) / avg inventory value at buy board
ABC by cumulative making-margin share (A≈70%, B≈20%, C≈10% — owner-tunable)
```
**Decision:** which models to reorder, melt, or discount. **Misleads:** new categories penalised; شبكة sets distort piece counts — use grams + margin, not units alone.

### 6.5 Seasonality forecasting (Hijri-aware)
Inputs: ≥12 months daily sales grams/margin; features: Ramadan, Eid al-Fitr/Adha windows, summer wedding months, board price level/change, day-of-week.
```
forecast_g(t) = base × seasonal_index(event window) × price_effect
seasonal_index = mean sales in window / overall mean   [shrunk toward 1 with little data]
```
**Decision:** pre-season workshop orders, cash reserve. **Misleads:** first year (no history — show "insufficient data", use street-level priors only if merchant validates), price shocks dominate season [Iqraa24](https://www.iqraa24.com/106109/%d8%a3%d9%81%d8%b6%d9%84-%d9%88%d9%82%d8%aa-%d9%84%d8%b4%d8%b1%d8%a7%d8%a1-%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d9%81%d9%8a-%d9%85%d8%b5%d8%b1-2026-%d9%85%d9%88%d8%a7%d8%b3%d9%85-%d8%a7%d9%84%d8%b7%d9%84/).

### 6.6 Break-even (نقطة التعادل)
```
fixed_monthly = rent + salaries + utilities + system + other
contribution_g = avg making margin/g + avg spread captured/g
break_even_grams_month = fixed_monthly / contribution_g
break_even_grams_day = break_even_grams_month / open_days
```
**Decision:** daily target on owner dashboard ("today: 42g sold, break-even 35g"). **Misleads:** if owner salary/drawings excluded, or revaluation counted as contribution (never).

### 6.7 Dead-stock (راكد) detection + capital freeze costing
```
age_days = today − piece intake date;  last_movement_days likewise
frozen_egp = net_g × board_buy(karat) + sunk making
opportunity_cost_month ≈ frozen_egp × owner_cost_of_capital_monthly (owner-set %)
flag if age > category median days-to-sell × k (k owner-set, default 2) and no reservation
```
**Decision:** discount مصنعية, melt to كسر, return to supplier if terms allow, re-display. Competitors flag slow movers [Goldfay](https://www.goldfay.com/?lang=en); [InventoryPlus](https://inventoryplus.in/jewelry-rfid-software/) — we add the EGP/month freeze cost that makes it actionable. **Misleads:** high-value شبكة pieces legitimately wait for wedding season; exempt by category/season.

### 6.8 Workshop reorder / EOQ adapted to gold volatility
Classic EOQ `Q* = √(2·D·S/H)` [Wikantik](https://blog.wikantik.com/dothemath/entry/inventory-theory-eoq-newsvendor-safety-stock-pooling-visually) breaks for gold: holding cost H is dominated by price volatility + capital, not warehousing; ordering cost S is workshop trip + مصنعية terms. Adapted:
```
H_g_year = board_price_g × cost_of_capital + insurance/security allocation
Q*_g = √(2 · D_g_year · S_order / H_g_year)   capped by hedge band (§6.2) and vault/insurance limit
Newsvendor for seasonal models: F(Q*) = cu/(cu+co),
  cu = making margin/g lost if stocked out,  co = freeze+melt loss/g if leftover
```
Critical-fractile form [Newsvendor](https://mghnasiri.github.io/MathematicalModeling/applications/newsvendor-problem.html); [MetricGate](https://metricgate.com/docs/newsvendor-critical-fractile/). Note gold's salvage value v is high (melt ≈ metal value), so co is small and optimal Q* is higher than fashion retail — *but* capital freeze is the real co. **Misleads:** treating EOQ output as precise; present as range with sensitivity to cost-of-capital.

### 6.9 Cash-vs-gold allocation
```
liquidity_days = cash_position / avg daily fixed+payables outflow
gold_share = owned_gold_value_buy_board / (owned_gold_value + cash + receivables)
alert if liquidity_days < owner_min OR gold_share outside owner band
```
**Decision:** convert كسر to cash vs hold; timing supplier cash settlements. **Misleads:** receivables quality, حجز deposits are liabilities not free cash (model separately).

---

## 7. Phased roadmap

### Phase 1 — Sellable core (the دفتر replacement)
**In:** tenant/branch/users/RBAC; price board (versioned, permissioned); karat/category masters; piece registry + tag printing (QR) + photo; loose metal balances; sale invoice; scrap-buy invoice (كسر/مستعمل disposition, seller record, stone deduction); exchange as linked legs; returns/reversals; supplier/workshop gram+money accounts with issue/return/wastage; أمانات/إصلاح custody; حجز with deposit + piece lock; payments (cash/card/transfer/wallet) + drawer; expenses; daily closing (cash count + gram summary + variance); stocktake by scan/weigh; owner phone dashboard (position, drawer, today making profit, break-even grams, alerts); audit chain; offline outbox; backups + Excel/PDF export; Arabic RTL, plain-language ⓘ.
**Done when:** merchant runs 14 consecutive days without the دفتر for sales/closing, جرد variance explained to the mg, and owner checks position from phone daily. (Success metrics §7.4.)

### Phase 2 — Compliance + reach
ETA e-invoice/e-receipt integration (after ⚖️ obligation + sandbox), WhatsApp automated invoice/notifications, multi-branch transfers, customer schemes/حجز instalment plans (owner-flagged), accountant exports/journals, scale/printer bridge agent if needed, hedge-band + راكد + ABC live, staff commission reports.

### Phase 3 — Differentiation
RFID tray audit option, seasonality forecasting (with data), مصنعية experiments, online catalogue/storefront with live board (reservation, not checkout — hand-to-hand), PowerSync evaluation if offline conflicts/multi-device scale demand it, API for accountant/ERP.

### What NOT to build
Native mobile apps (PWA suffices); full double-entry ERP in Phase 1 (accountant export instead); diamond grading/4C suite; pawn lending (رهن) unless merchant proves demand + legal review; crypto/token anything; AI price prediction; customer-facing e-commerce checkout for gold; custom hardware. Each is a distraction from gram truth.

### Data migration from paper (opening balances by weight)
1. **Freeze moment:** closing night — count cash, weigh loose metal per karat, scan/weigh every piece (tagging day), list custody separately, list supplier/workshop/customer balances from دفتر pages.
2. **Opening postings:** `opening_inventory` per piece + loose grams, `opening_counterparty` gram/money balances, `opening_cash` — all as dated, audited documents signed off by owner (PIN + printed summary he keeps).
3. **Parallel run 7–14 days:** دفتر + system, nightly reconciliation; discrepancies investigated as process lessons, not blamed.
4. **Cutover:** دفتر becomes archive; system closing is truth. Keep paper invoice book as power-cut fallback with later entry workflow.

### Success metrics
Daily closing completed in <15 min; جرد variance <0.1% of grams (target, validate); invoice arithmetic errors → 0 by construction; owner phone opens/day; % sales with tag scan + scale weight; راكد grams reduced quarter-on-quarter; replacement-gap alerts acted on same day; support tickets per shop/month; renewal after month 3 (the only metric that proves value).

### Risks
Merchant trust/adoption (mitigate: migration service, parallel run, Arabic plain language); price-board disputes (audit + snapshot); employee resistance (protection framing, capped discounts); ETA rule changes (config + accountant); hardware Arabic printing (test real units early); data loss fear (export + backup proof); competitor price anchor ~1,000 EGP/month (sell gram-error prevention); scope creep into ERP (phase discipline); PII in scrap IDs (minimise, encrypt, ⚖️).

---

## Appendix A — Fieldwork checklist before building (ask the merchant, don't assume)
Settlement unit (21k-equiv vs fine); workshop terms/tolerances; حجز/تقسيط practice + price fixing; return مصنعية policy; دمغة presentation; VAT registration + ETA obligation status; piece count + categories; scale/printer models on counter; internet/power reliability; who else touches drawer/vault; دفتر page structure (photograph with permission); شبكة seasonality in his street; insurance/vault limits.

## Appendix B — Source index
Domain/pricing: [Gramaty](https://gramaty.app/calculator) · [Gold Atlas Arabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs) · [Egypt Gold Price](https://egyptgoldprice.com/ar/blog/reading-egyptian-gold-receipt-vat-damgha/) · [Horus Valley](https://www.horusvalley.com/how-to-buy-gold-egypt-karat-making-charge/) · [Dahab Misr](https://dahabmisr.com/) · [NGM](https://gold.ngmisr.com/) · [GoldUp2Date](https://goldup2date.com/guides/selling-scrap-gold/) · [Eyarak](https://eyarak.org/scrap-gold-price-egypt) · [EgyptRates](https://egyptrates.live/broken-gold-kasr-pricing/) · [Masrawy](https://www.masrawy.com/news/news_economy/details/2026/5/11/2986485) · [Iqraa24](https://www.iqraa24.com/106109/%d8%a3%d9%81%d8%b6%d9%84-%d9%88%d9%82%d8%aa-%d9%84%d8%b4%d8%b1%d8%a7%d8%a1-%d8%a7%d9%84%d8%b0%d9%87%d8%a8-%d9%81%d9%8a-%d9%85%d8%b5%d8%b1-2026-%d9%85%d9%88%d8%a7%d8%b3%d9%85-%d8%a7%d9%84%d8%b7%d9%84/)
Competitors: [Goldfay](https://www.goldfay.com/?lang=en) · [Goldfay docs](https://www.goldfay.com/docs.php?lang=en) · [GoldTag](https://goldtag-app.netlify.app/en/) · [FlowSense](https://www.flowsense.solutions/jewellery-erp-software) · [ZSolTech](https://www.zsoltech.com/features) · [GpsyPro](https://gpsypro.com/products/jewellery-management-software) · [InventoryPlus](https://inventoryplus.in/jewelry-rfid-software/)
Compliance: [Youm7](https://www.youm7.com/Article/NewsPrint/7613457) · [MB Alfa ETA guide](https://www.mbalfa.com/ar/blog/egypt-eta-e-receipt-guide) · [DataValue](https://datavalue.solutions/ar/%D9%81%D8%A7%D8%AA%D9%88%D8%B1%D8%A9-%D8%A5%D9%8A%D8%B5%D8%A7%D9%84-%D8%A5%D9%84%D9%83%D8%AA%D8%B1%D9%88%D9%86%D9%8A-%D9%85%D8%B5%D8%B1-2026/) · [Nexus](https://nexus.alskyline.com/ar/guides/egypt-e-invoice-and-e-receipt-mandate)
Tech/hardware: [Shakewell Next versions](https://shakewell.agency/blog/nextjs-versions-support-policy/) · [Tauri 2.0](https://tauri.app/blog/tauri-20/) · [TechnologySage sync comparison](https://www.technologysage.com/electricsql-vs-powersync-vs-replicache/) · [Kanopy Labs](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first) · [ProxyNodes WebUSB/Serial](https://www.proxynodes.com/guides/webusb-web-serial-receipt-printing) · [ERIONT barcode guide](https://eriont.com/blog/barcode-system-for-jewellery-shops-2026/)
OR: [Wikantik inventory theory](https://blog.wikantik.com/dothemath/entry/inventory-theory-eoq-newsvendor-safety-stock-pooling-visually) · [Newsvendor](https://mghnasiri.github.io/MathematicalModeling/applications/newsvendor-problem.html)
