import { describe, expect, it } from "vitest";
import {
  BACKUP_TABLES,
  buildBackup,
  canonicalJson,
  decryptBackup,
  encryptBackup,
  inspectBackup,
  validateBackup,
  type BackupTables,
} from "./backup";

function emptyTables(): BackupTables {
  return Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as BackupTables;
}

function sampleTables(): BackupTables {
  const tables = emptyTables();
  tables.users = [{ id: "u1", name: "المعلم", role: "OWNER", pinHash: "scrypt$x$y" }];
  tables.invoices = [{ id: "i1", number: 1001, netDuePiasters: 500 }];
  return tables;
}

describe("canonicalJson", () => {
  it("is key-order independent", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  });
});

describe("buildBackup / validateBackup", () => {
  it("round-trips a complete backup with counts and checksum", () => {
    const backup = buildBackup(sampleTables(), "demo-shop", new Date("2026-12-24T00:00:00Z"));
    expect(backup.counts.users).toBe(1);
    expect(backup.counts.pieces).toBe(0);
    const result = validateBackup(JSON.parse(JSON.stringify(backup)), "demo-shop");
    expect(result.ok).toBe(true);
  });

  it("rejects tampering via checksum", () => {
    const backup = buildBackup(sampleTables(), "demo-shop");
    const tampered = JSON.parse(JSON.stringify(backup)) as typeof backup;
    tampered.tables.invoices[0].netDuePiasters = 1;
    const result = validateBackup(tampered, "demo-shop");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/بصمة/);
  });

  it("v1 backup (before approvalRequests) still restores with an empty table", async () => {
    const { backupChecksum } = await import("./backup");
    const tables = sampleTables() as unknown as Record<string, unknown[]>;
    delete tables.approvalRequests;
    const v1 = {
      format: "almizan-backup",
      version: 1,
      exportedAt: "2026-12-24T00:00:00.000Z",
      tenantId: "demo-shop",
      counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])),
      checksum: backupChecksum(tables as never),
      tables,
    };
    const result = validateBackup(JSON.parse(JSON.stringify(v1)), "demo-shop");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.backup.tables.approvalRequests).toEqual([]);
  });

  it("rejects a missing table, wrong tenant, and foreign files", () => {
    const backup = buildBackup(sampleTables(), "demo-shop");
    const missing = JSON.parse(JSON.stringify(backup)) as typeof backup;
    delete (missing.tables as Record<string, unknown>).quoteLogs;
    expect(validateBackup(missing).ok).toBe(false);
    expect(validateBackup(backup, "other-shop").ok).toBe(false);
    expect(validateBackup({ hello: "world" }).ok).toBe(false);
    expect(validateBackup(null).ok).toBe(false);
  });
});

describe("encryptBackup / decryptBackup", () => {
  it("round-trips with the right passphrase and hides plaintext", () => {
    const backup = buildBackup(sampleTables(), "demo-shop");
    const encrypted = encryptBackup(backup, "correct horse battery");
    expect(JSON.stringify(encrypted)).not.toContain("pinHash");
    const decrypted = decryptBackup(encrypted, "correct horse battery");
    expect(validateBackup(decrypted, "demo-shop").ok).toBe(true);
  });

  it("rejects a wrong passphrase and short passphrases", () => {
    const backup = buildBackup(sampleTables(), "demo-shop");
    const encrypted = encryptBackup(backup, "correct horse battery");
    expect(() => decryptBackup(encrypted, "wrong passphrase")).toThrow();
    expect(() => decryptBackup(encrypted, "")).toThrow();
    expect(() => encryptBackup(backup, "short")).toThrow();
  });
});


describe("inspectBackup — فحص قبل الاستعادة", () => {
  it("نسخة سليمة: أعداد وسلسلة تدقيق متحققة", async () => {
    const { auditHash } = await import("./audit-chain");
    const tables = sampleTables();
    const base = {
      tenantId: "demo-shop", prevHash: "GENESIS", actorId: "u1", action: "INVOICE_CREATED",
      entity: "Invoice", entityId: "i1", summary: "فاتورة ١٠٠١",
      createdAt: new Date("2026-12-24T01:00:00.000Z"),
    };
    tables.auditEvents = [{ ...base, createdAt: base.createdAt.toISOString(), hash: auditHash(base), hashVersion: 2 }];
    const backup = buildBackup(tables, "demo-shop");
    const verdict = inspectBackup(JSON.parse(JSON.stringify(backup)), "demo-shop");
    expect(verdict.ok).toBe(true);
    expect(verdict.audit).toMatchObject({ ok: true, verified: 1, legacy: 0 });
    expect(verdict.counts?.invoices).toBe(1);
    expect(verdict.totalRows).toBeGreaterThan(0);
  });

  it("بصمة سليمة بس سلسلة مكسورة جوه الملف = الفحص يرفض", () => {
    const tables = sampleTables();
    tables.auditEvents = [{
      tenantId: "demo-shop", prevHash: "GENESIS", actorId: "u1", action: "X", entity: "Invoice",
      entityId: "i1", summary: "ملخص متعدل", createdAt: "2026-12-24T01:00:00.000Z",
      hash: "0".repeat(64), hashVersion: 2,
    }];
    const backup = buildBackup(tables, "demo-shop"); // البصمة بتتحسب على المحتوى المكسور نفسه
    const verdict = inspectBackup(JSON.parse(JSON.stringify(backup)), "demo-shop");
    expect(verdict.ok).toBe(false);
    expect(verdict.audit?.firstBadIndex).toBe(0);
    expect(verdict.error).toMatch(/سلسلة التدقيق/);
  });

  it("ملف غريب أو محل تاني: رفض من غير أعداد", () => {
    expect(inspectBackup({ hello: 1 }).ok).toBe(false);
    const backup = buildBackup(sampleTables(), "demo-shop");
    expect(inspectBackup(backup, "other-shop")).toMatchObject({ ok: false, counts: null });
  });
});
