import Link from "next/link";
import { db, TENANT_ID } from "@/lib/infra/db";
import { getSettings, latestBoard } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import { formatDateTime, formatNumber, formatPricePerGram, type DigitStyle } from "@/lib/format";
import { Count, Num } from "@/components/num";
import { BoardAutoRefresh } from "./auto-refresh";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* شاشة الأسعار — لوحة واحدة مليانة تُقرأ من بعيد، مفيش هيرو أبيض فاضي:
   عيار ٢١ بطل وجواه الجنيه ونص الجنيه، وباقي العيارات أعمدة بنفس الوزن،
   وتحت تاريخ النسخ: كل نسخة بسعر بيع ٢١ وفرقها عن اللي قبلها.
   كل رقم جنبه فرقه عن النسخة اللي فاتت — الزبون يشوف الحركة مش الرقم بس.
   (div مش main عشان قاعدة main العامة ما تفرضش حشو الصفحات الداخلية.) */

type Line = { karat: number; sellPiastersPerGram: number; buyPiastersPerGram: number };

/** فرق السعر عن النسخة اللي فاتت: سهم ولون ورقم — من غير كلمة شرح. */
function Delta({ piasters, digits, className = "text-[20px]" }: { piasters: number; digits: DigitStyle; className?: string }) {
  if (piasters === 0) return <span className={`font-bold text-ink3 ${className}`}>ثابت</span>;
  const up = piasters > 0;
  return (
    <span className={`whitespace-nowrap font-bold ${up ? "text-primary-dark" : "text-warn"} ${className}`}>
      <span aria-hidden>{up ? "▲" : "▼"}</span>{" "}
      <Num>{formatPricePerGram(Math.abs(piasters), { digits })}</Num>
    </span>
  );
}

