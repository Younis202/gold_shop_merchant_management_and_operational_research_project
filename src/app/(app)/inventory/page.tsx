import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/infra/auth";
import { db, TENANT_ID } from "@/lib/infra/db";
import { addPieceAction } from "@/lib/infra/actions";
import { boardPrice, getSettings, goldPosition, latestBoard } from "@/lib/infra/queries";
import { assessDeadStock, fineMg, isKarat, type Karat } from "@/lib/domain/gold";
import { messages } from "@/lib/i18n";
import { formatDate, formatNumber, type DigitStyle } from "@/lib/format";
import { Count, Money, Weight } from "@/components/num";
import { StocktakeClient } from "./stocktake-client";
import { PieceTagPrint } from "@/components/print";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* وحدات مصممة للصفحة: شريط ملخص واحد مقسّم، جدول رئيسي، ولوحة تفاصيل
   القطعة المختارة على جنب (والراكدة/الجرد/الإضافة تبويبات في نفس اللوحة)
   بدل ثلاث كروت متراكمة وصفوف مكدّسة بثلاثة أسطر. */

function BandCell({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 px-6 py-3.5">
      <span className="text-[14px] font-medium leading-none text-ink3">{label}</span>
      <span className="whitespace-nowrap text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{children}</span>
      {note ? <span className="truncate text-[13.5px] leading-none text-ink3">{note}</span> : null}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "IN_STOCK"
      ? "bg-[#e7f3ec] text-primary-dark"
      : status === "RESERVED"
        ? "bg-[#fdf0e2] text-[#9a5a12]"
        : status === "SOLD"
          ? "bg-[#f1f1ee] text-ink3"
          : "bg-[#eef1f6] text-[#3d5a80]";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13.5px] font-bold leading-none ${tone}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {m.inventory.statuses[status as keyof typeof m.inventory.statuses] ?? status}
    </span>
  );
}

