# 07b — Premium fintech / Arabic RTL / Swiss editorial: visual references actually looked at

> Product: «الميزان» — Egyptian gold-shop system. Arabic 100%, RTL, Arabic-Indic digits
> (٠١٢٣٤٥٦٧٨٩), IBM Plex Sans Arabic. House reference `30.html`: Swiss monochrome editorial,
> bg `#F5F4F0`, green `#2F6B4F`, ink `#141413`, radius-22 hairline cards.
> Owner rejected v1 as generic AI slop. This report exists to make v2 look *earned*, not templated.
>
> **Method:** 18 reference images were downloaded to `refs-premium/` and each was opened and
> inspected visually (not just described from search snippets), plus the current v1 QA
> screenshots `app/qa/dashboard-1440.png` and `app/qa/pos-1440.png`. Every claim below about a
> reference is from looking at that file. Where a screenshot is old/marketing, that is said.

---

## 0. Verdict first: why v1 reads as AI-generic (from looking at it)

The v1 dashboard/POS are not ugly — they are *uncommitted*. Six tells, all visible in the QA shots:

1. **Beige on beige on beige.** Page, cards, tiles, inputs, nav are all within ~4% lightness of
   each other. Nothing is the darkest thing, nothing is the lightest. Premium products always
   have one **anchor plane** (Linear's near-black, Tamara's saturated purple rail, Square's black
   bottom bar, the Egyptian vitrine's dark wood). v1 has no anchor, so the eye floats.
2. **Every container is the same rounded card.** Radius ~22 on the hero, the tiles, the nav pills,
   the inputs, the buttons. Uniform radius = component-library default. Real systems have a
   **radius hierarchy**: sharp tables, small-radius controls, one large-radius hero sheet.
3. **Pills everywhere.** Nav items, karat chips, status, price ticker, voice button — all pills.
   Pills are the single most "AI dashboard 2024" shape. Stripe/Mercury/Ramp use almost none;
   status there is a dot + word, or plain coloured text.
4. **Huge numbers, no ledger.** The big Arabic-Indic numerals are good, but they sit in empty
   cards with pastel sub-tiles (peach/mint) instead of **ruled rows that add up**. A merchant
   trusts a column that foots to a total (Attio footer, Salla sales breakdown, Square ticket),
   not a stat tile. v1 explains itself in paragraphs ("الحساب بيتم إزاي؟…") because the layout
   doesn't.
5. **No imagery, no material.** A gold shop with zero photographs of gold. Jewelia and Square
   prove the till is photo-first; the real Egyptian shop (ref 18) is dark wood + glass + brass +
   dense glittering stock. v1's material is "warm grey card" — it could be a bakery app.
6. **Empty POS = three empty boxes.** The till's empty state is blank rounded rectangles with
   faint inputs. Square/Jewelia never show emptiness: the grid is full of tappable things and the
   ticket is a ruled receipt with a total already present (even at ٠).

**The fix is not "more polish". It is: one dark anchor plane + a ledger/table spine + real
photographs + a radius/type hierarchy + colour spent in exactly one place at a time.**

---

## 1. Reference index (files in `refs-premium/`)

| # | File | What it is | Source page |
|---|---|---|---|
| 01 | `01-mercury.jpg` | Mercury business banking home (older marketing shot) | https://stirringminds.com/deals/mercury |
| 02 | `02-ramp-reporting.jpg` | Ramp Reporting dashboard | https://community.ramp.com/t/ramps-august-release/410 |
| 03 | `03-linear-dark.jpg` | Linear active-issues list, dark | https://pulse2.com/linear-4-2-million-in-funding/ |
| 04 | `04-stripe.webp` | Stripe dashboard home, "Today" | https://gainlbridge.com/ |
| 05 | `05-tamara-arabic-merchant.webp` | Tamara for Business, Arabic merchant dashboard (marketing crop) | https://tamara.co/ar-sa/partners |
| 06 | `06-salla-arabic-analytics.webp` | Salla Arabic sales report | https://help.salla.sa/en/article/manage-orders-and-sales-process/enafojkg0apggbi83vmkhpwi |
| 07 | `07-stcpay-arabic.jpg` | STC Pay Arabic home (2018, dated — used as anti-pattern) | image via tapatalk upload; date visible in-shot 09.10.2018 |
| 08 | `08-square-pos.png` | Square POS on iPad, salon grid + ticket | https://www.cozycal.com/blog/best-online-scheduling-apps |
| 09 | `09-swiss-typography.png` | Swiss-typography site, Müller-Brockmann / Ruder / Bill index | https://www.behance.net/gallery/87155103/swiss-style-in-typography |
| 10 | `10-lean.webp` | Lean (Saudi open banking) payouts + authorise modal | https://www.pragmaticcoders.com/blog/11-must-know-open-banking-apps-in-saudi-arabia |
| 11 | `11-attio-table.png` | Attio CRM companies table | https://Attio.com/help/reference/attio-101/attio-glossary |
| 12 | `12-jewelia-pos.webp` | Jewelia jewellery POS, dark, photo grid + cart + customer | https://jewelia.io/platform/pos |
| 13 | `13-fawrypay-arabic.jpg` | FawryPay merchant orders, Arabic (legacy admin — anti-pattern) | screenshot of fawrypay.online merchant orders |
| 14 | `14-wio-arabic.webp` | Wio Bank dashboard (English UI from Arabic page) | https://wio.io/ar/control-expenses |
| 15 | `15-vercel-dark.png` | Vercel dashboard, dark list + empty state | https://blog.railway.com/p/paas-comparison-guide |
| 16 | `16-square-payment.png` | Square payment sheet: cash denominations / card / split | https://keronclear.blogg.se/2022/june/squareupcom-receipts.html |
| 17 | `17-swissra-arabic.png` | Swissra Arabic typeface poster, Swiss grid + Arabic | https://www.behance.net/gallery/20349159/Swissra-Typeface |
| 18 | `18-egypt-gold-shop.webp` | Real Egyptian gold shop interior/vitrine (Youssef Gold Store) | https://www.behance.net/gallery/164068337/Youssef-Gold-Store |

Text sources consulted for principles (not visuals):
Linear design-language breakdown https://uiscanner.com/blog/linear-design-language-explained ·
RTL/Arabic interface rules https://github.com/heydamir/unslop/blob/main/skills/unslop/references/rtl.md ·
Arabic-first interfaces https://www.acryna.com/blog/arabic-first-interfaces-what-rtl-costs

---

## 2. Per-reference visual specifics

### 2.1 Mercury (01) — calm money, cents demoted
- **Type scale:** One greeting at ~28px, balance ~40px light-weight, labels 11px letterspaced
  uppercase grey, body 13–14px. The master trick: **cents are set smaller and raised**
  ($1,673,321 with `.99` at half size). The integer is the information; the fraction is proof of
  precision. Directly transferable: grams integer large, `٫٥٠` fraction demoted.
- **Density:** Low. Four cards, huge white space. This is a *home*, not a work surface — Mercury
  can afford calm because the work happens in Transactions.
- **Materiality:** Flat white cards on very light lavender-grey, hairline/no border, soft shadow
  only. No gradients except inside the chart.
- **Rail:** Light rail, text-only nav (no icons!), active = bold black, inactive = grey. Search
  is a naked line of placeholder text, not a boxed input.
- **Data viz:** Area chart with a single scrubber line + date pill; money-in/out as **labelled
  horizontal bars with dashed remainder track** — readable without a legend.
- **Tables:** Recent transactions = 3 ruled rows, date muted left, amount right-aligned, green
  only for money in. No zebra, no header row.
- **Take:** cents/fraction demotion; text-only nav confidence; bar-with-remainder for
  "grams out by karat / grams in by source". **Don't take:** the low density (a gold counter
  needs the opposite) and the purple/pink chart palette.

