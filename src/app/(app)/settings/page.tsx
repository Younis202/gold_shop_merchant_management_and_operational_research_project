import type { ReactNode } from "react";
import { currentSessionId, requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { publishBoardAction, revokeSessionAction, updateSettingsAction } from "@/lib/infra/actions";
import { boardPrice, getSettings, latestBoard, taxConfigFrom } from "@/lib/infra/queries";
import { priceSaleLine } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatDateTime, formatMoneyPiasters, formatNumber, formatWeightMg, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, PricePerGram } from "@/components/num";
import { BackupPanel } from "./backup-panel";
import { UsersPanel } from "./users-panel";
import { ApprovalsPanel } from "@/components/approvals-panel";
import type { Role } from "@/lib/domain/permissions";
import { verifyAuditChain } from "@/lib/domain/audit-chain";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* الإعدادات — ٣ أعمدة ثابتة، كل عمود بيسكرول جواه:
   سعر اليوم ونشر أسعار جديدة ومثال حي · قواعد المحل سطور تعريف وحفظ ثابت تحت ·
   الناس والجلسات والنسخ. مفيش بلاطات ملونة ولا كروت جوه كروت. */

const panel = "rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const numField = "field !min-h-11 !w-[108px] shrink-0 text-center text-[17px] font-bold max-sm:w-[112px]";

function PanelHead({ title, sub, end }: { title: string; sub?: string; end?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#f0f0f0] px-6 pb-3.5 pt-5">
      <h2 className="text-[19px] font-bold leading-snug">{title}</h2>
      {sub ? <span className="text-[15px] font-medium text-ink3">{sub}</span> : null}
      {end ? <span className="ms-auto">{end}</span> : null}
    </header>
  );
}

/** سطر قاعدة: اسم القاعدة يمين، وقيمتها شمال — زي سطور الدفتر. */
function RuleRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#f0f0f0] py-1.5 last:border-b-0">
      <span className="min-w-0 flex-1 text-[16px] font-medium leading-snug text-ink2">{label}</span>
      {children}
    </div>
  );
}

function GroupTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 mt-5 text-[16px] font-bold leading-snug first:mt-0">{children}</h3>;
}

/** كلمة جهاز واحدة بدل الـ userAgent الخام. */
function deviceWord(ua: string | null): string | null {
  if (!ua) return null;
  if (/iPhone/i.test(ua)) return "آيفون";
  if (/iPad/i.test(ua)) return "آيباد";
  if (/Android/i.test(ua)) return "أندرويد";
  if (/Windows/i.test(ua)) return "ويندوز";
  if (/Macintosh|Mac OS/i.test(ua)) return "ماك";
  if (/Linux/i.test(ua)) return "لينكس";
  return "جهاز";
}

