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
  // تسلسل صاعد/نازل (١٢٣٤، ٤٣٢١) أول ما يتجرب — ممنوع زي المكرر
  const digits = [...pin].map(Number);
  const step = digits[1] - digits[0];
  if ((step === 1 || step === -1) && digits.every((d, i) => i === 0 || d - digits[i - 1] === step))
    return "الرقم السري ما ينفعش يبقى أرقام متسلسلة — اختار رقم أصعب";
  return null;
}

export function userNameError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2) return "اكتب اسم المستخدم";
  if (trimmed.length > 60 || /[\r\n]/.test(trimmed)) return "الاسم طويل أو فيه أسطر — اكتبه مختصر";
  return null;
}

export function newUserError(args: { name: string; role: string; pin: string; pinConfirm: string }): string | null {
  const nameErr = userNameError(args.name);
  if (nameErr) return nameErr;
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

/** أرقام البذرة التجريبية — معروفة للكل، فهي مؤقتة بالتعريف. */
export const DEMO_PINS = ["1111", "2222", "3333"] as const;

export function isDemoPin(pin: string): boolean {
  return (DEMO_PINS as readonly string[]).includes(pin);
}

/**
 * بوابة الرقم المؤقت: بره وضع العرض الصريح (NEXT_PUBLIC_DEMO=1) اللي رقمه
 * مؤقت ما يشتغلش قبل ما يختار رقمه بنفسه — حتى لو المحل مشغّل وضع تطوير،
 * الرقم المعروف ما يبقاش مفتاح محل حقيقي. وضع العرض بس هو الاستثناء.
 */
export function pinGateRequired(
  env: { NEXT_PUBLIC_DEMO?: string; [key: string]: string | undefined },
  mustChangePin: boolean,
): boolean {
  return mustChangePin && env.NEXT_PUBLIC_DEMO !== "1";
}

/** تعديل الاسم والدور: اسم صالح ودور معروف، والباقي حراس في الأكشن. */
export function editUserError(args: { name: string; role: string }): string | null {
  const nameErr = userNameError(args.name);
  if (nameErr) return nameErr;
  if (!(USER_ROLES as string[]).includes(args.role)) return "اختار دور المستخدم";
  return null;
}

/**
 * تغيير الدور: المعلم ما ينزّلش نفسه (معلم تاني يعملها)، وآخر معلم شغال
 * ما يتنزّلش — نفس قاعدة الإيقاف، المحل ما يقفلش على نفسه.
 */
export function roleChangeError(args: {
  actorId: string;
  targetId: string;
  targetRole: Role;
  newRole: Role;
  targetActive: boolean;
  activeOwnerCount: number;
}): string | null {
  if (args.newRole === args.targetRole) return null;
  if (args.actorId === args.targetId)
    return "ما تقدرش تغيّر دورك بنفسك — معلم تاني يعملها";
  if (
    args.targetRole === "OWNER" &&
    args.newRole !== "OWNER" &&
    args.targetActive &&
    args.activeOwnerCount <= 1
  )
    return "ده آخر معلم شغال — المحل لازم يفضل فيه معلم واحد على الأقل";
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
