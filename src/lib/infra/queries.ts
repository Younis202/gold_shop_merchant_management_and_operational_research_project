import { db, TENANT_ID, BRANCH_ID } from "./db";
import type { Prisma } from "@/generated/prisma/client";
import {
  cairoDayKeyStart,
  expectedDrawerCash,
  shiftDayKey,
  type OpeningSource,
} from "@/lib/domain/closing";
import {
  fineMg,
  isKarat,
  summarizeCounterpartyMovements,
  type Karat,
  type KaratBalance,
  type TaxConfig,
} from "@/lib/domain/gold";

export async function getSettings() {
  return db.shopSetting.upsert({
    where: { id: "main" },
    update: {},
    create: { id: "main", tenantId: TENANT_ID },
  });
}

export function taxConfigFrom(settings: Awaited<ReturnType<typeof getSettings>>): TaxConfig {
  return {
    damghaPiastersPerGram: settings.damghaPiastersPerGram,
    vatRateBps: settings.vatRateBps,
    vatAverageMakingPiastersPerGram: {
      21: settings.vatAvg21PiastersPerGram,
      18: settings.vatAvg18PiastersPerGram,
    },
  };
}

export async function latestBoard() {
  return db.priceBoard.findFirst({
    where: { tenantId: TENANT_ID },
    orderBy: { version: "desc" },
    include: { lines: true, createdBy: true },
  });
}

export async function previousBoard(version: number) {
  return db.priceBoard.findFirst({
    where: { tenantId: TENANT_ID, version: { lt: version } },
    orderBy: { version: "desc" },
    include: { lines: true },
  });
}

export function boardPrice(
  board: { lines: { karat: number; sellPiastersPerGram: number; buyPiastersPerGram: number }[] } | null,
  karat: Karat,
  side: "sell" | "buy",
): number {
  const line = board?.lines.find((l) => l.karat === karat);
  if (!line) return 0;
  return side === "sell" ? line.sellPiastersPerGram : line.buyPiastersPerGram;
}

/** Start of today in Africa/Cairo as a UTC instant (approx via fixed offset lookup). */
export function cairoDayStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  // Cairo is UTC+2 year-round since 2023 DST reintroduction varies; compute
  // offset by comparing formatted wall time. Good enough for day buckets and
  // documented as such; closing uses dayKey string as the identity.
  const asUtc = new Date(`${parts}T00:00:00Z`);
  const cairoWall = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  const offsetMs = cairoWall.getTime() - now.getTime();
  return new Date(asUtc.getTime() - offsetMs);
}

export function cairoDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Today's LOCKED closing, for the shell status strip. An unlocked day is
 * open again — the strip must not keep claiming «اتقفل النهاردة».
 */
export async function todayClosing() {
  const closing = await db.dailyClosing.findUnique({
    where: {
      tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey: cairoDayKey() },
    },
    select: { status: true, lockedAt: true, createdAt: true, actor: { select: { name: true } } },
  });
  return closing?.status === "LOCKED" ? closing : null;
}

export interface Position {
  stockByKarat: { karat: Karat; pieces: number; netMg: number; fineMg: number }[];
  looseByKarat: { karat: Karat; netMg: number; fineMg: number }[];
  ownedFineMg: number;
  owedFineMg: number;
  netFineMg: number;
  custodyFineMg: number;
  reservedMg: number;
  stockFineMg: number;
  looseFineMg: number;
  atWorkshopsFineMg: number;
}

