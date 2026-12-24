import { formatMoneyPiasters, formatNumber, formatPricePerGram, formatWeightMg, type DigitStyle } from "@/lib/format";
import { messages } from "@/lib/i18n";

// Bidi-safe numeral components — mandatory for every weight/price in the UI.
// Digits render inside an LTR isolate so Arabic labels never scramble the
// number; tabular figures + fixed decimals keep columns decimal-aligned.
const m = messages("ar");

export function Num({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`num ${className}`}>
      <span className="num-digits">{children}</span>
    </span>
  );
}

export function Weight({ mg, digits, unit = true, sign, className = "" }: { mg: number; digits?: DigitStyle; unit?: boolean; sign?: "+" | "−"; className?: string }) {
  return (
    <span className={`num ${className}`}>
      <span className="num-digits">{sign ?? ""}{formatWeightMg(sign ? Math.abs(mg) : mg, { digits })}</span>
      {unit ? <span className="text-[0.72em] font-medium text-ink2"> {m.common.gram}</span> : null}
    </span>
  );
}

/** `fixed` forces 2 decimals — required in decimal-aligned table columns. */
export function Money({
  piasters,
  digits,
  unit = true,
  fixed = false,
  sign,
  className = "",
}: {
  piasters: number;
  digits?: DigitStyle;
  unit?: boolean;
  fixed?: boolean;
  sign?: "+" | "−";
  className?: string;
}) {
  return (
    <span className={`num ${className}`}>
      <span className="num-digits">{sign ?? ""}{formatMoneyPiasters(sign ? Math.abs(piasters) : piasters, { digits, showPiasters: fixed })}</span>
      {unit ? <span className="text-[0.72em] font-medium text-ink2"> {m.common.egp}</span> : null}
    </span>
  );
}

export function PricePerGram({ piasters, digits, className = "" }: { piasters: number; digits?: DigitStyle; className?: string }) {
  return (
    <span className={`num ${className}`}>
      <span className="num-digits">{formatPricePerGram(piasters, { digits })}</span>
    </span>
  );
}

export function Count({ value, digits, className = "" }: { value: number; digits?: DigitStyle; className?: string }) {
  return (
    <span className={`num ${className}`}>
      <span className="num-digits">{formatNumber(value, { digits })}</span>
    </span>
  );
}

export function KaratBadge({ karat, digits }: { karat: number; digits?: DigitStyle }) {
  return (
    <span className="stamp">
      <small>{m.common.karat}</small>
      <Count value={karat} digits={digits} />
    </span>
  );
}
