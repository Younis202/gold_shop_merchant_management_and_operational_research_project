# 02 — Senior Designer: UX & Design System for an Egyptian Gold-Shop Merchant

> Character 2 report. Product: a real operating system for a محل دهب whose owner records
> everything in a huge paper ledger (دفتر), in a street of ~50 shops where only one has a system.
> Arabic-first RTL, owner likely non-technical, phone + shop-counter PC/tablet.
> Design bar: valuable, specific, non-generic. No AI slop, no generic admin template,
> no dumped text, restrained colour, genuine bento only where it earns it, phone/tablet first-class.
>
> Sources read (text-only, nothing executed): Sindibad `CONSTITUTION.md`, `BENTO-GRID-AUDIT.md`,
> `README.md`, `src/components/bento.tsx`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/fonts.ts`.
> The gold repo's `ALL_HTML_FILES.txt` head is a saved Facebook recovery page dump
> (`facebook.com/recover/initiate/...`) — **it is not a design reference** and nothing is taken from it.
> LOZO language is taken from Younis's recorded design system in memory.

---

## 0. The one-sentence design thesis

**This is not a dashboard with a POS attached. It is a ميزان (scale) with a memory.**
Every screen answers, in this order: *كام جرام؟ عيار كام؟ بسعر كام النهاردة؟ ومين مسؤول؟*
(How many grams? What karat? At today's price? And who is accountable?)
If a screen cannot answer one of those faster than the paper دفتر, it does not ship.

Three consequences that shape everything below:

1. **Grams are the currency, pounds are the translation.** A gold merchant's wealth, stock,
   debt to workshops, and customer layaway are all natively in grams by karat. EGP is derived
   from today's gram price and changes hourly. The UI therefore always shows **weight first,
   money second** — the inverse of generic ERP/POS, and the single most recognisable trait
   of a product actually built for this trade (see §7, signature idea).
2. **The counter is a stage with an audience.** The customer watches the weighing and the maths.
   The screen must be *showable*: big numbers, visible formula, no hidden margins on the
   customer-facing surface, no profit anywhere near the till. Trust is a layout property.
3. **Paper is the competitor, not other software.** The دفتر is instant, never crashes, never
   asks for a password, and the owner trusts his own handwriting. We win only on: instant
   price maths, never losing a gram, finding any piece/customer in seconds, and closing the
   day (جرد/تقفيل) in minutes instead of an hour. Every interaction is budgeted against paper.

---

## 1. Personas & jobs

### 1.1 The three real users (not "admin / user")

| Persona | Who | Device | Digital literacy | What they must never see | Core job |
|---|---|---|---|---|---|
| **المعلم / صاحب المحل (Owner)** | 40–65, built the shop, reads the دفتر fluently, may read screens slowly, wears glasses he doesn't always wear | Phone (his own, at home/café) + counter PC when present | Low–medium: WhatsApp-fluent, spreadsheet-foreign | Nothing hidden from him | "المحل كسب ولا خسر النهاردة؟ والدهب اللي عندي كام جرام؟" — day P&L in grams + EGP, stock by karat, who owes what, approve anything irreversible |
| **البياع / الصايغ اللي على الكاونتر (Salesperson)** | 20–40, fast hands, weighs, talks, negotiates مصنعية within a floor set by owner | Counter PC/tablet, standing, customer in front | Medium–high (phone-native) | Cost price, margin, owner's profit, other staff's numbers | Sell / exchange / quote in <60s without arithmetic errors and without calling the owner |
| **الكاشير / المحاسب (Cashier-accountant)** | Often the owner's son/nephew or a trusted employee; closes the day | Counter PC, seated at close | Medium | Margin per piece (unless owner grants), owner dashboard | Take money correctly (cash / InstaPay / card / آجل), تقفيل اليومية: cash count vs system, grams out vs grams in |

A fourth implicit user: **the customer looking at the screen / receipt**. Design for their
eyes on the POS totals area and the printed فاتورة: they must be able to verify
الوزن × سعر الجرام + المصنعية + الدمغة/الضريبة themselves. Egyptian invoices itemise exactly
these lines — metal value, مصنعية, 14% VAT on مصنعية only (not on the metal), and دمغة
(hallmark fee per gram) — and a receipt that hides the split reads as a scam
([paymisr](https://paymisr.com/articles/gold-making-charge-explained/),
[goldatlasarabia](https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs),
[zahab](https://zahab.net/egypt-gold-tax/)).

### 1.2 Counter workflows, minute by minute

**A. شبكة purchase (the flagship sale).** Couple + family, 20–40 min of trying pieces, then:
1. Pieces chosen (e.g. غويشة + خاتم + سلسلة, عيار 21). Salesperson scans each tag barcode —
   or taps search and picks by photo — each line appears with وزن, عيار, مصنعية/جرام.
2. He re-weighs in front of them (ritual, non-negotiable). If scale is connected, weight
   streams in; if not, he types it and the system compares to tag weight — mismatch >0.05g
   flags amber, >0.2g blocks with owner PIN (see §5).
3. Screen shows the full breakdown per piece and total. Family negotiates مصنعية: salesperson
   drags/types a discount **only within his permitted floor**; below floor → "محتاج موافقة
   المعلم" PIN/WhatsApp-approve, never a silent override.
4. Payment split: part cash, part InstaPay, rest آجل (layaway, see E) or old gold (see B).
5. Print فاتورة (80mm + optional A4), piece tags marked sold, grams leave stock, day ledger updates.
   **Speed target: from "تمام، هناخد دول" to printed receipt ≤ 90 seconds; single-piece sale ≤ 45s.**

**B. Exchange / استبدال (old gold in, new piece out) — the hardest, most valuable flow.**
Customer brings old غويشة. Weigh → choose عيار (21/18, tested) → deduction % (خصم/هالك,
shop policy, shown openly) → valued at today's **buy** price (سعر الشراء, always lower than
sell price; both shown, labelled بيع/شراء, never one ambiguous "price"). Value is deducted
from the new piece on the **same ticket**; if old > new, difference is paid out or kept as
رصيد للزبون. National ID recorded for buyback (Egyptian competitors do this as standard:
[GoldCore](https://goldcore.wizzora.app/), [Sabika](https://www.sabika.dev/)).
Design rule: the two sides of the exchange are two visually opposed columns — **داخل (in)**
vs **خارج (out)** — with the net الفرق as the hero number. This mirrors how the merchant
already thinks and how he writes it in the دفتر.

**C. "الجرام بكام النهاردة؟" (price quote, 20×/day, most are not buyers).**
One tap from anywhere (persistent price strip, §2) → full-screen quote card: عيار 24/21/18
بيع وشراء, silver, جنيه دهب, timestamp "آخر تحديث 11:42", and a mini calculator
(وزن × عيار → قيمة). Showable to the customer across the counter; also drives the optional
window TV board. **Target: ≤ 3 seconds from any screen, zero navigation.**

**D. Repair drop-off (تصليح/لحام/تضييق خاتم).**
Intake: customer name+phone, piece photo (phone camera), وزن داخل (weighed in front of
customer — this number protects both sides), description, promised date, deposit.
Print a كعب استلام with QR. Board view: مستلم → عند الورشة → جاهز → اتسلّم, each transition
re-weighs on return; weight delta on delivery is shown and must be explained (لحام adds,
تلميع removes milligrams). SMS/WhatsApp "جاهز" is one tap, never automatic spam.

**E. Layaway / تقسيط / حجز (dفعات على شبكة).**
Customer pays دفعات over weeks; piece is reserved (محجوز, out of sellable stock but still in
grams-on-premises), price either locked at booking or floating — **the choice is explicit on
screen at booking and printed**, because this ambiguity is the #1 source of disputes.
Each دفعة: amount, method, remaining balance in EGP **and** remaining grams-equivalent.
Reminder list for overdue دفعات; owner sees total محجوز grams (capital frozen) on dashboard.

**F. End of day تقفيل (owner/cashier, 10 min).**
Cash count (denomination counter), InstaPay/card totals, grams sold/bought by karat,
مصنعية revenue (the actual profit engine — "the profit is in the making charge",
[GoldCore](https://goldcore.wizzora.app/)), discrepancies listed as exceptions to resolve,
not buried. Z-report prints. This replaces the nightly دفتر page and is where trust in the
system is won or lost.

**G. Supplier / ورشة (مصنع) settlement.**
Pieces arrive from ورشة on consignment or purchase: وزن داخل by karat, مصنعية owed per gram,
returns, كسر/هالك. Balance with each ورشة is kept **in grams + مصنعية EGP** — again grams first.
Karigar/workshop metal accounts with weight reconciliation on return are a first-class module
in every serious jewellery ERP ([FlowSense](https://flowsense.solutions/jewellery-erp-software),
[GoldCRM](https://jeweltrix.softurecsailabs.com/)); in Egypt this is the ورشة/المصنع relationship
and it is where grams silently leak.

---

## 2. Information architecture / portals

### 2.1 Surfaces (7, no more)

| # | Surface (Arabic label shown) | Who | Form factor | Bento? |
|---|---|---|---|---|
| 1 | **الكاشير** (POS till) — بيع / شراء قديم / استبدال / حجز | Salesperson, cashier | Counter PC/tablet landscape; phone = quote + lookup only | **No** — fixed dense layout (§3.1) |
| 2 | **لوحة المعلم** (Owner dashboard) | Owner | Phone first, desktop second | **Yes** — the one true bento surface |
| 3 | **المخزون والجرد** (Inventory & stocktake) | Owner, salesperson | Tablet/PC for جرد; phone for lookup | No — table + scan mode |
| 4 | **الزباين** (Customers: دفعات، حجوزات، تصليحات، تاريخ) | All | Phone + counter | No — list/detail |
| 5 | **الورش والموردين** (Workshops/suppliers gram accounts) | Owner | PC/phone | No — ledger |
| 6 | **التقفيل والتقارير** (Day close, reports, audit) | Owner, cashier | PC; owner phone read-only | Partial — report summary tiles only |
| 7 | **الإعدادات** (Prices, مصنعية floors, users/PINs, printers, دمغة/ضريبة) | Owner only | PC/phone | No — grouped settings |

Plus two non-portal surfaces: **شاشة الأسعار** (window TV price board, read-only, huge type)
and **الفاتورة/الكعب المطبوع** (80mm + A4) — designed with the same system, Arabic receipts
that "print right" are a headline feature of Egyptian competitors, not an afterthought
([GoldCore](https://wizzora.app/store/goldcore/)).

### 2.2 Navigation model (RTL)

- **Counter (≥1024px):** right-side rail (RTL start side) — 72px icon+label rail, always
  visible, 7 items max, labels always shown (icon-only is a learned vocabulary and fails
  low-digital-literacy users: [low-literacy research](https://srihayavadhana.com/designing-for-low-digital-literacy/)).
  الكاشير is first and visually heaviest; it is home for staff roles.
- **Phone (<768px):** bottom tab bar, 4 tabs by role. Owner: اللوحة، المخزون، الزباين، المزيد.
  Salesperson: الأسعار، بحث قطعة، الزباين، المزيد. No hamburger — three lines mean nothing
  without prior exposure (same source). Primary action is a labelled button, never a naked FAB "+".
- **Persistent price strip** on every counter screen and owner phone home: عيار 21 بيع/شراء +
  18 + timestamp + freshness dot. Tapping opens the quote card (§1.2C). If price is stale
  (>2h or feed down), strip turns amber with "السعر قديم — حدّثه" and POS requires explicit
  confirm before selling at a stale price. Prices change hourly; a silent stale price is
  money lost ([Sabika](https://www.sabika.dev/), [GoldCore](https://goldcore.wizzora.app/)).
- **Global search** (بحث) reachable everywhere: piece tag/code, customer name/phone,
  receipt number, repair ticket. Arabic-normalised (hamza/ة/ى-insensitive) — a known failure
  mode of Arabic products ([EG Stars RTL playbook](https://egstars.com/en/blog/rtl-arabic-website-app/)).
- Role determines landing screen and visible surfaces; hidden surfaces are **absent**, not
  greyed-out (greyed profit tiles invite curiosity and resentment).

---

## 3. Core screens in detail

Conventions for all screens: numbers are Western digits (0–9), tabular, `dir="ltr"` islands
inside RTL (§4.3); weight always `12.450 جم` (3 decimals = milligram precision, the trade
standard — jewellery ERPs keep gross/stone/net/fine weight to 0.001g
([GoldCRM](https://jeweltrix.softurecsailabs.com/))); money `EGP` shown as `ج.م` after amount,
no decimals except in breakdowns; every derived number can be tapped to show its formula
(Sindibad constitution: never fabricate, disclose the formula).

### 3.1 الكاشير — POS till (NOT bento, deliberately)

Bento is for scanning peers of unequal importance; a till is a **fixed instrument** — muscle
memory is the feature. Dense operational surfaces fragment under card walls; hierarchy and a
stable master–detail canvas beat mosaic tiles for live operations
([enterprise dashboard critique](https://digitalelliptical.com/blog/designing-enterprise-dashboards-without-card-walls/),
[bento when-not-to-use](https://skillmd.com/skills/izynu/ochrelle-bento-grid)). Layout never
reflows between sales; the cashier's hand learns positions.

```
RTL: start = right
┌──────────────────────────────────────────────────────────────────┐
│ Price strip: 21 بيع 5,943 · شراء 5,860 │ 18 بيع … │ 11:42 ●     │
├──────────────┬───────────────────────────────┬───────────────────┤
│ Ticket type  │  Lines (خارج / بيع)            │  Totals (hero)    │
│ [بيع][استبدال]│  غويشة 21 · 12.450جم          │  الإجمالي         │
│ [شراء قديم]  │   ذهب 73,990 + مصنعية 1,868   │  84,320 ج.م       │
│ [حجز/دفعة]   │  خاتم 18 · 3.200جم …          │  الفرق المطلوب    │
│              │  ── داخل (قديم) ──            │  [ادفع واطبع F9]  │
│ Scan/search  │  غويشة قديمة 21 · 8.100جم     │  Cash/InstaPay/   │
│ [باركود____] │   −47,466 (شراء)              │  كارت/آجل split   │
│ Quick keys:  │                               │  الباقي: 680      │
│ جنيه، سبيكة، │  Customer: [اسم/موبايل]        │                   │
│ غويشة…       │                               │                   │
└──────────────┴───────────────────────────────┴───────────────────┘
```

- **Hierarchy:** الفرق المطلوب (net due) is the largest number on screen (40–48px tabular);
  per-line breakdown (ذهب/مصنعية/دمغة/ضريبة) is one tap to expand, collapsed by default to
  weight × karat + line total. Formula always available, never dumped.
- **Scan/search is one field**: scanner (keyboard-emulating USB/Bluetooth) or typed code or
  Arabic name search all land in the same input, always focused; scan adds line instantly
  with a short confirmation tone + line flash; re-scan of a unique piece = error shake +
  "القطعة دي في الفاتورة" (pieces are unique, quantity is not a concept except جنيه/سبيكة).
  One-field scan/search and always-visible cart/total are proven register patterns
  ([BalanceBey register UX](https://balancebey.com/en/blog/touchscreen-register-pos-design-that-shortens-queues),
  [barcode POS](https://www.getconveniencestorepos.com/features/barcode-checkout/)).
- **Scale flow:** connected scale streams weight into the active line with a live "بيوزن…"
  state and locks on stability; manual entry always available, marked يدوي in audit.
  Tag-vs-scale delta shown inline (§5).
- **Keyboard:** F2 بحث، F4 سعر الجرام، F6 تعليق/استدعاء فاتورة (hold/recall — family still
  choosing, serve next customer), F9 ادفع واطبع، Esc إلغاء سطر، Ctrl+Z تراجع. Shortcuts printed
  on the buttons themselves so they teach themselves
  ([POS shortcut practice](https://www.getconveniencestorepos.com/features/barcode-checkout/)).
- **Payment:** split tender as first-class (cash + InstaPay + card + آجل + old gold) —
  Egyptian competitors list exactly this split ([Sabika](https://www.sabika.dev/)).
  Change (الباقي) computed live; exact-cash quick keys (50/100/200/500 denominations).
- **States:** empty ticket = big scan prompt + quick keys + today's price, nothing else;
  offline = amber banner "مفيش نت — البيع شغال، هيتزامن لما يرجع" and selling continues at
  last price with timestamp (offline selling is table stakes in Egypt:
  [GoldCore](https://goldcore.wizzora.app/), [Sabika](https://www.sabika.dev/));
  price-stale = confirm gate; printer failure = receipt queued + WhatsApp/PDF fallback,
  sale never blocked by printer.
- **Speed targets (acceptance criteria, measured):** scan→line <300ms; single-piece cash
  sale ≤45s door-to-receipt; exchange ≤90s; quote ≤3s; hold/recall ≤2 taps.

### 3.2 لوحة المعلم — Owner dashboard (the bento surface)

This is where Sindibad's bento discipline earns its keep: peers of unequal importance,
scanned in 10 seconds over morning tea. 12-col dense grid, fluid gap token, shadow-only
cards on tinted canvas, one accent, `self-start` default (lessons §7).

- **Hero tile (col-span-12 md:8, row-span-2): ميزان النهاردة** — grams in vs grams out by
  karat as a balance visual (§7 signature), مصنعية revenue today, net EGP. One number the
  owner repeats to himself: "كسبنا مصنعية كام النهاردة؟"
- **Stat tiles (md:4 / md:3):** مخزون بالجرام (21/18/24 stacked), كاش الدرج، دفعات مستحقة
  النهاردة، تصليحات جاهزة للتسليم، محجوز (grams frozen in layaway).
- **Wide tile (md:8):** آخر حركات (audit stream, who/what/grams, tap → receipt).
- **Tall tile (md:4, row-span-2):** تنبيهات تحتاج قرارك — price stale, weight mismatch,
  discount below floor awaiting approval, overdue دفعة, low stock of جنيهات. Exceptions only;
  calm when empty ("كله تمام" + last تقفيل summary). Calm idle state, anomalies pop
  ([control-tower hierarchy](https://digitalelliptical.com/blog/designing-enterprise-dashboards-without-card-walls/)).
- Phone: single column, hero first, alerts second (priority order, not grid order);
  no tile shrinks below readable — the Sindibad mobile information-loss lesson (§7).

### 3.3 المخزون والجرد — Inventory & stocktake

- Default view: **grams by karat × category** (غوايش/خواتم/سلاسل/جنيهات/سبائك) as a dense
  table, EGP valuation secondary and labelled بسعر النهاردة. Piece list below with photo
  thumb, tag code, weight, karat, مصنعية, status (متاح/محجوز/عند الورشة/مباع).
- **جرد mode:** full-screen scan loop — scan tag → tick + running grams counted vs expected
  per karat, missing pieces list builds live; finish → discrepancy report (قطع ناقصة بالجرام)
  requiring owner sign-off. Designed for tablet in hand, huge touch targets, works offline.
- Filters are chips with labels (عيار، نوع، حالة), search Arabic-normalised; no filter
  sidebar maze. Empty state teaches: "لسه مفيش مخزون — ابدأ بإضافة أول قطعة أو استيراد من إكسل".

### 3.4 الزباين — Customer file

List: name, phone, open balance (دفعات/آجل), last visit. Detail: one timeline merging
purchases, exchanges, دفعات, repairs, حجوزات — the digital replacement for "صفحة الزبون في
الدفتر". Balance shown in EGP and grams-equivalent. WhatsApp button (labelled, with number
visible) — contact is a trust feature for this segment
([low-literacy/trust research](https://srihayavadhana.com/designing-for-low-digital-literacy/)).
National ID (for buyback) masked by default, reveal is owner-PIN + audited.

### 3.5 التصليحات — Repairs board

Kanban-lite columns (مستلم/عند الورشة/جاهز/اتسلّم) on counter; list on phone. Card = photo,
customer, وزن داخل, promised date; overdue promised dates amber. Intake flow is a 4-step
labelled wizard (الزبون → القطعة والوزن → الوعد والعربون → طباعة الكعب), one task per screen
for low-literacy safety, progress shown in words not dots.

### 3.6 الورش والموردين — Workshop gram ledger

Per-ورشة account: grams sent/received by karat, مصنعية owed/paid, كسر مسموح vs فعلي.
Settlement screen mirrors exchange layout (داخل/خارج, net hero). Variance beyond agreed
هالك % flags for owner. This is the anti-leak screen; keep it boring, exact, printable.

### 3.7 التقفيل والتقارير — Day close & audit

Guided close: عدّ الكاش (denominations) → مطابقة (system vs counted, variance explained
with reason pick-list) → جرامات اليوم → اعتماد وطباعة Z. Reports: مصنعية by day/staff/
category, grams movement, دفعات overdue, stock valuation. Every report states its formula
and price timestamp; export Excel/PDF. Audit log is human-readable Arabic sentences
("أحمد باع غويشة 12.450جم عيار 21 الساعة 13:05 — فاتورة 1042"), not event codes.

### 3.8 الإعدادات — Settings (owner only)

Grouped, plain-language: أسعار الجرام (يدوي/تلقائي + هامش), مصنعية افتراضية وحد أدنى للبياع،
خصم القديم %، دمغة وضريبة، المستخدمين والأرقام السرية، الطابعات والميزان والباركود،
بيانات المحل للفاتورة. Every setting shows its effect in one example line
("مثال: غويشة 10جم هتتباع بـ …") — settings that move money must preview money.

---

## 4. Design system

### 4.1 Colour — warm restraint, gold as a scarce signal

Reject the cliché: black background + metallic gold gradients + serif = wedding-hall menu,
and it fails in a bright shop (§6). Luxury palettes work by restraint — muted metallic as
~10% accent, deep base, warm neutrals, gold never as text on cream (contrast ~2.6:1, fails)
([luxury palette analysis](https://designers-choice.net/luxury-color-palette/),
[goldmere palette](https://hexpalette.com/palette/goldmere)). We invert it for operations:
**light warm canvas, ink text, one deep-green primary, antique gold only where grams/price
live.** Deep green + gold is the heritage pairing (emerald #0C3C2D / antique gold #B8860B)
([luxury palettes](https://muffingroup.com/blog/luxury-color-palette/)) and green also
carries LOZO DNA (§7) without LOZO's playfulness.

| Token | Value | Role |
|---|---|---|
| `--canvas` | `#F6F3EC` warm sand-grey (not lavender, not cream-cute) | Page background; white cards separate by shadow |
| `--card` | `#FFFFFF` | Cards, till panels |
| `--ink` | `#1C1A15` warm near-black | Primary text/numbers |
| `--ink-2` | `#5C574C` | Secondary text (≥4.5:1 on card) |
| `--primary` | `#14532D`→ refined `#175C36` deep green | Primary actions, active nav, "تمام/اعتماد" |
| `--primary-lip` | `#0E3D24` | 3D bottom lip on primary pill buttons (LOZO transfer, §7) |
| `--gold` | `#9A7418` antique gold (dark enough for large text/icons on white) | Price/gram accents, karat badges, hero rule — **never body text, never gradients** |
| `--gold-soft` | `#F3E9CF` | Soft fill behind price strip / quote card |
| `--in` / `--out` | `#175C36` green / `#8A3B12` burnt sienna | داخل vs خارج in exchange & ledger (always + label + arrow icon, never colour alone) |
| `--warn` / `--crit` / `--ok` | `#92580A` / `#B42318` / `#175C36` with soft tints | Semantic only, contrast-checked like Sindibad's status tokens |
| `--border` | `#E7E1D3` warm hairline | Tables/inputs only; cards are shadow-only |