### 2.2 Ramp Reporting (02) — the command-centre template
- **Type:** Page title ~24px medium, card titles 13px medium with a `→` (the whole card is a
  door), insight line 11px blue ("Megan Lin Gibbons has 71% higher spend…"), numbers 12–13px
  tabular, right-aligned in lists.
- **Density:** High but ordered: 2×2 report grid, each card = title + one insight sentence +
  one chart/list. **Every card leads with a finding, not a metric name.** That is the difference
  between a command centre and a stat wall.
- **Materiality:** Warm off-white rail (very close to our `#F5F4F0`), white content, hairline
  card borders, radius ~8px — noticeably tighter than 22. One acid-yellow "New" tag is the only
  saturated object on screen.
- **Rail:** Light warm rail, 12px items, tiny monochrome icons, grouped (Insights / My Ramp /
  People), counts as small outlined badges. Settings pinned to bottom.
- **Data viz:** Single-series area with 3 y-ticks only; ranked list with avatar + name + amount
  (no bars needed — rank + amount is enough); stacked bars in muted earth tones.
- **Take:** insight-first card titles («الراكد زاد…» not «المخزون»); warm rail + white work plane
  is *already* our 30.html palette — Ramp proves it reads premium when borders are hairlines and
  radius is small; `→` door affordance. **Don't take:** the AI prompt box; avatar confetti.

