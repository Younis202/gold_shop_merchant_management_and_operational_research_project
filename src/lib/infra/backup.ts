import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { db, TENANT_ID } from "./db";
import type { Prisma } from "@/generated/prisma/client";
import { encryptBackup } from "@/lib/domain/backup";
import { appendAudit } from "./audit";
import { resetInvoiceCounter } from "./sequence";
import {
  buildBackup,
  inspectBackup,
  validateBackup,
  type BackupFile,
  type BackupTables,
} from "@/lib/domain/backup";

// جمع النسخة الكاملة واستعادتها. النسخة فيها كل جداول الدفتر (بما فيها
// هاشات PIN والأرقام القومية — من غيرها الاستعادة ناقصة) ما عدا جلسات
// الأجهزة: بعد الاستعادة الكل يسجل دخول من جديد. للمعلم بس، ويفضل مشفرة.

type Row = Record<string, unknown>;

/** صفوف Prisma فيها Date — النسخة JSON نقي بتواريخ ISO. */
function plain(rows: unknown[]): Row[] {
  return JSON.parse(JSON.stringify(rows)) as Row[];
}

export async function collectBackup(): Promise<BackupFile> {
  // لقطة متسقة: كل الجداول جوه معاملة قراءة واحدة — بيع أثناء الجمع ما
  // يعملش نسخة ممزقة (فاتورة من غير قيودها) بصمتها سليمة على التمزق.
  return db.$transaction((tx) => collectBackupTx(tx), { timeout: 60_000 });
}

async function collectBackupTx(db: Prisma.TransactionClient): Promise<BackupFile> {
  const t = TENANT_ID;
  const [
    settings, taxRuleVersions, users, customers, counterparties, priceBoards, priceLines, pieces,
    invoices, invoiceLines, payments, gramPostings, expenses, moneyPostings,
    counterpartyMovements, custodyItems, dailyClosings, stocktakes, quoteLogs, approvalRequests, auditEvents,
  ] = await Promise.all([
    db.shopSetting.findMany({ where: { tenantId: t } }),
    db.taxRuleVersion.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.user.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.customer.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.counterparty.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.priceBoard.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.priceLine.findMany({ where: { board: { tenantId: t } }, orderBy: { id: "asc" } }),
    db.piece.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.invoice.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.invoiceLine.findMany({ where: { invoice: { tenantId: t } }, orderBy: { id: "asc" } }),
    db.payment.findMany({ where: { invoice: { tenantId: t } }, orderBy: { id: "asc" } }),
    db.gramPosting.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.expense.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.moneyPosting.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.counterpartyMovement.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.custodyItem.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.dailyClosing.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.stocktake.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.quoteLog.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.approvalRequest.findMany({ where: { tenantId: t }, orderBy: { id: "asc" } }),
    db.auditEvent.findMany({ where: { tenantId: t }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  const tables: BackupTables = {
    settings: plain(settings),
    taxRuleVersions: plain(taxRuleVersions),
    users: plain(users),
    customers: plain(customers),
    counterparties: plain(counterparties),
    priceBoards: plain(priceBoards),
    priceLines: plain(priceLines),
    pieces: plain(pieces),
    invoices: plain(invoices),
    invoiceLines: plain(invoiceLines),
    payments: plain(payments),
    gramPostings: plain(gramPostings),
    expenses: plain(expenses),
    moneyPostings: plain(moneyPostings),
    counterpartyMovements: plain(counterpartyMovements),
    custodyItems: plain(custodyItems),
    dailyClosings: plain(dailyClosings),
    stocktakes: plain(stocktakes),
    quoteLogs: plain(quoteLogs),
    approvalRequests: plain(approvalRequests),
    auditEvents: plain(auditEvents),
  };
  return buildBackup(tables, TENANT_ID);
}

/** تواريخ ISO في النسخة ترجع Date قبل الإدخال (كل حقول التاريخ بتنتهي بـ At). */
function revive(rows: Row[]): Row[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k, k.endsWith("At") && typeof v === "string" ? new Date(v) : v]),
    ),
  );
}

export interface RestoreResult {
  counts: BackupFile["counts"];
  exportedAt: string;
  /** نسخة أمان من الحالة قبل الاستعادة اتكتبت على الجهاز، لو أمكن. */
  preRestoreSnapshot: string | null;
}

/**
 * استعادة كاملة في معاملة واحدة: تحقق (صيغة/محل/أعداد/بصمة) الأول، وبعدين
 * مسح وإدخال بترتيب العلاقات. أي فشل = rollback والدفتر الحالي زي ما هو.
 * الجلسات كلها بتتلغي، وعدّاد الفواتير بيرجع لآخر رقم مستعاد.
 */
