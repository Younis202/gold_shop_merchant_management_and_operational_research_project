"use client";

// ── طباعة الكاونتر: إيصال حراري ٨٠مم + تاج قطعة ─────────────────────────────
// Designed print surfaces, not window.print() of the screen: the receipt is
// a paper sheet (72mm printable width on 80mm stock) with the full Arabic
// breakdown — metal / making / VAT-on-making / damgha per sale line, assay
// karat + deduction per scrap line — and a QR of the invoice. The piece
// tag carries QR + karat + weight + code. Print isolation lives in
// globals.css (body.print-mode shows only the .print-active sheet).

import { useId, useMemo, useState } from "react";
import { Printer, QrCode as QrIcon, Tag } from "lucide-react";
import { messages } from "@/lib/i18n";
import { encodeQr } from "@/lib/domain/qr";
import { formatDateTime, formatMoneyPiasters, formatNumber, formatPercentBps, formatWeightMg, type DigitStyle } from "@/lib/format";
import { Count, Money, Num, Weight } from "@/components/num";
import { selectTile } from "@/components/designed";

const m = messages("ar");

/** Inline SVG QR — vector modules stay crisp on thermal heads. */
export function QrCode({ payload, sizePx = 112, label }: { payload: string; sizePx?: number; label?: string }) {
  const qr = useMemo(() => {
    try {
      return encodeQr(payload);
    } catch {
      return null;
    }
  }, [payload]);
  if (!qr) return null;
  const quiet = 2;
  const total = qr.size + quiet * 2;
  let d = "";
  qr.modules.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label ?? payload}
      className="shrink-0 bg-white"
      shapeRendering="crispEdges"
    >
      <rect width={total} height={total} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** Print exactly one sheet: mark it active, print, clean up after. */
export function printSheet(sheetId: string) {
  const sheet = document.getElementById(sheetId);
  if (!sheet) return;
  const cleanup = () => {
    document.body.classList.remove("print-mode");
    sheet.classList.remove("print-active");
    window.removeEventListener("afterprint", cleanup);
  };
  document.body.classList.add("print-mode");
  sheet.classList.add("print-active");
  window.addEventListener("afterprint", cleanup);
  window.print();
  // afterprint is not guaranteed everywhere; never leave the app hidden.
  window.setTimeout(cleanup, 1500);
}

export function PrintSheetButton({
  sheetId,
  label,
  className = "",
}: {
  sheetId: string;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`btn-ghost min-h-12 max-w-full whitespace-normal leading-snug ${selectTile} ${className}`}
      onClick={() => printSheet(sheetId)}
    >
      <Printer size={22} className="shrink-0" aria-hidden /> {label}
    </button>
  );
}

// ── الإيصال الحراري ──────────────────────────────────────────────────────────
export interface ReceiptSaleLine {
  name: string;
  tag: string;
  karat: number;
  netMg: number;
  stoneMg: number;
  sellPricePiastersPerGram: number;
  metalPiasters: number;
  makingPiasters: number;
  vatPiasters: number;
  damghaPiasters: number;
  totalPiasters: number;
}
export interface ReceiptScrapLine {
  description: string;
  claimedKarat: number;
  assayKarat: number;
  grossMg: number;
  stoneMg: number;
  netMg: number;
  buyPricePiastersPerGram: number;
  deductionBps: number;
  deductionPiasters: number;
  creditPiasters: number;
}
export interface ReceiptData {
  shopName: string;
  invoiceNumber: number;
  provisional?: boolean;
  issuedAtIso: string;
  typeLabel: string;
  customerName?: string | null;
  sellerIdMasked?: string | null;
  saleLines: ReceiptSaleLine[];
  scrapLines: ReceiptScrapLine[];
  saleTotalPiasters: number;
  scrapCreditPiasters: number;
  discountPiasters: number;
  netDuePiasters: number;
  tenders: { label: string; amountPiasters: number }[];
  digits: DigitStyle;
}

function ReceiptRow({ label, children, strong = false }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`receipt-row ${strong ? "receipt-row--strong" : ""}`}>
      <span>{label}</span>
      <span className="receipt-row-value">{children}</span>
    </div>
  );
}

