import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown, Gem, Plus, Search } from "lucide-react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addPieceAction } from "@/lib/infra/actions";
import { boardPrice, getSettings, goldPosition, latestBoard } from "@/lib/infra/queries";
import { assessDeadStock, isKarat, type Karat } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";
import { StocktakeClient } from "./stocktake-client";
import { PieceTagPrint } from "@/components/print";

const m = messages("ar");
export const dynamic = "force-dynamic";

/** الحالة كلمة ملوّنة بس: أخضر = متاحة، أحمر = خطر، والباقي حبر هادي. */
function statusClass(status: string): string {
  return status === "IN_STOCK" ? "text-primary-dark" : status === "SOLD" ? "text-ink3" : "text-ink2";
}

/** لوح ملخص أبيض سادة: عنوان صغير فوق ورقم كبير تحت — من غير أيقونة ولا باستيل. */
function Slab({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="kpi-slab flex min-w-0 flex-col justify-between gap-2 rounded-[18px] bg-white px-6 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <span className="text-[15px] font-medium text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[30px] font-bold leading-none [@media(max-height:840px)]:text-[25px]">{children}</span>
    </div>
  );
}

/**
 * المخزون — عندنا إيه بالجرام؟
 * شريط ملخص أبيض (الخزنة، قطع، قيمة المعدن، توزيع العيارات صفوفًا)،
 * جدول قطع يمرّر داخليًا، وعمود جانبي: الراكدة قائمة مضغوطة، الجرد،
 * وضيف قطعة مطوية. الصفحة نفسها ما بتمرّرش.
 */
