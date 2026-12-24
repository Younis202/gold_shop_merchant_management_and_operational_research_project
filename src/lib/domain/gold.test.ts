import { describe, expect, it } from "vitest";
import {
  allocateCreditRepayment,
  assessDeadStock,
  breakEvenGramsPerDay,
  assessHedge,
  buildPostings,
  closingVariance,
  equiv21Mg,
  fineMg,
  gramsConserved,
  moneyConserved,
  priceExchange,
  priceSaleLine,
  priceScrapLine,
  summarizeCounterpartyMovements,
  wastage,
  type TaxConfig,
} from "./gold";
import { normalizeDigits, parseGramsToMg, parseMoneyToPiasters } from "../format";

const tax: TaxConfig = {
  damghaPiastersPerGram: 900, // ٩ جنيه/جرام — إعداد تجريبي
  vatRateBps: 1400,
  vatAverageMakingPiastersPerGram: { 21: 6441, 18: 9664 },
};

describe("تحويل العيارات", () => {
  it("الصافي الذهبي: ١٠ جرام عيار ٢١ = ٨٫٧٥٠ جرام صافي", () => {
    expect(fineMg(10_000, 21)).toBe(8_750);
    expect(fineMg(10_000, 18)).toBe(7_500);
    expect(fineMg(8_000, 21)).toBe(7_000); // جنيه دهب
  });
  it("مكافئ عيار ٢١: ١٠ جرام عيار ١٨ ≈ ٨٫٥٧١ جرام عيار ٢١", () => {
    expect(equiv21Mg(10_000, 18)).toBe(8_571);
    expect(equiv21Mg(10_000, 21)).toBe(10_000);
  });
});

describe("فاتورة البيع — أربعة سطور", () => {
  it("غويشة ١٢٫٤٥٠ جرام عيار ٢١: معدن + مصنعية + ضريبة على المصنعية فقط + دمغة", () => {
    const l = priceSaleLine(
      { karat: 21, grossMg: 12_450, sellPricePiastersPerGram: 564_500, makingPiastersPerGram: 15_000 },
      tax,
    );
    expect(l.netMg).toBe(12_450);
    expect(l.metalPiasters).toBe(Math.round((12_450 * 564_500) / 1000));
    expect(l.makingPiasters).toBe(Math.round((12_450 * 15_000) / 1000));
    // الضريبة على متوسط المصنعية المتفق عليه (٦٤٫٤١ جنيه/جرام) لا على المعدن ولا على المصنعية الفعلية
    expect(l.vatBasePiasters).toBe(Math.round((12_450 * 6_441) / 1000));
    expect(l.vatPiasters).toBe(Math.round((l.vatBasePiasters * 1400) / 10000));
    expect(l.vatPiasters).toBeLessThan(l.metalPiasters / 100); // ليست ١٤٪ من الإجمالي أبدًا
    expect(l.damghaPiasters).toBe(Math.round((12_450 * 900) / 1000));
    expect(l.totalPiasters).toBe(l.metalPiasters + l.makingPiasters + l.vatPiasters + l.damghaPiasters);
  });
  it("وزن الفصوص يُخصم من القائم قبل أي حساب", () => {
    const l = priceSaleLine(
      { karat: 18, grossMg: 5_000, stoneMg: 800, sellPricePiastersPerGram: 483_000, makingPiastersPerGram: 25_000 },
      tax,
    );
    expect(l.netMg).toBe(4_200);
    expect(l.metalPiasters).toBe(Math.round((4_200 * 483_000) / 1000));
  });
  it("الدمغة إعداد لا ثابت: تغييرها يغيّر الإجمالي", () => {
    const input = { karat: 21 as const, grossMg: 10_000, sellPricePiastersPerGram: 564_500, makingPiastersPerGram: 15_000 };
    const a = priceSaleLine(input, tax);
    const b = priceSaleLine(input, { ...tax, damghaPiastersPerGram: 160 });
    expect(a.totalPiasters - b.totalPiasters).toBe(7_400);
  });
});

