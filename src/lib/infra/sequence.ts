import type { Prisma } from "@/generated/prisma/client";

// عدّادات تسلسلية ذرّية بدل «اقرا آخر رقم وزوّد واحد» اللي بيتصادم مع
// الكتابة المتزامنة. upsert بـ increment عملية واحدة: أول مرة بيتبني من
// آخر رقم فاتورة موجود (بيانات قبل العدّاد)، وبعد كده كل زيادة ذرّية.
// في Postgres تحديث صف العدّاد بيقفله لحد نهاية المعاملة، فالمعاملات
// المتزامنة بتتسلسل على الرقم بدل ما تطلع نفس الرقم.

/** أول رقم فاتورة في محل فاضي (الأرقام بتبدأ من ١٠٠١ تاريخيًا). */
export const FIRST_INVOICE_NUMBER = 1001;

export function initialInvoiceCounterValue(lastExistingNumber: number | null | undefined): number {
  return Math.max(lastExistingNumber ?? 0, FIRST_INVOICE_NUMBER - 1) + 1;
}

export async function nextInvoiceNumber(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<number> {
  const last = await tx.invoice.findFirst({
    where: { tenantId },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const counter = await tx.sequenceCounter.upsert({
    where: { id: `invoice:${tenantId}` },
    create: { id: `invoice:${tenantId}`, value: initialInvoiceCounterValue(last?.number) },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

/**
 * قفل سلسلة التدقيق: زيادة عدّاد التدقيق جوه نفس المعاملة بتسلسل أي
 * معاملتين بيضيفوا حدث تدقيق، فمفيش فرعين بنفس prevHash. القيمة نفسها
 * مش مستخدمة — الصف هو القفل. ترتيب الأقفال ثابت في كل المسارات:
 * عدّاد الفاتورة الأول، وبعده عدّاد التدقيق، فمفيش deadlock.
 */
export async function lockAuditChain(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
  await tx.sequenceCounter.upsert({
    where: { id: `audit:${tenantId}` },
    create: { id: `audit:${tenantId}`, value: 1 },
    update: { value: { increment: 1 } },
  });
}

/** بعد الاستعادة: العدّاد يرجع لآخر رقم فاتورة مستعاد عشان مفيش تصادم. */
export async function resetInvoiceCounter(
  tx: Prisma.TransactionClient,
  tenantId: string,
  lastExistingNumber: number | null | undefined,
): Promise<void> {
  const value = Math.max(lastExistingNumber ?? 0, FIRST_INVOICE_NUMBER - 1);
  await tx.sequenceCounter.upsert({
    where: { id: `invoice:${tenantId}` },
    create: { id: `invoice:${tenantId}`, value },
    update: { value },
  });
}
