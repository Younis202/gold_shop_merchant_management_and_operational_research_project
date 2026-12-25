import Link from "next/link";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import {
  boardPrice,
  cairoDayKey,
  drawerBreakdown,
  getSettings,
  goldPosition,
  latestBoard,
  previousBoard,
  orSnapshot,
  receivablesPiasters,
  todayInvoices,
} from "@/lib/infra/queries";
import { assessDeadStock, assessHedge, breakEvenGramsPerDay, decomposeProfit, isKarat } from "@/lib/domain/gold";
import { forecastDailyGrams, quoteStats } from "@/lib/domain/or";
import { shiftDayKey } from "@/lib/domain/closing";
import { messages } from "@/lib/i18n";
import { formatPercentBps, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";
import { ArrowUpLeft, ArrowDownLeft, Hammer, Wallet } from "lucide-react";

const m = messages("ar");
export const dynamic = "force-dynamic";

/** «الحساب بيتم إزاي؟» مرة واحدة تحت الشاشة كلها — مش سطر رمادي مكرر في كل لوحة.
 *  الفتح بيطفو فوق اللوحات، فمفيش حاجة بتتزاحم ولا بتتقص. */
function FormulaPopover({ groups }: { groups: { title: string; lines: string[] }[] }) {
  return (
    <details className="group relative -mt-1 shrink-0 self-start">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 px-1 text-[15px] font-medium text-[#737373] transition-colors duration-150 hover:text-[#111] [&::-webkit-details-marker]:hidden">
        {m.common.formula}
        <span aria-hidden className="text-[14px] transition-transform duration-150 group-open:rotate-180">▾</span>
      </summary>
      <div className="absolute bottom-full start-0 z-20 mb-2 max-h-[min(420px,70dvh)] w-[min(560px,92vw)] space-y-4 overflow-y-auto rounded-[18px] bg-white p-5 shadow-[0_12px_40px_rgba(0,0,0,0.16)]">
        {groups.map((g) => (
          <div key={g.title}>
            <h3 className="text-[15px] font-bold text-[#111]">{g.title}</h3>
            <div className="mt-1 space-y-1 text-[15px] leading-relaxed text-[#3f3f3f]">
              {g.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

/** لوح KPI: عنوان وأيقونة فوق، قيمة كبيرة، وسطر حقيقي يفسّرها وشريط بمقياسها —
 *  اللوح مليان من أوله لآخره، مفيش نص فاضي تحت الرقم. */
function KpiSlab({
  label,
  icon,
  sub,
  barPct,
  barClassName = "bg-[#111]",
  children,
}: {
  label: string;
  icon: React.ReactNode;
  sub: React.ReactNode;
  barPct: number;
  barClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="kpi-slab flex min-w-0 flex-col rounded-[8px] bg-white p-3.5 shadow-none [@media(max-height:840px)]:p-3">
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold text-[#555a61]">{label}</h2>
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-[#f7f7f5] text-[#111]">{icon}</span>
      </div>
      <p className="mt-1.5 whitespace-nowrap text-[34px] font-bold leading-none text-[#111] [@media(max-height:960px)]:text-[29px]">{children}</p>
      <p className="mb-3 mt-2.5 flex flex-wrap items-baseline gap-x-2 text-[14.5px] font-medium leading-snug text-[#737373] [@media(max-height:960px)]:mb-2 [@media(max-height:960px)]:mt-1.5">{sub}</p>
      <span aria-hidden className="mt-auto block h-1.5 overflow-hidden rounded-full bg-[#eeeeea]">
        <span className={`block h-full rounded-full ${barClassName}`} style={{ width: `${Math.max(0, Math.min(100, barPct))}%` }} />
      </span>
    </section>
  );
}

function ModuleHead({ title, sub, end }: { title: string; sub?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex shrink-0 [@media(max-height:840px)]:mb-1.5 flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="text-[19px] font-bold text-[#111]">{title}</h2>
      {sub ? <span className="text-[14.5px] text-[#737373]">{sub}</span> : null}
      {end ? <div className="ms-auto flex items-center gap-3">{end}</div> : null}
    </div>
  );
}

/** بلاطة رقم: اسم رمادي صغير وقيمة عريضة على درجة لون واحدة — وحدة مقروءة جنب أخواتها. */
function DefCol({ label, valueClassName = "", sharePct, children }: { label: string; valueClassName?: string; sharePct?: number; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-2.5 rounded-[12px] bg-[#f7f7f5] px-3.5 py-3 [@media(max-height:840px)]:px-3 [@media(max-height:840px)]:py-2">
      <dt className="truncate text-[14.5px] text-[#8b9096]">{label}</dt>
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
  const [settings, board, position, invoices, receivables, orData] = await Promise.all([
    getSettings(),
    latestBoard(),
    goldPosition(),
    todayInvoices(),
    receivablesPiasters(),
    orSnapshot(),
  ]);
  const forecast = forecastDailyGrams(orData.dayGrams, 0.2, shiftDayKey(cairoDayKey(), -1));
  const quotes30 = quoteStats(orData.quotes);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const drawerInfo = await drawerBreakdown();
  const drawer = drawerInfo.expectedPiasters;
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

  // سطور الـKPI الحقيقية: كل رقم كبير تحته تركيبه، مش فراغ.
  const outLines = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "OUT");
  const inLines = invoices.flatMap((i) => i.lines).filter((l) => l.direction === "IN");
  const makingGross = outLines.reduce((s, l) => s + l.makingPiasters, 0);
  const discountToday = invoices.reduce((s, i) => s + i.discountPiasters, 0);
  const netGramsMg = gramsOutMg - gramsInMg;
  const drawerNetPiasters = drawerInfo.movementsPiasters - drawerInfo.expensesPiasters;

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
  // Totals cover every dead piece; only the oldest few are listed —
  // three rows keep the action module inside its fixed shell height.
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

  const stockPiecesMg = position.stockByKarat.reduce((s, r) => s + r.netMg, 0);
  const looseMg = position.looseByKarat.reduce((s, r) => s + r.netMg, 0);
  const totalStockMg = stockPiecesMg + looseMg;
  // قيمة المخزون بسعر شراء النهاردة — الوزن لوحده ما بيقولش الفلوس المحبوسة فين.
  const stockValuePiasters = (netMg: number, karat: 24 | 21 | 18 | 14) =>
    Math.round((netMg * boardPrice(board, karat, "buy")) / 1000);
  const looseValuePiasters = position.looseByKarat.reduce((s, r) => s + stockValuePiasters(r.netMg, r.karat), 0);
  const totalStockValuePiasters =
    position.stockByKarat.reduce((s, r) => s + stockValuePiasters(r.netMg, r.karat), 0) + looseValuePiasters;
  const totalStockPieces = position.stockByKarat.reduce((s, r) => s + r.pieces, 0);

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
    actionRows.push({ label: m.dashboard.receivables, value: <Money piasters={receivables} digits={digits} />, href: "/customers" });
  if (quotes30.open > 0)
    actionRows.push({
      label: "سؤال سعر لسه مفتوح",
      value: (
        <>
          <Count value={quotes30.open} digits={digits} />
        </>
      ),
      href: "/pos",
    });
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
    <div className="flex h-full min-h-0 w-full flex-1 flex-col gap-3 [@media(max-height:840px)]:gap-2.5">
      {/* شريط اليوم: تاريخ وفواتير حقيقية على البداية، وأكشن الكاشير على النهاية */}

      <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4 [@media(max-height:840px)]:gap-2.5">
        <KpiSlab
          icon={<ArrowUpLeft size={22} strokeWidth={1.9} className="text-[#0a6b3f]" />}
          label={m.dashboard.gramsOut}
          barPct={breakEvenNeededMg > 0 ? (gramsOutMg / breakEvenNeededMg) * 100 : 0}
          barClassName={breakEvenRemainingMg > 0 ? "bg-[#111]" : "bg-[#0a6b3f]"}
          sub={
            <>
              <span>
                <Count value={invoices.length} digits={digits} /> فاتورة · <Count value={outLines.length} digits={digits} /> سطر
              </span>
              {breakEvenNeededMg > 0 ? (
                <span className="ms-auto font-bold text-[#555a61]">
                  <Num>{formatPercentBps(breakEvenPctRaw * 100, { digits })}</Num> من التعادل
                </span>
              ) : null}
            </>
          }
        >
          <Weight mg={gramsOutMg} digits={digits} />
        </KpiSlab>
        <KpiSlab
          icon={<ArrowDownLeft size={22} strokeWidth={1.9} className="text-[#9a5a12]" />}
          label={m.dashboard.gramsIn}
          barPct={gramsOutMg > 0 ? (gramsInMg / gramsOutMg) * 100 : gramsInMg > 0 ? 100 : 0}
          barClassName="bg-[#c9a94e]"
          sub={
            <>
              <span>
                <Count value={inLines.length} digits={digits} /> سطر كسر واستبدال
              </span>
              <span className="ms-auto font-bold text-[#555a61]">
                صافي {netGramsMg >= 0 ? "خارج" : "داخل"} <Weight mg={Math.abs(netGramsMg)} digits={digits} />
              </span>
            </>
          }
        >
          <Weight mg={gramsInMg} digits={digits} />
        </KpiSlab>
        <KpiSlab
          icon={<Hammer size={22} strokeWidth={1.9} />}
          label={m.dashboard.makingNet}
          barPct={makingGross > 0 ? (makingToday / makingGross) * 100 : 0}
          sub={
            <>
              {discountToday > 0 ? (
                <span>
                  قبل الخصم <Money piasters={makingGross} digits={digits} unit={false} /> · خصم{" "}
                  <Money piasters={discountToday} digits={digits} unit={false} />
                </span>
              ) : (
                <span>
                  دمغة وضريبة <Money piasters={damghaVatToday} digits={digits} unit={false} />
                </span>
              )}
              {gramsOutMg > 0 ? (
                <span className="ms-auto font-bold text-[#555a61]">
                  <Money piasters={Math.round((makingToday / gramsOutMg) * 1000)} digits={digits} unit={false} />/ج
                </span>
              ) : null}
            </>
          }
        >
          <Money piasters={makingToday} digits={digits} />
        </KpiSlab>
        <KpiSlab
          icon={<Wallet size={22} strokeWidth={1.9} />}
          label={m.dashboard.drawerCash}
          barPct={drawer > 0 ? (drawerInfo.openingPiasters / drawer) * 100 : 0}
          sub={
            <>
              <span>
                أول اليوم <Money piasters={drawerInfo.openingPiasters} digits={digits} unit={false} />
              </span>
              <span className={`ms-auto font-bold ${drawerNetPiasters >= 0 ? "text-[#0a6b3f]" : "text-[#b42318]"}`}>
                حركة <Money piasters={drawerNetPiasters} digits={digits} unit={false} sign={drawerNetPiasters >= 0 ? "+" : "−"} />
              </span>
            </>
          }
        >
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
              <span className={`text-[34px] font-bold leading-none [@media(max-height:840px)]:text-[24px] ${inBand ? "text-[#0a6b3f]" : "text-[#b42318]"}`}>
                <Weight mg={position.netFineMg} digits={digits} />
              </span>
              <span className="rounded-[8px] bg-[#f3f3f1] px-2.5 py-1 text-[14px] font-bold text-[#555a61]">
                صافي <Count value={24} digits={digits} />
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
              <div className="relative mt-1.5 h-5 text-[14.5px] text-[#8b9096]">
                <span className="absolute whitespace-nowrap" style={{ insetInlineStart: `${rulerPct(settings.hedgeLowFineMg)}%`, transform: "translateX(50%)" }}>
                  <strong className="font-semibold text-[#555a61]"><Weight mg={settings.hedgeLowFineMg} digits={digits} unit={false} /></strong>
                </span>
                <span className="absolute whitespace-nowrap" style={{ insetInlineStart: `${rulerPct(settings.hedgeHighFineMg)}%`, transform: "translateX(50%)" }}>
                  <strong className="font-semibold text-[#555a61]"><Weight mg={settings.hedgeHighFineMg} digits={digits} unit={false} /></strong>
                </span>
              </div>
            </div>

            {/* تركيب المركز: كل جرام صافي مكانه فين — قطع وكسر وعند الورش،
                ناقص اللي علينا، يساوي الصافي اللي فوق. كشف حساب مش كروت. */}
            <dl className="mt-3 flex flex-1 flex-col justify-between gap-1 [@media(max-height:840px)]:mt-2">
              {[
                { label: "قطع في المحل", mg: position.stockFineMg, sign: "+" },
                { label: "كسر", mg: position.looseFineMg, sign: "+" },
                { label: "عند الورش", mg: position.atWorkshopsFineMg, sign: "+" },
              ].map((r) => (
                <div key={r.label} className="flex items-baseline gap-3 rounded-[10px] bg-[#f7f7f5] px-4 py-2">
                  <dt className="flex-1 text-[15.5px] font-medium text-[#555a61]">{r.label}</dt>
                  <dd className="text-[19px] font-bold leading-none text-[#111]">
                    <span className="text-[#0a6b3f]">{r.sign}</span> <Weight mg={r.mg} digits={digits} />
                  </dd>
                  <dd className="w-[64px] text-end text-[14.5px] font-semibold text-[#8b9096]">
                    <Num>{formatPercentBps(position.ownedFineMg > 0 ? Math.round((r.mg / position.ownedFineMg) * 10000) : 0, { digits })}</Num>
                  </dd>
                </div>
              ))}
              <div className="flex items-baseline gap-3 px-4 py-1.5">
                <dt className="flex-1 text-[15.5px] font-bold text-[#111]">{m.dashboard.ownedFine}</dt>
                <dd className="text-[20px] font-bold leading-none text-[#111]"><Weight mg={position.ownedFineMg} digits={digits} /></dd>
                <dd className="w-[64px]" />
              </div>
              <div className="flex items-baseline gap-3 rounded-[10px] bg-[#f7f7f5] px-4 py-2">
                <dt className="flex-1 text-[15.5px] font-medium text-[#555a61]">علينا {m.dashboard.owedFine} والموردين</dt>
                <dd className="text-[19px] font-bold leading-none text-[#b42318]">
                  − <Weight mg={position.owedFineMg} digits={digits} />
                </dd>
                <dd className="w-[64px] text-end text-[14.5px] font-semibold text-[#8b9096]">
                  <Num>{formatPercentBps(position.ownedFineMg > 0 ? Math.round((position.owedFineMg / position.ownedFineMg) * 10000) : 0, { digits })}</Num>
                </dd>
              </div>
              <div className="flex items-baseline gap-3 border-t-2 border-[#111] px-4 pb-1 pt-2">
                <dt className="flex-1 text-[16px] font-bold text-[#111]">الصافي</dt>
                <dd className={`text-[22px] font-bold leading-none ${inBand ? "text-[#0a6b3f]" : "text-[#b42318]"}`}>
                  <Weight mg={position.netFineMg} digits={digits} />
                </dd>
                <dd className="w-[120px] whitespace-nowrap text-end text-[14.5px] font-bold text-[#555a61]">
                  {inBand ? (
                    <>هامش <Weight mg={hedgeHeadroomMg} digits={digits} unit={false} /></>
                  ) : (
                    <>{hedge.status === "SHORT" ? m.dashboard.hedgeGap : m.dashboard.hedgeExcess} <Weight mg={hedge.gapFineMg} digits={digits} unit={false} /></>
                  )}
                </dd>
              </div>
              {!inBand ? (
                <p className="px-4 text-[15px] font-semibold text-[#555a61]">
                  {hedge.status === "SHORT" ? m.dashboard.replacementCost : m.dashboard.hedgeExcessValue}:{" "}
                  <span className="font-bold text-[#111]"><Money piasters={hedge.replacementCostPiasters} digits={digits} /></span>
                  {" "}بسعر شراء النهاردة
                </p>
              ) : null}
            </dl>

          </section>

          <section className="module shrink-0 !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead
              title={m.dashboard.breakEven}
              sub={contributionAssumed ? m.dashboard.breakEvenAssumed : undefined}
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
                <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-[#eeeeea]" role="img" aria-label={m.dashboard.breakEven}>
                  <span
                    aria-hidden
                    className={`block h-full rounded-full ${breakEvenRemainingMg > 0 ? "bg-[#111]" : "bg-[#0a6b3f]"}`}
                    style={{ width: `${Math.min(breakEvenPctRaw, 100)}%` }}
                  />
                </div>
                <dl className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <DefCol label={`${m.dashboard.breakEvenNeeded} / ${m.dashboard.daysInShop}`}>
                    <Weight mg={breakEvenNeededMg} digits={digits} />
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
            <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-[#f0f0f0] pt-2.5 text-[15px] font-semibold text-ink2">
              <span>
                عروض ٣٠ يوم <Count value={quotes30.quotes} digits={digits} />
                {quotes30.open > 0 ? (
                  <> · مفتوح <Count value={quotes30.open} digits={digits} /></>
                ) : null}
                {quotes30.conversionBps !== null ? (
                  <> · تحويل <Num>{formatPercentBps(quotes30.conversionBps, { digits })}</Num></>
                ) : null}
                {quotes30.topReason ? <> · أكتر سبب: {quotes30.topReason}</> : null}
              </span>
              <span className="ms-auto">
                {forecast.ready ? (
                  <>
                    طلب متوقع <Weight mg={forecast.dailyMg} digits={digits} />/يوم · أسبوع{" "}
                    <Weight mg={forecast.weeklyMg} digits={digits} />
                  </>
                ) : (
                  <>
                    التنبؤ لسه بيجمع: <Count value={forecast.sellingDays} digits={digits} />/
                    <Count value={forecast.neededSellingDays} digits={digits} /> يوم بيع
                  </>
                )}
              </span>
            </div>
          </section>
        </div>

        {/* ── العمود الثاني: محتاج تصرف ثم المخزون ── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3 [@media(max-height:840px)]:gap-2.5">
          <section className="module flex min-h-0 flex-1 flex-col overflow-hidden !px-5 !py-3 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2">
            <ModuleHead title="يحتاج تصرف" />
            <div className="scroll-afford flex min-h-0 flex-1 flex-col overflow-y-auto">
              {actionRows.length === 0 ? (
                <p aria-label={m.common.allGood} className="grid flex-1 place-items-center"><span aria-hidden className="grid h-14 w-14 place-items-center rounded-full bg-[#e7f2ea] text-[26px] font-bold text-[#0a6b3f]">✓</span></p>
              ) : (
                <ul className="space-y-1.5 [@media(max-height:840px)]:space-y-1">
                  {actionRows.map((row) => (
                    <li key={row.label}>
                      <Link
                        href={row.href}
                        className="flex items-center gap-3 rounded-[12px] bg-[#f7f7f5] px-4 py-1 transition-colors hover:bg-[#f0f4f0]"
                      >
                        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-[#111]">{row.label}</span>
                        <span className="whitespace-nowrap text-[18px] font-bold text-[#111]">{row.value}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {deadAll.length > 0 ? (
                <div className="pt-2.5 [@media(max-height:840px)]:pt-1.5">
                  <h3 className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[16px] font-bold text-[#111]">
                      {m.dashboard.deadStock} · <Count value={deadAll.length} digits={digits} /> {m.common.pieces}
                    </span>
                    <span className="ms-auto text-[15px] font-bold text-[#b42318]">
                      {m.dashboard.frozen} <Money piasters={deadFrozenPiasters} digits={digits} />
                      <span className="ms-3 text-[14px] font-semibold text-[#737373]">
                        {m.dashboard.carryingCost} <Money piasters={deadCarryingPiasters} digits={digits} />
                      </span>
                    </span>
                  </h3>
                  <ul className="mt-1 space-y-1 [@media(max-height:840px)]:space-y-0.5">
                    {dead.map(({ piece, assessment }) => (
                      <li
                        key={piece.id}
                        className="flex items-center gap-3 rounded-[10px] bg-[#fbfbfa] px-3.5 py-1 [@media(max-height:840px)]:py-0.5"
                      >
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#111]" title={piece.name}>
                          {piece.name}
                          <span className="ms-2 text-[14.5px] font-medium text-[#737373]">
                            <Count value={assessment!.ageDays} digits={digits} /> {m.dashboard.daysInShop}
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-[15.5px] font-bold text-[#111]">
                          <Money piasters={assessment!.frozenPiasters} digits={digits} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>

          <section className="module shrink-0 !px-5 !py-3.5 [@media(max-height:840px)]:!px-4 [@media(max-height:840px)]:!py-2.5">
            <ModuleHead
              title={m.dashboard.stockByKarat}
              sub={
                position.reservedMg > 0 || position.custodyFineMg > 0 ? (
                  <>
                    {position.reservedMg > 0 ? (
                      <>
                        {m.dashboard.reserved} <Weight mg={position.reservedMg} digits={digits} />
                      </>
                    ) : null}
                    {position.reservedMg > 0 && position.custodyFineMg > 0 ? " · " : null}
                    {position.custodyFineMg > 0 ? (
                      <>
                        {m.dashboard.custody} <Weight mg={position.custodyFineMg} digits={digits} /> صافي{" "}
                        <Count value={24} digits={digits} />
                      </>
                    ) : null}
                  </>
                ) : undefined
              }
              end={
                <Link href="/inventory" aria-label={m.dashboard.openInventory} className="btn-ghost !min-h-9 !px-3.5 text-[16px]">
                  <span aria-hidden>←</span>
                </Link>
              }
            />
            {position.stockByKarat.length === 0 && looseMg === 0 ? (
              <p className="rounded-[12px] bg-[#f7f7f5] px-4 py-3 text-[15px] text-[#737373]">{m.common.empty}</p>
            ) : (
              <>
                {/* كل عيار: وزن وقطع ونصيب من الكل وقيمته بسعر شراء النهاردة */}
                <ul className="space-y-1.5">
                  {position.stockByKarat.map((r) => {
                    const shareBps = totalStockMg > 0 ? Math.round((r.netMg / totalStockMg) * 10_000) : 0;
                    return (
                      <li
                        key={r.karat}
                        className="grid grid-cols-[128px_118px_minmax(0,1fr)_132px] items-center gap-3 rounded-[12px] bg-[#f7f7f5] px-4 py-2 max-sm:grid-cols-[104px_104px_minmax(0,1fr)] [@media(max-height:840px)]:py-1.5"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="w-fit shrink-0 rounded-[8px] bg-white px-2.5 py-0.5 text-center text-[15px] font-bold text-[#111]">
                            <Count value={r.karat} digits={digits} />
                          </span>
                          <span className="whitespace-nowrap text-[13.5px] font-medium text-[#737373]">
                            <Count value={r.pieces} digits={digits} /> {m.common.pieces}
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-end text-[20px] font-bold leading-none text-[#111]">
                          <Weight mg={r.netMg} digits={digits} />
                        </span>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[#e9e9e4]" aria-hidden>
                            <span className="block h-full rounded-full bg-[#111]" style={{ width: `${shareBps / 100}%` }} />
                          </span>
                          <span className="w-[58px] shrink-0 whitespace-nowrap text-[14px] font-semibold text-[#737373]">
                            <Num>{formatPercentBps(shareBps, { digits })}</Num>
                          </span>
                        </span>
                        <span className="whitespace-nowrap text-end text-[16px] font-bold leading-none text-[#555a61] max-sm:hidden">
                          <Money piasters={stockValuePiasters(r.netMg, r.karat)} digits={digits} unit={false} />
                        </span>
                      </li>
                    );
                  })}
                  {looseMg > 0 ? (
                    <li className="grid grid-cols-[128px_118px_minmax(0,1fr)_132px] items-center gap-3 rounded-[12px] bg-[#f7f7f5] px-4 py-2 max-sm:grid-cols-[104px_104px_minmax(0,1fr)] [@media(max-height:840px)]:py-1.5">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="w-fit shrink-0 rounded-[8px] bg-white px-2.5 py-0.5 text-center text-[15px] font-bold text-[#111]">كسر</span>
                        <span className="whitespace-nowrap text-[13.5px] font-medium text-[#737373]">
                          {position.looseByKarat
                            .slice()
                            .sort((a, b) => b.karat - a.karat)
                            .map((r, i) => (
                              <span key={r.karat}>
                                {i > 0 ? " · " : ""}
                                <Count value={r.karat} digits={digits} />
                              </span>
                            ))}
                        </span>
                      </span>
                      <span className="whitespace-nowrap text-end text-[20px] font-bold leading-none text-[#111]">
                        <Weight mg={looseMg} digits={digits} />
                      </span>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[#e9e9e4]" aria-hidden>
                          <span
                            className="block h-full rounded-full bg-[#c9a94e]"
                            style={{ width: `${totalStockMg > 0 ? (looseMg / totalStockMg) * 100 : 0}%` }}
                          />
                        </span>
                        <span className="w-[58px] shrink-0 whitespace-nowrap text-[14px] font-semibold text-[#737373]">
                          <Num>{formatPercentBps(totalStockMg > 0 ? Math.round((looseMg / totalStockMg) * 10_000) : 0, { digits })}</Num>
                        </span>
                      </span>
                      <span className="whitespace-nowrap text-end text-[16px] font-bold leading-none text-[#555a61] max-sm:hidden">
                        <Money piasters={looseValuePiasters} digits={digits} unit={false} />
                      </span>
                    </li>
                  ) : null}
                </ul>
                <div className="mt-2.5 grid grid-cols-[128px_118px_minmax(0,1fr)_132px] items-baseline gap-3 border-t-2 border-[#111] px-4 pt-2.5 max-sm:grid-cols-[64px_104px_minmax(0,1fr)]">
                  <span className="flex items-baseline gap-2.5 text-[15px] font-bold text-[#111]">
                    {m.common.total}
                    <span className="whitespace-nowrap text-[13.5px] font-medium text-[#737373]">
                      <Count value={totalStockPieces} digits={digits} /> {m.common.pieces}
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-end text-[19px] font-bold leading-none text-[#111]">
                    <Weight mg={totalStockMg} digits={digits} />
                  </span>
                  <span className="whitespace-nowrap text-[14px] font-semibold text-[#737373]">بسعر الشراء</span>
                  <span className="whitespace-nowrap text-end text-[17px] font-bold leading-none text-[#111] max-sm:hidden">
                    <Money piasters={totalStockValuePiasters} digits={digits} />
                  </span>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      <FormulaPopover
        groups={[
          {
            title: m.dashboard.shopCenter,
            lines: hedge.status !== "IN_BAND" ? [hedge.formula, m.dashboard.replacementFormula] : [hedge.formula],
          },
          { title: m.dashboard.breakEven, lines: [breakEven.formula] },
          ...(deadAll.length > 0 ? [{ title: m.dashboard.deadStock, lines: [deadAll[0].assessment!.formula] }] : []),
        ]}
      />
    </div>
  );
}