### 2.3 Stripe (04) — "Today" as an editorial front page
- **Type:** "Today" ~28px bold, then label 13px grey / value ~20px / timestamp 12px grey —
  a strict 3-line metric block, repeated. Section head "Your overview" same size as "Today":
  the page is two newspaper sections, not a widget grid.
- **Density:** Medium-high. The top chart is **not in a card** — it sits directly on the page
  under a hairline rule, full width, today (purple) vs yesterday (grey) two lines, no fill,
  no gridlines, two time labels. Confidence = removing the box.
- **Materiality:** Pure white, hairlines, radius ~8 on the lower cards, one purple accent used
  for: active nav, chart line, links, date-range value. Nothing else is coloured.
- **Rail:** White rail separated by one hairline; grouped (main / Shortcuts / Products),
  14px items, outline icons, active = purple text only (no pill, no filled background).
- **Tables/lists:** "Top customers" = name bold, email grey beneath, amount right, hairline
  between, "Updated yesterday / View all" footer. Freshness is always stated.
- **Take:** unboxed hero chart (grams sold today vs yesterday, hour by hour — the gold shop's
  pulse); freshness stamps («آخر تحديث للسعر ٦:٤٥»); one accent discipline; metric block
  anatomy. **Don't take:** purple; the lower cards' spiky unsmoothed lines are honest for Stripe
  but gold price needs step/line with buy/sell pair.

### 2.4 Linear (03) — dark density done as engineering
- **Type:** 13px everywhere; hierarchy by **opacity**, not size: white title, grey meta, dimmer
  labels. Group headers ("Ready for testing 5") are 12px grey on a slightly lifted band.
- **Density:** Very high — 13 rows visible, each row: checkbox, priority glyph, ID (mono-feel),
  status ring, title, tags, date, avatar. Yet calm, because colour is rationed to tiny dots.
- **Materiality:** Near-black stack (`#08090a`-family): page < panel < hover, each a few % apart,
  borders white at 5–8% opacity. Depth without shadows. Radius small (4–6 controls).
- **Rail:** Dark rail same family as content (not a contrasting sidebar), sections labelled in
  11px grey, active item = slightly lifted rounded rect, no accent fill.
- **Tables:** This *is* the table: full-bleed rows, hairline separators, right-aligned meta
  cluster, tags as outline pills **only here** because they're user data.
- **Take:** opacity hierarchy; group-band headers («عيار ٢١ — ١١ قطعة» as a band, not a card);
  status as ring/dot + word; dark surface *stack* if we go dark anywhere. **Don't take:**
  full-dark for the whole product (see §3.1 — glare, older eyes, customer-facing trust, print).
  Linear is for 25-year-old engineers in dim rooms; المعلم is not.

### 2.5 Vercel (15) — dark list + honest empty state
- **Type/materiality:** Black page, `#111`-family panels, hairline borders, white primary button
  (inverted), blue only for links. Top tab bar instead of rail; active tab = white text +
  2px underline.
- **Density:** List rows ~64px, two-line (name / meta), right cluster (repo pill, sparkline
  button, …). Usage panel = label + `8 / 10K` right-aligned mono rows.
- **Empty state:** "Recent Previews" = bordered empty panel, small centred icon, one sentence
  explaining what will appear. No illustration, no CTA shouting. It trusts the user.
- **Take:** empty-state restraint; usage-style `المباع ١٠٫٨٧ / الهدف` rows; inverted primary
  button on dark. **Don't take:** pure black (too tech, kills the warm paper identity).

### 2.6 Attio (11) — the table is the product
- **Type:** 14px cell text, header 14px medium with tiny type-icon, money right-aligned
  `USD 10,540.00` tabular, footer row with count + "+ Add calculation" per column — **the
  table foots itself**, exactly like a دفتر page total.
- **Density:** 14 rows, ~44px row height, full-bleed (no card around the table), vertical
  hairlines only between columns, horizontal hairlines between rows. Toolbar above: view
  switcher, sort/filter as dashed-outline buttons, one blue primary.
