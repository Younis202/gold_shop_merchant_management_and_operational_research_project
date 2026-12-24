import { describe, expect, it } from "vitest";
import { auditHash, verifyAuditChain, type AuditChainRow } from "./audit-chain";

function row(prevHash: string, summary: string, createdAt: Date, hashVersion = 2): AuditChainRow {
  const base = {
    tenantId: "demo-shop",
    prevHash,
    actorId: "user-1",
    action: "PIECE_ADDED",
    entity: "Piece",
    entityId: "piece-1",
    summary,
    createdAt,
    hashVersion,
  };
  return { ...base, hash: auditHash(base) };
}

describe("سلسلة التدقيق القابلة للتحقق", () => {
  it("الهاش بيتحسب من الحقول المتخزنة بس — إعادة حسابه من الصف بتطابق", () => {
    const a = row("GENESIS", "المعلم ضاف قطعة وزنها ١٢٤٥٠ مليجرام", new Date("2026-12-24T01:00:00.123Z"));
    const b = row(a.hash, "فاتورة ١٠٠١ بيع", new Date("2026-12-24T01:05:00.456Z"));
    expect(verifyAuditChain([a, b])).toEqual({ ok: true, verified: 2, legacy: 0, firstBadIndex: null });
    // نفس الحقول = نفس الهاش (حتمي)، ووقت مختلف = هاش مختلف
    expect(auditHash(a)).toBe(a.hash);
    expect(auditHash({ ...a, createdAt: new Date("2026-12-24T01:00:00.124Z") })).not.toBe(a.hash);
  });
  it("تعديل ملخص صف بعد كتابته بيكسر التحقق عند الصف نفسه", () => {
    const a = row("GENESIS", "فاتورة ١٠٠١", new Date("2026-12-24T01:00:00.000Z"));
    const b = row(a.hash, "فاتورة ١٠٠٢", new Date("2026-12-24T01:05:00.000Z"));
    const tampered = { ...a, summary: "فاتورة ٩٩٩٩" };
    expect(verifyAuditChain([tampered, b])).toMatchObject({ ok: false, firstBadIndex: 0 });
  });
  it("حذف صف من النص بيكسر الربط", () => {
    const a = row("GENESIS", "أ", new Date("2026-12-24T01:00:00.000Z"));
    const b = row(a.hash, "ب", new Date("2026-12-24T01:05:00.000Z"));
    const c = row(b.hash, "ج", new Date("2026-12-24T01:10:00.000Z"));
    expect(verifyAuditChain([a, c])).toMatchObject({ ok: false, firstBadIndex: 1 });
  });
  it("صفوف v1 القديمة: الربط يتحقق والهاش يتحسب legacy مش verified", () => {
    const legacy = { ...row("GENESIS", "قديم", new Date("2026-12-20T01:00:00.000Z"), 1), hash: "legacy-hash" };
    const fresh = row(legacy.hash, "جديد ١٠٠١", new Date("2026-12-24T01:00:00.000Z"));
    expect(verifyAuditChain([legacy, fresh])).toEqual({ ok: true, verified: 1, legacy: 1, firstBadIndex: null });
  });
});
