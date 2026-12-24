import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { getSettings, latestBoard, taxConfigFrom } from "@/lib/infra/queries";
import type { DigitStyle } from "@/lib/format";
import { PosClient } from "./pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  await requireUser();
  const [settings, board, pieces, customers] = await Promise.all([
    getSettings(),
    latestBoard(),
    db.piece.findMany({ where: { tenantId: TENANT_ID, status: "IN_STOCK" }, orderBy: [{ karat: "desc" }, { name: "asc" }] }),
    db.customer.findMany({ where: { tenantId: TENANT_ID }, orderBy: { name: "asc" } }),
  ]);
  return (
    <PosClient
      shopName={settings.shopName}
      digits={(settings.digitStyle as DigitStyle) ?? "arab"}
      tax={taxConfigFrom(settings)}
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
    />
  );
}
