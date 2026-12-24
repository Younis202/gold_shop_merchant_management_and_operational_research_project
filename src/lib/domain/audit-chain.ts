import { createHash } from "node:crypto";

// ── سلسلة التدقيق القابلة للتحقق ─────────────────────────────────────────────
// v2 payload is built ONLY from stored fields (including the stored
// createdAt and the stored, digit-arabized summary), so anyone with the rows
// can recompute every hash and prove no row was edited. v1 rows hashed an
// unstored Date.now() and the pre-arabization summary — their hashes can
// never be recomputed; verification checks their prevHash linkage only and
// reports them as legacy instead of pretending they verify.

export const AUDIT_HASH_VERSION = 2;

export interface AuditHashInput {
  tenantId: string;
  prevHash: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  /** Stored summary (Arabic-Indic digits already applied). */
  summary: string;
  /** Stored createdAt — the exact instant written to the row. */
  createdAt: Date;
}

export function auditHash(input: AuditHashInput): string {
  // JSON array, not "|"-join: a summary containing "|" cannot shift fields.
  const payload = JSON.stringify([
    AUDIT_HASH_VERSION,
    input.tenantId,
    input.prevHash,
    input.actorId ?? "",
    input.action,
    input.entity,
    input.entityId ?? "",
    input.summary,
    input.createdAt.toISOString(),
  ]);
  return createHash("sha256").update(payload).digest("hex");
}

export interface AuditChainRow extends AuditHashInput {
  hash: string;
  hashVersion: number;
}

export interface AuditChainVerdict {
  ok: boolean;
  /** Rows whose hash was recomputed and matched. */
  verified: number;
  /** v1 rows: linkage checked, hash not recomputable by construction. */
  legacy: number;
  /** Index of the first broken row (linkage or hash), or null. */
  firstBadIndex: number | null;
}

/** Events must be in chain order (oldest first). */
export function verifyAuditChain(events: AuditChainRow[]): AuditChainVerdict {
  let verified = 0;
  let legacy = 0;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const expectedPrev = i === 0 ? "GENESIS" : events[i - 1].hash;
    if (ev.prevHash !== expectedPrev)
      return { ok: false, verified, legacy, firstBadIndex: i };
    if (ev.hashVersion >= AUDIT_HASH_VERSION) {
      if (auditHash(ev) !== ev.hash)
        return { ok: false, verified, legacy, firstBadIndex: i };
      verified += 1;
    } else {
      legacy += 1;
    }
  }
  return { ok: true, verified, legacy, firstBadIndex: null };
}