/** Gold position from physical stock + loose metal − counterparty gram debt. */
export async function goldPosition(): Promise<Position> {
  const [pieces, loosePostings, counterpartyPostings, custody] = await Promise.all([
    db.piece.findMany({ where: { tenantId: TENANT_ID, status: { in: ["IN_STOCK", "RESERVED"] } } }),
    db.gramPosting.groupBy({
      by: ["karat"],
      where: { tenantId: TENANT_ID, account: "LOOSE" },
      _sum: { deltaMg: true, fineDeltaMg: true },
    }),
    // Counterparty gram balance: positive WORKSHOP posting = grams held by
    // workshop / owed back to shop is tracked in movements; here owed = pieces
    // received on credit. We derive from movements in workshops page; for the
    // position we sum negative movement grams (issued, not yet returned) and
    // purchase credits. See counterpartyBalances().
    Promise.resolve(null),
    db.custodyItem.findMany({ where: { tenantId: TENANT_ID, status: { in: ["HELD", "AT_WORKSHOP", "READY"] } } }),
  ]);
  void counterpartyPostings;

  const byKarat = new Map<Karat, { karat: Karat; pieces: number; netMg: number; fineMg: number }>();
  let reservedMg = 0;
  for (const p of pieces) {
    if (!isKarat(p.karat)) continue;
    const row = byKarat.get(p.karat) ?? { karat: p.karat, pieces: 0, netMg: 0, fineMg: 0 };
    row.pieces += 1;
    row.netMg += p.netMg;
    row.fineMg += fineMg(p.netMg, p.karat);
    byKarat.set(p.karat, row);
    if (p.status === "RESERVED") reservedMg += p.netMg;
  }
  const looseByKarat = loosePostings
    .filter((r) => isKarat(r.karat) && (r._sum.deltaMg ?? 0) !== 0)
    .map((r) => ({
      karat: r.karat as Karat,
      netMg: r._sum.deltaMg ?? 0,
      fineMg: r._sum.fineDeltaMg ?? 0,
    }));

  const balances = await counterpartyBalances();
  // Owed fine grams: what the shop owes counterparties for metal received.
  // Per counterparty, positive net FINE balance = we hold their gold. A
  // negative balance (workshop holds ours) never offsets another party's
  // debt — directions stay separate.
  let owedFineMg = 0;
  let atWorkshopsFineMg = 0;
  for (const b of balances) {
    if (b.fineBalanceMg > 0) owedFineMg += b.fineBalanceMg;
    // دهبنا عند الورشة ملكنا ولو بره المحل — المركز من غيره ناقص دايمًا
    else atWorkshopsFineMg += -b.fineBalanceMg;
  }

  const stockFineMg = [...byKarat.values()].reduce((s, r) => s + r.fineMg, 0);
  const looseFineMg = looseByKarat.reduce((s, r) => s + r.fineMg, 0);
  const ownedFineMg = stockFineMg + looseFineMg + atWorkshopsFineMg;
  const custodyFineMg = custody.reduce((s, c) => s + (isKarat(c.karat) ? fineMg(c.netMg, c.karat) : 0), 0);

  return {
    stockByKarat: [...byKarat.values()].sort((a, b) => b.karat - a.karat),
    looseByKarat,
    ownedFineMg,
    owedFineMg,
    netFineMg: ownedFineMg - owedFineMg,
    custodyFineMg,
    reservedMg,
    stockFineMg,
    looseFineMg,
    atWorkshopsFineMg,
  };
}

export interface CounterpartyBalance {
  id: string;
  name: string;
  type: string;
  phone: string | null;
  settlementUnit: string;
  wastageToleranceBps: number;
  /** Raw net per karat — the auditable breakdown behind the totals. */
  byKarat: KaratBalance[];
  /** Net fine (pure) mg. + = shop received metal, owes grams back. */
  fineBalanceMg: number;
  /** Net 21k-equivalent mg. Same sign convention. */
  equiv21BalanceMg: number;
  /** Balance in this party's settlement unit (FINE → fine, else equiv21). */
  gramBalanceMg: number;
  /** + = shop owes making money. − = paid ahead. */
  moneyBalancePiasters: number;
  lastMovementAt: Date | null;
}

