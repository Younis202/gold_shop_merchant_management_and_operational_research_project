# 05 — Operational Research & Gold Economics Science for «الميزان»

**Track C deep research, 2026-12-23.** Builds on §6 of `01-tech-lead-domain-architecture.md` and goes much deeper: derivations, worked numeric examples in grams/EGP, and the day-1 instrumentation that makes every later model honest. Arabic-first product: every module ends with the exact plain-Arabic UI presentation. OR advises, the owner (المعلم) decides. No black-box scores, no fabricated precision.

> **Assumptions box (all worked examples).** Illustrative board, labelled as such in-product whenever real board differs: 21k sell ٥٬٦٤٥ EGP/g, buy ٥٬٦٢٥ EGP/g → 24k buy ≈ ٦٬٤٢٩ EGP/g (÷0.875). مصنعية charged ١٥٠ EGP/g, workshop مصنعية ٦٠ EGP/g, دمغة+VAT settlement ≈ ٢٠ EGP/g → net making margin ≈ ٧٠ EGP/g before discount; spread captured ٢٠ EGP/g. Owner cost of capital ٢٪/month (٢٤٪/yr) — an owner-set parameter, never a hidden constant. Open days ٢٦/month. Every number below is recomputed live from the shop's own board/settings in the product; the examples only prove the arithmetic.

---

## 0. Executive verdict