describe("شراء الكسر والاستبدال", () => {
  it("الكسر بسعر الشراء مع خصم ظاهر، والمصنعية لا تُرد", () => {
    const s = priceScrapLine({ karat: 21, grossMg: 8_100, buyPricePiastersPerGram: 562_500, deductionBps: 300 });
    expect(s.grossValuePiasters).toBe(Math.round((8_100 * 562_500) / 1000));
    expect(s.deductionPiasters).toBe(Math.round((s.grossValuePiasters * 300) / 10000));
    expect(s.creditPiasters).toBe(s.grossValuePiasters - s.deductionPiasters);
  });
  it("الاستبدال: ساقان منفصلتان والفرق هو الصافي، والجرامات لا تُخفى", () => {
    const ex = priceExchange(
      [{ karat: 21, grossMg: 12_450, sellPricePiastersPerGram: 564_500, makingPiastersPerGram: 15_000 }],
      [{ karat: 21, grossMg: 8_100, buyPricePiastersPerGram: 562_500, deductionBps: 0 }],
      tax,
    );
    expect(ex.netDuePiasters).toBe(ex.saleTotalPiasters - ex.scrapCreditPiasters);
    expect(ex.gramsOutMg).toBe(12_450);
    expect(ex.gramsInMg).toBe(8_100);
    const postings = buildPostings(ex, [{ method: "CASH", amountPiasters: ex.netDuePiasters }]);
    expect(gramsConserved(postings.grams)).toBe(true); // الذهب محفوظ: مجموع القيود صفر لكل عيار
    expect(moneyConserved(postings.money)).toBe(true); // والفلوس متوازنة: مجموعها صفر
    const cash = postings.money.find((m) => m.account === "CASH");
    expect(cash?.deltaPiasters).toBe(ex.netDuePiasters);
  });
});

describe("التقفيل والفاقد", () => {
  it("فرق التقفيل = المعدود − المتوقع", () => {
    const v = closingVariance({
      openingCashPiasters: 1_000_000,
      cashInPiasters: 5_000_000,
      cashOutPiasters: 2_000_000,
      countedCashPiasters: 3_995_000,
      gramsOutMg: 20_000,
      gramsInMg: 8_100,
    });
    expect(v.expectedCashPiasters).toBe(4_000_000);
    expect(v.variancePiasters).toBe(-5_000);
    expect(v.netGramsMg).toBe(-11_900);
  });
  it("فاقد الورشة بالمليجرام والنسبة", () => {
    expect(wastage(100_000, 98_500)).toEqual({ wastageMg: 1_500, wastageBps: 150 });
  });
});

describe("قواعد بحوث العمليات المبكرة", () => {
  it("نطاق التحوط: مركز قصير يطلب التعويض بسعر شراء اليوم", () => {
    const h = assessHedge({ ownedFineMg: 400_000, owedFineMg: 50_000, bandLowFineMg: 380_000, bandHighFineMg: 460_000, buy24PiastersPerGram: 642_000 });
    expect(h.netFineMg).toBe(350_000);
    expect(h.status).toBe("SHORT");
    expect(h.gapFineMg).toBe(30_000);
    expect(h.replacementCostPiasters).toBe(30 * 642_000);
  });
  it("الراكد: رأس مال مجمّد وتكلفته الشهرية", () => {
    const d = assessDeadStock({
      intakeAt: new Date("2026-06-01"),
      now: new Date("2026-12-23"),
      netMg: 10_000,
      karat: 21,
      buyPiastersPerGram: 562_500,
      sunkMakingPiasters: 150_000,
      costOfCapitalBpsPerMonth: 150,
      deadAfterDays: 120,
    });
    expect(d.isDead).toBe(true);
    expect(d.frozenPiasters).toBe(5_625_000 + 150_000);
    expect(d.opportunityCostPiastersPerMonth).toBe(Math.round((d.frozenPiasters * 150) / 10000));
  });
});

describe("إدخال الأرقام العربية والغربية", () => {
  it("تطبيع الأرقام العربية المشرقية", () => {
    expect(normalizeDigits("١٢٫٤٥٠")).toBe("12.450");
    expect(normalizeDigits("12,450")).toBe("12.450");
    expect(parseGramsToMg("١٢٫٤٥٠")).toBe(12_450);
    expect(parseGramsToMg("12.45")).toBe(12_450);
    expect(parseMoneyToPiasters("٥٦٤٥")).toBe(564_500);
    expect(parseMoneyToPiasters("5645.50")).toBe(564_550);
  });
});

describe("نقطة التعادل", () => {
  it("جرامات اليوم اللازمة لتغطية الثابت", () => {
    const b = breakEvenGramsPerDay({ monthlyFixedCostPiasters: 4_500_000, openDaysPerMonth: 26, contributionPiastersPerGram: 15_000 });
    expect(b.gramsPerDayMg).toBe(Math.round((4_500_000 / 26 / 15_000) * 1000));
  });
});

