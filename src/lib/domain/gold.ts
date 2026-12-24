// ── Domain core: الميزان ─────────────────────────────────────────────────────
// Invariants (from research 01 §5.5): weight = integer milligrams, money =
// integer piasters. Never float for money/weight. Grams first, money second.

export type Karat = 24 | 21 | 18 | 14;

/** Purity in per-mille (‰). 21k = 875‰, 18k = 750‰, 14k ≈ 583‰, 24k ≈ 999‰. */
export const PURITY_PERMILLE: Record<Karat, number> = {
  24: 999,
  21: 875,
  18: 750,
  14: 583,
};

export const KARATS: Karat[] = [24, 21, 18, 14];

export function isKarat(n: number): n is Karat {
  return n === 24 || n === 21 || n === 18 || n === 14;
}

/** Fine (pure) gold content of a net weight, integer mg, rounded half-up. */
export function fineMg(netMg: number, karat: Karat): number {
  return Math.round((netMg * PURITY_PERMILLE[karat]) / 1000);
}

/** 21k-equivalent weight (workshop settlement unit in Egypt), integer mg. */
export function equiv21Mg(netMg: number, karat: Karat): number {
  return Math.round((fineMg(netMg, karat) * 1000) / PURITY_PERMILLE[21]);
}

/** Signed variants: convert the magnitude, keep the sign (Math.round alone
 *  rounds −x.٥ toward +∞, which would make −١٨ عيار ≠ −(١٨ عيار)). */
export function signedFineMg(deltaMg: number, karat: Karat): number {
  return Math.sign(deltaMg) * fineMg(Math.abs(deltaMg), karat);
}
export function signedEquiv21Mg(deltaMg: number, karat: Karat): number {
  return Math.sign(deltaMg) * equiv21Mg(Math.abs(deltaMg), karat);
}

// ── Counterparty (workshop/supplier) gram balance ────────────────────────────
// Movements carry their own karat. Raw milligrams of different karats must
// NEVER be summed and labelled ٢١ — ١٠ جرام عيار ١٨ + ١٠ جرام عيار ٢١ is not
// ٢٠ جرام عيار ٢١, it is ١٨٫٥٧١ مكافئ ٢١ / ١٦٫٢٥٠ صافي. Net per karat first
// (one rounding per karat, not per movement), then convert each karat net.

export interface CounterpartyMovementLike {
  karat: number;
  /** Signed from shop perspective: + received (shop owes), − issued. */
  gramsMg: number;
  makingPiasters: number;
}

export interface KaratBalance {
  karat: Karat;
  /** Raw net milligrams at this karat. */
  netMg: number;
  fineMg: number;
  equiv21Mg: number;
}

export interface CounterpartyBalanceSummary {
  byKarat: KaratBalance[];
  /** Net fine (pure) milligrams across all karats. */
  fineBalanceMg: number;
  /** Net 21k-equivalent milligrams across all karats. */
  equiv21BalanceMg: number;
  moneyBalancePiasters: number;
}

export function summarizeCounterpartyMovements(
  movements: CounterpartyMovementLike[],
): CounterpartyBalanceSummary {
  const rawByKarat = new Map<Karat, number>();
  let moneyBalancePiasters = 0;
  for (const mv of movements) {
    if (!isKarat(mv.karat))
      throw new Error(`حركة ورشة بعيار غير معروف (${mv.karat}) — الرصيد مش هيتحسب غلط، راجع الحركة`);
    if (!Number.isInteger(mv.gramsMg) || !Number.isInteger(mv.makingPiasters))
      throw new Error("حركة ورشة بقيم غير صحيحة — راجع الحركة قبل حساب الرصيد");
    rawByKarat.set(mv.karat, (rawByKarat.get(mv.karat) ?? 0) + mv.gramsMg);
    moneyBalancePiasters += mv.makingPiasters;
  }
  const byKarat = [...rawByKarat.entries()]
    .filter(([, netMg]) => netMg !== 0)
    .sort((a, b) => b[0] - a[0])
    .map(([karat, netMg]) => ({
      karat,
      netMg,
      fineMg: signedFineMg(netMg, karat),
      equiv21Mg: signedEquiv21Mg(netMg, karat),
    }));
  return {
    byKarat,
    fineBalanceMg: byKarat.reduce((s, r) => s + r.fineMg, 0),
    equiv21BalanceMg: byKarat.reduce((s, r) => s + r.equiv21Mg, 0),
    moneyBalancePiasters,
  };
}

