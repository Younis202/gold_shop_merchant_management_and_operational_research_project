import { ar, DEFAULT_LOCALE, type Locale, type Messages } from "./ar";

// English scaffold: partial by design, never the default. Missing keys fall
// back to Arabic so a half-translated locale can never break the till.
type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : string };
const en: DeepPartial<Messages> = {
  appName: "Al-Haramain",
  nav: { dashboard: "Owner board", pos: "Till", inventory: "Stock & count" },
};

const catalogues: Record<Locale, DeepPartial<Messages>> = { ar, en };

function lookup(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const p of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/** Typed message access: t(locale, "pos.netDue") — falls back to Arabic. */
export function t(locale: Locale, key: string): string {
  const path = key.split(".");
  const v = lookup(catalogues[locale], path) ?? lookup(ar, path);
  return typeof v === "string" ? v : key;
}

export function messages(locale: Locale = DEFAULT_LOCALE): Messages {
  // Arabic is complete; for other locales we deep-merge over Arabic.
  if (locale === "ar") return ar;
  const merge = (base: unknown, over: unknown): unknown => {
    if (over == null) return base;
    if (typeof base !== "object" || base == null) return over;
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [k, v] of Object.entries(over as Record<string, unknown>)) out[k] = merge(out[k], v);
    return out;
  };
  return merge(ar, catalogues[locale]) as Messages;
}

export { ar, DEFAULT_LOCALE, LOCALE_DIR, type Locale, type Messages } from "./ar";
