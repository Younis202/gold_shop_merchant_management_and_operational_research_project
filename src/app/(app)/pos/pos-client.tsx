"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { messages } from "@/lib/i18n";
import { priceExchange, isKarat, type Karat, type TaxConfig, type TenderMethod } from "@/lib/domain/gold";
import { formatMoneyPiasters, formatNumber, formatWeightMg, parseGramsToMg, parseMoneyToPiasters, parsePercentToBps, type DigitStyle } from "@/lib/format";
import { createInvoiceAction, decideQuoteAction, logQuoteAction, type InvoicePayload } from "@/lib/infra/actions";
import { enqueueInvoice } from "@/lib/offline";
import { Count, Money, Num, Weight } from "@/components/num";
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
export interface PosOpenQuote {
  id: string;
  karat: number;
  gramsMg: number;
  makingPiastersPerGram: number;
}
export interface PosToday {
  count: number;
  outMg: number;
  inMg: number;
  netPiasters: number;
  recent: {
    number: number;
    type: string;
    customerName: string | null;
    outMg: number;
    inMg: number;
    netDuePiasters: number;
    timeLabel: string;
  }[];
}
export interface PosProps {
  today: PosToday;
  pieces: PosPiece[];
  openQuotes: PosOpenQuote[];
  customers: { id: string; name: string; phone: string | null }[];
  boardLines: { karat: number; sellPiastersPerGram: number; buyPiastersPerGram: number }[];
  tax: TaxConfig;
  boardVersion: number | null;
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

export function PosClient({ today, pieces, customers, boardLines, tax, boardVersion, digits, shopName, openQuotes }: PosProps) {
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
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quote, setQuote] = useState({ karat: 21, grams: "", makingEgp: "" });
  const [openQuoteList, setOpenQuoteList] = useState(openQuotes);
  const [decidingQuoteId, setDecidingQuoteId] = useState<string | null>(null);
  const [quoteDone, setQuoteDone] = useState(false);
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
    const hit = pieces.find((p) => p.tag === q);
    if (!hit) { setError(m.pos.scanNotFound); searchRef.current?.focus(); return; }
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
      ownerPin: withOwnerPin || undefined,
      boardVersion: boardVersion ?? undefined,
      quotedAt: new Date().toISOString(),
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
      enqueueInvoice({ ...payload, ownerPin: undefined });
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
      else if (res.needsOwnerApproval) {
        setApproval({ discountPiasters: res.discountPiasters ?? 0, limitPiasters: res.discountLimitPiasters ?? 0 });
        setError(res.error ?? m.errors.generic);
      } else setError(res.error ?? m.errors.generic);
    } catch {
      enqueueInvoice({ ...payload, ownerPin: undefined });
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

  async function decideQuote(id: string, outcome: "BOUGHT" | "LEFT", reason: string | null) {
    const res = await decideQuoteAction(id, outcome, reason);
    if (res.ok) {
      setOpenQuoteList((list) => list.filter((x) => x.id !== id));
      setDecidingQuoteId(null);
    } else setError(res.error ?? "الحسم فشل");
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
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[560px] flex-1 flex-col">
      <TicketSurface tone="white" notch="var(--color-canvas)" className="mx-auto mt-auto w-full min-w-0 max-w-[560px] px-6 py-8 text-center sm:px-10">
        <h2 className="break-words text-[22px] font-bold leading-snug">
          {done.queued ? m.pos.queuedOffline : m.pos.invoiceDone}
        </h2>
        {done.queued ? null : (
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
          {process.env.NEXT_PUBLIC_DEMO === "1" ? (
            <div className="mt-3 flex justify-center">
              <StatusPill tone="warn">{m.demoBadge}</StatusPill>
            </div>
          ) : null}
        </div>
        <div className="my-7">
          <TicketTear dark={false} />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <PrintSheetButton sheetId="pos-thermal-receipt" label={m.pos.printReceipt} />
          <a
            className={`btn-ghost min-h-12 max-w-full whitespace-normal !border-transparent !bg-[#f3f3f1] leading-snug ${selectTile}`}
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(
              `${shopName} — فاتورة ${done.number} — الفرق ${formatMoneyPiasters(Math.abs(done.netDuePiasters), { digits })} ج.م`,
            )}`}
          >
            {m.pos.sendWhatsapp}
          </a>
          <button type="button" className="btn-primary min-h-12 max-w-full whitespace-normal leading-snug" onClick={reset}>
            {m.pos.newTicket}
          </button>
        </div>
      </TicketSurface>
      <div className="mb-auto pt-6">
        <ThermalReceipt data={done.receipt} sheetId="pos-thermal-receipt" />
      </div>
      </div>
    );
  }

  const TABS: { id: string; label: string; cats: string[] | null; glyph: string }[] = [
    { id: "ALL", label: m.common.all, cats: null, glyph: "OTHER" },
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
    <div className="pos-screen flex h-full min-h-0 w-full flex-1 flex-col">

      <div className="pos-grid min-h-0 flex-1">
        {/* القطع: جدول واحد، سطر لكل قطعة، scroll جوه الجدول */}
        <section className="pos-panel min-h-0 min-w-0" aria-label={m.pos.availablePieces}>
          <div className="pos-panel-head">
            <h2>{m.pos.availablePieces}</h2>
            <div className="pos-search !bg-[#f3f3f1] focus-within:!border-[#0a6b3f] focus-within:!bg-white">
              <input ref={searchRef} className="ps-3" aria-label={m.pos.scanPlaceholder} placeholder={m.pos.scanPlaceholder}
                value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addByScan()} autoFocus />
            </div>
            <button type="button" className="btn-ghost !border-transparent !bg-[#f3f3f1]" onClick={scanCamera}>{m.pos.scanCamera}</button>
            <div className="pos-tabs w-full" role="group" aria-label={m.inventory.category}>
              {TABS.map((t) => {
                const count = available.filter((p) => t.cats === null || t.cats.includes(p.category)).length;
                return (
                  <button key={t.id} type="button" aria-pressed={catFilter === t.id} onClick={() => setCatFilter(t.id)} className="flex-1 whitespace-nowrap">
                    {t.label} <span className={catFilter === t.id ? "text-white/60" : "text-ink3"}><Count value={count} digits={digits} /></span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pos-scroll">
            <table className="pos-table [&_td]:!border-b-0 [&_th]:!border-b-0">
              <colgroup><col className="w-[86px]" /><col /><col className="w-[74px]" /><col className="w-[104px]" /><col className="w-[118px]" /><col className="w-[132px]" /></colgroup>
              <thead><tr>
                <th>{m.inventory.tag}</th><th>{m.common.name}</th><th>{m.common.karat}</th>
                <th className="num-cell">{m.pos.netGram}</th><th className="num-cell">{m.pos.makingPerGram}</th>
                <th className="num-cell">{m.common.total} ({m.common.egp})</th>
              </tr></thead>
              <tbody>
                {catalogue.map((p) => (
                  <tr key={p.id} tabIndex={0} onClick={() => setSelectedIds((ids) => [...ids, p.id])}
                    onKeyDown={(e) => { if (e.key === "Enter") setSelectedIds((ids) => [...ids, p.id]); }}>
                    <td className="whitespace-nowrap text-[14.5px] font-semibold text-ink2"><bdi>{p.tag}</bdi></td>
                    <td><span className="pos-piece-name"><span className="truncate">{p.name}</span></span></td>
                    <td><span className="inline-block rounded-[8px] bg-[#f3f3f1] px-2.5 py-0.5 text-[14px] font-bold text-[#111]"><Count value={p.karat} digits={digits} /></span></td>
                    <td className="num-cell whitespace-nowrap font-semibold"><Weight mg={p.netMg} digits={digits} unit={false} /></td>
                    <td className="num-cell whitespace-nowrap text-[#555a61]"><Money piasters={p.makingPiastersPerGram} digits={digits} unit={false} /></td>
                    <td className="num-cell whitespace-nowrap text-[17px] font-bold"><Money piasters={piecePrice(p)} digits={digits} unit={false} /></td>
                  </tr>
                ))}
                {catalogue.length === 0 ? (<tr><td colSpan={6} className="pos-empty !text-ink2">مفيش قطع مطابقة</td></tr>) : null}
              </tbody>
            </table>
          </div>
          {catalogue.length > 0 ? (
            <div className="flex shrink-0 flex-wrap items-baseline gap-x-5 gap-y-1 bg-[#fafafa] px-5 py-3">
              <span className="text-[14.5px] font-bold text-ink3">المعروض</span>
              <span aria-label="وزن المعروض" className="text-[16px] font-bold text-[#111]">
                <Weight mg={catalogue.reduce((a, x) => a + x.netMg, 0)} digits={digits} />
              </span>
              <span aria-label="قيمة المعروض" className="ms-auto text-[17px] font-bold text-[#111]">
                <Money piasters={catalogue.reduce((a, x) => a + piecePrice(x), 0)} digits={digits} />
              </span>
            </div>
          ) : null}
        </section>

        {/* الفاتورة: سطور + تفصيل حساب + شريط دفع ثابت */}
        <section className="pos-panel min-h-0 min-w-0" aria-label={m.pos.invoice}>
          <div className="pos-panel-head !py-3">
            <h2>{m.pos.invoice}</h2>
            <span className="ms-auto flex shrink-0 items-center gap-2">
              <label htmlFor="pos-customer" className="sr-only">{m.common.customer}</label>
              <select id="pos-customer" className="field !min-h-[40px] !w-36 !border-transparent !bg-[#f3f3f1]" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">{m.common.walkIn}</option>
                {customers.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
              </select>
            </span>
          </div>
          <div className="pos-scroll flex flex-col [mask-image:none] [-webkit-mask-image:none]">
            {selected.length === 0 && scrap.length === 0 ? (
              /* فاتورة فاضية = حركة النهاردة: ملخص، آخر فواتير، عروض لسه مفتوحة، اختصارات الكاونتر */
              <div aria-label={m.pos.emptyTicket} className="flex min-h-0 w-full flex-1 flex-col gap-3 px-5 py-3.5">
                <div className="grid shrink-0 grid-cols-3 gap-2.5">
                  {[
                    { label: "فواتير النهاردة", value: <Count value={today.count} digits={digits} /> },
                    { label: m.common.out, value: <Weight mg={today.outMg} digits={digits} /> },
                    { label: m.common.in, value: <Weight mg={today.inMg} digits={digits} /> },
                  ].map((t) => (
                    <div key={t.label} className="rounded-[14px] bg-[#f7f7f5] px-4 py-2.5">
                      <p className="text-[14px] font-semibold text-ink3">{t.label}</p>
                      <p className="mt-0.5 whitespace-nowrap text-[23px] font-bold leading-tight">{t.value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex shrink-0 items-baseline justify-between gap-4 rounded-[14px] bg-[#14171b] px-4 py-2.5 text-white">
                  <span className="text-[15px] font-semibold text-white/60">صافي النهاردة</span>
                  <span className="whitespace-nowrap text-[24px] font-bold leading-none [&_.text-ink2]:!text-white/60">
                    <Money piasters={today.netPiasters} digits={digits} />
                  </span>
                </div>

                <section aria-label="آخر فواتير" className="flex min-h-0 flex-1 flex-col">
                  <h3 className="shrink-0 text-[16px] font-bold">آخر فواتير</h3>
                  {today.recent.length === 0 ? (
                    <p className="py-4 text-[15px] font-medium text-ink2">لسه مفيش فواتير النهاردة</p>
                  ) : (
                    <ul className="mt-1 flex min-h-0 flex-1 flex-col justify-between">
                      {today.recent.slice(0, 4).map((inv) => (
                        <li key={inv.number} className="flex items-baseline gap-3 py-1.5">
                          <span className="min-w-0 flex-1">
                            <span className="font-bold"><Num>{formatNumber(inv.number, { digits })}</Num></span>
                            <span className="ms-2 text-[14.5px] font-semibold text-ink2">
                              {inv.type === "SALE" ? m.pos.sale : inv.type === "EXCHANGE" ? m.pos.exchange : inv.type === "SCRAP_BUY" ? m.pos.scrapBuy : inv.type}
                              {" · "}{inv.customerName ?? m.common.walkIn}
                            </span>
                            <span className="block text-[14px] font-medium text-ink3">
                              <Num>{inv.timeLabel}</Num>
                              {inv.outMg > 0 ? <> · {m.common.out} <Weight mg={inv.outMg} digits={digits} /></> : null}
                              {inv.inMg > 0 ? <> · {m.common.in} <Weight mg={inv.inMg} digits={digits} /></> : null}
                            </span>
                          </span>
                          <span className={`whitespace-nowrap text-[17px] font-bold ${inv.netDuePiasters < 0 ? "text-primary-dark" : ""}`}>
                            <Money piasters={inv.netDuePiasters} digits={digits} unit={false} fixed />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {!quoteOpen && openQuoteList.length > 0 ? (
                  <section aria-label="عروض مفتوحة" className="shrink-0 rounded-[14px] bg-[#f7f7f5] p-3.5">
                    <h3 className="text-[16px] font-bold">
                      عروض مفتوحة <span className="text-ink3"><Count value={openQuoteList.length} digits={digits} /></span>
                    </h3>
                    <ul className="mt-2 grid gap-2">
                      {openQuoteList.slice(0, 3).map((q) => (
                        <li key={q.id} className="flex flex-wrap items-center gap-2 rounded-[12px] bg-white px-3.5 py-2.5">
                          <span className="text-[15px] font-bold">
                            عيار <Count value={q.karat} digits={digits} />
                            {q.gramsMg > 0 ? <> · <Weight mg={q.gramsMg} digits={digits} /></> : null}
                            {q.makingPiastersPerGram > 0 ? <> · مصنعية <Money piasters={q.makingPiastersPerGram} digits={digits} unit={false} />/ج</> : null}
                          </span>
                          {decidingQuoteId === q.id ? (
                            <span className="ms-auto flex flex-wrap items-center gap-1.5">
                              {["السعر", "المصنعية", "بيفكر", "مش لاقي طلبه"].map((r) => (
                                <button key={r} type="button" onClick={() => void decideQuote(q.id, "LEFT", r)}
                                  className="min-h-9 rounded-[10px] bg-[#f3f3f1] px-3 text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#fdecea] hover:text-warn">
                                  {r}
                                </button>
                              ))}
                            </span>
                          ) : (
                            <span className="ms-auto flex items-center gap-1.5">
                              <button type="button" onClick={() => void decideQuote(q.id, "BOUGHT", null)}
                                className="min-h-9 rounded-[10px] bg-[#0a6b3f] px-4 text-[14.5px] font-bold text-white transition-opacity duration-150 hover:opacity-90">
                                اشترى
                              </button>
                              <button type="button" onClick={() => setDecidingQuoteId(q.id)}
                                className="min-h-9 rounded-[10px] bg-[#f3f3f1] px-4 text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#fdecea] hover:text-warn">
                                مشي
                              </button>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {quoteOpen ? null : (<p className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 text-[14.5px] font-semibold text-ink2">
                  {[["F2", "بحث / كود"], ["Enter", "ضيف بالكود"], ["F9", "اعتماد الفاتورة"]].map(([k, label]) => (
                    <span key={k} className="flex items-center gap-2">
                      <kbd className="rounded-[7px] bg-[#14171b] px-2 py-0.5 font-sans text-[13px] font-bold text-white" dir="ltr">{k}</kbd>
                      {label}
                    </span>
                  ))}
                </p>)}
              </div>
            ) : null}
            {selected.length > 0 ? (
              <table className="pos-table [&_td]:!border-b-0 [&_td]:!py-2.5">
                <tbody>
                  {selected.map((p, i) => (
                    <tr key={p.id} style={{ cursor: "default" }}>
                      <td><span className="pos-piece-name"><span>{p.name}<span className="block text-[14px] font-medium text-ink2"><bdi>{p.tag}</bdi> · <Count value={p.karat} digits={digits} /> · <Weight mg={p.netMg} digits={digits} /></span></span></span></td>
                                            <td className="num-cell font-bold"><Money piasters={ex?.saleLines[i]?.totalPiasters ?? 0} digits={digits} unit={false} fixed /></td>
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
                <div key={i} className="pos-scrap !border-b-0">
                  <div className="flex items-center gap-2">
                    <strong>{m.pos.oldGold}</strong>
                    {line ? <span className="ms-auto font-bold text-primary-dark">− <Money piasters={line.creditPiasters} digits={digits} /></span> : null}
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
                  {line ? <p className="mt-2 font-medium text-ink2">{m.pos.netShort} <Weight mg={line.netMg} digits={digits} /> · {m.common.buy} <Money piasters={line.buyPricePiastersPerGram} digits={digits} />/{m.common.gram}</p> : null}
                </div>
              );
            })}

            {scrap.length > 0 ? (
              <div className="pos-scrap !border-b-0">
                <strong>{m.pos.scrapDocTitle}</strong>
                <div className="pos-scrap-grid">
                  <div><label htmlFor="pos-seller-name">{m.pos.sellerName}</label>
                    <input id="pos-seller-name" value={seller.name} onChange={(e) => setSeller((v) => ({ ...v, name: e.target.value }))} /></div>
                  <div><label htmlFor="pos-seller-id">{m.pos.sellerId}</label>
                    <input id="pos-seller-id" inputMode="numeric" autoComplete="off" value={seller.nationalId} onChange={(e) => setSeller((v) => ({ ...v, nationalId: e.target.value }))} /></div>
                  <div><label>&nbsp;</label>
                    <button type="button" aria-pressed={seller.idSighted} className="btn-ghost w-full !border-transparent !bg-[#f3f3f1]" onClick={() => setSeller((v) => ({ ...v, idSighted: !v.idSighted }))}>
                      {seller.idSighted ? "✓ " : ""}{m.pos.idSighted}
                    </button></div>
                </div>
                <p className="mt-2 text-ink2">{nationalIdLast4(seller.nationalId) ? <>{m.pos.sellerIdMasked} <bdi>{maskNationalId(nationalIdLast4(seller.nationalId) ?? "")}</bdi></> : m.pos.sellerIdNote}</p>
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

          {quoteOpen ? (
            <div className="mx-5 mb-1 rounded-[14px] bg-[#f7f7f5] p-4">
              <div className="flex flex-wrap items-center gap-2">
                {([24, 21, 18, 14] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={quote.karat === k}
                    onClick={() => setQuote((q) => ({ ...q, karat: k }))}
                    className={`min-h-10 rounded-[10px] px-3.5 text-[15px] font-bold ${quote.karat === k ? "bg-[#111] text-white" : "bg-white text-ink2"}`}
                  >
                    <Count value={k} digits={digits} />
                  </button>
                ))}
                <input aria-label="الوزن بالجرام" inputMode="decimal" placeholder="جرام" value={quote.grams} onChange={(e) => setQuote((q) => ({ ...q, grams: e.target.value }))} className="field !min-h-10 !w-24 text-center font-bold" />
                <input aria-label="المصنعية للجرام" inputMode="decimal" placeholder="مصنعية/ج" value={quote.makingEgp} onChange={(e) => setQuote((q) => ({ ...q, makingEgp: e.target.value }))} className="field !min-h-10 !w-28 text-center font-bold" />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold text-ink2">سأل ولسه بيقرر — الحسم بعدين من نفس المكان</span>
                <button
                  type="button"
                  className="btn-primary ms-auto !min-h-10 px-6 text-[15px]"
                  onClick={async () => {
                    const res = await logQuoteAction({ karat: quote.karat, grams: quote.grams || "0", makingEgp: quote.makingEgp || "0", reason: null });
                    if (res.ok) {
                      setQuoteDone(true);
                      setQuote({ karat: 21, grams: "", makingEgp: "" });
                      // العرض الجديد يظهر مفتوحًا فورًا عشان يتحسم من هنا
                      setOpenQuoteList((list) => [
                        {
                          id: res.quoteId ?? `pending-${Date.now()}`,
                          karat: quote.karat,
                          gramsMg: parseGramsToMg(quote.grams) || 0,
                          makingPiastersPerGram: parseMoneyToPiasters(quote.makingEgp) || 0,
                        },
                        ...list,
                      ]);
                    } else setError(res.error ?? "تسجيل العرض فشل");
                  }}
                >
                  سجّل عرض
                </button>
              </div>
              {openQuoteList.length > 0 ? (
                <ul className="mt-3 grid gap-2">
                  {openQuoteList.map((q) => (
                    <li key={q.id} className="flex flex-wrap items-center gap-2 rounded-[12px] bg-white px-3.5 py-2.5">
                      <span className="text-[15px] font-bold">
                        عيار <Count value={q.karat} digits={digits} />
                        {q.gramsMg > 0 ? <> · <Weight mg={q.gramsMg} digits={digits} /></> : null}
                        {q.makingPiastersPerGram > 0 ? (
                          <> · مصنعية <Money piasters={q.makingPiastersPerGram} digits={digits} unit={false} />/ج</>
                        ) : null}
                      </span>
                      {decidingQuoteId === q.id ? (
                        <span className="ms-auto flex flex-wrap items-center gap-1.5">
                          {["السعر", "المصنعية", "بيفكر", "مش لاقي طلبه"].map((r) => (
                            <button
                              key={r}
                              type="button"
                              className="min-h-9 rounded-[10px] bg-[#f3f3f1] px-3 text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#fdecea] hover:text-warn"
                              onClick={() => void decideQuote(q.id, "LEFT", r)}
                            >
                              {r}
                            </button>
                          ))}
                        </span>
                      ) : (
                        <span className="ms-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            className="min-h-9 rounded-[10px] bg-[#0a6b3f] px-4 text-[14.5px] font-bold text-white transition-opacity duration-150 hover:opacity-90"
                            onClick={() => void decideQuote(q.id, "BOUGHT", null)}
                          >
                            اشترى
                          </button>
                          <button
                            type="button"
                            className="min-h-9 rounded-[10px] bg-[#f3f3f1] px-4 text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:bg-[#fdecea] hover:text-warn"
                            onClick={() => setDecidingQuoteId(q.id)}
                          >
                            مشي
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="pos-actions !border-t-0 !px-5 !py-3 [@media(max-height:840px)]:!py-2">
            <button type="button" className="btn-ghost !border-transparent !bg-[#f3f3f1]" onClick={() => setScrap((arr) => [...arr, { karat: 21, assayKarat: 21, grossGrams: "", stoneGrams: "", deductionPct: "", description: "" }])}>
              {m.pos.addOldGold}
            </button>
            <button
              type="button"
              className="btn-ghost !border-transparent !bg-[#f3f3f1]"
              onClick={() => {
                setQuoteDone(false);
                setQuote((q) => ({
                  ...q,
                  karat: selected[0]?.karat ?? q.karat,
                  grams: selected.length ? String(selected.reduce((sum, p) => sum + p.netMg, 0) / 1000) : q.grams,
                  makingEgp: selected[0] ? String(selected[0].makingPiastersPerGram / 100) : q.makingEgp,
                }));
                setQuoteOpen((v) => !v);
              }}
            >
              {quoteDone ? m.pos.quoteLogged : m.pos.logQuote}
            </button>
            {hasLines || discountPiasters > 0 ? (
              <span className="ms-auto flex items-center gap-2.5 rounded-[12px] bg-[#f7f7f5] py-1.5 pe-1.5 ps-3.5">
                <label htmlFor="pos-discount" className="whitespace-nowrap text-[14.5px] font-semibold text-ink2">{m.common.discount} ({m.common.egp})</label>
                <input id="pos-discount" className="field !min-h-[40px] !w-24 !border-transparent !bg-white text-center font-bold" inputMode="decimal" placeholder="٠" value={discountEgp} onChange={(e) => setDiscountEgp(e.target.value)} />
              </span>
            ) : null}
          </div>

          <div className="pos-paystrip !gap-2.5 !px-5 !py-3.5 [@media(max-height:840px)]:!gap-2 [@media(max-height:840px)]:!py-2.5">
            {selected.length > 0 || discountPiasters > 0 || (ex?.scrapCreditPiasters ?? 0) > 0 ? (
              <table className="pos-table pos-breakdown [&_td]:!py-1" aria-label={m.common.details}>
                <tbody>
                  {selected.length > 0 ? (<>
                    <tr><td>{m.common.metalValue}</td><td className="num-cell"><Money piasters={agg.metal} digits={digits} unit={false} fixed /></td></tr>
                    <tr><td>{m.common.making}</td><td className="num-cell"><Money piasters={agg.making} digits={digits} unit={false} fixed /></td></tr>
                    <tr><td>{m.common.vat}</td><td className="num-cell"><Money piasters={agg.vat} digits={digits} unit={false} fixed /></td></tr>
                    <tr><td>{m.common.damgha}</td><td className="num-cell"><Money piasters={agg.damgha} digits={digits} unit={false} fixed /></td></tr>
                  </>) : null}
                  {discountPiasters > 0 ? (<tr><td className="!text-primary-dark">{m.common.discount}</td><td className="num-cell font-semibold !text-primary-dark">− <Money piasters={discountPiasters} digits={digits} unit={false} fixed /></td></tr>) : null}
                  {(ex?.scrapCreditPiasters ?? 0) > 0 ? (<tr><td className="!text-primary-dark">{m.pos.oldGoldCredit}</td><td className="num-cell font-semibold !text-primary-dark">− <Money piasters={ex?.scrapCreditPiasters ?? 0} digits={digits} unit={false} fixed /></td></tr>) : null}
                </tbody>
              </table>
            ) : null}
            {hasLines || netDue !== 0 ? (
            <div className="flex items-baseline justify-between gap-4 rounded-[12px] bg-[#14171b] px-4 py-2.5 text-white">
              <span className="text-[17px] font-semibold">
                {netDue >= 0 ? (scrap.length > 0 && selected.length > 0 ? m.pos.customerPays : m.pos.netDue) : m.pos.shopPays}
              </span>
              <span className="whitespace-nowrap text-[26px] font-bold leading-none [&_.text-ink2]:!text-white/60">
                <Money piasters={Math.abs(netDue)} digits={digits} />
              </span>
            </div>
            ) : null}
            {hasLines || tenderSum > 0 ? (
            <div className="pos-tenders">
              {TENDERS.map((t) => (
                <div key={t.method} className="rounded-[12px] bg-[#f7f7f5] p-2">
                  <label htmlFor={`pos-tender-${t.method}`} className="!mb-1.5 !flex items-center gap-1.5 px-1 !text-ink2">
{t.label}
                  </label>
                  <input id={`pos-tender-${t.method}`} inputMode="decimal" placeholder="٠" value={tenders[t.method] ?? ""}
                    className="!h-10 !bg-white [@media(max-height:840px)]:!h-9 font-bold placeholder:font-medium placeholder:text-ink3"
                    onChange={(e) => setTenders((prev) => ({ ...prev, [t.method]: e.target.value }))} />
                </div>
              ))}
            </div>
            ) : null}
            {tenderSum > 0 ? (
              <p className="font-semibold"><span className={remaining > 0 ? "text-warn" : remaining < 0 ? "text-primary-dark" : ""}>{remaining >= 0 ? m.pos.remaining : m.pos.change} <Money piasters={Math.abs(remaining)} digits={digits} /></span></p>
            ) : null}
            <button type="button" disabled={busy || !ex || !hasLines} onClick={() => void submit()} className="btn-primary pos-pay !min-h-[48px] [@media(max-height:840px)]:!min-h-[44px]">
              {m.pos.payAndPrint}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