1. **Gold inverts textbook inventory theory.** Salvage value ≈ metal value, so overage cost `c_o` is *not* the purchase price — it is sunk مصنعية + melt/refine loss + capital freeze. That pushes optimal stock **higher** than fashion retail (critical fractile ٠٫٧٦–٠٫٩٠ in §2.2 vs ~٠٫٤ for perishables) — until the capital constraint binds, which in Egypt it does hard. The binding constraint is cash, not shelf space.
2. **The shop is a delta book.** Net fine grams = delta. Every sale without replacement is a short position; every كسر buy is covering. The flagship OR surface is a hedge band in grams with a replacement-gap in EGP and a VaR-style «لو السعر اتحرك» number the owner understands (§3).
3. **Demand is budget-constrained, so grams fall when price rises even if EGP spend holds.** Egyptian evidence: jewellery tonnage fell ~٢٠٪ YoY in Q1 2025 while شبكة weights shrank from ٣٠–٥٠g toward two bands + ring, bands from ٦g toward ٢g [Ahram](https://english.ahram.org.eg/News/553664.aspx). Forecast **grams and pieces separately**; EGP revenue forecasting alone will lie.
4. **Most categories are intermittent.** A model (موديل) sells in bursts with zero days. SES/averages are provably wrong there; Croston/SBA + ADI/CV² classification is the correct science (§7.3).
5. **Forecasting before data is slop; instrumentation is not.** Phase 1 ships capture + two rules (hedge band, راكد detector) + break-even. Everything else unlocks by data maturity (٣٠/٩٠/٣٦٥ days) with backtest gates (§7.1, §13).

---

## 1. Gold economics: the four facts every model must respect

### 1.1 Salvage ≈ metal, margin = مصنعية + spread
A piece's recoverable floor is melt value `net_g × board_buy(karat) − refining/assay`. What is at risk in a stocking decision is only the non-metal part: مصنعية paid, دمغة, stone value not recovered, and the time-value of frozen capital. Profit decomposition (from 01 §1.11) is therefore the OR objective function: maximise **making margin + spread captured per gram of capital per day**, never EGP revenue, never revaluation.

### 1.2 Delta in fine grams
`Δ = net_fine_g = owned_fine − owed_fine` (custody أمانات excluded). P&L sensitivity: `dValue = Δ × dP₂₄`. This is exactly a dealer's delta; large jewellers hedge ~٩٥–١٠٠٪ of inventory delta financially and report only operating profit [ICRA](https://www.icra.in/Research/ViewResearchReport/gold-price-correction-to-exert-differential-credit-pressures-on-jewellery-retailers-depending-on-hedging-practices/7261). A single Egyptian shop cannot (and should not) trade derivatives; its hedge is **physical replacement discipline** — same grams back in via كسر/workshop/bars. The system quantifies the exposure; it never gives speculation advice.

### 1.3 Budget-constrained demand → weight elasticity
Customers arrive with an EGP budget (شبكة budget, gift budget); grams bought ≈ budget ÷ (board + مصنعية). So `∂ln(grams)/∂ln(board) ≈ −1` mechanically for budget buyers, before any preference effect, while piece count may hold if lighter designs exist [Ahram](https://english.ahram.org.eg/News/553664.aspx); [Empire of Gold](https://empireofgold.co/articles/How-Read-Gold-Market-Movements-Egypt-Seasonality-Unexpected-Demand-Factors). Consequence: assortment must include **lightweight price-point pieces** (٢–٣g bands) as a deliberate ladder, and forecasting must model grams with board price as a regressor (§7.4).

### 1.4 Local premium and spread are seasonal
Egypt board = global ounce × USD/EGP + local premium; premium/spread widen in wedding/Eid demand [Empire of Gold](https://empireofgold.co/articles/How-Read-Gold-Market-Movements-Egypt-Seasonality-Unexpected-Demand-Factors). Capture board buy/sell history with timestamps from day 1 — spread captured is a profit line and a seasonality signal.

**Day-1 inputs:** board buy/sell per karat with timestamp+actor; per-piece gross/stone/net mg, karat, category, model, intake date, source (workshop/supplier/كسر-resale), مصنعية paid; every sale line مصنعية charged + discount; settlement type per counterparty balance (grams vs fixed-cash).
**UI:** «الجرام هو الأصل، والجنيه ترجمة بسعر النهاردة» on the owner dashboard; profit always shown as three lines: «مكسب المصنعية / فرق البيع والشراء / فرق سعر الدهب (مش مكسب تشغيل)».
**Misleads when:** stone-heavy pieces (salvage ≪ gross value), plated/Chinese-gold lookalikes in كسر, or owed grams actually cash-settled at fixed price.
**Phase:** 1 (it is the data model).

---

## 2. Inventory theory adapted to precious metal

### 2.1 EOQ — derivation and why gold shrinks it
Classic: annual cost `TC(Q) = (D/Q)·S + (Q/2)·H`, derivative zero → `Q* = √(2DS/H)`, ordering cost = holding cost at optimum, cost curve flat near optimum (±٢٠٪ in Q ≈ +٢٪ cost) [EngiLipi](https://engilipi.com/industrial/ie-planning/ie-inventory); [EngineersUniverse](https://engineersuniverse.com/studios/industrial/inventory-management-eoq-guide).

Gold adaptation: `H_g/yr = board_buy_g × cost_of_capital + insurance/security allocation`. With board ٥٬٦٢٥ and ٢٤٪ capital, `H = ١٬٣٥٠ EGP/g/yr` — enormous vs warehousing. `S` = workshop trip + assay + admin per order.

**Worked example (غوايش 21k):** D = ١٬٨٠٠ g/yr, S = ١٬٥٠٠ EGP → `Q* = √(2·1800·1500/1350) = ٦٣ g` per order (~٢٩ orders/yr). If S = ٤٬٠٠٠ (far workshop, assay each time) → `Q* = ١٠٣ g`. Lesson the owner feels: **capital cost, not trip cost, sets lot size; small frequent workshop orders beat big frozen batches** — opposite of grocery intuition. Cap Q* by hedge band (§3), vault/insurance limit, and category display minimum.

- **Decision:** workshop order lot size per category×karat; كسر accumulation batch before sending to melt/refine.
- **Day-1 inputs:** order events (date, grams, category, workshop, trip/admin cost if known), category gram demand, owner cost-of-capital %.
- **UI:** «اطلب حوالي ٦٣ جرام كل مرة — أكتر من كده فلوس نايمة، أقل من كده مشاوير على الفاضي» + sensitivity range, not a point.
- **Misleads when:** مصنعية terms improve with lot size (quantity discount — then compare TC at breakpoints), demand seasonal (use §2.2), or grams are customer-owned custody.
- **Phase:** 2 (needs ٩٠ days demand + order history); show formula with owner inputs in Phase 1 settings only.

### 2.2 Newsvendor for seasonal stocking — derivation
One-shot stock before a season (Eid/wedding): choose Q before demand D. Underage `c_u = p − c` (margin lost per gram short), overage `c_o = c − v` (loss per gram leftover, v = salvage). Marginal gram earns `c_u` with prob `1−F(Q)`, loses `c_o` with prob `F(Q)`; balance → **critical fractile** `F(Q*) = c_u/(c_u+c_o)`, normal demand `Q* = μ + zσ` [Newsvendor](https://mghnasiri.github.io/MathematicalModeling/applications/newsvendor-problem.html); [MetricGate](https://metricgate.com/blogs/newsvendor-model-inventory-optimization/).

**Gold numbers per gram 21k:** `c_u` = making margin ٧٠ + spread ٢٠ + goodwill/stockout ≈ **١١٠ EGP/g**. `c_o` if leftover melts: sunk مصنعية + دمغة − any premium recovered on resale, net ≈ **٣٥ EGP/g** in this example. If held instead, do **not** charge full capital freeze (`5625×2%×3mo ≈ ٣٣٨ EGP/g`) as overage: the alternative to a finished piece is holding the same grams as كسر/bars, so incremental `c_o` vs loose metal = مصنعية layer at risk + style decay ≈ **١٢–٣٥ EGP/g**. Full freeze cost applies only vs holding cash — that is the §3.3 allocation decision, kept separate. This distinction is the whole science: **overstocking finished pieces vs loose metal risks only the مصنعية layer.**

Fractiles: `110/(110+35) = ٠٫٧٦` (z=٠٫٧٠); `110/(110+12) = ٠٫٩٠` (z=١٫٢٩). **Worked example:** Eid season غوايش demand μ=٤٢٠g, σ=١١٠g → Q* = ٤٩٧g (melt-salvage view) to ٥٦٢g (hold-loose view), vs μ=٤٢٠ naive. Fashion retail would stock *below* mean; gold stocks **above** mean — then the cash constraint truncates: `Q_final = min(Q*, cash_available/board)`.

- **Decision:** pre-Eid/pre-wedding stocking grams by category; شبكة set count.
- **Day-1 inputs:** daily gram sales by category, stockout/lost-sale log (§12), season windows, melt recovery actuals.
- **UI:** «موسم العيد: جهّز حوالي ٥٠٠ جرام غوايش. لو خلصت بدري هتخسر مصنعية، ولو زادت هتتسيّح وتخسر المصنعية بس — عشان كده بنزوّد شوية» with μ/σ shown.
- **Misleads when:** demand distribution is bimodal (one شبكة = ٤٠g lump), σ estimated from stockout-censored sales, or board jumps mid-season freezing demand (§7.4).
- **Phase:** 2 with ١ season history shrunk toward owner prior; 3 fully empirical.

### 2.3 Reorder point + safety stock with variable lead time
`ROP = μ_LTD + z·σ_LTD`, `σ_LTD = √(L·σ_d² + μ_d²·σ_L²)` — lead-time variance usually dominates [EngiLipi](https://engilipi.com/industrial/ie-planning/ie-inventory); Monte Carlo on empirical LTD beats normal formula when demand is lumpy (formula targeted ٩٥٪, delivered ٩٢٫٩٪ in simulation study) [Chmltech](https://www.chmltech.com/post/beyond-the-formula-setting-safety-stock-with-monte-carlo-simulation).

**Worked example:** category μ_d=٦ g/day, σ_d=٤, workshop L=٧ days, σ_L=٢ → `σ_LTD = √(7·16 + 36·4) = ١٦ g`; ٩٥٪ SS = ٢٦ g; **ROP = ٦٨ g** inventory position (on-hand + on-order − حجز-locked). Periodic review (weekly workshop run): protection interval T+L, `SS = z·σ·√(T+L)` form.

- **Decision:** when to send كسر to workshop / order models; per-workshop reliability score from σ_L.
- **Day-1 inputs:** order issue/return timestamps per workshop (lead time actuals), daily category gram sales, حجز locks.
- **UI:** «غوايش ٢١: فاضل ٥٤ جرام، نقطة الطلب ٦٨ — ابعت للورشة النهاردة» ; workshop card: «ورشة س: بتسلّم في ٧ أيام ±٢».
- **Misleads when:** category taxonomy messy, one-off شبكة inflates σ, workshop lead time correlated with season (all shops order pre-Eid).
- **Phase:** 2; Phase 1 shows days-of-cover only: `on_hand_g / μ_d` «يكفي ٩ أيام».

### 2.4 Pooling & substitution across karats
Same design in 18k/21k, or غويشة sizes: pooled safety stock `σ_pool = √(σ₁²+σ₂²+2ρσ₁σ₂) < σ₁+σ₂`. With ρ≈٠٫٣ substitution, pooling two equal categories cuts SS ~١٩٪. Practical form: stock depth in the fast karat, token presence in the slow, convert via workshop. Also **loose-metal pooling**: holding part of position as كسر/bars (fungible) instead of finished pieces is the ultimate pool — conversion lead time is the cost.
- **UI:** «الدهب السايب بيغطي أي عيار؛ القطع الجاهزة بتغطي موديل واحد بس».
- **Phase:** 3 advisory; data from day 1 (model×karat matrix).

---

## 3. Hedging the gold position, buying كسر, cash vs gold

### 3.1 Hedge band + replacement gap (flagship, Phase 1)
```
Δ_fine = owned_fine − owed_fine            (grams, custody excluded)
band   = [T − w, T + w]  owner-set target T (typical stock), width w (e.g. ±٥٪ or ±٣ days of sales)
gap_g  = T − Δ_fine                          (>0 = short, replace; <0 = long, convert to cash/pieces)
gap_EGP = gap_g × board_buy_24k
```
**Worked example:** T=٩٠٠g fine, Δ=٨٢٠g → short ٨٠g fine = ٩١g 21k-equiv; gap_EGP = 80×6,429 ≈ **٥١٤٬٠٠٠ EGP** to fully replace — shown as grams first: «ناقصك ٨٠ جرام صافي عن مستواك المعتاد — عوّض بكسر أو سبايك قبل ما السعر يتحرك». Replacement sources ranked by all-in cost/g: كسر buy (board_buy − discount captured) < workshop return of own metal < bars (premium) < finished pieces (مصنعية). **كسر buying rule:** buy aggressively when `effective_cost_g = board_buy − discount − assay_risk < replacement_value_g` and Δ below band; stop at band top regardless of «cheap» feeling — price prediction is not a module.

### 3.2 VaR-style band the owner understands
Parametric: `VaR_α,h = Δ × P₂₄ × σ_daily × z_α × √h`. Estimate σ_daily from captured board history (EWMA λ=٠٫٩٤ RiskMetrics-style or plain ٦٠-day stdev of log changes; label estimate). **Worked example:** Δ=٨٥٠g fine, P=٦٬٤٢٩, σ_daily=١٫١٪ (assumption, replaced by shop board history): ١-day ٩٥٪ VaR ≈ **٩٨٬٩٠٠ EGP**; ٧-day ≈ **٢٦١٬٦٠٠ EGP**. UI never says VaR: «لو السعر نزل نزلة وحشة (زي أسوأ ٥٪ من الأيام) مركزك يخسر حوالي ٩٩ ألف جنيه في يوم — ده فرق سعر، مش خسارة تشغيل، وبيتعوض لو رجع». Also show symmetric upside and the *short* version: gap_g × adverse move = extra replacement cost. Historical-simulation VaR (empirical quantiles of board changes) once ≥١٨٠ board days exist — no normality assumption.
- **Misleads when:** board is stale/manipulated, Δ includes cash-settled balances, σ from calm regime. Show σ window + «آخر تحديث للسعر».
- **Phase:** band+gap Phase 1; VaR Phase 2 (needs board history); historical VaR Phase 3.

### 3.3 Cash vs gold allocation
```
liquidity_days = free_cash / avg_daily_outflow (fixed + payables + حجز refunds risk)
gold_share = owned_gold_value_at_buy / (gold + free_cash + good_receivables)
```
حجز deposits are liabilities, never free cash. **Worked example:** free cash ١٨٠٬٠٠٠, outflow ٩٬٥٠٠/day → ١٩ days liquidity. Owner sets floor (e.g. ١٤ days) and gold-share band (e.g. ٧٠–٨٥٪). Decision: melt/sell كسر to cash vs hold; timing supplier cash settlement (pay cash when long gold + low liquidity; settle grams when short). Two-constraint rule displayed as one traffic light with both numbers.
- **UI:** «سيولتك تكفي ١٩ يوم. الدهب ٨٢٪ من رأس مالك» + alert only outside owner bands.
- **Phase:** 1 basic (cash + position), 2 with payables ageing.

---

## 4. مصنعية pricing: elasticity and honest experiments

Elasticity `ε = ∂lnQ/∂ln(making)`; log-log regression `ln Q = a + ε ln(making) + season + board + category` isolates price from season [MBA-training](https://www.mba-training.com/en/lessons/retail-data-retail-pricing-markdown-optimization); Lerner rule `(P−c)/P = −1/ε` bounds optimal markup **inside tested range only** [OmniAtlas](https://omniatlas.ai/subjects/pricing-optimization-and-marketplace-economics/learn). Gold twist: customer sees total ticket; مصنعية is ٢–٣٪ of ticket for heavy 21k, ٥–١٠٪ for light 18k — so مصنعية elasticity is really **discount-salience + trust** elasticity, and conversion (quote→sale) is the outcome, not just units.

**Experiment design that fits one shop:** no randomisation across customers (fairness/reputation). Use **category×week switchbacks**: مصنعية −١٠٪ on سلاسل for ٢ weeks vs matched baseline weeks, pre-registered metric = making margin/day + conversion. **Sample-size reality:** detecting conversion ٣٠٪→٣٦٪ at ٨٠٪ power needs ~٩٦٢ quotes/arm — a single shop needs months; therefore report **Bayesian-shrunk estimates with intervals**, pool across categories, and never auto-change price. **Worked example:** making ١٥٠→١٣٥ (−١٠٪), if ε=−١٫٤ → volume +١٥٫٩٪ (`0.9^-1.4`), margin/g ٧٠→٥٥ (−٢١٪) → total margin ١٫١٥٩×٠٫٧٨٦ = ٠٫٩١ → **loses money** unless conversion/stock-turn effect adds >١٠٪. The system shows this arithmetic before any discount campaign.

- **Decision:** مصنعية ladder by category/karat/weight-band; discount guardrails per salesperson; light-piece price points.
- **Day-1 inputs:** **quote log** (asked price, مصنعية quoted, bought or not, reason) — the single most valuable non-sale event; discount per line with actor; board at quote time.
- **UI:** «خصم المصنعية ١٠٪ محتاج مبيعات تزيد ٢٧٪ عشان يعوّض — آخر مرة زادت ٩٪ بس» (break-even lift = margin_old/margin_new − 1).
- **Misleads when:** season/board confound, salesperson steering, quote log gamed. Guard: actor-level conversion outliers flagged (§10).
- **Phase:** quote log Phase 1; elasticity report Phase 2 (٩٠ days); switchback planner Phase 3.

---

## 5. Assortment: ABC/XYZ by gram turnover + GMROI

ABC by **making-margin contribution** (not revenue — revenue is mostly metal pass-through), cumulative ٧٠/٢٠/١٠ owner-tunable; XYZ by CV=σ/μ of weekly gram demand (X<٠٫٥, Y ٠٫٥–١, Z>١ for weekly retail; textbook monthly bands are tighter — state bands in UI) [MerchPedia](https://merchpedia.org/en/learn/abc-and-xyz-assortment-analysis/). GMROI adapted: `making_margin_yr / avg_inventory_value_at_buy_board`. **Worked example:** category margin ٤٢٠٬٠٠٠/yr on avg stock ٢٬٨٠٠٬٠٠٠ → GMROI ٠٫١٥ — compare vs cost of capital ٠٫٢٤: **this category destroys value** unless it pulls شبكة traffic (attach rate captured via basket lines). Turnover_g = grams sold/yr ÷ avg grams stocked; days-of-cover = ٣٦٥/turnover.

Policy matrix (plain Arabic): AX «حافظ عليه دايمًا»، AZ «مهم بس متقلب — اطلب بحساب»، CZ «بيجمّد فلوس — قلّل أو سيّح». Reclassify quarterly; new models get grace period (no C label before ٩٠ days or one season).
- **Day-1 inputs:** piece intake/sale timestamps, category/model taxonomy disciplined at intake, basket linkage.
- **Misleads when:** stockout-censored demand (correct by in-stock days), شبكة set counted as pieces not grams, price-level change inflates EGP margin share (use grams + margin/g).
- **Phase:** 2 (٩٠ days); Phase 1 shows age + turnover raw.

---

## 6. Dead stock (راكد): melt vs discount vs exchange-push

Flag: `age > k × category median days-to-sell` (k=٢ default) or no movement ١٢٠ days, exempt seasonal شبكة before wedding season. Frozen capital `= net_g × board_buy + sunk making`; freeze cost/month `= frozen × cost_of_capital_monthly`. **Worked example:** ١٢g 21k piece: frozen = ٦٧٬٥٠٠ + sunk ~٧٢٠; freeze ≈ **١٬٣٥٠ EGP/month** — the number that makes owner act.

**Liquidation decision (compare expected values):**
```
EV_discount = P(sell in 60d | −x% making) × (making_after_discount) − freeze_60d
EV_melt     = −sunk_making − refining + redeploy_return (capital into AX category GMROI)
EV_exchange = P(push in تبديل) × (making preserved) − freeze
choose max; markdown cadence: −٢٥٪ making → −٥٠٪ → melt, each step ٣٠–٤٥ days (markdown optimisation: balance early-cut margin loss vs end-of-season salvage) 
```
Markdown science: price path maximising revenue under inventory + demand(price,time,stock) with broken-assortment effect [Vakhutinsky](https://www.researchgate.net/profile/Andrew-Vakhutinsky/publication/263328366_Markdown_optimization_with_an_inventory-depletion_effect/links/59a98d72a6fdcce55a2fc4ee/Markdown-optimization-with-an-inventory-depletion-effect.pdf). Gold salvage floor makes deep markdowns rarely optimal beyond مصنعية → **never discount metal below board; discount مصنعية to zero, then melt.**
- **UI:** «القطعة دي نايمة ٧ شهور وبتكلفك ١٬٣٥٠ جنيه في الشهر. جرّب خصم نص المصنعية شهر، لو ما اتباعتش سيّحها وحرّر ٦٧ ألف».
- **Day-1 inputs:** intake date, display location, price/making change history, melt actual recovery.
- **Phase:** detector Phase 1; EV recommender Phase 2.

---

## 7. Demand forecasting by data maturity

### 7.1 Maturity ladder (hard gates, backtested)
| Data | Honest method | Output |
|---|---|---|
| ٠–٣٠ days | Owner prior + days-of-cover; **no forecast claim** | «لسه بنتعلم مبيعاتك» |
| ٣٠–٩٠ | EWMA level per category (grams/day) + day-of-week index shrunk to ١ | range, not point |
| ٩٠–٣٦٥ | Theta/ETS combination (equal-weight) per category; SBA for intermittent models | forecast + interval + MASE vs naive |
| ٣٦٥+ | + Hijri event windows, board-price regressor, seasonal indices | pre-season stocking plan (§2.2 inputs) |

Evidence: forecast combinations beat single methods; Theta best single, ML worst on short series; MASE<١ vs naive is the ship gate [IJ CISIM 2026](https://cspub-ijcisim.org/index.php/ijcisim/article/download/6221/5192/12972); inventory performance, not just accuracy, is the criterion [Petropoulos et al.](http://orca.cf.ac.uk/109815/1/IJF%202018%20M3%20inventory%20%28post-print%29.pdf). Rolling-origin backtest monthly; if MASE≥١, fall back to naive and say so.

### 7.2 Hijri seasonality done right
Ramadan/Eids drift ~١١ days/yr vs Gregorian; index features by **distance to event** (days to Ramadan, Ramadan phase, last-١٠-days, days since Eid), never month-of-year [DemandLabs](https://demandlabs.io/blog/ramadan-demand-forecasting); [TRM](https://trmtelcocloudai.com/handling-holidays-and-events-ramadan-eid/). Phases for gold (hypotheses to learn, labelled): pre-Ramadan saving/bars, Ramadan evenings jewellery, last-١٠-days Eid gifting peak, post-Eid trough, summer wedding شبكة peak, Eid al-Adha secondary. Seasonal index shrunk: `index_shrunk = 1 + (index_raw−1)·n/(n+κ)`, κ≈٢ seasons — first year barely moves from ١.
- **Day-1 inputs:** Hijri date stored on every event (compute, don't ask), event-window table maintained centrally, open/closed days.
- **UI:** «قبل العيد بـ٣ أسابيع مبيعات الغوايش عندك بتزيد حوالي ٤٠٪ (من موسم واحد بس — لسه بنتأكد)».

### 7.3 Intermittent models: Croston/SBA
Classify by ADI (avg inter-demand interval) + CV² of nonzero sizes; cutoffs ADI ١٫٣٢, CV² ٠٫٤٩ → smooth/erratic/intermittent/lumpy [QuantLabs](https://quantlabs.co/draft/forecast/intermittent/). SBA: smooth size ẑ and interval p̂ separately, forecast `(1−α/2)·ẑ/p̂` correcting Croston's upward bias [MetricGate SBA](https://metricgate.com/docs/syntetos-boylan-approximation/). **Worked example:** model sells ١٤g every ٣٫٥ days avg, α=٠٫١٥ → SBA = ٠٫٩٢٥×١٤/٣٫٥ = **٣٫٧ g/day**. Use for model-level ROP; category level usually smooth enough for ETS.
- **Misleads when:** obsolescence (model dead — SBA keeps forecasting; add TSB-style decay / age cap), promotions unlogged.

### 7.4 Board-price effect + censored demand
Regress `ln(grams_day) ~ ln(board) + event windows + dow` per category; expect coefficient ≈ −٠٫٥…−١٫٢ (budget effect §1.3) — estimate, don't assume. Correct stockout censoring: demand = sales on in-stock days scaled, plus quote-log lost sales. Without quote log + stockout flags, every forecast is biased low for winners and high for losers.
- **Phase:** 3 (needs price variation + ٣٦٥ days); capture from day 1.

---

## 8. Queueing: counter staffing (Erlang C)

M/M/c: offered load `a = λ/μ`, utilisation `ρ = a/c`, P(wait) Erlang C, `Wq = C/(cμ−λ)`, Little `Lq = λWq` [EngiLipi queueing](https://engilipi.com/industrial/ie-operations-research/ie-queueing); [Vizitor Erlang C](https://vizitorapp.com/tools/queue-wait-time-calculator/). **Worked example:** peak λ=٩ customers/hr, service ١٢ min (μ=٥/hr): c=٢ → ρ=٠٫٩٠, P(wait)=٠٫٨٥, **Wq≈٥١ min** (collapse); c=٣ → ρ=٠٫٦٠, P(wait)=٠٫٣٥, **Wq≈٣٫٥ min**. Waiting explodes like ρ/(1−ρ) — the third person at peak is not luxury. Kingman correction: service variability (شبكة negotiation vs quick كسر buy) multiplies wait by `(ca²+cs²)/2` — separate quick lane (كسر/سعر/إصلاح استلام) from شبكة lane.
- **Decision:** shift roster by hour×season; when owner must be on counter; appointment slots for شبكة in season.
- **Day-1 inputs:** transaction start/end timestamps + type (service time by type), quote timestamps (arrivals incl. non-buyers), staff on shift.
- **UI:** «الخميس ٧–٩ بالليل: بياعين اتنين مش كفاية، الزبون هيستنى ساعة. تلاتة يخلوها ٤ دقايق».
- **Misleads when:** arrivals bursty (family groups), service interrupted by weighing/negotiation, balking unlogged.
- **Phase:** 2 (٩٠ days timestamps); Phase 1 captures timestamps silently.

---

## 9. Break-even grams/day

```
contribution_g = making_margin_g + spread_captured_g − variable_cost_g (payment fees, packaging)
BE_g_month = fixed_monthly / contribution_g ;  BE_g_day = BE_g_month / open_days
```
**Worked example:** fixed ٨٥٬٠٠٠ EGP/mo (rent+salaries+utilities+system), contribution ٩٥ EGP/g → BE = ٨٩٥ g/mo ≈ **٣٤ g/day**. Dashboard: «النهاردة بعت ٤٢ جرام، نقطة التعادل ٣٤ — فوقها بـ٨ جرام (حوالي ٧٦٠ جنيه مكسب تشغيل)». Owner salary/drawings included or explicitly excluded — label which. Revaluation never in contribution. Sensitivity: مصنعية −١٠ EGP/g → BE rises to ٤٠ g/day — show slider.
- **Day-1 inputs:** fixed cost register (owner-entered, monthly), variable fees per payment method.
- **Phase:** 1.

---

## 10. Shrinkage control: SPC on closing variance

Daily closing variance `x_t` = counted grams − book grams (per karat, fine-equiv) and cash variance. Shewhart catches big jumps; **EWMA** `E_t = λx_t + (1−λ)E_{t−1}`, limits `μ0 ± Lσ√(λ/(2−λ))` catches small persistent drift (weight shaving); **CUSUM** accumulates deviations for shift detection [SPC slides](https://eclass.aegean.gr/modules/document/file.php/SAS-PMS374/Slides/SPC_slides_8.pdf). **Worked example:** σ_closing=٠٫٠٤g, λ=٠٫٢ → σ_EWMA=٠٫٠١٣g; persistent −٠٫٠٥g/day leak crosses ٣σ_EWMA limit in ~٤–٥ days vs weeks by eye. Attribute by shift/actor/category (Pareto: few SKUs/shifts drive most shrinkage) [AskBiz](https://askbiz.co/es/academy/shrinkage-estimation-pos-inventory-discrepancy). **Framing is protection, not accusation:** «في فرق صغير بيتكرر في تقفيل الوردية المسائية — راجع الميزان والترحيل» with drill-down to documents; false-alarm budget set (ARL₀) so it cries wolf ≤١×/quarter.
- **Day-1 inputs:** closing counts by actor/shift, scale ID + calibration log, tag-vs-scale delta per sale, discount/void/reversal events with actor.
- **Misleads when:** scale drift, stone-weight estimation noise, جرد counting error — hence calibration + recount workflow before any human conclusion.
- **Phase:** variance log Phase 1; EWMA/CUSUM Phase 2 (٦٠ closings baseline).

---

## 11. Simulation / what-if design

Monte Carlo over joint uncertainty: demand (empirical bootstrap by category×event-window), board price (bootstrap board log-changes, preserving fat tails), workshop lead time (empirical per workshop). Policies compared: stocking Q, hedge band width, مصنعية level, discount cadence. Outputs as **percentiles** (P١٠/P٥٠/P٩٠ making margin, stockout prob, cash minimum), tornado sensitivity ranking drivers [Umbrex](https://umbrex.com/resources/inventory-management-playbook/scenario-planning-and-sensitivity-analysis/); [Chmltech MC safety stock](https://www.chmltech.com/post/beyond-the-formula-setting-safety-stock-with-monte-carlo-simulation). ١٠٬٠٠٠ runs, seeded, reproducible; every what-if screen shows assumptions + «دي محاكاة على بياناتك، مش وعد». Preset scenarios owner actually asks: «لو السعر طلع ١٠٪؟» «لو جهزت للعيد بزيادة ٢٠٪؟» «لو المصنعية نزلت ١٥ جنيه؟» «لو الورشة اتأخرت أسبوع؟».
- **Phase:** 3; deterministic sensitivity tables Phase 2.

---

## 12. Day-1 instrumentation list (capture or lose forever)

**Every event:** UUID, tenant/branch, timestamp (device+server), actor+role, shift, document type, reversals link. **Board:** buy/sell per karat, source, actor, effective-from. **Piece:** tag ID, model, category, karat, gross/stone/net mg, photo, intake date/source, مصنعية paid, دمغة, location, status history. **Sale/quote:** lines (piece, net mg, board snapshot, مصنعية quoted/charged, discount+actor), tender split, quote outcome+reason, start/end time, tag-vs-scale delta. **كسر buy:** seller record (minimised PII), assay result, disposition (melt/resale), price vs board. **Workshop/supplier:** issue/return grams+money, promised vs actual date, فاقد, settlement type. **حجز/أمانات:** deposit, lock, price-fix terms, custody in/out. **Closing:** cash count, gram count per karat, variance, actor, scale ID. **Costs:** fixed register, payment fees, order trip costs. **Context:** Hijri date, event window, open/closed, stockout flag per category-day, staff roster. **Owner parameters:** cost of capital, hedge target/band, liquidity floor, service level, راكد k — all versioned.

Rule: if a field needs owner typing beyond the natural document flow, it will not survive — derive it (Hijri, board snapshot, timestamps) or make it one tap (quote outcome).

---

## 13. Phase map + validation governance

| Phase | Ships | Gate |
|---|---|---|
| 1 | Instrumentation (§12), hedge band+gap, راكد detector+freeze cost, break-even, days-of-cover, variance log | ١٤ days parallel run, closing <١٥ min |
| 2 | ROP/SS, EOQ lots, ABC/XYZ+GMROI, VaR band, EWMA shrinkage, queueing roster, elasticity report, melt/discount EV | ٩٠ days data, backtest MASE<١ where forecast |
| 3 | Newsvendor seasonal plans, Hijri+price forecasting, SBA model-level, switchback pricing, Monte Carlo what-if, pooling | ٣٦٥ days / ١ full season cycle |

Every model card in-product: inputs, formula in plain Arabic, data window, last backtest score, «إمتى الرقم ده يضللك». Model changes versioned; owner can always see raw grams behind any recommendation. Success = owner acts on alerts same-day, راكد grams down quarter-on-quarter, replacement gap closed within ٤٨h, closing variance explained to the mg.

## Sources
Inventory/newsvendor/EOQ/ROP: [Newsvendor](https://mghnasiri.github.io/MathematicalModeling/applications/newsvendor-problem.html) · [MetricGate](https://metricgate.com/blogs/newsvendor-model-inventory-optimization/) · [EngiLipi inventory](https://engilipi.com/industrial/ie-planning/ie-inventory) · [EngineersUniverse EOQ](https://engineersuniverse.com/studios/industrial/inventory-management-eoq-guide) · [MC safety stock](https://www.chmltech.com/post/beyond-the-formula-setting-safety-stock-with-monte-carlo-simulation)
Assortment/forecasting: [MerchPedia ABC-XYZ](https://merchpedia.org/en/learn/abc-and-xyz-assortment-analysis/) · [Croston/SBA](https://quantlabs.co/draft/forecast/intermittent/) · [SBA](https://metricgate.com/docs/syntetos-boylan-approximation/) · [Theta/ETS combination](https://cspub-ijcisim.org/index.php/ijcisim/article/download/6221/5192/12972) · [Inventory performance of forecasts](http://orca.cf.ac.uk/109815/1/IJF%202018%20M3%20inventory%20%28post-print%29.pdf) · [Ramadan forecasting](https://demandlabs.io/blog/ramadan-demand-forecasting) · [Hijri holiday windows](https://trmtelcocloudai.com/handling-holidays-and-events-ramadan-eid/)
Pricing/markdown: [Elasticity practice](https://www.mba-training.com/en/lessons/retail-data-retail-pricing-markdown-optimization) · [Lerner rule](https://omniatlas.ai/subjects/pricing-optimization-and-marketplace-economics/learn) · [Markdown optimisation](https://www.researchgate.net/profile/Andrew-Vakhutinsky/publication/263328366_Markdown_optimization_with_an_inventory-depletion_effect/links/59a98d72a6fdcce55a2fc4ee/Markdown-optimization-with-an-inventory-depletion-effect.pdf)
Gold economics: [Ahram Egypt demand/lightweight shift](https://english.ahram.org.eg/News/553664.aspx) · [Egypt seasonality/premium](https://empireofgold.co/articles/How-Read-Gold-Market-Movements-Egypt-Seasonality-Unexpected-Demand-Factors) · [ICRA hedging/credit](https://www.icra.in/Research/ViewResearchReport/gold-price-correction-to-exert-differential-credit-pressures-on-jewellery-retailers-depending-on-hedging-practices/7261)
Queueing/SPC/simulation: [Erlang C](https://engilipi.com/industrial/ie-operations-research/ie-queueing) · [SPC EWMA/CUSUM](https://eclass.aegean.gr/modules/document/file.php/SAS-PMS374/Slides/SPC_slides_8.pdf) · [Shrinkage attribution](https://askbiz.co/es/academy/shrinkage-estimation-pos-inventory-discrepancy) · [Scenario/sensitivity](https://umbrex.com/resources/inventory-management-playbook/scenario-planning-and-sensitivity-analysis/)
