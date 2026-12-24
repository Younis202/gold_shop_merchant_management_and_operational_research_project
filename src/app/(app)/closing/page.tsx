import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { recordExpenseAction, reverseInvoiceAction, unlockDayAction } from "@/lib/infra/actions";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, isExpenseCategory } from "@/lib/domain/closing";
import { ClosingClient, ClosingSideTabs } from "./closing-client";
import { RequestApprovalButton } from "@/components/approvals";
import { ApprovalsPanel, pendingApprovalEntityIds } from "@/components/approvals-panel";
import { cairoDayKey, getSettings, todayInvoices } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import {
  formatDate,
  formatMoneyPiasters,
  formatNumber,
  formatTime,
  formatWeightMg,
  normalizeDigits,
  type DigitStyle,
} from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* التقفيل — شاشة ثابتة بلا سكرول صفحة:
   الدرج (عدّ أعمى ثم مقارنة واعتماد) في لوحة رئيسية،
   وجنبها فواتير النهاردة والتقفيلات والحركات تبويبات بجداول بتسكرول جواها،
   ومصروفات النهاردة لوحة مضغوطة تحتها. المتوقع ما بيظهرش قبل الكشف. */

const NUM = "[٠-٩0-9][٠-٩0-9٬,]*";
const toInt = (s: string) => parseInt(normalizeDigits(s.replace(/[٬,]/g, "")), 10);

/** عرض مختصر لملخص الحركة: بلا اسم الفاعل، والمليجرام/القرش بوحدات المحل. النص الأصلي في title. */
function shortSummary(summary: string, actorName: string | null, digits: DigitStyle): string {
  let s = summary.trim();
  if (actorName && s.startsWith(`${actorName} `)) s = s.slice(actorName.length + 1);
  const grams = (n: string) => `${formatWeightMg(toInt(n), { digits })} ${m.common.gram}`;
  s = s.replace(
    new RegExp(`جرامات خارجة (${NUM}) وداخلة (${NUM}) مليجرام`, "g"),
    (_, a: string, b: string) => `${m.common.out} ${grams(a)} · ${m.common.in} ${grams(b)}`,
  );
  s = s.replace(new RegExp(`(?:وزنها الصافي|وزنها|جرامات) (${NUM}) مليجرام`, "g"), (_, a: string) => grams(a));
  s = s.replace(new RegExp(`(${NUM}) مليجرام`, "g"), (_, a: string) => grams(a));
  s = s.replace(
    new RegExp(`(${NUM}) قرش`, "g"),
    (_, a: string) => `${formatMoneyPiasters(toInt(a), { digits })} ${m.common.egp}`,
  );
  s = s
    .replace(/^نشر لوحة أسعار نسخة /, "لوحة أسعار ")
    .replace(/ للجرام$/, "")
    .replace(/^عمل جرد: اتعدّ /, "جرد ")
    .replace(/ قطعة، الناقص /, " · ناقص ")
    .replace(/ قطعة$/, "")
    .replace(/^سجّل حركة مع /, "حركة ")
    .replace(/بفاتورة عكسية /, "· عكسية ");
  if (s.length > 72) {
    const cut = s.slice(0, 72);
    s = `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).trimEnd()}…`;
  }
  return s;
}

const panel = "rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const tblCls =
  "tbl [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:!whitespace-nowrap [&_th]:!border-b-0 [&_th]:!bg-white [&_th]:!px-2 [&_th]:!py-2 [&_th]:!font-semibold [&_th]:!text-ink2 [&_td]:!border-b-0 [&_td]:!px-2 [&_td]:!py-2";

