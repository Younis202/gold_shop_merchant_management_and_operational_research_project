import Link from "next/link";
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
import { ArrowUpLeft, ArrowDownLeft, Hammer, Wallet } from "lucide-react";

const m = messages("ar");
export const dynamic = "force-dynamic";

/** «الحساب بيتم إزاي؟» — سطر مطوي هادي، من غير بلاطات ولا أسطح ملوّنة. */
function FormulaDetails({ lines }: { lines: string[] }) {
  return (
    <details className="group mt-2 shrink-0 pt-0.5 [@media(max-height:840px)]:mt-1.5">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-[14px] font-medium text-[#737373] [&::-webkit-details-marker]:hidden">
        {m.common.formula}
      </summary>
      <div className="space-y-1 pt-1.5 text-[14px] leading-relaxed text-[#3f3f3f]">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}

/** لوح KPI: وحدة واحدة — عنوان وأيقونة في سطر، قيمة مثبتة تحت، ملحوظة حقيقية. */
function KpiSlab({ label, note, icon, children }: { label: string; note?: React.ReactNode; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="kpi-slab relative min-w-0 rounded-[8px] bg-white p-5 shadow-none [@media(max-height:840px)]:p-4">
      <h2 className="text-[15px] font-medium text-[#737373]">{label}</h2>
      <span aria-hidden className="absolute end-5 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-[8px] bg-[#f7f7f5] text-[#111]">{icon}</span>
      <p className="mt-5 text-[28px] font-bold leading-none text-[#111] [@media(max-height:840px)]:mt-3 [@media(max-height:840px)]:text-[24px]">{children}</p>
      {note ? <p className="mt-2 text-[14px] text-[#8b9096]">{note}</p> : null}
    </section>
  );
}

function ModuleHead({ title, sub, end }: { title: string; sub?: string; end?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex shrink-0 [@media(max-height:840px)]:mb-1.5 flex-wrap items-center gap-x-4 gap-y-2">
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

/** بلاطة رقم: اسم رمادي صغير وقيمة عريضة على درجة لون واحدة — وحدة مقروءة جنب أخواتها. */
function DefCol({ label, valueClassName = "", sharePct, children }: { label: string; valueClassName?: string; sharePct?: number; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-2 rounded-[12px] bg-[#f7f7f5] px-3.5 py-3 [@media(max-height:840px)]:px-3 [@media(max-height:840px)]:py-2">
      <dt className="truncate text-[13.5px] text-[#8b9096]">{label}</dt>
      <dd className={`whitespace-nowrap text-[21px] font-bold leading-none text-[#111] [@media(max-height:840px)]:text-[18px] ${valueClassName}`}>{children}</dd>
      {sharePct !== undefined ? (
        <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-[#e9e9e4]">
          <span className="block h-full rounded-full bg-[#111]" style={{ width: `${Math.max(2, Math.min(100, sharePct))}%` }} />
        </span>
      ) : null}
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
  const dead = deadAll.slice(0, 2);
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

  const outLines = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "OUT").length;
  const inLines = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "IN").length;
  const discountToday = invoices.reduce((s2, i) => s2 + i.discountPiasters, 0);
  const todayLabel = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const stockPiecesMg = position.stockByKarat.reduce((s, r) => s + r.netMg, 0);
  const totalStockMg = stockPiecesMg + position.looseByKarat.reduce((s, r) => s + r.netMg, 0);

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
    <div className="flex min-h-0 flex-1 flex-col gap-3 [@media(max-height:840px)]:gap-2.5">
      {/* شريط اليوم: تاريخ وفواتير حقيقية على البداية، وأكشن الكاشير على النهاية */}
      <header className="org-head flex shrink-0 flex-wrap items-center gap-3">
        <h1 className="sr-only">{m.dashboard.title}</h1>
        <span className="rounded-[11px] bg-white px-3.5 py-2 text-[14.5px] [@media(max-height:840px)]:py-1.5 font-semibold text-[#111] shadow-[0_1px_2px_rgba(35,38,43,0.03)]">
          {todayLabel}
        </span>
        <span className="rounded-[11px] bg-white px-3.5 py-2 text-[14.5px] [@media(max-height:840px)]:py-1.5 text-[#737373] shadow-[0_1px_2px_rgba(35,38,43,0.03)]">
          {m.closing.invoicesToday} <strong className="text-[#111]"><Count value={invoices.length} digits={digits} /></strong>
          <span className="mx-2 text-[#d8d8d2]">|</span>
          {m.dashboard.gramsOut} <strong className="text-[#111]"><Count value={outLines} digits={digits} /></strong> {m.common.pieces}
          <span className="mx-2 text-[#d8d8d2]">|</span>
          {m.dashboard.gramsIn} <strong className="text-[#111]"><Count value={inLines} digits={digits} /></strong> {m.common.pieces}
        </span>
        <Link href="/pos" className="btn-primary ms-auto !min-h-[42px] !px-5 [@media(max-height:840px)]:!min-h-[36px]">
          {m.dashboard.openPos}
        </Link>
      </header>

      <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4 [@media(max-height:840px)]:gap-2.5">
        <KpiSlab icon={<ArrowUpLeft size={24} strokeWidth={1.9} />}
          label={m.dashboard.gramsOut}
          note={<>{m.closing.invoicesToday} <Count value={invoices.length} digits={digits} /> · <Count value={outLines} digits={digits} /> {m.common.pieces}</>}
        >
          <Weight mg={gramsOutMg} digits={digits} />
        </KpiSlab>
        <KpiSlab icon={<ArrowDownLeft size={24} strokeWidth={1.9} />}
          label={m.dashboard.gramsIn}
          note={<><Count value={inLines} digits={digits} /> {m.common.pieces} {m.common.today}</>}
        >
          <Weight mg={gramsInMg} digits={digits} />
        </KpiSlab>
        <KpiSlab icon={<Hammer size={24} strokeWidth={1.9} />}
          label={m.dashboard.makingNet}
          note={<>{m.common.discount} <Money piasters={discountToday} digits={digits} /></>}
        >
          <Money piasters={makingToday} digits={digits} />
        </KpiSlab>
        <KpiSlab icon={<Wallet size={24} strokeWidth={1.9} />} label={m.dashboard.drawerCash} note={m.dashboard.drawerNote}>
          <Money piasters={drawer} digits={digits} />
        </KpiSlab>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1.12fr_0.88fr] [@media(max-height:840px)]:gap-2.5">
        {/* ── العمود الأول: المركز ثم التعادل ── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3 [@media(max-height:840px)]:gap-2.5">
          <section className="module flex min-h-0 flex-1 flex-col !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead
              title={m.dashboard.shopCenter}
              end={
                <Link href="/workshops" className="btn-ghost !min-h-9 !px-3.5 text-[14.5px]">
                  {m.nav.workshops}
                </Link>
              }
            />

            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-[34px] font-bold leading-none text-[#111] [@media(max-height:840px)]:text-[24px]">
                <Weight mg={position.netFineMg} digits={digits} />
              </span>
              <span className="text-[14.5px] text-[#8b9096]">
                {m.common.fineGrams} · {m.common.karat} <Count value={24} digits={digits} />
              </span>
              <span
                className={`ms-auto rounded-full px-3 py-1 text-[14px] font-bold ${
                  inBand ? "bg-[#e7f2ea] text-[#0a6b3f]" : "bg-[#f9e9e6] text-[#b42318]"
                }`}
              >
                {inBand ? m.dashboard.hedgeInBand : hedge.status === "SHORT" ? m.dashboard.hedgeShort : m.dashboard.hedgeLong}
              </span>
            </p>

            {/* المسطرة: نطاق الحدود أخضر، والمركز مؤشر أسود عليه */}
            <div className="mt-4 shrink-0 px-0.5 [@media(max-height:840px)]:mt-2.5">
              <div className="relative h-2.5 rounded-full bg-[#eeeeea]" role="img" aria-label={m.dashboard.hedgeBand}>
                <span
                  aria-hidden
                  className="absolute inset-y-0 rounded-full bg-[rgba(10,107,63,0.28)]"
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
              <div className="mt-1.5 flex items-baseline justify-between text-[13px] text-[#8b9096]">
                <span>
                  الأدنى <strong className="font-semibold text-[#555a61]"><Weight mg={settings.hedgeLowFineMg} digits={digits} unit={false} /></strong>
                </span>
                <span>
                  الأقصى <strong className="font-semibold text-[#555a61]"><Weight mg={settings.hedgeHighFineMg} digits={digits} unit={false} /></strong>
                </span>
              </div>
            </div>

            <dl className={`mt-3 grid flex-1 content-stretch gap-2.5 [@media(max-height:840px)]:mt-2.5 ${inBand ? "grid-cols-3" : "grid-cols-2 xl:grid-cols-4"}`}>
              <DefCol label={m.dashboard.ownedFine} sharePct={position.ownedFineMg > 0 ? (position.netFineMg / position.ownedFineMg) * 100 : 0}>
                <Weight mg={position.ownedFineMg} digits={digits} />
              </DefCol>
              <DefCol label={m.dashboard.owedFine} sharePct={position.ownedFineMg > 0 ? (position.owedFineMg / position.ownedFineMg) * 100 : 0}>
                <Weight mg={position.owedFineMg} digits={digits} />
              </DefCol>
              {inBand ? (
                <DefCol label={m.dashboard.hedgeHeadroom} sharePct={bandSpanMg > 0 ? (hedgeHeadroomMg / bandSpanMg) * 100 : 0}>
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

            <FormulaDetails
              lines={hedge.status !== "IN_BAND" ? [hedge.formula, m.dashboard.replacementFormula] : [hedge.formula]}
            />
          </section>

          <section className="module shrink-0 !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead
              title={m.dashboard.breakEven}
              sub={m.dashboard.breakEvenNote}
              end={
                breakEvenNeededMg > 0 ? (
                  <span className={`rounded-[10px] px-3 py-1.5 text-[19px] font-bold leading-none ${breakEvenRemainingMg > 0 ? "bg-[#f3f3f1] text-[#111]" : "bg-[#e7f2ea] text-[#0a6b3f]"}`}>
                    <Num>{formatPercentBps(breakEvenPctRaw * 100, { digits })}</Num>
                  </span>
                ) : null
              }
            />
            {breakEvenNeededMg > 0 ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className={`text-[15.5px] font-semibold ${breakEvenRemainingMg > 0 ? "text-[#111]" : "text-[#0a6b3f]"}`}>
                    {breakEvenRemainingMg > 0 ? m.dashboard.underBreakEven : m.dashboard.soldVsBreakEven}
                  </p>
                  {contributionAssumed ? <span className="text-[13.5px] text-[#8b9096]">{m.dashboard.breakEvenAssumed}</span> : null}
                </div>
                <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-[#eeeeea]" role="img" aria-label={m.dashboard.breakEven}>
                  <span
                    aria-hidden
                    className={`block h-full rounded-full ${breakEvenRemainingMg > 0 ? "bg-[#111]" : "bg-[#0a6b3f]"}`}
                    style={{ width: `${Math.min(breakEvenPctRaw, 100)}%` }}
                  />
                </div>
                <dl className="mt-2.5 grid grid-cols-3 gap-2.5">
                  <DefCol label={m.dashboard.breakEvenNeeded}>
                    <Weight mg={breakEvenNeededMg} digits={digits} />
                  </DefCol>
                  <DefCol label={m.dashboard.breakEvenSold}>
                    <Weight mg={gramsOutMg} digits={digits} />
                  </DefCol>
                  <DefCol
                    label={breakEvenRemainingMg > 0 ? m.dashboard.breakEvenRemaining : m.dashboard.breakEvenSurplus}
                    valueClassName={breakEvenRemainingMg > 0 ? "!text-[#b42318]" : "!text-[#0a6b3f]"}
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
        <div className="flex min-h-0 min-w-0 flex-col gap-3 [@media(max-height:840px)]:gap-2.5">
          <section className="module flex min-h-0 flex-1 flex-col !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead title="يحتاج تصرف" sub={m.common.today} />
            <div className="flex min-h-0 flex-1 flex-col">
              {actionRows.length === 0 ? (
                <p className="rounded-[12px] bg-[#e7f2ea] px-4 py-3 text-[16px] font-semibold text-[#0a6b3f]">{m.common.allGood}</p>
              ) : (
                <ul className="space-y-2 [@media(max-height:840px)]:space-y-1.5">
                  {actionRows.map((row) => (
                    <li key={row.label}>
                      <Link
                        href={row.href}
                        className="flex items-center gap-3 rounded-[12px] bg-[#f7f7f5] px-4 py-2.5 transition-colors hover:bg-[#f0f4f0] [@media(max-height:840px)]:py-1.5"
                      >
                        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-[#111]">{row.label}</span>
                        <span className="whitespace-nowrap text-[18px] font-bold text-[#111]">{row.value}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {deadAll.length > 0 ? (
                <div className="mt-auto pt-3 [@media(max-height:840px)]:pt-2">
                  <h3 className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[16px] font-bold text-[#111]">
                      {m.dashboard.deadStock} · <Count value={deadAll.length} digits={digits} /> {m.common.pieces}
                    </span>
                    <span className="ms-auto text-[15px] font-bold text-[#b42318]">
                      {m.dashboard.frozen} <Money piasters={deadFrozenPiasters} digits={digits} />
                    </span>
                  </h3>
                  <ul className="mt-1.5 space-y-1.5 [@media(max-height:840px)]:space-y-1">
                    {dead.map(({ piece, assessment }) => (
                      <li
                        key={piece.id}
                        className="flex items-center gap-3 rounded-[10px] bg-[#fbfbfa] px-3.5 py-1.5 [@media(max-height:840px)]:py-1"
                      >
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#111]" title={piece.name}>
                          {piece.name}
                          <span className="ms-2 text-[13px] font-medium text-[#8b9096]">
                            <Weight mg={piece.netMg} digits={digits} /> · <Count value={assessment!.ageDays} digits={digits} /> {m.dashboard.daysInShop}
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-[15.5px] font-bold text-[#111]">
                          <Money piasters={assessment!.frozenPiasters} digits={digits} />
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 truncate text-[13.5px] text-[#8b9096]">
                    تكلفة ركنتها في الشهر <strong className="font-semibold text-[#555a61]"><Money piasters={deadCarryingPiasters} digits={digits} /></strong>
                    {deadAll.length > dead.length ? (
                      <> · أقدم <Count value={dead.length} digits={digits} /> من <Count value={deadAll.length} digits={digits} /></>
                    ) : null}
                  </p>
                  <FormulaDetails lines={[deadAll[0].assessment!.formula]} />
                </div>
              ) : null}
            </div>
          </section>

          <section className="module shrink-0 !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead
              title={m.dashboard.stockByKarat}
              end={
                <Link href="/inventory" className="btn-ghost !min-h-9 !px-3.5 text-[14.5px]">
                  {m.dashboard.openInventory}
                </Link>
              }
            />
            {position.stockByKarat.length === 0 ? (
              <p className="rounded-[12px] bg-[#f7f7f5] px-4 py-3 text-[15px] text-[#737373]">{m.common.empty}</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {position.stockByKarat.map((r) => {
                    const shareBps = totalStockMg > 0 ? Math.round((r.netMg / totalStockMg) * 10_000) : 0;
                    return (
                      <li key={r.karat} className="flex items-center gap-3 rounded-[12px] bg-[#f7f7f5] px-4 py-2.5 [@media(max-height:840px)]:py-2">
                        <span className="shrink-0 rounded-[8px] bg-white px-2.5 py-0.5 text-[14px] font-bold text-[#111]">
                          {m.common.karat} <Count value={r.karat} digits={digits} />
                        </span>
                        <span className="shrink-0 text-[18px] font-bold leading-none text-[#111]">
                          <Weight mg={r.netMg} digits={digits} />
                        </span>
                        <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[#e9e9e4]" aria-hidden>
                          <span className="block h-full rounded-full bg-[#111]" style={{ width: `${shareBps / 100}%` }} />
                        </span>
                        <span className="shrink-0 text-[14px] font-semibold text-[#8b9096]">
                          <Num>{formatPercentBps(shareBps, { digits })}</Num>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2.5 flex flex-wrap items-baseline gap-x-3 text-[14px] [@media(max-height:840px)]:mt-2 text-[#8b9096]">
                  <span>
                    قطع <strong className="text-[16px] font-bold text-[#111]"><Weight mg={stockPiecesMg} digits={digits} /></strong>
                  </span>
                  <span>
                    بالسايب <strong className="text-[16px] font-bold text-[#111]"><Weight mg={totalStockMg} digits={digits} /></strong>
                  </span>
                  <span className="ms-auto">
                    <Count value={stockPieces.length} digits={digits} /> {m.common.pieces} متاحة للبيع
                  </span>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
