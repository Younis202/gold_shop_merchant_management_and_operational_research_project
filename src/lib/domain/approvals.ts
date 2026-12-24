// ── maker–checker: اللي يطلب مش هو اللي يوافق ────────────────────────────────
// العمليات الخطرة (خصم فوق حد الدور، تسليم أمانة، عكس فاتورة) ما بتتنفذش
// بإيد صاحبها لوحده: غير المعلم يطلب، والمعلم يوافق برقمه السري على الشاشة،
// والطلب والموافقة والتنفيذ بيتسجلوا في التدقيق باسم الاتنين.
// المعلم نفسه بينفذ مباشرة — هو صاحب المحل، والموافقة من نفسه لنفسه تمثيلية.

import { discountLimitForRole, type DiscountLimits, type Role } from "./permissions";

export type ApprovalKind = "DISCOUNT_OVERRIDE" | "CUSTODY_DELIVERY" | "INVOICE_REVERSAL";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export const APPROVAL_KINDS: ApprovalKind[] = [
  "DISCOUNT_OVERRIDE",
  "CUSTODY_DELIVERY",
  "INVOICE_REVERSAL",
];

/** تسليم الأمانة والعكس: أي دور غير المعلم محتاج موافقة معلم. */
export function needsOwnerApproval(role: Role, kind: ApprovalKind): boolean {
  void kind;
  return role !== "OWNER";
}

/**
 * الخصم فوق حد الدور محتاج موافقة — بس الخصم نفسه لازم يكون سليم الأول
 * (موجب ومش أكبر من إجمالي البيع)؛ الموافقة ما بتصلّحش رقم غلط.
 */
export function discountNeedsApproval(
  role: Role,
  discountPiasters: number,
  saleTotalPiasters: number,
  limits: DiscountLimits,
): boolean {
  if (role === "OWNER") return false;
  if (!Number.isInteger(discountPiasters) || discountPiasters <= 0) return false;
  if (discountPiasters > saleTotalPiasters) return false;
  return discountPiasters > discountLimitForRole(role, limits);
}

/** قرار الموافقة: طلب معلّق، والموافق معلم، ومش هو اللي طلب. */
export function approvalDecisionError(args: {
  status: string;
  requestedById: string;
  approverId: string;
  approverRole: Role;
}): string | null {
  if (args.status !== "PENDING") return "الطلب ده اتحسم خلاص — مش مستني موافقة";
  if (args.approverRole !== "OWNER") return "الموافقة برقم المعلم بس";
  if (args.approverId === args.requestedById)
    return "اللي طلب ما يوافقش لنفسه — لازم معلم تاني";
  return null;
}

// ── إدارة المستخدمين والرقم السري ────────────────────────────────────────────
// الرقم السري ٤–٦ أرقام (بعد تحويل الأرقام العربية لغربية في طبقة الإدخال)،
// ومش رقم مكرر كله — ١١١١ بتاعة التجربة ما تنفعش رقم محل حقيقي.

export const USER_ROLES: Role[] = ["OWNER", "SALES", "CASHIER"];

export function pinError(pin: string): string | null {
  if (!/^[0-9]{4,6}$/.test(pin)) return "الرقم السري لازم يبقى من ٤ لـ ٦ أرقام";
  if (/^([0-9])\1+$/.test(pin)) return "الرقم السري ما ينفعش يبقى رقم واحد مكرر — اختار رقم أصعب";
  return null;
}

export function newUserError(args: { name: string; role: string; pin: string; pinConfirm: string }): string | null {
  if (args.name.trim().length < 2) return "اكتب اسم المستخدم";
  if (!(USER_ROLES as string[]).includes(args.role)) return "اختار دور المستخدم";
  const err = pinError(args.pin);
  if (err) return err;
  if (args.pin !== args.pinConfirm) return "الرقم السري والتأكيد مش زي بعض";
  return null;
}

export function changePinError(args: { pin: string; pinConfirm: string }): string | null {
  const err = pinError(args.pin);
  if (err) return err;
  if (args.pin !== args.pinConfirm) return "الرقم السري والتأكيد مش زي بعض";
  return null;
}

/**
 * إيقاف مستخدم: المعلم ما يوقفش نفسه، وآخر معلم شغال ما يتوقفش —
 * محل من غير معلم شغال يعني محدش يوافق ولا يدير، والمحل يقفل على نفسه.
 */
export function deactivateError(args: {
  actorId: string;
  targetId: string;
  targetRole: Role;
  targetActive: boolean;
  activeOwnerCount: number;
}): string | null {
  if (!args.targetActive) return "المستخدم ده موقوف أصلًا";
  if (args.actorId === args.targetId) return "ما تقدرش توقف نفسك وانت داخل";
  if (args.targetRole === "OWNER" && args.activeOwnerCount <= 1)
    return "ده آخر معلم شغال — المحل لازم يفضل فيه معلم واحد على الأقل";
  return null;
}