export default async function BoardPage() {
  const [settings, board, history] = await Promise.all([
    getSettings(),
    latestBoard(),
    db.priceBoard.findMany({
      where: { tenantId: TENANT_ID },
      orderBy: { version: "desc" },
      take: 7,
      include: { lines: true },
    }),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const hero = board?.lines.find((l) => l.karat === 21);
  const others = board ? board.lines.filter((l) => l.karat !== 21).sort((a, b) => b.karat - a.karat) : [];
  const prev = history.find((h) => board !== null && h.version < board.version) ?? null;
  const prevLine = (karat: number): Line | undefined => prev?.lines.find((l) => l.karat === karat);
  const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";
  // سعر مش بتاع النهاردة (بتوقيت القاهرة) لازم يصرخ قبل ما الزبون يبني عليه
  const cairoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  const stale = board !== null && cairoDay(board.createdAt) !== cairoDay(new Date());

  // تاريخ النسخ من الأقدم للأحدث عشان الفرق يتحسب عن اللي قبلها،
  // وأحدث نسخة في أول السطر (يمين) لأنها اللي شغالة دلوقتي.
  const historyAsc = [...history].reverse();
  const historyRows = historyAsc
    .map((h, i) => {
      const sell21 = h.lines.find((l) => l.karat === 21)?.sellPiastersPerGram ?? 0;
      const before = i > 0 ? (historyAsc[i - 1].lines.find((l) => l.karat === 21)?.sellPiastersPerGram ?? 0) : null;
      return { id: h.id, version: h.version, createdAt: h.createdAt, sell21, delta: before === null ? null : sell21 - before };
    })
    .reverse();
  const historyMaxSell = Math.max(0, ...historyRows.map((h) => h.sell21));

  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-[#f5f5f5] text-[#111]">
      <BoardAutoRefresh />
      <div className="mx-auto flex min-h-full w-full max-w-[1760px] flex-1 flex-col gap-4 px-5 py-5 sm:px-8 lg:px-10 lg:py-6">
        <header className="flex shrink-0 flex-wrap items-baseline gap-x-5 gap-y-2 rounded-[18px] bg-white px-8 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <h1 className="text-[32px] font-bold leading-tight max-sm:text-[26px]">
            {settings.shopName}
            <span className="ms-3 font-semibold text-ink3">{m.board.title}</span>
          </h1>
          <span className="text-[17px] font-semibold text-ink3">
            للجرام ({m.common.egp})
          </span>
          {isDemo ? <span className="text-[16px] font-bold text-warn">{m.demoBadge}</span> : null}
          {board ? (
            <span className="ms-auto flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className={`text-[16px] font-bold leading-snug ${stale ? "text-warn" : "text-ink"}`}>
                {formatDateTime(board.createdAt, { digits })}
              </span>
              <Link href="/" className="btn-ghost no-print !min-h-9 px-4 text-[15px]">
                {m.common.back}
              </Link>
            </span>
          ) : null}
        </header>

        {board && hero ? (
          <>
            {stale ? (
              <p
                role="alert"
                className="shrink-0 rounded-[14px] bg-[#fdecea] px-6 py-4 text-[24px] font-bold leading-snug text-warn max-sm:text-[19px]"
              >
                {m.board.notToday}
              </p>
            ) : null}

            <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              {/* البطل: عيار ٢١ — بيع وشراء والفرق والحركة، والجنيه تحت في نفس اللوحة */}
              <section
                className="flex min-h-0 flex-col overflow-hidden rounded-[18px] bg-white px-8 py-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-10"
                aria-label={`${m.common.karat} ٢١`}
              >
                <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                  <p className="whitespace-nowrap text-[44px] font-bold leading-tight max-sm:text-[34px]">
                    {m.common.karat} <Count value={21} digits={digits} />
                  </p>
                  <p className="text-[18px] font-semibold text-ink3">
                    الفرق{" "}
                    <span className="font-bold text-ink">
                      <Num>{formatPricePerGram(hero.sellPiastersPerGram - hero.buyPiastersPerGram, { digits })}</Num>
                    </span>
                  </p>
                </div>

                <div className="grid min-h-0 flex-1 gap-x-10 gap-y-6 py-5 sm:grid-cols-[1.25fr_1fr]">
                  <div className="flex min-w-0 flex-col justify-between gap-3">
                    <p className="text-[26px] font-bold leading-snug text-primary-dark">{m.common.sell}</p>
                    <p className="whitespace-nowrap font-bold leading-none" style={{ fontSize: "clamp(80px, min(10.5vw, 17vh), 196px)" }}>
                      <Num>{formatPricePerGram(hero.sellPiastersPerGram, { digits })}</Num>
                    </p>
                    {prevLine(21) ? (
                      <p className="flex flex-wrap items-baseline gap-x-3 text-[17px] font-semibold text-ink3">
                        عن {formatDateTime(prev!.createdAt, { digits })}
                        <Delta piasters={hero.sellPiastersPerGram - prevLine(21)!.sellPiastersPerGram} digits={digits} className="text-[26px]" />
                      </p>
                    ) : (
                      <span />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col justify-between gap-3">
                    <p className="text-[26px] font-bold leading-snug text-ink2">{m.common.buy}</p>
                    <p
                      className="whitespace-nowrap font-bold leading-none text-ink2"
                      style={{ fontSize: "clamp(60px, min(7.8vw, 12.5vh), 144px)" }}
                    >
                      <Num>{formatPricePerGram(hero.buyPiastersPerGram, { digits })}</Num>
                    </p>
                    {prevLine(21) ? (
                      <p className="flex flex-wrap items-baseline gap-x-3 text-[17px] font-semibold text-ink3">
                        عن {formatDateTime(prev!.createdAt, { digits })}
                        <Delta piasters={hero.buyPiastersPerGram - prevLine(21)!.buyPiastersPerGram} digits={digits} className="text-[26px]" />
                      </p>
                    ) : (
                      <span />
                    )}
                  </div>
                </div>

                {/* الجنيه ونص الجنيه — من سعر ٢١ نفسه، سطرين بنفس الوزن */}
                <div className="grid shrink-0 gap-x-10 border-t border-[#f0f0f0] sm:grid-cols-2">
                  {[
                    { label: m.priceStrip.coin, grams: 8 },
                    { label: "نص جنيه", grams: 4 },
                  ].map((coin) => (
                    <div key={coin.label} className="flex flex-wrap items-baseline gap-x-5 gap-y-1 py-4">
                      <p className="text-[26px] font-bold leading-snug">
                        {coin.label}
                        <span className="ms-2 text-[16px] font-semibold text-ink3">
                          <Num>{formatNumber(coin.grams, { digits })}</Num> {m.common.gram}
                        </span>
                      </p>
                      <p className="ms-auto whitespace-nowrap text-end">
                        <span className="me-2 align-middle text-[18px] font-bold text-primary-dark">{m.common.sell}</span>
                        <span className="font-bold leading-none" style={{ fontSize: "clamp(30px, 4.2vh, 46px)" }}>
                          <Num>{formatPricePerGram(hero.sellPiastersPerGram * coin.grams, { digits })}</Num>
                        </span>
                        <span className="mt-1 block whitespace-nowrap text-[19px] font-bold leading-none text-ink2">
                          {m.common.buy}{" "}
                          <Num>{formatPricePerGram(hero.buyPiastersPerGram * coin.grams, { digits })}</Num>
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* باقي العيارات: كل عيار لوحة بنفس الوزن — بيع وشراء وفرق وحركة */}
              <div className="grid min-h-0 gap-4" style={{ gridTemplateRows: `repeat(${Math.max(others.length, 1)}, minmax(0, 1fr))` }}>
                {others.map((l) => {
                  const before = prevLine(l.karat);
                  return (
                    <section
                      key={l.karat}
                      className="flex min-h-0 flex-col justify-between gap-2 overflow-hidden rounded-[18px] bg-white px-8 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                      aria-label={`${m.common.karat} ${l.karat}`}
                    >
                      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                        <p className="whitespace-nowrap text-[32px] font-bold leading-tight">
                          {m.common.karat} <Count value={l.karat} digits={digits} />
                        </p>
                        <p className="text-[16px] font-semibold text-ink3">
                          الفرق{" "}
                          <span className="font-bold text-ink">
                            <Num>{formatPricePerGram(l.sellPiastersPerGram - l.buyPiastersPerGram, { digits })}</Num>
                          </span>
                        </p>
                        {before ? (
                          <span className="ms-auto">
                            <Delta piasters={l.sellPiastersPerGram - before.sellPiastersPerGram} digits={digits} />
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-end gap-x-10 gap-y-2">
                        <p className="whitespace-nowrap">
                          <span className="me-2 align-middle text-[19px] font-bold text-primary-dark">{m.common.sell}</span>
                          <span className="font-bold leading-none" style={{ fontSize: "clamp(40px, 6.6vh, 72px)" }}>
                            <Num>{formatPricePerGram(l.sellPiastersPerGram, { digits })}</Num>
                          </span>
                        </p>
                        <p className="whitespace-nowrap">
                          <span className="me-2 align-middle text-[19px] font-bold text-ink2">{m.common.buy}</span>
                          <span className="font-bold leading-none text-ink2" style={{ fontSize: "clamp(32px, 5vh, 54px)" }}>
                            <Num>{formatPricePerGram(l.buyPiastersPerGram, { digits })}</Num>
                          </span>
                        </p>
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>

            {/* تاريخ النسخ: سعر بيع ٢١ في كل نسخة وفرقه عن اللي قبلها */}
            {historyRows.length > 1 ? (
              <section
                className="shrink-0 rounded-[18px] bg-white px-8 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                aria-label={`${m.common.karat} ٢١ — ${m.common.sell}`}
              >
                <div className="flex flex-wrap items-baseline gap-x-4">
                  <h2 className="text-[18px] font-bold">
                    {m.common.karat} <Count value={21} digits={digits} /> · {m.common.sell}
                  </h2>
                  <span className="text-[15px] font-semibold text-ink3">آخر النسخ</span>
                </div>
                <ol className="mt-2 flex flex-wrap gap-x-8">
                  {historyRows.map((h, i) => (
                    <li
                      key={h.id}
                      className={`min-w-[220px] flex-1 border-t border-[#f0f0f0] py-3 ${i === 0 ? "font-bold" : ""}`}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="whitespace-nowrap text-[15px] font-semibold text-ink3">
                          {formatDateTime(h.createdAt, { digits })}
                        </span>
                        {h.delta !== null ? <Delta piasters={h.delta} digits={digits} className="text-[19px]" /> : null}
                      </span>
                      <span className={`mt-1 block whitespace-nowrap text-[34px] leading-tight ${i === 0 ? "font-bold" : "font-bold text-ink2"}`}>
                        <Num>{formatPricePerGram(h.sell21, { digits })}</Num>
                      </span>
                      <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#eeeeea]">
                        <span
                          className={`block h-full rounded-full ${i === 0 ? "bg-primary" : "bg-[#c9c9c9]"}`}
                          style={{ width: `${historyMaxSell > 0 ? Math.max(4, (h.sell21 / historyMaxSell) * 100) : 0}%` }}
                        />
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </>
        ) : (
          <section className="grid flex-1 place-items-center py-16">
            <div className="w-full max-w-[560px] rounded-[18px] bg-white px-8 py-14 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <p className="text-[40px] font-bold leading-tight text-warn">{m.common.stalePrice}</p>
              <p className="mt-3 text-[19px] font-semibold leading-relaxed text-ink2">اسأل قبل ما تشتري</p>
              <Link href="/" className="btn-ghost no-print mt-8 px-6 text-[16px]">
                {m.common.back}
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