/** Derive a karat price from the 24k price by purity. Piasters per gram. */
export function priceFrom24(price24PiastersPerGram: number, karat: Karat): number {
  return Math.round((price24PiastersPerGram * PURITY_PERMILLE[karat]) / PURITY_PERMILLE[24]);
}

/** Net weight from gross minus stones and other deductions. All integer mg. */
export function netWeightMg(grossMg: number, stoneMg = 0, otherDeductionMg = 0): number {
  const net = grossMg - stoneMg - otherDeductionMg;
  if (net < 0) throw new Error("الوزن الصافي لا يمكن أن يكون سالبًا — راجع وزن الفصوص والخصومات");
  return net;
}

export interface TaxConfig {
  /** دمغة per gram, piasters. Shop-configurable, never a code constant. */
  damghaPiastersPerGram: number;
  /** VAT rate in basis points (1400 = 14%). Applies to مصنعية tax base only. */
  vatRateBps: number;
  /**
   * Agreed average making charge per gram (piasters) used as the VAT tax base,
   * per karat. Egypt: VAT is settled on agreed averages, not necessarily the
   * shop's actual مصنعية. Missing karat → fall back to actual making charge.
   */
  vatAverageMakingPiastersPerGram: Partial<Record<Karat, number>>;
}

export interface SaleLineInput {
  karat: Karat;
  grossMg: number;
  stoneMg?: number;
  otherDeductionMg?: number;
  /** Board sell price snapshot, piasters per gram. */
  sellPricePiastersPerGram: number;
  /** مصنعية per gram, piasters (per-gram basis). */
  makingPiastersPerGram: number;
}

export interface SaleLineResult {
  karat: Karat;
  grossMg: number;
  stoneMg: number;
  otherDeductionMg: number;
  netMg: number;
  fineMg: number;
  sellPricePiastersPerGram: number;
  makingPiastersPerGram: number;
  /** ١) قيمة المعدن = الوزن الصافي × سعر بيع الجرام */
  metalPiasters: number;
  /** ٢) المصنعية = الوزن الصافي × مصنعية الجرام */
  makingPiasters: number;
  /** ٣) ضريبة القيمة المضافة ١٤٪ على وعاء المصنعية فقط — أبدًا على المعدن */
  vatPiasters: number;
  vatBasePiasters: number;
  /** ٤) الدمغة = الوزن الصافي × دمغة الجرام (إعداد قابل للتغيير) */
  damghaPiasters: number;
  totalPiasters: number;
}

const perGram = (mg: number, piastersPerGram: number) => Math.round((mg * piastersPerGram) / 1000);

/** The four-line Egyptian gold invoice anatomy. */
export function priceSaleLine(input: SaleLineInput, tax: TaxConfig): SaleLineResult {
  const stoneMg = input.stoneMg ?? 0;
  const otherDeductionMg = input.otherDeductionMg ?? 0;
  const netMg = netWeightMg(input.grossMg, stoneMg, otherDeductionMg);
  const metalPiasters = perGram(netMg, input.sellPricePiastersPerGram);
  const makingPiasters = perGram(netMg, input.makingPiastersPerGram);
  const avg = tax.vatAverageMakingPiastersPerGram[input.karat];
  const vatBasePiasters = avg != null ? perGram(netMg, avg) : makingPiasters;
  const vatPiasters = Math.round((vatBasePiasters * tax.vatRateBps) / 10000);
  const damghaPiasters = perGram(netMg, tax.damghaPiastersPerGram);
  return {
    karat: input.karat,
    grossMg: input.grossMg,
    stoneMg,
    otherDeductionMg,
    netMg,
    fineMg: fineMg(netMg, input.karat),
    sellPricePiastersPerGram: input.sellPricePiastersPerGram,
    makingPiastersPerGram: input.makingPiastersPerGram,
    metalPiasters,
    makingPiasters,
    vatPiasters,
    vatBasePiasters,
    damghaPiasters,
    totalPiasters: metalPiasters + makingPiasters + vatPiasters + damghaPiasters,
  };
}