function LedgerRow({ label, children, strong = false }: { label: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-[7px] ${strong ? "" : "border-b border-dashed border-line"}`}>
      <span className="shrink-0 text-[14.5px] text-ink3">{label}</span>
      <span className={`whitespace-nowrap text-end ${strong ? "text-[19px] font-bold" : "font-semibold"}`}>{children}</span>
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  SUPPLIER: "من مورد",
  WORKSHOP: "من ورشة",
  SCRAP_RESALE: "كسر معاد بيعه",
  OPENING: "رصيد افتتاحي",
};

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; karat?: string; status?: string; q?: string; piece?: string; side?: string; sort?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const [settings, board, position, pieces] = await Promise.all([
    getSettings(),
    latestBoard(),
    goldPosition(),
    db.piece.findMany({
      where: { tenantId: TENANT_ID },
      include: { supplier: { select: { name: true } } },
      orderBy: [{ status: "asc" }, { karat: "desc" }, { intakeAt: "asc" }],
    }),
  ]);
  const digits = (settings.digitStyle as DigitStyle) ?? "arab";
  const now = new Date();
  const inStock = pieces.filter((p) => p.status === "IN_STOCK" || p.status === "RESERVED");
  const available = pieces.filter((p) => p.status === "IN_STOCK");
  const reserved = pieces.filter((p) => p.status === "RESERVED");
  const looseMg = position.looseByKarat.reduce((s, r) => s + r.netMg, 0);
  const totalMg = inStock.reduce((s, p) => s + p.netMg, 0) + looseMg;
  const metalBuy = (netMg: number, karat: number) =>
    isKarat(karat) ? Math.round((netMg * boardPrice(board, karat, "buy")) / 1000) : 0;
  const totalValue = inStock.reduce((s, p) => s + metalBuy(p.netMg, p.karat), 0);

  const assess = (p: (typeof pieces)[number]) =>
    p.status === "IN_STOCK" && isKarat(p.karat)
      ? assessDeadStock({
          intakeAt: p.intakeAt,
          now,
          netMg: p.netMg,
          karat: p.karat as Karat,
          buyPiastersPerGram: boardPrice(board, p.karat as Karat, "buy"),
          sunkMakingPiasters: Math.round((p.netMg * p.makingPiastersPerGram) / 1000),
          costOfCapitalBpsPerMonth: settings.costOfCapitalBpsPerMonth,
          deadAfterDays: settings.deadAfterDays,
        })
      : null;
  const deadPieces = inStock
    .map((piece) => ({ piece, assessment: assess(piece) }))
    .filter((d) => d.assessment?.isDead)
    .sort((a, b) => (b.assessment?.frozenPiasters ?? 0) - (a.assessment?.frozenPiasters ?? 0));
  const deadFrozen = deadPieces.reduce((s, d) => s + (d.assessment?.frozenPiasters ?? 0), 0);
  const deadTags = new Set(deadPieces.map((d) => d.piece.tag));

  const cat = sp.cat ?? "ALL";
  const karat = Number(sp.karat ?? 0);
  const status = sp.status ?? "ALL";
  const q = (sp.q ?? "").trim();
  const sort = ["age", "weight", "value", "making"].includes(sp.sort ?? "") ? (sp.sort as string) : "age";
  const shown = pieces
    .filter(
      (p) =>
        (cat === "ALL" || p.category === cat) &&
        (karat === 0 || p.karat === karat) &&
        (status === "ALL" || p.status === status) &&
        (q === "" || p.name.includes(q) || p.tag.includes(q)),
    )
    .sort((a, b) => {
      if (sort === "weight") return b.netMg - a.netMg;
      if (sort === "value") return metalBuy(b.netMg, b.karat) - metalBuy(a.netMg, a.karat);
      if (sort === "making") return b.makingPiastersPerGram - a.makingPiastersPerGram;
      return a.intakeAt.getTime() - b.intakeAt.getTime();
    });
  const categories = [...new Set(inStock.map((p) => p.category))];
  const side = ["piece", "dead", "stocktake", "add"].includes(sp.side ?? "") ? (sp.side as string) : "piece";
  const selected = shown.find((p) => p.tag === sp.piece) ?? pieces.find((p) => p.tag === sp.piece) ?? shown.find((p) => p.status === "IN_STOCK") ?? shown[0] ?? pieces[0] ?? null;
  const link = (patch: Record<string, string>) => {
    const params = new URLSearchParams({
      cat,
      karat: String(karat),
      status,
      sort,
      side,
      ...(q ? { q } : {}),
      ...(selected ? { piece: selected.tag } : {}),
      ...patch,
    });
    return `/inventory?${params.toString()}`;
  };
  const shownNetMg = shown.reduce((s, p) => s + p.netMg, 0);
  const shownValue = shown.reduce((s, p) => s + metalBuy(p.netMg, p.karat), 0);
  const selDead = selected ? assess(selected) : null;
  const selMakingTotal = selected ? Math.round((selected.netMg * selected.makingPiastersPerGram) / 1000) : 0;
  const selSellToday = selected
    ? (isKarat(selected.karat) ? Math.round((selected.netMg * boardPrice(board, selected.karat, "sell")) / 1000) : 0) + selMakingTotal
    : 0;
  const selAge = selected ? Math.max(0, Math.floor((now.getTime() - selected.intakeAt.getTime()) / 86_400_000)) : 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3.5">
      <header className="org-head flex shrink-0 flex-wrap items-center gap-4">
        <h1 className="text-[28px] font-bold leading-tight [@media(max-height:840px)]:text-[24px]">{m.inventory.title}</h1>
        <Link href="/pos" className="btn-ghost ms-auto !min-h-11">
          {m.inventory.sellFromPos}
        </Link>
      </header>

      {/* ── شريط واحد: الخزنة · قطع · قيمة المعدن · توزيع العيارات ── */}
      <section className="grid shrink-0 grid-cols-2 overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:grid-cols-[1.05fr_0.75fr_1.25fr_1.85fr] [&>*+*]:border-s [&>*+*]:border-line">
        <BandCell
          label={m.dashboard.stockTotal}
          note={
            <>
              {m.inventory.statuses.IN_STOCK} <Count value={available.length} digits={digits} /> · {m.inventory.statuses.RESERVED}{" "}
              <Count value={reserved.length} digits={digits} />
            </>
          }
        >
          <Weight mg={totalMg} digits={digits} />
        </BandCell>
        <BandCell
          label={m.inventory.piecesInShop}
          note={
            deadPieces.length > 0 ? (
              <Link href={link({ side: "dead" })} className="font-semibold text-warn hover:underline">
                {m.inventory.deadNeedsDecision} <Count value={deadPieces.length} digits={digits} /> {m.common.pieces}
              </Link>
            ) : (
              m.common.allGood
            )
          }
        >
          <Count value={inStock.length} digits={digits} />
        </BandCell>
        <BandCell label={m.inventory.metalValueBuy} note={m.inventory.valuedAtToday}>
          <Money piasters={totalValue} digits={digits} />
        </BandCell>
        <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1.5 px-6 py-3 xl:col-span-1">
          {position.stockByKarat.map((row) => (
            <div key={row.karat} className="flex items-center gap-3 text-[14.5px] leading-none">
              <span className="w-[74px] shrink-0 font-semibold">
                {m.common.karat} <Count value={row.karat} digits={digits} />
              </span>
              <span aria-hidden className="h-[7px] min-w-8 flex-1 overflow-hidden rounded-full bg-[#ececea]">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${totalMg > 0 ? Math.max(2, Math.min(100, (row.netMg / totalMg) * 100)) : 0}%` }}
                />
              </span>
              <span className="shrink-0 whitespace-nowrap font-bold">
                <Weight mg={row.netMg} digits={digits} />
              </span>
              <span className="w-[72px] shrink-0 whitespace-nowrap text-end text-ink3">
                <Count value={row.pieces} digits={digits} /> {m.common.pieces}
              </span>
            </div>
          ))}
          {looseMg !== 0 ? (
            <div className="flex items-center gap-3 text-[14.5px] leading-none">
              <span className="w-[74px] shrink-0 font-semibold">{m.inventory.looseMetal}</span>
              <span aria-hidden className="h-[7px] min-w-8 flex-1 overflow-hidden rounded-full bg-[#ececea]">
                <span className="block h-full rounded-full bg-[#c9a94e]" style={{ width: `${totalMg > 0 ? Math.max(2, Math.min(100, (Math.abs(looseMg) / totalMg) * 100)) : 0}%` }} />
              </span>
              <span className="shrink-0 whitespace-nowrap font-bold"><Weight mg={looseMg} digits={digits} /></span>
              <span className="w-[72px] shrink-0" />
            </div>
          ) : null}
          {position.stockByKarat.length === 0 && looseMg === 0 ? <p className="text-[15px] text-ink3">{m.common.empty}</p> : null}
        </div>
      </section>

      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_364px]">
        {/* ── الرئيسي: القطع، الصف بيختار واللوحة تعرض ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-3 pt-4">
            <h2 className="text-[20px] font-bold leading-none">{m.inventory.piece}</h2>
            <span className="text-[14.5px] text-ink3">
              <Count value={shown.length} digits={digits} /> {m.common.pieces}
              {status === "ALL" ? <> بكل الحالات · في الخزنة <Count value={inStock.length} digits={digits} /></> : null}
              {shown.length < pieces.length ? (
                <>
                  {" "}· {m.inventory.shownOf} {m.inventory.ofTotal} <Count value={pieces.length} digits={digits} />
                </>
              ) : null}
            </span>
            <div className="ms-auto flex shrink-0 gap-1 rounded-xl bg-[#f3f3f1] p-1" role="group" aria-label={m.common.status}>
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
                  className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[14.5px] leading-none transition ${
                    status === value ? "bg-[#111] font-bold text-white" : "font-medium text-ink2 hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          <form action="/inventory" className="flex shrink-0 flex-wrap items-center gap-2 px-6 pb-3.5">
            <input type="hidden" name="status" value={status} />
            <input type="hidden" name="side" value={side} />
            <div className="relative min-w-44 flex-1">
<input name="q" defaultValue={q} placeholder={m.inventory.searchNameCode} className="field !min-h-11" />
            </div>
            <select name="karat" defaultValue={String(karat)} className="field !min-h-11 !w-auto shrink-0" aria-label={m.common.karat}>
              <option value="0">{m.common.karat} · {m.common.all}</option>
              {[24, 21, 18, 14].map((k) => (
                <option key={k} value={k}>
                  {m.common.karat} {formatNumber(k, { digits })}
                </option>
              ))}
            </select>
            <select name="cat" defaultValue={cat} className="field !min-h-11 !w-auto shrink-0" aria-label={m.inventory.category}>
              <option value="ALL">{m.inventory.category} · {m.common.all}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {m.inventory.categories[c as keyof typeof m.inventory.categories] ?? c}
                </option>
              ))}
            </select>
            <select name="sort" defaultValue={sort} className="field !min-h-11 !w-auto shrink-0" aria-label="ترتيب">
              <option value="age">الأقدم الأول</option>
              <option value="weight">الأتقل الأول</option>
              <option value="value">الأغلى معدنًا</option>
              <option value="making">أعلى مصنعية</option>
            </select>
            <button type="submit" className="btn-primary !min-h-11 shrink-0 !px-5">
              {m.common.search}
            </button>
          </form>

          <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-auto">
            <table className="tbl min-w-[660px] [&_td]:!px-3 [&_td]:!py-2.5 [&_td:first-child]:!ps-6 [&_td:last-child]:!pe-4 [&_th]:!px-3 [&_th]:!py-2 [&_th:first-child]:!ps-6 [&_th:last-child]:!pe-4">
              <thead>
                <tr className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-white">
                  <th>{m.inventory.piece}</th>
                  <th>{m.common.karat}</th>
                  <th className="num-cell">{m.inventory.netShort} ({m.common.gram})</th>
                  <th className="num-cell">{m.inventory.makingPerGramCol}</th>
                  <th>{m.inventory.age}</th>
                  <th>{m.common.status}</th>
                  <th className="num-cell">{m.common.metalValue} ({m.common.egp})</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((piece) => {
                  const ageDays = Math.max(0, Math.floor((now.getTime() - piece.intakeAt.getTime()) / 86_400_000));
                  const isSel = selected?.id === piece.id;
                  const isDead = deadTags.has(piece.tag);
                  return (
                    <tr key={piece.id} className={`${isSel ? "!bg-[#eef6f1]" : ""} ${piece.status === "SOLD" ? "opacity-55" : ""}`}>
                      <td className="min-w-0">
                        <Link href={link({ piece: piece.tag, side: "piece" })} className="flex items-center gap-2.5" aria-current={isSel || undefined}>
                          {piece.photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={piece.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-[11px] object-cover" />
                          ) : null}
                          <span className="min-w-0">
                            <span className="block max-w-44 truncate font-bold leading-snug" title={piece.name}>{piece.name}</span>
                            <span className="mt-0.5 block max-w-52 truncate text-[13.5px] text-ink3">
                              <bdi>{piece.tag}</bdi> · {m.inventory.categories[piece.category as keyof typeof m.inventory.categories] ?? piece.category}
                              {piece.stoneMg > 0 ? <> · {m.inventory.stoneShort}</> : null}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap"><Count value={piece.karat} digits={digits} /></td>
                      <td className="num-cell whitespace-nowrap text-[17px] font-bold">
                        <Weight mg={piece.netMg} digits={digits} unit={false} />
                      </td>
                      <td className="num-cell whitespace-nowrap text-ink2">
                        <Money piasters={piece.makingPiastersPerGram} digits={digits} unit={false} fixed />
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={isDead ? "font-bold text-warn" : "text-ink2"}>
                          <Count value={ageDays} digits={digits} /> {m.inventory.day}
                        </span>
                        {isDead ? <span className="ms-1.5 text-[13px] font-bold text-warn">· {m.dashboard.deadStock}</span> : null}
                      </td>
                      <td><StatusPill status={piece.status} /></td>
                      <td className="num-cell whitespace-nowrap font-bold">
                        <Money piasters={metalBuy(piece.netMg, piece.karat)} digits={digits} unit={false} fixed />
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="!py-12 text-center text-ink3">{m.pos.noMatch}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {shown.length > 0 ? (
            <footer className="flex shrink-0 flex-wrap items-baseline gap-x-8 gap-y-1 border-t border-line bg-[#fafaf8] px-6 py-3">
              <span className="font-bold">{m.common.total}</span>
              <span className="text-ink2">
                {m.inventory.netShort} <span className="font-bold text-ink"><Weight mg={shownNetMg} digits={digits} /></span>
              </span>
              <span className="text-ink2">
                {m.common.metalValue} <span className="font-bold text-ink"><Money piasters={shownValue} digits={digits} /></span>
              </span>
              <span className="ms-auto text-[14px] text-ink3">
                المعروض <Count value={shown.length} digits={digits} /> {m.common.pieces}
                {status === "ALL" ? <> · في الخزنة <Count value={inStock.length} digits={digits} /></> : null}
              </span>
            </footer>
          ) : null}
        </section>

        {/* ── اللوحة: تبويبات، والمحتوى يمرّر جواها ── */}
        <section className="module flex min-h-0 flex-col overflow-hidden !p-0">
          <nav className="flex shrink-0 gap-1 border-b border-line px-4 py-3" aria-label={m.common.details}>
            {[
              ["piece", m.inventory.piece],
              ["dead", `${m.inventory.deadNeedsDecision}${deadPieces.length ? ` · ${formatNumber(deadPieces.length, { digits })}` : ""}`],
              ["stocktake", m.inventory.stocktake],
              ["add", m.inventory.addPiece],
            ].map(([value, label]) => (
              <Link
                key={value}
                href={link({ side: value })}
                aria-pressed={side === value}
                className={`inline-flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-[9px] px-2 text-[14.5px] leading-none transition ${
                  side === value ? "bg-[#111] font-bold text-white" : "bg-[#f3f3f1] font-medium text-ink2 hover:text-ink"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="tbl-scroll tbl-scroll--fade min-h-0 flex-1 overflow-y-auto">
            {side === "piece" && selected ? (
              <div className="px-6 py-5">
                <div className="flex items-start gap-3.5">
                  {selected.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={selected.photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-[16px] object-cover" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[21px] font-bold leading-snug" title={selected.name}>{selected.name}</h2>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-ink3">
                      <bdi className="font-semibold text-ink2">{selected.tag}</bdi>
                      <span>{m.inventory.categories[selected.category as keyof typeof m.inventory.categories] ?? selected.category}</span>
                      <span>· {m.common.karat} <Count value={selected.karat} digits={digits} /></span>
                    </p>
                    <p className="mt-2"><StatusPill status={selected.status} /></p>
                  </div>
                </div>

                <div className="mt-5 rounded-[16px] bg-[#fafaf8] px-5 py-4">
                  <p className="text-[14px] font-medium text-ink3">{m.common.netWeight}</p>
                  <p className="mt-0.5 text-[34px] font-bold leading-none">
                    <Weight mg={selected.netMg} digits={digits} />
                  </p>
                  {/* تركيبة الوزن: صافي دهب مقابل فصوص */}
                  <div aria-hidden className="mt-3.5 flex h-2 overflow-hidden rounded-full bg-[#ececea]">
                    <span className="h-full bg-primary" style={{ width: `${selected.grossMg > 0 ? (selected.netMg / selected.grossMg) * 100 : 100}%` }} />
                    {selected.stoneMg > 0 ? <span className="h-full bg-[#d8c690]" style={{ width: `${(selected.stoneMg / selected.grossMg) * 100}%` }} /> : null}
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 text-[13.5px] text-ink3">
                    <span>{m.inventory.grossShort} <span className="font-semibold text-ink2"><Weight mg={selected.grossMg} digits={digits} /></span></span>
                    <span>{m.inventory.stoneShort} <span className="font-semibold text-ink2"><Weight mg={selected.stoneMg} digits={digits} /></span></span>
                  </p>
                </div>

                <div className="mt-3">
                  {isKarat(selected.karat) ? (
                    <LedgerRow label={m.common.fineGrams}>
                      <Weight mg={fineMg(selected.netMg, selected.karat)} digits={digits} />
                    </LedgerRow>
                  ) : null}
                  <LedgerRow label={m.pos.makingPerGram}>
                    <Money piasters={selected.makingPiastersPerGram} digits={digits} fixed />
                  </LedgerRow>
                  <LedgerRow label={`${m.common.making} ${m.common.total}`}>
                    <Money piasters={selMakingTotal} digits={digits} />
                  </LedgerRow>
                  <LedgerRow label={m.inventory.metalValueBuy}>
                    <Money piasters={metalBuy(selected.netMg, selected.karat)} digits={digits} />
                  </LedgerRow>
                  <LedgerRow label="تتباع النهاردة بـ" strong>
                    <Money piasters={selSellToday} digits={digits} />
                  </LedgerRow>
                  <p className="pb-1 text-[13px] text-ink3">معدن بسعر بيع النهاردة + المصنعية، قبل الدمغة والضريبة.</p>
                  <LedgerRow label={m.inventory.intakeDate}>
                    {formatDate(selected.intakeAt, { digits })} · <Count value={selAge} digits={digits} /> {m.inventory.day}
                  </LedgerRow>
                  <LedgerRow label={m.inventory.hallmark}>
                    {selected.hallmarkStatus === "HALLMARKED" ? m.inventory.hallmarked : m.inventory.notHallmarked}
                  </LedgerRow>
                  <LedgerRow label="جت منين">
                    {selected.supplier?.name ?? SOURCE_LABEL[selected.source] ?? selected.source}
                  </LedgerRow>
                </div>

                {selDead?.isDead ? (
                  <div className="mt-4 rounded-[14px] bg-[#fdf1ec] px-4 py-3.5 text-[14.5px] leading-relaxed">
                    <p className="font-bold text-warn">
                      {m.dashboard.deadStock} · {m.dashboard.frozen} <Money piasters={selDead.frozenPiasters} digits={digits} />
                    </p>
                    <p className="mt-0.5 text-ink2">
                      {m.dashboard.carryingCost} <Money piasters={selDead.opportunityCostPiastersPerMonth} digits={digits} /> {m.dashboard.perMonth} — قرارها: تتباع، تتسيّح، ولا ترجع للمورد؟
                    </p>
                  </div>
                ) : null}

                <div className="mt-5 grid grid-cols-2 gap-2.5 [&_button]:w-full">
                  <PieceTagPrint
                    data={{
                      tag: selected.tag,
                      name: selected.name,
                      karat: selected.karat,
                      netMg: selected.netMg,
                      grossMg: selected.grossMg,
                      stoneMg: selected.stoneMg,
                      shopName: settings.shopName,
                      digits,
                    }}
                  />
                  {selected.status === "IN_STOCK" ? (
                    <Link href="/pos" className="btn-primary !min-h-12">
                      {m.common.sell}
                    </Link>
                  ) : (
                    <span className="btn-ghost !min-h-12 cursor-default opacity-50">{m.common.sell}</span>
                  )}
                </div>
              </div>
            ) : null}

            {side === "dead" ? (
              <div className="px-6 py-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-[18px] font-bold">{m.inventory.deadNeedsDecision}</h2>
                  {deadPieces.length > 0 ? (
                    <span className="whitespace-nowrap text-[14.5px] font-bold text-warn">
                      {m.dashboard.frozen} <Money piasters={deadFrozen} digits={digits} />
                    </span>
                  ) : null}
                </div>
                {deadPieces.length === 0 ? (
                  <p className="mt-3 font-semibold text-primary-dark">{m.common.allGood} — مفيش راكدة.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line">
                    {deadPieces.map(({ piece, assessment }) => (
                      <li key={piece.id}>
                        <Link href={link({ piece: piece.tag, side: "piece" })} className="flex items-center gap-3 py-3">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold leading-snug" title={piece.name}>{piece.name}</span>
                            <span className="mt-0.5 block max-w-52 truncate text-[13.5px] text-ink3">
                              <bdi>{piece.tag}</bdi> · {m.common.karat} <Count value={piece.karat} digits={digits} /> ·{" "}
                              <Count value={assessment?.ageDays ?? 0} digits={digits} /> {m.inventory.day}
                            </span>
                          </span>
                          <span className="shrink-0 text-end">
                            <span className="block whitespace-nowrap font-bold leading-snug text-warn">
                              <Money piasters={assessment?.frozenPiasters ?? 0} digits={digits} />
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {side === "stocktake" ? (
              <div className="p-4 [&>section]:!p-2 [&>section]:shadow-none">
                <StocktakeClient digits={digits} pieces={inStock.map((p) => ({ tag: p.tag, name: p.name, netMg: p.netMg }))} />
              </div>
            ) : null}

            {side === "add" ? (
              <form action={addPieceAction} className="grid grid-cols-2 gap-3 px-6 py-5 [&>*]:min-w-0">
                <div className="col-span-2">
                  <label className="lbl !mb-1.5">{m.common.name}</label>
                  <input name="name" required placeholder={m.inventory.nameExample} className="field !min-h-11" />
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
                <p className="col-span-2 text-[13.5px] text-ink3">{m.inventory.weightsNote}</p>
                <button type="submit" className="btn-primary col-span-2 !min-h-12 w-full">
                  {m.inventory.addPiece}
                </button>
              </form>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