export async function counterpartyBalances(): Promise<CounterpartyBalance[]> {
  const counterparties = await db.counterparty.findMany({
    where: { tenantId: TENANT_ID },
    include: { movements: { orderBy: { createdAt: "desc" } } },
    orderBy: { name: "asc" },
  });
  return counterparties.map((c) => {
    // Each movement converts by its own karat; raw mg of mixed karats are
    // never summed and called ٢١ (audit 18 P0-3).
    const s = summarizeCounterpartyMovements(c.movements);
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      phone: c.phone,
      settlementUnit: c.settlementUnit,
      wastageToleranceBps: c.wastageToleranceBps,
      byKarat: s.byKarat,
      fineBalanceMg: s.fineBalanceMg,
      equiv21BalanceMg: s.equiv21BalanceMg,
      gramBalanceMg: c.settlementUnit === "FINE" ? s.fineBalanceMg : s.equiv21BalanceMg,
      moneyBalancePiasters: s.moneyBalancePiasters,
      lastMovementAt: c.movements[0]?.createdAt ?? null,
    };
  });
}

export async function todayInvoices() {
  const start = cairoDayStart();
  return db.invoice.findMany({
    where: { tenantId: TENANT_ID, createdAt: { gte: start }, status: "POSTED" },
    include: { lines: true, payments: true, actor: true, customer: true },
    orderBy: { createdAt: "desc" },
  });
}

export interface DrawerBreakdown {
  dayKey: string;
  /** أول اليوم: معدود آخر تقفيل مقفول، أو إعدادات لو مفيش تقفيل سابق. */
  openingPiasters: number;
  openingSource: OpeningSource;
  /** يوم التقفيل اللي جه منه المعدود (امبارح عادةً)، null مع الإعدادات. */
  openingDayKey: string | null;
  /** صافي حركات الكاش بعد آخر تقفيل — من غير قيود المصروفات. */
  movementsPiasters: number;
  /** المصروفات المسجلة في نفس النافذة — بتتخصم لوحدها في المعادلة. */
  expensesPiasters: number;
  expectedPiasters: number;
  /** اليوم متقفل خلاص؟ البيع والسداد والمصروف واقفين لحد فتح المعلم. */
  locked: boolean;
}

type DbClient = typeof db | Prisma.TransactionClient;

/**
 * تفكيك الدرج المتوقع: معدود آخر تقفيل مقفول + حركات الكاش من اليوم
 * اللي بعده لحد آخر النهاردة − المصروفات. النافذة من آخر تقفيل مش من
 * أول النهاردة بس، فلو يوم عدّى من غير تقفيل (إجازة/نسيان) حركاته ما
 * تضيعش من الحساب. قيود المصروفات مستبعدة من الحركات بـ expenseId
 * عشان ما تتخصمش مرتين. يقبل عميل معاملة عشان القفل يحسب ويكتب في
 * نفس المعاملة اللي قافلة اليوم.
 */
export async function drawerBreakdown(client: DbClient = db, now = new Date()): Promise<DrawerBreakdown> {
  const dayKey = cairoDayKey(now);
  const [settings, previous, today] = await Promise.all([
    client.shopSetting.findUnique({ where: { id: "main" }, select: { openingCashPiasters: true } }),
    client.dailyClosing.findFirst({
      where: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey: { lt: dayKey }, status: "LOCKED" },
      orderBy: { dayKey: "desc" },
      select: { dayKey: true, countedCashPiasters: true },
    }),
    client.dailyClosing.findUnique({
      where: { tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey } },
      select: { status: true },
    }),
  ]);
  const windowStart = cairoDayKeyStart(previous ? shiftDayKey(previous.dayKey, 1) : dayKey);
  const windowEnd = cairoDayKeyStart(shiftDayKey(dayKey, 1));
  const [movements, expenses] = await Promise.all([
    client.moneyPosting.aggregate({
      where: {
        tenantId: TENANT_ID,
        branchId: BRANCH_ID,
        account: "CASH",
        expenseId: null,
        createdAt: { gte: windowStart, lt: windowEnd },
      },
      _sum: { deltaPiasters: true },
    }),
    client.expense.aggregate({
      where: {
        tenantId: TENANT_ID,
        branchId: BRANCH_ID,
        createdAt: { gte: windowStart, lt: windowEnd },
      },
      _sum: { amountPiasters: true },
    }),
  ]);
  const r = expectedDrawerCash({
    previousCountedPiasters: previous?.countedCashPiasters ?? null,
    fallbackOpeningPiasters: settings?.openingCashPiasters ?? 0,
    movementsPiasters: movements._sum.deltaPiasters ?? 0,
    expensesPiasters: expenses._sum.amountPiasters ?? 0,
  });
  return {
    dayKey,
    openingPiasters: r.openingPiasters,
    openingSource: r.openingSource,
    openingDayKey: previous?.dayKey ?? null,
    movementsPiasters: r.movementsPiasters,
    expensesPiasters: r.expensesPiasters,
    expectedPiasters: r.expectedPiasters,
    locked: today?.status === "LOCKED",
  };
}

