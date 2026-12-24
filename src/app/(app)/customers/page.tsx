import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addCustodyAction, addCustomerAction, custodyStatusAction, repayCreditAction } from "@/lib/infra/actions";
import { RequestApprovalButton } from "@/components/approvals";
import { ApprovalsPanel, pendingApprovalEntityIds } from "@/components/approvals-panel";
import { getSettings } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import { formatDate, formatNumber, type DigitStyle } from "@/lib/format";
import { Count, Money, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* وحدات مصممة للصفحة: شريط ملخص واحد، أمانات ودفتر كجدولين رئيسيين،
   ولوحة زبون مختار على جنب فيها الآجل والفواتير المفتوحة والسداد وأماناته
   وآخر فواتيره — بدل سداد بيفتح جوه صف الجدول ويزحم الدفتر. */

function BandCell({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 px-6 py-3.5">
      <span className="text-[14px] font-medium leading-none text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{children}</span>
      {note ? <span className="truncate text-[13.5px] leading-none text-ink3">{note}</span> : null}
    </div>
  );
}

function CustodyPill({ status, overdue }: { status: string; overdue: boolean }) {
  const tone = overdue
    ? "bg-[#fdf1ec] text-warn"
    : status === "READY"
      ? "bg-[#e7f3ec] text-primary-dark"
      : status === "AT_WORKSHOP"
        ? "bg-[#eef1f6] text-[#3d5a80]"
        : "bg-[#f3f3f1] text-ink2";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13.5px] font-bold leading-none ${tone}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {overdue ? m.customers.overdueBy : m.customers.custodyStatus[status as keyof typeof m.customers.custodyStatus]}
    </span>
  );
}

