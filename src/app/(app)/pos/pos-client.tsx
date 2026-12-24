"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { messages } from "@/lib/i18n";
import { priceExchange, isKarat, type Karat, type TaxConfig, type TenderMethod } from "@/lib/domain/gold";
import { formatMoneyPiasters, formatNumber, formatWeightMg, parseGramsToMg, parseMoneyToPiasters, parsePercentToBps, type DigitStyle } from "@/lib/format";
import { createInvoiceAction, logQuoteAction, type InvoicePayload } from "@/lib/infra/actions";
import { enqueueInvoice } from "@/lib/offline";
import { Count, Money, Num, Weight } from "@/components/num";
import { ExceptionRow } from "@/components/ui";
import { StatusPill, TicketSurface, TicketTear, selectTile } from "@/components/designed";
import { PrintSheetButton, ThermalReceipt, type ReceiptData } from "@/components/print";
import { maskNationalId, nationalIdLast4, scrapDocError, type ScrapSellerDoc } from "@/lib/domain/scrap-doc";

const m = messages("ar");

export interface PosPiece {
  id: string;
  tag: string;
  name: string;
  category: string;
  karat: number;
  grossMg: number;
  stoneMg: number;
  otherDeductionMg: number;
  netMg: number;
  makingPiastersPerGram: number;
}
export interface PosProps {
  pieces: PosPiece[];
  customers: { id: string; name: string; phone: string | null }[];
  boardLines: { karat: number; sellPiastersPerGram: number; buyPiastersPerGram: number }[];
  tax: TaxConfig;
  digits: DigitStyle;
  shopName: string;
}

interface ScrapDraft {
  karat: number;
  assayKarat: number;
  grossGrams: string;
  stoneGrams: string;
  deductionPct: string;
  description: string;
}

const TENDERS: { method: TenderMethod; label: string }[] = [
  { method: "CASH", label: m.pos.cash },
  { method: "INSTAPAY", label: m.pos.instapay },
  { method: "CARD", label: m.pos.card },
  { method: "CREDIT", label: m.pos.credit },
];

