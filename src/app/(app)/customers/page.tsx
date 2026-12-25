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

function BandCell({ label, sub, children }: { label: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 px-6 py-3">
      <span className="text-[14px] font-medium leading-none text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[27px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{children}</span>
      {sub ? <span className="truncate whitespace-nowrap text-[13.5px] font-medium leading-none text-ink2">{sub}</span> : null}
    </div>
  );
}

const PAYMENT_METHOD: Record<string, string> = {
  CASH: "كاش",
  INSTAPAY: "انستاباي",
  CARD: "كارت",
  CREDIT: "آجل",
  OLD_GOLD: "دهب قديم",
};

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
      {m.customers.custodyStatus[status as keyof typeof m.customers.custodyStatus]}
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
        memo: true,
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
        take: 6,
        include: { lines: true, payments: true },
      })
    : [];
  const selInvoiceCount = selected ? await db.invoice.count({ where: { tenantId: TENANT_ID, customerId: selected.id } }) : 0;
  const selDeliveredCustody = selected
    ? custody.filter((c) => c.customerId === selected.id && c.status === "DELIVERED")
    : [];
  /* كشف حساب الزبون: كل فاتورة بسطورها، وكل دفعة سطر لوحدها، وسداد
     الآجل اللي بره فاتورة سطر بملاحظته — بدل «آخر فواتيره» سطر واحد
     وفراغ تحته. الإجماليات من نفس السطور المعروضة + عدد فواتيره الكلي. */
  const selRepayments = selected
    ? receivablePostings.filter((r) => r.customerId === selected.id && !r.invoiceId && r.deltaPiasters < 0)
    : [];
  const selStatement: { key: string; at: number; order: number; title: ReactNode; sub?: ReactNode; amount: number | null; tone?: string }[] = [];
  for (const inv of selInvoices) {
    const at = inv.createdAt.getTime();
    selStatement.push({
      key: inv.id,
      at,
      order: 0,
      title: (
        <>
          <span className="font-semibold text-ink">{INVOICE_TYPE[inv.type] ?? inv.type}</span> · {m.pos.invoiceNo}{" "}
          <Count value={inv.number} digits={digits} /> · {formatDate(inv.createdAt, { digits })}
          {inv.status === "REVERSED" ? <span className="font-bold text-warn"> · اتعكست</span> : null}
        </>
      ),
      sub: inv.lines.length ? (
        <>
          {inv.lines.map((l, i) => (
            <span key={l.id}>
              {i > 0 ? "، " : null}
              {l.description} · <Weight mg={l.netMg} digits={digits} /> · <Count value={l.karat} digits={digits} />
            </span>
          ))}
        </>
      ) : undefined,
      amount: inv.netDuePiasters,
    });
    inv.payments.forEach((pay, i) => {
      selStatement.push({
        key: `${inv.id}-pay-${i}`,
        at,
        order: i + 1,
        title:
          pay.method === "CREDIT"
            ? "آجل"
            : pay.amountPiasters < 0
              ? `دفعنا له ${PAYMENT_METHOD[pay.method] ?? pay.method}`
              : `دفع ${PAYMENT_METHOD[pay.method] ?? pay.method}`,
        amount: pay.method === "CREDIT" ? pay.amountPiasters : -pay.amountPiasters,
        tone: pay.method === "CREDIT" ? "text-primary-dark" : "text-ink2",
      });
    });
  }
  for (const [i, rep] of selRepayments.entries()) {
    selStatement.push({
      key: `repay-${i}`,
      at: rep.createdAt.getTime(),
      order: 0,
      title: (
        <>
          سداد آجل · {formatDate(rep.createdAt, { digits })}
          {rep.memo ? <span className="text-ink3"> · {rep.memo}</span> : null}
        </>
      ),
      amount: rep.deltaPiasters,
      tone: "text-ink2",
    });
  }
  for (const c of [...selCustody, ...selDeliveredCustody]) {
    selStatement.push({
      key: `custody-${c.id}`,
      at: c.createdAt.getTime(),
      order: 2,
      title: (
        <>
          <span className="font-semibold text-ink">{m.customers.custodyType[c.type as keyof typeof m.customers.custodyType]}</span> · {c.description} ·{" "}
          {formatDate(c.createdAt, { digits })}
        </>
      ),
      sub: (
        <>
          <Weight mg={c.netMg} digits={digits} /> · <Count value={c.karat} digits={digits} />
          {c.depositPiasters > 0 ? <> · عربون</> : null}
          {c.status === "DELIVERED" && c.deliveredAt ? (
            <> · اتسلمت {formatDate(c.deliveredAt, { digits })}</>
          ) : c.promisedAt ? (
            <> · ميعادها {formatDate(c.promisedAt, { digits })}</>
          ) : null}
        </>
      ),
      amount: c.depositPiasters > 0 ? -c.depositPiasters : null,
      tone: "text-ink2",
    });
  }
  selStatement.sort((a, b) => b.at - a.at || a.order - b.order);
  const selPaidPiasters = selInvoices.reduce(
    (s, inv) => s + inv.payments.filter((p) => p.method !== "CREDIT").reduce((t, p) => t + p.amountPiasters, 0),
    0,
  );
  const selInvoicesTotal = selInvoices.reduce((s, inv) => s + inv.netDuePiasters, 0);
  const selLastVisit = selInvoices[0]?.createdAt ?? null;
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
  /* سطر تاني حقيقي تحت كل رقم في الشريط، بدل خلية واسعة فيها رقم بس */
  const creditAges = debtors.map((c) => creditAgeOf(c.id));
  const oldestCreditDays = creditAges.reduce((mx, a) => Math.max(mx, a.days), 0);
  const overMonthTotal = creditAges.reduce((s, a) => s + a.overMonthPiasters, 0);
  const readyNames = readyCustody.slice(0, 2).map((c) => c.customer.name).join(" · ");
  const nextPromised = openCustodyAll
    .filter((c) => c.promisedAt !== null)
    .map((c) => daysBetween(cairoToday, cairoDay(c.promisedAt as Date)))
    .sort((a, b) => a - b)[0];
  const custodyDeposits = openCustodyAll.reduce((s, c) => s + c.depositPiasters, 0);
  const atWorkshopCount = openCustodyAll.filter((c) => c.status === "AT_WORKSHOP").length;
  const relDay = (rel: number) =>
    rel < 0 ? (
      <>−<Count value={-rel} digits={digits} /> {m.common.day}</>
    ) : rel === 0 ? (
      m.common.today
    ) : rel === 1 ? (
      "بكرة"
    ) : (
      <>+<Count value={rel} digits={digits} /> {m.common.day}</>
    );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3.5">

      <div className="shrink-0 empty:hidden [&>*]:!mb-0">
        <ApprovalsPanel digits={digits} kind="CUSTODY_DELIVERY" />
      </div>

      {Number.isFinite(repaidPiasters) && repaidPiasters > 0 ? (
        <section className="flex shrink-0 flex-wrap items-baseline gap-x-8 gap-y-1 rounded-[18px] bg-white px-6 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]" role="status">
          <span className="text-[16px]">
            <span className="font-bold text-primary-dark">سداد</span>{" "}
            <span className="font-bold"><Money piasters={repaidPiasters} digits={digits} /></span>
          </span>
          <span className="text-[16px] text-ink2">
            الباقي:{" "}
            {remainingPiasters > 0 ? (
              <span className="font-bold text-warn"><Money piasters={remainingPiasters} digits={digits} /></span>
            ) : (
              <span className="font-bold text-primary-dark">خلّص</span>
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
          label="آجل"
          sub={
            debtors.length > 0 ? (
              <>
                <Count value={debtors.length} digits={digits} /> زبون
                {overMonthTotal > 0 ? (
                  <span className="font-bold text-warn"> · فوق الشهر <Money piasters={overMonthTotal} digits={digits} /></span>
                ) : oldestCreditDays > 0 ? (
                  <> · أقدمه <Count value={oldestCreditDays} digits={digits} /> {m.common.day}</>
                ) : null}
              </>
            ) : (
              "مفيش آجل بره"
            )
          }
        >
          <span className="text-primary-dark"><Money piasters={moneyOutside} digits={digits} sign={moneyOutside > 0 ? "+" : undefined} /></span>
        </BandCell>
        <BandCell
          label="جاهزة"
          sub={
            readyCustody.length > 0 ? (
              <>
                {readyNames}
                {readyCustody.length > 2 ? <> · +<Count value={readyCustody.length - 2} digits={digits} /></> : null}
              </>
            ) : (
              "مفيش حاجة مستنية تسليم"
            )
          }
        >
          <span className={readyCustody.length > 0 ? "text-primary-dark" : undefined}>
            <Count value={readyCustody.length} digits={digits} />
          </span>
        </BandCell>
        <BandCell
          label="متأخرة"
          sub={
            overdueCustody.length > 0 ? (
              <span className="font-bold text-warn">أقدمها {nextPromised !== undefined ? relDay(nextPromised) : null}</span>
            ) : nextPromised !== undefined ? (
              <>أقرب ميعاد {relDay(nextPromised)}</>
            ) : (
              "مفيش مواعيد متفق عليها"
            )
          }
        >
          <span className={overdueCustody.length > 0 ? "text-warn" : undefined}>
            <Count value={overdueCustody.length} digits={digits} />
          </span>
        </BandCell>
        <BandCell
          label="أمانات"
          sub={
            openCustodyAll.length > 0 ? (
              <>
                عربون <Money piasters={custodyDeposits} digits={digits} />
                {atWorkshopCount > 0 ? <> · عند الورشة <Count value={atWorkshopCount} digits={digits} /></> : null}
              </>
            ) : (
              "مفيش أمانات عندنا"
            )
          }
        >
          <Count value={openCustodyAll.length} digits={digits} />
        </BandCell>
      </section>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_364px]">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5">
          {/* ── الأمانات ── */}
          <section className="module flex min-h-0 flex-[1.28] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-1.5 pt-3.5">
              <h2 className="text-[20px] font-bold leading-none">{m.customers.custodyTitle}</h2>
              <span className="text-[15px] font-semibold text-ink2">
                <Count value={openCustody.length} digits={digits} />
              </span>
              <Link href={link({ side: "intake" })} className="btn-ghost ms-auto !min-h-9 !px-4 text-[15px]">
                {m.customers.addCustody}
              </Link>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto scroll-pb-3 pb-2" style={{ scrollSnapType: "none" }}>
              <table className="tbl min-w-[780px] [&_th]:!whitespace-nowrap [&_tbody_tr:last-child_td]:!border-b-0 [&_td]:!px-3 [&_td]:!py-2 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-5 [&_th]:!px-3 [&_th]:!py-1.5 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-5">
                <colgroup><col className="w-[202px]" /><col className="w-[146px]" /><col className="w-[110px]" /><col className="w-[112px]" /><col className="w-[98px]" /><col /></colgroup>
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th>{m.common.weight} ({m.common.gram}) / {m.common.karat}</th>
                    <th className="num-cell">{m.customers.deposit} ({m.common.egp})</th>
                    <th>{m.customers.promisedDate}</th>
                    <th>{m.common.status}</th>
                    <th aria-label={m.common.actions} />
                  </tr>
                </thead>
                <tbody>
                  {openCustody.map((c) => {
                    const ready = c.status === "READY";
                    const overdue = !ready && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday;
                    const rel = c.promisedAt ? daysBetween(cairoToday, cairoDay(c.promisedAt)) : null;
                    return (
                      <tr key={c.id} className={selected?.id === c.customerId ? "!bg-[#eef6f1]" : undefined}>
                        <td className="min-w-0">
                          <Link href={link({ c: c.customerId, side: "customer" })} className="block">
                            <span className="block max-w-48 truncate font-bold leading-snug" title={c.customer.name}>{c.customer.name}</span>
                            <span className="mt-0.5 block max-w-56 truncate text-[14px] text-ink2" title={c.description}>
                              {c.description}
                            </span>
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="font-bold"><Weight mg={c.netMg} digits={digits} unit={false} /></span>
                          <span className="text-[14px] font-semibold text-ink2"> · <Count value={c.karat} digits={digits} /></span>
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {c.depositPiasters > 0 ? <Money piasters={c.depositPiasters} digits={digits} unit={false} fixed /> : <span className="text-ink3">—</span>}
                        </td>
                        <td className="whitespace-nowrap">
                          {c.promisedAt && rel !== null ? (
                            <span title={formatDate(c.promisedAt, { digits })} className={overdue ? "font-bold text-warn" : rel <= 1 ? "font-bold" : "font-semibold text-ink2"}>
                                {rel < 0 ? (
                                  <>−<Count value={-rel} digits={digits} /> {m.common.day}</>
                                ) : rel === 0 ? (
                                  m.common.today
                                ) : rel === 1 ? (
                                  "بكرة"
                                ) : (
                                  <>+<Count value={rel} digits={digits} /> {m.common.day}</>
                                )}
                            </span>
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
                                className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-[10px] bg-[#f3f3f1] px-3.5 text-[15px] font-semibold text-primary-dark transition hover:bg-[#e7f3ec]"
                                aria-label={`${m.customers.callCustomer} · ${c.customer.name}`}
                              >
                                {m.common.whatsapp}
                              </a>
                            ) : null}
                            {ready ? (
                              user.role === "OWNER" ? (
                                <form action={custodyStatusAction.bind(null, c.id, "DELIVERED")}>
                                  <button type="submit" className="btn-primary !min-h-9 whitespace-nowrap !px-4 text-[15px]">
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
                                <button type="submit" className="btn-ghost !min-h-9 whitespace-nowrap !px-3.5 text-[15px]">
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
          <section className="module flex min-h-0 flex-[0.82] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-1.5 pt-3.5">
              <h2 className="text-[20px] font-bold leading-none">{m.customers.registered}</h2>
              <span className="text-[15px] font-semibold text-ink2"><Count value={ledger.length} digits={digits} /></span>
              <form action="/customers" className="relative w-56 max-w-full">
                <input type="hidden" name="f" value={f} />
                <input name="q" defaultValue={q} placeholder="دوّر باسم أو موبايل…" className="field !min-h-9" />
              </form>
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
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto scroll-pb-3 pb-2" style={{ scrollSnapType: "none" }}>
              <table className="tbl min-w-[640px] [&_th]:!whitespace-nowrap [&_tbody_tr:last-child_td]:!border-b-0 [&_td]:!px-3 [&_td]:!py-[7px] [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-4 [&_th]:!px-3 [&_th]:!py-1.5 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-4">
                <colgroup><col /><col className="w-[172px]" /><col className="w-[104px]" /><col className="w-[168px]" /></colgroup>
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th className="num-cell">{m.customers.openBalance} ({m.common.egp})</th>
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
                            <span className="block max-w-52 truncate font-bold leading-snug" title={c.name}>{c.name}</span>
                          </Link>
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {balance === 0 ? (
                            <span className="text-ink3">—</span>
                          ) : (
                            <>
                              <span className={`text-[17px] font-bold ${balance > 0 && age.days > 30 ? "text-warn" : balance > 0 ? "text-primary-dark" : ""}`} title={balance > 0 ? m.common.owedToUs : m.common.owedByUs}>
                                <Money piasters={balance} digits={digits} unit={false} fixed sign={balance > 0 ? "+" : "−"} />
                              </span>
                              {balance > 0 && age.days > 30 ? (
                                <span className="ms-1.5 text-[13.5px] font-bold text-warn">
                                  · <Count value={age.days} digits={digits} /> {m.common.day}
                                </span>
                              ) : null}
                            </>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {held.length > 0 ? (
                            <span className={held.some((h) => h.status === "READY") ? "font-bold text-primary-dark" : "text-ink2"}>
                              <Count value={held.length} digits={digits} />
                              
                            </span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-ink2">
                          {c.invoices[0] ? (cairoDay(c.invoices[0].createdAt) === cairoToday ? m.common.today : formatDate(c.invoices[0].createdAt, { digits })) : <span className="text-ink3">—</span>}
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
          <nav className="flex shrink-0 gap-1 border-b border-line px-4 py-2.5" aria-label={m.common.details}>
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

          <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto scroll-pb-4 pb-3" style={{ scrollSnapType: "none" }}>
            {side === "customer" && selected ? (
              <div className="flex min-h-full flex-col px-6 py-4">
                <div className="flex items-center gap-3.5">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[21px] font-bold leading-snug" title={selected.name}>{selected.name}</h2>
                    {selected.phone ? (
                      <p dir="ltr" className="num mt-0.5 text-right text-[15px] font-semibold text-ink2">{phoneAr(selected.phone)}</p>
                    ) : null}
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

                <div className={`mt-4 rounded-[16px] px-5 py-3.5 ${selBalance > 0 ? (selAge.days > 30 ? "bg-[#fdf1ec]" : "bg-[#fafaf8]") : "bg-[#eef6f1]"}`}>
                  <p className="text-[14px] font-medium text-ink3">{m.common.balance}</p>
                  <p className={`mt-0.5 text-[30px] font-bold leading-none ${selBalance > 0 && selAge.days > 30 ? "text-warn" : selBalance > 0 ? "text-primary-dark" : ""}`}>
                    <Money piasters={selBalance} digits={digits} sign={selBalance > 0 ? "+" : selBalance < 0 ? "−" : undefined} />
                  </p>
                  {selOpenInvoices.length > 0 || (selBalance > 0 && selAge.days > 0) ? (
                    <p className="mt-2 text-[13.5px] leading-relaxed text-ink2">
                      {selOpenInvoices.map((inv, i) => (
                        <span key={inv.invoiceId}>
                          {i > 0 ? " · " : null}
                          {m.pos.invoiceNo} <Count value={inv.number} digits={digits} /> باقيها{" "}
                          <span className="font-bold text-ink"><Money piasters={inv.openPiasters} digits={digits} /></span>
                        </span>
                      ))}
                      {selBalance > 0 && selAge.days > 0 ? (
                        <span>
                          {selOpenInvoices.length > 0 ? " · " : null}
                          <Count value={selAge.days} digits={digits} /> {m.common.day}
                          {selAge.overMonthPiasters > 0 ? (
                            <span className="font-semibold text-warn">
                              {" "}· فوق الشهر <Money piasters={selAge.overMonthPiasters} digits={digits} />
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </div>

                {selBalance > 0 && canRepay ? (
                  <form action={repayCreditAction.bind(null, selected.id)} className="mt-3.5 rounded-[16px] bg-[#fafaf8] px-5 py-3.5">
                    <div className="grid grid-cols-2 gap-2.5 [&>*]:min-w-0">
                      <div>
                        <label className="lbl !mb-1.5" htmlFor="repay-amount">المبلغ ({m.common.egp})</label>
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
                        <label className="lbl !mb-1.5" htmlFor="repay-method">الدفع</label>
                        <select id="repay-method" name="method" className="field !min-h-11" defaultValue="CASH">
                          <option value="CASH">{m.pos.cash}</option>
                          <option value="INSTAPAY">{m.pos.instapay}</option>
                          <option value="CARD">{m.pos.card}</option>
                        </select>
                      </div>
                      <div>
                        <label className="lbl !mb-1.5" htmlFor="repay-note">ملاحظة</label>
                        <input id="repay-note" name="note" className="field !min-h-11" />
                      </div>
                      <button type="submit" className="btn-primary mt-auto !min-h-11 w-full whitespace-nowrap !px-2 text-[15px]">
                        {m.customers.repaySubmit}
                      </button>
                    </div>
                  </form>
                ) : null}

                {selCustody.length > 0 || selDeliveredCustody.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-[15px] font-bold">{m.customers.custodyTitle}</h3>
                    <ul className="mt-1.5 divide-y divide-line">
                      {selCustody.map((c) => {
                        const overdue = c.status !== "READY" && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday;
                        return (
                          <li key={c.id} className="flex items-center gap-3 py-2">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold leading-snug" title={c.description}>{c.description}</span>
                              <span className="mt-0.5 block whitespace-nowrap text-[14px] text-ink2">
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
                      {selDeliveredCustody.map((c) => (
                        <li key={c.id} className="flex items-center gap-3 py-2 opacity-60">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold leading-snug" title={c.description}>{c.description}</span>
                            <span className="mt-0.5 block whitespace-nowrap text-[14px] text-ink2">
                              {m.customers.custodyType[c.type as keyof typeof m.customers.custodyType]} · <Weight mg={c.netMg} digits={digits} /> · {m.common.karat}{" "}
                              <Count value={c.karat} digits={digits} />
                              {c.deliveredAt ? <> · اتسلمت {formatDate(c.deliveredAt, { digits })}</> : null}
                            </span>
                          </span>
                          <CustodyPill status={c.status} overdue={false} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* حسابه بالأرقام: فواتيره ودفعه وآخر زيارة — من نفس الكشف */}
                <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-2.5">
                    <p className="text-[13.5px] font-medium text-ink3">
                      فواتيره · <Count value={selInvoiceCount} digits={digits} />
                    </p>
                    <p className="mt-1 whitespace-nowrap text-[19px] font-bold leading-none">
                      <Money piasters={selInvoicesTotal} digits={digits} />
                    </p>
                  </div>
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-2.5">
                    <p className="text-[13.5px] font-medium text-ink3">دفع فعلًا</p>
                    <p className="mt-1 whitespace-nowrap text-[19px] font-bold leading-none">
                      <Money piasters={selPaidPiasters} digits={digits} />
                    </p>
                  </div>
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-2.5">
                    <p className="text-[13.5px] font-medium text-ink3">{m.customers.lastVisit}</p>
                    <p className="mt-1 whitespace-nowrap text-[16px] font-bold leading-none">
                      {selLastVisit ? (cairoDay(selLastVisit) === cairoToday ? m.common.today : formatDate(selLastVisit, { digits })) : "—"}
                    </p>
                  </div>
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-2.5">
                    <p className="text-[13.5px] font-medium text-ink3">أمانات سلّمها</p>
                    <p className="mt-1 whitespace-nowrap text-[19px] font-bold leading-none">
                      <Count value={selDeliveredCustody.length} digits={digits} />
                      {selCustody.length > 0 ? (
                        <span className="ms-2 text-[14px] font-semibold text-ink2">
                          وعنده <Count value={selCustody.length} digits={digits} />
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5">
                  <h3 className="text-[15px] font-bold">
                    كشف حسابه
                    {selInvoiceCount > selInvoices.length ? (
                      <span className="ms-2 text-[13.5px] font-semibold text-ink2">
                        آخر <Count value={selInvoices.length} digits={digits} /> من <Count value={selInvoiceCount} digits={digits} /> فاتورة
                      </span>
                    ) : null}
                  </h3>
                  {selStatement.length === 0 ? (
                    <p className="mt-1.5 text-[14.5px] text-ink3">لسه ما اشتراش ولا ساب أمانة عندنا.</p>
                  ) : (
                    <ul className="mt-1.5 divide-y divide-dashed divide-line">
                      {selStatement.map((row) => (
                        <li key={row.key} className="flex items-baseline justify-between gap-4 py-1.5 text-[14.5px]">
                          <span className="min-w-0 text-ink2">
                            <span className="block leading-snug">{row.title}</span>
                            {row.sub ? <span className="mt-0.5 block text-[13.5px] leading-snug text-ink3">{row.sub}</span> : null}
                          </span>
                          <span className={`whitespace-nowrap font-bold ${row.tone ?? ""}`}>
                            {row.amount === null ? (
                              <span className="text-ink3">—</span>
                            ) : (
                              <Money piasters={row.amount} digits={digits} sign={row.amount > 0 ? "+" : row.amount < 0 ? "−" : undefined} />
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {!(selBalance > 0 && canRepay) ? (
                  <div className="mt-auto grid grid-cols-2 gap-2.5 pt-4">
                    <Link href={link({ side: "intake" })} className="btn-primary !min-h-11 !px-3 text-[15px]">
                      استلام أمانة منه
                    </Link>
                    <Link href={link({ side: "add" })} className="btn-ghost !min-h-11 !px-3 text-[15px]">
                      {m.customers.addCustomer}
                    </Link>
                  </div>
                ) : null}
              </div>
            ) : null}

            {side === "intake" ? (
              <form action={addCustodyAction} className="grid min-h-full grid-cols-2 content-start gap-3 px-6 py-5 [&>*]:min-w-0">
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
                <p className="col-span-2 text-[13.5px] text-ink3">{m.customers.custodyNote}</p>
                <button type="submit" className="btn-primary col-span-2 mt-auto !min-h-12 w-full">
                  {m.customers.addCustody}
                </button>
              </form>
            ) : null}

            {side === "add" ? (
              <form action={addCustomerAction} className="grid min-h-full content-start gap-3 px-6 py-5 [&>*]:min-w-0">
                <div>
                  <label className="lbl !mb-1.5">{m.common.name}</label>
                  <input name="name" required className="field !min-h-11" />
                </div>
                <div>
                  <label className="lbl !mb-1.5">{m.common.phone}</label>
                  <input name="phone" inputMode="tel" className="field !min-h-11" />
                </div>
                <button type="submit" className="btn-primary mt-auto !min-h-12 w-full">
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