export interface ScrapLineInput {
  karat: Karat;
  grossMg: number;
  stoneMg?: number;
  otherDeductionMg?: number;
  /** Board buy price snapshot, piasters per gram. */
  buyPricePiastersPerGram: number;
  /** Explicit deduction (هالك/خصم) in basis points, shown openly, never hidden in weight. */
  deductionBps?: number;
}

export interface ScrapLineResult {
  karat: Karat;
  grossMg: number;
  stoneMg: number;
  otherDeductionMg: number;
  netMg: number;
  fineMg: number;
  buyPricePiastersPerGram: number;
  deductionBps: number;
  grossValuePiasters: number;
  deductionPiasters: number;
  /** What the customer is credited. مصنعية is never refunded on كسر. */
  creditPiasters: number;
}

export function priceScrapLine(input: ScrapLineInput): ScrapLineResult {
  const stoneMg = input.stoneMg ?? 0;
  const otherDeductionMg = input.otherDeductionMg ?? 0;
  const deductionBps = input.deductionBps ?? 0;
  const netMg = netWeightMg(input.grossMg, stoneMg, otherDeductionMg);
  const grossValuePiasters = perGram(netMg, input.buyPricePiastersPerGram);
  const deductionPiasters = Math.round((grossValuePiasters * deductionBps) / 10000);
  return {
    karat: input.karat,
    grossMg: input.grossMg,
    stoneMg,
    otherDeductionMg,
    netMg,
    fineMg: fineMg(netMg, input.karat),
    buyPricePiastersPerGram: input.buyPricePiastersPerGram,
    deductionBps,
    grossValuePiasters,
    deductionPiasters,
    creditPiasters: grossValuePiasters - deductionPiasters,
  };
}

// ── Dual ledger ──────────────────────────────────────────────────────────────
// Every event posts grams AND money together, atomically, append-only.
// Corrections are reversals, never edits.

export type GramAccount = "INVENTORY" | "LOOSE" | "CUSTODY" | "WORKSHOP" | "CUSTOMER" | "MELT" | "OPENING";
export type MoneyAccount = "CASH" | "INSTAPAY" | "CARD" | "RECEIVABLE" | "COUNTERPARTY" | "REVENUE_MAKING" | "REVENUE_METAL" | "TAX_PAYABLE" | "GOLD_PURCHASE" | "DEPOSIT" | "EXPENSE" | "OPENING";

export interface GramPostingDraft {
  account: GramAccount;
  karat: Karat;
  deltaMg: number;
  fineDeltaMg: number;
  memo: string;
}
export interface MoneyPostingDraft {
  account: MoneyAccount;
  deltaPiasters: number;
  memo: string;
}

export type TenderMethod = "CASH" | "INSTAPAY" | "CARD" | "CREDIT" | "OLD_GOLD";

export interface ExchangeResult {
  saleLines: SaleLineResult[];
  scrapLines: ScrapLineResult[];
  saleTotalPiasters: number;
  scrapCreditPiasters: number;
  discountPiasters: number;
  /** الفرق المطلوب — positive: customer pays shop. Negative: shop pays customer. */
  netDuePiasters: number;
  gramsOutMg: number;
  gramsInMg: number;
  fineOutMg: number;
  fineInMg: number;
}

/**
 * Exchange (استبدال) = one encounter, two linked legs. Grams are never netted
 * away invisibly: both legs post to the gram ledger (hand-to-hand discipline).
 */
export function priceExchange(
  saleInputs: SaleLineInput[],
  scrapInputs: ScrapLineInput[],
  tax: TaxConfig,
  discountPiasters = 0,
): ExchangeResult {
  const saleLines = saleInputs.map((i) => priceSaleLine(i, tax));
  const scrapLines = scrapInputs.map(priceScrapLine);
  const saleTotalPiasters = saleLines.reduce((s, l) => s + l.totalPiasters, 0);
  const scrapCreditPiasters = scrapLines.reduce((s, l) => s + l.creditPiasters, 0);
  return {
    saleLines,
    scrapLines,
    saleTotalPiasters,
    scrapCreditPiasters,
    discountPiasters,
    netDuePiasters: saleTotalPiasters - discountPiasters - scrapCreditPiasters,
    gramsOutMg: saleLines.reduce((s, l) => s + l.netMg, 0),
    gramsInMg: scrapLines.reduce((s, l) => s + l.netMg, 0),
    fineOutMg: saleLines.reduce((s, l) => s + l.fineMg, 0),
    fineInMg: scrapLines.reduce((s, l) => s + l.fineMg, 0),
  };
}