- **Colour:** Only in data: stage dot, pastel tag chips. Chrome is black/white/grey.
- **Take:** inventory/customers/workshops as full-bleed tables with a **totals footer**
  (إجمالي الجرامات بالعيار) — this single move kills the "stat-tile dashboard" feel; dashed
  "add" affordances; column-type icons. **Don't take:** pastel tag soup for karat (karat is
  3 values: use weight/position, not colour), checkbox column unless bulk action is real.

### 2.7 Tamara for Business — Arabic merchant (05) — the RTL rail done right
- **Rail:** Right-side rail (RTL-correct), top block saturated purple with white wordmark +
  store switcher (name bold, ID `P0296059` small beneath — Latin/digits isolated cleanly),
  then light rail body with grouped sections (الطلبات / التسويق / المدفوعات), section labels
  12px grey, items 15px with outline icons on the **right** (start side), count badges
  (`99+`, `12`) as grey circles on the **left** (end side). Active = purple text + icon.
- **Type:** «لوحة التحكم» ~32px extra-bold, metric label grey with ⓘ, value ~36px extra-bold
  with currency glyph, delta `↖ 24.6%` green + «عن الشهر الماضي» grey. Western digits even in
  Arabic UI (their choice; ours is Arabic-Indic by owner rule — see §3.3 for making that work).
- **Data viz:** Thick purple line + pale fill vs dashed grey previous period; y-axis labels on
  the **right** (start side in RTL), x labels «١٢ صباحا» style under. Purple underline marks the
  selected metric in a metric strip.
- **Materiality:** Marketing crop on mint, but the product itself: white + light grey + one
  saturated brand colour confined to rail header + chart + active states.
- **Take:** this is the closest living proof for our shell: **saturated dark rail header block +
  light rail body + grouped Arabic nav + badges at inline-end**; metric strip with underline
  selection; axis-on-start-side. **Don't take:** purple/mint, sparkle brand shapes, `K`
  abbreviation with Arabic (٣٨١٫٢ ألف must be written as a word or full number — never `K`).

### 2.8 Salla Arabic analytics (06) — Arabic ledger rows, and a warning
- **Good:** Sales breakdown is a true ledger: label right, value, delta % with red down-arrow,
  hairline rows, **صافي المبيعات total row on a grey band** at the bottom. Report-type selector
  = outlined buttons, selected = teal outline + teal text (no fill). Print button top-left
  (inline-end) — merchants print.
- **Warning:** The rest is washed-out: pale blue area chart with dot markers on every point,
  mint filled button, huge empty white areas, English date range `June 6, 2023 - July 5, 2023`
  inside Arabic UI, Western digits, `رس` suffix floating. It reads "translated template".
- **Take:** ledger breakdown + total band; outline-selected state; print as first-class.
  **Don't take:** pastel chart, mixed-language chrome, dot-per-point markers.

### 2.9 STC Pay (07, 2018) — anti-pattern: gradient + emptiness
- Full-screen purple→pink gradient, balance `100` with `.00` demoted (good trick, Mercury-like),
  two translucent buttons, one transaction row, then 40% empty gradient. Bottom nav with raised
  centre QR button. Dated because: gradient as material, translucency, no data density, Latin
  transaction string truncated (`INCOMING TRANSFE/…`).
- **Take:** only the demoted fraction and raised-centre-action idea (voice button could earn
  that spot on mobile). **Don't take:** everything else. This is what "fintech premium" looked
  like before restraint won.

### 2.10 Wio (14) — big balance, quiet bars
- **Type:** Greeting 24px with name in brand purple, "Current balance" 14px, `50,324` ~40px
  light with `AED` small raised — same demotion trick for currency. Icon rail (narrow, icons
  only, active = purple + dot). Assistant cards right: amount large, label small caps, arrow.
- **Data viz:** Paired bars (purple vs light grey) per month, no axis except month labels,
  rounded bar tops. Instantly readable, zero chartjunk.
- **Take:** currency/unit demotion (`جرام` small beside big grams; `جنيه` small beside big EGP);
  paired-bar grammar for «داخل/خارج بالجرام» per day; narrow icon rail as tablet option.
  **Don't take:** assistant-card upsell pattern; English-first.

### 2.11 Lean (10) — authorisation as a ceremony
- Payouts table: checkbox rows, bank + IBAN muted beneath, amount, date, status chip; one blue
  "Authorize (4)" button. The modal: «Authorize this payout», amount `AED 8,595.52` huge,
  arrow down, `24 Unique destinations`, one blue button. **Irreversible action = amount +
  consequence + one button, nothing else on screen.**
