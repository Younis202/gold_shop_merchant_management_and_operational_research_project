"use client";

import { useState, type ReactNode } from "react";
import { messages } from "@/lib/i18n";
import { closeDayAction, revealDrawerAction, type DrawerReveal } from "@/lib/infra/actions";
import { formatDate, formatNumber, normalizeDigits, type DigitStyle } from "@/lib/format";
import { Count, Money, Num } from "@/components/num";

const m = messages("ar");
const DENOMS = [200, 100, 50, 20, 10, 5];

/**
 * التقفيل — ٣ خطوات في لوحة واحدة ثابتة:
 * ١ عدّ الدرج (عدّ أعمى: المتوقع مش موجود في الصفحة قبل الكشف)
 * ٢ المتوقع من الدفتر بعد الكشف
 * ٣ الفرق وسببه والاعتماد
 * الخطوات بتسكرول جوه اللوحة، والزر الأساسي ثابت تحت دايمًا.
 */

const panel = "flex min-h-0 flex-1 flex-col rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

function StepHead({ n, title, state }: { n: number; title: string; state?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span aria-hidden className="text-[17px] font-bold text-ink3">
        <Count value={n} />
      </span>
      <h3 className="text-[18px] font-bold leading-snug">{title}</h3>
      {state ? <span className="ms-auto text-[14px] font-bold text-ink3">{state}</span> : null}
    </div>
  );
}

