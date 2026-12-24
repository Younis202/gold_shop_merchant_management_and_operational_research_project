import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { verifyAuditChain, type AuditChainRow, type AuditChainVerdict } from "./audit-chain";

// نسخة احتياطية كاملة قابلة للاستعادة — صيغة مُصدَّرة ببصمة تحقق، وتشفير
// اختياري بكلمة سر (AES-256-GCM + scrypt). وحدة نقية: مفيش قاعدة بيانات
// هنا، الجمع والاستعادة في infra/backup.ts.
//
// النسخة الكاملة حساسة: فيها هاشات PIN وأرقام قومية (من غيرها الاستعادة
// متبقاش كاملة)، فهي للمعلم بس، ويفضل تتشفر قبل ما تطلع بره المحل.
// جلسات الأجهزة مش بتتاخد أصلًا: بعد الاستعادة الكل يسجل دخول من جديد.

export const BACKUP_FORMAT = "almizan-backup";
// v2: ضاف جدول طلبات الموافقة (maker–checker). نسخ v1 القديمة لسه بتتستعاد:
// الجدول الناقص بيبقى فاضي بعد التحقق من بصمة الملف الأصلية.
export const BACKUP_VERSION = 4; // v4: إصدارات الدمغة والضريبة

/** كل جداول الدفتر اللي الاستعادة محتاجاها، بترتيب الإدخال الآمن للعلاقات. */
export const BACKUP_TABLES = [
  "settings",
  "taxRuleVersions", // قبل الفواتير: الفاتورة بتشاور على إصدارها
  "users",
  "customers",
  "counterparties",
  "priceBoards",
  "priceLines",
  "pieces",
  "invoices",
  "invoiceLines",
  "payments",
  "gramPostings",
  "expenses", // قبل قيود الفلوس: قيدا المصروف مربوطين بيه
  "moneyPostings",
  "counterpartyMovements",
  "custodyItems",
  "dailyClosings",
  "stocktakes",
  "quoteLogs",
  "approvalRequests",
  "auditEvents",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupTables = Record<BackupTable, Record<string, unknown>[]>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tenantId: string;
  counts: Record<BackupTable, number>;
  /** sha256 على تمثيل ثابت الترتيب للجداول — أي عبث في الملف بيبان. */
  checksum: string;
  tables: BackupTables;
}

export interface EncryptedBackupFile {
  format: "almizan-backup-encrypted";
  version: number;
  exportedAt: string;
  kdf: "scrypt";
  cipher: "aes-256-gcm";
  salt: string; // base64
  iv: string; // base64
  tag: string; // base64
  data: string; // base64
}

/** JSON بترتيب مفاتيح ثابت عشان البصمة تتحسب نفس الحساب كل مرة. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function backupChecksum(tables: BackupTables): string {
  return createHash("sha256").update(canonicalJson(tables)).digest("hex");
}

export function buildBackup(tables: BackupTables, tenantId: string, exportedAt = new Date()): BackupFile {
  const counts = Object.fromEntries(BACKUP_TABLES.map((t) => [t, tables[t].length])) as Record<
    BackupTable,
    number
  >;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: exportedAt.toISOString(),
    tenantId,
    counts,
    checksum: backupChecksum(tables),
    tables,
  };
}

export type BackupValidation =
  | { ok: true; backup: BackupFile }
  | { ok: false; error: string };

/** تحقق كامل قبل أي استعادة: صيغة، إصدار، جداول، أعداد، وبصمة. */
export function validateBackup(value: unknown, expectedTenantId?: string): BackupValidation {
  if (typeof value !== "object" || value === null) return { ok: false, error: "الملف مش نسخة احتياطية صالحة" };
  const b = value as Partial<BackupFile>;
  if (b.format !== BACKUP_FORMAT) return { ok: false, error: "الملف ده مش نسخة «الميزان» الاحتياطية" };
  if (![1, 2, 3, BACKUP_VERSION].includes(b.version as number))
    return { ok: false, error: `إصدار النسخة (${String(b.version)}) مش مدعوم في النظام ده` };
  if (typeof b.tenantId !== "string" || !b.tenantId) return { ok: false, error: "النسخة من غير هوية محل" };
  if (expectedTenantId && b.tenantId !== expectedTenantId)
    return { ok: false, error: "النسخة دي بتاعة محل تاني — الاستعادة اترفضت" };
  if (typeof b.tables !== "object" || b.tables === null) return { ok: false, error: "النسخة من غير جداول" };
  // نسخ أقدم من جدولها: v1 من غير طلبات موافقة ومصروفات، v2 من غير مصروفات.
  const requiredTables = BACKUP_TABLES.filter(
    (t) =>
      !(b.version === 1 && t === "approvalRequests") &&
      !((b.version === 1 || b.version === 2) && t === "expenses") &&
      !((b.version as number) < 4 && t === "taxRuleVersions"),
  );
  for (const table of requiredTables) {
    const rows = (b.tables as Record<string, unknown>)[table];
    if (!Array.isArray(rows)) return { ok: false, error: `النسخة ناقصها جدول ${table}` };
    if (rows.some((r) => typeof r !== "object" || r === null || Array.isArray(r)))
      return { ok: false, error: `جدول ${table} فيه صفوف مش صالحة` };
    if (b.counts && b.counts[table] !== rows.length)
      return { ok: false, error: `عدد صفوف جدول ${table} مش مطابق للنسخة` };
  }
  if (typeof b.checksum !== "string" || backupChecksum(b.tables as BackupTables) !== b.checksum)
    return { ok: false, error: "بصمة النسخة مش مطابقة — الملف اتعدل أو اتلف، الاستعادة اترفضت" };
  const backup = b as BackupFile;
  if (!Array.isArray(backup.tables.approvalRequests)) backup.tables.approvalRequests = [];
  if (!Array.isArray(backup.tables.expenses)) backup.tables.expenses = [];
  if (!Array.isArray(backup.tables.taxRuleVersions)) backup.tables.taxRuleVersions = [];
  return { ok: true, backup };
}

