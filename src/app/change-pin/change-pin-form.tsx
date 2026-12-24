"use client";

// تغيير الرقم المؤقت: الحالي ثم الجديد مرتين. بعد النجاح دخول الشغل على طول.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { changeOwnPinAction, logoutAction } from "@/lib/infra/actions";

const pinField =
  "field !min-h-[60px] text-center text-[30px] font-bold tracking-[0.4em] [text-indent:0.4em] placeholder:text-ink3/50";

export function ChangePinForm({ homePath }: { homePath: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const res = await changeOwnPinAction(new FormData(e.currentTarget)).catch(() => ({
          ok: false,
          error: "حصلت مشكلة — جرّب تاني",
        }));
        if (res.ok) {
          router.replace(homePath);
          router.refresh();
        } else {
          setError(res.error ?? "حصلت مشكلة — جرّب تاني");
          setBusy(false);
        }
      }}
    >
      <label htmlFor="current-pin" className="block">
        <span className="mb-2 block text-[17px] font-bold">الرقم المؤقت الحالي</span>
        <input
          id="current-pin"
          name="currentPin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          required
          autoFocus
          className={pinField}
          placeholder="••••"
        />
      </label>
      <label htmlFor="new-pin" className="block">
        <span className="mb-2 block text-[17px] font-bold">رقمك الجديد · من ٤ لـ ٦ أرقام</span>
        <input
          id="new-pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          className={pinField}
          placeholder="••••"
        />
      </label>
      <label htmlFor="new-pin-confirm" className="block">
        <span className="mb-2 block text-[17px] font-bold">أكّد الرقم الجديد</span>
        <input
          id="new-pin-confirm"
          name="pinConfirm"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          className={pinField}
          placeholder="••••"
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-[12px] bg-[#fdecea] px-5 py-3.5 text-[16px] font-bold text-warn">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className="btn-primary !min-h-[60px] w-full text-[20px] disabled:opacity-50">
        احفظ وادخل
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void logoutAction()}
        className="min-h-11 text-[16px] font-bold text-ink2 transition-colors duration-150 hover:text-ink"
      >
        خروج
      </button>
    </form>
  );
}