export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; karat?: string; status?: string; q?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const [settings, board, position, pieces] = await Promise.all([
    getSettings(),
    latestBoard(),
    goldPosition(),
    db.piece.findMany({ where: { tenantId: TENANT_ID }, orderBy: [{ status: "asc" }, { karat: "desc" }, { intakeAt: "asc" }] }),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const inStock = pieces.filter((p) => p.status === "IN_STOCK" || p.status === "RESERVED");
  const totalMg = inStock.reduce((s, p) => s + p.netMg, 0) + position.looseByKarat.reduce((s, r) => s + r.netMg, 0);
  const totalValue = inStock.reduce(
    (s, p) => s + (isKarat(p.karat) ? Math.round((p.netMg * boardPrice(board, p.karat, "buy")) / 1000) : 0),
    0,
  );
  const deadPieces = inStock
    .filter((p) => p.status === "IN_STOCK" && isKarat(p.karat))
    .map((p) => ({
      piece: p,
      assessment: assessDeadStock({
        intakeAt: p.intakeAt,
        now: new Date(),
        netMg: p.netMg,
        karat: p.karat as Karat,
        buyPiastersPerGram: boardPrice(board, p.karat as Karat, "buy"),
        sunkMakingPiasters: Math.round((p.netMg * p.makingPiastersPerGram) / 1000),
        costOfCapitalBpsPerMonth: settings.costOfCapitalBpsPerMonth,
        deadAfterDays: settings.deadAfterDays,
      }),
    }))
    .filter((d) => d.assessment.isDead)
    .sort((a, b) => b.assessment.frozenPiasters - a.assessment.frozenPiasters);
  const deadCount = deadPieces.length;
  const looseMg = position.looseByKarat.reduce((sum, r) => sum + r.netMg, 0);

  const cat = sp.cat ?? "ALL";
  const karat = Number(sp.karat ?? 0);
  const status = sp.status ?? "ALL";
  const q = (sp.q ?? "").trim();
  const shown = pieces.filter(
    (p) =>
      (cat === "ALL" || p.category === cat) &&
      (karat === 0 || p.karat === karat) &&
      (status === "ALL" || p.status === status) &&
      (q === "" || p.name.includes(q) || p.tag.includes(q)),
  );
  const categories = [...new Set(inStock.map((p) => p.category))];
  const link = (patch: Record<string, string>) => {
    const params = new URLSearchParams({ cat, karat: String(karat), status, ...(q ? { q } : {}), ...patch });
    return `/inventory?${params.toString()}`;
  };

  const shownNetMg = shown.reduce((sum, piece) => sum + piece.netMg, 0);
  const shownValue = shown.reduce(
    (sum, piece) => sum + (isKarat(piece.karat) ? Math.round((piece.netMg * boardPrice(board, piece.karat, "buy")) / 1000) : 0),
    0,
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{m.inventory.title}</h1>
        <Link href="/pos" className="btn-ghost ms-auto !min-h-11">
          {m.inventory.sellFromPos}
        </Link>
      </header>

      {/* ── شريط الملخص: ألواح بيضاء سادة + توزيع العيارات صفوف منظمة ── */}
      <section className="grid shrink-0 grid-cols-2 gap-4 xl:grid-cols-[1fr_0.65fr_1.25fr_1.7fr]">
        <Slab label={m.dashboard.stockTotal}>
          <Weight mg={totalMg} digits={digits} />
        </Slab>
        <Slab label={m.inventory.piecesInShop}>
          <Count value={inStock.length} digits={digits} />
        </Slab>
        <Slab label={m.inventory.metalValueBuy}>
          <Money piasters={totalValue} digits={digits} />
        </Slab>
        <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 rounded-[18px] bg-white px-6 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:col-span-1">
          {position.stockByKarat.map((row) => (
            <div key={row.karat} className="flex items-center gap-3 text-[15px] leading-snug">
              <span className="w-16 shrink-0 font-semibold">
                {m.common.karat} <Count value={row.karat} digits={digits} />
              </span>
              <span aria-hidden className="h-1.5 min-w-6 flex-1 overflow-hidden rounded-full bg-[#ececec]">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${totalMg > 0 ? Math.max(2, Math.min(100, (row.netMg / totalMg) * 100)) : 0}%` }}
                />
              </span>
              <span className="shrink-0 whitespace-nowrap font-bold">
                <Weight mg={row.netMg} digits={digits} />
              </span>
              <span className="w-20 shrink-0 whitespace-nowrap text-end text-ink3">
                <Count value={row.pieces} digits={digits} /> {m.common.pieces}
              </span>
            </div>
          ))}
          {looseMg !== 0 ? (
            <div className="flex items-center gap-3 text-[15px] leading-snug">
              <span className="w-16 shrink-0 font-semibold">{m.inventory.looseMetal}</span>
              <span aria-hidden className="h-1.5 min-w-6 flex-1 overflow-hidden rounded-full bg-[#ececec]">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${totalMg > 0 ? Math.max(2, Math.min(100, (Math.abs(looseMg) / totalMg) * 100)) : 0}%` }}
                />
              </span>
              <span className="shrink-0 whitespace-nowrap font-bold">
                <Weight mg={looseMg} digits={digits} />
              </span>
              <span className="w-20 shrink-0" />
            </div>
          ) : null}
          {position.stockByKarat.length === 0 && looseMg === 0 ? (
            <p className="text-[15px] text-ink3">{m.common.empty}</p>
          ) : null}
        </div>
      </section>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* ── القطع: جدول واحد يمرّر داخليًا، والإجمالي ثابت تحت ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <div className="flex shrink-0 flex-wrap items-baseline gap-x-3 px-6 pt-5">
            <h2 className="text-[20px] font-bold leading-snug">{m.inventory.piece}</h2>
            <span className="text-[15px] text-ink3">
              <Count value={shown.length} digits={digits} /> {m.common.pieces}
            </span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 px-6 pb-4 pt-3">
            <div className="flex shrink-0 gap-1 rounded-xl bg-[#f3f3f1] p-1" role="group" aria-label={m.common.status}>
              {[
                ["ALL", m.inventory.allStatuses],
                ["IN_STOCK", m.inventory.statuses.IN_STOCK],
                ["RESERVED", m.inventory.statuses.RESERVED],
                ["SOLD", m.inventory.statuses.SOLD],
              ].map(([value, label]) => (
                <Link
                  key={value}
                  href={link({ status: value })}
                  aria-pressed={status === value}
                  className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[15px] leading-snug transition ${
                    status === value ? "bg-[#111] font-bold text-white" : "font-medium text-ink2 hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>
            <form action="/inventory" className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <input type="hidden" name="status" value={status} />
              <select name="karat" defaultValue={String(karat)} className="field !min-h-11 !w-auto shrink-0" aria-label={m.common.karat}>
                <option value="0">{m.common.all}</option>
                {[24, 21, 18, 14].map((k) => (
                  <option key={k} value={k}>
                    {m.common.karat} {formatNumber(k, { digits })}
                  </option>
                ))}
              </select>
              <select name="cat" defaultValue={cat} className="field !min-h-11 !w-auto shrink-0" aria-label={m.inventory.category}>
                <option value="ALL">{m.common.all}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {m.inventory.categories[c as keyof typeof m.inventory.categories] ?? c}
                  </option>
                ))}
              </select>
              <div className="relative min-w-40 flex-1">
                <Search size={18} strokeWidth={1.9} aria-hidden className="pointer-events-none absolute inset-y-0 start-3.5 my-auto text-ink3" />
                <input name="q" defaultValue={q} placeholder={m.inventory.searchNameCode} className="field !min-h-11 !ps-10" />
              </div>
              <button type="submit" className="btn-primary !min-h-11 shrink-0 !px-5">
                {m.common.search}
              </button>
            </form>
          </div>

          <div className="tbl-scroll tbl-scroll--foot min-h-0 flex-1 overflow-auto">
            <table className="tbl min-w-[640px] [&_td]:!px-2 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-6 [&_th]:!px-2 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-6">
              <thead>
                <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                  <th>{m.inventory.tag}</th>
                  <th>{m.inventory.piece}</th>
                  <th>{m.common.karat}</th>
                  <th className="num-cell">{m.inventory.netShort} ({m.common.gram})</th>
                  <th className="num-cell">{m.inventory.makingPerGramCol}</th>
                  <th>{m.inventory.age} · {m.common.status}</th>
                  <th className="num-cell">{m.common.metalValue} ({m.common.egp})</th>
                  <th aria-label={m.inventory.printTag} />
                </tr>
              </thead>
              <tbody>
                {shown.map((piece) => {
                  const dead =
                    piece.status === "IN_STOCK" && isKarat(piece.karat)
                      ? assessDeadStock({
                          intakeAt: piece.intakeAt,
                          now: new Date(),
                          netMg: piece.netMg,
                          karat: piece.karat,
                          buyPiastersPerGram: boardPrice(board, piece.karat, "buy"),
                          sunkMakingPiasters: Math.round((piece.netMg * piece.makingPiastersPerGram) / 1000),
                          costOfCapitalBpsPerMonth: settings.costOfCapitalBpsPerMonth,
                          deadAfterDays: settings.deadAfterDays,
                        })
                      : null;
                  const ageDays = Math.floor((Date.now() - piece.intakeAt.getTime()) / 86_400_000);
                  const value = isKarat(piece.karat) ? Math.round((piece.netMg * boardPrice(board, piece.karat, "buy")) / 1000) : 0;
                  return (
                    <tr key={piece.id} className={piece.status === "SOLD" ? "opacity-55" : undefined}>
                      <td className="whitespace-nowrap font-semibold"><bdi>{piece.tag}</bdi></td>
                      <td className="min-w-0">
                        <span className="flex items-center gap-2">
                          {piece.photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={piece.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-[10px] object-cover" />
                          ) : (
                            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#f1f1ee] text-[#8a6d1f]"><Gem size={18} strokeWidth={1.7} /></span>
                          )}
                          <span className="min-w-0">
                        <span className="block max-w-36 truncate font-bold leading-snug" title={piece.name}>{piece.name}</span>
                        <span className="mt-0.5 block whitespace-nowrap text-[14px] text-ink3">
                          {m.inventory.categories[piece.category as keyof typeof m.inventory.categories] ?? piece.category}
                          {piece.stoneMg > 0 ? (
                            <> · {m.inventory.stoneShort} <Weight mg={piece.stoneMg} digits={digits} /></>
                          ) : null}
                        </span>
                          </span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap"><Count value={piece.karat} digits={digits} /></td>
                      <td className="num-cell whitespace-nowrap text-[17px] font-bold">
                        <Weight mg={piece.netMg} digits={digits} unit={false} />
                      </td>
                      <td className="num-cell whitespace-nowrap">
                        <Money piasters={piece.makingPiastersPerGram} digits={digits} unit={false} fixed />
                      </td>
                      <td className="whitespace-nowrap">
                        <Count value={ageDays} digits={digits} /> {m.inventory.day}
                        {" · "}
                        <span className={`font-semibold ${statusClass(piece.status)}`}>
                          {m.inventory.statuses[piece.status as keyof typeof m.inventory.statuses] ?? piece.status}
                        </span>
                        {dead?.isDead ? (
                          <span className="mt-0.5 block text-[14px] font-semibold text-warn">
                            {m.dashboard.deadStock} · {m.dashboard.frozen}{" "}
                            <Money piasters={dead.frozenPiasters} digits={digits} />
                          </span>
                        ) : null}
                      </td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Money piasters={value} digits={digits} unit={false} fixed />
                      </td>
                      <td className="[&_button]:!min-h-9 [&_button]:whitespace-nowrap [&_button]:!px-3 [&_button]:text-[14px]">
                        <PieceTagPrint
                          data={{
                            tag: piece.tag,
                            name: piece.name,
                            karat: piece.karat,
                            netMg: piece.netMg,
                            grossMg: piece.grossMg,
                            stoneMg: piece.stoneMg,
                            shopName: settings.shopName,
                            digits,
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="!py-12 text-center text-ink3">{m.pos.noMatch}</td>
                  </tr>
                ) : null}
              </tbody>
              {shown.length > 0 ? (
                <tfoot>
                  <tr className="[&_td]:sticky [&_td]:bottom-0 [&_td]:bg-white">
                    <td colSpan={3} className="whitespace-nowrap">
                      {m.common.total}
                      {shown.length < pieces.length ? (
                        <span className="ms-2 text-[14px] font-medium text-ink3">
                          {m.inventory.shownOf} <Num>{formatNumber(shown.length, { digits })}</Num> {m.inventory.ofTotal}{" "}
                          <Num>{formatNumber(pieces.length, { digits })}</Num> {m.common.pieces}
                        </span>
                      ) : null}
                    </td>
                    <td className="num-cell whitespace-nowrap"><Weight mg={shownNetMg} digits={digits} unit={false} /></td>
                    <td />
                    <td className="whitespace-nowrap text-[15px] font-medium text-ink3">
                      <Count value={shown.length} digits={digits} /> {m.common.pieces}
                    </td>
                    <td className="num-cell whitespace-nowrap"><Money piasters={shownValue} digits={digits} unit={false} fixed /></td>
                    <td />
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>

        {/* ── العمود الجانبي: راكدة قائمة مضغوطة، الجرد، وضيف قطعة ── */}
        <div className="flex min-h-0 flex-col gap-4">
          <section className="module flex min-h-24 flex-1 flex-col overflow-hidden !p-0">
            <div className="flex shrink-0 items-baseline justify-between gap-3 px-6 pb-2 pt-5">
              <h2 className="text-[18px] font-bold leading-snug">{m.inventory.deadNeedsDecision}</h2>
              {deadCount > 0 ? (
                <span className="whitespace-nowrap text-[15px] font-bold text-warn">
                  <Count value={deadCount} digits={digits} /> {m.common.pieces}
                </span>
              ) : null}
            </div>
            {deadCount === 0 ? (
              <p className="px-6 pb-5 text-[15px] font-semibold text-primary-dark">{m.common.allGood}</p>
            ) : (
              <ul className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 divide-y divide-line overflow-y-auto px-6 pb-2">
                {deadPieces.map(({ piece, assessment }) => (
                  <li key={piece.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold leading-snug" title={piece.name}>{piece.name}</span>
                      <span className="mt-0.5 block whitespace-nowrap text-[14px] text-ink3">
                        <bdi>{piece.tag}</bdi> · {m.common.karat} <Count value={piece.karat} digits={digits} />
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="block whitespace-nowrap font-bold leading-snug text-warn">
                        <Money piasters={assessment.frozenPiasters} digits={digits} />
                      </span>
                      <span className="mt-0.5 block whitespace-nowrap text-[14px] text-ink3">
                        <Count value={assessment.ageDays} digits={digits} /> {m.inventory.day}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <StocktakeClient digits={digits} pieces={inStock.map((piece) => ({ tag: piece.tag, name: piece.name, netMg: piece.netMg }))} />

          <details className="module group flex min-h-0 shrink-0 flex-col overflow-hidden !p-0">
            <summary className="flex min-h-14 shrink-0 cursor-pointer list-none items-center gap-2 px-6 text-[17px] font-bold [&::-webkit-details-marker]:hidden">
              <Plus size={20} strokeWidth={1.9} aria-hidden />
              <span className="flex-1">{m.inventory.addPiece}</span>
              <ChevronDown size={20} className="text-ink3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <form action={addPieceAction} className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto px-6 pb-5 [&>*]:min-w-0">
              <div className="col-span-2">
                <label className="lbl !mb-1.5">{m.common.name}</label>
                <input name="name" required className="field !min-h-11" />
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.inventory.category}</label>
                <select name="category" className="field !min-h-11">
                  {Object.entries(m.inventory.categories).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.common.karat}</label>
                <select name="karat" className="field !min-h-11" defaultValue="21">
                  {[24, 21, 18, 14].map((k) => (
                    <option key={k} value={k}>{formatNumber(k, { digits })}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="lbl !mb-1.5">{m.inventory.tag}</label>
                <input name="tag" className="field !min-h-11" placeholder={m.inventory.tagAuto} />
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.inventory.grossShort} ({m.common.gram})</label>
                <input name="grossGrams" required inputMode="decimal" className="field !min-h-11" />
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.inventory.stoneShort} ({m.common.gram})</label>
                <input name="stoneGrams" inputMode="decimal" className="field !min-h-11" />
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.pos.makingPerGram} ({m.common.egp})</label>
                <input name="makingEgp" required inputMode="decimal" className="field !min-h-11" />
              </div>
              <div>
                <label className="lbl !mb-1.5">{m.inventory.hallmark}</label>
                <select name="hallmark" className="field !min-h-11">
                  <option value="HALLMARKED">{m.inventory.hallmarked}</option>
                  <option value="NOT_HALLMARKED">{m.inventory.notHallmarked}</option>
                </select>
              </div>
              <button type="submit" className="btn-primary col-span-2 !min-h-12 w-full">
                {m.inventory.addPiece}
              </button>
            </form>
          </details>
        </div>
      </div>
    </div>
  );
}
