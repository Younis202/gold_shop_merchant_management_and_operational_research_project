"use client";

// إصدار دمغة وضريبة جديد + حالة ETA — للمعلم بس، والأخطاء بتبان هنا
// مش بتضيع. الإصدار الجديد ما بيعدلش فواتير فاتت.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addTaxRuleAction, updateEtaAction } from "@/lib/infra/actions";

export interface TaxPanelProps {
  damghaEgp: string;
  vatPct: string;
  vatAvg21Egp: string;
  vatAvg18Egp: string;
  vatAvg14Egp: string;
  etaStatus: string;
  taxRegistrationNumber: string;
}

const numField = "field !min-h-11 !w-[108px] shrink-0 text-center text-[17px] font-bold";
const panel = "rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#f0f0f0] py-1.5 last:border-b-0">
      <span className="min-w-0 flex-1 text-[16px] font-medium leading-snug text-ink2">{label}</span>
      {children}
    </div>
  );
}

export function TaxPanel(props: TaxPanelProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fn();
      setMessage(res.ok ? { ok: true, text: success } : { ok: false, text: res.error ?? "الحفظ فشل" });
      if (res.ok) router.refresh();
    } catch {
      setMessage({ ok: false, text: "الحفظ فشل" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${panel} shrink-0 overflow-hidden`} aria-label="إصدار دمغة وضريبة جديد">
      <details className="group">
        <summary className="flex min-h-[46px] cursor-pointer list-none items-center px-6 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
          إصدار دمغة وضريبة جديد
          <span aria-hidden className="ms-auto text-ink3 transition-transform duration-150 group-open:rotate-180">▾</span>
        </summary>
        <form
          className="grid gap-2.5 px-6 pb-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => addTaxRuleAction(new FormData(e.currentTarget)), "الإصدار اتحفظ — الفواتير الجاية بيه");
          }}
        >
          <Row label="ساري من"><input name="effectiveFrom" type="date" className={numField} /></Row>
          <Row label="الدمغة (ج.م/ج)"><input name="damghaEgp" inputMode="decimal" required className={numField} defaultValue={props.damghaEgp} /></Row>
          <Row label="النسبة ٪"><input name="vatPct" inputMode="decimal" required className={numField} defaultValue={props.vatPct} /></Row>
          <Row label="وعاء ٢١ (ج.م/ج)"><input name="vatAvg21Egp" inputMode="decimal" required className={numField} defaultValue={props.vatAvg21Egp} /></Row>
          <Row label="وعاء ١٨ (ج.م/ج)"><input name="vatAvg18Egp" inputMode="decimal" required className={numField} defaultValue={props.vatAvg18Egp} /></Row>
          <Row label="وعاء ١٤ (ج.م/ج)"><input name="vatAvg14Egp" inputMode="decimal" required className={numField} defaultValue={props.vatAvg14Egp} /></Row>
          <input name="sourceNote" className="field !min-h-11 text-[15px]" placeholder="المصدر: قرار / محاسب / منشور" />
          <button type="submit" disabled={busy} className="btn-primary !min-h-11 px-8 text-[16px] disabled:opacity-50">احفظ الإصدار</button>
        </form>
      </details>
      <details className="group border-t border-[#f0f0f0]">
        <summary className="flex min-h-[46px] cursor-pointer list-none items-center px-6 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
          الفاتورة الإلكترونية ETA
          <span className="ms-3 text-[14px] font-bold text-warn">
            {props.etaStatus === "UNCONFIRMED" ? "غير مؤكدة" : props.etaStatus === "REGISTERED" ? "مسجل" : "غير ملزم"}
          </span>
          <span aria-hidden className="ms-auto text-ink3 transition-transform duration-150 group-open:rotate-180">▾</span>
        </summary>
        <form
          className="grid gap-2.5 px-6 pb-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => updateEtaAction(new FormData(e.currentTarget)), "حالة ETA اتحفظت");
          }}
        >
          <p className="text-[14.5px] font-medium leading-relaxed text-ink2">
            الإيصال الإلكتروني إلزامه بقرارات بأسماء الممولين — حالتك بتتعرف بالاستعلام برقم تسجيلك عند مصلحة الضرائب. النظام بيسجل فواتير المحل ومش متكامل مع المصلحة، فمش بديل عنها لو كنت ملزم.
          </p>
          <select name="etaStatus" className="field !min-h-11 text-[16px] font-semibold" defaultValue={props.etaStatus}>
            <option value="UNCONFIRMED">غير مؤكدة — لسه ما استعلمتش</option>
            <option value="REGISTERED">مسجل / ملزم</option>
            <option value="NOT_OBLIGATED">غير ملزم — استعلمت</option>
          </select>
          <input name="taxRegistrationNumber" className="field !min-h-11 text-[16px]" placeholder="رقم التسجيل الضريبي" defaultValue={props.taxRegistrationNumber} />
          <button type="submit" disabled={busy} className="btn-ghost !min-h-11 px-8 text-[16px] disabled:opacity-50">احفظ</button>
        </form>
      </details>
      {message ? (
        <p role="status" className={`mx-6 mb-5 rounded-[12px] px-4 py-3 text-[15px] font-bold ${message.ok ? "bg-[#eef6f1] text-primary-dark" : "bg-[#fdecea] text-warn"}`}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
