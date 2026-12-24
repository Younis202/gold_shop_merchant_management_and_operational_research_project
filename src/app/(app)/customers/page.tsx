import type { ReactNode } from "react";
import { ChevronDown, MessageCircle } from "lucide-react";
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

/** لوح ملخص أبيض سادة: عنوان صغير، رقم كبير، وملحوظة تحت — بلا أيقونة ولا باستيل. */
function Slab({
  label,
  note,
  children,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="kpi-slab flex min-w-0 flex-col justify-between gap-1.5 rounded-[18px] bg-white px-6 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <span className="text-[15px] font-medium text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[30px] font-bold leading-none [@media(max-height:840px)]:text-[25px]">{children}</span>
      {note ? <span className="text-[14px] leading-snug text-ink3">{note}</span> : null}
    </div>
  );
}

/**
 * الزباين — مين عليه آجل؟ ومين له أمانة جاهزة؟
 * شريط ملخص أبيض، جدول أمانات وجدول دفتر (مرتّب بالآجل) يمرّران
 * داخليًا، ونماذج الاستلام وإضافة زبون في لوحة جانبية منظمة.
 * الصفحة نفسها ما بتمرّرش.
 */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ repaid?: string; remaining?: string; repayError?: string }>;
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
    // عمر الآجل: كل قيد بوقته، والسداد بيقفل الأقدم الأول (FIFO)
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

  // دفتر مرتّب: اللي عليه أكتر الأول، واللي ليه عندنا بعده، والمخلّص آخر حاجة
  const ledger = [...customers].sort((a, b) => balanceOf(b.id) - balanceOf(a.id) || a.name.localeCompare(b.name, "ar"));
  const debtors = ledger.filter((c) => balanceOf(c.id) > 0);
  const moneyOutside = debtors.reduce((s, c) => s + balanceOf(c.id), 0);

  // أقدم جزء لسه ما اتسددش لكل زبون + اللي عدى عليه شهر من الآجل كله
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
  // الفواتير المفتوحة لكل زبون بالأقدم — نفس ترتيب قفل السداد (FIFO)
  const openInvoicesOf = (id: string): { invoiceId: string; number: number; openPiasters: number }[] => {
    const byInvoice = new Map<string, { invoiceId: string; number: number; openPiasters: number }>();
    for (const row of receivablePostings) {
      if (row.customerId !== id || !row.invoiceId || !row.invoice) continue;
      const entry = byInvoice.get(row.invoiceId) ?? {
        invoiceId: row.invoiceId,
        number: row.invoice.number,
        openPiasters: 0,
      };
      entry.openPiasters += row.deltaPiasters;
      byInvoice.set(row.invoiceId, entry);
    }
    return [...byInvoice.values()].filter((o) => o.openPiasters > 0);
  };
  const overMonthTotal = debtors.reduce((sum, c) => sum + creditAgeOf(c.id).overMonthPiasters, 0);
  const oldestDays = debtors.reduce((max, c) => Math.max(max, creditAgeOf(c.id).days), 0);

  // أمانات: الجاهزة للتسليم الأول، وبعدها الأقرب ميعادًا
  const cairoToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  const cairoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  const openCustody = custody
    .filter((c) => c.status !== "DELIVERED")
    .sort((a, b) => {
      const ready = Number(b.status === "READY") - Number(a.status === "READY");
      if (ready !== 0) return ready;
      const at = a.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const bt = b.promisedAt?.getTime() ?? Number.POSITIVE_INFINITY;
      return at - bt || b.createdAt.getTime() - a.createdAt.getTime();
    });
  const readyCustody = openCustody.filter((c) => c.status === "READY");
  const overdueCustody = openCustody.filter(
    (c) => c.status !== "READY" && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday,
  );
  const hasException = moneyOutside > 0 || readyCustody.length > 0 || overdueCustody.length > 0;
  const daysBetween = (from: string, to: string) =>
    Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{m.customers.title}</h1>
      </header>

      <div className="shrink-0 empty:hidden [&>*]:!mb-0">
        <ApprovalsPanel digits={digits} kind="CUSTODY_DELIVERY" />
      </div>

      {Number.isFinite(repaidPiasters) && repaidPiasters > 0 ? (
        <section
          className="flex shrink-0 flex-wrap items-baseline gap-x-8 gap-y-1 rounded-[18px] bg-white px-6 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          role="status"
        >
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
        <section
          className="shrink-0 rounded-[18px] bg-white px-6 py-4 text-[16px] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          role="alert"
        >
          <span className="font-bold text-warn">{m.customers.repayCredit}</span>{" "}
          <span className="text-ink2">{sp.repayError}</span>
        </section>
      ) : null}

      {/* ── شريط الملخص: ألواح بيضاء سادة، والأحمر للخطر بس ── */}
      <section className="grid shrink-0 grid-cols-2 gap-4 xl:grid-cols-4">
        <Slab
          label={m.customers.moneyOutside}
          note={
            overMonthTotal > 0 ? (
              <>
                <span className="font-semibold text-warn">
                  {m.customers.creditOverMonth} <Money piasters={overMonthTotal} digits={digits} />
                </span>{" "}
                · {m.customers.oldestCredit} <Count value={oldestDays} digits={digits} /> {m.common.day}
              </>
            ) : undefined
          }
        >
          <Money piasters={moneyOutside} digits={digits} />
        </Slab>
        <Slab label={`${m.customers.custodyTitle} · ${m.customers.custodyStatus.READY}`}>
          <span className={readyCustody.length > 0 ? "text-primary-dark" : undefined}>
            <Count value={readyCustody.length} digits={digits} />
          </span>
        </Slab>
        <Slab label={`${m.customers.custodyTitle} · ${m.customers.overdueBy}`}>
          <span className={overdueCustody.length > 0 ? "text-warn" : undefined}>
            <Count value={overdueCustody.length} digits={digits} />
          </span>
        </Slab>
        <Slab label={m.customers.custodyHeld}>
          <Count value={openCustody.length} digits={digits} />
        </Slab>
      </section>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-h-0 flex-col gap-4">
          {/* ── الأمانات: جدول، الجاهزة الأول وبعدها الأقرب ميعادًا ── */}
          <section className="module flex min-h-0 flex-1 flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-1 pt-5">
              <h2 className="text-[20px] font-bold leading-snug">{m.customers.custodyTitle}</h2>
              <span className="text-[15px] text-ink3">
                <Count value={openCustody.length} digits={digits} />
              </span>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[820px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-6 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-6">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th>{m.inventory.category}</th>
                    <th>{m.common.weight} / {m.common.karat}</th>
                    <th className="num-cell">{m.customers.deposit}</th>
                    <th>{m.customers.waitingFrom}</th>
                    <th>{m.customers.promisedDate}</th>
                    <th>{m.common.status}</th>
                    <th aria-label={m.common.details} />
                  </tr>
                </thead>
                <tbody>
                  {openCustody.map((c) => {
                    const ready = c.status === "READY";
                    const overdue = !ready && c.promisedAt !== null && cairoDay(c.promisedAt) < cairoToday;
                    const waitingDays = Math.max(0, daysBetween(cairoDay(c.createdAt), cairoToday));
                    return (
                      <tr key={c.id}>
                        <td className="min-w-0">
                          <span className="block max-w-44 truncate font-bold leading-snug" title={c.customer.name}>
                            {c.customer.name}
                          </span>
                          <span className="mt-0.5 block max-w-44 truncate text-[14px] text-ink3" title={c.description}>
                            {c.description}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-ink2">
                          {m.customers.custodyType[c.type as keyof typeof m.customers.custodyType]}
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="font-bold"><Weight mg={c.netMg} digits={digits} /></span>
                          <span className="mt-0.5 block text-[14px] text-ink3">
                            {m.common.karat} <Count value={c.karat} digits={digits} />
                          </span>
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {c.depositPiasters > 0 ? (
                            <Money piasters={c.depositPiasters} digits={digits} unit={false} fixed />
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          <Count value={waitingDays} digits={digits} /> {m.common.day}
                        </td>
                        <td className="whitespace-nowrap">
                          {c.promisedAt ? (
                            <>
                              <span className={overdue ? "font-bold text-warn" : undefined}>
                                {formatDate(c.promisedAt, { digits })}
                              </span>
                              {overdue ? (
                                <span className="mt-0.5 block text-[14px] font-semibold text-warn">
                                  {m.customers.overdueBy}{" "}
                                  <Count value={daysBetween(cairoDay(c.promisedAt), cairoToday)} digits={digits} />{" "}
                                  {m.common.day}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          <span
                            className={`font-bold ${ready ? "text-primary-dark" : overdue ? "text-warn" : "text-ink2"}`}
                          >
                            {m.customers.custodyStatus[c.status as keyof typeof m.customers.custodyStatus]}
                          </span>
                        </td>
                        <td>
                          <span className="flex items-center justify-end gap-2">
                            {c.customer.phone ? (
                              <a
                                href={`https://wa.me/2${c.customer.phone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-ghost !min-h-10 whitespace-nowrap !px-3.5 text-[15px]"
                                aria-label={`${m.customers.callCustomer} · ${c.customer.name}`}
                              >
                                <MessageCircle size={18} aria-hidden /> {m.customers.callCustomer}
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
                      <td colSpan={8} className="!py-10 text-center text-ink3">{m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── دفتر الزباين: اللي عليه أكتر الأول ── */}
          <section className="module flex min-h-0 flex-1 flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-1 pt-5">
              <h2 className="text-[20px] font-bold leading-snug">{m.customers.registered}</h2>
              <span className="text-[15px] text-ink3">
                <Count value={customers.length} digits={digits} />
              </span>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[720px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-6 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-6">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.customer}</th>
                    <th>{m.common.status}</th>
                    <th className="num-cell">{m.customers.openBalance}</th>
                    <th>{m.customers.creditFrom}</th>
                    <th>{m.customers.lastVisit}</th>
                    <th aria-label={m.customers.repayCredit} />
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((c) => {
                    const balance = balanceOf(c.id);
                    const age = balance > 0 ? creditAgeOf(c.id) : { days: 0, overMonthPiasters: 0 };
                    const openInvoices = balance > 0 ? openInvoicesOf(c.id) : [];
                    return (
                      <tr key={c.id}>
                        <td className="min-w-0">
                          <span className="block max-w-48 truncate font-bold leading-snug" title={c.name}>{c.name}</span>
                          {c.phone ? (
                            <span className="mt-0.5 flex items-center gap-1.5 text-[14px] text-ink3">
                              <span dir="ltr" className="num">
                                {c.phone.split("").map((d) => formatNumber(Number(d), { digits })).join("")}
                              </span>
                              <a
                                href={`https://wa.me/2${c.phone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-8 items-center px-1 font-semibold text-primary-dark"
                                aria-label={`${m.common.whatsapp} · ${c.name}`}
                              >
                                <MessageCircle size={17} aria-hidden />
                              </a>
                            </span>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap">
                          {balance === 0 ? (
                            <span className="font-semibold text-ink3">{m.common.allGood}</span>
                          ) : balance > 0 ? (
                            <span className={`font-bold ${age.days > 30 ? "text-warn" : "text-ink"}`}>
                              {m.customers.openBalance}
                            </span>
                          ) : (
                            <span className="font-bold text-primary-dark">{m.common.owedByUs}</span>
                          )}
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {balance !== 0 ? (
                            <>
                              <span className={`text-[17px] font-bold ${balance > 0 && age.days > 30 ? "text-warn" : ""}`}>
                                <Money piasters={Math.abs(balance)} digits={digits} unit={false} fixed />
                              </span>
                              {age.overMonthPiasters > 0 ? (
                                <span className="mt-0.5 block text-[14px] font-semibold text-warn">
                                  {m.customers.creditOverMonth}{" "}
                                  <Money piasters={age.overMonthPiasters} digits={digits} />
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {balance > 0 ? (
                            <span className={age.days > 30 ? "font-bold text-warn" : undefined}>
                              <Count value={age.days} digits={digits} /> {m.common.day}
                            </span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-ink2">
                          {c.invoices[0] ? formatDate(c.invoices[0].createdAt, { digits }) : <span className="text-ink3">—</span>}
                        </td>
                        <td>
                          {balance > 0 && canRepay ? (
                            <details className="group">
                              <summary className="btn-ghost !min-h-10 cursor-pointer list-none whitespace-nowrap !px-3.5 text-[15px] [&::-webkit-details-marker]:hidden">
                                {m.customers.repayCredit}
                                <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden />
                              </summary>
                              <div className="w-72 pt-3">
                                {openInvoices.length > 0 ? (
                                  <p className="mb-3 grid gap-1 text-[14px] leading-snug text-ink2">
                                    <span>
                                      {m.customers.oldestOpenInvoice}: {m.pos.invoiceNo}{" "}
                                      <Count value={openInvoices[0].number} digits={digits} /> · {m.customers.invoiceRemaining}{" "}
                                      <span className="font-bold text-ink">
                                        <Money piasters={openInvoices[0].openPiasters} digits={digits} />
                                      </span>
                                    </span>
                                    <span>
                                      {m.customers.openInvoices}: <Count value={openInvoices.length} digits={digits} />
                                    </span>
                                  </p>
                                ) : null}
                                <form action={repayCreditAction.bind(null, c.id)} className="grid gap-2.5">
                                  <div>
                                    <label className="lbl !mb-1.5" htmlFor={`repay-amount-${c.id}`}>
                                      {m.customers.repayAmount} ({m.common.egp})
                                    </label>
                                    <input
                                      id={`repay-amount-${c.id}`}
                                      name="amountEgp"
                                      required
                                      inputMode="decimal"
                                      defaultValue={(balance / 100).toFixed(balance % 100 === 0 ? 0 : 2)}
                                      className="field !min-h-11"
                                    />
                                  </div>
                                  <div>
                                    <label className="lbl !mb-1.5" htmlFor={`repay-method-${c.id}`}>
                                      {m.customers.repayMethod}
                                    </label>
                                    <select id={`repay-method-${c.id}`} name="method" className="field !min-h-11" defaultValue="CASH">
                                      <option value="CASH">{m.pos.cash}</option>
                                      <option value="INSTAPAY">{m.pos.instapay}</option>
                                      <option value="CARD">{m.pos.card}</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="lbl !mb-1.5" htmlFor={`repay-note-${c.id}`}>
                                      {m.customers.repayNote}
                                    </label>
                                    <input id={`repay-note-${c.id}`} name="note" className="field !min-h-11" />
                                  </div>
                                  <button type="submit" className="btn-primary !min-h-11 w-full">
                                    {m.customers.repaySubmit}
                                  </button>
                                </form>
                              </div>
                            </details>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="!py-10 text-center text-ink3">{m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* ── اللوحة الجانبية: استلام أمانة وضيف زبون، تمرّر داخليًا ── */}
        <aside className="module min-h-0 overflow-y-auto !p-6">
          <h2 className="text-[18px] font-bold leading-snug">{m.customers.addCustody}</h2>
          <form action={addCustodyAction} className="mt-4 grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <div className="col-span-2">
              <label className="lbl !mb-1.5">{m.common.customer}</label>
              <select name="customerId" required className="field !min-h-11">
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
              <label className="lbl !mb-1.5">{m.common.weight}</label>
              <input name="grossGrams" required inputMode="decimal" className="field !min-h-11" />
            </div>
            <div>
              <label className="lbl !mb-1.5">{m.customers.deposit}</label>
              <input name="depositEgp" inputMode="decimal" className="field !min-h-11" />
            </div>
            <div>
              <label className="lbl !mb-1.5">{m.customers.promisedDate}</label>
              <input name="promisedAt" inputMode="numeric" placeholder="يوم/شهر/سنة" aria-label={m.customers.promisedDate} className="field !min-h-11" />
            </div>
            <button type="submit" className="btn-primary !min-h-11 w-full self-end">
              {m.customers.addCustody}
            </button>
          </form>

          <div className="my-6 border-t border-line" />

          <h2 className="text-[18px] font-bold leading-snug">{m.customers.addCustomer}</h2>
          <form action={addCustomerAction} className="mt-4 grid gap-3 [&>*]:min-w-0">
            <div>
              <label className="lbl !mb-1.5">{m.common.name}</label>
              <input name="name" required className="field !min-h-11" />
            </div>
            <div>
              <label className="lbl !mb-1.5">{m.common.phone}</label>
              <input name="phone" inputMode="tel" className="field !min-h-11" />
            </div>
            <button type="submit" className="btn-ghost !min-h-12 w-full">
              {m.customers.addCustomer}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