export async function restoreBackup(value: unknown, actorName: string): Promise<RestoreResult> {
  const validation = validateBackup(value, TENANT_ID);
  if (!validation.ok) throw new Error(validation.error);
  const inspection = inspectBackup(value, TENANT_ID);
  if (!inspection.ok) throw new Error(inspection.error ?? "سلسلة التدقيق جوه النسخة مكسورة");
  const { backup } = validation;
  const tables = backup.tables;

  let preRestoreSnapshot: string | null = null;
  try {
    const dir = path.join(process.cwd(), "backups");
    await mkdir(dir, { recursive: true });
    const passphrase = process.env.BACKUP_PASSPHRASE ?? "";
    const file = path.join(dir, `pre-restore-${new Date().toISOString().replace(/[:.]/g, "-")}${passphrase ? ".encrypted" : ""}.json`);
    const snapshot = await collectBackup();
    // نسخة الأمان فيها هاشات PIN وأرقام قومية: مشفرة لو في كلمة سر،
    // وغير كده صلاحيات ٠٦٠٠ على جهاز المحل بس.
    await writeFile(file, JSON.stringify(passphrase ? encryptBackup(snapshot, passphrase) : snapshot, null, 2), { mode: 0o600 });
    preRestoreSnapshot = file;
  } catch (e) {
    // مفيش نسخة أمان = مفيش مسح. الاستعادة من غير شبكة أمان مقامرة بالدفتر.
    throw new Error(`نسخة الأمان قبل الاستعادة فشلت (${e instanceof Error ? e.message : "خطأ قرص"}) — الاستعادة وقفت والدفتر زي ما هو`);
  }

  const t = TENANT_ID;
  await db.$transaction(
    async (tx) => {
      // مسح بترتيب عكسي للعلاقات
      await tx.sessionDevice.deleteMany({ where: { tenantId: t } });
      await tx.auditEvent.deleteMany({ where: { tenantId: t } });
      await tx.quoteLog.deleteMany({ where: { tenantId: t } });
      await tx.approvalRequest.deleteMany({ where: { tenantId: t } });
      await tx.stocktake.deleteMany({ where: { tenantId: t } });
      await tx.dailyClosing.deleteMany({ where: { tenantId: t } });
      await tx.custodyItem.deleteMany({ where: { tenantId: t } });
      await tx.counterpartyMovement.deleteMany({ where: { tenantId: t } });
      await tx.moneyPosting.deleteMany({ where: { tenantId: t } });
      await tx.expense.deleteMany({ where: { tenantId: t } });
      await tx.gramPosting.deleteMany({ where: { tenantId: t } });
      await tx.payment.deleteMany({ where: { invoice: { tenantId: t } } });
      await tx.invoiceLine.deleteMany({ where: { invoice: { tenantId: t } } });
      await tx.invoice.deleteMany({ where: { tenantId: t } });
      await tx.piece.deleteMany({ where: { tenantId: t } });
      await tx.priceLine.deleteMany({ where: { board: { tenantId: t } } });
      await tx.priceBoard.deleteMany({ where: { tenantId: t } });
      await tx.customer.deleteMany({ where: { tenantId: t } });
      await tx.counterparty.deleteMany({ where: { tenantId: t } });
      await tx.user.deleteMany({ where: { tenantId: t } });
      await tx.shopSetting.deleteMany({ where: { tenantId: t } });
      await tx.taxRuleVersion.deleteMany({ where: { tenantId: t } });

      // إدخال بترتيب العلاقات. الصفوف متحققة بالبصمة؛ cast واحد لكل جدول.
      await tx.shopSetting.createMany({ data: revive(tables.settings) as never });
      await tx.taxRuleVersion.createMany({ data: revive(tables.taxRuleVersions) as never });
      await tx.user.createMany({ data: revive(tables.users) as never });
      await tx.customer.createMany({ data: revive(tables.customers) as never });
      await tx.counterparty.createMany({ data: revive(tables.counterparties) as never });
      await tx.priceBoard.createMany({ data: revive(tables.priceBoards) as never });
      await tx.priceLine.createMany({ data: revive(tables.priceLines) as never });
      await tx.piece.createMany({ data: revive(tables.pieces) as never });
      await tx.invoice.createMany({ data: revive(tables.invoices) as never });
      await tx.invoiceLine.createMany({ data: revive(tables.invoiceLines) as never });
      await tx.payment.createMany({ data: revive(tables.payments) as never });
      await tx.gramPosting.createMany({ data: revive(tables.gramPostings) as never });
      await tx.expense.createMany({ data: revive(tables.expenses) as never });
      await tx.moneyPosting.createMany({ data: revive(tables.moneyPostings) as never });
      await tx.counterpartyMovement.createMany({ data: revive(tables.counterpartyMovements) as never });
      await tx.custodyItem.createMany({ data: revive(tables.custodyItems) as never });
      await tx.dailyClosing.createMany({ data: revive(tables.dailyClosings) as never });
      await tx.stocktake.createMany({ data: revive(tables.stocktakes) as never });
      // نسخ قبل دورة الحياة: الحالة تُستنتج من bought/السبب بدل ما ترجع مفتوحة كلها
      await tx.quoteLog.createMany({
        data: revive(tables.quoteLogs).map((q) => ({
          ...q,
          status: typeof q.status === "string" ? q.status : q.bought ? "BOUGHT" : q.reason ? "LEFT" : "OPEN",
        })) as never,
      });
      await tx.approvalRequest.createMany({ data: revive(tables.approvalRequests) as never });
      await tx.auditEvent.createMany({ data: revive(tables.auditEvents) as never });

      const lastNumber = tables.invoices.reduce(
        (max, inv) => Math.max(max, typeof inv.number === "number" ? inv.number : 0),
        0,
      );
      await resetInvoiceCounter(tx, t, lastNumber);
      await appendAudit(tx, {
        actorId: null,
        action: "BACKUP_RESTORED",
        entity: "Backup",
        summary: `استعادة نسخة احتياطية بتاريخ ${backup.exportedAt.slice(0, 10)} بواسطة ${actorName} — كل الجلسات اتلغت`,
      });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  return { counts: backup.counts, exportedAt: backup.exportedAt, preRestoreSnapshot };
}
