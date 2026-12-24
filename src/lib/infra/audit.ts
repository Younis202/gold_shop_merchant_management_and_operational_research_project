import type { Prisma } from "@/generated/prisma/client";
import { TENANT_ID } from "./db";
import { AUDIT_HASH_VERSION, auditHash } from "@/lib/domain/audit-chain";
import { lockAuditChain } from "./sequence";

// Hash-linked append-only audit chain: every event carries the fingerprint of
// the previous one, so a deleted or edited row breaks the chain visibly.
// v2: the hash covers only stored fields — createdAt is generated here and
// written to the row, and the summary is arabized BEFORE hashing — so
// verifyAuditChain() can recompute it from the row alone.
const arabizeDigits = (text: string) => text.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

export async function appendAudit(
  tx: Prisma.TransactionClient,
  args: { actorId?: string | null; action: string; entity: string; entityId?: string; summary: string },
) {
  // تسلسل الإضافة: من غير القفل ده معاملتين متزامنتين ممكن يقرأوا نفس
  // آخر هاش ويعملوا فرعين في السلسلة.
  await lockAuditChain(tx, TENANT_ID);
  const last = await tx.auditEvent.findFirst({
    where: { tenantId: TENANT_ID },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const prevHash = last?.hash ?? "GENESIS";
  const summary = arabizeDigits(args.summary);
  const createdAt = new Date();
  const hash = auditHash({
    tenantId: TENANT_ID,
    prevHash,
    actorId: args.actorId ?? null,
    action: args.action,
    entity: args.entity,
    entityId: args.entityId ?? null,
    summary,
    createdAt,
  });
  return tx.auditEvent.create({
    data: {
      tenantId: TENANT_ID,
      actorId: args.actorId ?? null,
      action: args.action,
      entity: args.entity,
      entityId: args.entityId,
      summary,
      prevHash,
      hash,
      hashVersion: AUDIT_HASH_VERSION,
      createdAt,
    },
  });
}