**Dark mode:** not v1 default. The shop is bright, screens glare, owner reads in daylight.
Ship light first, excellent; add dark later for owner phone at night using Sindibad's
token discipline (status colours re-checked per theme, inverted-card trap avoided).
A dark till in a sunlit gold shop is a designer's fantasy, not a merchant's tool.

### 4.2 Typography — Arabic first, numbers engineered

- **UI/body: IBM Plex Sans Arabic** (400/500/600/700). Justification: built for dense UI,
  clear at 14px, **Latin digits tabular by default** so price/weight columns align without
  hacks, matching Latin family for mixed lines, SIL OFL
  ([Arabic web-font dashboard test](https://www.aniq-ui.com/en/blog/arabic-fonts-for-web)).
  Tajawal/Almarai/Readex have proportional digits only — price columns wobble; that alone
  disqualifies them here (same source). Rubik is the runner-up (tabular only via
  `font-variant-numeric`, rounder/warmer) if brand wants softness.
- **Display/hero numbers:** Plex Sans Arabic 600/700 at fluid sizes — *not* a serif.
  Sindibad's Instrument Serif / Thmanyah Serif Display pairing is executive-editorial;
  a till needs instrument-panel clarity. If a display face is wanted for the owner
  dashboard hero + price board, **Thmanyah Serif Display** (already in Sindibad, self-hosted)
  is the licensed-in-house option — use it for page titles/quote board only, never for
  weights/prices. Verify Thmanyah licence covers this product before reuse; Plex is the safe default.
- **Numeric/mono:** tabular figures from Plex for all money/weights; a true mono
  (IBM Plex Mono / Geist Mono as in Sindibad) only for tag codes, receipt numbers, audit IDs.
- **Rules (from Sindibad globals.css, kept verbatim in spirit):** Arabic never letter-spaced
  (tracking breaks joined glyphs), no uppercase transforms on Arabic, Arabic sizes +1–2px vs
  Latin equivalents, line-height 1.6–1.8 body / 1.35 headings, minimum caption 12–13px,
  body 15–17px. Buttons ≥16px. Till totals 40–48px; price board 96px+.

### 4.3 Numerals — Western digits, decided, consistent

Egyptian commerce reads prices in Western digits with Arabic labels (`650 ج.م`); full
Arabic-Indic (٦٥٠) reads as over-translated and its glyphs are typically non-tabular, so
counters jitter and columns misalign ([Egyptian e-commerce RTL case](https://dev.to/triplestore/how-we-built-a-bilingual-enar-e-commerce-store-for-an-egyptian-streetwear-brand-1kj2),
[RTL playbook](https://egstars.com/en/blog/rtl-arabic-website-app/),
[Arabic font test](https://www.aniq-ui.com/en/blog/arabic-fonts-for-web)).
Decision: **Western digits everywhere** (weights, prices, phones, dates `23/12/2026`),
grouped `84,320`, decimals `12.450`. Numbers, phones, codes are LTR islands (`dir="ltr"`,
`<bdi>`) inside RTL; currency/unit follows in Arabic. Never mix digit systems on a screen.
Offer no toggle in v1 — consistency beats configurability for this user.

### 4.4 Spacing, radius, shadow, components

- **Gap token:** Sindibad's fluid `clamp(1rem, 0.75rem + 0.5vw, 1.75rem)` for bento surfaces;
  till uses fixed 12/16px density (instruments don't breathe fluidly). One token per surface,
  section gaps = card gaps (Sindibad rhythm lesson).
- **Radius:** cards 20px (LOZO 20–24, tempered), inputs/buttons 14px, pills for primary
  actions and chips. No radius chaos: three values total.
- **Shadow:** shadow-only elevation on canvas (Sindibad `--shadow-bento` family, warm-tinted
  `rgba(60,48,20,…)`); borders only inside tables/inputs. Primary button keeps LOZO's solid
  5px bottom lip — it reads as a physical key on a till and survives glare better than flat.
- **Components (build once, reuse):** PriceStrip, QuoteCard, TicketLine, ExchangeColumns,
  GramBadge (عيار), WeightInput (scale-aware), MoneyInput (denomination quick keys),
  StatTile, AlertTile, AuditRow, CustomerPicker, PiecePicker (photo+tag), ApprovalGate
  (PIN), ReceiptPreview, EmptyState (teaches next action), OfflineBanner, StalePriceGate.
- **Iconography:** Lucide only, 20–24px, always paired with Arabic label in nav/actions;
  one icon vocabulary (Sindibad audit: emoji icons + duplicate icon sets were real defects).
  Directional icons flip in RTL (back = right); object icons (scale, printer, phone) don't.
  No emoji anywhere in UI. Custom glyphs allowed only for: غويشة/خاتم/سلسلة/جنيه/سبيكة category
  marks — drawn in Lucide stroke style, because generic Lucide has no gold-shop vocabulary
  and category recognition speed matters at the counter.
- **Motion:** restraint as policy. 120–180ms ease for state changes, line-add flash,
  number tick on price update; no page transitions, no hover-lift on till (touch/standing),
  hover-lift only on dashboard link tiles; `prefers-reduced-motion` collapses all (Sindibad pattern).

---

## 5. Trust & anti-theft UX

The دفتر's real function is accountability: who took what. The system must make honesty
easier than theft and make every gram movement attributable — visibly, in Arabic, to the owner.

- **Attribution everywhere:** every sale/exchange/adjustment carries staff name + time;
  audit stream on owner dashboard; staff switch by PIN (fast, 4 digits, big keypad) so
  shared-till anonymity never happens. Login is PIN-first for staff, owner phone uses
  biometric/password. No shared "admin".
- **Weight discrepancy alerts:** tag weight vs scale weight delta >0.05g amber inline,
  >0.2g blocks sale pending owner PIN + reason. Repair in/out delta, workshop هالك beyond
  agreed %, جرد missing grams — all surface as owner alerts, never silent adjustments.
- **Role-based hiding:** salesperson sees sell price, مصنعية floor, and his own sales count —
  never cost, margin, profit, or owner tiles. Hiding is absence (§2.2), enforced server-side
  (Sindibad constitution: figures follow the reader's role, fail closed).
- **Irreversible gram movements** (delete piece, adjust stock, void receipt, change price,
  approve below-floor discount, settle workshop variance): confirmation sheet that restates
  the movement in grams + EGP + who, requires PIN, writes audit, and offers **عكس العملية**
  (reversal entry) instead of edit/delete — ledger semantics, like crossing out in the دفتر
  with a signature, never erasing. Maker–checker for price changes and old-gold valuation
  above a threshold is the jewellery-ERP norm ([GoldCRM](https://jeweltrix.softurecsailabs.com/));
  in a 3-person shop, maker–checker = owner PIN, same UX.
- **Customer-facing trust:** breakdown always showable (§3.1), buy/sell prices both labelled,
  deduction % printed on exchange receipt, ID handling stated plainly. The screen the
  customer sees contains no margin — by construction, not by a "hide" toggle someone forgets.

---

## 6. Accessibility & responsive rules

- **Breakpoints:** 360 / 390 (phone), 768 (tablet portrait — جرد, repairs), 1024–1440
  (counter), 1920+ (price board / owner desktop, fluid container cap like Sindibad's
  PageContainer — no hardcoded max-width stranding content).
- **Bento collapse rule:** 12 → 6 (≤1024) → 1 column (≤640) by **priority order**, hero and
  alerts first; tiles never pair two-up on phone if it squeezes a name/number (Sindibad
  mobile lesson: entity names vanished at 390px in a squeezed table — here, customer/piece
  names wrap, never truncate to fragments; tables become stacked rows with weight+total kept).
- **Touch:** ≥48px targets, primary actions 56–64px, ≥8px between targets; till quick keys
  64px+. Standing, one-handed, possibly holding a غويشة in the other hand.
- **Glare/bright shop:** light theme, ink-on-white contrast ≥7:1 for numbers, no thin
  weights for data, no gold text on cream, matte-friendly (no gradients/glass), font sizes
  assume arm's-length counter distance and reading glasses not worn.
- **Keyboard:** full till operation without mouse; visible focus ring; interactive cards are
  real links/buttons (Sindibad audit: `display:contents` wrappers silently removed cards
  from tab order — banned pattern).
- **Language:** UI copy in plain Egyptian Arabic (Masri) for actions — «ادفع واطبع»، «علّق
  الفاتورة»، «الفرق المطلوب» — with trade terms as the merchant says them (مصنعية، دمغة، عيار،
  شبكة، غويشة، كسر). No فصحى bureaucratese, no English jargon; where a term needs explaining,
  a small ⓘ with one plain sentence (Younis's standing product rule).

---

## 7. Steal / reject / signature

### Steal from Sindibad (proven, measured)
12-col dense bento **for the owner dashboard only**; shadow-only cards on tinted canvas;
fluid gap token shared by cards and sections; one accent per page; `self-start` default so
cards never stretch into dead space (audit root cause: 120px row floor + stretch = gaps up
to 962px — also cap: no `minmax(7.5rem)` row floor on operational surfaces); never hide real
content behind `overflow-y-auto`; script-aware type tokens with RTL neutralising
uppercase/tracking; status colours contrast-measured per theme; never-fabricate + show-the-
formula; audit chain surfaced as human sentences; verify-by-doing (screenshot + click +
measure at 390/1440) as the definition of done; no emoji icons, one icon vocabulary;
mobile information-loss treated as a bug class, not polish.

### Reject from Sindibad
Executive-editorial serif hero numbers (wrong register for a till); indigo/violet primary
(fintech-generic, says nothing about gold); bento-everywhere (till/inventory/ledger are
instruments and tables); dark-first theming; English-first IA with Arabic as locale
(here Arabic is the product, English is at most a settings toggle later); hover-dependent
affordances; dense executive copy — this owner gets short Masri labels and big numbers.

### LOZO transfer judgement
**Transfers:** huge bold numbers with small labels (exactly right for grams/prices);
white radius-20 cards with offset shadow on a tinted canvas; pill primary buttons with
solid bottom lip (physical key feel, glare-proof); pastel tiles → become **semantic soft
tints only** (gold-soft for price, green-soft for داخل, sienna-soft for خارج), never
decorative rainbow; winding-path idea → repurposed as repair/layaway progress (steps with
nodes), not decoration.
**Does not transfer:** LOZO green #63B72A / orange #E75923 at full saturation (learning-app
playfulness undermines trust when 84,320 ج.م is on screen — deepened to #175C36, orange
retired to sienna for خارج/warnings); doodle background (noise behind money); ellipse-node
learning map as navigation; emoji/flat-illustration icon style. A till is not a learning
app: precision, weight, and accountability dominate; warmth comes from language and
typography, not saturation.

### The signature idea — «الميزان» (The Balance)
Every core screen carries a **live gram-balance**: داخل vs خارج grams by karat, rendered as
a simple balance beam / two pans that tip as the ticket, day, or workshop account moves,
with the net grams as hero number and EGP as its translation underneath. On the till it is
the exchange columns; on the owner dashboard it is today's ميزان; in جرد it is counted vs
expected; with the ورشة it is sent vs returned. One metaphor the merchant already lives by —
he weighs everything, trusts the scale, and thinks in grams — repeated as the product's
visual identity instead of generic KPI cards. No generic ERP has this; every gold merchant
understands it in one second without a tutorial. If we build only one memorable thing,
build the ميزان and make it exact to the milligram.

---

## 8. Sources

- Sindibad repo (read-only): `CONSTITUTION.md`, `BENTO-GRID-AUDIT.md`, `README.md`,
  `src/components/bento.tsx`, `src/app/globals.css`, `src/app/fonts.ts`, `src/app/layout.tsx`.
- Gold repo `ALL_HTML_FILES.txt`: Facebook recovery dump — not a design reference.
- Jewellery/gold POS & ERP: https://goldcore.wizzora.app/ · https://wizzora.app/store/goldcore/ ·
  https://www.sabika.dev/ · https://www.flowsense.solutions/jewellery-erp-software ·
  https://jeweltrix.softurecsailabs.com/
- Egypt gold pricing/tax: https://paymisr.com/articles/gold-making-charge-explained/ ·
  https://goldatlasarabia.com/articles/egypt-gold-tax-stamp-customs · https://zahab.net/egypt-gold-tax/
- RTL/Arabic: https://egstars.com/en/blog/rtl-arabic-website-app/ ·
  https://www.mohamedmetwally.art/en/blog/arabic-rtl-ui-design ·
  https://dev.to/triplestore/how-we-built-a-bilingual-enar-e-commerce-store-for-an-egyptian-streetwear-brand-1kj2
- Arabic type/numerals: https://www.aniq-ui.com/en/blog/arabic-fonts-for-web
- Bento/operational dashboards: https://baltech.in/blog/bento-grids-for-ai-dashboards/ ·
  https://digitalelliptical.com/blog/designing-enterprise-dashboards-without-card-walls/ ·
  https://skillmd.com/skills/izynu/ochrelle-bento-grid
- POS speed/hardware: https://balancebey.com/en/blog/touchscreen-register-pos-design-that-shortens-queues ·
  https://www.getconveniencestorepos.com/features/barcode-checkout/
- Low digital literacy: https://srihayavadhana.com/designing-for-low-digital-literacy/
- Luxury palette restraint: https://designers-choice.net/luxury-color-palette/ ·
  https://muffingroup.com/blog/luxury-color-palette/ · https://hexpalette.com/palette/goldmere