/** Build the dual-ledger postings for a sale/exchange/scrap document. */
export function buildPostings(
  ex: ExchangeResult,
  tenders: { method: TenderMethod; amountPiasters: number }[],
): { grams: GramPostingDraft[]; money: MoneyPostingDraft[] } {
  const grams: GramPostingDraft[] = [];
  for (const l of ex.saleLines) {
    grams.push({ account: "INVENTORY", karat: l.karat, deltaMg: -l.netMg, fineDeltaMg: -l.fineMg, memo: "خروج قطعة مباعة من المخزون" });
    grams.push({ account: "CUSTOMER", karat: l.karat, deltaMg: l.netMg, fineDeltaMg: l.fineMg, memo: "استلام الزبون القطعة" });
  }
  for (const l of ex.scrapLines) {
    grams.push({ account: "CUSTOMER", karat: l.karat, deltaMg: -l.netMg, fineDeltaMg: -l.fineMg, memo: "تسليم الزبون ذهبًا قديمًا" });
    grams.push({ account: "LOOSE", karat: l.karat, deltaMg: l.netMg, fineDeltaMg: l.fineMg, memo: "دخول كسر إلى الذهب السائب" });
  }
  const money: MoneyPostingDraft[] = [];
  for (const t of tenders) {
    if (t.method === "OLD_GOLD" || t.amountPiasters === 0) continue;
    const account: MoneyAccount = t.method === "CREDIT" ? "RECEIVABLE" : t.method;
    money.push({ account, deltaPiasters: t.amountPiasters, memo: "تحصيل من الزبون" });
  }
  // دفتر فلوس متوازن: مجموع قيود الفاتورة صفر دايمًا. الأصول والمصروفات
  // موجب، والإيراد والالتزامات سالب — نفس إشارة العربون والمصروف.
  // التحصيل = معدن + مصنعية + ضريبة/دمغة − خصم − كسر داخل، وكل بند له مقابل.
  const metal = ex.saleLines.reduce((s, l) => s + l.metalPiasters, 0);
  const makingRevenue = ex.saleLines.reduce((s, l) => s + l.makingPiasters, 0) - ex.discountPiasters;
  const taxPayable = ex.saleLines.reduce((s, l) => s + l.vatPiasters + l.damghaPiasters, 0);
  if (metal !== 0)
    money.push({ account: "REVENUE_METAL", deltaPiasters: -metal, memo: "قيمة معدن مباع" });
  if (makingRevenue !== 0)
    money.push({ account: "REVENUE_MAKING", deltaPiasters: -makingRevenue, memo: "إيراد مصنعية بعد الخصم" });
  if (taxPayable !== 0)
    money.push({ account: "TAX_PAYABLE", deltaPiasters: -taxPayable, memo: "ضريبة ودمغة مستحقة" });
  if (ex.scrapCreditPiasters !== 0)
    money.push({ account: "GOLD_PURCHASE", deltaPiasters: ex.scrapCreditPiasters, memo: "دهب قديم داخل من الزبون" });
  return { grams, money };
}

// ── سداد الآجل: تحصيل بيقفل الأقدم الأول (FIFO) ─────────────────────────────
// Open credit lives per invoice (RECEIVABLE postings summed by invoiceId).
// A repayment is split oldest-first so ageing, statements and reversal all
// agree on which invoice was settled. Overpayment is refused, never parked
// as a silent negative balance.
export type RepaymentMethod = "CASH" | "INSTAPAY" | "CARD";

export interface OpenCreditInvoice {
  invoiceId: string;
  invoiceNumber: number;
  /** When the credit was opened (first RECEIVABLE posting on the invoice). */
  openedAt: Date;
  openPiasters: number;
}

export interface CreditAllocation {
  invoiceId: string;
  invoiceNumber: number;
  amountPiasters: number;
  /** What stays open on this invoice after the allocation. */
  remainingPiasters: number;
}

