import { describe, expect, it } from "vitest";
import { fillDaySeries, forecastDailyGrams, quoteDecisionError, quoteError, quoteStats } from "./or";

function series(days: number, mg: number, start = "2026-11-01") {
  return Array.from({ length: days }, (_, i) => ({
    dayKey: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    outMg: mg,
  }));
}

describe("forecast gate — no guessing", () => {
  it("refuses under 60 calendar days", () => {
    const f = forecastDailyGrams(series(59, 10_000));
    expect(f.ready).toBe(false);
    if (!f.ready) expect(f.calendarDays).toBe(59);
  });
  it("refuses when selling days are sparse even over a long span", () => {
    const sparse = series(60, 0).map((d, i) => ({ ...d, outMg: i % 6 === 0 ? 10_000 : 0 }));
    const f = forecastDailyGrams(sparse);
    expect(f.ready).toBe(false);
    if (!f.ready) expect(f.sellingDays).toBe(10);
  });
  it("EWMA on a constant series returns that constant with a tight band", () => {
    const f = forecastDailyGrams(series(70, 10_000));
    expect(f.ready).toBe(true);
    if (f.ready) {
      expect(f.dailyMg).toBe(10_000);
      expect(f.lowMg).toBe(10_000);
      expect(f.weeklyMg).toBe(70_000);
    }
  });
  it("fills empty days with zero instead of skipping them", () => {
    const filled = fillDaySeries([
      { dayKey: "2026-11-01", outMg: 5_000 },
      { dayKey: "2026-11-04", outMg: 7_000 },
    ]);
    expect(filled.map((d) => d.outMg)).toEqual([5_000, 0, 0, 7_000]);
  });
});

describe("quote stats", () => {
  it("conversion is bought over decided only — open quotes are not failures", () => {
    const decided = [
      ...Array.from({ length: 15 }, () => ({ gramsMg: 5_000, reason: null, status: "BOUGHT" })),
      ...Array.from({ length: 5 }, () => ({ gramsMg: 5_000, reason: "السعر", status: "LEFT" })),
      ...Array.from({ length: 30 }, () => ({ gramsMg: 5_000, reason: null, status: "OPEN" })),
    ];
    const s = quoteStats(decided);
    expect(s.open).toBe(30);
    expect(s.decided).toBe(20);
    expect(s.conversionBps).toBe(7500); // ١٥ من ٢٠ محسوم — المفتوح بره المقام
    expect(s.topReason).toBe("السعر");
  });
  it("small decided sample = no conversion claim", () => {
    const s = quoteStats([
      { gramsMg: 10_000, reason: "السعر", status: "LEFT" },
      { gramsMg: 5_000, reason: null, status: "BOUGHT" },
      { gramsMg: 3_000, reason: null, status: "OPEN" },
    ]);
    expect(s.conversionBps).toBeNull();
    expect(s.open).toBe(1);
    expect(s.quotedGramsMg).toBe(18_000);
  });
  it("no movement = no conversion claim", () => {
    expect(quoteStats([]).conversionBps).toBeNull();
  });
  it("decision: open only, left needs a known reason", () => {
    expect(quoteDecisionError({ status: "OPEN", decision: "BOUGHT", reason: null })).toBeNull();
    expect(quoteDecisionError({ status: "OPEN", decision: "LEFT", reason: "المصنعية" })).toBeNull();
    expect(quoteDecisionError({ status: "OPEN", decision: "LEFT", reason: null })).not.toBeNull();
    expect(quoteDecisionError({ status: "OPEN", decision: "LEFT", reason: "مزاج" })).not.toBeNull();
    expect(quoteDecisionError({ status: "BOUGHT", decision: "LEFT", reason: "السعر" })).not.toBeNull();
    expect(quoteDecisionError({ status: "OPEN", decision: "MAYBE", reason: null })).not.toBeNull();
  });
  it("validates quote input", () => {
    expect(quoteError({ karat: 21, gramsMg: 10_000, makingPiastersPerGram: 15_000, reason: "السعر" })).toBeNull();
    expect(quoteError({ karat: 99, gramsMg: 0, makingPiastersPerGram: 0, reason: null })).not.toBeNull();
    expect(quoteError({ karat: 21, gramsMg: -1, makingPiastersPerGram: 0, reason: null })).not.toBeNull();
    expect(quoteError({ karat: 21, gramsMg: 0, makingPiastersPerGram: 0, reason: "مزاج" })).not.toBeNull();
  });
});
