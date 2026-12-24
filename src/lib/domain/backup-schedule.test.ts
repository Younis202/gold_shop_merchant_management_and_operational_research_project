import { describe, expect, it } from "vitest";
import { backupDue, backupScheduleError, backupsToPrune } from "./backup-schedule";

const base = { enabled: true, dir: "D:/almizan-backup", hour: 23, retention: 14, lastBackupAt: null };
// 2026-12-24T21:30Z = 23:30 Cairo (UTC+2)
const lateCairo = new Date("2026-12-24T21:30:00Z");
const earlyCairo = new Date("2026-12-24T10:00:00Z");

describe("backupDue", () => {
  it("due after the Cairo hour with no backup today", () => {
    expect(backupDue(base, lateCairo)).toBe(true);
  });
  it("not due before the hour", () => {
    expect(backupDue(base, earlyCairo)).toBe(false);
  });
  it("not due twice the same Cairo day", () => {
    expect(backupDue({ ...base, lastBackupAt: new Date("2026-12-24T21:05:00Z") }, lateCairo)).toBe(false);
  });
  it("catches up next day if the machine was off", () => {
    expect(
      backupDue({ ...base, lastBackupAt: new Date("2026-12-22T21:05:00Z") }, lateCairo),
    ).toBe(true);
  });
  it("disabled or no path = never due", () => {
    expect(backupDue({ ...base, enabled: false }, lateCairo)).toBe(false);
    expect(backupDue({ ...base, dir: "  " }, lateCairo)).toBe(false);
  });
});

describe("schedule validation + retention", () => {
  it("rejects empty path and bad hour/retention", () => {
    expect(backupScheduleError({ dir: "", hour: 23, retention: 14 })).not.toBeNull();
    expect(backupScheduleError({ dir: "D:/x", hour: 24, retention: 14 })).not.toBeNull();
    expect(backupScheduleError({ dir: "D:/x", hour: 23, retention: 0 })).not.toBeNull();
    expect(backupScheduleError({ dir: "D:/x", hour: 23, retention: 14 })).toBeNull();
  });
  it("prunes whole backup roots beyond retention, keeps other files", () => {
    const files = [
      "almizan-auto-2026-12-20.json", "almizan-auto-2026-12-20.db",
      "almizan-auto-2026-12-21.encrypted.json", "almizan-auto-2026-12-21.db",
      "almizan-auto-2026-12-22.json", "almizan-auto-2026-12-22.db",
      "notes.txt",
    ];
    expect(backupsToPrune(files, 2).sort()).toEqual([
      "almizan-auto-2026-12-20.db",
      "almizan-auto-2026-12-20.json",
    ]);
  });
});
