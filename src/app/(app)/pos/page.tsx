import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { getSettings, latestBoard, taxConfigAt } from "@/lib/infra/queries";
import type { DigitStyle } from "@/lib/format";
import { PosClient } from "./pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  await requireUser();
  const [settings, board, pieces, customers, openQuotes, taxAt] = await Promise.all([
    getSettings(),
    latestBoard(),
    db.piece.findMany({ where: { tenantId: TENANT_ID, status: "IN_STOCK" }, orderBy: [{ karat: "desc" }, { name: "asc" }] }),
    db.customer.findMany({ where: { tenantId: TENANT_ID }, orderBy: { name: "asc" } }),
    db.quoteLog.findMany({
      where: { tenantId: TENANT_ID, status: "OPEN" },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    taxConfigAt(), // نفس إصدار الدمغة/الضريبة اللي الفاتورة هتتحسب بيه على الخادم
  ]);
  return (
    <PosClient
      shopName={settings.shopName}
      digits={(settings.digitStyle as DigitStyle) ?? "arab"}
      tax={taxAt.tax}
      boardVersion={board?.version ?? null}
      boardLines={(board?.lines ?? []).map((l) => ({
        karat: l.karat,
        sellPiastersPerGram: l.sellPiastersPerGram,
        buyPiastersPerGram: l.buyPiastersPerGram,
      }))}
      pieces={pieces.map((p) => ({
        id: p.id,
        tag: p.tag,
        name: p.name,
        category: p.category,
        karat: p.karat,
        grossMg: p.grossMg,
        stoneMg: p.stoneMg,
        otherDeductionMg: p.otherDeductionMg,
        netMg: p.netMg,
        makingPiastersPerGram: p.makingPiastersPerGram,
      }))}
      customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
      openQuotes={openQuotes.map((q) => ({
        id: q.id,
        karat: q.karat,
        gramsMg: q.gramsMg,
        makingPiastersPerGram: q.quotedMakingPiastersPerGram,
      }))}
    />
  );
}