const INVOICE_TYPE: Record<string, string> = {
  SALE: "بيع",
  SCRAP_BUY: "شراء قديم",
  EXCHANGE: "استبدال",
  REVERSAL: "عكس فاتورة",
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ repaid?: string; remaining?: string; repayError?: string; c?: string; side?: string; q?: string; f?: string }>;
}) {
  const user = await requireUser();
  const canRepay = user.role === "OWNER" || user.role === "CASHIER";
  const sp = await searchParams;
  const repaidPiasters = Number(sp.repaid ?? NaN);
  const remainingPiasters = Number(sp.remaining ?? NaN);
  const [settings, customers, custody, receivableRows, receivablePostings, pendingCustodyApprovals] = await Promise.all([
    getSettings(),
    db.customer.findMany({
      where: { tenantId: TENANT_ID },
      include: { invoices: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { name: "asc" },
    }),
    db.custodyItem.findMany({
      where: { tenantId: TENANT_ID },
      include: { customer: true },
      orderBy: { createdAt: "desc" },
    }),
    db.moneyPosting.groupBy({
      by: ["customerId"],
      where: { tenantId: TENANT_ID, account: "RECEIVABLE" },
      _sum: { deltaPiasters: true },
    }),
    db.moneyPosting.findMany({
      where: { tenantId: TENANT_ID, account: "RECEIVABLE", customerId: { not: null } },
      select: {
        customerId: true,
        invoiceId: true,
        deltaPiasters: true,
        createdAt: true,
        invoice: { select: { number: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    pendingApprovalEntityIds("CUSTODY_DELIVERY"),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const balanceOf = (id: string) => receivableRows.find((r) => r.customerId === id)?._sum.deltaPiasters ?? 0;
  const ledgerAll = [...customers].sort((a, b) => balanceOf(b.id) - balanceOf(a.id) || a.name.localeCompare(b.name, "ar"));
  const debtors = ledgerAll.filter((c) => balanceOf(c.id) > 0);
  const moneyOutside = debtors.reduce((s, c) => s + balanceOf(c.id), 0);

  const DAY_MS = 86_400_000;
  const now = Date.now();
  const creditAgeOf = (id: string): { days: number; overMonthPiasters: number } => {
    const queue: { at: number; left: number }[] = [];
    for (const row of receivablePostings) {
      if (row.customerId !== id) continue;
      if (row.deltaPiasters > 0) queue.push({ at: row.createdAt.getTime(), left: row.deltaPiasters });
      else {
        let pay = -row.deltaPiasters;
        while (pay > 0 && queue.length > 0) {
          const take = Math.min(pay, queue[0].left);
          queue[0].left -= take;
          pay -= take;
          if (queue[0].left === 0) queue.shift();
        }
      }
    }
    if (queue.length === 0) return { days: 0, overMonthPiasters: 0 };
    return {
      days: Math.floor((now - queue[0].at) / DAY_MS),
      overMonthPiasters: queue.filter((q) => now - q.at > 30 * DAY_MS).reduce((sum, q) => sum + q.left, 0),
    };
  };
  const openInvoicesOf = (id: string): { invoiceId: string; number: number; openPiasters: number }[] => {
    const byInvoice = new Map<string, { invoiceId: string; number: number; openPiasters: number }>();
    for (const row of receivablePostings) {
      if (row.customerId !== id || !row.invoiceId || !row.invoice) continue;
      const entry = byInvoice.get(row.invoiceId) ?? { invoiceId: row.invoiceId, number: row.invoice.number, openPiasters: 0 };
      entry.openPiasters += row.deltaPiasters;
      byInvoice.set(row.invoiceId, entry);
    }
    return [...byInvoice.values()].filter((o) => o.openPiasters > 0);
  };
  const overMonthTotal = debtors.reduce((sum, c) => sum + creditAgeOf(c.id).overMonthPiasters, 0);
  const oldestDays = debtors.reduce((max, c) => Math.max(max, creditAgeOf(c.id).days), 0);

  const cairoToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  const cairoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  const daysBetween = (from: string, to: string) =>
    Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);
  const openCustodyAll = custody
    .filter((c) => c.status !== "DELIVERED")
    .sort((a, b) => {
      const ready = Number(b.status === "READY") - Number(a.status === "READY");
      if (ready !== 0) return ready;
      const at = a.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const bt = b.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      return at - bt || b.createdAt.getTime() - a.createdAt.getTime();
    });
  const readyCustody = openCustodyAll.filter((c) => c.status === "READY");
  const overdueCustody = openCustodyAll.filter(
    (c) => c.status !== "READY" && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday,
  );
  const custodyMg = openCustodyAll.reduce((s, c) => s + c.netMg, 0);
  const custodyOf = (id: string) => openCustodyAll.filter((c) => c.customerId === id);

  const q = (sp.q ?? "").trim();
  const f = ["all", "debt", "custody"].includes(sp.f ?? "") ? (sp.f as string) : "all";
  const side = ["customer", "intake", "add"].includes(sp.side ?? "") ? (sp.side as string) : "customer";
  const matchQ = (name: string, phone?: string | null) => q === "" || name.includes(q) || (phone ?? "").includes(q);
  const ledger = ledgerAll.filter(
    (c) => matchQ(c.name, c.phone) && (f === "all" || (f === "debt" ? balanceOf(c.id) !== 0 : custodyOf(c.id).length > 0)),
  );
  const openCustody = openCustodyAll.filter((c) => matchQ(c.customer.name, c.customer.phone) || c.description.includes(q));
  const selected = customers.find((c) => c.id === sp.c) ?? ledger[0] ?? ledgerAll[0] ?? null;
  const selBalance = selected ? balanceOf(selected.id) : 0;
  const selAge = selected && selBalance > 0 ? creditAgeOf(selected.id) : { days: 0, overMonthPiasters: 0 };
  const selOpenInvoices = selected && selBalance > 0 ? openInvoicesOf(selected.id) : [];
  const selCustody = selected ? custodyOf(selected.id) : [];
  const selInvoices = selected
    ? await db.invoice.findMany({
        where: { tenantId: TENANT_ID, customerId: selected.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { _count: { select: { lines: true } } },
      })
    : [];
  const link = (patch: Record<string, string>) => {
    const params = new URLSearchParams({
      f,
      side,
      ...(q ? { q } : {}),
      ...(selected ? { c: selected.id } : {}),
      ...patch,
    });
    return `/customers?${params.toString()}`;
  };
  const phoneAr = (phone: string) => phone.split("").map((d) => (/\d/.test(d) ? formatNumber(Number(d), { digits }) : d)).join("");

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3.5">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-3">
        <h1 className="text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{m.customers.title}</h1>
        <form action="/customers" className="relative ms-auto w-72 max-w-full">
          <input type="hidden" name="f" value={f} />
<input name="q" defaultValue={q} placeholder="دوّر باسم أو موبايل…" className="field !min-h-11" />
        </form>
        <Link href={link({ side: "add" })} className="btn-ghost !min-h-11">
          {m.customers.addCustomer}
        </Link>
      </header>

      <div className="shrink-0 empty:hidden [&>*]:!mb-0">
        <ApprovalsPanel digits={digits} kind="CUSTODY_DELIVERY" />
      </div>

      {Number.isFinite(repaidPiasters) && repaidPiasters > 0 ? (
        <section className="flex shrink-0 flex-wrap items-baseline gap-x-8 gap-y-1 rounded-[18px] bg-white px-6 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]" role="status">
          <span className="text-[16px]">
            <span className="font-bold text-primary-dark">{m.customers.repayDone}</span>{" "}
            <span className="font-bold"><Money piasters={repaidPiasters} digits={digits} /></span>
          </span>
          <span className="text-[16px] text-ink2">
            {m.customers.repayRemaining}:{" "}
            {remainingPiasters > 0 ? (
              <span className="font-bold text-warn"><Money piasters={remainingPiasters} digits={digits} /></span>
            ) : (
              <span className="font-bold text-primary-dark">{m.customers.repaySettled}</span>
            )}
          </span>
        </section>
      ) : sp.repayError ? (
        <section className="shrink-0 rounded-[18px] bg-white px-6 py-3.5 text-[16px] shadow-[0_1px_2px_rgba(0,0,0,0.03)]" role="alert">
          <span className="font-bold text-warn">{m.customers.repayCredit}</span> <span className="text-ink2">{sp.repayError}</span>
        </section>
      ) : null}

      {/* ── شريط واحد: آجل · جاهزة · متأخرة · أمانات عندنا ── */}
      <section className="grid shrink-0 grid-cols-2 overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:grid-cols-4 [&>*+*]:border-s [&>*+*]:border-line">
        <BandCell
          label={m.customers.moneyOutside}
          note={
            overMonthTotal > 0 ? (
              <span className="font-semibold text-warn">
                {m.customers.creditOverMonth} <Money piasters={overMonthTotal} digits={digits} /> · {m.customers.oldestCredit}{" "}
                <Count value={oldestDays} digits={digits} /> {m.common.day}
              </span>
            ) : (
              <>
                <Count value={debtors.length} digits={digits} /> زبون عليهم آجل
              </>
            )
          }
        >
          <Money piasters={moneyOutside} digits={digits} />
        </BandCell>
        <BandCell
          label={`${m.customers.custodyTitle} · ${m.customers.custodyStatus.READY}`}
          note={readyCustody.length > 0 ? readyCustody.map((c) => c.customer.name).join(" · ") : "مفيش حاجة مستنية تسليم"}
        >
          <span className={readyCustody.length > 0 ? "text-primary-dark" : undefined}>
            <Count value={readyCustody.length} digits={digits} />
          </span>
        </BandCell>
        <BandCell
          label={`${m.customers.custodyTitle} · ${m.customers.overdueBy}`}
          note={overdueCustody.length > 0 ? overdueCustody.map((c) => c.customer.name).join(" · ") : "كله في ميعاده"}
        >
          <span className={overdueCustody.length > 0 ? "text-warn" : undefined}>
            <Count value={overdueCustody.length} digits={digits} />
          </span>
        </BandCell>
        <BandCell
          label={m.customers.custodyHeld}
          note={
            <>
              <Weight mg={custodyMg} digits={digits} /> · {m.customers.notShopGold}
            </>
          }
        >
          <Count value={openCustodyAll.length} digits={digits} />
        </BandCell>
      </section>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_364px]">
        <div className="flex min-h-0 flex-col gap-3.5">
          {/* ── الأمانات ── */}
          <section className="module flex min-h-0 flex-[0.92] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-2 pt-4">
              <h2 className="text-[20px] font-bold leading-none">{m.customers.custodyTitle}</h2>
              <span className="text-[14.5px] text-ink3">
                <Count value={openCustody.length} digits={digits} />
                {readyCustody.length > 0 ? (
                  <span className="font-semibold text-primary-dark"> · {m.customers.custodyStatus.READY} <Count value={readyCustody.length} digits={digits} /></span>
                ) : null}
              </span>
              <Link href={link({ side: "intake" })} className="btn-ghost ms-auto !min-h-10 !px-4 text-[15px]">
                {m.customers.addCustody}
              </Link>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[780px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-5 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-5">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th>{m.common.weight} / {m.common.karat}</th>
                    <th className="num-cell">{m.customers.deposit}</th>
                    <th>{m.customers.promisedDate}</th>
                    <th>{m.common.status}</th>
                    <th aria-label={m.common.actions} />
                  </tr>
                </thead>
                <tbody>
                  {openCustody.map((c) => {
                    const ready = c.status === "READY";
                    const overdue = !ready && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday;
                    const waitingDays = Math.max(0, daysBetween(cairoDay(c.createdAt), cairoToday));
                    const rel = c.promisedAt ? daysBetween(cairoToday, cairoDay(c.promisedAt)) : null;
                    return (
                      <tr key={c.id} className={selected?.id === c.customerId ? "!bg-[#eef6f1]" : undefined}>
                        <td className="min-w-0">
                          <Link href={link({ c: c.customerId, side: "customer" })} className="block">
                            <span className="block max-w-48 truncate font-bold leading-snug" title={c.customer.name}>{c.customer.name}</span>
                            <span className="mt-0.5 block max-w-56 truncate text-[13.5px] text-ink3" title={c.description}>
                              {m.customers.custodyType[c.type as keyof typeof m.customers.custodyType]} · {c.description} · {m.customers.waitingFrom}{" "}
                              <Count value={waitingDays} digits={digits} /> {m.common.day}
                            </span>
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="font-bold"><Weight mg={c.netMg} digits={digits} /></span>
                          <span className="text-[13.5px] text-ink3"> · {m.common.karat} <Count value={c.karat} digits={digits} /></span>
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {c.depositPiasters > 0 ? <Money piasters={c.depositPiasters} digits={digits} unit={false} fixed /> : <span className="text-ink3">—</span>}
                        </td>
                        <td className="whitespace-nowrap">
                          {c.promisedAt && rel !== null ? (
                            <>
                              <span className={overdue ? "font-bold text-warn" : rel <= 1 ? "font-bold" : "text-ink2"}>
                                {rel < 0 ? (
                                  <>{m.customers.overdueBy} <Count value={-rel} digits={digits} /> {m.common.day}</>
                                ) : rel === 0 ? (
                                  m.common.today
                                ) : rel === 1 ? (
                                  "بكرة"
                                ) : (
                                  <>بعد <Count value={rel} digits={digits} /> {m.common.day}</>
                                )}
                              </span>
                              <span className="block text-[13px] text-ink3" style={{ whiteSpace: "nowrap" }}>{formatDate(c.promisedAt, { digits }).replace(/ /g, "\u00a0")}</span>
                            </>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td><CustodyPill status={c.status} overdue={overdue} /></td>
                        <td>
                          <span className="flex items-center justify-end gap-2">
                            {c.customer.phone ? (
                              <a
                                href={`https://wa.me/2${c.customer.phone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-[10px] bg-[#f3f3f1] px-3.5 text-[15px] font-semibold text-primary-dark transition hover:bg-[#e7f3ec]"
                                aria-label={`${m.customers.callCustomer} · ${c.customer.name}`}
                              >
                                {m.common.whatsapp}
                              </a>
                            ) : null}
                            {ready ? (
                              user.role === "OWNER" ? (
                                <form action={custodyStatusAction.bind(null, c.id, "DELIVERED")}>
                                  <button type="submit" className="btn-primary !min-h-10 whitespace-nowrap !px-4 text-[15px]">
                                    {m.customers.custodyStatus.DELIVERED}
                                  </button>
                                </form>
                              ) : user.role === "SALES" ? (
                                <RequestApprovalButton
                                  kind="CUSTODY_DELIVERY"
                                  entityId={c.id}
                                  label={m.approvals.requestDelivery}
                                  alreadyPending={pendingCustodyApprovals.has(c.id)}
                                />
                              ) : null
                            ) : (
                              <form action={custodyStatusAction.bind(null, c.id, "READY")}>
                                <button type="submit" className="btn-ghost !min-h-10 whitespace-nowrap !px-3.5 text-[15px]">
                                  {m.customers.custodyStatus.READY}
                                </button>
                              </form>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {openCustody.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="!py-10 text-center text-ink3">{q ? m.pos.noMatch : m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── الدفتر ── */}
          <section className="module flex min-h-0 flex-[1.18] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-2 pt-4">
              <h2 className="text-[20px] font-bold leading-none">{m.customers.registered}</h2>
              <span className="text-[14.5px] text-ink3"><Count value={ledger.length} digits={digits} /></span>
              <div className="ms-auto flex shrink-0 gap-1 rounded-xl bg-[#f3f3f1] p-1" role="group" aria-label={m.common.status}>
                {[
                  ["all", m.common.all],
                  ["debt", m.customers.openBalance],
                  ["custody", m.customers.custodyTitle],
                ].map(([value, label]) => (
                  <Link
                    key={value}
                    href={link({ f: value })}
                    aria-pressed={f === value}
                    className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[14.5px] leading-none transition ${
                      f === value ? "bg-[#111] font-bold text-white" : "font-medium text-ink2 hover:text-ink"
                    }`}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[640px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-4 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-4">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th className="num-cell">{m.customers.openBalance}</th>
                    <th>{m.customers.custodyTitle}</th>
                    <th>{m.customers.lastVisit}</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((c) => {
                    const balance = balanceOf(c.id);
                    const age = balance > 0 ? creditAgeOf(c.id) : { days: 0, overMonthPiasters: 0 };
                    const held = custodyOf(c.id);
                    const isSel = selected?.id === c.id;
                    return (
                      <tr key={c.id} className={isSel ? "!bg-[#eef6f1]" : undefined}>
                        <td className="min-w-0">
                          <Link href={link({ c: c.id, side: "customer" })} className="flex items-center gap-3" aria-current={isSel || undefined}>
                            <span className="min-w-0">
                              <span className="block max-w-48 truncate font-bold leading-snug" title={c.name}>{c.name}</span>
                              {c.phone ? (
                                <span dir="ltr" className="num mt-0.5 block text-start text-[13.5px] text-ink3">{phoneAr(c.phone)}</span>
                              ) : (
                                <span className="mt-0.5 block text-[13.5px] text-ink3">من غير موبايل</span>
                              )}
                            </span>
                          </Link>
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {balance === 0 ? (
                            <span className="font-semibold text-ink3">{m.common.allGood}</span>
                          ) : (
                            <>
                              <span className={`text-[17px] font-bold ${balance > 0 && age.days > 30 ? "text-warn" : balance < 0 ? "text-primary-dark" : ""}`}>
                                <Money piasters={Math.abs(balance)} digits={digits} unit={false} fixed />
                              </span>
                              <span className={`block text-[13px] ${balance > 0 && age.days > 30 ? "font-semibold text-warn" : "text-ink3"}`}>
                                {balance > 0 ? (
                                  <>{m.customers.creditFrom} <Count value={age.days} digits={digits} /> {m.common.day}</>
                                ) : (
                                  m.common.owedByUs
                                )}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {held.length > 0 ? (
                            <span className={held.some((h) => h.status === "READY") ? "font-bold text-primary-dark" : "text-ink2"}>
                              <Count value={held.length} digits={digits} />
                              {held.some((h) => h.status === "READY") ? <> · {m.customers.custodyStatus.READY}</> : null}
                            </span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-ink2">
                          {c.invoices[0] ? formatDate(c.invoices[0].createdAt, { digits }) : <span className="text-ink3">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="!py-10 text-center text-ink3">{q ? m.pos.noMatch : m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* ── لوحة الزبون المختار ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <nav className="flex shrink-0 gap-1 border-b border-line px-4 py-3" aria-label={m.common.details}>
            {[
              ["customer", m.common.customer],
              ["intake", m.customers.addCustody],
              ["add", m.customers.addCustomer],
            ].map(([value, label]) => (
              <Link
                key={value}
                href={link({ side: value })}
                aria-pressed={side === value}
                className={`inline-flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-[9px] px-2 text-[14.5px] leading-none transition ${
                  side === value ? "bg-[#111] font-bold text-white" : "bg-[#f3f3f1] font-medium text-ink2 hover:text-ink"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto">
            {side === "customer" && selected ? (
              <div className="px-6 py-5">
                <div className="flex items-center gap-3.5">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[21px] font-bold leading-snug" title={selected.name}>{selected.name}</h2>
                    {selected.phone ? (
                      <p dir="ltr" className="num mt-0.5 text-start text-[14.5px] text-ink3">{phoneAr(selected.phone)}</p>
                    ) : (
                      <p className="mt-0.5 text-[14.5px] text-ink3">من غير موبايل</p>
                    )}
                  </div>
                  {selected.phone ? (
                    <a
                      href={`https://wa.me/2${selected.phone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[12px] bg-[#e7f3ec] px-4 font-bold text-primary-dark transition hover:bg-[#d8ecdf]"
                      aria-label={`${m.common.whatsapp} · ${selected.name}`}
                    >
                      {m.common.whatsapp}
                    </a>
                  ) : null}
                </div>

                <div className={`mt-5 rounded-[16px] px-5 py-4 ${selBalance > 0 ? (selAge.days > 30 ? "bg-[#fdf1ec]" : "bg-[#fafaf8]") : "bg-[#eef6f1]"}`}>
                  <p className="text-[14px] font-medium text-ink3">
                    {selBalance > 0 ? m.customers.openBalance : selBalance < 0 ? m.common.owedByUs : m.common.balance}
                  </p>
                  <p className={`mt-0.5 text-[32px] font-bold leading-none ${selBalance > 0 && selAge.days > 30 ? "text-warn" : selBalance <= 0 ? "text-primary-dark" : ""}`}>
                    {selBalance === 0 ? m.common.allGood : <Money piasters={Math.abs(selBalance)} digits={digits} />}
                  </p>
                  {selBalance > 0 ? (
                    <p className="mt-2 text-[13.5px] text-ink2">
                      {m.customers.creditFrom} <Count value={selAge.days} digits={digits} /> {m.common.day}
                      {selAge.overMonthPiasters > 0 ? (
                        <span className="font-semibold text-warn">
                          {" "}· {m.customers.creditOverMonth} <Money piasters={selAge.overMonthPiasters} digits={digits} />
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </div>

                {selOpenInvoices.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-[15px] font-bold">{m.customers.openInvoices} · <Count value={selOpenInvoices.length} digits={digits} /></h3>
                    <ul className="mt-1.5 divide-y divide-dashed divide-line">
                      {selOpenInvoices.map((inv, i) => (
                        <li key={inv.invoiceId} className="flex items-baseline justify-between gap-4 py-2 text-[14.5px]">
                          <span className="text-ink2">
                            {m.pos.invoiceNo} <Count value={inv.number} digits={digits} />
                            {i === 0 ? <span className="ms-2 text-[13px] font-semibold text-ink3">الأقدم أولًا</span> : null}
                          </span>
                          <span className="whitespace-nowrap font-bold"><Money piasters={inv.openPiasters} digits={digits} /></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {selBalance > 0 && canRepay ? (
                  <form action={repayCreditAction.bind(null, selected.id)} className="mt-4 rounded-[16px] bg-[#fafaf8] px-5 py-4">
                    <h3 className="text-[15px] font-bold">{m.customers.repayCredit}</h3>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 [&>*]:min-w-0">
                      <div>
                        <label className="lbl !mb-1.5" htmlFor="repay-amount">{m.customers.repayAmount} ({m.common.egp})</label>
                        <input
                          id="repay-amount"
                          name="amountEgp"
                          required
                          inputMode="decimal"
                          defaultValue={formatNumber(selBalance / 100, { digits })}
                          className="field !min-h-11"
                        />
                      </div>
                      <div>
                        <label className="lbl !mb-1.5" htmlFor="repay-method">{m.customers.repayMethod}</label>
                        <select id="repay-method" name="method" className="field !min-h-11" defaultValue="CASH">
                          <option value="CASH">{m.pos.cash}</option>
                          <option value="INSTAPAY">{m.pos.instapay}</option>
                          <option value="CARD">{m.pos.card}</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="lbl !mb-1.5" htmlFor="repay-note">{m.customers.repayNote}</label>
                        <input id="repay-note" name="note" className="field !min-h-11" />
                      </div>
                    </div>
                    <button type="submit" className="btn-primary mt-3 !min-h-11 w-full">
                      {m.customers.repaySubmit}
                    </button>
                  </form>
                ) : null}

                {selCustody.length > 0 ? (
                  <div className="mt-5">
                    <h3 className="text-[15px] font-bold">{m.customers.custodyTitle} · <Count value={selCustody.length} digits={digits} /></h3>
                    <ul className="mt-1.5 divide-y divide-line">
                      {selCustody.map((c) => {
                        const overdue = c.status !== "READY" && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday;
                        return (
                          <li key={c.id} className="flex items-center gap-3 py-2.5">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold leading-snug" title={c.description}>{c.description}</span>
                              <span className="mt-0.5 block whitespace-nowrap text-[13.5px] text-ink3">
                                {m.customers.custodyType[c.type as keyof typeof m.customers.custodyType]} · <Weight mg={c.netMg} digits={digits} /> · {m.common.karat}{" "}
                                <Count value={c.karat} digits={digits} />
                                {c.depositPiasters > 0 ? (
                                  <> · {m.customers.deposit} <Money piasters={c.depositPiasters} digits={digits} /></>
                                ) : null}
                              </span>
                            </span>
                            <CustodyPill status={c.status} overdue={overdue} />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-5">
                  <h3 className="text-[15px] font-bold">آخر فواتيره</h3>
                  {selInvoices.length === 0 ? (
                    <p className="mt-1.5 text-[14.5px] text-ink3">لسه ما اشتراش من عندنا.</p>
                  ) : (
                    <ul className="mt-1.5 divide-y divide-dashed divide-line">
                      {selInvoices.map((inv) => (
                        <li key={inv.id} className="flex items-baseline justify-between gap-4 py-2 text-[14.5px]">
                          <span className="min-w-0 text-ink2">
                            <span className="font-semibold text-ink">{INVOICE_TYPE[inv.type] ?? inv.type}</span> · {m.pos.invoiceNo}{" "}
                            <Count value={inv.number} digits={digits} /> · <Count value={inv._count.lines} digits={digits} /> سطر
                            <span className="block text-[13px] text-ink3">{formatDate(inv.createdAt, { digits })}{inv.status === "REVERSED" ? " · اتعكست" : ""}</span>
                          </span>
                          <span className="whitespace-nowrap font-bold"><Money piasters={inv.netDuePiasters} digits={digits} /></span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <Link href={link({ side: "intake" })} className="btn-ghost mt-5 !min-h-11 w-full">
                  {m.customers.addCustody} من {selected.name}
                </Link>
              </div>
            ) : null}

            {side === "intake" ? (
              <form action={addCustodyAction} className="grid grid-cols-2 gap-3 px-6 py-5 [&>*]:min-w-0">
                <div className="col-span-2">
                  <label className="lbl !mb-1.5">{m.common.customer}</label>
                  <select name="customerId" required className="field !min-h-11" defaultValue={selected?.id}>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.inventory.category}</label>
                  <select name="type" className="field !min-h-11">
                    {Object.entries(m.customers.custodyType).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.common.karat}</label>
                  <select name="karat" className="field !min-h-11" defaultValue="21">
                    {[24, 21, 18, 14].map((k) => (
                      <option key={k} value={k}>{formatNumber(k, { digits })}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="lbl !mb-1.5">{m.customers.description}</label>
                  <input name="description" required className="field !min-h-11" />
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.common.weight} ({m.common.gram})</label>
                  <input name="grossGrams" required inputMode="decimal" className="field !min-h-11" />
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.customers.deposit} ({m.common.egp})</label>
                  <input name="depositEgp" inputMode="decimal" className="field !min-h-11" />
                </div>
                <div className="col-span-2">
                  <label className="lbl !mb-1.5">{m.customers.promisedDate}</label>
                  <input name="promisedAt" inputMode="numeric" placeholder="يوم/شهر/سنة" aria-label={m.customers.promisedDate} className="field !min-h-11" />
                </div>
                <p className="col-span-2 text-[13.5px] text-ink3">{m.customers.custodyNote} — بتتسجل أمانة مش مخزون.</p>
                <button type="submit" className="btn-primary col-span-2 !min-h-12 w-full">
                  {m.customers.addCustody}
                </button>
              </form>
            ) : null}

            {side === "add" ? (
              <form action={addCustomerAction} className="grid gap-3 px-6 py-5 [&>*]:min-w-0">
                <div>
                  <label className="lbl !mb-1.5">{m.common.name}</label>
                  <input name="name" required className="field !min-h-11" />
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.common.phone}</label>
                  <input name="phone" inputMode="tel" className="field !min-h-11" />
                </div>
                <button type="submit" className="btn-primary !min-h-12 w-full">
                  {m.customers.addCustomer}
                </button>
              </form>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