export function ThermalReceipt({ data, sheetId }: { data: ReceiptData; sheetId: string }) {
  const { digits } = data;
  const qrPayload = data.provisional
    ? `ALMIZAN:INV:PROVISIONAL:NET:${data.netDuePiasters}`
    : `ALMIZAN:INV:${data.invoiceNumber}:NET:${data.netDuePiasters}`;
  return (
    <article id={sheetId} className="print-sheet print-receipt" aria-label={m.pos.receiptPreview}>
      <header className="receipt-head">
        <p className="receipt-shop">{data.shopName}</p>
        <p className="receipt-type">
          {data.typeLabel}
          {data.provisional ? ` · ${m.pos.provisionalReceipt}` : ""}
        </p>
        {!data.provisional ? (
          <p className="receipt-number">
            {m.pos.invoiceNo} <Num>{formatNumber(data.invoiceNumber, { digits })}</Num>
          </p>
        ) : null}
        <p className="receipt-date">
          <Num>{formatDateTime(new Date(data.issuedAtIso), { digits })}</Num>
        </p>
        {data.customerName ? (
          <p className="receipt-customer">
            {m.common.customer}: {data.customerName}
          </p>
        ) : null}
        {data.sellerIdMasked ? (
          <p className="receipt-customer">
            {m.pos.sellerIdMasked}: <bdi>{data.sellerIdMasked}</bdi>
          </p>
        ) : null}
      </header>

      {data.saleLines.length > 0 ? (
        <section>
          <h3 className="receipt-section">{m.pos.ticketOut} — {m.pos.sale}</h3>
          {data.saleLines.map((l, i) => (
            <div key={i} className="receipt-line">
              <div className="receipt-line-head">
                <span className="receipt-line-name">{l.name}</span>
                <span className="receipt-line-total">
                  <Money piasters={l.totalPiasters} digits={digits} />
                </span>
              </div>
              <p className="receipt-line-meta">
                <bdi>{l.tag}</bdi> · {m.common.karat} <Count value={l.karat} digits={digits} /> · {m.common.netWeight}{" "}
                <Weight mg={l.netMg} digits={digits} />
                {l.stoneMg > 0 ? (
                  <>
                    {" "}· {m.common.stoneWeight} <Weight mg={l.stoneMg} digits={digits} />
                  </>
                ) : null}
              </p>
              <ReceiptRow label={`${m.pos.sellPricePerGram} (${m.common.egp})`}>
                <Num>{formatMoneyPiasters(l.sellPricePiastersPerGram, { digits })}</Num>
              </ReceiptRow>
              <ReceiptRow label={m.common.metalValue}>
                <Money piasters={l.metalPiasters} digits={digits} />
              </ReceiptRow>
              <ReceiptRow label={m.common.making}>
                <Money piasters={l.makingPiasters} digits={digits} />
              </ReceiptRow>
              <ReceiptRow label={m.common.vat}>
                <Money piasters={l.vatPiasters} digits={digits} />
              </ReceiptRow>
              <ReceiptRow label={m.common.damgha}>
                <Money piasters={l.damghaPiasters} digits={digits} />
              </ReceiptRow>
            </div>
          ))}
        </section>
      ) : null}

      {data.scrapLines.length > 0 ? (
        <section>
          <h3 className="receipt-section">{m.pos.ticketIn} — {m.pos.scrapBuy}</h3>
          {data.scrapLines.map((l, i) => (
            <div key={i} className="receipt-line">
              <div className="receipt-line-head">
                <span className="receipt-line-name">{l.description}</span>
                <span className="receipt-line-total">
                  <span className="num-digits">−</span>
                  <Money piasters={l.creditPiasters} digits={digits} />
                </span>
              </div>
              <p className="receipt-line-meta">
                {m.pos.assayKarat} <Count value={l.assayKarat} digits={digits} />
                {l.claimedKarat !== l.assayKarat ? (
                  <>
                    {" "}· {m.pos.claimedKarat} <Count value={l.claimedKarat} digits={digits} />
                  </>
                ) : null}
                {" "}· {m.common.grossWeight} <Weight mg={l.grossMg} digits={digits} />
                {l.stoneMg > 0 ? (
                  <>
                    {" "}· {m.common.stoneWeight} <Weight mg={l.stoneMg} digits={digits} />
                  </>
                ) : null}
                {" "}· {m.common.netWeight} <Weight mg={l.netMg} digits={digits} />
              </p>
              <ReceiptRow label={`${m.pos.buyPricePerGram} (${m.common.egp})`}>
                <Num>{formatMoneyPiasters(l.buyPricePiastersPerGram, { digits })}</Num>
              </ReceiptRow>
              {l.deductionBps > 0 ? (
                <ReceiptRow
                  label={`${m.pos.deductionValue} (${formatPercentBps(l.deductionBps, { digits })})`}
                >
                  <span className="num-digits">−</span>
                  <Money piasters={l.deductionPiasters} digits={digits} />
                </ReceiptRow>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      <section className="receipt-totals">
        {data.saleTotalPiasters > 0 ? (
          <ReceiptRow label={m.pos.saleTotal}>
            <Money piasters={data.saleTotalPiasters} digits={digits} />
          </ReceiptRow>
        ) : null}
        {data.discountPiasters > 0 ? (
          <ReceiptRow label={m.common.discount}>
            <span className="num-digits">−</span>
            <Money piasters={data.discountPiasters} digits={digits} />
          </ReceiptRow>
        ) : null}
        {data.scrapCreditPiasters > 0 ? (
          <ReceiptRow label={m.pos.oldGoldCredit}>
            <span className="num-digits">−</span>
            <Money piasters={data.scrapCreditPiasters} digits={digits} />
          </ReceiptRow>
        ) : null}
        <ReceiptRow
          label={data.netDuePiasters >= 0 ? m.pos.customerPays : m.pos.shopPays}
          strong
        >
          <Money piasters={Math.abs(data.netDuePiasters)} digits={digits} />
        </ReceiptRow>
        {data.tenders.length > 0 ? (
          <>
            <h3 className="receipt-section">{m.pos.tenderBreakdown}</h3>
            {data.tenders.map((t, i) => (
              <ReceiptRow key={i} label={t.label}>
                <Money piasters={Math.abs(t.amountPiasters)} digits={digits} />
              </ReceiptRow>
            ))}
          </>
        ) : null}
      </section>

      <footer className="receipt-foot">
        <QrCode payload={qrPayload} sizePx={112} label={m.pos.scanForInvoice} />
        <p className="receipt-qr-note">
          <QrIcon size={15} aria-hidden /> {m.pos.scanForInvoice}
        </p>
        <p className="receipt-qr-payload" dir="ltr">
          {qrPayload}
        </p>
        <p className="receipt-thanks">{m.pos.receiptThanks}</p>
        <p className="receipt-vat-note">{m.pos.vatNote}</p>
      </footer>
    </article>
  );
}

// ── تاج القطعة ───────────────────────────────────────────────────────────────
export interface PieceTagData {
  tag: string;
  name: string;
  karat: number;
  netMg: number;
  grossMg: number;
  stoneMg: number;
  shopName: string;
  digits: DigitStyle;
}

export function PieceTag({ data, sheetId }: { data: PieceTagData; sheetId: string }) {
  const { digits } = data;
  return (
    <article id={sheetId} className="print-sheet print-tag" aria-label={m.inventory.tagPreview}>
      <QrCode payload={`ALMIZAN:PIECE:${data.tag}`} sizePx={76} label={data.tag} />
      <div className="tag-body">
        <p className="tag-shop">{data.shopName}</p>
        <p className="tag-name">{data.name}</p>
        <p className="tag-code">
          <bdi>{data.tag}</bdi>
        </p>
        <p className="tag-meta">
          {m.common.karat} <Count value={data.karat} digits={digits} /> · {m.common.netWeight}{" "}
          <Weight mg={data.netMg} digits={digits} />
        </p>
        <p className="tag-meta">
          {m.common.grossWeight} <Weight mg={data.grossMg} digits={digits} />
          {data.stoneMg > 0 ? (
            <>
              {" "}· {m.common.stoneWeight} <Weight mg={data.stoneMg} digits={digits} />
            </>
          ) : null}
        </p>
      </div>
    </article>
  );
}

/** Inventory row action: toggle the tag preview, then print just the tag. */
export function PieceTagPrint({ data }: { data: PieceTagData }) {
  const [open, setOpen] = useState(false);
  const sheetId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        className={`btn-ghost min-h-12 max-w-full whitespace-normal leading-snug ${selectTile}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Tag size={20} className="shrink-0" aria-hidden /> {m.inventory.printTag}
      </button>
      {open ? (
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <PieceTag data={data} sheetId={sheetId} />
          <PrintSheetButton sheetId={sheetId} label={m.common.print} />
        </div>
      ) : null}
    </div>
  );
}