export default async function SettingsPage() {
  const me = await requireUser(["OWNER"]);
  const [settings, board, users, sessions, auditEvents, mySessionId] = await Promise.all([
    getSettings(),
    latestBoard(),
    db.user.findMany({
      where: { tenantId: TENANT_ID },
      select: { id: true, name: true, role: true, active: true },
      orderBy: { createdAt: "asc" },
    }),
    db.sessionDevice.findMany({ where: { tenantId: TENANT_ID, revokedAt: null }, orderBy: { createdAt: "desc" }, take: 12 }),
    db.auditEvent.findMany({
      where: { tenantId: TENANT_ID },
      select: { tenantId: true, prevHash: true, actorId: true, action: true, entity: true, entityId: true, summary: true, createdAt: true, hash: true, hashVersion: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    currentSessionId(),
  ]);
  const auditVerdict = verifyAuditChain(auditEvents);
  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? "";
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const egp = (piasters: number) => formatMoneyPiasters(piasters, { digits, showPiasters: piasters % 100 !== 0 });
  const example = priceSaleLine(
    {
      karat: 21,
      grossMg: 10_000,
      sellPricePiastersPerGram: boardPrice(board, 21, "sell"),
      makingPiastersPerGram: 15_000,
    },
    taxConfigFrom(settings),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">

      <div className="max-h-[260px] shrink-0 overflow-y-auto empty:hidden" style={{ scrollSnapType: "none" }}>
        <ApprovalsPanel digits={digits} />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pb-1 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)_minmax(0,1fr)] xl:overflow-visible">
        {/* ── سعر اليوم + نشر + مثال حي ─────────────────────────────── */}
        <div className="flex min-h-0 min-w-0 flex-col max-xl:min-h-[640px]">
          <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`} aria-label={m.priceStrip.title}>
            <PanelHead
              title={m.priceStrip.title}
              sub={`عيار ٢١ · للجرام (${m.common.egp})`}
              end={
                board ? (
                  <span className="text-[14.5px] font-semibold text-ink3" title={board.createdBy.name}>
                    نسخة <Num>{formatNumber(board.version, { digits })}</Num> ·{" "}
                    {formatDateTime(board.createdAt, { digits })}
                  </span>
                ) : (
                  <span className="text-[15px] font-bold text-warn">{m.common.stalePrice}</span>
                )
              }
            />
            <div className="flex shrink-0 flex-wrap items-end gap-x-10 gap-y-4 px-6 py-5">
              <div className="min-w-0">
                <p className="text-[16px] font-bold leading-snug text-primary-dark">
                  {m.common.sell}
                </p>
                <p className="mt-1 whitespace-nowrap text-[56px] font-bold leading-none">
                  <PricePerGram piasters={boardPrice(board, 21, "sell")} digits={digits} />
                  <span className="ms-2 text-[18px] font-semibold text-ink3">{m.common.egp}</span>
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[16px] font-bold leading-snug text-ink2">
                  {m.common.buy}
                </p>
                <p className="mt-1 whitespace-nowrap text-[34px] font-bold leading-none text-ink2">
                  <PricePerGram piasters={boardPrice(board, 21, "buy")} digits={digits} />
                  <span className="ms-2 text-[16px] font-semibold text-ink3">{m.common.egp}</span>
                </p>
              </div>
            </div>

            <form action={publishBoardAction} className="scroll-afford flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-[#f0f0f0] px-6 py-4">
              <table className="w-full border-collapse text-[16px]">
              <colgroup><col className="w-[38px]" /><col /><col /><col className="w-[82px]" /></colgroup>
                <thead>
                  <tr className="text-[15px] font-semibold text-ink3">
                    <th className="pb-2 text-start font-semibold">{m.common.karat}</th>
                    <th className="pb-2 text-center font-semibold text-primary-dark">{m.common.sell}</th>
                    <th className="pb-2 text-center font-semibold">{m.common.buy}</th>
                    <th className="whitespace-nowrap pb-2 text-end font-semibold">{m.settings.spread} ({m.common.egp})</th>
                  </tr>
                </thead>
                <tbody>
                  {([24, 21, 18, 14] as const).map((karat) => {
                    const hero = karat === 21;
                    const spread = board ? boardPrice(board, karat, "sell") - boardPrice(board, karat, "buy") : 0;
                    return (
                      <tr key={karat} className="border-t border-[#f0f0f0]">
                        <td className={`py-2 pe-2 ${hero ? "text-[19px] font-bold" : "font-semibold text-ink2"}`}>
                          <Count value={karat} digits={digits} />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            name={`sell${karat}`}
                            required
                            inputMode="decimal"
                            className={`field !min-h-11 text-center font-bold ${hero ? "text-[19px]" : "text-[17px]"}`}
                            defaultValue={board ? egp(boardPrice(board, karat, "sell")) : ""}
                            aria-label={`${m.settings.sellPrice} ${karat}`}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            name={`buy${karat}`}
                            required
                            inputMode="decimal"
                            className={`field !min-h-11 text-center font-bold ${hero ? "text-[19px]" : "text-[17px]"}`}
                            defaultValue={board ? egp(boardPrice(board, karat, "buy")) : ""}
                            aria-label={`${m.settings.buyPrice} ${karat}`}
                          />
                        </td>
                        <td className="whitespace-nowrap py-2 ps-2 text-end font-semibold text-ink2">
                          {board ? <Money piasters={spread} digits={digits} unit={false} /> : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div aria-hidden className="min-h-4 flex-1" />
              <button type="submit" className="btn-primary w-full shrink-0">
                {m.settings.newBoard}
              </button>
            </form>
          </section>

        </div>

        {/* ── قواعد المحل + مثال حي ─────────────────────────────────── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[880px]">
        <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`} aria-label={m.settings.params}>
          <PanelHead title={m.settings.params} />
          <form action={updateSettingsAction} className="flex min-h-0 flex-1 flex-col">
            <div className="scroll-afford min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-4">
              <div className="flex items-center gap-4 border-b border-[#f0f0f0] py-1.5">
                <span className="shrink-0 text-[16px] font-medium leading-snug text-ink2">{m.settings.shopName}</span>
                <input name="shopName" className="field !min-h-11 min-w-0 flex-1 text-[17px] font-semibold" defaultValue={settings.shopName} />
              </div>
              {/* عربي وأرقام عربية أساس ثابت، مش اختيار — مفيش قايمة وهمية */}
              <RuleRow label={m.settings.digits}>
                <span className="shrink-0 text-[16px] font-bold">{m.settings.digitsArabic}</span>
              </RuleRow>

              <GroupTitle>{m.settings.taxGroup}</GroupTitle>
              <RuleRow label="الدمغة (ج.م/ج)">
                <input name="damghaEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.damghaPiastersPerGram)} />
              </RuleRow>
              <RuleRow label="نسبة الضريبة ٪">
                <input name="vatPct" inputMode="decimal" className={numField} defaultValue={formatNumber(settings.vatRateBps / 100, { digits })} />
              </RuleRow>
              <RuleRow label="وعاء عيار ٢١ (ج.م/ج)">
                <input name="vatAvg21Egp" inputMode="decimal" className={numField} defaultValue={egp(settings.vatAvg21PiastersPerGram)} />
              </RuleRow>
              <RuleRow label="وعاء عيار ١٨ (ج.م/ج)">
                <input name="vatAvg18Egp" inputMode="decimal" className={numField} defaultValue={egp(settings.vatAvg18PiastersPerGram)} />
              </RuleRow>

              <GroupTitle>{m.settings.hedgeGroup}</GroupTitle>
              <RuleRow label={m.settings.hedgeLow}>
                <input name="hedgeLowGrams" inputMode="decimal" className={numField} defaultValue={formatWeightMg(settings.hedgeLowFineMg, { digits })} />
              </RuleRow>
              <RuleRow label={m.settings.hedgeHigh}>
                <input name="hedgeHighGrams" inputMode="decimal" className={numField} defaultValue={formatWeightMg(settings.hedgeHighFineMg, { digits })} />
              </RuleRow>
              <RuleRow label={m.settings.discountLimitSales}>
                <input name="discountLimitEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.discountLimitSalesPiasters)} />
              </RuleRow>
              <RuleRow label={m.settings.discountLimitCashier}>
                <input name="discountLimitCashierEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.discountLimitCashierPiasters)} />
              </RuleRow>
              <RuleRow label={m.settings.deadAfterDays}>
                <input name="deadAfterDays" inputMode="numeric" className={numField} defaultValue={formatNumber(settings.deadAfterDays, { digits })} />
              </RuleRow>

              <GroupTitle>{m.settings.opsGroup}</GroupTitle>
              <RuleRow label={m.settings.openingCash}>
                <input name="openingCashEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.openingCashPiasters)} />
              </RuleRow>
              <RuleRow label={m.settings.monthlyFixedCost}>
                <input name="monthlyFixedCostEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.monthlyFixedCostPiasters)} />
              </RuleRow>
              <RuleRow label={m.settings.openDays}>
                <input name="openDays" inputMode="numeric" className={numField} defaultValue={formatNumber(settings.openDaysPerMonth, { digits })} />
              </RuleRow>
              <RuleRow label={m.settings.costOfCapital}>
                <input name="costOfCapitalPct" inputMode="decimal" className={numField} defaultValue={formatNumber(settings.costOfCapitalBpsPerMonth / 100, { digits })} />
              </RuleRow>
            </div>
            <footer className="flex shrink-0 items-center border-t border-[#f0f0f0] px-6 py-4">
              <button type="submit" className="btn-primary ms-auto min-w-[200px] px-8">
                {m.common.save}
              </button>
            </footer>
          </form>
        </section>

          <section className={`${panel} shrink-0 overflow-hidden`} aria-label={m.settings.example}>
            <PanelHead title={m.settings.example} sub="غويشة ١٠ ج عيار ٢١ · مصنعية ١٥٠ ج.م/ج" />
            <div className="px-6 pb-4 pt-3">
              <div className="grid grid-cols-2 gap-x-6">
              {[
                { label: m.common.metalValue, value: example.metalPiasters },
                { label: m.common.making, value: example.makingPiasters },
                { label: m.common.vat, value: example.vatPiasters },
                { label: m.common.damgha, value: example.damghaPiasters },
              ].map((r) => (
                <div key={r.label} className="border-b border-[#f0f0f0] py-2">
                  <span className="block text-[15px] font-medium text-ink3">{r.label}</span>
                  <span className="mt-0.5 block whitespace-nowrap text-[18px] font-bold">
                    <Money piasters={r.value} digits={digits} unit={false} />
                  </span>
                </div>
              ))}
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <span className="text-[17px] font-bold">{m.common.total}</span>
                <span className="whitespace-nowrap text-[22px] font-bold">
                  <Money piasters={example.totalPiasters} digits={digits} />
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* ── الناس والجلسات والنسخ ─────────────────────────────────── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[760px]">
          <UsersPanel
            users={users.map((u) => ({ id: u.id, name: u.name, role: u.role as Role, active: u.active }))}
            currentUserId={me.id}
            digits={digits}
          />

          <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`} aria-label={m.settings.sessions}>
            <PanelHead
              title={m.settings.sessions}
              end={
                <span className="text-[15px] font-semibold text-ink3">
                  <Count value={sessions.length} digits={digits} />
                </span>
              }
            />
            <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-2" style={{ scrollSnapType: "none" }}>
              {sessions.length ? (
                <table className="tbl table-fixed [&_td]:!px-0 [&_td]:!py-2 [&_th]:!bg-white [&_th]:!px-0 [&_th]:!py-2">
                  <colgroup><col className="w-[134px]" /><col className="w-[128px]" /><col className="w-[98px]" /></colgroup>
                  <thead>
                    <tr>
                      <th>{m.common.name}</th>
                      <th>{m.common.date}</th>
                      <th aria-label={m.common.actions} />
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((sess) => {
                      const dev = deviceWord(sess.userAgent);
                      return (
                        <tr key={sess.id}>
                          <td className="!min-w-0">
                            <span className="block max-w-[150px] truncate font-semibold">{userName(sess.userId)}</span>
                            <span className="block whitespace-nowrap text-[14.5px] text-ink3">
                              {dev ?? "جهاز"}
                              {sess.id === mySessionId ? <span className="font-bold text-primary-dark"> · الجهاز ده</span> : null}
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-[14.5px] text-ink2">
                            {new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(sess.createdAt) ===
                            new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date())
                              ? formatDateTime(sess.createdAt, { digits }).replace(/^.*?في /, "النهاردة ")
                              : formatDateTime(sess.createdAt, { digits })}
                          </td>
                          <td className="whitespace-nowrap text-end">
                            {sess.id === mySessionId ? null : (
                              <form action={revokeSessionAction.bind(null, sess.id)}>
                                <button
                                  type="submit"
                                  className="min-h-9 rounded-[10px] border border-[#e2e2e2] bg-white px-3 text-[14.5px] font-bold text-warn transition-colors duration-150 hover:border-warn hover:bg-[#fdecea]"
                                >
                                  {m.settings.revoke}
                                </button>
                              </form>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="py-8 text-center text-[16px] font-medium text-ink3">{m.common.empty}</p>
              )}

              <div className="mt-4 border-t border-[#f0f0f0] py-4" role="status">
                <p className="text-[16px] font-bold leading-snug">سلسلة التدقيق</p>
                <p className={`mt-1 text-[15px] font-semibold leading-relaxed ${auditVerdict.ok ? "text-primary-dark" : "text-warn"}`}>
                  {auditVerdict.ok ? (
                    <>
                      سليمة — <Count value={auditVerdict.verified} digits={digits} /> حدث اتعاد حساب بصمته وطابق
                      {auditVerdict.legacy > 0 ? (
                        <>، و<Count value={auditVerdict.legacy} digits={digits} /> قديم بالربط بس</>
                      ) : null}
                      .
                    </>
                  ) : (
                    <>
                      مكسورة عند الحدث رقم <Count value={(auditVerdict.firstBadIndex ?? 0) + 1} digits={digits} /> من{" "}
                      <Count value={auditEvents.length} digits={digits} /> — فيه صف اتعدل أو اتحذف بعد ما اتكتب. ما تعتمدش على الدفتر قبل المراجعة.
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-[#f0f0f0] py-4">
                <p className="min-w-0 flex-1 text-[16px] font-bold leading-snug">تصدير الدفتر</p>
                <a href="/api/export" className="btn-ghost px-6 text-[16px]">
                  نزّل
                </a>
              </div>

              <BackupPanel />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
