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

const panel = "flex h-full min-h-0 flex-1 flex-col rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

function StepHead({ n, title, note }: { n: number; title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span aria-hidden className="text-[17px] font-bold text-primary-dark">
        <Count value={n} />
      </span>
      <h3 className="text-[18px] font-bold leading-snug">{title}</h3>
      {note ? <span className="text-[14.5px] font-semibold text-ink3">{note}</span> : null}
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
    <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? "mt-2 pt-3" : ""}`}>
      <span className={`min-w-0 text-[16px] leading-snug ${strong ? "font-bold" : "text-ink2"}`}>
        {label}
        {note ? <span className="ms-2 text-[14px] font-semibold text-ink2">{note}</span> : null}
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
  const totalNotes = DENOMS.reduce((sum, d) => sum + (Number(normalizeDigits(counts[d] ?? "")) || 0), 0);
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
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-6 pb-2 pt-5">
        <h2 className="text-[20px] font-bold leading-snug">{m.closing.closeToday}</h2>
        {locked ? <span className="text-[15px] font-semibold text-warn">{m.closing.dayLocked}</span> : null}
        {alreadyClosed && !locked ? (
          <span className="ms-auto text-[15px] font-semibold text-warn">مفتوح</span>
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
              ? "مظبوط على القرش"
              : `${alreadyClosed.variancePiasters < 0 ? "ناقص" : "زايد"} `}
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
        </div>
      ) : (
        <form action={closeDayAction} className="flex min-h-0 flex-1 flex-col">
          <div className="scroll-afford flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5" style={{ scrollSnapType: "none" }}>
            <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
              {/* ١ — عدّ الدرج: صف لكل فئة، العدد × الفئة = المجموع الفرعي. مفيش متوقع في الصفحة */}
              <section aria-label={m.closing.countCash} className="flex min-h-0 flex-col">
                <StepHead n={1} title={m.closing.countCash} note={`(${m.common.egp})`} />
                <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2">
                  {DENOMS.map((d) => {
                    const n = Number(normalizeDigits(counts[d] ?? "")) || 0;
                    const subtotal = d * n * 100;
                    return (
                      <div
                        key={d}
                        className={`flex min-h-[64px] flex-1 items-center gap-3 rounded-[12px] px-4 py-2 transition-colors duration-150 ${
                          n > 0 ? "bg-[#eef6f1]" : "bg-[#f7f7f5]"
                        }`}
                      >
                        <label htmlFor={`closing-denom-${d}`} className="w-[72px] shrink-0 whitespace-nowrap text-[24px] font-bold leading-none">
                          <Num>{formatNumber(d, { digits })}</Num>
                        </label>
                        <span aria-hidden className="text-[18px] font-bold text-ink3">×</span>
                        <input
                          id={`closing-denom-${d}`}
                          name={`denom${d}`}
                          inputMode="numeric"
                          aria-label={`${formatNumber(d, { digits })} ${m.common.egp}`}
                          className="h-12 w-[132px] shrink-0 rounded-[10px] border border-transparent bg-white px-2 pt-0 text-center text-[26px] font-bold outline-none transition-colors duration-150 placeholder:text-ink3/60 focus:border-primary focus:bg-white"
                          placeholder="٠"
                          value={counts[d] ?? ""}
                          onChange={(e) => {
                            setCounts((c) => ({ ...c, [d]: e.target.value }));
                            setReveal(null);
                          }}
                        />
                        <span aria-hidden className="text-[18px] font-bold text-ink3">=</span>
                        <span className="ms-auto text-end">
                          {n > 0 ? (
                            <>
                              <span className="block whitespace-nowrap text-[20px] font-bold leading-tight text-primary-dark">
                                <Money piasters={subtotal} digits={digits} unit={false} />
                              </span>
                              <span className="block text-[14px] font-semibold text-ink3">
                                <Num>{formatNumber(Math.round((subtotal / countedPiasters) * 100), { digits })}</Num>٪
                              </span>
                            </>
                          ) : (
                            <span className="text-[20px] font-bold text-ink3">—</span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* المعدود وتوزيعه، وبعده المتوقع والفرق بعد الكشف */}
              <div className="flex min-h-0 min-w-0 flex-col gap-5">
                <div className="shrink-0 rounded-[14px] bg-[#14171b] px-5 py-4 text-white">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-semibold text-white/60">{m.closing.countedCash}</span>
                    <span className="text-[14.5px] font-semibold text-white/60">
                      <Count value={totalNotes} digits={digits} /> ورقة
                    </span>
                  </p>
                  <p className="mt-1 whitespace-nowrap text-[36px] font-bold leading-tight [&_.text-ink2]:!text-white/60">
                    <Money piasters={countedPiasters} digits={digits} />
                  </p>
                </div>

                {reveal === null ? (
                  <section aria-label="توزيع الفئات" className="flex min-h-0 flex-1 flex-col">
                    <h3 className="shrink-0 text-[16px] font-bold">توزيع الفئات</h3>
                    <ul className="mt-2 flex min-h-0 flex-1 flex-col justify-between gap-1">
                      {DENOMS.map((d) => {
                        const n = Number(normalizeDigits(counts[d] ?? "")) || 0;
                        const share = countedPiasters > 0 ? (d * n * 100) / countedPiasters : 0;
                        return (
                          <li key={d} className="flex items-center gap-3 py-1">
                            <span className="w-[52px] shrink-0 text-[16px] font-bold">
                              <Num>{formatNumber(d, { digits })}</Num>
                            </span>
                            <span className="h-[10px] min-w-0 flex-1 overflow-hidden rounded-full bg-[#f0f0ed]">
                              <span
                                className="block h-full rounded-full bg-[#0a6b3f] transition-[width] duration-200"
                                style={{ width: `${Math.round(share * 100)}%` }}
                              />
                            </span>
                            <span className="w-[64px] shrink-0 text-end text-[15px] font-semibold text-ink2">
                              {n > 0 ? <><Num>{formatNumber(Math.round(share * 100), { digits })}</Num>٪</> : "—"}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}

                {/* ٢ — المتوقع: بيبان بعد الكشف بس */}
                <section aria-label={m.closing.expectedCash} className="shrink-0">
                  <StepHead n={2} title={m.closing.expectedCash} />
                  {reveal === null ? (
                    <p className="mt-1.5 text-[15px] font-medium text-ink3">بيبان بعد المقارنة</p>
                  ) : (
                    <div className="mt-1">
                      <DefRow
                        label={
                          reveal.openingSource === "PREVIOUS_COUNTED"
                            ? m.closing.openingCounted
                            : m.closing.openingSettings
                        }
                        note={
                          reveal.openingSource === "PREVIOUS_COUNTED" && reveal.openingDayKey
                            ? formatDate(new Date(`${reveal.openingDayKey}T12:00:00Z`), { digits })
                            : undefined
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
                      <DefRow label="المتوقع" strong>
                        <Money piasters={reveal.expectedPiasters} digits={digits} />
                      </DefRow>
                    </div>
                  )}
                </section>

                {/* ٣ — الفرق والسبب */}
                <section aria-label={m.closing.variance} className="shrink-0">
                  <StepHead n={3} title={m.closing.variance} />
                  {reveal === null ? (
                    <p className="mt-1.5 text-[15px] font-medium text-ink3">—</p>
                  ) : (
                    <div className="mt-2">
                      <p
                        role="status"
                        className={`text-[20px] font-bold leading-snug ${varianceOk ? "text-primary-dark" : "text-warn"}`}
                      >
                        {varianceOk ? (
                          "مظبوط على القرش"
                        ) : (
                          <>
                            {reveal.variancePiasters < 0 ? "ناقص" : "زايد"}{" "}
                            <Money piasters={Math.abs(reveal.variancePiasters)} digits={digits} />
                          </>
                        )}
                      </p>
                      {!varianceOk ? (
                        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={m.common.notes}>
                          {m.closing.varianceReasons.map((reason) => {
                            const active = note === reason;
                            return (
                              <button
                                key={reason}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setNote(reason)}
                                className={`min-h-10 rounded-[10px] px-3.5 text-[15px] font-semibold transition-colors duration-150 ${
                                  active ? "bg-[#111] text-white" : "bg-[#f3f3f1] text-ink2 hover:text-ink"
                                }`}
                              >
                                {reason}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      <input
                        id="closing-note"
                        name="note"
                        aria-label={m.common.notes}
                        className="field mt-3 !border-transparent"
                        placeholder={varianceOk ? m.closing.expenseNote : "سبب الفرق"}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>

          {/* الزر الأساسي ثابت: مقارنة قبل الكشف، اعتماد بعده */}
          <footer className="flex flex-wrap items-center gap-x-5 gap-y-3 px-6 py-4">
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
    <section className="flex h-full min-h-0 flex-1 flex-col rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2 pt-4" role="tablist">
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
      <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto" style={{ scrollSnapType: "none" }} role="tabpanel">
        {current?.content}
      </div>
    </section>
  );
}
