import { describe, expect, it } from "vitest";
import {
  cairoDayKeyStart,
  expectedDrawerCash,
  expenseError,
  expensePostings,
  isDayLocked,
  shiftDayKey,
} from "./closing";
import { canPerform } from "./permissions";

describe("المتوقع في الدرج — مربوط بمعدود امبارح", () => {
  it("المتوقع = معدود امبارح + حركات النهاردة − المصروفات", () => {
    const r = expectedDrawerCash({
      previousCountedPiasters: 1_250_000, // معدود امبارح: ١٢٬٥٠٠ جنيه
      fallbackOpeningPiasters: 1_000_000, // إعدادات — لازم تتجاهل
      movementsPiasters: 3_400_000, // صافي كاش داخل من البيع والسداد
      expensesPiasters: 85_000, // مصروفات مسجلة
    });
    expect(r.openingPiasters).toBe(1_250_000);
    expect(r.openingSource).toBe("PREVIOUS_COUNTED");
    expect(r.expectedPiasters).toBe(1_250_000 + 3_400_000 - 85_000);
  });

  it("حركات سالبة (شراء كسر أكتر من البيع) بتنقص المتوقع", () => {
    const r = expectedDrawerCash({
      previousCountedPiasters: 500_000,
      fallbackOpeningPiasters: 0,
      movementsPiasters: -420_000,
      expensesPiasters: 0,
    });
    expect(r.expectedPiasters).toBe(80_000);
  });

  it("مفيش تقفيل سابق أصلًا = أول يوم من الإعدادات، وموسوم بمصدره", () => {
    const r = expectedDrawerCash({
      previousCountedPiasters: null,
      fallbackOpeningPiasters: 1_000_000,
      movementsPiasters: 200_000,
      expensesPiasters: 30_000,
    });
    expect(r.openingPiasters).toBe(1_000_000);
    expect(r.openingSource).toBe("SETTINGS");
    expect(r.expectedPiasters).toBe(1_170_000);
  });

  it("معدود امبارح صفر (درج فاضي) مش زي مفيش تقفيل", () => {
    const r = expectedDrawerCash({
      previousCountedPiasters: 0,
      fallbackOpeningPiasters: 1_000_000,
      movementsPiasters: 50_000,
      expensesPiasters: 0,
    });
    expect(r.openingPiasters).toBe(0);
    expect(r.openingSource).toBe("PREVIOUS_COUNTED");
    expect(r.expectedPiasters).toBe(50_000);
  });
});

describe("تسجيل المصروف", () => {
  it("قيداه مجموعهم صفر: كاش خارج ومقابله مصروفات", () => {
    const postings = expensePostings(85_000, "RENT");
    expect(postings).toEqual([
      { account: "CASH", deltaPiasters: -85_000, memo: "مصروف إيجار — كاش خارج من الدرج" },
      { account: "EXPENSE", deltaPiasters: 85_000, memo: "مصروف إيجار" },
    ]);
    expect(postings.reduce((s, p) => s + p.deltaPiasters, 0)).toBe(0);
  });

  it("بيرفض فئة مجهولة ومبلغ صفر/سالب/كسري", () => {
    expect(expenseError({ category: "XXX", amountPiasters: 100, note: "" })).toMatch(/فئة/);
    expect(expenseError({ category: "RENT", amountPiasters: 0, note: "" })).toMatch(/أكبر من صفر/);
    expect(expenseError({ category: "RENT", amountPiasters: -5, note: "" })).toMatch(/أكبر من صفر/);
    expect(expenseError({ category: "RENT", amountPiasters: 10.5, note: "" })).toMatch(/أكبر من صفر/);
    expect(expenseError({ category: "RENT", amountPiasters: 3_000_000_000, note: "" })).toMatch(/أكبر من المعقول/);
  });

  it("«أخرى» لازم لها ملاحظة، والفئات المعروفة تعدي من غيرها", () => {
    expect(expenseError({ category: "OTHER", amountPiasters: 100, note: "  " })).toMatch(/ملاحظة/);
    expect(expenseError({ category: "OTHER", amountPiasters: 100, note: "ضيافة" })).toBeNull();
    expect(expenseError({ category: "TRANSPORT", amountPiasters: 100, note: "" })).toBeNull();
    expect(expenseError({ category: "OWNER_DRAW", amountPiasters: 100, note: "" })).toBeNull();
    expect(expenseError({ category: "BANK_DEPOSIT", amountPiasters: 100, note: "" })).toBeNull();
  });

  it("المصروف للمعلم والكاشير بس، وفتح اليوم المقفول للمعلم بس", () => {
    expect(canPerform("OWNER", "EXPENSE_RECORD")).toBe(true);
    expect(canPerform("CASHIER", "EXPENSE_RECORD")).toBe(true);
    expect(canPerform("SALES", "EXPENSE_RECORD")).toBe(false);
    expect(canPerform("OWNER", "DAY_UNLOCK")).toBe(true);
    expect(canPerform("CASHIER", "DAY_UNLOCK")).toBe(false);
    expect(canPerform("SALES", "DAY_UNLOCK")).toBe(false);
    expect(canPerform("OWNER", "DAY_CLOSE")).toBe(true);
    expect(canPerform("CASHIER", "DAY_CLOSE")).toBe(true);
    expect(canPerform("SALES", "DAY_CLOSE")).toBe(false);
  });
});

describe("قفل اليوم", () => {
  it("مقفول بس لو في تقفيل وحالته مقفولة", () => {
    expect(isDayLocked({ status: "LOCKED" })).toBe(true);
    expect(isDayLocked({ status: "UNLOCKED" })).toBe(false);
    expect(isDayLocked(null)).toBe(false);
    expect(isDayLocked(undefined)).toBe(false);
  });
});

describe("مفاتيح الأيام وبداية يوم القاهرة", () => {
  it("shiftDayKey بيعدي حدود الشهور والسنين", () => {
    expect(shiftDayKey("2026-12-24", -1)).toBe("2026-12-23");
    expect(shiftDayKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDayKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDayKey("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("بداية اليوم الشتوي UTC+٢ والصيفي UTC+٣", () => {
    expect(cairoDayKeyStart("2026-12-24").toISOString()).toBe("2026-12-23T22:00:00.000Z");
    expect(cairoDayKeyStart("2026-07-01").toISOString()).toBe("2026-06-30T21:00:00.000Z");
  });
});
