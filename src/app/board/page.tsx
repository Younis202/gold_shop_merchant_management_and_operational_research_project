import Link from "next/link";
import { getSettings, latestBoard } from "@/lib/infra/queries";
import { messages } from "@/lib/i18n";
import { formatDateTime, formatNumber, formatPricePerGram, type DigitStyle } from "@/lib/format";
import { Count, Num } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* شاشة الأسعار — شاشة محل تُقرأ من بعيد: عيار ٢١ بطل بأكبر رقمين في الصفحة
   (بيع ثم شراء)، جنيه الدهب سطر، وباقي العيارات جدول. بلا زخرفة.
   (div مش main عشان قاعدة main العامة ما تفرضش حشو الصفحات الداخلية.) */
export default async function BoardPage() {
  const [settings, board] = await Promise.all([getSettings(), latestBoard()]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const hero = board?.lines.find((l) => l.karat === 21);
  const others = board ? board.lines.filter((l) => l.karat !== 21).sort((a, b) => b.karat - a.karat) : [];
  const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";
  // سعر مش بتاع النهاردة (بتوقيت القاهرة) لازم يصرخ قبل ما الزبون يبني عليه
  const cairoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  const stale = board !== null && cairoDay(board.createdAt) !== cairoDay(new Date());

  return (
    <div className="h-dvh overflow-y-auto bg-[#f5f5f5] text-[#111]">
      <div className="mx-auto flex min-h-full w-full max-w-[1560px] flex-col gap-5 px-6 py-7 sm:px-10 lg:px-14 lg:py-9">
        <header className="flex flex-wrap items-baseline gap-x-5 gap-y-2 rounded-[18px] bg-white px-8 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <h1 className="text-[32px] font-bold leading-tight max-sm:text-[26px]">
            {settings.shopName}
            <span className="ms-3 font-semibold text-ink3">{m.board.title}</span>
          </h1>
          <span className="text-[17px] font-semibold text-ink3">
            {m.common.perGram} ({m.common.egp})
          </span>
          {isDemo ? <span className="text-[16px] font-bold text-warn">{m.demoBadge}</span> : null}
          {board ? (
            <span className="ms-auto text-end text-[16px] font-semibold leading-snug text-ink3">
              {m.common.lastUpdate}{" "}
              <span className={`font-bold ${stale ? "text-warn" : "text-ink"}`}>
                {formatDateTime(board.createdAt, { digits })}
              </span>
            </span>
          ) : null}
        </header>

        {board && hero ? (
          <>
            {stale ? (
              <p
                role="alert"
                className="rounded-[14px] bg-[#fdecea] px-6 py-4 text-[24px] font-bold leading-snug text-warn max-sm:text-[19px]"
              >
                {m.board.notToday}
              </p>
            ) : null}

            {/* البطل: عيار ٢١ — بيع أكبر رقم، وشراء بعده */}
            <section
              className="grid flex-1 items-center gap-x-12 gap-y-8 rounded-[18px] bg-white px-8 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-12 lg:grid-cols-[auto_1.2fr_1fr]"
              aria-label={`${m.common.karat} ٢١`}
            >
              <div>
                <p className="whitespace-nowrap text-[44px] font-bold leading-tight max-sm:text-[34px]">
                  {m.common.karat} <Count value={21} digits={digits} />
                </p>
                <p className="mt-1 text-[19px] font-semibold text-ink3">{m.board.subtitle}</p>
                <p className="mt-4 text-[17px] font-semibold text-ink3">
                  الفرق بين البيع والشراء{" "}
                  <span className="font-bold text-ink">
                    <Num>{formatPricePerGram(hero.sellPiastersPerGram - hero.buyPiastersPerGram, { digits })}</Num>
                  </span>{" "}
                  {m.common.egp}
                </p>
              </div>
              <div className="min-w-0 lg:ps-12">
                <p className="text-[24px] font-bold leading-snug text-primary-dark">
                  {m.common.sell} <span className="text-[18px] font-semibold text-ink3">· {m.board.weSell}</span>
                </p>
                <p className="mt-2 whitespace-nowrap font-bold leading-none" style={{ fontSize: "clamp(92px, 12vw, 184px)" }}>
                  <Num>{formatPricePerGram(hero.sellPiastersPerGram, { digits })}</Num>
                </p>
              </div>
              <div className="min-w-0 lg:ps-12">
                <p className="text-[24px] font-bold leading-snug text-ink2">
                  {m.common.buy} <span className="text-[18px] font-semibold text-ink3">· {m.board.weBuy}</span>
                </p>
                <p
                  className="mt-2 whitespace-nowrap font-bold leading-none text-ink2"
                  style={{ fontSize: "clamp(66px, 8.6vw, 128px)" }}
                >
                  <Num>{formatPricePerGram(hero.buyPiastersPerGram, { digits })}</Num>
                </p>
              </div>
            </section>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              {/* جنيه الدهب */}
              <section
                className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-[18px] bg-white px-8 py-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                aria-label={m.priceStrip.coin}
              >
                <div className="min-w-0">
                  <p className="text-[28px] font-bold leading-snug">{m.priceStrip.coin}</p>
                  <p className="mt-1 text-[17px] font-semibold text-ink3">
                    <Num>{formatNumber(8, { digits })}</Num> {m.common.gram} · {m.common.sell}
                  </p>
                </div>
                <div className="ms-auto text-end">
                  <p className="whitespace-nowrap text-[56px] font-bold leading-none max-sm:text-[42px]">
                    <Num>{formatPricePerGram(hero.sellPiastersPerGram * 8, { digits })}</Num>
                    <span className="ms-2 text-[20px] font-semibold text-ink3">{m.common.egp}</span>
                  </p>
                  <p className="mt-2 whitespace-nowrap text-[20px] font-bold leading-none text-ink2">
                    {m.common.buy}{" "}
                    <Num>{formatPricePerGram(hero.buyPiastersPerGram * 8, { digits })}</Num>{" "}
                    <span className="text-[16px] font-semibold text-ink3">{m.common.egp}</span>
                  </p>
                </div>
              </section>

              {/* باقي العيارات جدول */}
              <section
                className="rounded-[18px] bg-white px-8 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                aria-label={m.board.subtitle}
              >
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-[17px] font-semibold text-ink3">
                      <th className="py-2 text-start font-semibold">{m.common.karat}</th>
                      <th className="py-2 text-end font-semibold text-primary-dark">{m.common.sell}</th>
                      <th className="py-2 text-end font-semibold">{m.common.buy}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {others.map((l) => (
                      <tr key={l.karat} className="">
                        <td className="whitespace-nowrap py-4 text-[24px] font-bold">
                          <Count value={l.karat} digits={digits} />
                        </td>
                        <td className="whitespace-nowrap py-4 text-end text-[40px] font-bold leading-none max-sm:text-[32px]">
                          <Num>{formatPricePerGram(l.sellPiastersPerGram, { digits })}</Num>
                        </td>
                        <td className="whitespace-nowrap py-4 text-end text-[40px] font-bold leading-none text-ink2 max-sm:text-[32px]">
                          <Num>{formatPricePerGram(l.buyPiastersPerGram, { digits })}</Num>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>

            <footer className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[18px] bg-white px-8 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <span className="text-[16px] font-semibold text-ink3">
                {m.priceStrip.version} <Num>{formatNumber(board.version, { digits })}</Num>
              </span>
              <span className={`text-[16px] font-bold ${stale ? "text-warn" : "text-primary-dark"}`}>
                {stale ? m.common.stalePrice : m.common.today}
              </span>
              <Link href="/" className="btn-ghost no-print ms-auto px-6 text-[16px]">
                {m.common.back}
              </Link>
            </footer>
          </>
        ) : (
          <section className="grid flex-1 place-items-center py-16">
            <div className="w-full max-w-[560px] rounded-[18px] bg-white px-8 py-14 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <p className="text-[40px] font-bold leading-tight text-warn">{m.common.stalePrice}</p>
              <p className="mt-3 text-[19px] font-semibold leading-relaxed text-ink2">{m.board.notToday}</p>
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
