// بيانات تجريبية موسومة بوضوح — ليست بيانات محل حقيقي.
// Demo seed: every screen labels it «بيانات تجريبية». Prices are indicative
// Dec-2026 levels from the research, entered as a merchant price board would
// be — never hard-coded in the app itself.
import path from "node:path";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../src/generated/prisma/client";
import { buildPostings, fineMg, priceExchange, type Karat, type TaxConfig } from "../src/lib/domain/gold";

const db = new PrismaClient({
  adapter: new PrismaLibSql({ url: "file:" + path.join(process.cwd(), "prisma", "dev.db") }),
});
const TENANT = "demo-shop";
const hashPin = (pin: string) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 }).toString("hex")}`;
};
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function audit(actorId: string | null, action: string, summary: string) {
  const last = await db.auditEvent.findFirst({ orderBy: { createdAt: "desc" } });
  const prevHash = last?.hash ?? "GENESIS";
  const hash = createHash("sha256").update([prevHash, actorId ?? "", action, summary, Date.now()].join("|")).digest("hex");
  const arabSummary = summary.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  await db.auditEvent.create({ data: { tenantId: TENANT, actorId, action, entity: "Seed", summary: arabSummary, prevHash, hash } });
}

async function main() {
  // تنظيف كامل لبيانات التجربة
  for (const model of [
    "sequenceCounter", "quoteLog", "sessionDevice", "auditEvent", "approvalRequest", "stocktake", "dailyClosing", "custodyItem", "counterpartyMovement",
    "moneyPosting", "expense", "gramPosting", "payment", "invoiceLine", "invoice", "piece",
    "counterparty", "customer", "priceLine", "priceBoard", "shopSetting", "user",
  ] as const) {
    // @ts-expect-error dynamic model access for seed cleanup
    await db[model].deleteMany({});
  }

  const owner = await db.user.create({ data: { tenantId: TENANT, name: "المعلم محمود", role: "OWNER", pinHash: hashPin("1111") } });
  const sales = await db.user.create({ data: { tenantId: TENANT, name: "أحمد البيّاع", role: "SALES", pinHash: hashPin("2222") } });
  const cashier = await db.user.create({ data: { tenantId: TENANT, name: "كريم الكاشير", role: "CASHIER", pinHash: hashPin("3333") } });

  const settings = await db.shopSetting.create({
    data: {
      id: "main",
      tenantId: TENANT,
      shopName: "محل النور للدهب — تجريبي",
      locale: "ar",
      digitStyle: "arab",
      damghaPiastersPerGram: 900,
      vatRateBps: 1400,
      vatAvg21PiastersPerGram: 6441,
      vatAvg18PiastersPerGram: 9664,
      hedgeLowFineMg: 150_000,
      hedgeHighFineMg: 260_000,
      costOfCapitalBpsPerMonth: 150,
      deadAfterDays: 120,
      discountLimitSalesPiasters: 50_000,
      openingCashPiasters: 1_000_000,
    },
  });
  const tax: TaxConfig = {
    damghaPiastersPerGram: settings.damghaPiastersPerGram,
    vatRateBps: settings.vatRateBps,
    vatAverageMakingPiastersPerGram: { 21: 6441, 18: 9664 },
  };

  // لوحتا أسعار: امبارح والنهاردة — عشان فرق إعادة التقييم يبقى حقيقي
  const boardLines = (base21Sell: number) => [
    { karat: 24, sellPiastersPerGram: Math.round(base21Sell / 0.875), buyPiastersPerGram: Math.round(base21Sell / 0.875) - 5700 },
    { karat: 21, sellPiastersPerGram: base21Sell, buyPiastersPerGram: base21Sell - 2000 },
    { karat: 18, sellPiastersPerGram: Math.round(base21Sell * (750 / 875)), buyPiastersPerGram: Math.round(base21Sell * (750 / 875)) - 1700 },
    { karat: 14, sellPiastersPerGram: Math.round(base21Sell * (583 / 875)), buyPiastersPerGram: Math.round(base21Sell * (583 / 875)) - 1300 },
  ];
  await db.priceBoard.create({
    data: { tenantId: TENANT, version: 1, createdById: owner.id, createdAt: daysAgo(1), lines: { create: boardLines(558_000) } },
  });
  const board = await db.priceBoard.create({
    data: { tenantId: TENANT, version: 2, createdById: owner.id, createdAt: hoursAgo(2), lines: { create: boardLines(564_500) } },
    include: { lines: true },
  });
  const price = (karat: Karat, side: "sell" | "buy") => {
    const l = board.lines.find((x) => x.karat === karat)!;
    return side === "sell" ? l.sellPiastersPerGram : l.buyPiastersPerGram;
  };

  const workshop = await db.counterparty.create({
    data: { tenantId: TENANT, name: "ورشة الحاج سيد", type: "WORKSHOP", phone: "01001234567", wastageToleranceBps: 150 },
  });
  const supplier = await db.counterparty.create({
    data: { tenantId: TENANT, name: "مصنع النيل للدهب", type: "SUPPLIER", phone: "01007654321", wastageToleranceBps: 100 },
  });

  const customers = await Promise.all(
    [
      { name: "أم يوسف", phone: "01005550101" },
      { name: "محمد عبد الرحمن", phone: "01115550202" },
      { name: "سارة خالد", phone: "01225550303" },
      { name: "الحاج فتحي", phone: "01005550404" },
    ].map((c) => db.customer.create({ data: { tenantId: TENANT, ...c } })),
  );

  // قطع المخزون — أوزان قائمة/فصوص/صافي منفصلة، وبعضها راكد من شهور
  const pieceDefs: [string, string, string, Karat, number, number, number, number][] = [
    // tag, name, category, karat, grossMg, stoneMg, making/g piasters, intakeDaysAgo
    ["ق-١٠١", "غويشة سادة عريضة", "BANGLE", 21, 12_450, 0, 15_000, 12],
    ["ق-١٠٢", "غويشة منقوشة", "BANGLE", 21, 10_200, 0, 18_000, 20],
    ["ق-١٠٣", "غويشة رفيعة", "BANGLE", 21, 7_850, 0, 16_000, 8],
    ["ق-١٠٤", "خاتم بفص", "RING", 18, 4_600, 800, 28_000, 15],
    ["ق-١٠٥", "خاتم سادة", "RING", 21, 3_420, 0, 20_000, 5],
    ["ق-١٠٦", "سلسلة كارتير", "CHAIN", 18, 9_640, 0, 24_000, 30],
    ["ق-١٠٧", "سلسلة بقلادة", "CHAIN", 21, 6_180, 250, 22_000, 45],
    ["ق-١٠٨", "حلق كبس", "EARRING", 18, 2_940, 0, 26_000, 18],
    ["ق-١٠٩", "أسورة تنس", "BRACELET", 18, 8_720, 1_100, 32_000, 60],
    ["ق-١١٠", "شبكة كاملة", "SET", 21, 38_500, 900, 19_000, 25],
    ["ق-١١١", "جنيه دهب شركة", "COIN", 21, 8_000, 0, 14_000, 3],
    ["ق-١١٢", "جنيه دهب شركة", "COIN", 21, 8_000, 0, 14_000, 3],
    ["ق-١١٣", "نص جنيه", "COIN", 21, 4_000, 0, 15_000, 6],
    ["ق-١١٤", "سبيكة ١٠ جرام", "BAR", 24, 10_000, 0, 6_000, 2],
    ["ق-١١٥", "سبيكة ٥ جرام", "BAR", 24, 5_000, 0, 7_500, 2],
    ["ق-١١٦", "غويشة موديل قديم", "BANGLE", 21, 11_300, 0, 13_000, 210],
    ["ق-١١٧", "خاتم بفصوص كتير", "RING", 18, 5_900, 1_600, 30_000, 185],
    ["ق-١١٨", "سلسلة موديل قديم", "CHAIN", 21, 14_750, 0, 14_000, 240],
    ["ق-١١٩", "أسورة عريضة", "BRACELET", 21, 16_420, 0, 17_000, 40],
    ["ق-١٢٠", "حلق مدلدل", "EARRING", 21, 3_860, 120, 23_000, 22],
  ];
  const pieces: Awaited<ReturnType<typeof db.piece.create>>[] = [];
  for (const [tag, name, category, karat, grossMg, stoneMg, making, age] of pieceDefs) {
    const piece = await db.piece.create({
      data: {
        tenantId: TENANT, tag, name, category, karat, grossMg, stoneMg,
        netMg: grossMg - stoneMg, makingPiastersPerGram: making,
        status: tag === "ق-١١٠" ? "RESERVED" : "IN_STOCK",
        supplierId: supplier.id, intakeAt: daysAgo(age),
      },
    });
    pieces.push(piece);
    await db.gramPosting.createMany({
      data: [
        { tenantId: TENANT, account: "INVENTORY", karat, deltaMg: piece.netMg, fineDeltaMg: fineMg(piece.netMg, karat), memo: `رصيد افتتاحي تجريبي — قطعة ${tag}`, createdAt: daysAgo(age) },
        { tenantId: TENANT, account: "OPENING", karat, deltaMg: -piece.netMg, fineDeltaMg: -fineMg(piece.netMg, karat), memo: `مقابل رصيد افتتاحي — قطعة ${tag}`, createdAt: daysAgo(age) },
      ],
    });
  }

  // دهب سائب (كسر) افتتاحي
  await db.gramPosting.createMany({
    data: [
      { tenantId: TENANT, account: "LOOSE", karat: 21, deltaMg: 62_400, fineDeltaMg: fineMg(62_400, 21), memo: "رصيد كسر افتتاحي تجريبي", createdAt: daysAgo(30) },
      { tenantId: TENANT, account: "OPENING", karat: 21, deltaMg: -62_400, fineDeltaMg: -fineMg(62_400, 21), memo: "مقابل رصيد كسر افتتاحي", createdAt: daysAgo(30) },
    ],
  });

  // حركات ورشة ومورد
  await db.counterpartyMovement.createMany({
    data: [
      { tenantId: TENANT, counterpartyId: supplier.id, type: "PURCHASE", karat: 21, gramsMg: 45_000, makingPiasters: 675_000, actorId: owner.id, note: "قطع جديدة — تجريبي", createdAt: daysAgo(9) },
      { tenantId: TENANT, counterpartyId: supplier.id, type: "SETTLE_GRAMS", karat: 21, gramsMg: -20_000, makingPiasters: 0, actorId: owner.id, note: "رجعنا كسر — تجريبي", createdAt: daysAgo(4) },
      { tenantId: TENANT, counterpartyId: workshop.id, type: "ISSUE", karat: 21, gramsMg: -80_000, makingPiasters: 0, actorId: owner.id, note: "كسر للتصنيع — تجريبي", createdAt: daysAgo(7) },
      { tenantId: TENANT, counterpartyId: workshop.id, type: "RETURN", karat: 21, gramsMg: 78_650, makingPiasters: 1_179_750, wastageMg: 1_350, actorId: owner.id, note: "استلام غوايش — فاقد ضمن المسموح", createdAt: daysAgo(2) },
      { tenantId: TENANT, counterpartyId: workshop.id, type: "SETTLE_CASH", karat: 21, gramsMg: 0, makingPiasters: -600_000, actorId: owner.id, note: "دفعة مصنعية — تجريبي", createdAt: daysAgo(1) },
    ],
  });

  // أمانات وتصليح وحجز
  await db.custodyItem.createMany({
    data: [
      { tenantId: TENANT, customerId: customers[0].id, type: "REPAIR", description: "تضييق خاتم", karat: 18, grossMg: 3_850, netMg: 3_850, status: "READY", depositPiasters: 20_000, promisedAt: daysAgo(-1), createdAt: daysAgo(3) },
      { tenantId: TENANT, customerId: customers[3].id, type: "AMANA", description: "غويشة أمانة", karat: 21, grossMg: 9_420, netMg: 9_420, status: "HELD", createdAt: daysAgo(11) },
      { tenantId: TENANT, customerId: customers[2].id, type: "RESERVATION", description: "حجز شبكة — دفعة أولى", karat: 21, grossMg: 37_600, netMg: 37_600, status: "HELD", pieceId: pieces[9].id, depositPiasters: 5_000_000, promisedAt: daysAgo(-20), createdAt: daysAgo(6) },
    ],
  });

  await audit(owner.id, "SEED", "اتجهزت بيانات تجريبية موسومة بوضوح للعرض والاختبار");

  // فواتير النهاردة: بيع + استبدال + شراء كسر — بقيود مزدوجة حقيقية
  let number = 1000;
  async function postInvoice(args: {
    actorId: string;
    customerId: string | null;
    pieceIdx: number[];
    scrap: { karat: Karat; grossMg: number; stoneMg?: number; deductionBps: number; description: string }[];
    tenders: { method: "CASH" | "INSTAPAY" | "CARD" | "CREDIT"; amountPiasters: number }[];
    createdAt: Date;
    summary: string;
  }) {
    const chosen = args.pieceIdx.map((i) => pieces[i]);
    const ex = priceExchange(
      chosen.map((p) => ({
        karat: p.karat as Karat, grossMg: p.grossMg, stoneMg: p.stoneMg, otherDeductionMg: p.otherDeductionMg,
        sellPricePiastersPerGram: price(p.karat as Karat, "sell"), makingPiastersPerGram: p.makingPiastersPerGram,
      })),
      args.scrap.map((s) => ({ ...s, buyPricePiastersPerGram: price(s.karat, "buy") })),
      tax,
    );
    number += 1;
    const type = chosen.length && args.scrap.length ? "EXCHANGE" : chosen.length ? "SALE" : "SCRAP_BUY";
    const inv = await db.invoice.create({
      data: {
        tenantId: TENANT, number, type, customerId: args.customerId, actorId: args.actorId, boardId: board.id,
        saleTotalPiasters: ex.saleTotalPiasters, scrapCreditPiasters: ex.scrapCreditPiasters,
        netDuePiasters: ex.netDuePiasters, createdAt: args.createdAt,
      },
    });
    for (let i = 0; i < ex.saleLines.length; i++) {
      const l = ex.saleLines[i];
      await db.invoiceLine.create({
        data: {
          invoiceId: inv.id, direction: "OUT", pieceId: chosen[i].id, description: chosen[i].name, karat: l.karat,
          grossMg: l.grossMg, stoneMg: l.stoneMg, netMg: l.netMg, pricePiastersPerGram: l.sellPricePiastersPerGram,
          metalPiasters: l.metalPiasters, makingPiasters: l.makingPiasters, makingPiastersPerGram: l.makingPiastersPerGram,
          vatBasePiasters: l.vatBasePiasters, vatPiasters: l.vatPiasters, damghaPiasters: l.damghaPiasters,
          lineTotalPiasters: l.totalPiasters,
        },
      });
      await db.piece.update({ where: { id: chosen[i].id }, data: { status: "SOLD" } });
    }
    for (let i = 0; i < ex.scrapLines.length; i++) {
      const l = ex.scrapLines[i];
      await db.invoiceLine.create({
        data: {
          invoiceId: inv.id, direction: "IN", description: args.scrap[i].description, karat: l.karat,
          grossMg: l.grossMg, stoneMg: l.stoneMg, netMg: l.netMg, pricePiastersPerGram: l.buyPricePiastersPerGram,
          metalPiasters: l.grossValuePiasters, deductionBps: l.deductionBps, lineTotalPiasters: -l.creditPiasters,
        },
      });
    }
    const postings = buildPostings(ex, args.tenders);
    for (const t of args.tenders)
      await db.payment.create({ data: { invoiceId: inv.id, method: t.method, amountPiasters: t.amountPiasters } });
    for (const g of postings.grams)
      await db.gramPosting.create({ data: { tenantId: TENANT, invoiceId: inv.id, account: g.account, karat: g.karat, deltaMg: g.deltaMg, fineDeltaMg: g.fineDeltaMg, memo: g.memo, createdAt: args.createdAt } });
    for (const mm of postings.money)
      await db.moneyPosting.create({ data: { tenantId: TENANT, invoiceId: inv.id, account: mm.account, deltaPiasters: mm.deltaPiasters, memo: mm.memo, customerId: mm.account === "RECEIVABLE" ? args.customerId : null, createdAt: args.createdAt } });
    await audit(args.actorId, "INVOICE_POSTED", args.summary.replace("{n}", String(number)));
    return ex;
  }

  // بيع خاتم سادة كاش
  const saleEx = priceExchange(
    [{ karat: 21, grossMg: pieces[4].grossMg, sellPricePiastersPerGram: price(21, "sell"), makingPiastersPerGram: pieces[4].makingPiastersPerGram }],
    [], tax,
  );
  await postInvoice({
    actorId: sales.id, customerId: customers[1].id, pieceIdx: [4], scrap: [],
    tenders: [{ method: "CASH", amountPiasters: saleEx.netDuePiasters }],
    createdAt: hoursAgo(5), summary: "أحمد البيّاع سجّل فاتورة {n} (بيع خاتم سادة) — تجريبي",
  });

  // استبدال: غويشة قديمة داخل، غويشة جديدة خارج، الفرق إنستاباي + آجل
  const exEx = priceExchange(
    [{ karat: 21, grossMg: pieces[0].grossMg, sellPricePiastersPerGram: price(21, "sell"), makingPiastersPerGram: pieces[0].makingPiastersPerGram }],
    [{ karat: 21, grossMg: 8_100, buyPricePiastersPerGram: price(21, "buy"), deductionBps: 0 }],
    tax,
  );
  const creditPart = 500_000;
  await postInvoice({
    actorId: sales.id, customerId: customers[0].id, pieceIdx: [0],
    scrap: [{ karat: 21, grossMg: 8_100, deductionBps: 0, description: "غويشة قديمة" }],
    tenders: [
      { method: "INSTAPAY", amountPiasters: exEx.netDuePiasters - creditPart },
      { method: "CREDIT", amountPiasters: creditPart },
    ],
    createdAt: hoursAgo(3), summary: "أحمد البيّاع سجّل فاتورة {n} (استبدال غويشة) — تجريبي",
  });

  // شراء كسر من زبون، المحل يدفع كاش
  const scrapEx = priceExchange(
    [], [{ karat: 18, grossMg: 5_240, stoneMg: 340, buyPricePiastersPerGram: price(18, "buy"), deductionBps: 400 }], tax,
  );
  await postInvoice({
    actorId: owner.id, customerId: customers[3].id, pieceIdx: [],
    scrap: [{ karat: 18, grossMg: 5_240, stoneMg: 340, deductionBps: 400, description: "سلسلة كسر بفصوص" }],
    tenders: [{ method: "CASH", amountPiasters: scrapEx.netDuePiasters }],
    createdAt: hoursAgo(1), summary: "المعلم محمود سجّل فاتورة {n} (شراء كسر) — تجريبي",
  });

  // تقفيل امبارح مقفول: معدوده هو أول يوم النهاردة في التقفيل — مش رقم
  // الإعدادات. ومصروف النهاردة مسجل بالكاشير عشان يتخصم من المتوقع.
  const cairoDayKey = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const yesterdayKey = cairoDayKey(daysAgo(1));
  await db.dailyClosing.create({
    data: {
      tenantId: TENANT, dayKey: yesterdayKey, actorId: cashier.id, status: "LOCKED",
      openingCashPiasters: 1_000_000, openingSource: "SETTINGS",
      movementsPiasters: 265_000, expensesPiasters: 15_000,
      expectedCashPiasters: 1_250_000, countedCashPiasters: 1_250_000, variancePiasters: 0,
      denominationsJson: JSON.stringify({ "200": 50, "100": 20, "50": 8, "20": 4, "10": 2 }),
      gramsOutMg: 12_450, gramsInMg: 8_100, note: "تقغيل تجريبي",
      lockedAt: daysAgo(1), createdAt: daysAgo(1),
    },
  });
  await audit(cashier.id, "DAY_CLOSED", `كريم الكاشير قفّل اليوم ${yesterdayKey} وقفل البيع: معدود 1250000 قرش، فرق 0 قرش — تجريبي`);
  const expense = await db.expense.create({
    data: {
      tenantId: TENANT, dayKey: cairoDayKey(new Date()), category: "TRANSPORT",
      amountPiasters: 15_000, note: "مشوار الورشة — تجريبي", actorId: cashier.id,
      createdAt: hoursAgo(2),
    },
  });
  await db.moneyPosting.create({
    data: { tenantId: TENANT, account: "CASH", deltaPiasters: -15_000, memo: "مصروف مواصلات ونقل — كاش خارج من الدرج", expenseId: expense.id, createdAt: hoursAgo(2) },
  });
  await db.moneyPosting.create({
    data: { tenantId: TENANT, account: "EXPENSE", deltaPiasters: 15_000, memo: "مصروف مواصلات ونقل", expenseId: expense.id, createdAt: hoursAgo(2) },
  });
  await audit(cashier.id, "EXPENSE_RECORDED", "كريم الكاشير سجّل مصروف مواصلات ونقل 15000 قرش من الدرج · مشوار الورشة — تجريبي");

  console.log("اتزرعت البيانات التجريبية: مستخدمين، لوحتا أسعار، قطع، ورش، زباين، فواتير النهاردة، تقفيل امبارح ومصروف النهاردة");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
