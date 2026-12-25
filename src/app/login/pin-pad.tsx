"use client";

// لوحة أرقام الرقم السري — شغل كاونتر باللمس، والكتابة من الكيبورد شغالة زي ما هي.
// الأرقام عربية مشرقية على الزراير، والقيمة بتتبعت زي ما اتكتبت والسيرفر بيطبّعها.

import { useState } from "react";

const KEYS = ["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "مسح", "٠", "⌫"] as const;

export function PinPad({ error, label }: { error: boolean; label: string }) {
  const [pin, setPin] = useState("");

  function press(key: (typeof KEYS)[number]) {
    if (key === "مسح") setPin("");
    else if (key === "⌫") setPin((p) => p.slice(0, -1));
    else setPin((p) => (p.length >= 12 ? p : p + key));
  }

  return (
    <>
      <label htmlFor="pin" className="mt-7 block text-[21px] font-bold leading-snug">
        {label}
      </label>
      <input
        id="pin"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        required
        value={pin}
        onChange={(e) => setPin(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={`field mt-3 !min-h-[64px] text-center text-[34px] font-bold tracking-[0.45em] [text-indent:0.45em] placeholder:text-ink3/50 ${
          error ? "!border-warn bg-[#fdecea]" : ""
        }`}
        placeholder="••••"
      />
      <div className="mt-3 grid grid-cols-3 gap-2.5" dir="rtl">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            aria-label={key === "⌫" ? "امسح آخر رقم" : key}
            className={`min-h-[62px] rounded-[12px] bg-[#f7f7f5] font-bold text-[#111] transition-colors duration-150 hover:bg-[#eeeeea] active:bg-[#e2e2e2] ${
              key === "مسح" ? "text-[17px] text-ink2" : "text-[26px]"
            }`}
          >
            {key}
          </button>
        ))}
      </div>
    </>
  );
}
