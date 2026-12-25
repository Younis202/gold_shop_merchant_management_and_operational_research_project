import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addCounterpartyAction, counterpartyMovementAction } from "@/lib/infra/actions";
import { counterpartyBalances, getSettings } from "@/lib/infra/queries";
import { isKarat, signedEquiv21Mg } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatDate, formatNumber, formatPercentBps, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* وحدات مصممة للصفحة: شريط ملخص واحد، أرصدة كجدول رئيسي، حركات
   الطرف المختار تحته، ولوحة على جنب: تفاصيله (اتجاه الرصيد، عياراته،
   مقياس الفاقد مقابل المسموح، تسوية سريعة) أو نموذج حركة مهيّأ له.
   الفاقد شريط ونسبة، مش ثلاث أسطر حمرا مقصوصة. */

function BandCell({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 px-6 py-2.5">
      <span className="text-[14px] font-medium leading-none text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[26px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{children}</span>
    </div>
  );
}

function LedgerRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-line py-[5px] last:border-b-0">
      <span className="shrink-0 text-[14.5px] text-ink3">{label}</span>
      <span className="whitespace-nowrap text-end font-semibold">{children}</span>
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
      <span aria-hidden className={`relative block overflow-hidden rounded-full bg-[#ececea] ${tall ? "h-2.5" : "h-[7px] w-full max-w-28"}`}>
        <span
          className={`block h-full rounded-full ${over ? "bg-warn" : "bg-primary"}`}
          style={{ width: `${Math.min(100, (bps / scale) * 100)}%` }}
        />
        <span className="absolute inset-y-0 w-[2px] bg-[#111]" style={{ insetInlineStart: `${Math.min(100, (toleranceBps / scale) * 100)}%` }} />
      </span>
      {tall ? (
        <span className="mt-1.5 flex justify-between text-[13px] text-ink3">
          <span className={`font-bold ${over ? "text-warn" : "text-ink2"}`}><Num>{formatPercentBps(bps, { digits })}</Num></span>
          <span>
            المسموح <span className="font-bold text-ink2"><Num>{formatPercentBps(toleranceBps, { digits })}</Num></span>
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
  const [settings, balances, movements, wastageRows, allMovements] = await Promise.all([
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
    /* كل الحركات خفيفة: منها الرصيد الجاري بعد كل حركة وكشف الطرف
       المختار وآخر حركة لكل طرف — جدول الحركات كشف حساب مش سطور يتيمة */
    db.counterpartyMovement.findMany({
      where: { tenantId: TENANT_ID },
      select: {
        id: true,
        counterpartyId: true,
        type: true,
        karat: true,
        gramsMg: true,
        makingPiasters: true,
        wastageMg: true,
        note: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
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
  const equivOf = (mv: { karat: number; gramsMg: number }) => (isKarat(mv.karat) ? signedEquiv21Mg(mv.gramsMg, mv.karat) : mv.gramsMg);
  /* الرصيد بعد كل حركة بمكافئ ٢١ (نفس وحدة التسوية)، تراكمي من أول حركة */
  const runningAfter = new Map<string, { equivMg: number; moneyPiasters: number }>();
  {
    const cum = new Map<string, { equivMg: number; moneyPiasters: number }>();
    for (const mv of allMovements) {
      const c = cum.get(mv.counterpartyId) ?? { equivMg: 0, moneyPiasters: 0 };
      c.equivMg += equivOf(mv);
      c.moneyPiasters += mv.makingPiasters;
      cum.set(mv.counterpartyId, c);
      runningAfter.set(mv.id, { ...c });
    }
  }
  const lastMovementOf = (id: string) => [...allMovements].reverse().find((mv) => mv.counterpartyId === id) ?? null;
  const selMovements = selected ? allMovements.filter((mv) => mv.counterpartyId === selected.id) : [];
  const selIssuedMg = -selMovements.reduce((s, mv) => s + Math.min(0, equivOf(mv)), 0);
  const selReceivedMg = selMovements.reduce((s, mv) => s + Math.max(0, equivOf(mv)), 0);
  const selMakingCharged = selMovements.reduce((s, mv) => s + Math.max(0, mv.makingPiasters), 0);
  const selMakingPaid = -selMovements.reduce((s, mv) => s + Math.min(0, mv.makingPiasters), 0);
  const selLastMovement = selMovements[selMovements.length - 1] ?? null;
  /* رصيد أول المدة المعروضة: قبل أقدم حركة باينة في جدول المختار */
  const oldestShown = !showAll && shownMovements.length > 0 ? shownMovements[shownMovements.length - 1] : null;
  const openingBalance = oldestShown
    ? (() => {
        const after = runningAfter.get(oldestShown.id) ?? { equivMg: 0, moneyPiasters: 0 };
        return {
          equivMg: after.equivMg - equivOf(oldestShown),
          moneyPiasters: after.moneyPiasters - oldestShown.makingPiasters,
        };
      })()
    : null;
  const shownTotals = {
    issuedMg: -shownMovements.reduce((s, mv) => s + Math.min(0, equivOf(mv)), 0),
    receivedMg: shownMovements.reduce((s, mv) => s + Math.max(0, equivOf(mv)), 0),
    wastageMg: shownMovements.reduce((s, mv) => s + mv.wastageMg, 0),
    makingPiasters: shownMovements.reduce((s, mv) => s + mv.makingPiasters, 0),
  };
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

      {/* ── شريط واحد: لينا بره · علينا · مصنعية · فاقد ── */}
      <section className="grid shrink-0 grid-cols-2 overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:grid-cols-4 [&>*+*]:border-s [&>*+*]:border-line">
        <BandCell
          label="لينا بره · مكافئ ٢١"
        >
          <span className="text-primary-dark"><Weight mg={totalOwedToUsMg} digits={digits} sign={totalOwedToUsMg > 0 ? "+" : undefined} /></span>
        </BandCell>
        <BandCell
          label="علينا · مكافئ ٢١"
        >
          <Weight mg={totalOwedMg} digits={digits} />
        </BandCell>
        <BandCell label="مصنعية">
          <Money piasters={moneyOwedPiasters} digits={digits} sign={moneyOwedPiasters > 0 ? "−" : undefined} />
        </BandCell>
        <BandCell
          label={m.workshops.wastage}
        >
          <span className={overTolerance.length > 0 ? "text-warn" : undefined}>
            <Weight mg={totalWastageMg} digits={digits} />
            <span className="ms-2 text-[17px] font-bold text-ink2"><Num>{formatPercentBps(totalWastageBps, { digits })}</Num></span>
          </span>
        </BandCell>
      </section>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_364px]">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5">
          {/* ── الأرصدة: الصف بيختار الطرف ── */}
          <section className="module flex min-h-0 flex-[1.06] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline gap-x-3 px-6 pb-1 pt-3">
              <h2 className="text-[20px] font-bold leading-none">{m.common.balance}</h2>
              <span className="text-[15px] font-semibold text-ink2"><Count value={balances.length} digits={digits} /></span>
              <Link href={link({ side: "move" })} className="btn-primary ms-auto !min-h-10 !px-4 text-[15px]">
                {m.workshops.movement} جديدة
              </Link>
            </div>
            <div className="tbl-scroll min-h-0 flex-1 overflow-auto scroll-pb-3 pb-2" style={{ scrollSnapType: "none" }}>
              <table className="tbl min-w-[720px] [&_tbody_tr:last-child_td]:!border-b-0 [&_td]:!px-3 [&_td]:!py-1.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-4 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-4">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.name}</th>
                    <th className="num-cell">الدهب ({m.common.gram})</th>
                    <th className="num-cell">{m.workshops.moneyBalance} ({m.common.egp})</th>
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
                    const lastMv = lastMovementOf(b.id);
                    return (
                      <tr key={b.id} className={isSel ? "!bg-[#eef6f1]" : undefined}>
                        <td className="min-w-0">
                          <Link href={link({ cp: b.id, side: "detail", all: "0" })} className="block" aria-current={isSel || undefined}>
                            <span className="block max-w-64 truncate text-[16.5px] font-bold leading-snug" title={b.name}>{b.name}</span>
                            {lastMv ? (
                              <span className="mt-0.5 block max-w-72 truncate text-[13.5px] text-ink2" title={lastMv.note ?? undefined}>
                                {m.workshops.movementType[lastMv.type as keyof typeof m.workshops.movementType] ?? m.workshops.movement}
                                {lastMv.note ? <> · {lastMv.note}</> : null}
                              </span>
                            ) : null}
                          </Link>
                        </td>
                        <td className="num-cell">
                          {b.gramBalanceMg === 0 ? (
                            <span className="text-ink3">—</span>
                          ) : (
                            <span className={`whitespace-nowrap text-[17px] font-bold ${goldOutside ? "text-primary-dark" : ""}`} title={goldOutside ? m.common.owedToUs : m.common.owedByUs}>
                              <Weight mg={b.gramBalanceMg} digits={digits} unit={false} sign={goldOutside ? "+" : "−"} />
                            </span>
                          )}
                        </td>
                        <td className="num-cell">
                          {b.moneyBalancePiasters === 0 ? (
                            <span className="text-ink3">—</span>
                          ) : (
                            <span className={`whitespace-nowrap text-[17px] font-bold ${b.moneyBalancePiasters < 0 ? "text-primary-dark" : ""}`} title={b.moneyBalancePiasters > 0 ? m.common.owedByUs : m.common.owedToUs}>
                              <Money piasters={b.moneyBalancePiasters} digits={digits} unit={false} fixed sign={b.moneyBalancePiasters < 0 ? "+" : "−"} />
                            </span>
                          )}
                        </td>
                        <td>
                          {w.wastageMg > 0 ? (
                            <span className="block">
                              <span className={`whitespace-nowrap font-bold ${over ? "text-warn" : ""}`}>
                                <Num>{formatPercentBps(w.bps, { digits })}</Num>
                                <span className="ms-1.5 text-[14px] font-semibold text-ink2">
                                  <Weight mg={w.wastageMg} digits={digits} unit={false} />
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
                              <span className={days === 0 ? "font-bold text-primary-dark" : "font-semibold text-ink2"}>
                                {days === 0 ? m.common.today : days === 1 ? "امبارح" : days === 2 ? "من يومين" : <><Count value={days ?? 0} digits={digits} /> أيام</>}
                              </span>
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
          <section className="module flex min-h-0 flex-[0.94] flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-1 pt-3">
              <h2 className="text-[20px] font-bold leading-none">{m.workshops.history}</h2>
              <span className="truncate text-[15px] font-semibold text-ink2">
                <Count value={shownMovements.length} digits={digits} />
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
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto scroll-pb-3 pb-2" style={{ scrollSnapType: "none" }}>
              <table className="tbl min-w-[980px] [&_tbody_tr:last-child_td]:!border-b-0 [&_td]:!px-3 [&_td]:!py-1.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-5 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-5">
                <thead>
                  <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                    <th>{m.common.date}</th>
                    <th>{m.workshops.movement}</th>
                    <th>{m.common.notes}</th>
                    <th className="num-cell">{m.workshops.grams} ({m.common.gram})</th>
                    <th className="num-cell">{m.common.making} ({m.common.egp})</th>
                    <th className="num-cell">{m.workshops.wastage} ({m.common.gram})</th>
                    <th className="num-cell">رصيد الدهب ({m.common.gram})</th>
                    <th className="num-cell">رصيد المصنعية ({m.common.egp})</th>
                  </tr>
                </thead>
                <tbody>
                  {!showAll && selected && shownMovements.length > 0 ? (
                    <tr className="!bg-[#fafaf8] [&_td]:!py-1.5">
                      <td colSpan={6} className="font-bold">
                        رصيد آخر المدة
                        <span className="ms-2 text-[13.5px] font-semibold text-ink2">مكافئ {formatNumber(21, { digits })}</span>
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Weight
                          mg={selected.equiv21BalanceMg}
                          digits={digits}
                          unit={false}
                          sign={selected.equiv21BalanceMg < 0 ? "+" : selected.equiv21BalanceMg > 0 ? "−" : undefined}
                        />
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Money
                          piasters={selected.moneyBalancePiasters}
                          digits={digits}
                          unit={false}
                          fixed
                          sign={selected.moneyBalancePiasters > 0 ? "−" : selected.moneyBalancePiasters < 0 ? "+" : undefined}
                        />
                      </td>
                    </tr>
                  ) : null}
                  {shownMovements.map((mv) => {
                    const run = runningAfter.get(mv.id);
                    return (
                      <tr key={mv.id}>
                        <td className="whitespace-nowrap text-ink2">
                          {formatDate(mv.createdAt, { digits })}
                          <span className="ms-1.5 text-[13px] text-ink3">{mv.actor.name}</span>
                        </td>
                        <td className="min-w-0">
                          <span className="block whitespace-nowrap font-semibold leading-snug">
                            {m.workshops.movementType[mv.type as keyof typeof m.workshops.movementType] ?? m.workshops.movement}
                            {mv.type !== "SETTLE_CASH" ? (
                              <span className="text-[14px] font-semibold text-ink2"> · <Count value={mv.karat} digits={digits} /></span>
                            ) : null}
                          </span>
                          {showAll ? (
                            <span className="mt-0.5 block max-w-48 truncate text-[13.5px] text-ink2" title={mv.counterparty.name}>
                              {mv.counterparty.name}
                            </span>
                          ) : null}
                        </td>
                        <td className="min-w-0">
                          {mv.note ? (
                            <span className="block max-w-60 truncate text-[14px] text-ink2" title={mv.note}>{mv.note}</span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="num-cell whitespace-nowrap text-[16.5px] font-bold">
                          {mv.gramsMg !== 0 ? (
                            <>
                              <span className="num-digits">{mv.gramsMg >= 0 ? "+" : "−"}</span>
                              <Weight mg={Math.abs(mv.gramsMg)} digits={digits} unit={false} />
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
                            <span className="font-bold text-warn"><Weight mg={mv.wastageMg} digits={digits} unit={false} /></span>
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="num-cell whitespace-nowrap font-semibold text-ink2">
                          {run ? (
                            <Weight
                              mg={run.equivMg}
                              digits={digits}
                              unit={false}
                              sign={run.equivMg < 0 ? "+" : run.equivMg > 0 ? "−" : undefined}
                            />
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                        <td className="num-cell whitespace-nowrap font-semibold text-ink2">
                          {run ? (
                            <Money
                              piasters={run.moneyPiasters}
                              digits={digits}
                              unit={false}
                              fixed
                              sign={run.moneyPiasters > 0 ? "−" : run.moneyPiasters < 0 ? "+" : undefined}
                            />
                          ) : (
                            <span className="text-ink3">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!showAll && openingBalance && shownMovements.length > 0 ? (
                    <tr className="!bg-[#fafaf8] [&_td]:!py-1.5">
                      <td colSpan={6} className="font-bold">
                        رصيد أول المدة
                        <span className="ms-2 text-[13.5px] font-semibold text-ink2">مكافئ {formatNumber(21, { digits })}</span>
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Weight
                          mg={openingBalance.equivMg}
                          digits={digits}
                          unit={false}
                          sign={openingBalance.equivMg < 0 ? "+" : openingBalance.equivMg > 0 ? "−" : undefined}
                        />
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Money
                          piasters={openingBalance.moneyPiasters}
                          digits={digits}
                          unit={false}
                          fixed
                          sign={openingBalance.moneyPiasters > 0 ? "−" : openingBalance.moneyPiasters < 0 ? "+" : undefined}
                        />
                      </td>
                    </tr>
                  ) : null}
                  {shownMovements.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="!py-10 text-center text-ink3">{m.common.empty}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {shownMovements.length > 0 ? (
              <footer className="flex shrink-0 flex-wrap items-baseline gap-x-7 gap-y-1 border-t border-line bg-[#fafaf8] px-6 py-2 text-[14.5px]">
                <span className="font-bold">إجمالي المعروض</span>
                <span className="text-ink2">
                  صرف <span className="font-bold text-ink"><Weight mg={shownTotals.issuedMg} digits={digits} /></span>
                </span>
                <span className="text-ink2">
                  استلام <span className="font-bold text-ink"><Weight mg={shownTotals.receivedMg} digits={digits} /></span>
                </span>
                {shownTotals.wastageMg > 0 ? (
                  <span className="text-ink2">
                    {m.workshops.wastage}{" "}
                    <span className="font-bold text-warn"><Weight mg={shownTotals.wastageMg} digits={digits} /></span>
                  </span>
                ) : null}
                <span className="ms-auto text-ink2">
                  {m.common.making}{" "}
                  <span className="font-bold text-ink">
                    <Money
                      piasters={shownTotals.makingPiasters}
                      digits={digits}
                      sign={shownTotals.makingPiasters > 0 ? "−" : shownTotals.makingPiasters < 0 ? "+" : undefined}
                    />
                  </span>
                </span>
              </footer>
            ) : null}
          </section>
        </div>

        {/* ── لوحة الطرف المختار ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <nav className="flex shrink-0 gap-1 border-b border-line px-4 py-2.5" aria-label={m.common.details}>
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

          <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto scroll-pb-4 pb-3" style={{ scrollSnapType: "none" }}>
            {side === "detail" && selected && selW ? (
              <div className="flex min-h-full flex-col px-6 py-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[21px] font-bold leading-snug" title={selected.name}>{selected.name}</h2>
                    <p className="mt-1 text-[14.5px] font-medium text-ink2">
                      {m.workshops.type[selected.type as keyof typeof m.workshops.type]}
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

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-3">
                    <p className="text-[13.5px] font-medium text-ink3">الدهب</p>
                    <p className={`mt-1 whitespace-nowrap text-[23px] font-bold leading-none ${selected.gramBalanceMg < 0 ? "text-primary-dark" : ""}`}>
                      <Weight mg={selected.gramBalanceMg} digits={digits} sign={selected.gramBalanceMg < 0 ? "+" : selected.gramBalanceMg > 0 ? "−" : undefined} />
                    </p>
                  </div>
                  <div className="rounded-[16px] bg-[#fafaf8] px-4 py-3">
                    <p className="text-[13.5px] font-medium text-ink3">{m.workshops.moneyBalance}</p>
                    <p className={`mt-1 whitespace-nowrap text-[23px] font-bold leading-none ${selected.moneyBalancePiasters < 0 ? "text-primary-dark" : ""}`}>
                      <Money piasters={selected.moneyBalancePiasters} digits={digits} sign={selected.moneyBalancePiasters < 0 ? "+" : selected.moneyBalancePiasters > 0 ? "−" : undefined} />
                    </p>
                  </div>
                </div>

                {selected.byKarat.length > 0 ? (
                  <div className="mt-3.5">
                    <h3 className="text-[15px] font-bold">بالعيار <span className="font-semibold text-ink2">({m.common.gram})</span></h3>
                    <ul className="mt-1 divide-y divide-dashed divide-line">
                      {selected.byKarat.map((r) => (
                        <li key={r.karat} className="flex items-baseline justify-between gap-4 py-1.5 text-[14.5px]">
                          <span className="text-ink2"><Count value={r.karat} digits={digits} /></span>
                          <span className={`whitespace-nowrap font-bold ${r.netMg < 0 ? "text-primary-dark" : ""}`} title={r.netMg < 0 ? m.common.owedToUs : m.common.owedByUs}>
                            <Weight mg={r.netMg} digits={digits} unit={false} sign={r.netMg < 0 ? "+" : "−"} />
                          </span>
                        </li>
                      ))}
                      <li className="flex items-baseline justify-between gap-4 py-1.5 text-[14.5px]">
                        <span className="text-ink2">صافي <Count value={24} digits={digits} /></span>
                        <span className={`whitespace-nowrap font-bold ${selected.fineBalanceMg < 0 ? "text-primary-dark" : ""}`}>
                          <Weight
                            mg={selected.fineBalanceMg}
                            digits={digits}
                            unit={false}
                            sign={selected.fineBalanceMg < 0 ? "+" : selected.fineBalanceMg > 0 ? "−" : undefined}
                          />
                        </span>
                      </li>
                    </ul>
                  </div>
                ) : null}

                <div className={`mt-3 rounded-[16px] px-5 py-3 ${selW.wastageMg > 0 && selW.bps > selected.wastageToleranceBps ? "bg-[#fdf1ec]" : "bg-[#fafaf8]"}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15px] font-bold">{m.workshops.wastage}</h3>
                    <span className={`whitespace-nowrap font-bold ${selW.bps > selected.wastageToleranceBps && selW.wastageMg > 0 ? "text-warn" : ""}`}>
                      <Weight mg={selW.wastageMg} digits={digits} />
                    </span>
                  </div>
                  <div className="mt-2.5">
                    <WastageGauge bps={selW.bps} toleranceBps={selected.wastageToleranceBps} digits={digits} tall />
                  </div>
                  {selExcessMg > 0 ? (<p className="mt-2.5 font-bold text-warn">زيادة <Weight mg={selExcessMg} digits={digits} /></p>) : null}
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

                {/* كشف مختصر من أول تعامل: صرف واستلام ومصنعية اتحسبت واتدفعت */}
                <div className="mt-3.5">
                  <h3 className="text-[15px] font-bold">
                    كشف مختصر
                    <span className="ms-2 text-[13.5px] font-semibold text-ink2">
                      <Count value={selMovements.length} digits={digits} /> حركة · مكافئ {formatNumber(21, { digits })}
                    </span>
                  </h3>
                  <div className="mt-1">
                    <LedgerRow label="صرفنا له">
                      <Weight mg={selIssuedMg} digits={digits} />
                    </LedgerRow>
                    <LedgerRow label="استلمنا منه">
                      <Weight mg={selReceivedMg} digits={digits} />
                    </LedgerRow>
                    <LedgerRow label="مصنعية اتحسبت">
                      <Money piasters={selMakingCharged} digits={digits} />
                    </LedgerRow>
                    <LedgerRow label="دفعنا مصنعية">
                      <Money piasters={selMakingPaid} digits={digits} />
                    </LedgerRow>
                    {selLastMovement ? (
                      <LedgerRow label="آخر حركة">
                        {m.workshops.movementType[selLastMovement.type as keyof typeof m.workshops.movementType] ?? m.workshops.movement}
                        <span className="ms-2 text-[13.5px] font-medium text-ink2">{formatDate(selLastMovement.createdAt, { digits })}</span>
                      </LedgerRow>
                    ) : null}
                  </div>
                </div>

                <div className="mt-auto grid grid-cols-2 gap-2.5 pt-3.5">
                  <Link href={link({ side: "move", mv: "SETTLE_CASH" })} className="btn-primary !min-h-10 !px-3 text-[15px]">
                    {m.workshops.movementType.SETTLE_CASH}
                  </Link>
                  <Link href={link({ side: "move", mv: "SETTLE_GRAMS" })} className="btn-ghost !min-h-10 !px-3 text-[15px]">
                    {m.workshops.movementType.SETTLE_GRAMS}
                  </Link>
                  <Link href={link({ side: "move", mv: selected.type === "SUPPLIER" ? "PURCHASE" : "ISSUE" })} className="btn-ghost col-span-2 !min-h-10 text-[15px]">
                    {selected.type === "SUPPLIER" ? m.workshops.movementType.PURCHASE : m.workshops.movementType.ISSUE}
                  </Link>
                </div>
              </div>
            ) : null}

            {side === "move" ? (
              <form action={counterpartyMovementAction} className="grid min-h-full grid-cols-2 content-start gap-3 px-6 py-5 [&>*]:min-w-0">
                <Field label="الورشة/المورد" className="col-span-2">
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
                <Field label={`مصنعية (${m.common.egp})`}>
                  <input name="makingEgp" inputMode="decimal" className="field !min-h-11" />
                </Field>
                <Field label={m.common.notes}>
                  <input name="note" className="field !min-h-11" />
                </Field>
                <button type="submit" className="btn-primary col-span-2 mt-auto !min-h-12 w-full">
                  {m.common.save}
                </button>
              </form>
            ) : null}

            {side === "add" ? (
              <form action={addCounterpartyAction} className="grid min-h-full grid-cols-2 content-start gap-3 px-6 py-5 [&>*]:min-w-0">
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
                <Field label="المسموح (٪)">
                  <input name="tolerancePct" inputMode="decimal" placeholder="١٫٥" className="field !min-h-11" />
                </Field>
                <Field label={m.common.phone} className="col-span-2">
                  <input name="phone" inputMode="tel" className="field !min-h-11" />
                </Field>
                <button type="submit" className="btn-primary col-span-2 mt-auto !min-h-12 w-full">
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
