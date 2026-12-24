import Link from "next/link";
import { ArrowDownRight, ArrowUpLeft, ChevronDown, ChevronLeft, Hammer, Receipt, Wallet } from "lucide-react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import {
  boardPrice,
  drawerExpectedPiasters,
  getSettings,
  goldPosition,
  latestBoard,
  previousBoard,
  receivablesPiasters,
  todayInvoices,
} from "@/lib/infra/queries";
import { assessDeadStock, assessHedge, breakEvenGramsPerDay, decomposeProfit, isKarat } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatPercentBps, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/** «الحساب بيتم إزاي؟» — سطر مطوي هادي، من غير بلاطات ولا أسطح ملوّنة. */
function FormulaDetails({ lines }: { lines: string[] }) {
  return (
    <details className="group mt-3 shrink-0 border-t border-[#f0f0f0] pt-2.5">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-[14px] font-medium text-[#737373] [&::-webkit-details-marker]:hidden">
        {m.common.formula}
        <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-1 pt-1.5 text-[14px] leading-relaxed text-[#3f3f3f]">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}

/** لوح KPI أبيض: عنوان رمادي صغير فوق، قيمة كبيرة تحت، بلاطة أيقونة محايدة واحدة. */
function KpiSlab({
  label,
  icon,
  note,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 items-start justify-between gap-3 rounded-[18px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="min-w-0">
        <h2 className="text-[15px] font-medium text-[#737373]">{label}</h2>
        <p className="mt-1.5 text-[28px] font-bold leading-tight text-[#111]">{children}</p>
        <p className="mt-1 min-h-[18px] text-[13px] text-[#737373]">{note}</p>
      </div>
      <span aria-hidden className="grid size-[46px] shrink-0 place-items-center rounded-[13px] bg-[#f3f3f1] text-[#111]">
        {icon}
      </span>
    </section>
  );
}

function ModuleHead({ title, sub, end }: { title: string; sub?: string; end?: React.ReactNode }) {
  return (
    <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="text-[19px] font-bold text-[#111]">{title}</h2>
      {sub ? <span className="text-[14px] text-[#737373]">{sub}</span> : null}
      {end ? <div className="ms-auto flex items-center gap-3">{end}</div> : null}
    </div>
  );
}

/** سطر تعريف واحد: اسم رمادي وقيمة عريضة، فاصل شعري — مش كرت جوه كرت. */
function DefRow({ label, valueClassName = "", children }: { label: string; valueClassName?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-[#f0f0f0] py-2.5 first:border-t-0">
      <dt className="text-[15px] text-[#737373]">{label}</dt>
      <dd className={`whitespace-nowrap text-[17px] font-bold text-[#111] ${valueClassName}`}>{children}</dd>
    </div>
  );
}

/** عمود تعريف: اسم رمادي صغير فوق وقيمة عريضة تحته — للأرقام اللي بتتقري جنب بعض. */
function DefCol({ label, valueClassName = "", children }: { label: string; valueClassName?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[14px] text-[#737373]">{label}</dt>
      <dd className={`mt-0.5 whitespace-nowrap text-[19px] font-bold text-[#111] ${valueClassName}`}>{children}</dd>
    </div>
  );
}

export default async function DashboardPage() {
  await requireUser(["OWNER"]);
  const [settings, board, position, invoices, receivables] = await Promise.all([
    getSettings(),
    latestBoard(),
    goldPosition(),
    todayInvoices(),
    receivablesPiasters(),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const drawer = await drawerExpectedPiasters();
  const prev = board ? await previousBoard(board.version) : null;

  const gramsOutMg = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "OUT").reduce((s, l) => s + l.netMg, 0);
  const gramsInMg = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "IN").reduce((s, l) => s + l.netMg, 0);
  const makingToday = invoices.reduce(
    (s, i) => s + i.lines.filter((l) => l.direction === "OUT").reduce((a, l) => a + l.makingPiasters, 0) - i.discountPiasters,
    0,
  );
  const damghaVatToday = invoices
    .flatMap((i) => i.lines)
    .filter((l) => l.direction === "OUT")
    .reduce((s, l) => s + l.damghaPiasters + l.vatPiasters, 0);

  const profit = decomposeProfit({
    makingChargedPiasters: invoices.flatMap((i) => i.lines).filter((l) => l.direction === "OUT").reduce((s, l) => s + l.makingPiasters, 0),
    makingPaidPiasters: 0,
    damghaAndVatSettlementPiasters: damghaVatToday,
    discountPiasters: invoices.reduce((s, i) => s + i.discountPiasters, 0),
    soldNetMgByKarat: invoices
      .flatMap((i) => i.lines)
      .filter((l) => l.direction === "OUT" && isKarat(l.karat))
      .map((l) => ({
        karat: l.karat as 21,
        netMg: l.netMg,
        sellPiastersPerGram: l.pricePiastersPerGram,
        buyPiastersPerGram: boardPrice(board, l.karat as 21, "buy"),
      })),
    netPositionFineMg: position.netFineMg,
    board24SellPiastersPerGram: boardPrice(board, 24, "sell"),
    prevBoard24SellPiastersPerGram: prev ? boardPrice(prev, 24, "sell") : null,
  });

  const hedge = assessHedge({
    ownedFineMg: position.ownedFineMg,
    owedFineMg: position.owedFineMg,
    bandLowFineMg: settings.hedgeLowFineMg,
    bandHighFineMg: settings.hedgeHighFineMg,
    buy24PiastersPerGram: boardPrice(board, 24, "buy"),
  });

  const stockPieces = await db.piece.findMany({
    where: { tenantId: TENANT_ID, status: "IN_STOCK" },
    orderBy: { intakeAt: "asc" },
  });
  const deadAll = stockPieces
    .map((p) => ({
      piece: p,
      assessment: isKarat(p.karat)
        ? assessDeadStock({
            intakeAt: p.intakeAt,
            now: new Date(),
            netMg: p.netMg,
            karat: p.karat,
            buyPiastersPerGram: boardPrice(board, p.karat, "buy"),
            sunkMakingPiasters: Math.round((p.netMg * p.makingPiastersPerGram) / 1000),
            costOfCapitalBpsPerMonth: settings.costOfCapitalBpsPerMonth,
            deadAfterDays: settings.deadAfterDays,
          })
        : null,
    }))
    .filter((d) => d.assessment?.isDead);
  // Totals cover every dead piece; only the oldest few are listed.
  const dead = deadAll.slice(0, 3);
  const deadFrozenPiasters = deadAll.reduce((s, d) => s + d.assessment!.frozenPiasters, 0);
  const deadCarryingPiasters = deadAll.reduce((s, d) => s + d.assessment!.opportunityCostPiastersPerMonth, 0);

  const custodyReady = await db.custodyItem.count({ where: { tenantId: TENANT_ID, status: "READY" } });

  const contributionAssumed = gramsOutMg === 0;
  const contributionPerGram = contributionAssumed
    ? 15_000
    : Math.round(((profit.makingMarginPiasters + profit.spreadPiasters) / gramsOutMg) * 1000);
  const breakEven = breakEvenGramsPerDay({
    monthlyFixedCostPiasters: settings.monthlyFixedCostPiasters,
    openDaysPerMonth: settings.openDaysPerMonth,
    // Negative contribution → domain returns 0; never inflate to an absurd target.
    contributionPiastersPerGram: contributionPerGram,
  });
  const breakEvenNeededMg = breakEven.gramsPerDayMg;
  const breakEvenRemainingMg = Math.max(breakEvenNeededMg - gramsOutMg, 0);
  const breakEvenSurplusMg = Math.max(gramsOutMg - breakEvenNeededMg, 0);
  const breakEvenPctRaw = breakEvenNeededMg > 0 ? Math.round((gramsOutMg / breakEvenNeededMg) * 100) : 0;
  const hedgeHeadroomMg = Math.min(
    position.netFineMg - settings.hedgeLowFineMg,
    settings.hedgeHighFineMg - position.netFineMg,
  );

  const totalStockMg = position.stockByKarat.reduce((s, r) => s + r.netMg, 0) + position.looseByKarat.reduce((s, r) => s + r.netMg, 0);

  // مسطرة المركز: مقياس واحد حقيقي — الحد الأدنى والأقصى علامتين عليه،
  // والمركز مؤشر بيتحرك عليه؛ لو بره الحدود المقياس بيوسع عشان المسافة تبان.
  const bandSpanMg = Math.max(settings.hedgeHighFineMg - settings.hedgeLowFineMg, 1);
  const rulerPadMg = bandSpanMg * 0.18;
  const rulerLoMg = Math.min(settings.hedgeLowFineMg, position.netFineMg) - rulerPadMg;
  const rulerHiMg = Math.max(settings.hedgeHighFineMg, position.netFineMg) + rulerPadMg;
  const rulerPct = (mg: number) => Math.min(100, Math.max(0, ((mg - rulerLoMg) / (rulerHiMg - rulerLoMg)) * 100));
  const inBand = hedge.status === "IN_BAND";

  // اللي محتاج تصرف النهاردة — صفوف جدول واحدة، كل صف برقمه ولينكه.
  const actionRows: { label: string; value: React.ReactNode; href: string }[] = [];
  if (receivables > 0)
    actionRows.push({ label: `${m.dashboard.receivables} مستحق`, value: <Money piasters={receivables} digits={digits} />, href: "/customers" });
  if (custodyReady > 0)
    actionRows.push({
      label: `${m.dashboard.custody} ${m.customers.custodyStatus.READY}`,
      value: (
        <>
          <Count value={custodyReady} digits={digits} /> {m.common.pieces}
        </>
      ),
      href: "/customers",
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5">
      <header className="flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-bold leading-tight text-[#111]">{m.dashboard.title}</h1>
        <Link href="/pos" className="btn-primary ms-auto !min-h-[46px] !px-5">
          <Receipt size={20} aria-hidden />
          {m.dashboard.openPos}
        </Link>
      </header>

      {/* خرج/دخل مرة واحدة بس هنا — مفيش تكرار تحت */}
      <div className="grid shrink-0 grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiSlab
          label={m.dashboard.gramsOut}
          icon={<ArrowUpLeft size={22} />}
          note={
            <>
              {m.closing.invoicesToday} <Count value={invoices.length} digits={digits} />
            </>
          }
        >
          <Weight mg={gramsOutMg} digits={digits} />
        </KpiSlab>
        <KpiSlab label={m.dashboard.gramsIn} icon={<ArrowDownRight size={22} />}>
          <Weight mg={gramsInMg} digits={digits} />
        </KpiSlab>
        <KpiSlab label={m.dashboard.makingNet} icon={<Hammer size={22} />}>
          <Money piasters={makingToday} digits={digits} />
        </KpiSlab>
        <KpiSlab label={m.dashboard.drawerCash} icon={<Wallet size={22} />} note={m.dashboard.drawerNote}>
          <Money piasters={drawer} digits={digits} />
        </KpiSlab>
      </div>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[1.12fr_0.88fr]">
        {/* ── العمود الأول: المركز ثم التعادل ── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3.5">
          <section className="module flex min-h-0 flex-1 flex-col !px-6 !py-5">
            <ModuleHead
              title={m.dashboard.shopCenter}
              end={
                <>
                  <span className={`text-[16px] font-bold ${inBand ? "text-[#0a6b3f]" : "text-[#b42318]"}`}>
                    {inBand ? m.dashboard.hedgeInBand : hedge.status === "SHORT" ? m.dashboard.hedgeShort : m.dashboard.hedgeLong}
                  </span>
                  <Link href="/workshops" className="btn-ghost !min-h-10 !px-4 text-[15px]">
                    {m.nav.workshops}
                    <ChevronLeft size={16} aria-hidden />
                  </Link>
                </>
              }
            />

            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-[34px] font-bold leading-none text-[#111]">
                <Weight mg={position.netFineMg} digits={digits} />
              </span>
              <span className="text-[15px] text-[#737373]">
                {m.common.fineGrams} · {m.common.karat} <Count value={24} digits={digits} />
              </span>
            </p>

            {/* المسطرة: نطاق الحدود أخضر، والمركز مؤشر أسود عليه */}
            <div className="mt-5 shrink-0 px-0.5">
              <div className="relative h-2.5 rounded-full bg-[#eeeeee]" role="img" aria-label={m.dashboard.hedgeBand}>
                <span
                  aria-hidden
                  className="absolute inset-y-0 rounded-full bg-[rgba(10,107,63,0.25)]"
                  style={{
                    insetInlineStart: `${rulerPct(settings.hedgeLowFineMg)}%`,
                    width: `${rulerPct(settings.hedgeHighFineMg) - rulerPct(settings.hedgeLowFineMg)}%`,
                  }}
                />
                <span
                  aria-hidden
                  className="absolute -top-[3px] h-4 w-[3px] rounded-full bg-[#111]"
                  style={{ insetInlineStart: `calc(${rulerPct(position.netFineMg)}% - 1px)` }}
                />
              </div>
              <div className="mt-2 flex items-baseline justify-between text-[13px] text-[#737373]">
                <span>
                  الأدنى <Weight mg={settings.hedgeLowFineMg} digits={digits} unit={false} />
                </span>
                <span>
                  الأقصى <Weight mg={settings.hedgeHighFineMg} digits={digits} unit={false} />
                </span>
              </div>
            </div>

            <dl className={`mt-4 grid gap-4 ${inBand ? "grid-cols-3" : "grid-cols-2 xl:grid-cols-4"}`}>
              <DefCol label={m.dashboard.ownedFine}>
                <Weight mg={position.ownedFineMg} digits={digits} />
              </DefCol>
              <DefCol label={m.dashboard.owedFine}>
                <Weight mg={position.owedFineMg} digits={digits} />
              </DefCol>
              {inBand ? (
                <DefCol label={m.dashboard.hedgeHeadroom}>
                  <Weight mg={hedgeHeadroomMg} digits={digits} />
                </DefCol>
              ) : (
                <>
                  <DefCol
                    label={hedge.status === "SHORT" ? m.dashboard.hedgeGap : m.dashboard.hedgeExcess}
                    valueClassName="!text-[#b42318]"
                  >
                    <Weight mg={hedge.gapFineMg} digits={digits} />
                  </DefCol>
                  <DefCol label={hedge.status === "SHORT" ? m.dashboard.replacementCost : m.dashboard.hedgeExcessValue}>
                    <Money piasters={hedge.replacementCostPiasters} digits={digits} />
                  </DefCol>
                </>
              )}
            </dl>

            <div className="mt-auto">
              <FormulaDetails
                lines={hedge.status !== "IN_BAND" ? [hedge.formula, m.dashboard.replacementFormula] : [hedge.formula]}
              />
            </div>
          </section>

          <section className="module shrink-0 !px-6 !py-5">
            <ModuleHead
              title={m.dashboard.breakEven}
              sub={m.dashboard.breakEvenNote}
              end={
                breakEvenNeededMg > 0 ? (
                  <span className="text-[22px] font-bold leading-none text-[#111]">
                    <Num>{formatPercentBps(breakEvenPctRaw * 100, { digits })}</Num>
                  </span>
                ) : null
              }
            />
            {breakEvenNeededMg > 0 ? (
              <>
                <p className={`text-[16px] font-semibold ${breakEvenRemainingMg > 0 ? "text-[#111]" : "text-[#0a6b3f]"}`}>
                  {breakEvenRemainingMg > 0 ? m.dashboard.underBreakEven : m.dashboard.soldVsBreakEven}
                  {contributionAssumed ? <span className="ms-2 text-[14px] font-medium text-[#737373]">{m.dashboard.breakEvenAssumed}</span> : null}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-4">
                  <DefCol label={m.dashboard.breakEvenNeeded}>
                    <Weight mg={breakEvenNeededMg} digits={digits} />
                  </DefCol>
                  <DefCol
                    label={breakEvenRemainingMg > 0 ? m.dashboard.breakEvenRemaining : m.dashboard.breakEvenSurplus}
                    valueClassName={breakEvenRemainingMg > 0 ? "" : "!text-[#0a6b3f]"}
                  >
                    <Weight mg={breakEvenRemainingMg > 0 ? breakEvenRemainingMg : breakEvenSurplusMg} digits={digits} />
                  </DefCol>
                </dl>
              </>
            ) : (
              <p className="text-[16px] font-semibold text-[#b42318]">{m.dashboard.marginNegative}</p>
            )}
            <FormulaDetails lines={[breakEven.formula]} />
          </section>
        </div>

        {/* ── العمود الثاني: محتاج تصرف ثم المخزون ── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3.5">
          <section className="module flex min-h-0 flex-1 flex-col !px-6 !py-5">
            <ModuleHead title="يحتاج تصرف" sub={m.common.today} />
            <div className="min-h-0 flex-1 overflow-y-auto">
              {actionRows.length === 0 ? (
                <p className="py-2 text-[16px] font-semibold text-[#0a6b3f]">{m.common.allGood}</p>
              ) : (
                <table className="tbl [&_td]:!px-2 [&_th]:!px-2">
                  <thead>
                    <tr>
                      <th>{m.common.status}</th>
                      <th className="num-cell">{m.common.total}</th>
                      <th aria-label={m.common.actions} />
                    </tr>
                  </thead>
                  <tbody>
                    {actionRows.map((row) => (
                      <tr key={row.label}>
                        <td className="font-semibold">
                          <Link href={row.href} className="hover:text-[#0a6b3f]">
                            {row.label}
                          </Link>
                        </td>
                        <td className="num-cell whitespace-nowrap text-[17px] font-bold">{row.value}</td>
                        <td className="w-8">
                          <Link href={row.href} aria-label={row.label} className="grid place-items-center text-[#737373] hover:text-[#111]">
                            <ChevronLeft size={18} aria-hidden />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {deadAll.length > 0 ? (
                <div className="mt-6">
                  <h3 className="text-[16px] font-bold text-[#111]">
                    {m.dashboard.deadStock} · <Count value={deadAll.length} digits={digits} /> {m.common.pieces}
                  </h3>
                  <dl className="mt-1">
                    <DefRow label={m.dashboard.frozen} valueClassName="!text-[#b42318]">
                      <Money piasters={deadFrozenPiasters} digits={digits} />
                    </DefRow>
                    <DefRow label={`${m.dashboard.carryingCost} · ${m.dashboard.perMonth}`}>
                      <Money piasters={deadCarryingPiasters} digits={digits} />
                    </DefRow>
                  </dl>
                  <table className="tbl mt-2 [&_td]:!px-2 [&_th]:!px-2">
                    <thead>
                      <tr>
                        <th>{m.inventory.piece}</th>
                        <th>{m.common.weight}</th>
                        <th>{m.inventory.age}</th>
                        <th className="num-cell">{m.dashboard.frozen}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dead.map(({ piece, assessment }) => (
                        <tr key={piece.id}>
                          <td className="font-semibold">{piece.name}</td>
                          <td className="whitespace-nowrap">
                            <Weight mg={piece.netMg} digits={digits} />
                          </td>
                          <td className="whitespace-nowrap text-[#737373]">
                            <Count value={assessment!.ageDays} digits={digits} /> {m.dashboard.daysInShop}
                          </td>
                          <td className="num-cell whitespace-nowrap font-bold">
                            <Money piasters={assessment!.frozenPiasters} digits={digits} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <FormulaDetails lines={[deadAll[0].assessment!.formula]} />
                </div>
              ) : null}
            </div>
          </section>

          <section className="module shrink-0 !px-6 !py-5">
            <ModuleHead
              title={m.dashboard.stockByKarat}
              end={
                <Link href="/inventory" className="btn-ghost !min-h-10 !px-4 text-[15px]">
                  {m.dashboard.openInventory}
                  <ChevronLeft size={16} aria-hidden />
                </Link>
              }
            />
            {position.stockByKarat.length === 0 ? (
              <p className="py-1 text-[15px] text-[#737373]">{m.common.empty}</p>
            ) : (
              <table className="tbl [&_td]:!px-2 [&_td]:!py-2.5 [&_th]:!px-2">
                <thead>
                  <tr>
                    <th>{m.common.karat}</th>
                    <th className="num-cell">{m.common.weight}</th>
                    <th className="num-cell">من المخزون</th>
                  </tr>
                </thead>
                <tbody>
                  {position.stockByKarat.map((r) => (
                    <tr key={r.karat}>
                      <td className="font-semibold">
                        {m.common.karat} <Count value={r.karat} digits={digits} />
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Weight mg={r.netMg} digits={digits} />
                      </td>
                      <td className="num-cell whitespace-nowrap text-[#737373]">
                        <Num>{formatPercentBps(totalStockMg > 0 ? Math.round((r.netMg / totalStockMg) * 10_000) : 0, { digits })}</Num>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
