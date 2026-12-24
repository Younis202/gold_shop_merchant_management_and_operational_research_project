import { describe, expect, it } from "vitest";
import {
  approvalDecisionError,
  changePinError,
  deactivateError,
  discountNeedsApproval,
  editUserError,
  isDemoPin,
  needsOwnerApproval,
  pinGateRequired,
  roleChangeError,
  newUserError,
  pinError,
} from "./approvals";

const limits = { discountLimitSalesPiasters: 50_000, discountLimitCashierPiasters: 0 };

describe("maker–checker: مين محتاج موافقة المعلم", () => {
  it("تسليم الأمانة والعكس لغير المعلم بس", () => {
    for (const kind of ["CUSTODY_DELIVERY", "INVOICE_REVERSAL"] as const) {
      expect(needsOwnerApproval("OWNER", kind)).toBe(false);
      expect(needsOwnerApproval("SALES", kind)).toBe(true);
      expect(needsOwnerApproval("CASHIER", kind)).toBe(true);
    }
  });

  it("الخصم فوق حد الدور بس هو اللي يطلب موافقة", () => {
    expect(discountNeedsApproval("SALES", 50_000, 1_000_000, limits)).toBe(false);
    expect(discountNeedsApproval("SALES", 50_001, 1_000_000, limits)).toBe(true);
    expect(discountNeedsApproval("CASHIER", 1, 1_000_000, limits)).toBe(true);
    expect(discountNeedsApproval("CASHIER", 0, 1_000_000, limits)).toBe(false);
    expect(discountNeedsApproval("OWNER", 900_000, 1_000_000, limits)).toBe(false);
  });

  it("الموافقة ما بتصلّحش خصم غلط: سالب أو أكبر من البيع مرفوض أصلًا", () => {
    expect(discountNeedsApproval("SALES", -5, 1_000_000, limits)).toBe(false);
    expect(discountNeedsApproval("SALES", 1_000_001, 1_000_000, limits)).toBe(false);
  });

  it("اللي طلب ما يوافقش لنفسه، والطلب المحسوم ما يتحسمش تاني", () => {
    const base = { status: "PENDING", requestedById: "sales1", approverId: "owner1", approverRole: "OWNER" as const };
    expect(approvalDecisionError(base)).toBeNull();
    expect(approvalDecisionError({ ...base, approverId: "sales1" })).not.toBeNull();
    expect(approvalDecisionError({ ...base, approverRole: "SALES" })).not.toBeNull();
    expect(approvalDecisionError({ ...base, status: "APPROVED" })).not.toBeNull();
    expect(approvalDecisionError({ ...base, status: "REJECTED" })).not.toBeNull();
  });
});

describe("إدارة المستخدمين والرقم السري", () => {
  it("الرقم السري ٤–٦ أرقام ومش مكرر كله", () => {
    expect(pinError("4821")).toBeNull();
    expect(pinError("482135")).toBeNull();
    expect(pinError("482")).not.toBeNull();
    expect(pinError("4821357")).not.toBeNull();
    expect(pinError("48a1")).not.toBeNull();
    expect(pinError("1111")).not.toBeNull();
    expect(pinError("0000")).not.toBeNull();
    expect(pinError("1234")).not.toBeNull(); // تسلسلي
    expect(pinError("4321")).not.toBeNull();
    expect(pinError("12345")).not.toBeNull();
  });

  it("بوابة الرقم المؤقت: شغالة بره وضع العرض بس", () => {
    expect(isDemoPin("1111")).toBe(true);
    expect(isDemoPin("7392")).toBe(false);
    expect(pinGateRequired({}, true)).toBe(true);
    expect(pinGateRequired({ NEXT_PUBLIC_DEMO: "1" }, true)).toBe(false);
    expect(pinGateRequired({}, false)).toBe(false);
  });

  it("تعديل الاسم والدور: لا تنزيل آخر معلم ولا دور نفسك", () => {
    expect(editUserError({ name: "سارة", role: "CASHIER" })).toBeNull();
    expect(editUserError({ name: " ", role: "CASHIER" })).not.toBeNull();
    expect(editUserError({ name: "سارة", role: "ADMIN" })).not.toBeNull();
    expect(editUserError({ name: "سطر\nجديد", role: "SALES" })).not.toBeNull();
    const base = { actorId: "owner1", targetId: "owner2", targetRole: "OWNER" as const, newRole: "SALES" as const, targetActive: true, activeOwnerCount: 1 };
    expect(roleChangeError(base)).not.toBeNull(); // آخر معلم
    expect(roleChangeError({ ...base, activeOwnerCount: 2 })).toBeNull();
    expect(roleChangeError({ ...base, targetId: "owner1", activeOwnerCount: 2 })).not.toBeNull(); // نفسك
    expect(roleChangeError({ ...base, targetRole: "SALES", newRole: "OWNER" })).toBeNull(); // ترقية
    expect(roleChangeError({ ...base, newRole: "OWNER" })).toBeNull(); // مفيش تغيير
  });

  it("مستخدم جديد: اسم ودور ورقم سري متأكد", () => {
    const ok = { name: "سارة الكاشير", role: "CASHIER", pin: "4821", pinConfirm: "4821" };
    expect(newUserError(ok)).toBeNull();
    expect(newUserError({ ...ok, name: " " })).not.toBeNull();
    expect(newUserError({ ...ok, role: "ADMIN" })).not.toBeNull();
    expect(newUserError({ ...ok, pinConfirm: "4822" })).not.toBeNull();
    expect(changePinError({ pin: "7392", pinConfirm: "7392" })).toBeNull();
    expect(changePinError({ pin: "7392", pinConfirm: "7393" })).not.toBeNull();
  });

  it("الإيقاف: لا نفسك ولا آخر معلم شغال", () => {
    const base = { actorId: "owner1", targetId: "sales1", targetRole: "SALES" as const, targetActive: true, activeOwnerCount: 1 };
    expect(deactivateError(base)).toBeNull();
    expect(deactivateError({ ...base, targetId: "owner1" })).not.toBeNull();
    expect(deactivateError({ ...base, targetId: "owner2", targetRole: "OWNER", activeOwnerCount: 1 })).not.toBeNull();
    expect(deactivateError({ ...base, targetId: "owner2", targetRole: "OWNER", activeOwnerCount: 2 })).toBeNull();
    expect(deactivateError({ ...base, targetActive: false })).not.toBeNull();
  });
});