function DefRow({
  label,
  note,
  children,
  strong = false,
  danger = false,
}: {
  label: string;
  note?: string;
  children: ReactNode;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-2.5 ${
        strong ? "mt-1 border-t border-[#dedede] pt-3" : "border-b border-[#f0f0f0]"
      }`}
    >
      <span className={`min-w-0 text-[16px] leading-snug ${strong ? "font-bold" : "text-ink2"}`}>
        {label}
        {note ? <span className="block text-[14px] font-medium text-ink3">{note}</span> : null}
      </span>
      <span
        className={`shrink-0 whitespace-nowrap ${strong ? "text-[22px] font-bold" : "text-[17px] font-semibold"} ${
          danger ? "text-warn" : ""
        }`}
      >
        {children}
      </span>
    </div>
  );
}

export function ClosingClient({
  digits,
  alreadyClosed,
}: {
  digits: DigitStyle;
  alreadyClosed: {
    variancePiasters: number;
    note: string | null;
    status: string;
    countedCashPiasters: number;
    expectedCashPiasters: number;
  } | null;
}) {
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [note, setNote] = useState("");
  const [reveal, setReveal] = useState<DrawerReveal | null>(null);
  const [busy, setBusy] = useState(false);

  const countedPiasters = DENOMS.reduce((sum, d) => {
    const n = Number(normalizeDigits(counts[d] ?? "")) || 0;
    return sum + d * n * 100;
  }, 0);
  const hasCount = countedPiasters > 0;
  const needsNote = reveal !== null && reveal.variancePiasters !== 0 && note.trim() === "";
  const varianceOk = reveal !== null && reveal.variancePiasters === 0;
  const locked = alreadyClosed?.status === "LOCKED";

  async function compare() {
    setBusy(true);
    try {
      setReveal(await revealDrawerAction(countedPiasters));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={panel} aria-label={m.closing.closeToday}>
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-[#f0f0f0] px-6 pb-4 pt-5">
        <h2 className="text-[20px] font-bold leading-snug">{m.closing.closeToday}</h2>
        <span className={`text-[15px] font-semibold ${locked ? "text-warn" : "text-ink3"}`}>
          {locked ? m.closing.dayLocked : m.closing.blindCount}
        </span>
        {alreadyClosed && !locked ? (
          <span className="ms-auto text-[15px] font-semibold text-warn">{m.closing.dayUnlocked}</span>
        ) : null}
      </header>

      {locked && alreadyClosed ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <p
            role="status"
            className={`text-[19px] font-bold leading-snug ${
              alreadyClosed.variancePiasters === 0 ? "text-primary-dark" : "text-warn"
            }`}
          >
            {alreadyClosed.variancePiasters === 0
              ? m.closing.varianceOk
              : `${alreadyClosed.variancePiasters < 0 ? m.closing.varianceShort : m.closing.varianceOver} `}
            {alreadyClosed.variancePiasters !== 0 ? (
              <Money piasters={Math.abs(alreadyClosed.variancePiasters)} digits={digits} />
            ) : null}
          </p>
          <div className="mt-4">
            <DefRow label={m.closing.expectedCash}>
              <Money piasters={alreadyClosed.expectedCashPiasters} digits={digits} />
            </DefRow>
            <DefRow label={m.closing.countedCash} strong>
              <Money piasters={alreadyClosed.countedCashPiasters} digits={digits} />
            </DefRow>
          </div>
          {alreadyClosed.note ? (
            <p className="mt-4 text-[16px] leading-relaxed text-ink2 [overflow-wrap:anywhere]">
              <span className="font-bold text-ink">{m.common.notes}: </span>
              {alreadyClosed.note}
            </p>
          ) : null}
          <p className="mt-5 text-[15px] leading-relaxed text-ink3">{m.closing.dayLockedNote}</p>
        </div>
      ) : (
        <form action={closeDayAction} className="flex min-h-0 flex-1 flex-col">
          <div className="scroll-afford flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5">
            {/* ١ — عدّ الدرج: فئات مضغوطة، ومفيش متوقع في الصفحة */}
            <section aria-label={m.closing.countCash} className="shrink-0">
              <StepHead n={1} title={m.closing.countCash} state={reveal ? "اتعدّ واتقارن" : hasCount ? "العد شغال" : "اكتب عدد كل فئة"} />
              <div className="mt-3 grid auto-rows-[clamp(102px,13vh,124px)] grid-cols-3 gap-3 max-sm:grid-cols-2">
                {DENOMS.map((d) => {
                  const n = Number(normalizeDigits(counts[d] ?? "")) || 0;
                  return (
                    <div
                      key={d}
                      className={`flex flex-col rounded-[12px] border px-4 py-3.5 transition-colors duration-150 focus-within:border-primary ${
                        n > 0 ? "border-[#cfe3d8] bg-[#f7faf8]" : "border-[#ececec] bg-white"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <label htmlFor={`closing-denom-${d}`} className="whitespace-nowrap text-[19px] font-bold leading-none">
                          <Num>{formatNumber(d, { digits })}</Num>{" "}
                          <span className="text-[14px] font-semibold text-ink3">{m.common.egp}</span>
                        </label>
                        <span className="whitespace-nowrap text-[14px] font-semibold text-ink3">
                          {n > 0 ? <Money piasters={d * n * 100} digits={digits} /> : "—"}
                        </span>
                      </div>
                      <div aria-hidden className="min-h-3 flex-1" />
                      <input
                        id={`closing-denom-${d}`}
                        name={`denom${d}`}
                        inputMode="numeric"
                        aria-label={`${formatNumber(d, { digits })} ${m.common.egp}`}
                        className="mt-auto h-12 w-full min-w-0 rounded-[10px] border border-transparent bg-[#f3f3f1] px-2 pt-0 text-center text-[26px] font-bold outline-none transition-colors duration-150 placeholder:text-ink3/40 focus:border-primary focus:bg-white"
                        placeholder="٠"
                        value={counts[d] ?? ""}
                        onChange={(e) => {
                          setCounts((c) => ({ ...c, [d]: e.target.value }));
                          setReveal(null);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="mt-auto grid shrink-0 gap-x-10 gap-y-6 border-t border-[#f0f0f0] pt-5 [margin-top:max(1.5rem,auto)] lg:grid-cols-2">
              {/* ٢ — المتوقع: بيبان بعد الكشف بس */}
              <section aria-label={m.closing.expectedCash} className="min-w-0">
                <StepHead n={2} title={m.closing.expectedCash} state={reveal ? undefined : "هيبان بعد العد"} />
                {reveal === null ? (
                  <div className="mt-2">
                    <DefRow label={m.closing.openingCounted}><span className="text-ink3">—</span></DefRow>
                    <DefRow label={m.closing.movements}><span className="text-ink3">—</span></DefRow>
                    <DefRow label={m.closing.expenses}><span className="text-ink3">—</span></DefRow>
                    <p className="mt-3 text-[15px] leading-relaxed text-ink3">{m.closing.expectedFormula}</p>
                  </div>
                ) : (
                  <div className="mt-2">
                    <DefRow
                      label={
                        reveal.openingSource === "PREVIOUS_COUNTED"
                          ? m.closing.openingCounted
                          : m.closing.openingSettings
                      }
                      note={
                        reveal.openingSource === "PREVIOUS_COUNTED" && reveal.openingDayKey
                          ? formatDate(new Date(`${reveal.openingDayKey}T12:00:00Z`), { digits })
                          : m.closing.openingSettingsNote
                      }
                    >
                      <Money piasters={reveal.openingPiasters} digits={digits} />
                    </DefRow>
                    <DefRow label={m.closing.movements} danger={reveal.movementsPiasters < 0}>
                      <Money piasters={reveal.movementsPiasters} digits={digits} />
                    </DefRow>
                    <DefRow label={m.closing.expenses} danger={reveal.expensesPiasters > 0}>
                      <Money piasters={-reveal.expensesPiasters} digits={digits} />
                    </DefRow>
                    <DefRow label={m.closing.expectedCash} strong>
                      <Money piasters={reveal.expectedPiasters} digits={digits} />
                    </DefRow>
                  </div>
                )}
              </section>

              {/* ٣ — الفرق والسبب */}
              <section aria-label={m.closing.variance} className="min-w-0">
                <StepHead n={3} title={m.closing.variance} state={reveal ? undefined : "بعد المقارنة"} />
                {reveal === null ? (
                  <div className="mt-2">
                    <p className="text-[22px] font-bold leading-snug text-ink3">لسه مفيش فرق يتحسب</p>
                    <p className="mt-2 text-[15px] leading-relaxed text-ink3">{m.closing.varianceFormula}</p>
                    <p className="mt-2 text-[15px] leading-relaxed text-ink3">لو طلع فرق، هتختار سببه هنا قبل الاعتماد — والتقفيل بيقفل اليوم.</p>
                  </div>
                ) : (
                  <div className="mt-3">
                    <p
                      role="status"
                      className={`text-[19px] font-bold leading-snug ${varianceOk ? "text-primary-dark" : "text-warn"}`}
                    >
                      {varianceOk
                        ? m.closing.varianceOk
                        : `${reveal.variancePiasters < 0 ? m.closing.varianceShort : m.closing.varianceOver} `}
                      {!varianceOk ? <Money piasters={Math.abs(reveal.variancePiasters)} digits={digits} /> : null}
                    </p>
                    {!varianceOk ? (
                      <>
                        <p className="mt-1.5 text-[15px] font-medium text-ink3">{m.closing.varianceExplain}</p>
                        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={m.common.notes}>
                          {m.closing.varianceReasons.map((reason) => {
                            const active = note === reason;
                            return (
                              <button
                                key={reason}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setNote(reason)}
                                className={`min-h-10 rounded-[10px] border px-3.5 text-[15px] font-semibold transition-colors duration-150 ${
                                  active
                                    ? "border-[#111] bg-[#111] text-white"
                                    : "border-[#e2e2e2] bg-white text-ink2 hover:border-[#c9c9c9] hover:text-ink"
                                }`}
                              >
                                {reason}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    ) : null}
                    <label htmlFor="closing-note" className="mt-4 block text-[15px] font-bold text-ink2">
                      {m.common.notes}
                    </label>
                    <input
                      id="closing-note"
                      name="note"
                      className="field mt-1.5"
                      placeholder={m.closing.notePlaceholder}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* الزر الأساسي ثابت: مقارنة قبل الكشف، اعتماد بعده */}
          <footer className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#f0f0f0] px-6 py-4">
            <span className="text-[15px] font-semibold text-ink3">
              {m.closing.countedCash}{" "}
              <span className="text-[20px] font-bold text-ink">
                {hasCount ? <Money piasters={countedPiasters} digits={digits} /> : "—"}
              </span>
            </span>
            {reveal === null ? (
              <button
                type="button"
                className="btn-primary ms-auto min-w-[260px] px-8 max-sm:w-full"
                disabled={!hasCount || busy}
                onClick={compare}
              >
                {m.closing.revealCompare}
              </button>
            ) : (
              <button
                type="submit"
                className="btn-primary ms-auto min-w-[260px] px-8 max-sm:w-full"
                disabled={needsNote}
              >
                {m.closing.approveClose}
              </button>
            )}
          </footer>
        </form>
      )}
    </section>
  );
}

/** تبويبات اللوحة الجانبية: فواتير / تقفيلات / حركات — محتوى واحد باين، والباقي على بعد دوسة. */
export function ClosingSideTabs({
  tabs,
}: {
  tabs: { id: string; label: string; count: ReactNode; content: ReactNode }[];
}) {
  const [active, setActive] = useState(tabs[0]?.id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#f0f0f0] px-4 pb-3 pt-4" role="tablist">
        {tabs.map((t) => {
          const selected = t.id === current?.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActive(t.id)}
              className={`flex min-h-10 items-center gap-2 rounded-[10px] px-3.5 text-[16px] font-bold transition-colors duration-150 ${
                selected ? "bg-[#111] text-white" : "text-ink2 hover:bg-[#f3f3f1] hover:text-ink"
              }`}
            >
              {t.label}
              <span className={`text-[14px] font-semibold ${selected ? "text-white/60" : "text-ink3"}`}>{t.count}</span>
            </button>
          );
        })}
      </div>
      <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto" role="tabpanel">
        {current?.content}
      </div>
    </section>
  );
}
