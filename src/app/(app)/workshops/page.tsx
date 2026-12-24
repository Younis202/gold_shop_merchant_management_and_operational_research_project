import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addCounterpartyAction, counterpartyMovementAction } from "@/lib/infra/actions";
import { counterpartyBalances, getSettings } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import { formatDate, formatNumber, formatPercentBps, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* وحدات مصممة للصفحة: شريط ملخص واحد، أرصدة كجدول رئيسي، حركات
   الطرف المختار تحته، ولوحة على جنب: تفاصيله (اتجاه الرصيد، عياراته،
   مقياس الفاقد مقابل المسموح، تسوية سريعة) أو نموذج حركة مهيّأ له.
   الفاقد شريط ونسبة، مش ثلاث أسطر حمرا مقصوصة. */

function BandCell({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 px-6 py-3.5">
      <span className="text-[14px] font-medium leading-none text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{children}</span>
      {note ? <span className="truncate text-[13.5px] leading-none text-ink3">{note}</span> : null}
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label className="lbl !mb-1.5">{label}</label>
      {children}
    </div>
  );
}

/** مقياس فاقد: الشريط لحد ضعف المسموح، والعلامة عند حد المسموح. */
function WastageGauge({ bps, toleranceBps, digits, tall = false }: { bps: number; toleranceBps: number; digits: DigitStyle; tall?: boolean }) {
  const scale = Math.max(toleranceBps * 2, bps, 1);
  const over = bps > toleranceBps;
  return (
    <span className="block">
      <span aria-hidden className={`relative block overflow-hidden rounded-full bg-[#ececea] ${tall ? "h-2.5" : "h-[7px] w-24"}`}>
        <span
          className={`block h-full rounded-full ${over ? "bg-warn" : "bg-primary"}`}
          style={{ width: `${Math.min(100, (bps / scale) * 100)}%` }}
        />
        <span className="absolute inset-y-0 w-[2px] bg-[#111]" style={{ insetInlineStart: `${Math.min(100, (toleranceBps / scale) * 100)}%` }} />
      </span>
      {tall ? (
        <span className="mt-1.5 flex justify-between text-[13px] text-ink3">
          <span>
            الفاقد <span className={`font-bold ${over ? "text-warn" : "text-ink2"}`}><Num>{formatPercentBps(bps, { digits })}</Num></span>
          </span>
          <span>
            {m.workshops.tolerance.replace(" ٪", "")} <span className="font-bold text-ink2"><Num>{formatPercentBps(toleranceBps, { digits })}</Num></span>
          </span>
        </span>
      ) : null}
    </span>
  );
}

export default async function WorkshopsPage({
  searchParams,
}: {
  searchParams: Promise<{ cp?: string; side?: string; mv?: string; all?: string }>;
}) {
  await requireUser(["OWNER"]);
  const sp = await searchParams;
  const [settings, balances, movements, wastageRows] = await Promise.all([
    getSettings(),
    counterpartyBalances(),
    db.counterpartyMovement.findMany({
      where: { tenantId: TENANT_ID },
      include: { counterparty: true, actor: true },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.counterpartyMovement.groupBy({
      by: ["counterpartyId"],
      where: { tenantId: TENANT_ID, type: "RETURN" },
      _sum: { gramsMg: true, wastageMg: true },
    }),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const totalOwedMg = balances.reduce((sum, b) => sum + Math.max(0, b.equiv21BalanceMg), 0);
  const totalOwedToUsMg = balances.reduce((sum, b) => sum + Math.max(0, -b.equiv21BalanceMg), 0);
  const moneyOwedPiasters = balances.reduce((sum, b) => sum + Math.max(0, b.moneyBalancePiasters), 0);
  const wastageOf = (id: string) => {
    const row = wastageRows.find((r) => r.counterpartyId === id);
    const wastageMg = Math.max(0, row?._sum.wastageMg ?? 0);
    const returnedMg = Math.max(0, row?._sum.gramsMg ?? 0);
    const expectedMg = returnedMg + wastageMg;
    return { wastageMg, returnedMg, expectedMg, bps: expectedMg > 0 ? Math.round((wastageMg * 10_000) / expectedMg) : 0 };
  };
  const totalWastageMg = wastageRows.reduce((sum, r) => sum + Math.max(0, r._sum.wastageMg ?? 0), 0);
  const totalExpectedMg = wastageRows.reduce(
    (sum, r) => sum + Math.max(0, r._sum.gramsMg ?? 0) + Math.max(0, r._sum.wastageMg ?? 0),
    0,
  );
  const totalWastageBps = totalExpectedMg > 0 ? Math.round((totalWastageMg * 10_000) / totalExpectedMg) : 0;

  const ledger = [...balances].sort((a, b) => Math.abs(b.equiv21BalanceMg) - Math.abs(a.equiv21BalanceMg));
  const overTolerance = ledger.filter((b) => {
    const w = wastageOf(b.id);
    return w.wastageMg > 0 && w.bps > b.wastageToleranceBps;
  });
  const now = new Date();
  const daysSince = (d: Date | null) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000)) : null);
  const side = ["detail", "move", "add"].includes(sp.side ?? "") ? (sp.side as string) : "detail";
  const showAll = sp.all === "1";
  const mvType = Object.keys(m.workshops.movementType).includes(sp.mv ?? "") ? (sp.mv as string) : "ISSUE";
  const selected = balances.find((b) => b.id === sp.cp) ?? overTolerance[0] ?? ledger.find((b) => b.gramBalanceMg < 0) ?? ledger[0] ?? null;
  const selW = selected ? wastageOf(selected.id) : null;
  const selExcessMg = selected && selW ? Math.max(0, selW.wastageMg - Math.round((selW.expectedMg * selected.wastageToleranceBps) / 10_000)) : 0;
  const shownMovements = showAll || !selected ? movements : movements.filter((mv) => mv.counterpartyId === selected.id);
  const link = (patch: Record<string, string>) => {
    const params = new URLSearchParams({
      side,
      ...(selected ? { cp: selected.id } : {}),
      ...(showAll ? { all: "1" } : {}),
      ...patch,
    });
    if (params.get("all") === "0") params.delete("all");
    return `/workshops?${params.toString()}`;
  };
  const phoneAr = (phone: string) => phone.split("").map((d) => (/\d/.test(d) ? formatNumber(Number(d), { digits }) : d)).join("");

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3.5">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{m.workshops.title}</h1>
        <Link href={link({ side: "move" })} className="btn-primary ms-auto !min-h-11">
          {m.workshops.movement} جديدة
        </Link>
      </header>

      {/* ── شريط واحد: لينا بره · علينا · مصنعية · فاقد ── */}
      <section className="grid shrink-0 grid-cols-2 overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:grid-cols-4 [&>*+*]:border-s [&>*+*]:border-line">
        <BandCell
          label={`${m.workshops.owedToUsGramsNote} · ${m.common.equiv21}`}
          note={
            <>
              عند <Count value={balances.filter((b) => b.equiv21BalanceMg < 0).length} digits={digits} /> طرف
            </>
          }
        >
          <Weight mg={totalOwedToUsMg} digits={digits} />
        </BandCell>
        <BandCell
          label={`${m.workshops.totalOwed} · ${m.common.equiv21}`}
          note={
            <>
              لـ<Count value={balances.filter((b) => b.equiv21BalanceMg > 0).length} digits={digits} /> طرف
            </>
          }
        >
          <Weight mg={totalOwedMg} digits={digits} />
        </BandCell>
        <BandCell label={`${m.workshops.moneyBalance} · ${m.workshops.totalOwed}`} note="مصنعية لسه ما اتدفعتش">
          <Money piasters={moneyOwedPiasters} digits={digits} />
        </BandCell>
        <BandCell
          label={m.workshops.wastage}
          note={
            totalWastageMg > 0 ? (
              overTolerance.length > 0 ? (
                <span className="font-semibold text-warn">
{m.workshops.overTolerance}: {overTolerance.map((b) => b.name).join(" · ")}
                </span>
              ) : (
                <>
                  النسبة <Num>{formatPercentBps(totalWastageBps, { digits })}</Num> · جوه المسموح
                </>
              )
            ) : (
              "مفيش فاقد مسجل"
            )
          }
        >
          <span className={overTolerance.length > 0 ? "text-warn" : undefined}>
            <Weight mg={totalWastageMg} digits={digits} />
          </span>
        </BandCell>
      </section>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_364px]">
        <div className="flex min-h-0 flex-col gap-3.5">
          {/* ── الأرصدة: الصف بيختار الطرف ── */}
          <section className="module flex min-h-0 flex-[0.85] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-1.5 pt-3.5">
              <h2 className="text-[20px] font-bold leading-none">{m.common.balance}</h2>
              <span className="text-[14.5px] text-ink3"><Count value={balances.length} digits={digits} /></span>
            </div>
            <div className="tbl-scroll min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[720px] [&_td]:!px-3 [&_td]:!py-2 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-4 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-4">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.name}</th>
                    <th className="num-cell">رصيد الدهب</th>
                    <th className="num-cell">{m.workshops.moneyBalance}</th>
                    <th>{m.workshops.wastage}</th>
                    <th>{m.common.lastUpdate}</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((b) => {
                    const goldOutside = b.gramBalanceMg < 0;
                    const w = wastageOf(b.id);
                    const over = w.wastageMg > 0 && w.bps > b.wastageToleranceBps;
                    const days = daysSince(b.lastMovementAt);
                    const isSel = selected?.id === b.id;
                    return (
                      <tr key={b.id} className={isSel ? "!bg-[#eef6f1]" : undefined}>
                        <td className="min-w-0">
                          <Link href={link({ cp: b.id, side: "detail", all: "0" })} className="block" aria-current={isSel || undefined}>
                            <span className="block max-w-52 truncate text-[16.5px] font-bold leading-snug" title={b.name}>{b.name}</span>
                            <span className="mt-0.5 block whitespace-nowrap text-[13.5px] text-ink3">
                              {m.workshops.type[b.type as keyof typeof m.workshops.type]} · {b.settlementUnit === "FINE" ? m.common.fineGrams : m.common.equiv21}
                            </span>
                          </Link>
                        </td>
                        <td className="num-cell">
                          <span className="whitespace-nowrap text-[17px] font-bold">
                            <Weight mg={Math.abs(b.gramBalanceMg)} digits={digits} />
                          </span>
                          <span className={`block whitespace-nowrap text-[13px] font-semibold ${b.gramBalanceMg === 0 ? "text-ink3" : goldOutside ? "text-primary-dark" : "text-ink2"}`}>
                            {b.gramBalanceMg === 0 ? "متسوية" : goldOutside ? m.common.owedToUs : m.common.owedByUs}
                          </span>
                        </td>
                        <td className="num-cell">
                          <span className="whitespace-nowrap text-[17px] font-bold">
                            <Money piasters={Math.abs(b.moneyBalancePiasters)} digits={digits} />
                          </span>
                          <span className="block whitespace-nowrap text-[13px] font-semibold text-ink3">
                            {b.moneyBalancePiasters === 0 ? "متسوية" : b.moneyBalancePiasters > 0 ? m.common.owedByUs : m.common.owedToUs}
                          </span>
                        </td>
                        <td>
                          {w.wastageMg > 0 ? (
                            <span className="block">
                              <span className={`whitespace-nowrap font-bold ${over ? "text-warn" : ""}`}>
                                <Num>{formatPercentBps(w.bps, { digits })}</Num>
                                <span className="ms-1.5 text-[13.5px] font-semibold text-ink3">
                                  <Weight mg={w.wastageMg} digits={digits} />
                                </span>
                              </span>
                              <span className="mt-1.5 block">
                                <WastageGauge bps={w.bps} toleranceBps={b.wastageToleranceBps} digits={digits} />
                              </span>
                            </span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {b.lastMovementAt ? (
                            <>
                              <span className="text-ink2">
                                {days === 0 ? m.common.today : <>من <Count value={days ?? 0} digits={digits} /> {m.common.day}</>}
                              </span>
                              <span className="block text-[13px] text-ink3">{formatDate(b.lastMovementAt, { digits })}</span>
                            </>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="!py-10 text-center text-ink3">{m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── الحركات: بتاعة المختار، أو الكل ── */}
          <section className="module flex min-h-0 flex-[1.15] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-2 pt-4">
              <h2 className="text-[20px] font-bold leading-none">{m.workshops.history}</h2>
              <span className="truncate text-[14.5px] text-ink3">
                {showAll || !selected ? "كل الأطراف" : selected.name} · <Count value={shownMovements.length} digits={digits} />
              </span>
              <div className="ms-auto flex shrink-0 gap-1 rounded-xl bg-[#f3f3f1] p-1" role="group" aria-label={m.workshops.history}>
                <Link
                  href={link({ all: "0" })}
                  aria-pressed={!showAll}
                  className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[14.5px] leading-none transition ${!showAll ? "bg-[#111] font-bold text-white" : "font-medium text-ink2 hover:text-ink"}`}
                >
                  {selected ? "بتاعته بس" : m.common.all}
                </Link>
                <Link
                  href={link({ all: "1" })}
                  aria-pressed={showAll}
                  className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[14.5px] leading-none transition ${showAll ? "bg-[#111] font-bold text-white" : "font-medium text-ink2 hover:text-ink"}`}
                >
                  {m.common.all}
                </Link>
              </div>
            </div>
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
              <table className="tbl min-w-[680px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-5 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-5">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.date}</th>
                    <th>{m.workshops.movement}</th>
                    <th className="num-cell">{m.workshops.grams}</th>
                    <th className="num-cell">{m.common.making}</th>
                    <th className="num-cell">{m.workshops.wastage}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownMovements.map((mv) => (
                    <tr key={mv.id}>
                      <td className="whitespace-nowrap text-ink2">{formatDate(mv.createdAt, { digits })}</td>
                      <td className="min-w-0">
                        <span className="block whitespace-nowrap font-semibold leading-snug">
                          {m.workshops.movementType[mv.type as keyof typeof m.workshops.movementType] ?? m.workshops.movement}
                          <span className="text-[13.5px] font-medium text-ink3"> · {m.common.karat} <Count value={mv.karat} digits={digits} /></span>
                        </span>
                        <span className="mt-0.5 block max-w-56 truncate text-[13px] text-ink3" title={mv.note ?? undefined}>
                          {showAll ? `${mv.counterparty.name} · ` : ""}
                          {mv.actor.name}
                          {mv.note ? ` · ${mv.note}` : ""}
                        </span>
                      </td>
                      <td className="num-cell whitespace-nowrap text-[16.5px] font-bold">
                        {mv.gramsMg !== 0 ? (
                          <>
                            <span className="num-digits">{mv.gramsMg >= 0 ? "+" : "−"}</span>
                            <Weight mg={Math.abs(mv.gramsMg)} digits={digits} />
                          </>
                        ) : (
                          <span className="text-ink3">—</span>
                        )}
                      </td>
                      <td className="num-cell whitespace-nowrap">
                        {mv.makingPiasters !== 0 ? (
                          <>
                            <span className="num-digits">{mv.makingPiasters >= 0 ? "+" : "−"}</span>
                            <Money piasters={Math.abs(mv.makingPiasters)} digits={digits} unit={false} fixed />
                          </>
                        ) : (
                          <span className="text-ink3">—</span>
                        )}
                      </td>
                      <td className="num-cell whitespace-nowrap">
                        {mv.wastageMg > 0 ? (
                          <>
                            <span className="font-bold text-warn"><Weight mg={mv.wastageMg} digits={digits} unit={false} /></span>
                            <span className="block text-[13px] text-ink3">
                              <Num>{formatPercentBps(Math.round((mv.wastageMg * 10_000) / (Math.abs(mv.gramsMg) + mv.wastageMg)), { digits })}</Num>
                              {" · "}{m.workshops.expectedShort} <Weight mg={Math.abs(mv.gramsMg) + mv.wastageMg} digits={digits} />
                            </span>
                          </>
                        ) : (
                          <span className="text-ink3">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {shownMovements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="!py-10 text-center text-ink3">{m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* ── لوحة الطرف المختار ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <nav className="flex shrink-0 gap-1 border-b border-line px-4 py-3" aria-label={m.common.details}>
            {[
              ["detail", m.common.details],
              ["move", m.workshops.movement],
              ["add", m.workshops.addCounterparty],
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
            {side === "detail" && selected && selW ? (
              <div className="px-6 py-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[21px] font-bold leading-snug" title={selected.name}>{selected.name}</h2>
                    <p className="mt-1 text-[14px] text-ink3">
                      {m.workshops.type[selected.type as keyof typeof m.workshops.type]} · التسوية بـ
                      {selected.settlementUnit === "FINE" ? m.common.fineGrams : m.common.equiv21}
                      {selected.phone ? (
                        <>
                          {" "}· <span dir="ltr" className="num">{phoneAr(selected.phone)}</span>
                        </>
                      ) : null}
                    </p>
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

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-3.5">
                    <p className="text-[13.5px] font-medium text-ink3">
                      الدهب · {selected.gramBalanceMg === 0 ? "متسوية" : selected.gramBalanceMg < 0 ? m.common.owedToUs : m.common.owedByUs}
                    </p>
                    <p className={`mt-1 whitespace-nowrap text-[23px] font-bold leading-none ${selected.gramBalanceMg < 0 ? "text-primary-dark" : ""}`}>
                      <Weight mg={Math.abs(selected.gramBalanceMg)} digits={digits} />
                    </p>
                  </div>
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-3.5">
                    <p className="text-[13.5px] font-medium text-ink3">
                      {m.workshops.moneyBalance} · {selected.moneyBalancePiasters === 0 ? "متسوية" : selected.moneyBalancePiasters > 0 ? m.common.owedByUs : m.common.owedToUs}
                    </p>
                    <p className="mt-1 whitespace-nowrap text-[23px] font-bold leading-none">
                      <Money piasters={Math.abs(selected.moneyBalancePiasters)} digits={digits} />
                    </p>
                  </div>
                </div>

                {selected.byKarat.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-[15px] font-bold">الرصيد بالعيار</h3>
                    <ul className="mt-1 divide-y divide-dashed divide-line">
                      {selected.byKarat.map((r) => (
                        <li key={r.karat} className="flex items-baseline justify-between gap-4 py-2 text-[14.5px]">
                          <span className="text-ink2">{m.common.karat} <Count value={r.karat} digits={digits} /></span>
                          <span className="whitespace-nowrap font-bold">
                            <span className="num-digits">{r.netMg < 0 ? "−" : "+"}</span>
                            <Weight mg={Math.abs(r.netMg)} digits={digits} />
                            <span className="ms-1.5 text-[13px] font-semibold text-ink3">{r.netMg < 0 ? m.common.owedToUs : m.common.owedByUs}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className={`mt-4 rounded-[16px] px-5 py-4 ${selW.wastageMg > 0 && selW.bps > selected.wastageToleranceBps ? "bg-[#fdf1ec]" : "bg-[#fafaf8]"}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15px] font-bold">{m.workshops.wastage}</h3>
                    <span className={`whitespace-nowrap font-bold ${selW.bps > selected.wastageToleranceBps && selW.wastageMg > 0 ? "text-warn" : ""}`}>
                      <Weight mg={selW.wastageMg} digits={digits} />
                    </span>
                  </div>
                  <div className="mt-3">
                    <WastageGauge bps={selW.bps} toleranceBps={selected.wastageToleranceBps} digits={digits} tall />
                  </div>
                  <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink2">
                    {m.workshops.expectedShort} <span className="font-semibold"><Weight mg={selW.expectedMg} digits={digits} /></span> · {m.workshops.returned}{" "}
                    <span className="font-semibold"><Weight mg={selW.returnedMg} digits={digits} /></span>
                    {selExcessMg > 0 ? (
                      <span className="font-bold text-warn">
                        {" "}· {m.workshops.excessOverTolerance} <Weight mg={selExcessMg} digits={digits} />
                      </span>
                    ) : null}
                  </p>
                  <details className="group mt-2">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-[13.5px] font-medium text-ink3 [&::-webkit-details-marker]:hidden">
                      {m.common.formula}
                    </summary>
                    <div className="space-y-1 pt-1.5 text-[13.5px] leading-relaxed text-ink2">
                      <p>{m.workshops.wastageFormula}</p>
                      <p>{m.workshops.wastagePctFormula}</p>
                    </div>
                  </details>
                </div>

                <p className="mt-4 text-[14px] text-ink3">
                  {m.common.lastUpdate}:{" "}
                  {selected.lastMovementAt ? (
                    <span className="font-semibold text-ink2">
                      {formatDate(selected.lastMovementAt, { digits })}
                      {daysSince(selected.lastMovementAt) ? (
                        <> · من <Count value={daysSince(selected.lastMovementAt) ?? 0} digits={digits} /> {m.common.day} بلا تسوية</>
                      ) : (
                        <> · {m.common.today}</>
                      )}
                    </span>
                  ) : (
                    "لسه مفيش حركات"
                  )}
                </p>

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <Link href={link({ side: "move", mv: "SETTLE_CASH" })} className="btn-primary !min-h-11 !px-3 text-[15px]">
                    {m.workshops.movementType.SETTLE_CASH}
                  </Link>
                  <Link href={link({ side: "move", mv: "SETTLE_GRAMS" })} className="btn-ghost !min-h-11 !px-3 text-[15px]">
                    {m.workshops.movementType.SETTLE_GRAMS}
                  </Link>
                  <Link href={link({ side: "move", mv: selected.type === "SUPPLIER" ? "PURCHASE" : "ISSUE" })} className="btn-ghost col-span-2 !min-h-11 text-[15px]">
                    {selected.type === "SUPPLIER" ? m.workshops.movementType.PURCHASE : m.workshops.movementType.ISSUE}
                  </Link>
                </div>
              </div>
            ) : null}

            {side === "move" ? (
              <form action={counterpartyMovementAction} className="grid grid-cols-2 gap-3 px-6 py-5 [&>*]:min-w-0">
                <Field label="الورشة أو المورد" className="col-span-2">
                  <select name="counterpartyId" required className="field !min-h-11" defaultValue={selected?.id}>
                    {balances.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label={m.inventory.category}>
                  <select name="type" className="field !min-h-11" defaultValue={mvType}>
                    {Object.entries(m.workshops.movementType).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label={m.common.karat}>
                  <select name="karat" className="field !min-h-11" defaultValue="21">
                    {[24, 21, 18, 14].map((k) => (
                      <option key={k} value={k}>{formatNumber(k, { digits })}</option>
                    ))}
                  </select>
                </Field>
                <Field label={`${m.workshops.grams} (${m.common.gram})`}>
                  <input name="grams" inputMode="decimal" className="field !min-h-11" />
                </Field>
                <Field label={m.workshops.expectedReturn}>
                  <input name="expectedGrams" inputMode="decimal" className="field !min-h-11" />
                </Field>
                <Field label={`${m.workshops.makingOwed} (${m.common.egp})`}>
                  <input name="makingEgp" inputMode="decimal" className="field !min-h-11" />
                </Field>
                <Field label={m.common.notes}>
                  <input name="note" className="field !min-h-11" />
                </Field>
                <p className="col-span-2 text-[13.5px] leading-relaxed text-ink3">
                  في الاستلام اكتب «المفروض يرجع» عشان الفاقد يتحسب لوحده، وفي تسوية المصنعية اكتب المبلغ المدفوع بس.
                </p>
                <button type="submit" className="btn-primary col-span-2 !min-h-12 w-full">
                  {m.common.save}
                </button>
              </form>
            ) : null}

            {side === "add" ? (
              <form action={addCounterpartyAction} className="grid grid-cols-2 gap-3 px-6 py-5 [&>*]:min-w-0">
                <Field label={m.common.name} className="col-span-2">
                  <input name="name" required className="field !min-h-11" />
                </Field>
                <Field label={m.inventory.category}>
                  <select name="type" className="field !min-h-11">
                    {Object.entries(m.workshops.type).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label={m.workshops.tolerance}>
                  <input name="tolerancePct" inputMode="decimal" placeholder="١٫٥" className="field !min-h-11" />
                </Field>
                <Field label={m.common.phone} className="col-span-2">
                  <input name="phone" inputMode="tel" className="field !min-h-11" />
                </Field>
                <button type="submit" className="btn-primary col-span-2 !min-h-12 w-full">
                  {m.workshops.addCounterparty}
                </button>
              </form>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
