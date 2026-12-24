// ── التقفيل اليومي والمصروفات ────────────────────────────────────────────────
// قاعدة الدرج: المتوقع = معدود آخر تقفيل مقفول + حركات الكاش من بعده
// − المصروفات المسجلة. «حركات الكاش» بتستبعد قيود المصروفات نفسها
// (expenseId مربوط) عشان المصروف ما يتخصمش مرتين. لو مفيش تقفيل سابق
// أصلًا (أول يوم)، أول اليوم بييجي من إعدادات المحل — وده الاستثناء
// الوحيد، وموسوم بمصدره في كل عرض وسجل.

export const EXPENSE_CATEGORIES = [
  "RENT",
  "WAGES",
  "UTILITIES",
  "TRANSPORT",
  "SUPPLIES",
  "MAINTENANCE",
  "OWNER_DRAW",
  "BANK_DEPOSIT",
  "OTHER",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  RENT: "إيجار",
  WAGES: "مرتبات",
  UTILITIES: "مرافق",
  TRANSPORT: "مواصلات ونقل",
  SUPPLIES: "مستلزمات",
  MAINTENANCE: "صيانة",
  OWNER_DRAW: "سحب المعلم",
  BANK_DEPOSIT: "إيداع بنك",
  OTHER: "أخرى",
};

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

/** حد عملي لقيد واحد — أبعد من أي مصروف محل، وأقرب من حد Int في القاعدة. */
export const MAX_EXPENSE_PIASTERS = 2_000_000_000;

/** رسالة خطأ عربية، أو null لو المصروف صالح للتسجيل. */
export function expenseError(args: {
  category: string;
  amountPiasters: number;
  note: string;
}): string | null {
  if (!isExpenseCategory(args.category)) return "اختار فئة المصروف الأول";
  if (!Number.isInteger(args.amountPiasters) || args.amountPiasters <= 0)
    return "اكتب مبلغ المصروف — لازم يبقى أكبر من صفر";
  if (args.amountPiasters > MAX_EXPENSE_PIASTERS) return "مبلغ المصروف أكبر من المعقول — راجع الرقم";
  // «أخرى» من غير شرح هي بالضبط الثغرة اللي التقفيل معمول عشان يقفلها.
  if (args.category === "OTHER" && args.note.trim() === "")
    return "مصروف «أخرى» لازم له ملاحظة تشرح هو إيه";
  return null;
}

/**
 * قيدا المصروف: كاش خارج من الدرج، ومقابله في حساب المصروفات.
 * المجموع صفر — الدفتر ما بيخلقش فلوس ولا بيضيّعها.
 */
export function expensePostings(
  amountPiasters: number,
  category: ExpenseCategory,
): { account: "CASH" | "EXPENSE"; deltaPiasters: number; memo: string }[] {
  const label = EXPENSE_CATEGORY_LABELS[category];
  return [
    { account: "CASH", deltaPiasters: -amountPiasters, memo: `مصروف ${label} — كاش خارج من الدرج` },
    { account: "EXPENSE", deltaPiasters: amountPiasters, memo: `مصروف ${label}` },
  ];
}

export type OpeningSource = "PREVIOUS_COUNTED" | "SETTINGS";

export interface ExpectedDrawer {
  openingPiasters: number;
  openingSource: OpeningSource;
  movementsPiasters: number;
  expensesPiasters: number;
  expectedPiasters: number;
}

/**
 * المتوقع في الدرج. previousCountedPiasters = معدود آخر تقفيل مقفول
 * (امبارح في الحالة العادية)؛ null بس لو مفيش تقفيل سابق أصلًا، وساعتها
 * أول اليوم من الإعدادات. movementsPiasters = صافي حركات الكاش بعد آخر
 * تقفيل من غير قيود المصروفات، وexpensesPiasters بتتخصم لوحدها —
 * فالمعادلة اللي المعلم شايفها هي نفسها اللي الدفتر حاسبها.
 */
export function expectedDrawerCash(args: {
  previousCountedPiasters: number | null;
  fallbackOpeningPiasters: number;
  movementsPiasters: number;
  expensesPiasters: number;
}): ExpectedDrawer {
  const fromPrevious = args.previousCountedPiasters !== null;
  const openingPiasters = fromPrevious ? args.previousCountedPiasters! : args.fallbackOpeningPiasters;
  return {
    openingPiasters,
    openingSource: fromPrevious ? "PREVIOUS_COUNTED" : "SETTINGS",
    movementsPiasters: args.movementsPiasters,
    expensesPiasters: args.expensesPiasters,
    expectedPiasters: openingPiasters + args.movementsPiasters - args.expensesPiasters,
  };
}

/** اليوم متقفل = في تقفيل وحالته مقفولة. المفتوح بموافقة المعلم مش قفل. */
export function isDayLocked(closing: { status: string } | null | undefined): boolean {
  return closing?.status === "LOCKED";
}

/** يوم قبل/بعد مفتاح يوم (YYYY-MM-DD) — حساب تقويمي نقي بلا منطقة زمنية. */
export function shiftDayKey(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * لحظة بداية يوم القاهرة (Africa/Cairo) كمفتاح يوم، بتوقيت UTC.
 * الإزاحة بتتحسب من Intl لليوم نفسه فالتوقيت الصيفي (UTC+٣) والشتوي
 * (UTC+٢) كل واحد بحسابه — بداية اليوم هي حد نافذة الحركات، وغلطة ساعة
 * فيها تنقل حركة من يوم ليوم.
 */
export function cairoDayKeyStart(dayKey: string): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  // ظهر UTC في اليوم المطلوب: أكيد جوه نفس يوم القاهرة مهما كانت الإزاحة.
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12));
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(noonUtc);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  const offsetMs = wallAsUtc - Math.floor(noonUtc.getTime() / 60_000) * 60_000;
  return new Date(Date.UTC(y, m - 1, d) - offsetMs);
}
