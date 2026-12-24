import { describe, expect, it } from "vitest";
import { canPerform, discountError, discountLimitForRole } from "./permissions";

const limits = { discountLimitSalesPiasters: 50_000, discountLimitCashierPiasters: 0 };

describe("صلاحيات الأكشنز", () => {
  it("إضافة قطعة للمعلم بس", () => {
    expect(canPerform("OWNER", "PIECE_CREATE")).toBe(true);
    expect(canPerform("SALES", "PIECE_CREATE")).toBe(false);
    expect(canPerform("CASHIER", "PIECE_CREATE")).toBe(false);
  });
  it("الجرد للمعلم والكاشير — البيّاع ما يعتمدش عدّ مخزونه", () => {
    expect(canPerform("OWNER", "STOCKTAKE")).toBe(true);
    expect(canPerform("CASHIER", "STOCKTAKE")).toBe(true);
    expect(canPerform("SALES", "STOCKTAKE")).toBe(false);
  });
  it("الأمانة استلامًا وتسليمًا للمعلم والبيّاع — الكاشير بره دهب الأمانات", () => {
    for (const a of ["CUSTODY_INTAKE", "CUSTODY_STATUS", "CUSTODY_DELIVER"] as const) {
      expect(canPerform("OWNER", a)).toBe(true);
      expect(canPerform("SALES", a)).toBe(true);
      expect(canPerform("CASHIER", a)).toBe(false);
    }
  });
});

describe("حدود الخصم لكل دور", () => {
  it("البيّاع لحد حدّه، والكاشير حدّه صفر افتراضيًا، والمعلم بلا حد", () => {
    expect(discountError("SALES", 50_000, 1_000_000, limits)).toBeNull();
    expect(discountError("SALES", 50_001, 1_000_000, limits)).not.toBeNull();
    expect(discountError("CASHIER", 1, 1_000_000, limits)).not.toBeNull();
    expect(discountError("CASHIER", 0, 1_000_000, limits)).toBeNull();
    expect(discountError("OWNER", 900_000, 1_000_000, limits)).toBeNull();
    expect(discountLimitForRole("OWNER", limits)).toBe(Number.POSITIVE_INFINITY);
  });
  it("حد كاشير مرفوع من المعلم بيشتغل", () => {
    const raised = { ...limits, discountLimitCashierPiasters: 10_000 };
    expect(discountError("CASHIER", 10_000, 1_000_000, raised)).toBeNull();
    expect(discountError("CASHIER", 10_001, 1_000_000, raised)).not.toBeNull();
  });
  it("خصم سالب أو أكبر من إجمالي البيع مرفوض حتى للمعلم", () => {
    expect(discountError("OWNER", -1, 1_000_000, limits)).not.toBeNull();
    expect(discountError("OWNER", 1_000_001, 1_000_000, limits)).not.toBeNull();
    expect(discountError("SALES", 100, 0, limits)).not.toBeNull(); // شراء كسر بس: مفيش خصم
  });
});
