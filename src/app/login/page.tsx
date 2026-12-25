import { db, TENANT_ID } from "@/lib/infra/db";
import { loginAction } from "@/lib/infra/actions";
import { messages } from "@/lib/i18n";
import { getSettings, latestBoard, boardPrice } from "@/lib/infra/queries";
import { formatDateTime, formatNumber, formatPricePerGram, type DigitStyle } from "@/lib/format";
import { Count, Num } from "@/components/num";
import { PinPad } from "./pin-pad";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* الدخول — لوحتين بنفس الطول لآخر الشاشة، مفيش جزيرة في نص فراغ:
   أسعار النهاردة كاملة (كل العيارات والجنيه) جنب مين داخل ورقمه.
   (div مش main عشان قاعدة main العامة ما تفرضش حشو الصفحات الداخلية.) */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // تلميح أرقام التجربة وبادج البيانات التجريبية يظهروا في وضع العرض بس —
  // من غير NEXT_PUBLIC_DEMO=1 الصفحة ما بتقولش أرقام حد ولا بتدّعي إن البيانات تجريبية.
  const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";
  const [users, settings, board] = await Promise.all([
    db.user.findMany({ where: { tenantId: TENANT_ID, active: true }, orderBy: { createdAt: "asc" } }),
    getSettings(),
    latestBoard(),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const cairoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
  const boardStale = board !== null && cairoDay(board.createdAt) !== cairoDay(new Date());
  const lines = board ? [...board.lines].sort((a, b) => b.karat - a.karat) : [];
  const coinSell = boardPrice(board, 21, "sell") * 8;
  const coinBuy = boardPrice(board, 21, "buy") * 8;

  return (
    <div className="h-dvh overflow-y-auto bg-[#f5f5f5] text-[#111]">
      <div className="mx-auto grid min-h-full w-full max-w-[1560px] gap-5 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_520px] lg:py-8">
        {/* أسعار النهاردة — كل العيارات والجنيه، سطور ممتدة لآخر اللوحة */}
        <section className="flex min-h-0 flex-col rounded-[18px] bg-white px-8 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-10">
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <h1 className="text-[56px] font-bold leading-[1.15] max-sm:text-[42px]">
              {m.appName}
              <span className="text-primary">.</span>
            </h1>
            {settings.shopName !== m.appName ? <p className="text-[20px] font-bold text-ink2">{settings.shopName}</p> : null}
            <p className="text-[17px] leading-relaxed text-ink3">{m.appTagline}</p>
            {isDemo ? <p className="ms-auto text-[15px] font-bold text-warn">{m.demoBadge}</p> : null}
          </div>

          {board ? (
            <>
              <div className="mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-[#f0f0f0] pt-5">
                <h2 className="text-[19px] font-bold">{m.board.title}</h2>
                <span className="text-[15px] font-semibold text-ink3">للجرام ({m.common.egp})</span>
                <span className={`ms-auto text-[15px] font-bold ${boardStale ? "text-warn" : "text-ink2"}`}>
                  {formatDateTime(board.createdAt, { digits })}
                  {boardStale ? <> · {m.common.stalePrice}</> : null}
                </span>
              </div>
              <table className="mt-2 w-full flex-1 border-collapse">
                <colgroup><col className="w-[150px]" /><col /><col /></colgroup>
                <thead>
                  <tr className="text-[15px] font-semibold text-ink3">
                    <th className="py-2 text-start font-semibold">{m.common.karat}</th>
                    <th className="py-2 text-end font-semibold text-primary-dark">{m.common.sell}</th>
                    <th className="py-2 text-end font-semibold">{m.common.buy}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => {
                    const hero = l.karat === 21;
                    return (
                      <tr key={l.karat} className="border-t border-[#f0f0f0]">
                        <td className={`py-3 ${hero ? "text-[26px] font-bold" : "text-[21px] font-bold text-ink2"}`}>
                          <Count value={l.karat} digits={digits} />
                        </td>
                        <td className={`whitespace-nowrap py-3 text-end font-bold leading-none ${hero ? "text-[52px]" : "text-[38px]"}`}>
                          <Num>{formatPricePerGram(l.sellPiastersPerGram, { digits })}</Num>
                        </td>
                        <td className={`whitespace-nowrap py-3 text-end font-bold leading-none text-ink2 ${hero ? "text-[40px]" : "text-[32px]"}`}>
                          <Num>{formatPricePerGram(l.buyPiastersPerGram, { digits })}</Num>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-[#111]">
                    <td className="py-4 text-[21px] font-bold">
                      {m.priceStrip.coin}
                      <span className="ms-2 text-[15px] font-semibold text-ink3">
                        <Num>{formatNumber(8, { digits })}</Num> {m.common.gram}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-4 text-end text-[38px] font-bold leading-none">
                      <Num>{formatPricePerGram(coinSell, { digits })}</Num>
                    </td>
                    <td className="whitespace-nowrap py-4 text-end text-[32px] font-bold leading-none text-ink2">
                      <Num>{formatPricePerGram(coinBuy, { digits })}</Num>
                    </td>
                  </tr>
                </tbody>
              </table>
            </>
          ) : (
            <p className="grid flex-1 place-items-center text-[24px] font-bold text-warn">{m.common.stalePrice}</p>
          )}
        </section>

        {/* مين داخل — الناس سطور ممتدة، والرقم والدخول ثابتين تحت */}
        <form
          action={loginAction}
          className="flex min-h-0 w-full flex-col rounded-[18px] bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-9"
        >
          <h2 className="text-[21px] font-bold leading-snug">{m.login.who}</h2>
          <div
            className="scroll-afford mt-4 grid max-h-[min(420px,44dvh)] gap-2.5 overflow-y-auto pb-1"
            role="radiogroup"
            aria-label={m.login.who}
          >
            {users.map((u, i) => (
              <label
                key={u.id}
                className="flex min-h-[84px] cursor-pointer items-center gap-3.5 rounded-[12px] bg-[#f7f7f5] px-5 transition-colors duration-150 hover:border-[#c9c9c9] has-checked:border-[#111] has-checked:bg-[#111] has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-[rgba(10,107,63,0.4)] has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="userId"
                  value={u.id}
                  defaultChecked={i === 0}
                  className="size-5 shrink-0 appearance-none rounded-full border-2 border-[#c9c9c9] bg-white transition-colors duration-150 checked:border-[6px] checked:border-primary"
                />
                <span className="min-w-0 flex-1 truncate text-[20px] font-bold leading-snug">{u.name}</span>
                {u.name.includes(m.roles[u.role as keyof typeof m.roles]) ? null : (
                  <span className="shrink-0 text-[15px] font-semibold opacity-60">
                    {m.roles[u.role as keyof typeof m.roles]}
                  </span>
                )}
              </label>
            ))}
          </div>

          <PinPad error={Boolean(error)} label={m.login.pin} />

          {error ? (
            <p role="alert" className="mt-4 rounded-[12px] bg-[#fdecea] px-5 py-3.5 text-[16px] font-bold text-warn">
              {m.login.wrongPin}
            </p>
          ) : null}

          <div className="mt-auto pt-7">
            <button type="submit" className="btn-primary !min-h-[60px] w-full text-[20px]">
              {m.login.enter}
            </button>
          </div>

          {isDemo ? (
            <p className="mt-5 text-center text-[15px] font-medium leading-relaxed text-ink3">{m.login.demoHint}</p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
