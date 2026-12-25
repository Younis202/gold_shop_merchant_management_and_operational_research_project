import type { ReactNode } from "react";
import { currentSessionId, requireUser, verifyPin } from "@/lib/infra/auth";
import { DEMO_PINS } from "@/lib/domain/approvals";
import { db, TENANT_ID } from "@/lib/infra/db";
import { publishBoardAction, revokeSessionAction, updateSettingsAction } from "@/lib/infra/actions";
import { boardPrice, getSettings, latestBoard, taxConfigFrom } from "@/lib/infra/queries";
import { priceSaleLine } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatDateTime, formatMoneyPiasters, formatNumber, formatWeightMg, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, PricePerGram } from "@/components/num";
import { BackupPanel } from "./backup-panel";
import { UsersPanel } from "./users-panel";
import { TaxPanel } from "./tax-panel";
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
  return <h3 className="mb-1 mt-4 text-[16px] font-bold leading-snug first:mt-0">{children}</h3>;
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
  const [settings, board, users, sessions, auditEvents, mySessionId, taxRules] = await Promise.all([
    getSettings(),
    latestBoard(),
    db.user.findMany({
      where: { tenantId: TENANT_ID },
      select: { id: true, name: true, role: true, active: true, pinHash: true },
      orderBy: { createdAt: "asc" },
    }),
    db.sessionDevice.findMany({ where: { tenantId: TENANT_ID, revokedAt: null }, orderBy: { createdAt: "desc" }, take: 12 }),
    db.auditEvent.findMany({
      where: { tenantId: TENANT_ID },
      select: { tenantId: true, prevHash: true, actorId: true, action: true, entity: true, entityId: true, summary: true, createdAt: true, hash: true, hashVersion: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    currentSessionId(),
    db.taxRuleVersion.findMany({ where: { tenantId: TENANT_ID }, orderBy: { effectiveFrom: "desc" }, take: 6 }),
  ]);
  const demoPins = users.filter((u) => DEMO_PINS.some((p) => verifyPin(p, u.pinHash)));
  const currentRule = taxRules.find((r) => r.effectiveFrom.getTime() <= Date.now()) ?? null;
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
    // المثال الحي بنفس إصدار الدمغة/الضريبة الساري اللي الفاتورة بتتحسب بيه
    currentRule
      ? {
          damghaPiastersPerGram: currentRule.damghaPiastersPerGram,
          vatRateBps: currentRule.vatRateBps,
          vatAverageMakingPiastersPerGram: {
            21: currentRule.vatAvg21PiastersPerGram,
            18: currentRule.vatAvg18PiastersPerGram,
            14: currentRule.vatAvg14PiastersPerGram,
          },
        }
      : taxConfigFrom(settings),
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4">

      <div className="max-h-[260px] shrink-0 overflow-y-auto empty:hidden" style={{ scrollSnapType: "none" }}>
        <ApprovalsPanel digits={digits} />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pb-1 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)_minmax(0,1fr)] xl:overflow-visible">
        {/* ── سعر اليوم + نشر + مثال حي ─────────────────────────────── */}
        <div className="scroll-afford flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto max-xl:min-h-[640px]">
          <section className={`${panel} shrink-0 overflow-hidden`} aria-label={m.priceStrip.title}>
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
            <div className="flex shrink-0 flex-wrap items-end gap-x-10 gap-y-4 px-6 py-4">
              <div className="min-w-0">
                <p className="text-[16px] font-bold leading-snug text-primary-dark">
                  {m.common.sell}
                </p>
                <p className="mt-1 whitespace-nowrap text-[48px] font-bold leading-none">
                  <PricePerGram piasters={boardPrice(board, 21, "sell")} digits={digits} />
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[16px] font-bold leading-snug text-ink2">
                  {m.common.buy}
                </p>
                <p className="mt-1 whitespace-nowrap text-[34px] font-bold leading-none text-ink2">
                  <PricePerGram piasters={boardPrice(board, 21, "buy")} digits={digits} />
                </p>
              </div>
            </div>

            <form action={publishBoardAction} className="border-t border-[#f0f0f0] px-6 py-4">
              <table className="w-full border-collapse text-[16px]">
              <colgroup><col className="w-[38px]" /><col /><col /><col className="w-[82px]" /></colgroup>
                <thead>
                  <tr className="text-[15px] font-semibold text-ink3">
                    <th className="pb-2 text-start font-semibold">{m.common.karat}</th>
                    <th className="pb-2 text-center font-semibold text-primary-dark">{m.common.sell}</th>
                    <th className="pb-2 text-center font-semibold">{m.common.buy}</th>
                    <th className="whitespace-nowrap pb-2 text-end font-semibold">{m.settings.spread}</th>
                  </tr>
                </thead>
                <tbody>
                  {([24, 21, 18, 14] as const).map((karat) => {
                    const hero = karat === 21;
                    const spread = board ? boardPrice(board, karat, "sell") - boardPrice(board, karat, "buy") : 0;
                    return (
                      <tr key={karat} className="border-t border-[#f0f0f0]">
                        <td className={`py-1.5 pe-2 ${hero ? "text-[19px] font-bold" : "font-semibold text-ink2"}`}>
                          <Count value={karat} digits={digits} />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            name={`sell${karat}`}
                            required
                            inputMode="decimal"
                            className={`field !min-h-11 text-center font-bold ${hero ? "text-[19px]" : "text-[17px]"}`}
                            defaultValue={board ? egp(boardPrice(board, karat, "sell")) : ""}
                            aria-label={`${m.settings.sellPrice} ${karat}`}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            name={`buy${karat}`}
                            required
                            inputMode="decimal"
                            className={`field !min-h-11 text-center font-bold ${hero ? "text-[19px]" : "text-[17px]"}`}
                            defaultValue={board ? egp(boardPrice(board, karat, "buy")) : ""}
                            aria-label={`${m.settings.buyPrice} ${karat}`}
                          />
                        </td>
                        <td className="whitespace-nowrap py-1.5 ps-2 text-end font-semibold text-ink2">
                          {board ? <Money piasters={spread} digits={digits} unit={false} /> : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <button type="submit" className="btn-primary mt-4 w-full shrink-0">
                {m.settings.newBoard}
              </button>
            </form>
          </section>

          <section className={`${panel} shrink-0 overflow-hidden`} aria-label={m.settings.example}>
            <PanelHead title={m.settings.example} sub="غويشة ١٠ ج · ٢١ · مصنعية ١٥٠/ج" />
            <div className="px-6 pb-3 pt-2">
              <div className="grid grid-cols-2 gap-x-6">
              {[
                { label: m.common.metalValue, value: example.metalPiasters },
                { label: m.common.making, value: example.makingPiasters },
                { label: "الضريبة", value: example.vatPiasters },
                { label: m.common.damgha, value: example.damghaPiasters },
              ].map((r) => (
                <div key={r.label} className="border-b border-[#f0f0f0] py-1.5">
                  <span className="block text-[15px] font-medium text-ink3">{r.label}</span>
                  <span className="mt-0.5 block whitespace-nowrap text-[18px] font-bold">
                    <Money piasters={r.value} digits={digits} unit={false} />
                  </span>
                </div>
              ))}
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2">
                <span className="text-[17px] font-bold">{m.common.total}</span>
                <span className="whitespace-nowrap text-[22px] font-bold">
                  <Money piasters={example.totalPiasters} digits={digits} />
                </span>
              </div>
            </div>
          </section>

          <TaxPanel
            damghaEgp={egp(currentRule?.damghaPiastersPerGram ?? settings.damghaPiastersPerGram)}
            vatPct={formatNumber((currentRule?.vatRateBps ?? settings.vatRateBps) / 100, { digits })}
            vatAvg21Egp={egp(currentRule?.vatAvg21PiastersPerGram ?? settings.vatAvg21PiastersPerGram)}
            vatAvg18Egp={egp(currentRule?.vatAvg18PiastersPerGram ?? settings.vatAvg18PiastersPerGram)}
            vatAvg14Egp={egp(currentRule?.vatAvg14PiastersPerGram ?? 8047)}
            etaStatus={settings.etaStatus}
            taxRegistrationNumber={settings.taxRegistrationNumber ?? ""}
          />
        </div>

        {/* ── قواعد المحل — عمود كامل لوحده ─────────────────────────────────── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[880px]">
        <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`} aria-label={m.settings.params}>
          <PanelHead title={m.settings.params} />
          <form action={updateSettingsAction} className="flex min-h-0 flex-1 flex-col">
            <div className="scroll-afford min-h-0 flex-1 overflow-y-auto px-6 pb-5 pt-4">
              <div className="flex min-h-full flex-col justify-between">
              <div className="flex items-center gap-4 border-b border-[#f0f0f0] py-1.5">
                <span className="shrink-0 text-[16px] font-medium leading-snug text-ink2">{m.settings.shopName}</span>
                <input name="shopName" className="field !min-h-11 min-w-0 flex-1 text-[17px] font-semibold" defaultValue={settings.shopName} />
              </div>

              <GroupTitle>{m.settings.taxGroup}</GroupTitle>
              <p className="pb-1.5 text-[14.5px] font-bold leading-snug text-warn" title="الدمغة الرسمية مش منشورة في جدول نقدر نتحقق منه، والضريبة بتتحصل أصلًا عند الدمغ">
                استرشادية لحد تأكيد المحاسب
              </p>
              {currentRule ? (
                <p className="pb-1 text-[15px] font-semibold text-ink2">
                  الساري من {formatDateTime(currentRule.effectiveFrom, { digits }).split(" في ")[0]} · دمغة{" "}
                  <Money piasters={currentRule.damghaPiastersPerGram} digits={digits} unit={false} />/ج · ضريبة{" "}
                  <Num>{formatNumber(currentRule.vatRateBps / 100, { digits })}</Num>٪ على متوسط ٢١{" "}
                  <Money piasters={currentRule.vatAvg21PiastersPerGram} digits={digits} unit={false} /> و١٨{" "}
                  <Money piasters={currentRule.vatAvg18PiastersPerGram} digits={digits} unit={false} />
                </p>
              ) : null}
              {taxRules.length > 1 ? (
                <ul className="pb-1 text-[14px] font-medium text-ink3">
                  {taxRules.slice(1).map((r) => (
                    <li key={r.id}>
                      {formatDateTime(r.effectiveFrom, { digits }).split(" في ")[0]} · دمغة{" "}
                      <Money piasters={r.damghaPiastersPerGram} digits={digits} unit={false} />/ج
                    </li>
                  ))}
                </ul>
              ) : null}

              <GroupTitle>{m.settings.hedgeGroup}</GroupTitle>
              <RuleRow label="الأدنى (ج صافي)">
                <input name="hedgeLowGrams" inputMode="decimal" className={numField} defaultValue={formatWeightMg(settings.hedgeLowFineMg, { digits })} />
              </RuleRow>
              <RuleRow label="الأعلى (ج صافي)">
                <input name="hedgeHighGrams" inputMode="decimal" className={numField} defaultValue={formatWeightMg(settings.hedgeHighFineMg, { digits })} />
              </RuleRow>
              <RuleRow label={m.settings.discountLimitSales}>
                <input name="discountLimitEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.discountLimitSalesPiasters)} />
              </RuleRow>
              <RuleRow label={m.settings.discountLimitCashier}>
                <input name="discountLimitCashierEgp" inputMode="decimal" className={numField} defaultValue={egp(settings.discountLimitCashierPiasters)} />
              </RuleRow>
              <RuleRow label="راكدة بعد (يوم)">
                <input name="deadAfterDays" inputMode="numeric" className={numField} defaultValue={formatNumber(settings.deadAfterDays, { digits })} />
              </RuleRow>

              <GroupTitle>{m.settings.opsGroup}</GroupTitle>
              <RuleRow label="كاش أول اليوم (ج.م)">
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
            </div>
            <footer className="flex shrink-0 items-center border-t border-[#f0f0f0] px-6 py-4">
              <button type="submit" className="btn-primary ms-auto min-w-[200px] px-8">
                {m.common.save}
              </button>
            </footer>
          </form>
        </section>

        </div>

        {/* ── الناس والجلسات والنسخ ─────────────────────────────────── */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 max-xl:min-h-[760px]">
          {demoPins.length > 0 ? (
            <p role="alert" className="shrink-0 rounded-[14px] bg-[#fdecea] px-5 py-3.5 text-[15px] font-bold leading-relaxed text-warn">
              أرقام تجريبية لسه عند: {demoPins.map((u) => u.name).join("، ")} — كل واحد يغيّر رقمه عند أول دخول.
            </p>
          ) : null}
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
                                  الغي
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
                      سليمة · <Count value={auditVerdict.verified} digits={digits} /> حدث
                      {auditVerdict.legacy > 0 ? (
                        <> · <Count value={auditVerdict.legacy} digits={digits} /> قديم</>
                      ) : null}
                    </>
                  ) : (
                    <>
                      مكسورة عند <Count value={(auditVerdict.firstBadIndex ?? 0) + 1} digits={digits} /> من{" "}
                      <Count value={auditEvents.length} digits={digits} /> — ما تعتمدش على الدفتر قبل المراجعة.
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

              <BackupPanel
                schedule={{
                  enabled: settings.backupEnabled,
                  dir: settings.backupDir ?? "",
                  hour: settings.backupHour,
                  retention: settings.backupRetention,
                  lastBackupAt: settings.lastBackupAt?.toISOString() ?? null,
                  lastBackupError: settings.lastBackupError,
                }}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
