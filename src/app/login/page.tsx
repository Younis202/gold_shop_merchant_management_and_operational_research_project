import { db, TENANT_ID } from "@/lib/infra/db";
import { loginAction } from "@/lib/infra/actions";
import { messages } from "@/lib/i18n";
import { getSettings, latestBoard, boardPrice } from "@/lib/infra/queries";
import { formatNumber, formatPricePerGram, type DigitStyle } from "@/lib/format";
import { Num } from "@/components/num";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* الدخول — هادي ومصمم: مين؟ الرقم السري؟ ادخل. بلا زخرفة.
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
  return (
    <div className="h-dvh overflow-y-auto bg-[#f5f5f5] text-[#111]">
      <div className="mx-auto grid min-h-full w-full max-w-[1080px] items-center gap-6 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-14">
        <section className="px-2 max-lg:text-center">
          <h1 className="text-[64px] font-bold leading-[1.15] max-sm:text-[42px]">
            {m.appName}
            <span className="text-primary">.</span>
          </h1>
          <p className="mt-3 max-w-[420px] text-[20px] leading-relaxed text-ink2 max-lg:mx-auto">{m.appTagline}</p>
          {board ? (
            <div className="mt-10 max-w-[420px] rounded-[18px] bg-white px-6 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] max-lg:mx-auto">
              <p className="text-[16px] font-bold text-ink2">
                {m.common.karat} <Num>{formatNumber(21, { digits })}</Num> · للجرام ({m.common.egp})
                {boardStale ? <span className="ms-2 font-bold text-warn">· {m.common.stalePrice}</span> : null}
              </p>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-8 gap-y-1 max-lg:justify-center">
                <span className="text-[17px] font-bold text-primary-dark">
                  {m.common.sell}{" "}
                  <span className="text-[34px] font-bold leading-none text-ink">
                    <Num>{formatPricePerGram(boardPrice(board, 21, "sell"), { digits })}</Num>
                  </span>
                </span>
                <span className="text-[17px] font-bold text-ink2">
                  {m.common.buy}{" "}
                  <span className="text-[26px] font-bold leading-none">
                    <Num>{formatPricePerGram(boardPrice(board, 21, "buy"), { digits })}</Num>
                  </span>
                </span>
              </p>
            </div>
          ) : null}
          {isDemo ? <p className="mt-6 text-[15px] font-bold text-warn">{m.demoBadge}</p> : null}
        </section>

        <form
          action={loginAction}
          className="w-full rounded-[18px] bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-9"
        >
          <h2 className="text-[21px] font-bold leading-snug">{m.login.who}</h2>
          <div className="scroll-afford mt-4 grid max-h-[320px] gap-2.5 overflow-y-auto pb-1" role="radiogroup" aria-label={m.login.who}>
            {users.map((u, i) => (
              <label
                key={u.id}
                className="flex min-h-[68px] cursor-pointer items-center gap-3.5 rounded-[12px] bg-[#f7f7f5] px-5 transition-colors duration-150 hover:border-[#c9c9c9] has-checked:border-[#111] has-checked:bg-[#111] has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-[rgba(10,107,63,0.4)] has-focus-visible:outline-offset-2"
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

          <label htmlFor="pin" className="mt-8 block text-[21px] font-bold leading-snug">
            {m.login.pin}
          </label>
          <input
            id="pin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            required
            aria-invalid={error ? true : undefined}
            className={`field mt-3 !min-h-[64px] text-center text-[34px] font-bold tracking-[0.45em] [text-indent:0.45em] placeholder:text-ink3/50 ${
              error ? "!border-warn bg-[#fdecea]" : ""
            }`}
            placeholder="••••"
          />

          {error ? (
            <p role="alert" className="mt-4 rounded-[12px] bg-[#fdecea] px-5 py-3.5 text-[16px] font-bold text-warn">
              {m.login.wrongPin}
            </p>
          ) : null}

          <button type="submit" className="btn-primary mt-7 !min-h-[60px] w-full text-[20px]">
            {m.login.enter}
          </button>

          {isDemo ? (
            <p className="mt-5 text-center text-[15px] font-medium leading-relaxed text-ink3">{m.login.demoHint}</p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