- **Take:** exactly this for تقفيل اليومية / اعتماد خصم / حذف: a confirmation sheet that shows
  the grams and pounds at stake in display type, the consequence in one line, one primary
  action. **Don't take:** developer-console density/language; tiny 11px table text.

### 2.12 FawryPay merchant (13) — the Egyptian legacy admin we must beat
- Dark teal/black right rail with white Arabic items (RTL-correct placement), but: cramped
  12px text, yellow/blue/red buttons competing, status as saturated cyan pills repeated down
  the column, reference numbers in dark chips, dates Western `06/27/2019`, mixed Latin names.
  It is *functional* and merchants use it — that is the bar for familiarity, and the warning
  for craft.
- **Take:** dark right rail is already familiar to Egyptian merchants — we won't scare anyone
  with it. Reference-number column first (start side) matches دفتر habit. **Don't take:**
  pill-per-row status (use dot+word, colour only when exception), competing button colours,
  tiny type.

### 2.13 Square POS (08) + payment sheet (16) — the till grammar
- **Layout:** Left ~65% = tappable grid (photo tiles, colour tiles with initials `Co`/`Wa`,
  grey icon tiles for Gift Cards/Rewards/Discounts, **empty slots shown as empty grid cells** —
  the grid structure is visible even when unfilled). Right ~35% = white ticket: customer name,
  line items with price right, subtotal/tax/discount/total ruled rows, then a **full-bleed
  blue Charge bar** with the amount inside the button (`Charge $59.10`). Bottom: black nav bar.
- **Payment sheet:** Total centred at top, `Split` top-right; **cash denominations as big
  tappable amounts** ($13.80 exact / $14 / $15 / $20 / Custom); card row; other methods as
  list rows. Section labels small caps grey.
- **Type:** 15–17px tile labels, ticket 15px, total bold. Nothing under 13px. Built for
  standing, glancing, tapping with a customer watching.
- **Take:** grid+ticket split; amount-inside-the-primary-button («ادفع ٤٥٬٢٠٠ جنيه»);
  denomination quick-tap for cash («المبلغ بالظبط» + round-ups); split-payment as a first-class
  button, not a form; black bottom bar as anchor on tablet. **Don't take:** blue; initials
  tiles for gold (we have photos); salon taxonomy.

### 2.14 Jewelia jewellery POS (12) — photo-first dark till, with flaws
- **Layout:** Three columns: catalogue grid (photo tile = big square photo, name, SKU grey,
  price bold, "In Stock" green) / cart (thumb, name, SKU, qty stepper, line total; adjustments
  ledger; Total ~24px; full-width sage-green `Charge $11,980.61`; secondary "Save for Later") /
  customer panel (avatar initials, lifetime value, **outstanding balance in amber with ⚠**,
  recent orders ruled rows, notes).
- **Materiality:** Very dark navy-black, panels separated by hairlines, photos carry all the
  colour and luxury. The gold in the photos glows *because* the chrome is dark and matte.
- **Flaws to avoid:** every product name truncated (`14K Gold Ameth…`) — useless; notes panel is
  a dumped paragraph; category tabs inconsistent caps; customer panel steals width from the
  ticket; qty steppers for unique pieces (gold pieces are qty=1, always).
- **Take:** **dark till + real piece photography** is the premium signal for jewellery; amber
  outstanding-balance warning in customer context; adjustments as ledger rows above total;
  charge-button-with-amount. **Don't take:** truncation (Arabic names wrap to 2 lines instead),
  notes dump, three equal columns (ticket must dominate), steppers.

### 2.15 Swiss editorial (09) + Swissra Arabic (17) — the 30.html lineage
- **09:** Pure white, black type, one accent: none. Index rows = small grey category label /
  small B&W photo / year small above huge name (~44px medium, tight leading). Header = wordmark
  left, section centre, list title, hamburger — spread across the full width on a strict grid.
  Hierarchy is **size + position only**; no cards, no borders, no colour. Rows breathe
  (~120px) because it's an index, not a tool.
- **17:** Arabic set huge and vertical over a duotone photo, numerals `1928` cropped by the
  page edge, one hairline rule + tiny footer labels. Proves Arabic display type can carry a
  Swiss grid with the same confidence as Helvetica — **if** letter-spacing is 0 (Arabic joins;
  tracking tears words apart) and hierarchy comes from scale/weight.
