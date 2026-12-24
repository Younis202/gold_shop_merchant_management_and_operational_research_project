import { ChevronDown, Plus } from "lucide-react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addCounterpartyAction, counterpartyMovementAction } from "@/lib/infra/actions";
import { counterpartyBalances, getSettings } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import { formatDate, formatNumber, formatPercentBps, formatWeightMg, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/** لوح ملخص أبيض سادة: عنوان رمادي صغير فوق وقيمة كبيرة تحت — من غير أيقونات ولا ألوان. */
function SummarySlab({
  label,
  note,
  valueClassName = "",
  children,
}: {
  label: string;
  note?: React.ReactNode;
  valueClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="kpi-slab min-w-0 rounded-[18px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <h2 className="text-[15px] font-medium text-[#737373]">{label}</h2>
      <p className={`mt-1.5 text-[26px] font-bold leading-tight text-[#111] ${valueClassName}`}>{children}</p>
      <p className="mt-1 min-h-[18px] text-[13px] text-[#737373]">{note}</p>
    </section>
  );
}

function ModuleHead({ title, sub, count, digits }: { title: string; sub?: string; count?: number; digits: DigitStyle }) {
  return (
    <div className="mb-3 flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-[19px] font-bold text-[#111]">{title}</h2>
      {sub ? <span className="text-[14px] text-[#737373]">{sub}</span> : null}
      {count !== undefined ? (
        <span className="ms-auto text-[14px] text-[#737373]">
          <Count value={count} digits={digits} />
        </span>
      ) : null}
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label className="mb-1 block text-[13px] font-semibold text-[#3f3f3f]">{label}</label>
      {children}
    </div>
  );
}

/**
 * الورش — سؤال الصفحة: جراماتنا عند مين، وعلينا لمين؟
 * جدول أرصدة رئيسي + كشف حركات تحته (كل واحد بيتمرر جواه)،
 * وعمود حركة على جنب زر الحفظ فيه ظاهر دايمًا. الاتجاه بالكلمة
 * (لينا عنده / علينا ليه) مش بلون مزاجي، والأحمر للفاقد الزايد بس.
 */
export default async function WorkshopsPage() {
  await requireUser(["OWNER"]);
  const [settings, balances, movements, wastageRows] = await Promise.all([
    getSettings(),
    counterpartyBalances(),
    db.counterpartyMovement.findMany({
      where: { tenantId: TENANT_ID },
      include: { counterparty: true, actor: true },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    // فاقد كل ورشة على كل تاريخها، مش آخر ١٥ حركة بس
    db.counterpartyMovement.groupBy({
      by: ["counterpartyId"],
      where: { tenantId: TENANT_ID, type: "RETURN" },
      _sum: { gramsMg: true, wastageMg: true },
    }),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";

  // الاتجاهين منفصلين دايمًا: علينا جرامات ≠ لينا جرامات بره، ومبيتخصموش من بعض
  // الإجماليات بمكافئ عيار ٢١ دايمًا — جمع وحدات تسوية مختلفة (صافي/مكافئ) رقم بلا معنى
  const totalOwedMg = balances.reduce((sum, b) => sum + Math.max(0, b.equiv21BalanceMg), 0);
  const totalOwedToUsMg = balances.reduce((sum, b) => sum + Math.max(0, -b.equiv21BalanceMg), 0);
  const moneyOwedPiasters = balances.reduce((sum, b) => sum + Math.max(0, b.moneyBalancePiasters), 0);
  // الفاقد = المفروض يرجع − اللي رجع، والمفروض = اللي رجع + الفاقد (متسجلين)
  const wastageOf = (id: string) => {
    const row = wastageRows.find((r) => r.counterpartyId === id);
    const wastageMg = Math.max(0, row?._sum.wastageMg ?? 0);
    const expectedMg = Math.max(0, row?._sum.gramsMg ?? 0) + wastageMg;
    return { wastageMg, expectedMg, bps: expectedMg > 0 ? Math.round((wastageMg * 10_000) / expectedMg) : 0 };
  };
  const totalWastageMg = wastageRows.reduce((sum, r) => sum + Math.max(0, r._sum.wastageMg ?? 0), 0);
  const totalExpectedMg = wastageRows.reduce(
    (sum, r) => sum + Math.max(0, r._sum.gramsMg ?? 0) + Math.max(0, r._sum.wastageMg ?? 0),
    0,
  );
  const totalWastageBps = totalExpectedMg > 0 ? Math.round((totalWastageMg * 10_000) / totalExpectedMg) : 0;

  // الأكبر مطلقًا الأول
  const ledger = [...balances].sort((a, b) => Math.abs(b.equiv21BalanceMg) - Math.abs(a.equiv21BalanceMg));
  const now = new Date();
  const daysSince = (d: Date | null) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000)) : null);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[26px] font-bold leading-tight text-[#111]">{m.workshops.title}</h1>
      </header>

      {/* ملخص: أربعة ألواح بيضا سادة، والفاقد لوح لوحده غير لينا بره */}
      <div className="grid shrink-0 grid-cols-2 gap-4 xl:grid-cols-4">
        <SummarySlab label={`${m.workshops.owedToUsGramsNote} · ${m.common.equiv21}`}>
          <Weight mg={totalOwedToUsMg} digits={digits} />
        </SummarySlab>
        <SummarySlab label={`${m.workshops.totalOwed} · ${m.common.equiv21}`}>
          <Weight mg={totalOwedMg} digits={digits} />
        </SummarySlab>
        <SummarySlab label={`${m.workshops.moneyBalance} · ${m.workshops.totalOwed}`}>
          <Money piasters={moneyOwedPiasters} digits={digits} />
        </SummarySlab>
        <SummarySlab
          label={m.workshops.wastage}
          valueClassName={totalWastageMg > 0 ? "!text-[#b42318]" : ""}
          note={
            totalWastageMg > 0 ? (
              <>
                النسبة <Num>{formatPercentBps(totalWastageBps, { digits })}</Num>
              </>
            ) : undefined
          }
        >
          <Weight mg={totalWastageMg} digits={digits} />
        </SummarySlab>
      </div>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.8fr)]">
        {/* ── الأرصدة وكشف الحركات ── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3.5">
          <section className="module flex min-h-0 flex-[1.5] flex-col !px-6 !py-5">
            <ModuleHead title={m.common.balance} count={balances.length} digits={digits} />
            {ledger.length === 0 ? (
              <p className="py-2 text-[15px] text-[#737373]">{m.common.empty}</p>
            ) : (
              <div className="tbl-scroll min-h-0 flex-1 overflow-auto">
                <table className="tbl tbl-fixed [&_td]:!px-3 [&_th]:sticky [&_th]:top-0 [&_th]:!px-3">
                  <colgroup><col style={{width:"23%"}} /><col style={{width:"7%"}} /><col style={{width:"18%"}} /><col style={{width:"14%"}} /><col style={{width:"22%"}} /><col style={{width:"16%"}} /></colgroup>
                  <thead>
                    <tr>
                      <th>{m.common.name}</th>
                      <th>{m.inventory.category}</th>
                      <th className="num-cell">رصيد الدهب</th>
                      <th className="num-cell">{m.workshops.moneyBalance}</th>
                      <th className="num-cell">{m.workshops.wastage}</th>
                      <th>{m.common.lastUpdate}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((b) => {
                      const goldOutside = b.gramBalanceMg < 0;
                      const w = wastageOf(b.id);
                      const excessMg = Math.max(
                        0,
                        w.wastageMg - Math.round((w.expectedMg * b.wastageToleranceBps) / 10_000),
                      );
                      const over = w.wastageMg > 0 && w.bps > b.wastageToleranceBps;
                      const days = daysSince(b.lastMovementAt);
                      return (
                        <tr key={b.id}>
                          <td>
                            <span className="cell-name-text text-[16px] font-bold" title={b.name}>{b.name}</span>
                            {b.byKarat.length > 1 || (b.byKarat.length === 1 && b.byKarat[0].karat !== 21) ? (
                              <span className="mt-0.5 block text-[13px] leading-relaxed text-[#737373]">
                                {b.byKarat.map((r) => (
                                  <span key={r.karat} className="block whitespace-nowrap">
                                    {m.common.karat} {formatNumber(r.karat, { digits })}: {r.netMg < 0 ? "−" : ""}
                                    {formatWeightMg(Math.abs(r.netMg), { digits })} {m.common.gram}
                                  </span>
                                ))}
                              </span>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap text-[#3f3f3f]">
                            {m.workshops.type[b.type as keyof typeof m.workshops.type]}
                          </td>
                          <td className="num-cell">
                            <span className="whitespace-nowrap text-[17px] font-bold">
                              <Weight mg={Math.abs(b.gramBalanceMg)} digits={digits} />
                            </span>
                            <span className="block whitespace-nowrap text-[13px] font-medium text-[#737373]">
                              {b.gramBalanceMg === 0 ? "متسوية" : goldOutside ? m.common.owedToUs : m.common.owedByUs}
                              {" · "}
                              {b.settlementUnit === "FINE" ? m.common.fineGrams : m.common.equiv21}
                            </span>
                          </td>
                          <td className="num-cell">
                            <span className="whitespace-nowrap text-[17px] font-bold">
                              <Money piasters={Math.abs(b.moneyBalancePiasters)} digits={digits} />
                            </span>
                            <span className="block whitespace-nowrap text-[13px] font-medium text-[#737373]">
                              {b.moneyBalancePiasters === 0
                                ? "متسوية"
                                : b.moneyBalancePiasters > 0
                                  ? m.common.owedByUs
                                  : m.common.owedToUs}
                            </span>
                          </td>
                          <td className="num-cell">
                            {w.wastageMg > 0 ? (
                              <>
                                <span className={`whitespace-nowrap text-[17px] font-bold ${over ? "text-[#b42318]" : ""}`}>
                                  <Weight mg={w.wastageMg} digits={digits} />
                                </span>
                                <span className={`block whitespace-nowrap text-[13px] font-medium ${over ? "text-[#b42318]" : "text-[#737373]"}`}>
                                  <Num>{formatPercentBps(w.bps, { digits })}</Num>
                                  {" · "}
                                  {m.workshops.tolerance.replace(" ٪", "")}{" "}
                                  <Num>{formatPercentBps(b.wastageToleranceBps, { digits })}</Num>
                                </span>
                                {over ? (
                                  <span className="block whitespace-nowrap text-[13px] font-semibold text-[#b42318]">
                                    {m.workshops.overTolerance} · {m.workshops.excessOverTolerance}{" "}
                                    <Weight mg={excessMg} digits={digits} />
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-[#737373]">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            {b.lastMovementAt ? (
                              <>
                                <span className="text-[15px]">{formatDate(b.lastMovementAt, { digits })}</span>
                                <span className="block text-[13px] text-[#737373]">
                                  {days === 0 ? (
                                    m.common.today
                                  ) : (
                                    <>
                                      من <Count value={days ?? 0} digits={digits} /> {m.dashboard.daysInShop} بلا تسوية
                                    </>
                                  )}
                                </span>
                              </>
                            ) : (
                              <span className="text-[#737373]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {totalWastageMg > 0 ? (
              <details className="group mt-3 shrink-0 border-t border-[#f0f0f0] pt-2.5">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-[14px] font-medium text-[#737373] [&::-webkit-details-marker]:hidden">
                  {m.common.formula}
                  <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-1 pt-1.5 text-[14px] leading-relaxed text-[#3f3f3f]">
                  <p>{m.workshops.wastageFormula}</p>
                  <p>{m.workshops.wastagePctFormula}</p>
                </div>
              </details>
            ) : null}
          </section>

          <section className="module flex min-h-0 flex-1 flex-col !px-6 !py-5">
            <ModuleHead title={m.workshops.history} sub={m.workshops.historyNote} count={movements.length} digits={digits} />
            {movements.length === 0 ? (
              <p className="py-2 text-[15px] text-[#737373]">{m.common.empty}</p>
            ) : (
              <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
                <table className="tbl tbl-fixed [&_td]:!px-3 [&_th]:sticky [&_th]:top-0 [&_th]:!px-3">
                  <colgroup><col style={{width:"15%"}} /><col style={{width:"18%"}} /><col style={{width:"17%"}} /><col style={{width:"14%"}} /><col style={{width:"14%"}} /><col style={{width:"22%"}} /></colgroup>
                  <thead>
                    <tr>
                      <th>{m.common.date}</th>
                      <th>{m.common.name}</th>
                      <th>{m.workshops.movement}</th>
                      <th className="num-cell">{m.workshops.grams}</th>
                      <th className="num-cell">{m.common.making}</th>
                      <th className="num-cell">{m.workshops.wastage}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((mv) => (
                      <tr key={mv.id}>
                        <td className="whitespace-nowrap text-[#3f3f3f]">{formatDate(mv.createdAt, { digits })}</td>
                        <td className="font-semibold"><span className="cell-name-text" title={mv.counterparty.name}>{mv.counterparty.name}</span></td>
                        <td className="whitespace-nowrap">
                          {m.workshops.movementType[mv.type as keyof typeof m.workshops.movementType] ?? m.workshops.movement}
                          <span className="block text-[13px] text-[#737373]">
                            {m.common.karat} <Count value={mv.karat} digits={digits} />
                          </span>
                        </td>
                        <td className="num-cell whitespace-nowrap text-[17px] font-bold">
                          <span className="num-digits">{mv.gramsMg >= 0 ? "+" : "−"}</span>
                          <Weight mg={Math.abs(mv.gramsMg)} digits={digits} />
                        </td>
                        <td className="num-cell whitespace-nowrap">
                          {mv.makingPiasters !== 0 ? (
                            <Money piasters={mv.makingPiasters} digits={digits} />
                          ) : (
                            <span className="text-[#737373]">—</span>
                          )}
                        </td>
                        <td className="num-cell">
                          {mv.wastageMg > 0 ? (
                            <>
                              <span className="whitespace-nowrap font-bold text-[#b42318]">
                                <Weight mg={mv.wastageMg} digits={digits} />
                              </span>
                              <span className="block whitespace-nowrap text-[13px] text-[#737373]">
                                <Num>
                                  {formatPercentBps(
                                    Math.round((mv.wastageMg * 10_000) / (Math.abs(mv.gramsMg) + mv.wastageMg)),
                                    { digits },
                                  )}
                                </Num>
                                {" · "}
                                {m.workshops.expectedShort} <Weight mg={Math.abs(mv.gramsMg) + mv.wastageMg} digits={digits} />
                                {" · "}
                                {m.workshops.returned} <Weight mg={Math.abs(mv.gramsMg)} digits={digits} />
                              </span>
                            </>
                          ) : (
                            <span className="text-[#737373]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* ── عمود الحركة: النموذج منظم وزر الحفظ ظاهر، وإضافة ورشة مطوية تحته ── */}
        <div className="scroll-afford flex min-h-0 min-w-0 flex-col gap-3.5 overflow-y-auto">
          <section className="module shrink-0 !px-6 !py-5">
            <ModuleHead title={m.workshops.movement} sub={m.workshops.movementNote} digits={digits} />
            <form action={counterpartyMovementAction} className="grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label="الورشة أو المورد" className="col-span-2">
                <select name="counterpartyId" required className="field !min-h-10">
                  {balances.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={m.inventory.category}>
                <select name="type" className="field !min-h-10">
                  {Object.entries(m.workshops.movementType).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={m.common.karat}>
                <select name="karat" className="field !min-h-10" defaultValue="21">
                  {[24, 21, 18, 14].map((k) => (
                    <option key={k} value={k}>
                      {formatNumber(k, { digits })}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={m.workshops.grams}>
                <input name="grams" inputMode="decimal" className="field !min-h-10" />
              </Field>
              <Field label={m.workshops.expectedReturn}>
                <input name="expectedGrams" inputMode="decimal" className="field !min-h-10" />
              </Field>
              <Field label={m.workshops.makingOwed}>
                <input name="makingEgp" inputMode="decimal" className="field !min-h-10" />
              </Field>
              <Field label={m.common.notes}>
                <input name="note" className="field !min-h-10" />
              </Field>
              <button type="submit" className="btn-primary col-span-2 w-full !min-h-12">
                {m.common.save}
              </button>
            </form>
          </section>

          <details className="module group shrink-0 !px-6 !py-5">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-[17px] font-bold text-[#111] [&::-webkit-details-marker]:hidden">
              <Plus size={20} aria-hidden className="text-[#737373]" />
              {m.workshops.addCounterparty}
              <ChevronDown size={18} aria-hidden className="ms-auto text-[#737373] transition-transform group-open:rotate-180" />
            </summary>
            <form action={addCounterpartyAction} className="mt-5 grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label={m.common.name} className="col-span-2">
                <input name="name" required className="field !min-h-10" />
              </Field>
              <Field label={m.inventory.category}>
                <select name="type" className="field !min-h-10">
                  {Object.entries(m.workshops.type).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={m.workshops.tolerance}>
                <input name="tolerancePct" inputMode="decimal" className="field !min-h-10" />
              </Field>
              <Field label={m.common.phone} className="col-span-2">
                <input name="phone" inputMode="tel" className="field !min-h-10" />
              </Field>
              <button type="submit" className="btn-primary col-span-2 w-full !min-h-12">
                {m.workshops.addCounterparty}
              </button>
            </form>
          </details>
        </div>
      </div>
    </div>
  );
}
