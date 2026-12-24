import { currentUser, pinGateBlocked } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";

// نسخة صاحب المحل من دفتره كله — ملكه، يقدر يحتفظ بيها بره النظام.
// Owner-only full export (backup the owner can see and keep). PIN hashes and
// national IDs are excluded.
export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== "OWNER" || pinGateBlocked(user)) return new Response("غير مصرح", { status: 403 });
  const [settings, boards, pieces, customers, counterparties, invoices, gramPostings, moneyPostings, movements, custody, closings, expenses, approvals, audit] =
    await Promise.all([
      db.shopSetting.findUnique({ where: { id: "main" } }),
      db.priceBoard.findMany({ where: { tenantId: TENANT_ID }, include: { lines: true } }),
      db.piece.findMany({ where: { tenantId: TENANT_ID } }),
      db.customer.findMany({ where: { tenantId: TENANT_ID }, select: { id: true, name: true, phone: true, createdAt: true } }),
      db.counterparty.findMany({ where: { tenantId: TENANT_ID } }),
      db.invoice.findMany({ where: { tenantId: TENANT_ID }, include: { lines: true, payments: true } }),
      db.gramPosting.findMany({ where: { tenantId: TENANT_ID } }),
      db.moneyPosting.findMany({ where: { tenantId: TENANT_ID } }),
      db.counterpartyMovement.findMany({ where: { tenantId: TENANT_ID } }),
      db.custodyItem.findMany({ where: { tenantId: TENANT_ID } }),
      db.dailyClosing.findMany({ where: { tenantId: TENANT_ID } }),
      db.expense.findMany({ where: { tenantId: TENANT_ID }, orderBy: { createdAt: "asc" } }),
      db.approvalRequest.findMany({ where: { tenantId: TENANT_ID }, orderBy: { createdAt: "asc" } }),
      db.auditEvent.findMany({ where: { tenantId: TENANT_ID }, orderBy: { createdAt: "asc" } }),
    ]);
  const body = JSON.stringify(
    { exportedAt: new Date().toISOString(), exportedBy: user.name, settings, boards, pieces, customers, counterparties, invoices, gramPostings, moneyPostings, movements, custody, closings, expenses, approvals, audit },
    null,
    2,
  );
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="almizan-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