- **Take:** the command centre's hero zone should borrow this: shop name / date / gram balance
  set editorially on the paper background with hairline rules, *not* inside a card; oversized
  Arabic-Indic numerals as the visual event (they are beautiful glyphs — ٢١, ١٨, ٢٤ as karat
  markers at display size); B&W/duotone treatment for any decorative imagery.
  **Don't take:** index-level sparseness for work surfaces; vertical Arabic text in a tool.

### 2.16 The real Egyptian gold shop (18) — material truth
- Dark brown/black wood counters, brass trim, glass vitrines, warm LED strips, neon Arabic
  calligraphy sign, white busts/stands, and **extreme density of glittering stock** — bangles
  in rows on rods, earring boards grid-full. The premium feeling is: dark matte surround +
  warm light + dense real gold. The دفتر/notebook sits on the counter next to the scale.
- **Take:** our dark anchor should be **deep green-black/brown-black matte** (vitrine wood),
  accent light warm (brass `#B08A2E`-family, used like LED strip: thin lines, active states,
  the price ticker), photography of pieces on dark or white stands, density of stock shown as
  a full grid (an empty-looking inventory reads as a poor shop). **Don't take:** neon, chandelier
  kitsch, glass reflections as UI gloss.

---

## 3. Transferable rules for «الميزان»

### 3.1 Material system: paper ledger + vitrine-dark anchor (not full dark, not all beige)
- **Command centre (owner):** paper `#F5F4F0` page, **white ledger plane** for the main
  content (Ramp/Stripe), and a **dark rail** in deep green-black derived from `#2F6B4F`
  (e.g. `#16241C`–`#1C2E23` family, final value to be tuned on screen) with warm off-white
  text. This keeps 30.html's identity, adds the missing anchor, and matches both Tamara's
  saturated rail and the vitrine wood. Green `#2F6B4F` itself becomes the *action* colour
  (primary buttons, active states, money-in), not a background wash.
- **Till (counter):** darker than the dashboard — Jewelia/Square lesson. Dark surround makes
  piece photos and the total glow, hides counter glare/fingerprints, and signals "this is the
  machine, that is the office". Ticket itself stays **white** (customer reads it like paper;
  it previews the printed فاتورة).
- **Price ticker:** a thin dark strip (top of dashboard, persistent on till) with brass/amber
  numerals: «عيار ٢١ بيع ٦٬٤٥٠ · شراء ٦٬٣٨٠ · آخر تحديث ٦:٤٥». Like the LED board in the shop
  window. This is the one place brass lives; everywhere else brass is hairlines/active ticks.
- **Colour budget:** ink, paper, white, dark green-black, action green, brass (ticker + tiny
  accents), red **only** for loss/exception, amber **only** for outstanding/attention. No
  pastel tiles. No peach/mint/lavender. If a colour isn't in that list, it doesn't ship.
- **Radius hierarchy:** tables/lists `0` (full-bleed, hairlines); inputs/buttons/chips `10–12`;
  cards `16`; **one** hero sheet may keep 30.html's `22`. Pills only for: count badges and
  the voice button. Nav items are rows, not pills.
- **Shadows:** almost none. Separation = hairline + plane change (paper→white→dark). One soft
  shadow allowed: modal/confirmation sheet (Lean) and the floating voice button.

### 3.2 Type scale (IBM Plex Sans Arabic, letter-spacing always 0)
Arabic has no uppercase and no tracking: label hierarchy = size + weight + colour + a hairline
rule above the label (Swiss), never letterspaced caps. Line-height ≥1.6 body, ≥1.4 display
(Arabic ascenders/diacritics clip at Latin leading).

| Role | Size/weight | Use |
|---|---|---|
| Display numeral | 56–72 / 600 | Net gram position, till total |
| Page title | 28–32 / 700 | «لوحة المعلم», «الكاشير» (editorial, on paper, no card) |
| Section head | 20 / 700 | «ميزان النهاردة» |
| Card/ledger title | 15–16 / 600 | + insight line 13 grey beneath (Ramp) |
| Body / table cell | 15 / 400–500 | Minimum for counter use |
| Meta / label | 13 / 500 grey | timestamps, units, column heads |
| Micro | 12 / 500 grey | only timestamps/IDs — never money |

- **Demotion trick everywhere** (Mercury/Wio): integer large, fraction `٫٥٠` at ~55% size;
  unit (`جرام` / `جنيه` / `عيار`) small grey beside the number, never same size.
