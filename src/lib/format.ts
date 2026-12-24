// ── طبقة تنسيق الأرقام — عربي أولًا ─────────────────────────────────────────
// Default display: Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) everywhere, via Intl ar-EG.
// A merchant may switch to Western digits in settings (cookie), never default.
// Internal values stay integer mg / piasters regardless of display.
import type { Locale } from "./i18n/ar";

export type DigitStyle = "arab" | "latn";
export const DEFAULT_DIGITS: DigitStyle = "arab";

function intlLocale(locale: Locale, digits: DigitStyle): string {
  if (locale === "ar") return digits === "arab" ? "ar-EG-u-nu-arab" : "ar-EG-u-nu-latn";
  return digits === "arab" ? "en-US-u-nu-arab" : "en-US";
}

export interface FmtOpts {
  locale?: Locale;
  digits?: DigitStyle;
}

export function formatNumber(value: number, opts: FmtOpts & { minFrac?: number; maxFrac?: number } = {}): string {
  return new Intl.NumberFormat(intlLocale(opts.locale ?? "ar", opts.digits ?? DEFAULT_DIGITS), {
    minimumFractionDigits: opts.minFrac ?? 0,
    maximumFractionDigits: opts.maxFrac ?? opts.minFrac ?? 0,
  }).format(value);
}

/** Weight from integer mg → «١٢٫٤٥٠» (always 3 decimals = milligram precision). */
export function formatWeightMg(mg: number, opts: FmtOpts = {}): string {
  return formatNumber(mg / 1000, { ...opts, minFrac: 3, maxFrac: 3 });
}

/** Money from integer piasters → whole pounds unless piasters matter. */
export function formatMoneyPiasters(piasters: number, opts: FmtOpts & { showPiasters?: boolean } = {}): string {
  const frac = opts.showPiasters || piasters % 100 !== 0 ? 2 : 0;
  return formatNumber(piasters / 100, { ...opts, minFrac: frac, maxFrac: frac });
}

/** Price per gram from piasters → pounds, up to 2 decimals. */
export function formatPricePerGram(piastersPerGram: number, opts: FmtOpts = {}): string {
  return formatNumber(piastersPerGram / 100, { ...opts, minFrac: 0, maxFrac: 2 });
}

/** ٪ placement comes from Intl (visually left of the number in RTL, 08c §4.2) —
 *  never append the sign by hand. */
export function formatPercentBps(bps: number, opts: FmtOpts = {}): string {
  return new Intl.NumberFormat(intlLocale(opts.locale ?? "ar", opts.digits ?? DEFAULT_DIGITS), {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(bps / 10_000);
}

export function formatDateTime(d: Date, opts: FmtOpts = {}): string {
  return new Intl.DateTimeFormat(intlLocale(opts.locale ?? "ar", opts.digits ?? DEFAULT_DIGITS), {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(d);
}

export function formatDate(d: Date, opts: FmtOpts = {}): string {
  return new Intl.DateTimeFormat(intlLocale(opts.locale ?? "ar", opts.digits ?? DEFAULT_DIGITS), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Cairo",
  }).format(d);
}

export function formatTime(d: Date, opts: FmtOpts = {}): string {
  return new Intl.DateTimeFormat(intlLocale(opts.locale ?? "ar", opts.digits ?? DEFAULT_DIGITS), {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(d);
}

// ── Input normalisation: accept Arabic-Indic AND Western digits ─────────────
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const EASTERN_DIGITS = "۰۱۲۳۴۵۶۷۸۹"; // Persian/Urdu forms some keyboards emit

export function normalizeDigits(input: string): string {
  let out = "";
  for (const ch of input.trim()) {
    const a = ARABIC_DIGITS.indexOf(ch);
    const e = EASTERN_DIGITS.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (e >= 0) out += String(e);
    else if (ch === "٫" || ch === "," || ch === "٬") {
      // ٫ decimal separator; ٬ thousands separator. A lone comma typed by
      // Egyptian users is almost always a decimal comma in weight/money.
      out += ch === "٬" ? "" : ".";
    } else if (ch === "٪" || ch === "%" || ch === " " || ch === "ـ") continue;
    else out += ch;
  }
  // Thousands separators in Western input: 84,320 → handled above as decimal
  // only when it would break parsing; keep single-dot rule:
  const parts = out.split(".");
  if (parts.length > 2) out = parts.slice(0, -1).join("") + "." + parts[parts.length - 1];
  return out;
}

export function parseDecimal(input: string): number {
  const n = Number(normalizeDigits(input));
  return Number.isFinite(n) ? n : NaN;
}

/** «١٢٫٤٥٠» جرام → 12450 mg. Rounds to the milligram. */
export function parseGramsToMg(input: string): number {
  const g = parseDecimal(input);
  if (!Number.isFinite(g)) return NaN;
  return Math.round(g * 1000);
}

/** «٥٦٤٥٫٥٠» جنيه → 564550 قرش. */
export function parseMoneyToPiasters(input: string): number {
  const v = parseDecimal(input);
  if (!Number.isFinite(v)) return NaN;
  return Math.round(v * 100);
}

/** «٢٫٥» ٪ → 250 bps. */
export function parsePercentToBps(input: string): number {
  const v = parseDecimal(input);
  if (!Number.isFinite(v)) return NaN;
  return Math.round(v * 100);
}