export function allocateCreditRepayment(
  open: OpenCreditInvoice[],
  amountPiasters: number,
): CreditAllocation[] {
  if (!Number.isInteger(amountPiasters) || amountPiasters <= 0)
    throw new Error("مبلغ السداد لازم يكون رقم موجب");
  const queue = open
    .filter((o) => o.openPiasters > 0)
    .sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime() || a.invoiceNumber - b.invoiceNumber);
  const totalOpen = queue.reduce((s, o) => s + o.openPiasters, 0);
  if (totalOpen === 0) throw new Error("الزبون ده مفيش عليه آجل مفتوح");
  if (amountPiasters > totalOpen)
    throw new Error("مبلغ السداد أكبر من الآجل اللي عليه — راجع الرقم");
  const allocations: CreditAllocation[] = [];
  let left = amountPiasters;
  for (const o of queue) {
    if (left === 0) break;
    const take = Math.min(left, o.openPiasters);
    allocations.push({
      invoiceId: o.invoiceId,
      invoiceNumber: o.invoiceNumber,
      amountPiasters: take,
      remainingPiasters: o.openPiasters - take,
    });
    left -= take;
  }
  return allocations;
}

/** Gram postings must sum to zero per karat — gold is conserved, never created. */
export function gramsConserved(postings: GramPostingDraft[]): boolean {
  const byKarat = new Map<number, number>();
  for (const p of postings) byKarat.set(p.karat, (byKarat.get(p.karat) ?? 0) + p.deltaMg);
  return [...byKarat.values()].every((v) => v === 0);
}

/** دفتر الفلوس متوازن: مجموع قيود العملية صفر — مفيش قرش بيظهر من العدم. */
export function moneyConserved(postings: MoneyPostingDraft[]): boolean {
  return postings.reduce((sum, p) => sum + p.deltaPiasters, 0) === 0;
}

// ── Profit decomposition ─────────────────────────────────────────────────────
// مصنعية margin (real operating edge) + spread + revaluation (NOT profit).

export interface ProfitParts {
  makingMarginPiasters: number;
  spreadPiasters: number;
  revaluationPiasters: number;
}

export function decomposeProfit(args: {
  makingChargedPiasters: number;
  makingPaidPiasters: number;
  damghaAndVatSettlementPiasters: number;
  discountPiasters: number;
  soldNetMgByKarat: { karat: Karat; netMg: number; sellPiastersPerGram: number; buyPiastersPerGram: number }[];
  netPositionFineMg: number;
  board24SellPiastersPerGram: number;
  prevBoard24SellPiastersPerGram: number | null;
}): ProfitParts {
  const makingMarginPiasters =
    args.makingChargedPiasters - args.makingPaidPiasters - args.damghaAndVatSettlementPiasters - args.discountPiasters;
  const spreadPiasters = args.soldNetMgByKarat.reduce(
    (s, r) => s + Math.round((r.netMg * (r.sellPiastersPerGram - r.buyPiastersPerGram)) / 1000),
    0,
  );
  const revaluationPiasters =
    args.prevBoard24SellPiastersPerGram == null
      ? 0
      : Math.round(
          (args.netPositionFineMg * (args.board24SellPiastersPerGram - args.prevBoard24SellPiastersPerGram)) / 1000,
        );
  return { makingMarginPiasters, spreadPiasters, revaluationPiasters };
}

// ── Operational research: two honest early rules ─────────────────────────────

export interface HedgeAssessment {
  netFineMg: number;
  status: "SHORT" | "IN_BAND" | "LONG";
  gapFineMg: number;
  /** Cost to replace the gap at today's buy board (24k), piasters. */
  replacementCostPiasters: number;
  formula: string;
}

