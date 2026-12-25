"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { runBackupNowAction, updateBackupScheduleAction } from "@/lib/infra/actions";

/**
 * النسخة الاحتياطية الكاملة والاستعادة — للمعلم بس (السيرفر بيتحقق).
 * التنزيل المشفر بكلمة سر هو الطريق المفضل قبل ما الملف يطلع بره المحل،
 * والاستعادة برقم المعلم السري وكلمة تأكيد، وبعدها الكل يسجل دخول من جديد.
 */
export interface BackupScheduleProps {
  enabled: boolean;
  dir: string;
  hour: number;
  retention: number;
  lastBackupAt: string | null;
  lastBackupError: string | null;
}

export function BackupPanel({ schedule }: { schedule: BackupScheduleProps }) {
  const router = useRouter();
  const [schedBusy, setSchedBusy] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"download" | "restore" | "verify" | "verifyCurrent" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function downloadEncrypted() {
    setBusy("download");
    setMessage(null);
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = passphrase ? "almizan-backup.encrypted.json" : "almizan-backup.json";
      a.click();
      URL.revokeObjectURL(url);
      setMessage({ ok: true, text: passphrase ? "النسخة المشفرة اتنزلت — احفظ كلمة السر في مكان تاني غير الملف" : "النسخة اتنزلت من غير تشفير — خليها على جهازك بس" });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "التنزيل فشل" });
    } finally {
      setBusy(null);
    }
  }

  type Inspection = {
    ok: boolean; error?: string | null; exportedAt?: string | null; totalRows?: number;
    counts?: Record<string, number> | null;
    audit?: { ok: boolean; verified: number; legacy: number; firstBadIndex: number | null } | null;
  };

  function verdictText(d: Inspection, current: boolean): string {
    if (!d.ok) return d.error ?? "الفحص رفض النسخة";
    const date = d.exportedAt ? new Date(d.exportedAt).toLocaleDateString("ar-EG-u-nu-arab") : "";
    const audit = d.audit
      ? `سلسلة التدقيق سليمة (${d.audit.verified.toLocaleString("ar-EG-u-nu-arab")} حدث متتحقق${d.audit.legacy ? ` و${d.audit.legacy.toLocaleString("ar-EG-u-nu-arab")} قديم بالربط بس` : ""})`
      : "مفيش أحداث تدقيق";
    const counts = d.counts
      ? `${d.counts.invoices.toLocaleString("ar-EG-u-nu-arab")} فاتورة · ${d.counts.pieces.toLocaleString("ar-EG-u-nu-arab")} قطعة · ${d.counts.users.toLocaleString("ar-EG-u-nu-arab")} مستخدم`
      : "";
    return `${current ? "نسخة المحل الحالية سليمة وقابلة للاستعادة" : "النسخة سليمة وقابلة للاستعادة"}${date ? ` — بتاريخ ${date}` : ""}. ${counts}. ${audit}. الفحص ما لمسش الدفتر.`;
  }

  async function verify(current: boolean) {
    setBusy(current ? "verifyCurrent" : "verify");
    setMessage(null);
    try {
      let body: Record<string, unknown> = { current: true };
      if (!current) {
        const file = fileRef.current?.files?.[0];
        if (!file) throw new Error("اختار ملف النسخة الأول عشان نفحصه");
        body = { passphrase, backup: JSON.parse(await file.text()) as unknown };
      }
      const res = await fetch("/api/backup/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as Inspection;
      if (!res.ok && !data.counts) throw new Error(data.error ?? "فحص النسخة فشل");
      setMessage({ ok: data.ok, text: verdictText(data, current) });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "فحص النسخة فشل" });
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMessage({ ok: false, text: "اختار ملف النسخة الأول" });
      return;
    }
    setBusy("restore");
    setMessage(null);
    try {
      const backup: unknown = JSON.parse(await file.text());
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, confirm, passphrase, backup }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; note?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "الاستعادة فشلت");
      setMessage({ ok: true, text: data.note ?? "الاستعادة تمت" });
      setTimeout(() => window.location.assign("/login"), 1800);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "الاستعادة فشلت والدفتر الحالي زي ما هو" });
    } finally {
      setBusy(null);
    }
  }

  const field = "field !min-h-11 w-full text-[16px]";
  return (
    <div className="border-t border-[#f0f0f0] py-4">
      <p className="text-[16px] font-bold leading-snug">نسخ تلقائي يومي</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink3">
        {schedule.lastBackupAt
          ? `آخر نسخة: ${new Date(schedule.lastBackupAt).toLocaleString("ar-EG-u-nu-arab", { timeZone: "Africa/Cairo" })}`
          : "لسه مفيش نسخة تلقائية — اكتب مسار قرص تاني وفعّلها. النسخ مشفر بس: حط كلمة سر النسخ تحت واحفظ الجدولة."}
      </p>
      {schedule.lastBackupError ? (
        <p role="alert" className="mt-2 rounded-[12px] bg-[#fdecea] px-4 py-3 text-[15px] font-bold text-warn">
          آخر محاولة فشلت: {schedule.lastBackupError}
        </p>
      ) : null}
      <form
        className="mt-3 grid gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setSchedBusy(true);
          void updateBackupScheduleAction(fd).then((res) => {
            setSchedBusy(false);
            setMessage(res.ok ? { ok: true, text: "جدولة النسخ اتحفظت" } : { ok: false, text: res.error ?? "الحفظ فشل" });
            router.refresh();
          });
        }}
      >
        <label className="block text-[15px] font-bold text-ink2">
          مسار النسخ — قرص تاني أو فلاشة
          <input name="backupDir" defaultValue={schedule.dir} placeholder="D:\\alharamain-backup" className="field !min-h-11 mt-1.5 w-full text-[15px]" dir="ltr" />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-[15px] font-bold text-ink2">
            الساعة
            <input name="backupHour" inputMode="numeric" defaultValue={schedule.hour} className="field !min-h-11 mt-1.5 w-full text-center text-[16px] font-bold" />
          </label>
          <label className="block text-[15px] font-bold text-ink2">
            نسخ محفوظة
            <input name="backupRetention" inputMode="numeric" defaultValue={schedule.retention} className="field !min-h-11 mt-1.5 w-full text-center text-[16px] font-bold" />
          </label>
        </div>
        <label className="block text-[15px] font-bold text-ink2">
          كلمة سر النسخ التلقائي — ٨ حروف على الأقل، فاضية يعني زي ما هي
          <input name="backupPassphrase" type="password" autoComplete="new-password" className="field !min-h-11 mt-1.5 w-full text-[15px]" />
        </label>
        <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-bold text-ink2">
          <input type="checkbox" name="backupEnabled" defaultChecked={schedule.enabled} className="h-5 w-5 accent-[#0a6b3f]" />
          مفعّل كل يوم
        </label>
        <div className="flex flex-wrap gap-2.5">
          <button type="submit" disabled={schedBusy} className="btn-primary !min-h-11 px-6 text-[16px] disabled:opacity-50">احفظ الجدولة</button>
          <button
            type="button"
            disabled={schedBusy}
            className="btn-ghost !min-h-11 px-6 text-[16px] disabled:opacity-50"
            onClick={() => {
              setSchedBusy(true);
              void runBackupNowAction().then((res) => {
                setSchedBusy(false);
                setMessage(res.ok ? { ok: true, text: "النسخة اتكتبت على المسار" } : { ok: false, text: res.error ?? "النسخ فشل" });
                router.refresh();
              });
            }}
          >
            انسخ دلوقتي
          </button>
        </div>
      </form>

      <p className="mt-6 border-t border-[#f0f0f0] pt-4 text-[16px] font-bold leading-snug">نسخة احتياطية كاملة</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink3">
        شفّرها قبل ما تطلع بره المحل. الاستعادة بتمسح الدفتر الحالي وبتلغي كل الجلسات.
      </p>

      <label className="mt-4 block text-[15px] font-bold text-ink2">
        كلمة سر التشفير — ٨ حروف على الأقل
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          className={`${field} mt-1.5`}
          autoComplete="new-password"
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={downloadEncrypted}
          disabled={busy !== null}
          className="btn-ghost !min-h-11 px-6 text-[16px] disabled:opacity-50"
        >
          {passphrase ? "نزل نسخة مشفرة" : "نزل نسخة كاملة"}
        </button>
        <button
          type="button"
          onClick={() => void verify(true)}
          disabled={busy !== null}
          className="btn-ghost !min-h-11 px-6 text-[16px] disabled:opacity-50"
        >
          {busy === "verifyCurrent" ? "بيفحص…" : "افحص نسخة المحل"}
        </button>
      </div>

      <div className="mt-6 border-t border-[#f0f0f0] pt-4">
        <p className="text-[16px] font-bold leading-snug">استعادة من نسخة</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-[15px] font-bold text-ink2 sm:col-span-2">
            ملف النسخة
            <input ref={fileRef} type="file" accept="application/json,.json" className={`${field} mt-1.5`} />
          </label>
          <label className="block text-[15px] font-bold text-ink2">
            رقمك السري
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className={`${field} mt-1.5`}
              autoComplete="current-password"
            />
          </label>
          <label className="block text-[15px] font-bold text-ink2">
            اكتب «استعادة» للتأكيد
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${field} mt-1.5`} />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void verify(false)}
            disabled={busy !== null}
            className="btn-ghost !min-h-11 px-6 text-[16px] disabled:opacity-50"
          >
            {busy === "verify" ? "بيفحص…" : "افحص الملف"}
          </button>
          <button
            type="button"
            onClick={restore}
            disabled={busy !== null || confirm !== "استعادة" || !pin}
            className="min-h-11 rounded-[12px] border border-warn bg-white px-6 text-[16px] font-bold text-warn transition-colors duration-150 hover:bg-[#fdecea] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy === "restore" ? "بيستعيد…" : "استعيد النسخة وامسح الحالي"}
          </button>
        </div>
      </div>

      {message ? (
        <p
          className={`mt-4 rounded-[12px] px-4 py-3 text-[15px] font-bold leading-relaxed ${
            message.ok ? "bg-[#eef6f1] text-primary-dark" : "bg-[#fdecea] text-warn"
          }`}
          role="status"
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