export function PosClient({ pieces, customers, boardLines, tax, digits, shopName }: PosProps) {
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [karatFilter, setKaratFilter] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [scrap, setScrap] = useState<ScrapDraft[]>([]);
  const [customerId, setCustomerId] = useState<string>("");
  const [discountEgp, setDiscountEgp] = useState("");
  const [tenders, setTenders] = useState<Record<string, string>>({ CASH: "" });
  const [busy, setBusy] = useState(false);
  const [tenderOpen, setTenderOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // خصم فوق حد الدور: اللوحة دي بتطلب رقم المعلم، والفاتورة ما بتتسجلش قبلها.
  const [approval, setApproval] = useState<{ discountPiasters: number; limitPiasters: number } | null>(null);
  const [ownerPin, setOwnerPin] = useState("");
  const [seller, setSeller] = useState({ name: "", nationalId: "", idSighted: false, photoRef: "" });
  const [done, setDone] = useState<{
    number: number;
    netDuePiasters: number;
    queued?: boolean;
    receipt: ReceiptData;
  } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const price = (karat: Karat, side: "sell" | "buy") => {
    const line = boardLines.find((l) => l.karat === karat);
    return line ? (side === "sell" ? line.sellPiastersPerGram : line.buyPiastersPerGram) : 0;
  };

  const selected = pieces.filter((p) => selectedIds.includes(p.id));
  const available = pieces.filter(
    (p) =>
      !selectedIds.includes(p.id) &&
      (query.trim() === "" || p.name.includes(query.trim()) || p.tag.includes(query.trim())),
  );

  const ex = useMemo(() => {
    try {
      return priceExchange(
        selected
          .filter((p) => isKarat(p.karat))
          .map((p) => ({
            karat: p.karat as Karat,
            grossMg: p.grossMg,
            stoneMg: p.stoneMg,
            otherDeductionMg: p.otherDeductionMg,
            sellPricePiastersPerGram: price(p.karat as Karat, "sell"),
            makingPiastersPerGram: p.makingPiastersPerGram,
          })),
        scrap
          .filter((s) => isKarat(s.assayKarat) && parseGramsToMg(s.grossGrams) > 0)
          .map((s) => ({
            karat: s.assayKarat as Karat,
            grossMg: parseGramsToMg(s.grossGrams),
            stoneMg: s.stoneGrams ? parseGramsToMg(s.stoneGrams) : 0,
            buyPricePiastersPerGram: price(s.assayKarat as Karat, "buy"),
            deductionBps: s.deductionPct ? parsePercentToBps(s.deductionPct) : 0,
          })),
        tax,
        discountEgp ? parseMoneyToPiasters(discountEgp) || 0 : 0,
      );
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, scrap, discountEgp]);

  // مفاتيح الكاونتر: F2 بحث/تاج · F8 تقسيم الدفع · F9 اعتماد الفاتورة.
  // Re-registered every render so the handler always sees fresh state.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        if (done) reset();
        else {
          searchRef.current?.focus();
          searchRef.current?.select();
        }
      } else if (e.key === "F8" && !done) {
        e.preventDefault();
        setTenderOpen((v) => !v);
      } else if (e.key === "F9" && !done && hasLinesReady()) {
        e.preventDefault();
        void submit();
      }
    };
    const hasLinesReady = () =>
      (selectedIds.length > 0 || scrap.some((x) => parseGramsToMg(x.grossGrams) > 0)) && !busy;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tenderSum = TENDERS.reduce((s, t) => s + (tenders[t.method] ? parseMoneyToPiasters(tenders[t.method]) || 0 : 0), 0);
  const netDue = ex?.netDuePiasters ?? 0;
  const remaining = netDue - tenderSum;

  function addByScan() {
    const q = query.trim();
    if (!q) return;
    const hit = pieces.find((p) => p.tag === q) ?? available[0];
    if (hit && !selectedIds.includes(hit.id)) {
      setSelectedIds((ids) => [...ids, hit.id]);
      setQuery("");
    }
    searchRef.current?.focus();
  }

  async function scanCamera() {
    const w = window as unknown as { BarcodeDetector?: new () => { detect: (s: unknown) => Promise<{ rawValue: string }[]> } };
    if (!w.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
      setError(m.pos.cameraUnsupported);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();
      const detector = new w.BarcodeDetector();
      const codes = await detector.detect(video);
      stream.getTracks().forEach((t) => t.stop());
      if (codes[0]) {
        setQuery(codes[0].rawValue);
        const hit = pieces.find((p) => p.tag === codes[0].rawValue);
        if (hit && !selectedIds.includes(hit.id)) setSelectedIds((ids) => [...ids, hit.id]);
      }
    } catch {
      setError(m.pos.cameraFailed);
    }
  }

  async function submit(withOwnerPin?: string) {
    if (!ex || busy) return;
    setError(null);
    const scrapActive = scrap.filter((x) => parseGramsToMg(x.grossGrams) > 0);
    // توثيق الكسر قبل أي تسجيل: اسم البائع + بطاقة اتشافت. الرقم الكامل
    // بيتحول هنا لآخر ٤ أرقام وما بيطلعش من الجهاز أبدًا.
    let scrapSeller: ScrapSellerDoc | null = null;
    if (scrapActive.length > 0) {
      const customerName = customers.find((c) => c.id === customerId)?.name ?? "";
      scrapSeller = {
        name: seller.name.trim() || customerName,
        nationalIdLast4: nationalIdLast4(seller.nationalId) ?? "",
        idSighted: seller.idSighted,
        photoRef: seller.photoRef || null,
      };
      const docErr = scrapDocError(scrapSeller);
      if (docErr) {
        setError(docErr);
        return;
      }
    }
    // لو الدفع فاضي والفرق موجب، اعتبره كاش كامل — أسرع حركة على الكاونتر
    const finalTenders = { ...tenders };
    if (tenderSum === 0 && netDue !== 0) finalTenders.CASH = String(netDue / 100);
    const payload: InvoicePayload = {
      clientUuid: crypto.randomUUID(),
      customerId: customerId || null,
      pieceIds: selectedIds,
      scrapLines: scrapActive,
      scrapSeller,
      discountEgp,
      tenders: TENDERS.map((t) => ({ method: t.method, amountEgp: finalTenders[t.method] ?? "" })).filter(
        (t) => t.amountEgp !== "",
      ),
    };
    // لقطة الإيصال الحراري من نفس أرقام الفاتورة قبل ما الشاشة تتصفر.
    const receiptBase: Omit<ReceiptData, "invoiceNumber" | "provisional"> = {
      shopName,
      issuedAtIso: new Date().toISOString(),
      typeLabel:
        selected.length > 0 && scrapActive.length > 0
          ? m.pos.exchange
          : scrapActive.length > 0
            ? m.pos.scrapBuy
            : m.pos.sale,
      customerName:
        customers.find((c) => c.id === customerId)?.name ?? (scrapSeller?.name || null),
      sellerIdMasked: scrapSeller ? maskNationalId(scrapSeller.nationalIdLast4) : null,
      saleLines: ex.saleLines.map((l, i) => ({
        name: selected[i]?.name ?? "",
        tag: selected[i]?.tag ?? "",
        karat: l.karat,
        netMg: l.netMg,
        stoneMg: l.stoneMg,
        sellPricePiastersPerGram: l.sellPricePiastersPerGram,
        metalPiasters: l.metalPiasters,
        makingPiasters: l.makingPiasters,
        vatPiasters: l.vatPiasters,
        damghaPiasters: l.damghaPiasters,
        totalPiasters: l.totalPiasters,
      })),
      scrapLines: ex.scrapLines.map((l, i) => ({
        description: scrapActive[i]?.description || m.pos.oldGold,
        claimedKarat: scrapActive[i]?.karat ?? l.karat,
        assayKarat: l.karat,
        grossMg: l.grossMg,
        stoneMg: l.stoneMg,
        netMg: l.netMg,
        buyPricePiastersPerGram: l.buyPricePiastersPerGram,
        deductionBps: l.deductionBps,
        deductionPiasters: l.deductionPiasters,
        creditPiasters: l.creditPiasters,
      })),
      saleTotalPiasters: ex.saleTotalPiasters,
      scrapCreditPiasters: ex.scrapCreditPiasters,
      discountPiasters: discountEgp ? parseMoneyToPiasters(discountEgp) || 0 : 0,
      netDuePiasters: netDue,
      tenders: TENDERS.filter((t) => finalTenders[t.method])
        .map((t) => ({
          label: t.label,
          amountPiasters: parseMoneyToPiasters(finalTenders[t.method]) || 0,
        }))
        .filter((t) => t.amountPiasters !== 0),
      digits,
    };
    if (!navigator.onLine) {
      enqueueInvoice(payload);
      setDone({
        number: 0,
        netDuePiasters: netDue,
        queued: true,
        receipt: { ...receiptBase, invoiceNumber: 0, provisional: true },
      });
      return;
    }
    setBusy(true);
    try {
      const res = await createInvoiceAction(payload);
      if (res.ok)
        setDone({
          number: res.invoiceNumber ?? 0,
          netDuePiasters: res.netDuePiasters ?? netDue,
          receipt: {
            ...receiptBase,
            invoiceNumber: res.invoiceNumber ?? 0,
            netDuePiasters: res.netDuePiasters ?? netDue,
          },
        });
      else setError(res.error ?? m.errors.generic);
    } catch {
      enqueueInvoice(payload);
      setDone({
        number: 0,
        netDuePiasters: netDue,
        queued: true,
        receipt: { ...receiptBase, invoiceNumber: 0, provisional: true },
      });
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setSelectedIds([]);
    setScrap([]);
    setDiscountEgp("");
    setTenders({ CASH: "" });
    setCustomerId("");
    setSeller({ name: "", nationalId: "", idSighted: false, photoRef: "" });
    setDone(null);
    setError(null);
    setApproval(null);
    setOwnerPin("");
    searchRef.current?.focus();
  }

  if (done) {
    return (
      <div className="mx-auto min-w-0 max-w-[560px]">
      <TicketSurface tone="white" notch="var(--color-canvas)" className="mx-auto min-w-0 max-w-[560px] px-6 py-8 text-center sm:px-10">
        <h2 className="break-words text-[22px] font-bold leading-snug">
          {done.queued ? m.pos.queuedOffline : m.pos.invoiceDone}
        </h2>
        {done.queued ? (
          <ExceptionRow className="mt-4 text-start [overflow-wrap:anywhere]" label={<span className="font-semibold">{m.pos.provisional}</span>} />
        ) : (
          <div className="mt-4 flex justify-center">
            <StatusPill tone="ink">
              {m.pos.invoiceNo} <Num>{formatNumber(done.number, { digits })}</Num>
            </StatusPill>
          </div>
        )}
        <div className="my-7">
          <TicketTear dark={false} />
        </div>
        <div className="min-w-0">
          <div className="flex justify-center">
            <StatusPill tone={done.netDuePiasters >= 0 ? "green" : "brass"}>
              {done.netDuePiasters >= 0 ? m.pos.customerPays : m.pos.shopPays}
            </StatusPill>
          </div>
          <div className="mt-3 break-words text-[44px] font-bold leading-tight [overflow-wrap:anywhere] sm:text-[54px]">
            <Money piasters={Math.abs(done.netDuePiasters)} digits={digits} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <StatusPill tone="idle">
              {shopName}
            </StatusPill>
            {process.env.NEXT_PUBLIC_DEMO === "1" ? <StatusPill tone="warn">{m.demoBadge}</StatusPill> : null}
          </div>
        </div>
        <div className="my-7">
          <TicketTear dark={false} />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <PrintSheetButton sheetId="pos-thermal-receipt" label={m.pos.printReceipt} />
          <a
            className={`btn-ghost min-h-12 max-w-full whitespace-normal leading-snug ${selectTile}`}
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(
              `${shopName} — فاتورة ${done.number} — الفرق ${formatMoneyPiasters(Math.abs(done.netDuePiasters), { digits })} جنيه`,
            )}`}
          >
            {m.pos.sendWhatsapp}
          </a>
          <button type="button" className="btn-primary min-h-12 max-w-full whitespace-normal leading-snug" onClick={reset}>
            {m.pos.newTicket}
          </button>
        </div>
      </TicketSurface>
      <div className="mt-6">
        <ThermalReceipt data={done.receipt} sheetId="pos-thermal-receipt" />
      </div>
      </div>
    );
  }

  const TABS: { id: string; label: string; cats: string[] | null; glyph: string }[] = [
    { id: "ALL", label: m.pos.allPieces, cats: null, glyph: "OTHER" },
    { id: "BANGLES", label: m.pos.tabBangles, cats: ["BANGLE", "BRACELET"], glyph: "BANGLE" },
    { id: "CHAINS", label: m.pos.tabChains, cats: ["CHAIN", "EARRING", "SET", "RING"], glyph: "CHAIN" },
    { id: "BARS", label: m.pos.tabBarsCoins, cats: ["BAR", "COIN"], glyph: "BAR" },
  ];
  const activeTab = TABS.find((t) => t.id === catFilter) ?? TABS[0];
  const catalogue = available.filter((p) => activeTab.cats === null || activeTab.cats.includes(p.category));
  const hasLines = selected.length > 0 || scrap.some((s) => parseGramsToMg(s.grossGrams) > 0);
  const piecePrice = (p: PosPiece) => {
    try {
      return priceExchange([{ karat: p.karat as Karat, grossMg: p.grossMg, stoneMg: p.stoneMg, otherDeductionMg: p.otherDeductionMg, sellPricePiastersPerGram: price(p.karat as Karat, "sell"), makingPiastersPerGram: p.makingPiastersPerGram }], [], tax, 0).saleTotalPiasters;
    } catch { return 0; }
  };
  const agg = (ex?.saleLines ?? []).reduce((a, l) => ({ metal: a.metal + l.metalPiasters, making: a.making + l.makingPiasters, vat: a.vat + l.vatPiasters, damgha: a.damgha + l.damghaPiasters }), { metal: 0, making: 0, vat: 0, damgha: 0 });
  const discountPiasters = discountEgp ? parseMoneyToPiasters(discountEgp) || 0 : 0;

  return (
    <div className="pos-screen">
      <div className="pos-head">
        <h1 className="sr-only">{m.pos.title}</h1>
        <span className="rounded-[11px] bg-white px-3.5 py-2 text-[14.5px] text-[#737373] shadow-[0_1px_2px_rgba(35,38,43,0.03)]">
          {m.pos.availablePieces} <strong className="text-[#111]"><Count value={available.length} digits={digits} /></strong>
          <span className="mx-2 text-[#d8d8d2]">|</span>
          {m.common.karat} <Count value={21} digits={digits} /> {m.common.sell}{" "}
          <strong className="text-[#111]"><Money piasters={price(21, "sell")} digits={digits} /></strong> / {m.common.gram}
        </span>
        {scrap.length > 0 && selected.length === 0 ? (
          <span className="rounded-[11px] bg-[#f9e9e6] px-3.5 py-2 text-[14.5px] font-semibold text-[#b42318]">{m.pos.scrapOnlyNote}</span>
        ) : null}
        <span className="ms-auto flex shrink-0 items-center gap-2">
          <label htmlFor="pos-customer" className="text-[14.5px] font-semibold text-[#737373]">{m.common.customer}</label>
          <select id="pos-customer" className="field !min-h-[42px] !w-36 !bg-white shadow-[0_1px_2px_rgba(35,38,43,0.03)]" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{m.common.walkIn}</option>
            {customers.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
          </select>
        </span>
      </div>

      <div className="pos-grid">
        {/* القطع: جدول واحد، سطر لكل قطعة، scroll جوه الجدول */}
        <section className="pos-panel" aria-label={m.pos.availablePieces}>
          <div className="pos-panel-head">
            <h2>{m.pos.availablePieces} (<Count value={catalogue.length} digits={digits} />)</h2>
            <div className="pos-search !border !border-[#e6e6e0] !bg-[#f3f3f1] focus-within:!border-[#0a6b3f] focus-within:!bg-white">
              <input ref={searchRef} aria-label={m.pos.scanPlaceholder} placeholder={m.pos.scanPlaceholder}
                value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addByScan()} autoFocus />
            </div>
            <button type="button" className="btn-ghost" onClick={scanCamera}>{m.pos.scanCamera}</button>
            <div className="pos-tabs w-full" role="group" aria-label={m.inventory.category}>
              {TABS.map((t) => {
                const count = pieces.filter((p) => !selectedIds.includes(p.id) && (t.cats === null || t.cats.includes(p.category))).length;
                return (
                  <button key={t.id} type="button" aria-pressed={catFilter === t.id} onClick={() => setCatFilter(t.id)} className="flex-1 whitespace-nowrap">
                    {t.label} <span className={catFilter === t.id ? "text-white/60" : "text-[#9a9a94]"}><Count value={count} digits={digits} /></span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pos-scroll">
            <table className="pos-table">
              <colgroup><col className="w-[86px]" /><col /><col className="w-[74px]" /><col className="w-[104px]" /><col className="w-[118px]" /><col className="w-[132px]" /></colgroup>
              <thead><tr>
                <th>{m.inventory.tag}</th><th>{m.common.name}</th><th>{m.common.karat}</th>
                <th className="num-cell">{m.pos.netGram}</th><th className="num-cell">{m.pos.makingCol} / {m.common.gram}</th>
                <th className="num-cell">{m.common.total} ({m.common.egp})</th>
              </tr></thead>
              <tbody>
                {catalogue.map((p) => (
                  <tr key={p.id} tabIndex={0} onClick={() => setSelectedIds((ids) => [...ids, p.id])}
                    onKeyDown={(e) => { if (e.key === "Enter") setSelectedIds((ids) => [...ids, p.id]); }}>
                    <td className="whitespace-nowrap text-[14.5px] font-semibold text-[#737373]"><bdi>{p.tag}</bdi></td>
                    <td><span className="pos-piece-name"><span className="truncate">{p.name}</span></span></td>
                    <td><span className="inline-block rounded-[8px] bg-[#f3f3f1] px-2.5 py-0.5 text-[14px] font-bold text-[#111]"><Count value={p.karat} digits={digits} /></span></td>
                    <td className="num-cell whitespace-nowrap font-semibold"><Weight mg={p.netMg} digits={digits} unit={false} /></td>
                    <td className="num-cell whitespace-nowrap text-[#555a61]"><Money piasters={p.makingPiastersPerGram} digits={digits} unit={false} /></td>
                    <td className="num-cell whitespace-nowrap text-[17px] font-bold"><Money piasters={piecePrice(p)} digits={digits} unit={false} /></td>
                  </tr>
                ))}
                {catalogue.length === 0 ? (<tr><td colSpan={6} className="pos-empty">{m.pos.noMatch}</td></tr>) : null}
              </tbody>
            </table>
          </div>
          {catalogue.length > 0 ? (
            <div className="flex shrink-0 flex-wrap items-baseline gap-x-5 gap-y-1 bg-[#fafafa] px-5 py-3 text-[14px] text-[#8b9096]">
              <span>
                المعروض <strong className="text-[16px] font-bold text-[#111]"><Count value={catalogue.length} digits={digits} /></strong> {m.common.pieces}
              </span>
              <span>
                وزنها <strong className="text-[16px] font-bold text-[#111]"><Weight mg={catalogue.reduce((a, x) => a + x.netMg, 0)} digits={digits} /></strong>
              </span>
              <span className="ms-auto">
                قيمتها <strong className="text-[17px] font-bold text-[#111]"><Money piasters={catalogue.reduce((a, x) => a + piecePrice(x), 0)} digits={digits} /></strong>
              </span>
            </div>
          ) : null}
        </section>

        {/* الفاتورة: سطور + تفصيل حساب + شريط دفع ثابت */}
        <section className="pos-panel" aria-label={m.pos.invoice}>
          <div className="pos-panel-head !py-3">
            <h2>{m.pos.invoice}</h2>
            {selected.length > 0 || scrap.length > 0 ? (
              <span className="ms-auto rounded-full bg-[#f3f3f1] px-3 py-1 text-[13.5px] font-semibold text-[#555a61]">
                {selected.length > 0 ? <><Count value={selected.length} digits={digits} /> {m.common.pieces}</> : null}
                {selected.length > 0 && scrap.length > 0 ? " · " : null}
                {scrap.length > 0 ? <>{m.pos.oldGold} <Count value={scrap.length} digits={digits} /></> : null}
              </span>
            ) : null}
          </div>
          <div className="pos-scroll [mask-image:none] [-webkit-mask-image:none]">
            {selected.length === 0 && scrap.length === 0 ? (
              <div className="pos-empty-state w-full !py-4 [&_.pos-empty-tile]:!size-12 [@media(max-height:840px)]:[&_.pos-empty-tile]:!size-9 [&_.pos-empty-tile]:!rounded-[13px]">
                <p className="pos-empty-title [@media(max-height:840px)]:!text-[16px]">{m.pos.emptyTicket}</p>
                <p className="pos-empty-note [@media(max-height:840px)]:hidden">{m.pos.scanNote}</p>
                <ol className="mt-3 grid w-full max-w-[460px] grid-cols-3 gap-2 text-start [@media(max-height:840px)]:mt-2">
                  {[
                    { n: 1, t: "امسح قطعة" },
                    { n: 2, t: m.pos.oldGold },
                    { n: 3, t: m.pos.payAndPrint },
                  ].map((step) => (
                    <li key={step.n} className="flex items-center gap-2 rounded-[12px] bg-[#f7f7f5] px-3 py-2.5 [@media(max-height:840px)]:py-1.5">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#111] text-[13px] font-bold text-white">
                        <Count value={step.n} digits={digits} />
                      </span>
                      <span className="text-[13.5px] font-semibold leading-snug text-[#111]">{step.t}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            {selected.length > 0 ? (
              <table className="pos-table [&_td]:!py-2.5">
                <tbody>
                  {selected.map((p, i) => (
                    <tr key={p.id} style={{ cursor: "default" }}>
                      <td><span className="pos-piece-name"><span>{p.name}<span className="block text-[14px] font-medium text-ink3"><bdi>{p.tag}</bdi> · {m.common.karat} <Count value={p.karat} digits={digits} /> · <Weight mg={p.netMg} digits={digits} /></span></span></span></td>
                                            <td className="num-cell font-bold"><Money piasters={ex?.saleLines[i]?.totalPiasters ?? 0} digits={digits} unit={false} /></td>
                      <td><button type="button" aria-label={m.common.remove} className="icon-btn" onClick={() => setSelectedIds((ids) => ids.filter((id) => id !== p.id))}><Trash2 size={18} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}

            {scrap.map((s, i) => {
              const line = ex?.scrapLines.filter((l) => l.netMg > 0)[i];
              const upd = (patch: Partial<ScrapDraft>) => setScrap((arr) => arr.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              return (
                <div key={i} className="pos-scrap">
                  <div className="flex items-center gap-2">
                    <strong>{m.pos.oldGold}</strong>
                    {line ? <span className="ms-auto font-bold">− <Money piasters={line.creditPiasters} digits={digits} /></span> : null}
                    <button type="button" aria-label={m.common.remove} className="icon-btn" onClick={() => setScrap((arr) => arr.filter((_, j) => j !== i))}><Trash2 size={18} /></button>
                  </div>
                  <div className="pos-scrap-grid">
                    <div><label htmlFor={`sc-desc-${i}`}>{m.customers.description}</label>
                      <input id={`sc-desc-${i}`} value={s.description} onChange={(e) => upd({ description: e.target.value })} /></div>
                    <div><label htmlFor={`sc-karat-${i}`}>{m.pos.claimedKarat}</label>
                      <select id={`sc-karat-${i}`} value={s.karat} onChange={(e) => upd({ karat: Number(e.target.value), assayKarat: s.assayKarat === s.karat ? Number(e.target.value) : s.assayKarat })}>
                        {[24, 21, 18, 14].map((k) => (<option key={k} value={k}>{formatNumber(k, { digits })}</option>))}
                      </select></div>
                    <div><label htmlFor={`sc-assay-${i}`}>{m.pos.assayKarat}</label>
                      <select id={`sc-assay-${i}`} value={s.assayKarat} onChange={(e) => upd({ assayKarat: Number(e.target.value) })}>
                        {[24, 21, 18, 14].map((k) => (<option key={k} value={k}>{formatNumber(k, { digits })}</option>))}
                      </select></div>
                    <div><label htmlFor={`sc-gross-${i}`}>{m.common.grossWeight} ({m.common.gram})</label>
                      <input id={`sc-gross-${i}`} inputMode="decimal" value={s.grossGrams} onChange={(e) => upd({ grossGrams: e.target.value })} /></div>
                    <div><label htmlFor={`sc-stone-${i}`}>{m.common.stoneWeight} ({m.common.gram})</label>
                      <input id={`sc-stone-${i}`} inputMode="decimal" value={s.stoneGrams} onChange={(e) => upd({ stoneGrams: e.target.value })} /></div>
                    <div><label htmlFor={`sc-ded-${i}`}>{m.pos.deductionPct}</label>
                      <input id={`sc-ded-${i}`} inputMode="decimal" value={s.deductionPct} onChange={(e) => upd({ deductionPct: e.target.value })} /></div>
                  </div>
                  {line ? <p className="mt-2 text-ink2">{m.common.netWeight}: <Weight mg={line.netMg} digits={digits} /> · {m.common.buy}: <Money piasters={line.buyPricePiastersPerGram} digits={digits} /> / {m.common.gram}</p> : null}
                </div>
              );
            })}

            {scrap.length > 0 ? (
              <div className="pos-scrap">
                <strong>{m.pos.scrapDocTitle}</strong>
                <div className="pos-scrap-grid">
                  <div><label htmlFor="pos-seller-name">{m.pos.sellerName}</label>
                    <input id="pos-seller-name" value={seller.name} onChange={(e) => setSeller((v) => ({ ...v, name: e.target.value }))} /></div>
                  <div><label htmlFor="pos-seller-id">{m.pos.sellerId}</label>
                    <input id="pos-seller-id" inputMode="numeric" autoComplete="off" value={seller.nationalId} onChange={(e) => setSeller((v) => ({ ...v, nationalId: e.target.value }))} /></div>
                  <div><label>&nbsp;</label>
                    <button type="button" aria-pressed={seller.idSighted} className="btn-ghost w-full" onClick={() => setSeller((v) => ({ ...v, idSighted: !v.idSighted }))}>
                      {seller.idSighted ? "✓ " : ""}{m.pos.idSighted}
                    </button></div>
                </div>
                <p className="mt-2 text-ink2">{m.pos.sellerIdNote}{nationalIdLast4(seller.nationalId) ? <> · {m.pos.sellerIdMasked} <bdi>{maskNationalId(nationalIdLast4(seller.nationalId) ?? "")}</bdi></> : null}</p>
              </div>
            ) : null}

            {approval ? (
              <div className="pos-alert" role="alert">
                <p><strong>{m.approvals.discountTitle}</strong> — {m.approvals.discountNote}</p>
                <p className="mt-1">{m.common.discount}: <Money piasters={approval.discountPiasters} digits={digits} /> · {m.approvals.yourLimit}: <Money piasters={approval.limitPiasters} digits={digits} /></p>
                <div className="mt-3 flex items-end gap-2">
                  <div className="flex-1"><label htmlFor="pos-owner-pin" className="lbl">{m.approvals.ownerPin}</label>
                    <input id="pos-owner-pin" type="password" inputMode="numeric" autoComplete="off" className="field text-center"
                      value={ownerPin} onChange={(e) => setOwnerPin(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && ownerPin) void submit(ownerPin); }} /></div>
                  <button type="button" disabled={busy || ownerPin.length === 0} onClick={() => void submit(ownerPin)} className="btn-primary">
                    {m.approvals.approveAndPost}
                  </button>
                </div>
              </div>
            ) : null}
            {error ? <div className="pos-alert" role="alert">{error}</div> : null}
          </div>

          <div className="pos-actions !px-5 !py-3 [@media(max-height:840px)]:!py-2">
            <button type="button" className="btn-ghost" onClick={() => setScrap((arr) => [...arr, { karat: 21, assayKarat: 21, grossGrams: "", stoneGrams: "", deductionPct: "", description: "" }])}>
              {m.pos.addOldGold}
            </button>
            <button type="button" className="btn-ghost" onClick={async (e) => { await logQuoteAction(21, "0"); (e.currentTarget.querySelector("[data-quote-label]") as HTMLElement).textContent = m.pos.quoteLogged; }}>
              <span data-quote-label>{m.pos.logQuote}</span>
            </button>
            <span className="ms-auto flex items-center gap-2.5 rounded-[12px] bg-[#f7f7f5] py-1.5 pe-1.5 ps-3.5">
              <label htmlFor="pos-discount" className="whitespace-nowrap text-[14.5px] font-semibold text-[#555a61]">{m.common.discount} ({m.common.egp})</label>
              <input id="pos-discount" className="field !min-h-[40px] !w-24 !bg-white text-center font-bold" inputMode="decimal" placeholder="٠" value={discountEgp} onChange={(e) => setDiscountEgp(e.target.value)} />
            </span>
          </div>

          <div className="pos-paystrip !gap-2.5 !px-5 !py-3.5 [@media(max-height:840px)]:!gap-2 [@media(max-height:840px)]:!py-2.5">
            {selected.length > 0 || discountPiasters > 0 || (ex?.scrapCreditPiasters ?? 0) > 0 ? (
              <table className="pos-table pos-breakdown [&_td]:!py-1" aria-label={m.common.details}>
                <tbody>
                  {selected.length > 0 ? (<>
                    <tr><td>{m.common.metalValue}</td><td className="num-cell"><Money piasters={agg.metal} digits={digits} unit={false} /></td></tr>
                    <tr><td>{m.common.making}</td><td className="num-cell"><Money piasters={agg.making} digits={digits} unit={false} /></td></tr>
                    <tr><td>{m.common.vat}</td><td className="num-cell"><Money piasters={agg.vat} digits={digits} unit={false} /></td></tr>
                    <tr><td>{m.common.damgha}</td><td className="num-cell"><Money piasters={agg.damgha} digits={digits} unit={false} /></td></tr>
                  </>) : null}
                  {discountPiasters > 0 ? (<tr><td>{m.common.discount}</td><td className="num-cell">− <Money piasters={discountPiasters} digits={digits} unit={false} /></td></tr>) : null}
                  {(ex?.scrapCreditPiasters ?? 0) > 0 ? (<tr><td>{m.pos.oldGoldCredit}</td><td className="num-cell">− <Money piasters={ex?.scrapCreditPiasters ?? 0} digits={digits} unit={false} /></td></tr>) : null}
                </tbody>
              </table>
            ) : null}
            <div className="flex items-baseline justify-between gap-4 rounded-[12px] bg-[#14171b] px-4 py-2.5 text-white">
              <span className="text-[17px] font-semibold">
                {netDue >= 0 ? (scrap.length > 0 && selected.length > 0 ? m.pos.customerPays : m.pos.netDue) : m.pos.shopPays}
              </span>
              <span className="whitespace-nowrap text-[26px] font-bold leading-none [&_.text-ink3]:!text-white/55">
                <Money piasters={Math.abs(netDue)} digits={digits} />
              </span>
            </div>
            <div className="pos-tenders">
              {TENDERS.map((t) => (
                <div key={t.method} className="rounded-[12px] bg-[#f7f7f5] p-2">
                  <label htmlFor={`pos-tender-${t.method}`} className="!mb-1.5 !flex items-center gap-1.5 px-1">
{t.label}
                  </label>
                  <input id={`pos-tender-${t.method}`} inputMode="decimal" placeholder="٠" value={tenders[t.method] ?? ""}
                    className="!h-10 !bg-white [@media(max-height:840px)]:!h-9 font-bold placeholder:font-medium placeholder:text-[#c4c4be]"
                    onChange={(e) => setTenders((prev) => ({ ...prev, [t.method]: e.target.value }))} />
                </div>
              ))}
            </div>
            {tenderSum > 0 ? (
              <p className="font-semibold">{m.pos.paid}: <Money piasters={tenderSum} digits={digits} /> · {remaining >= 0 ? m.pos.remaining : m.pos.change}: <Money piasters={Math.abs(remaining)} digits={digits} /></p>
            ) : (
              <p className="flex items-center gap-1.5 text-[14px] text-[#8b9096] [@media(max-height:840px)]:hidden">{m.pos.emptyCashNote}</p>
            )}
            <button type="button" disabled={busy || !ex || !hasLines} onClick={() => void submit()} className="btn-primary pos-pay !min-h-[48px] [@media(max-height:840px)]:!min-h-[44px]">
              {m.pos.payAndPrint}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