export function isEncryptedBackup(value: unknown): value is EncryptedBackupFile {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { format?: string }).format === "almizan-backup-encrypted"
  );
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function encryptBackup(backup: BackupFile, passphrase: string): EncryptedBackupFile {
  if (!passphrase || passphrase.length < 8)
    throw new Error("كلمة سر التشفير لازم تبقى ٨ حروف على الأقل");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, SCRYPT_PARAMS);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(backup), "utf8"), cipher.final()]);
  return {
    format: "almizan-backup-encrypted",
    version: BACKUP_VERSION,
    exportedAt: backup.exportedAt,
    kdf: "scrypt",
    cipher: "aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

export function decryptBackup(file: EncryptedBackupFile, passphrase: string): unknown {
  if (!passphrase) throw new Error("النسخة مشفرة — كلمة السر مطلوبة للاستعادة");
  try {
    const key = scryptSync(passphrase, Buffer.from(file.salt, "base64"), 32, SCRYPT_PARAMS);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(file.iv, "base64"));
    decipher.setAuthTag(Buffer.from(file.tag, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(file.data, "base64")),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(plain) as unknown;
  } catch {
    throw new Error("كلمة السر غلط أو النسخة المشفرة تالفة");
  }
}


export interface BackupInspection {
  ok: boolean;
  /** رسالة الرفض لو النسخة مش صالحة أصلًا (صيغة/بصمة/محل). */
  error: string | null;
  version: number | null;
  exportedAt: string | null;
  counts: Record<BackupTable, number> | null;
  totalRows: number;
  /** حكم سلسلة التدقيق جوه النسخة نفسها — بصمة سليمة ما تكفيش لو السلسلة مكسورة. */
  audit: AuditChainVerdict | null;
}

/**
 * فحص نسخة من غير استعادة ومن غير ما نلمس الدفتر: نفس تحقق الاستعادة
 * (صيغة/إصدار/محل/أعداد/بصمة) + إعادة حساب سلسلة التدقيق اللي جوه الملف.
 * ده اختبار «النسخة دي تنفع ترجع؟» قبل ما حد يضغط استعادة ويمسح الحالي.
 */
export function inspectBackup(value: unknown, expectedTenantId?: string): BackupInspection {
  const validation = validateBackup(value, expectedTenantId);
  if (!validation.ok)
    return { ok: false, error: validation.error, version: null, exportedAt: null, counts: null, totalRows: 0, audit: null };
  const { backup } = validation;
  const rows: AuditChainRow[] = backup.tables.auditEvents.map((r) => ({
    tenantId: String(r.tenantId ?? backup.tenantId),
    prevHash: String(r.prevHash ?? ""),
    actorId: typeof r.actorId === "string" ? r.actorId : null,
    action: String(r.action ?? ""),
    entity: String(r.entity ?? ""),
    entityId: typeof r.entityId === "string" ? r.entityId : null,
    summary: String(r.summary ?? ""),
    createdAt: new Date(String(r.createdAt ?? "")),
    hash: String(r.hash ?? ""),
    hashVersion: typeof r.hashVersion === "number" ? r.hashVersion : 1,
  }));
  const audit = verifyAuditChain(rows);
  const totalRows = BACKUP_TABLES.reduce((sum, t) => sum + backup.tables[t].length, 0);
  return {
    ok: audit.ok,
    error: audit.ok ? null : "سلسلة التدقيق جوه النسخة مكسورة — ما تستعيدهاش قبل ما تراجع مصدرها",
    version: backup.version,
    exportedAt: backup.exportedAt,
    counts: Object.fromEntries(BACKUP_TABLES.map((t) => [t, backup.tables[t].length])) as Record<BackupTable, number>,
    totalRows,
    audit,
  };
}