/** Gold-position hedge band: net fine grams must stay inside the owner's band. */
export function assessHedge(args: {
  ownedFineMg: number;
  owedFineMg: number;
  bandLowFineMg: number;
  bandHighFineMg: number;
  buy24PiastersPerGram: number;
}): HedgeAssessment {
  const netFineMg = args.ownedFineMg - args.owedFineMg;
  const status = netFineMg < args.bandLowFineMg ? "SHORT" : netFineMg > args.bandHighFineMg ? "LONG" : "IN_BAND";
  const gapFineMg = status === "SHORT" ? args.bandLowFineMg - netFineMg : status === "LONG" ? netFineMg - args.bandHighFineMg : 0;
  return {
    netFineMg,
    status,
    gapFineMg,
    replacementCostPiasters: Math.round((gapFineMg * args.buy24PiastersPerGram) / 1000),
    formula: "صافي المركز = جرامات صافية مملوكة − جرامات صافية مستحقة للورش والموردين",
  };
}

export interface DeadStockAssessment {
  ageDays: number;
  frozenPiasters: number;
  opportunityCostPiastersPerMonth: number;
  isDead: boolean;
  formula: string;
}

/** راكد detector: capital frozen in a piece that has not moved. */
export function assessDeadStock(args: {
  intakeAt: Date;
  now: Date;
  netMg: number;
  karat: Karat;
  buyPiastersPerGram: number;
  sunkMakingPiasters: number;
  costOfCapitalBpsPerMonth: number;
  deadAfterDays: number;
}): DeadStockAssessment {
  const ageDays = Math.floor((args.now.getTime() - args.intakeAt.getTime()) / 86_400_000);
  const frozenPiasters = perGram(args.netMg, args.buyPiastersPerGram) + args.sunkMakingPiasters;
  return {
    ageDays,
    frozenPiasters,
    opportunityCostPiastersPerMonth: Math.round((frozenPiasters * args.costOfCapitalBpsPerMonth) / 10000),
    isDead: ageDays > args.deadAfterDays,
    formula: "رأس مال مجمّد = الوزن الصافي × سعر شراء اليوم + مصنعية مدفوعة؛ تكلفة الشهر = المجمّد × تكلفة رأس المال الشهرية",
  };
}

// ── Daily closing ────────────────────────────────────────────────────────────

export interface ClosingVariance {
  expectedCashPiasters: number;
  countedCashPiasters: number;
  variancePiasters: number;
  gramsOutMg: number;
  gramsInMg: number;
  netGramsMg: number;
}

export function closingVariance(args: {
  openingCashPiasters: number;
  cashInPiasters: number;
  cashOutPiasters: number;
  countedCashPiasters: number;
  gramsOutMg: number;
  gramsInMg: number;
}): ClosingVariance {
  const expectedCashPiasters = args.openingCashPiasters + args.cashInPiasters - args.cashOutPiasters;
  return {
    expectedCashPiasters,
    countedCashPiasters: args.countedCashPiasters,
    variancePiasters: args.countedCashPiasters - expectedCashPiasters,
    gramsOutMg: args.gramsOutMg,
    gramsInMg: args.gramsInMg,
    netGramsMg: args.gramsInMg - args.gramsOutMg,
  };
}

/** Workshop wastage (فاقد): issued vs returned, mg and bps. */
export function wastage(issuedMg: number, returnedMg: number): { wastageMg: number; wastageBps: number } {
  const wastageMg = issuedMg - returnedMg;
  return { wastageMg, wastageBps: issuedMg === 0 ? 0 : Math.round((wastageMg * 10000) / issuedMg) };
}

/** نقطة التعادل: كام جرام لازم يتباع في اليوم عشان نغطي المصاريف الثابتة. */
export function breakEvenGramsPerDay(args: {
  monthlyFixedCostPiasters: number;
  openDaysPerMonth: number;
  contributionPiastersPerGram: number; // هامش مصنعية + فرق بيع/شراء لكل جرام
}): { gramsPerDayMg: number; formula: string } {
  if (args.contributionPiastersPerGram <= 0 || args.openDaysPerMonth <= 0)
    return { gramsPerDayMg: 0, formula: "نقطة التعادل = المصاريف الثابتة الشهرية ÷ (أيام الشغل × مساهمة الجرام)" };
  const gramsPerDayMg = Math.round(
    (args.monthlyFixedCostPiasters / args.openDaysPerMonth / args.contributionPiastersPerGram) * 1000,
  );
  return {
    gramsPerDayMg,
    formula: "نقطة التعادل = المصاريف الثابتة الشهرية ÷ (أيام الشغل × (هامش المصنعية + فرق البيع والشراء لكل جرام))",
  };
}