- Weights: 400/500/600/700 only. No light weights for Arabic at UI sizes.

### 3.3 Arabic-Indic digits that behave like tabular data
Owner rule is absolute: ٠١٢٣٤٥٦٧٨٩ everywhere, including inputs' display, ticker, print.
Make it work like Stripe/Attio numbers:
- Route **every** number through one formatter (`Intl.NumberFormat('ar-EG')` → ١٬٢٣٤٫٥٠);
  never hand-build digit strings. Grouping separator `٬`, decimal `٫`.
- **Verify tabular behaviour in Plex Sans Arabic on screen**; do not assume. If glyphs aren't
  tabular, align money/gram columns by fixed column width + end-alignment (left edge in RTL)
  and decimal-point column via grid, so totals still foot visually.
- Isolate mixed runs (`<bdi>`): piece codes, phone numbers, IDs inside Arabic rows, so
  punctuation/signs don't jump sides. Signed deltas (`+٢٫٤٪`) as isolated LTR islands.
- Chart axes: Arabic-Indic ticks, axis labels on the **start (right) side** (Tamara),
  time reads right→left for "today" (start of day at right) — test with the merchant; if he
  reads price charts LTR from habit, keep time LTR inside the chart only and label clearly.
  This is a test-with-user item, not a guess.
- Never abbreviate with Latin `K/M`. Write ٣٨١ ألف or the full number.

### 3.4 Density: two gears
- **Command centre:** Ramp/Stripe density. Insight-first cards, ranked lists (top customers by
  آجل, slowest pieces), one unboxed hero chart, ledger breakdowns that foot to totals.
  Target: owner answers «كسبنا ولا خسرنا؟ والدهب كام جرام؟» in 3 seconds, details in 30.
- **Till:** Square density. Nothing under 15px, tap targets ≥48px, grid full of pieces,
  ticket always visible with total, primary button full-bleed with amount inside.
- **Tables (inventory/customers/workshops):** Attio density. 44–48px rows, full-bleed,
  sticky header, group bands by karat (Linear), totals footer, status = dot+word,
  exception rows get amber/red text — not coloured pills down the column (Fawry warning).

### 3.5 Data viz grammar (only four chart types, ever)
1. **Today vs yesterday line** (Stripe): grams sold by hour, today green, yesterday grey,
   no fill/gridlines, end dot + current value. Unboxed under the hero numeral.
2. **In/out paired bars** (Wio): grams in (كسر/شراء) vs out (بيع) per day, green vs ink/grey.
3. **Karat composition stacked bar** (Ramp earth tones → our greens/brass/ink): ٢٤/٢١/١٨ share
   of stock grams, labelled directly, no legend hunt.
4. **Ranked ledger list** (Mercury bars / Ramp list): راكد pieces, آجل customers, workshop
   balances — label + bar-with-remainder or amount, sorted, top 5 + «عرض الكل».
No donuts/pies, no smooth fake area curves, no dot-per-point, no 3D, no gradient fills
except a whisper under the hero line if needed. Every chart states freshness («حتى ٦:٤٥ م»).

### 3.6 Imagery
- Piece photography is **data**, not decoration: square crop, consistent background (dark matte
  or white stand — pick one, enforce at capture with a guide overlay), karat + grams + code
  under the photo, never truncated names (wrap 2 lines).
- No stock luxury imagery, no AI gold renders, no gradient hero. If a piece has no photo yet,
  show a **ruled placeholder cell** with its code/karat/grams in type (Square's empty grid
  cell, Swiss index row) — it still looks intentional and tappable.
- Shop identity: one duotone/B&W photo of *his* vitrine may live on the login/empty-shop
  screen (Swiss treatment). Nowhere else.

### 3.7 Empty states & first run
- Vercel restraint + Square structure: keep the grid/table skeleton visible, one sentence
  saying what will appear, one action («ضيف أول قطعة» / «امسح باركود»). No illustrations,
  no mascots, no "لا توجد بيانات" dead ends.
- Empty ticket = ruled receipt lines + total ٠ + «امسح قطعة أو اختار من الشبكة» — the till
  never looks broken/blank in front of a customer.

### 3.8 Layout blueprints