export default async function ClosingPage({
  searchParams,
}: {
  searchParams: Promise<{
    expense?: string;
    expenseError?: string;
    closeError?: string;
    unlockError?: string;
    unlocked?: string;
    closed?: string;
  }>;
}) {
  const user = await requireUser(["OWNER", "CASHIER"]);
  const sp = await searchParams;
  const dayKey = cairoDayKey();
  const [settings, invoices, closings, expenses, audit, pendingReversalApprovals] = await Promise.all([
    getSettings(),
    todayInvoices(),
    db.dailyClosing.findMany({ where: { tenantId: TENANT_ID }, include: { actor: true }, orderBy: { dayKey: "desc" }, take: 10 }),
    db.expense.findMany({
      where: { tenantId: TENANT_ID, dayKey },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.auditEvent.findMany({
      where: { tenantId: TENANT_ID },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    pendingApprovalEntityIds("INVOICE_REVERSAL"),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const gramsOut = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "OUT").reduce((s, l) => s + l.netMg, 0);
  const gramsIn = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "IN").reduce((s, l) => s + l.netMg, 0);
  const todayClosing = closings.find((c) => c.dayKey === dayKey);
  const dayLocked = todayClosing?.status === "LOCKED";
  const expensesTotal = expenses.reduce((sum, e) => sum + e.amountPiasters, 0);
  const bannerError = sp.expenseError ?? sp.closeError ?? sp.unlockError;
  const bannerOk = sp.closed
    ? m.closing.closedDone
    : sp.unlocked
      ? m.closing.unlockDone
      : sp.expense
        ? m.closing.expenseRecorded
        : null;

  const invoicesTable = (
    <div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 px-4 pb-1 pt-3 text-[15px] font-semibold text-ink2">
        <span>
          إجمالي {m.common.out}{" "}
          <span className="font-bold text-ink">
            <Weight mg={gramsOut} digits={digits} />
          </span>
        </span>
        <span>
          إجمالي {m.common.in}{" "}
          <span className="font-bold text-ink">
            <Weight mg={gramsIn} digits={digits} />
          </span>
        </span>
      </p>
      {invoices.length === 0 ? (
        <p className="px-4 py-10 text-center text-[16px] font-medium text-ink2">{m.common.empty}</p>
      ) : (
        <table className={tblCls}>
          <thead>
            <tr>
              <th>{m.common.invoice}</th>
              <th>{m.common.customer}</th>
              <th className="num-cell">{m.common.out} ({m.common.gram})</th>
              <th className="num-cell">{m.common.in} ({m.common.gram})</th>
              <th className="num-cell">{m.pos.netDue} ({m.common.egp})</th>
              <th aria-label={m.common.actions} />
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => {
              const outMg = inv.lines.filter((l) => l.direction === "OUT").reduce((s, l) => s + l.netMg, 0);
              const inMg = inv.lines.filter((l) => l.direction === "IN").reduce((s, l) => s + l.netMg, 0);
              const typeLabel =
                inv.type === "SALE"
                  ? m.pos.sale
                  : inv.type === "EXCHANGE"
                    ? m.pos.exchange
                    : inv.type === "SCRAP_BUY"
                      ? m.pos.scrapBuy
                      : inv.type === "REVERSAL"
                        ? m.closing.reversed
                        : m.closing.type;
              const reversed = inv.type === "REVERSAL";
              return (
                <tr key={inv.id} className={reversed ? "opacity-55" : undefined}>
                  <td className="!min-w-0 whitespace-nowrap">
                    <span className="font-bold">
                      <Num>{formatNumber(inv.number, { digits })}</Num>
                    </span>
                    <span className={`ms-2 text-[14px] font-semibold ${reversed ? "text-warn" : "text-ink2"}`}>
                      {typeLabel}
                    </span>
                  </td>
                  <td className="min-w-0" title={inv.actor.name}>
                    <span className="block max-w-[150px] truncate font-semibold">{inv.customer?.name ?? m.common.walkIn}</span>
                  </td>
                  <td className="num-cell whitespace-nowrap">
                    {outMg > 0 ? <Weight mg={outMg} digits={digits} unit={false} /> : <span className="text-ink3">—</span>}
                  </td>
                  <td className="num-cell whitespace-nowrap">
                    {inMg > 0 ? <Weight mg={inMg} digits={digits} unit={false} /> : <span className="text-ink3">—</span>}
                  </td>
                  <td className="num-cell whitespace-nowrap font-bold">
                    <Money piasters={inv.netDuePiasters} digits={digits} unit={false} fixed />
                  </td>
                  <td className="whitespace-nowrap text-end">
                    {!reversed && inv.status === "POSTED" && !dayLocked ? (
                      user.role === "OWNER" ? (
                        <form action={reverseInvoiceAction.bind(null, inv.id)}>
                          <button
                            type="submit"
                            className="min-h-10 rounded-[10px] bg-[#f3f3f1] px-3.5 text-[15px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#fdecea] hover:text-warn"
                          >
                            {m.closing.reverse}
                          </button>
                        </form>
                      ) : (
                        <RequestApprovalButton
                          kind="INVOICE_REVERSAL"
                          entityId={inv.id}
                          label={m.approvals.requestReversal}
                          alreadyPending={pendingReversalApprovals.has(inv.id)}
                        />
                      )
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );

  const closingsTable =
    closings.length === 0 ? (
      <p className="px-4 py-10 text-center text-[16px] font-medium text-ink2">{m.common.empty}</p>
    ) : (
      <table className={tblCls}>
        <thead>
          <tr>
            <th>{m.common.date}</th>
            <th className="num-cell">المتوقع ({m.common.egp})</th>
            <th className="num-cell">{m.closing.countedCash} ({m.common.egp})</th>
            <th className="num-cell">{m.closing.variance} ({m.common.egp})</th>
            <th>{m.common.status}</th>
          </tr>
        </thead>
        <tbody>
          {closings.map((c) => {
            const ok = c.variancePiasters === 0;
            return (
              <tr
                key={c.id}
                title={`${c.actor.name} · ${m.closing.movements} ${formatMoneyPiasters(c.movementsPiasters, { digits })} ${m.common.egp} · ${m.closing.expenses} ${formatMoneyPiasters(-c.expensesPiasters, { digits })} ${m.common.egp} · ${m.common.out} ${formatWeightMg(c.gramsOutMg, { digits })} ${m.common.gram} · ${m.common.in} ${formatWeightMg(c.gramsInMg, { digits })} ${m.common.gram}`}
              >
                <td className="!min-w-0">
                  <span className="whitespace-nowrap font-bold">
                    {formatDate(new Date(`${c.dayKey}T12:00:00Z`), { digits })}
                  </span>
                  {c.note ? (
                    <span className="block max-w-[230px] text-[14px] font-medium leading-relaxed text-ink2 [overflow-wrap:anywhere]">
                      {c.note}
                    </span>
                  ) : null}
                </td>
                <td className="num-cell whitespace-nowrap">
                  <Money piasters={c.expectedCashPiasters} digits={digits} unit={false} fixed />
                </td>
                <td className="num-cell whitespace-nowrap font-semibold">
                  <Money piasters={c.countedCashPiasters} digits={digits} unit={false} fixed />
                </td>
                <td className="num-cell whitespace-nowrap">
                  {ok ? (
                    <span className="font-bold text-primary-dark">مظبوط</span>
                  ) : (
                    <span className="font-bold text-warn">
                      <Money
                        piasters={c.variancePiasters}
                        digits={digits}
                        unit={false}
                        fixed
                        sign={c.variancePiasters > 0 ? "+" : "−"}
                      />
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap font-semibold text-ink2">
                  {c.status === "LOCKED" ? m.closing.lockedPill : m.closing.unlockedPill}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );

  const auditTable = (
    <div>
      {audit.length === 0 ? (
        <p className="px-4 py-10 text-center text-[16px] font-medium text-ink2">{m.common.empty}</p>
      ) : (
        <table className={`${tblCls} table-fixed`}>
          <colgroup><col /><col className="w-[128px]" /><col className="w-[96px]" /></colgroup>
          <thead>
            <tr>
              <th>{m.closing.auditTitle}</th>
              <th>{m.common.name}</th>
              <th>الوقت</th>
            </tr>
          </thead>
          <tbody>
            {audit.map((ev) => (
              <tr key={ev.id} title={ev.summary}>
                <td className="!min-w-0 text-[15px] font-medium leading-relaxed [overflow-wrap:anywhere]">
                  {shortSummary(ev.summary, ev.actor?.name ?? null, digits)}
                </td>
                <td className="whitespace-nowrap font-semibold"><span className="block max-w-[118px] truncate" title={ev.actor?.name ?? undefined}>{ev.actor?.name ?? "—"}</span></td>
                <td className="whitespace-nowrap text-[15px] font-medium text-ink2">
                  {cairoDayKey(ev.createdAt) === dayKey ? (
                    <Num>{formatTime(ev.createdAt, { digits })}</Num>
                  ) : (
                    <>
                      {formatDate(ev.createdAt, { digits })} · <Num>{formatTime(ev.createdAt, { digits })}</Num>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="max-h-[300px] shrink-0 overflow-y-auto empty:hidden" style={{ scrollSnapType: "none" }}>
        <ApprovalsPanel digits={digits} kind="INVOICE_REVERSAL" />
      </div>

      {bannerError ? (
        <p role="alert" className="shrink-0 rounded-[12px] bg-[#fdecea] px-5 py-3.5 text-[16px] font-bold text-warn">
          {bannerError}
        </p>
      ) : bannerOk ? (
        <p role="status" className="shrink-0 rounded-[12px] bg-white px-5 py-3.5 text-[16px] font-bold text-primary-dark shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          {bannerOk}
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] xl:overflow-visible">
        {/* الدرج + فتح اليوم لو مقفول */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[560px]">
          <ClosingClient
            digits={digits}
            alreadyClosed={
              todayClosing
                ? {
                    variancePiasters: todayClosing.variancePiasters,
                    note: todayClosing.note,
                    status: todayClosing.status,
                    countedCashPiasters: todayClosing.countedCashPiasters,
                    expectedCashPiasters: todayClosing.expectedCashPiasters,
                  }
                : null
            }
          />
          {dayLocked && user.role === "OWNER" ? (
            <section className={`${panel} shrink-0 px-6 py-5`} aria-label={m.closing.unlockDay}>
              <h2 className="text-[18px] font-bold leading-snug">{m.closing.unlockDay}</h2>
              <form action={unlockDayAction} className="mt-3 flex flex-wrap items-end gap-3">
                <label htmlFor="unlock-reason" className="min-w-[220px] flex-1">
                  <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.closing.unlockReason}</span>
                  <input
                    id="unlock-reason"
                    name="reason"
                    required
                    className="field !border-transparent"
                  />
                </label>
                <button
                  type="submit"
                  className="min-h-[52px] rounded-[12px] border border-warn bg-white px-6 text-[16px] font-bold text-warn transition-colors duration-150 hover:bg-[#fdecea]"
                >
                  {m.closing.unlockDay}
                </button>
              </form>
            </section>
          ) : null}
        </div>

        {/* فواتير / تقفيلات / حركات + مصروفات */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[640px]">
          <ClosingSideTabs
            tabs={[
              {
                id: "invoices",
                label: m.closing.invoicesToday,
                count: <Count value={invoices.length} digits={digits} />,
                content: invoicesTable,
              },
              {
                id: "closings",
                label: m.closing.pastClosings,
                count: <Count value={closings.length} digits={digits} />,
                content: closingsTable,
              },
              {
                id: "audit",
                label: m.closing.auditTitle,
                count: <Count value={audit.length} digits={digits} />,
                content: auditTable,
              },
            ]}
          />

          <section className={`${panel} flex h-[288px] shrink-0 flex-col`} aria-label={m.closing.expensesToday}>
            <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 pb-1 pt-4">
              <h2 className="text-[18px] font-bold leading-snug">{m.closing.expensesToday}</h2>
              <span className="ms-auto text-[15px] font-semibold text-ink2">
                {m.common.total}{" "}
                <span className={`text-[18px] font-bold ${expensesTotal > 0 ? "text-warn" : "text-ink"}`}>
                  <Money piasters={expensesTotal} digits={digits} />
                </span>
              </span>
            </header>

            {dayLocked ? (
              <p className="px-5 py-4 text-[15px] font-medium leading-relaxed text-ink2">{m.closing.dayLockedNote}</p>
            ) : (
              <form action={recordExpenseAction} className="shrink-0 px-5 pb-3 pt-3.5">
                <div className="flex flex-wrap gap-2.5">
                  <label className="min-w-[150px] flex-1">
                    <span className="sr-only">{m.closing.expenseCategory}</span>
                    <select name="category" required className="field !min-h-11 !border-transparent" defaultValue="">
                      <option value="" disabled>
                        {m.closing.expenseCategory}
                      </option>
                      {EXPENSE_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {EXPENSE_CATEGORY_LABELS[category]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="w-[130px]">
                    <span className="sr-only">{m.closing.expenseAmount}</span>
                    <input
                      name="amountEgp"
                      required
                      inputMode="decimal"
                      className="field !min-h-11 !border-transparent text-center text-[17px] font-bold"
                      placeholder={m.closing.expenseAmount}
                    />
                  </label>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  <label className="min-w-[180px] flex-1">
                    <span className="sr-only">{m.closing.expenseNote}</span>
                    <input name="note" className="field !min-h-11 !border-transparent" placeholder={m.closing.expenseNote} />
                  </label>
                  <button type="submit" className="btn-primary !min-h-11 px-6 text-[16px]">
                    {m.closing.recordExpense}
                  </button>
                </div>
              </form>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto" style={{ scrollSnapType: "none" }}>
              {expenses.length === 0 ? (
                <p className="px-5 py-6 text-center text-[15px] font-medium text-ink2">{m.closing.noExpenses}</p>
              ) : (
                <table className={tblCls}>
                  <tbody>
                    {expenses.map((expense) => {
                      const category = isExpenseCategory(expense.category) ? expense.category : "OTHER";
                      return (
                        <tr key={expense.id} title={expense.actor.name}>
                          <td className="!min-w-0">
                            <span className="font-semibold">{EXPENSE_CATEGORY_LABELS[category]}</span>
                            <span className="ms-2 text-[14px] font-medium text-ink2">
                              <Num>{formatTime(expense.createdAt, { digits })}</Num>
                            </span>
                            {expense.note ? (
                              <span className="block text-[14px] leading-relaxed text-ink2 [overflow-wrap:anywhere]">
                                {expense.note}
                              </span>
                            ) : null}
                          </td>
                          <td className="num-cell whitespace-nowrap font-bold text-warn">
                            <Money piasters={expense.amountPiasters} digits={digits} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
