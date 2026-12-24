"use client";

import { useRef, useState } from "react";

/**
 * النسخة الاحتياطية الكاملة والاستعادة — للمعلم بس (السيرفر بيتحقق).
 * التنزيل المشفر بكلمة سر هو الطريق المفضل قبل ما الملف يطلع بره المحل،
 * والاستعادة برقم المعلم السري وكلمة تأكيد، وبعدها الكل يسجل دخول من جديد.
 */
export function BackupPanel() {
  const [passphrase, setPassphrase] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"download" | "restore" | null>(null);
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
      <p className="text-[16px] font-bold leading-snug">نسخة احتياطية كاملة واستعادة</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink3">
        النسخة الكاملة فيها كل الدفتر والمستخدمين، وبيها النظام يرجع زي ما كان لو الجهاز ضاع.
        شفرها بكلمة سر قبل ما تحفظها بره المحل. الاستعادة بتمسح الدفتر الحالي وترجع النسخة،
        وبعدها كل الجلسات بتتلغي.
      </p>

      <label className="mt-4 block text-[15px] font-bold text-ink2">
        كلمة سر التشفير (٨ حروف على الأقل — للتنزيل المشفر ولفتح نسخة مشفرة)
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          className={`${field} mt-1.5`}
          autoComplete="new-password"
        />
      </label>
      <button
        type="button"
        onClick={downloadEncrypted}
        disabled={busy !== null}
        className="btn-ghost mt-3 !min-h-11 px-6 text-[16px] disabled:opacity-50"
      >
        {passphrase ? "نزل نسخة مشفرة" : "نزل نسخة كاملة"}
      </button>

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
        <button
          type="button"
          onClick={restore}
          disabled={busy !== null || confirm !== "استعادة" || !pin}
          className="mt-4 min-h-11 rounded-[12px] border border-warn bg-white px-6 text-[16px] font-bold text-warn transition-colors duration-150 hover:bg-[#fdecea] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy === "restore" ? "بيستعيد…" : "استعيد النسخة وامسح الحالي"}
        </button>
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