describe("سداد الآجل — الأقدم يتقفل الأول (FIFO)", () => {
  const open = [
    { invoiceId: "inv3", invoiceNumber: 1003, openedAt: new Date("2026-12-20"), openPiasters: 300_000 },
    { invoiceId: "inv1", invoiceNumber: 1001, openedAt: new Date("2026-11-01"), openPiasters: 500_000 },
    { invoiceId: "inv2", invoiceNumber: 1002, openedAt: new Date("2026-12-01"), openPiasters: 200_000 },
  ];
  it("سداد جزئي بيعدّي على الأقدم وبعدين اللي بعده", () => {
    expect(allocateCreditRepayment(open, 650_000)).toEqual([
      { invoiceId: "inv1", invoiceNumber: 1001, amountPiasters: 500_000, remainingPiasters: 0 },
      { invoiceId: "inv2", invoiceNumber: 1002, amountPiasters: 150_000, remainingPiasters: 50_000 },
    ]);
  });
  it("سداد كامل بيقفل كل الفواتير المفتوحة", () => {
    const all = allocateCreditRepayment(open, 1_000_000);
    expect(all.map((a) => a.invoiceNumber)).toEqual([1001, 1002, 1003]);
    expect(all.every((a) => a.remainingPiasters === 0)).toBe(true);
  });
  it("سداد أصغر من أقدم فاتورة بيقللها بس", () => {
    expect(allocateCreditRepayment(open, 100_000)).toEqual([
      { invoiceId: "inv1", invoiceNumber: 1001, amountPiasters: 100_000, remainingPiasters: 400_000 },
    ]);
  });
  it("بيرفض الزيادة عن اللي عليه والصفر والسالب ومفيش آجل", () => {
    expect(() => allocateCreditRepayment(open, 1_000_001)).toThrow();
    expect(() => allocateCreditRepayment(open, 0)).toThrow();
    expect(() => allocateCreditRepayment(open, -50_000)).toThrow();
    expect(() => allocateCreditRepayment([], 50_000)).toThrow();
  });
});

describe("رصيد الورشة بالعيار — مفيش جمع عيارات ويسمّيها ٢١", () => {
  it("١٠ جرام عيار ١٨ + ١٠ جرام عيار ٢١ = ١٨٫٥٧١ مكافئ ٢١ و١٦٫٢٥٠ صافي، مش ٢٠", () => {
    const b = summarizeCounterpartyMovements([
      { karat: 18, gramsMg: 10_000, makingPiasters: 0 },
      { karat: 21, gramsMg: 10_000, makingPiasters: 50_000 },
    ]);
    expect(b.equiv21BalanceMg).toBe(18_571);
    expect(b.fineBalanceMg).toBe(16_250);
    expect(b.byKarat).toEqual([
      { karat: 21, netMg: 10_000, fineMg: 8_750, equiv21Mg: 10_000 },
      { karat: 18, netMg: 10_000, fineMg: 7_500, equiv21Mg: 8_571 },
    ]);
    expect(b.moneyBalancePiasters).toBe(50_000);
  });
  it("الاتجاه السالب بيتحوّل بنفس العيار: صرف ١٠ جرام عيار ١٨ للورشة", () => {
    const b = summarizeCounterpartyMovements([{ karat: 18, gramsMg: -10_000, makingPiasters: -20_000 }]);
    expect(b.equiv21BalanceMg).toBe(-8_571);
    expect(b.fineBalanceMg).toBe(-7_500);
  });
  it("عيارات متقابلة ما بتتصفّرش غلط: +١٠ عيار ١٨ و−١٠ عيار ٢١ = −١٫٤٢٩ مكافئ", () => {
    const b = summarizeCounterpartyMovements([
      { karat: 18, gramsMg: 10_000, makingPiasters: 0 },
      { karat: 21, gramsMg: -10_000, makingPiasters: 0 },
    ]);
    expect(b.equiv21BalanceMg).toBe(-1_429);
    expect(b.fineBalanceMg).toBe(-1_250);
  });
  it("نفس العيار بيتصفّى قبل التحويل (تقريب مرة واحدة): صرف واستلام ٢١", () => {
    const b = summarizeCounterpartyMovements([
      { karat: 21, gramsMg: -80_000, makingPiasters: 0 },
      { karat: 21, gramsMg: 78_650, makingPiasters: 1_179_750 },
      { karat: 24, gramsMg: 5_000, makingPiasters: 0 },
    ]);
    expect(b.byKarat.find((r) => r.karat === 21)?.netMg).toBe(-1_350);
    expect(b.equiv21BalanceMg).toBe(-1_350 + 5_709); // ٥ جرام ٢٤ = ٤٫٩٩٥ صافي ≈ ٥٫٧٠٩ مكافئ ٢١
  });
  it("عيار غير معروف يوقف الحساب بدل ما يتحسب ٢١ بالغلط", () => {
    expect(() => summarizeCounterpartyMovements([{ karat: 22, gramsMg: 1_000, makingPiasters: 0 }])).toThrow();
  });
});
