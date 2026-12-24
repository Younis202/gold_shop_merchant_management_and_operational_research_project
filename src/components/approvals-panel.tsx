import { db, TENANT_ID } from "@/lib/infra/db";
import type { DigitStyle } from "@/lib/format";
import type { ApprovalKind } from "@/lib/domain/approvals";
import { ApprovalsInbox, type PendingApproval } from "./approvals";

/** الطلبات المعلّقة من القاعدة — اختياريًا بنوع واحد حسب الشاشة. */
export async function pendingApprovals(kind?: ApprovalKind): Promise<PendingApproval[]> {
  const rows = await db.approvalRequest.findMany({
    where: { tenantId: TENANT_ID, status: "PENDING", ...(kind ? { kind } : {}) },
    include: { requestedBy: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as ApprovalKind,
    summary: r.summary,
    makerName: r.requestedBy.name,
  }));
}

/** معرّفات الحاجات اللي ليها طلب معلّق — عشان الزر يبقى حبة انتظار. */
export async function pendingApprovalEntityIds(kind: ApprovalKind): Promise<Set<string>> {
  const rows = await db.approvalRequest.findMany({
    where: { tenantId: TENANT_ID, status: "PENDING", kind, entityId: { not: null } },
    select: { entityId: true },
  });
  return new Set(rows.map((r) => r.entityId as string));
}

export async function ApprovalsPanel({ digits, kind }: { digits: DigitStyle; kind?: ApprovalKind }) {
  const requests = await pendingApprovals(kind);
  return <ApprovalsInbox requests={requests} digits={digits} />;
}