**Command centre 1440 (RTL: rail right):**
```
[dark rail 240] | paper page
  الميزان        |  لوحة المعلم            [ticker strip: عيار٢١ بيع… شراء…]
  لوحة المعلم ●   |  الثلاثاء ٢٣ ديسمبر · محل النور
  الكاشير         |  ─────────────────────────────────────────────
  المخزون والجرد  |  صافي الدهب ١٩١٫٥٢ جرام (display)   ميزان النهاردة +٢٬٠٠١ جنيه
  الزباين         |  [today-vs-yesterday grams line, unboxed, full width]
  الورش والموردين |  ┌ ledger: داخل/خارج بالجرام ┐ ┌ يحتاج قرارك (ranked) ┐
  التقفيل         |  │ rows… total band          │ │ راكد/جاهز/آجل rows   │
  الإعدادات       |  └───────────────────────────┘ └─────────────────────┘
  [المعلم محمود]  |  [karat stacked bar + stock ledger by karat, totals footer]
```
**Till 1440/tablet (dark surround):**
```
[ticker strip dark/brass]
[piece grid 55%: search/scan bar, karat tabs (underline), photo tiles]
[ticket 45% white: customer row, خارج lines, داخل (كسر) lines, ledger
 breakdown وزن×سعر+مصنعية+دمغة/ضريبة, الفرق display, payment quick-taps
 كاش/إنستاباي/كارت/آجل + denomination chips, full-bleed green
 «ادفع واطبع ٤٥٬٢٠٠ جنيه»]
```
**Mobile (owner):** dark top bar + ticker, display gram balance, insight list, bottom nav
(الرئيسية/الكاشير/المخزون/الزباين) with voice as raised centre action (STC lesson, our colours).

---

## 4. Anti-patterns that read as AI-generic (ban list for v2)

1. Beige-on-beige planes with no dark anchor; pastel stat tiles (peach/mint/lavender/sky).
2. Uniform radius-22 on everything; pills for nav/status/filters; floating cards with soft
   shadows on a tinted background (the "SaaS template" silhouette).
3. Stat-tile grids («إجمالي المبيعات» + big number + ↑٪) with no ledger beneath that foots.
4. Donut/pie charts, gradient area charts, sparkline confetti, chart in every card.
5. Icon-in-coloured-circle KPI headers; emoji as icons; outline-icon soup in nav.
6. Paragraphs of explanation inside the UI («الحساب بيتم إزاي؟…») — if it needs a paragraph,
   the layout failed; use ⓘ → sheet, or a formula line in the ledger itself.
7. Empty rounded boxes as empty states; "لا توجد بيانات" with a grey illustration.
8. Truncated names (`غويشة موديل…`) — wrap or shorten the taxonomy, never ellipsis data.
9. Mixed digit systems / Latin `K`, English dates, `EGP` inside Arabic UI; status pill per row.
10. Gradient backgrounds, glassmorphism, neon, gold-gradient text/buttons (gold is in the
    photos and the ticker, never a CSS gradient).
11. Cairo/Tajawal-at-every-weight default Arabic; letter-spaced Arabic labels; light weights.
12. Fake density: many cards, little data. Real density = rows that add up (Attio/Salla ledger).
13. Customer-facing screens showing margin/profit anywhere near the till (trust rule, 02 report).
14. Confirmation dialogs that don't show the amount/consequence in display type (Lean rule).

## 5. QA gate before calling v2 done (screenshot every screen/state/width)
- **Squint test:** at thumbnail size, is there one dark anchor, one display numeral, one green
  action? If everything is mid-beige, fail.
- **Grayscale test:** hierarchy survives without colour (opacity/size/position, Linear rule).
- **3-second test:** owner question answered from hero zone alone.
- **Footing test:** every ledger/table column visibly foots to its total band; decimals align.
- **Customer test:** till total + breakdown readable at arm's length; no margin visible.
- **Digits test:** zero Western digits anywhere (search the DOM), signs/% on correct side,
  codes/phones isolated, no truncation of Arabic names.
- **Empty/full/error states** shot for: ticket, inventory, search-no-result, offline, price stale.
- Widths: 360 / 768 / 1024 / 1440, plus print فاتورة preview.

## 6. Open decisions for the builder (not the owner)
- Exact dark-rail hex (tune `#16241C`–`#1C2E23` against `#2F6B4F` action green + brass ticker
  on a real counter screen in shop lighting).
- Chart time direction (RTL vs merchant habit) — prototype both, test with المعلم.
- Piece-photo background standard (dark matte vs white stand) — decide before data entry,
  enforce with capture guide; retrofitting photos is the expensive path.
- Plex Sans Arabic Arabic-Indic tabular check; if non-tabular, decimal-grid alignment (§3.3).
