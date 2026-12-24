import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import { Num } from "@/components/num";
import { messages } from "@/lib/i18n";

const m = messages("ar");

/* نظام المكونات — معرض منظم بلا زخرفة: توكنز، خط وأرقام، أزرار وحقول
   بحالاتها، جدول وحالات، وقواعد الشاشة. الصفحة نفسها لازم تبقى مثال
   على اللي بتوصفه: لوحات بيضاء واسعة على بورسلين، إشارة خضراء واحدة،
   والأحمر للخطر بس. */

const NAV = [
  { id: "tokens", label: "الألوان" },
  { id: "type", label: "الخط والأرقام" },
  { id: "controls", label: "الأزرار والحقول" },
  { id: "table", label: "الجدول والحالات" },
  { id: "rules", label: "قواعد الشاشة" },
] as const;

function Section({ id, title, rule, children }: { id: string; title: string; rule: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-[#f0f0f0] py-8 first:border-t-0 first:pt-2">
      <h2 className="text-[21px] font-bold leading-snug">{title}</h2>
      <p className="mt-1.5 max-w-[640px] text-[16px] leading-relaxed text-ink2">{rule}</p>
      <div className="mt-6">{children}</div>
    </section>
  );
}

const TOKENS: { name: string; hex: string; use: string }[] = [
  { name: "بورسلين", hex: "#F5F5F5", use: "أرضية الشاشة" },
  { name: "أبيض", hex: "#FFFFFF", use: "اللوحات والجداول" },
  { name: "سطح هادي", hex: "#F3F3F1", use: "خلفية الحقول" },
  { name: "خط فاصل", hex: "#F0F0F0", use: "فواصل جوه اللوحة" },
  { name: "حبر", hex: "#111111", use: "النص والأرقام الأساسية" },
  { name: "حبر ثاني", hex: "#3F3F3F", use: "نص مساعد" },
  { name: "رمادي", hex: "#737373", use: "عناوين صغيرة وتلميحات" },
  { name: "أخضر الإشارة", hex: "#0A6B3F", use: "الفعل الأساسي والصح بس" },
  { name: "أحمر الخطر", hex: "#B42318", use: "الخطر والفرق والنقص بس" },
];

const TYPE_SCALE: { size: number; use: string; sample: string }[] = [
  { size: 32, use: "عنوان الشاشة", sample: m.closing.title },
  { size: 21, use: "عنوان لوحة", sample: m.closing.invoicesToday },
  { size: 18, use: "عنوان قسم جوه لوحة", sample: m.closing.countCash },
  { size: 16, use: "نص أساسي", sample: m.closing.expectedFormula },
  { size: 15, use: "نص مساعد — أصغر حاجة", sample: m.closing.auditNote },
];

const RULES: { title: string; body: string }[] = [
  { title: "شاشة ثابتة", body: "الصفحة ما بتسكرولش. اللوحات والجداول بتسكرول جواها، والزر الأساسي باين دايمًا." },
  { title: "تنظيم قبل زخرفة", body: "جداول وسطور تعريف ولوحات بيضاء واسعة. مفيش كارت جوه كارت ولا بلاطات ملونة بلا معنى." },
  { title: "إشارة واحدة", body: "الأخضر للفعل الأساسي والصح. الأحمر للخطر والفرق بس. الباقي حبر ورمادي." },
  { title: "عنوان بلا مربع أيقونة", body: "العنوان كلام واضح. مفيش مربع أيقونة جنبه ولا كبسولة نقطة ولا ختم ولا دايرة تقدم." },
  { title: "رقم واحد مرة واحدة", body: "الرقم بيظهر في مكانه الصح بس، ما بيتكررش في عنوان وبلاطة وزر." },
  { title: "أرقام عربية", body: "الأرقام عربية مشرقية (٠١٢٣) في كل حتة، والاتجاه من اليمين لليسار أساس." },
  { title: "فراغ محسوب", body: "مفيش فراغ ميت جنب زحمة. كل لوحة واخدة مساحتها على قد شغلها." },
];

export default function SystemPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <header className="org-head flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-[28px] font-bold leading-tight">نظام المكونات</h1>
        <span className="text-[15px] font-semibold text-ink3">المرجع اللي كل شاشة بتتبني عليه</span>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[220px_minmax(0,1fr)] lg:overflow-visible">
        <nav
          aria-label="أقسام النظام"
          className="h-fit rounded-[18px] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] max-lg:flex max-lg:flex-wrap max-lg:gap-1.5"
        >
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="flex min-h-11 items-center rounded-[10px] px-3.5 text-[16px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#f3f3f1] hover:text-ink"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="scroll-afford min-h-0 overflow-y-auto rounded-[18px] bg-white px-7 py-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-9">
          <Section
            id="tokens"
            title="الألوان"
            rule="بورسلين وأبيض وحبر، وإشارة خضراء واحدة للفعل، وأحمر للخطر بس. مفيش ألوان باستيل بلا معنى."
          >
            <table className="w-full border-collapse text-[16px]">
              <tbody>
                {TOKENS.map((t) => (
                  <tr key={t.hex + t.name} className="border-b border-[#f0f0f0] last:border-b-0">
                    <td className="w-[52px] py-2.5 pe-4">
                      <span
                        aria-hidden
                        className="block size-9 rounded-[10px] border border-[#ececec]"
                        style={{ background: t.hex }}
                      />
                    </td>
                    <td className="py-2.5 pe-4 font-bold">{t.name}</td>
                    <td className="py-2.5 pe-4 font-medium text-ink2">{t.use}</td>
                    <td dir="ltr" className="py-2.5 text-end font-semibold text-ink3">
                      {t.hex}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section
            id="type"
            title="الخط والأرقام"
            rule="خمس درجات بس، ومفيش نص أصغر من ١٥. الأرقام عربية مشرقية ومتساوية العرض عشان الأعمدة تستقيم."
          >
            <div>
              {TYPE_SCALE.map((t) => (
                <div
                  key={t.size}
                  className="flex flex-wrap items-baseline gap-x-8 gap-y-1 border-b border-[#f0f0f0] py-3.5 last:border-b-0"
                >
                  <span className="w-[190px] shrink-0 text-[15px] font-semibold text-ink3">
                    {t.use} · <Num>{t.size === 32 ? "٣٢" : t.size === 21 ? "٢١" : t.size === 18 ? "١٨" : t.size === 16 ? "١٦" : "١٥"}</Num>
                  </span>
                  <span className="min-w-0 font-bold leading-snug" style={{ fontSize: t.size }}>
                    {t.sample}
                  </span>
                </div>
              ))}
              <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1 py-3.5">
                <span className="w-[190px] shrink-0 text-[15px] font-semibold text-ink3">رقم بطل</span>
                <span className="text-[52px] font-bold leading-none">
                  <Num>٥٬٢٤٠</Num>
                  <span className="ms-2 text-[18px] font-semibold text-ink3">{m.common.egp}</span>
                </span>
              </div>
            </div>
          </Section>

          <Section
            id="controls"
            title="الأزرار والحقول"
            rule="زر أساسي أخضر واحد في الشاشة. الباقي أبيض بحد خفيف أو نص. الحقل هادي وبيوضح لما يتلمس، والغلط أحمر بكلام واضح."
          >
            <div className="flex flex-wrap items-center gap-3">
              <Button>{m.pos.payAndPrint}</Button>
              <Button variant="ghost">{m.pos.addOldGold}</Button>
              <Button variant="ghost" aria-pressed="true">
                {m.pos.allPieces}
              </Button>
              <Button variant="text">{m.dashboard.openInventory}</Button>
              <Button disabled>{m.common.save}</Button>
              <Button variant="ghost" disabled>
                {m.common.print}
              </Button>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.inventory.piece}</span>
                <input className="field" placeholder={m.inventory.nameExample} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">
                  {m.common.netWeight} ({m.common.gram})
                </span>
                <input className="field text-center font-bold" placeholder="٠٫٠٠٠" inputMode="decimal" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.common.karat}</span>
                <select className="field" defaultValue="21">
                  <option value="24">
                    {m.common.karat} ٢٤
                  </option>
                  <option value="21">
                    {m.common.karat} ٢١
                  </option>
                  <option value="18">
                    {m.common.karat} ١٨
                  </option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">
                  {m.common.making} ({m.common.egp})
                </span>
                <input className="field !border-warn bg-[#fdecea]" defaultValue="١٤٠" aria-invalid="true" />
                <span className="mt-1.5 block text-[15px] font-bold text-warn">{m.pos.discountLimit}</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.common.search}</span>
                <input className="field" placeholder={m.pos.scanPlaceholder} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.common.notes}</span>
                <input className="field" placeholder="—" disabled />
              </label>
            </div>
          </Section>

          <Section
            id="table"
            title="الجدول والحالات"
            rule="الجدول هو الشغل: عنوان عمود هادي، سطور بفواصل خفيفة، أرقام شمال متساوية، وإجمالي بخط فوقه. الحالة كلمة بلونها، مش كبسولة."
          >
            <div className="overflow-x-auto">
              <table className="tbl min-w-[560px] [&_th]:!bg-white [&_th]:!px-4 [&_td]:!px-4">
                <thead>
                  <tr>
                    <th>{m.inventory.piece}</th>
                    <th className="num-cell">{m.pos.netGram}</th>
                    <th className="num-cell">{m.inventory.makingPerGramCol}</th>
                    <th>{m.common.status}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="!min-w-0 font-semibold">
                      {m.inventory.categories.BRACELET} · {m.common.karat} <Num>٢١</Num>
                    </td>
                    <td className="num-cell font-bold">
                      <Num>١٦٫٤٢٠</Num>
                    </td>
                    <td className="num-cell">
                      <Num>١٧٠</Num>
                    </td>
                    <td className="font-bold text-primary-dark">{m.inventory.statuses.IN_STOCK}</td>
                  </tr>
                  <tr>
                    <td className="!min-w-0 font-semibold">
                      {m.inventory.categories.CHAIN} · {m.common.karat} <Num>٢١</Num>
                    </td>
                    <td className="num-cell font-bold">
                      <Num>١٤٫٧٥٠</Num>
                    </td>
                    <td className="num-cell">
                      <Num>١٤٠</Num>
                    </td>
                    <td className="font-bold text-warn">{m.dashboard.deadStock}</td>
                  </tr>
                  <tr>
                    <td className="!min-w-0 font-semibold">
                      {m.inventory.categories.RING} · {m.common.karat} <Num>١٨</Num>
                    </td>
                    <td className="num-cell font-bold">
                      <Num>٤٫١٠٠</Num>
                    </td>
                    <td className="num-cell">
                      <Num>١٩٠</Num>
                    </td>
                    <td className="font-semibold text-ink3">{m.inventory.statuses.RESERVED}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td className="!min-w-0">{m.common.total}</td>
                    <td className="num-cell">
                      <Num>٣٥٫٢٧٠</Num>
                    </td>
                    <td />
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="mt-8 grid gap-3 lg:grid-cols-2">
              <p role="status" className="rounded-[12px] bg-[#eef6f1] px-5 py-4 text-[16px] font-bold text-primary-dark">
                {m.pos.invoiceDone}
              </p>
              <p role="alert" className="rounded-[12px] bg-[#fdecea] px-5 py-4 text-[16px] font-bold text-warn">
                {m.closing.varianceShort} <Num>٢٥٠</Num> {m.common.egp} — {m.closing.varianceExplain}
              </p>
            </div>
            <p className="mt-3 rounded-[12px] bg-[#f5f5f5] px-5 py-8 text-center text-[16px] font-medium text-ink3">
              {m.pos.emptyTicket}
            </p>
          </Section>

          <Section id="rules" title="قواعد الشاشة" rule="دي القواعد اللي أي شاشة جديدة بتتحاسب عليها قبل ما تتسلم.">
            <dl>
              {RULES.map((r) => (
                <div
                  key={r.title}
                  className="grid gap-x-8 gap-y-1 border-b border-[#f0f0f0] py-3.5 last:border-b-0 sm:grid-cols-[220px_minmax(0,1fr)]"
                >
                  <dt className="text-[16px] font-bold leading-snug">{r.title}</dt>
                  <dd className="text-[16px] leading-relaxed text-ink2">{r.body}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </div>
      </div>
    </div>
  );
}