export async function drawerExpectedPiasters(): Promise<number> {
  return (await drawerBreakdown()).expectedPiasters;
}

export async function receivablesPiasters(): Promise<number> {
  const r = await db.moneyPosting.aggregate({
    where: { tenantId: TENANT_ID, account: "RECEIVABLE" },
    _sum: { deltaPiasters: true },
  });
  return r._sum.deltaPiasters ?? 0;
}

// ── إصدارات الدمغة والضريبة بتاريخ سريان ────────────────────────────────────
export async function currentTaxRule(at = new Date()) {
  return db.taxRuleVersion.findFirst({
    where: { tenantId: TENANT_ID, effectiveFrom: { lte: at } },
    orderBy: { effectiveFrom: "desc" },
  });
}

/**
 * إعداد الضريبة الساري لحظة الحساب: أحدث إصدار ساري، ولو مفيش إصدارات
 * أصلًا (محل قديم قبل الميزة) أرقام الإعدادات الحالية. الفاتورة بتحفظ
 * معرّف الإصدار فالماضي ما بيتغيرش بقرار جديد.
 */
export async function taxConfigAt(at = new Date()): Promise<{ tax: TaxConfig; taxRuleId: string | null }> {
  const rule = await currentTaxRule(at);
  if (!rule) return { tax: taxConfigFrom(await getSettings()), taxRuleId: null };
  return {
    taxRuleId: rule.id,
    tax: {
      damghaPiastersPerGram: rule.damghaPiastersPerGram,
      vatRateBps: rule.vatRateBps,
      vatAverageMakingPiastersPerGram: {
        21: rule.vatAvg21PiastersPerGram,
        18: rule.vatAvg18PiastersPerGram,
        14: rule.vatAvg14PiastersPerGram,
      },
    },
  };
}

// ── بحوث العمليات: سلسلة جرامات البيع اليومية + عروض آخر ٣٠ يوم ────────────
export async function orSnapshot() {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [outLines, quotes, invoiceCount] = await Promise.all([
    db.invoiceLine.findMany({
      where: {
        direction: "OUT",
        invoice: {
          tenantId: TENANT_ID, status: "POSTED", type: { in: ["SALE", "EXCHANGE"] },
          createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) },
        },
      },
      select: { netMg: true, invoice: { select: { createdAt: true } } },
    }),
    db.quoteLog.findMany({
      where: { tenantId: TENANT_ID, createdAt: { gte: since } },
      select: { gramsMg: true, reason: true, status: true },
    }),
    db.invoice.count({
      where: { tenantId: TENANT_ID, status: "POSTED", type: { in: ["SALE", "EXCHANGE"] }, createdAt: { gte: since } },
    }),
  ]);
  const byDay = new Map<string, number>();
  for (const l of outLines) {
    const key = cairoDayKey(l.invoice.createdAt);
    byDay.set(key, (byDay.get(key) ?? 0) + l.netMg);
  }
  return {
    dayGrams: [...byDay.entries()].map(([dayKey, outMg]) => ({ dayKey, outMg })),
    quotes,
    invoiceCount30d: invoiceCount,
  };
}
