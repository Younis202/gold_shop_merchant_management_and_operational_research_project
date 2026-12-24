// بحوث العمليات — تنبؤ الطلب وتحويل عروض الأسعار.
// قاعدة صارمة: مفيش تنبؤ من غير بيانات نظيفة كفاية. أقل من ٦٠ يوم تقويمي
// و٢٠ يوم بيع فعلي = «لسه بنجمع» برقم الأيام، مش رقم متخمن.

export interface DayGrams {
  dayKey: string; // YYYY-MM-DD Africa/Cairo
  outMg: number; // جرامات خارجة (بيع) في اليوم
}

export const FORECAST_MIN_CALENDAR_DAYS = 60; // بوابة المنتج: مفيش تنبؤ قبل ٦٠ يوم
export const FORECAST_MIN_SELLING_DAYS = 20;

export type Forecast =
  | {
      ready: false;
      calendarDays: number;
      sellingDays: number;
      neededCalendarDays: number;
      neededSellingDays: number;
    }
  | {
      ready: true;
      calendarDays: number;
      sellingDays: number;
      dailyMg: number; // EWMA لجرامات اليوم
      lowMg: number; // حد أدنى تقريبي (EWMA − انحراف البواقي)
      highMg: number;
      weeklyMg: number;
    };

function dayDiff(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** يملأ الأيام الفاضية بصفر بين أول وآخر يوم — اليوم اللي مفيهوش بيع معلومة. */
export function fillDaySeries(days: DayGrams[]): DayGrams[] {
  if (days.length === 0) return [];
  const sorted = [...days].sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  const byKey = new Map<string, number>();
  for (const d of sorted) byKey.set(d.dayKey, (byKey.get(d.dayKey) ?? 0) + d.outMg);
  const out: DayGrams[] = [];
  const span = dayDiff(sorted[0].dayKey, sorted[sorted.length - 1].dayKey);
  for (let i = 0; i <= span; i++) {
    const date = new Date(Date.parse(`${sorted[0].dayKey}T00:00:00Z`) + i * 86_400_000);
    const key = date.toISOString().slice(0, 10);
    out.push({ dayKey: key, outMg: byKey.get(key) ?? 0 });
  }
  return out;
}

/**
 * EWMA (α=٠٫٢) على جرامات البيع اليومية — أنسب من المتوسط البسيط لطلب
 * متقلب بسلسلة قصيرة، ونطاقه من انحراف بواقي خطوة واحدة. بيترفض لو
 * البيانات أقل من البوابة، مهما كان الشكل مغري.
 */
export function forecastDailyGrams(days: DayGrams[], alpha = 0.2, asOfDayKey?: string): Forecast {
  if (!(alpha > 0 && alpha <= 1)) throw new Error("alpha بره (0,1]");
  // السلسلة تنتهي عند آخر يوم مكتمل: ذيل الصمت بعد آخر بيع أيام تقويمية
  // حقيقية، واليوم الجزئي ما يدخلش يجرّ المتوسط لتحت.
  const capped = asOfDayKey ? days.filter((d) => d.dayKey <= asOfDayKey) : days;
  const withTail =
    asOfDayKey && capped.length > 0 && capped.every((d) => d.dayKey < asOfDayKey)
      ? [...capped, { dayKey: asOfDayKey, outMg: 0 }]
      : capped;
  const series = fillDaySeries(withTail);
  const calendarDays = series.length;
  const sellingDays = series.filter((d) => d.outMg > 0).length;
  if (calendarDays < FORECAST_MIN_CALENDAR_DAYS || sellingDays < FORECAST_MIN_SELLING_DAYS) {
    return {
      ready: false,
      calendarDays,
      sellingDays,
      neededCalendarDays: FORECAST_MIN_CALENDAR_DAYS,
      neededSellingDays: FORECAST_MIN_SELLING_DAYS,
    };
  }
  let ewma = series[0].outMg;
  const residuals: number[] = [];
  for (let i = 1; i < series.length; i++) {
    residuals.push(series[i].outMg - ewma);
    ewma = alpha * series[i].outMg + (1 - alpha) * ewma;
  }
  const recent = residuals.slice(-60);
  const meanRes = recent.reduce((s, r) => s + r, 0) / recent.length;
  const sd = Math.sqrt(
    recent.reduce((s, r) => s + (r - meanRes) ** 2, 0) / Math.max(recent.length - 1, 1),
  );
  const dailyMg = Math.round(ewma);
  return {
    ready: true,
    calendarDays,
    sellingDays,
    dailyMg,
    lowMg: Math.max(0, Math.round(ewma - sd)),
    highMg: Math.round(ewma + sd),
    weeklyMg: Math.round(ewma * 7),
  };
}

export type QuoteStatus = "OPEN" | "BOUGHT" | "LEFT";

export interface QuoteStats {
  quotes: number; // كل العروض في الفترة
  open: number; // سأل ولسه ما حسمش
  bought: number;
  left: number;
  decided: number; // اشترى + مشي — دول بس اللي التحويل يتحسب منهم
  conversionBps: number | null; // اشترى ÷ المحسوم — null لو العينة صغيرة
  quotedGramsMg: number;
  topReason: string | null; // أكتر سبب مشي
}

/**
 * تحويل العروض من دورة حياتها نفسها: اللي اشترى بعد ما سأل ÷ اللي حسم
 * (اشترى أو مشي). المفتوح ما يدخلش المقام — لسه ما قالش كلمته، وحسابه
 * «مشتراش» بيظلم النسبة. وفواتير البيع العامة ما تدخلش أصلًا: اللي اشترى
 * من غير ما يسأل مش تحويل عرض. أقل من ٢٠ محسوم = مفيش نسبة تتقال.
 */
export function quoteStats(
  quotes: { gramsMg: number; reason: string | null; status: string }[],
): QuoteStats {
  const bought = quotes.filter((q) => q.status === "BOUGHT").length;
  const left = quotes.filter((q) => q.status === "LEFT").length;
  const decided = bought + left;
  const reasons = new Map<string, number>();
  for (const q of quotes)
    if (q.status === "LEFT" && q.reason) reasons.set(q.reason, (reasons.get(q.reason) ?? 0) + 1);
  const topReason = [...reasons.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return {
    quotes: quotes.length,
    open: quotes.length - decided,
    bought,
    left,
    decided,
    conversionBps: decided >= 20 ? Math.round((bought / decided) * 10_000) : null,
    quotedGramsMg: quotes.reduce((s, q) => s + q.gramsMg, 0),
    topReason,
  };
}

/** حسم عرض: من مفتوح بس، والمشي لازم له سبب من القائمة. */
export function quoteDecisionError(args: {
  status: string;
  decision: string;
  reason: string | null;
}): string | null {
  if (args.status !== "OPEN") return "العرض ده اتحسم خلاص";
  if (args.decision !== "BOUGHT" && args.decision !== "LEFT") return "حسم مش معروف";
  if (args.decision === "LEFT" && !(QUOTE_REASONS as readonly string[]).includes(args.reason ?? ""))
    return "اختار سبب المشي";
  return null;
}

export const QUOTE_REASONS = ["السعر", "المصنعية", "بيفكر", "مش لاقي طلبه"] as const;

export function quoteError(input: {
  karat: number;
  gramsMg: number;
  makingPiastersPerGram: number;
  reason: string | null;
}): string | null {
  if (![14, 18, 21, 24].includes(input.karat)) return "العيار مش معروف";
  if (!Number.isFinite(input.gramsMg) || input.gramsMg < 0 || input.gramsMg > 5_000_000)
    return "الوزن مش مظبوط";
  if (
    !Number.isFinite(input.makingPiastersPerGram) ||
    input.makingPiastersPerGram < 0 ||
    input.makingPiastersPerGram > 10_000_000
  )
    return "المصنعية مش مظبوطة";
  if (input.gramsMg === 0 && input.makingPiastersPerGram === 0) return "اكتب الوزن أو المصنعية الأول";
  if (input.reason !== null && !(QUOTE_REASONS as readonly string[]).includes(input.reason))
    return "سبب مش معروف";
  return null;
}
