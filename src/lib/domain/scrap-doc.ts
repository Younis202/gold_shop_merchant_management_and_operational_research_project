// ── توثيق شراء الدهب القديم (الكسر) ─────────────────────────────────────────
// Buying old gold without a named seller, an ID sighting and a tested karat
// is the legal/theft hole flagged in docs/research/18 (P0 #9). Rules:
// - The full national ID NEVER leaves the counter device and is never
//   stored: the clerk sights the بطاقة, the system keeps only the last ٤
//   digits (masked) plus the clerk's attestation that the card was seen.
//   That also keeps the offline outbox free of plaintext IDs.
// - Pricing uses the ASSAY karat (عيار الاختبار), not the seller's claimed
//   karat; both are recorded so a dispute can be re-read from the invoice.

import { normalizeDigits } from "@/lib/format";
import { isKarat } from "./gold";

export interface ScrapSellerDoc {
  /** Seller name (or the registered customer's name). */
  name: string;
  /** Last 4 digits only — the full number is never transmitted or stored. */
  nationalIdLast4: string;
  /** Clerk attests the physical بطاقة was sighted at the counter. */
  idSighted: boolean;
  /** Photo reference (file name) placeholder until upload storage lands. */
  photoRef?: string | null;
}

/** «٢٩٠٠١٠١١٢٣٤٥٦٧» → masked display «••••٤٥٦٧» inputs are Western digits here. */
export function maskNationalId(last4: string): string {
  const digits = normalizeDigits(last4).replace(/\D/g, "");
  return digits.length === 4 ? `••••${digits}` : "••••";
}

/**
 * Validate a full national ID typed at the counter and reduce it to its
 * last 4 digits. Returns null when it is not a 14-digit Egyptian ID.
 * The full value exists only in this call frame.
 */
export function nationalIdLast4(fullId: string): string | null {
  const digits = normalizeDigits(fullId).replace(/[\s-]/g, "");
  if (!/^\d{14}$/.test(digits)) return null;
  return digits.slice(-4);
}

/** Arabic error message, or null when the scrap documentation is complete. */
export function scrapDocError(doc: ScrapSellerDoc | null | undefined): string | null {
  if (!doc || !doc.name.trim()) return "شراء الدهب القديم لازم يكون باسم البائع — اكتب اسمه أو اختار زبون مسجل";
  if (!/^\d{4}$/.test(doc.nationalIdLast4))
    return "اكتب رقم بطاقة البائع (١٤ رقم) — النظام بيحتفظ بآخر ٤ أرقام بس";
  if (!doc.idSighted) return "علّم على «شفت البطاقة» بعد ما تشوف بطاقة البائع بعينك";
  return null;
}

/** Assay karat wins for pricing; claimed karat is the fallback only. */
export function assayKaratOf(line: { karat: number; assayKarat?: number | null }): number {
  return line.assayKarat != null && isKarat(line.assayKarat) ? line.assayKarat : line.karat;
}

export function assayError(claimedKarat: number, assayKarat: number | null | undefined): string | null {
  if (!isKarat(claimedKarat)) return "عيار الدهب القديم غير معروف";
  if (assayKarat == null || !isKarat(assayKarat))
    return "لازم عيار اختبار لكل قطعة قديمة — اختبر واكتب العيار اللي طلع";
  return null;
}
