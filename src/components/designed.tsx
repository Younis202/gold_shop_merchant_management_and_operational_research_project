import type { CSSProperties, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Count } from "./num";
import { CategoryGlyph } from "./glyph";
import { messages } from "@/lib/i18n";
import type { DigitStyle } from "@/lib/format";

const m = messages("ar");

/* ── v17 designed anatomy ───────────────────────────────────────────
   No white paper with writing: every entity, figure, status, form
   section and exception is a designed component — icon tile, tinted
   slab, status pill, card row with elevation/hover, signal track.
   Additive wrappers only; logic/digits/Arabic stay in the pages.
   Tones: ink (identity) · green (signal/ok) · warn (exception) ·
   brass (karat/gold, scarce) · idle (neutral). */

export type Tone = "ink" | "green" | "warn" | "brass" | "idle";

const tileTone: Record<Tone, string> = {
  ink: "bg-[#111] text-white shadow-[0_2px_8px_rgba(0,0,0,0.18)]",
  green: "bg-[var(--color-primary-soft)] text-primary-dark",
  warn: "bg-[var(--color-warn-soft)] text-warn",
  brass: "bg-[var(--color-gold-soft)] text-brass",
  idle: "border border-[#eeeeee] bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.06)]",
};

const slabTone: Record<Tone, string> = {
  ink: "bg-[#111] text-white",
  green: "bg-[var(--color-primary-soft)]",
  warn: "bg-[var(--color-warn-soft)]",
  brass: "bg-[var(--color-gold-soft)]",
  idle: "bg-canvas",
};

const pillTone: Record<Tone, string> = {
  ink: "bg-[#111] text-white",
  green: "bg-[var(--color-primary-soft)] text-primary-dark",
  warn: "bg-[var(--color-warn-soft)] text-warn",
  brass: "bg-[var(--color-gold-soft)] text-brass",
  idle: "bg-surface2 text-ink2",
};

const dotTone: Record<Tone, string> = {
  ink: "#fff",
  green: "var(--color-primary)",
  warn: "var(--color-warn)",
  brass: "var(--color-brass-bright)",
  idle: "var(--color-line-strong)",
};

/** ٤٨px icon tile (٤٤/٤٠ small) — the identity mark of every entity/section. */
export function IconTile({
  tone = "idle",
  size = "md",
  className = "",
  children,
}: {
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
  children: ReactNode;
}) {
  const box = size === "lg" ? "size-14 rounded-[10px]" : size === "sm" ? "size-10 rounded-lg" : "size-12 rounded-lg";
  return (
    <span aria-hidden className={`grid ${box} shrink-0 place-items-center ${tileTone[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** Person/entity avatar: first letter on a solid tile, never a bare name. */
export function AvatarTile({ name, tone = "ink" }: { name: string; tone?: Tone }) {
  return (
    <span
      aria-hidden
      className={`grid size-12 shrink-0 place-items-center rounded-lg text-[20px] font-bold ${tileTone[tone]}`}
    >
      {name.trim().charAt(0) || "؟"}
    </span>
  );
}

/** Karat as a stamped tile: «عيار» over the number, brass on ink. */
export function KaratTile({ karat, digits, tone = "ink" }: { karat: number; digits?: DigitStyle; tone?: Tone }) {
  return (
    <span
      className={`grid size-12 shrink-0 place-items-center rounded-lg leading-none ${tileTone[tone]}`}
      aria-label={`${m.common.karat} ${karat}`}
    >
      <span className="text-center">
        <span className={`block text-[15px] font-semibold ${tone === "ink" ? "text-[#c9a44a]" : "opacity-70"}`}>
          {m.common.karat}
        </span>
        <span className="mt-0.5 block text-[19px] font-bold">
          <Count value={karat} digits={digits} />
        </span>
      </span>
    </span>
  );
}

/** Status pill: tinted capsule + dot + one bold word. */
export function StatusPill({ tone = "idle", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[15px] font-bold leading-snug ${pillTone[tone]}`}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: dotTone[tone] }} aria-hidden />
      {children}
    </span>
  );
}

/** Count capsule for section heads. */
export function CountPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-grid min-h-9 min-w-11 shrink-0 place-items-center rounded-full bg-[#111] px-3 text-[17px] font-bold leading-none text-white">
      {children}
    </span>
  );
}

/** Section head: icon tile + title/sub + end slot (count pill / action). */
export function SectionHead({
  icon,
  tone = "idle",
  title,
  sub,
  end,
  className = "mb-6",
}: {
  icon: ReactNode;
  tone?: Tone;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-4 ${className}`}>
      <IconTile tone={tone}>{icon}</IconTile>
      <div className="min-w-0">
        <h2 className="text-[20px] font-bold leading-snug">{title}</h2>
        {sub ? <p className="mt-0.5 text-[15px] leading-snug text-ink3">{sub}</p> : null}
      </div>
      {end ? <div className="ms-auto flex shrink-0 items-center gap-2">{end}</div> : null}
    </div>
  );
}

/**
 * Tinted stat slab: icon + label on one line, hero value under it,
 * note below. The only way a summary figure appears on these pages.
 */
export function StatSlab({
  icon,
  label,
  note,
  tone = "idle",
  size = "md",
  className = "",
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  size?: "sm" | "md";
  className?: string;
  children: ReactNode;
}) {
  const dark = tone === "ink";
  return (
    <div
      className={`min-w-0 rounded-lg transition-shadow hover:shadow-[0_4px_16px_rgba(0,0,0,0.07)] ${
        size === "sm" ? "px-4 py-3.5" : "px-5 py-5"
      } ${slabTone[tone]} ${className}`}
    >
      <div className="flex items-center gap-2.5">
        {icon ? (
          <span
            aria-hidden
            className={`grid size-9 shrink-0 place-items-center rounded-md ${
              dark ? "bg-white/10 text-white" : "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
            }`}
          >
            {icon}
          </span>
        ) : null}
        <span
          className={`min-w-0 text-[15px] font-semibold leading-snug ${
            dark ? "text-[#bdbdbd]" : tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : "text-ink3"
          }`}
        >
          {label}
        </span>
      </div>
      <div
        className={`mt-2.5 font-bold leading-tight ${
          size === "sm" ? "text-[20px]" : "text-[26px] min-[480px]:text-[30px]"
        } ${tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : ""}`}
      >
        {children}
      </div>
      {note ? (
        <div className={`mt-1.5 text-[15px] leading-snug ${dark ? "text-[#bdbdbd]" : "text-ink3"}`}>{note}</div>
      ) : null}
    </div>
  );
}

/** Mini tinted figure inside a card row: label over value, optional icon. */
export function MiniStat({
  icon,
  label,
  note,
  tone = "idle",
  align = "start",
  className = "",
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 rounded-lg px-3.5 py-3 ${slabTone[tone]} ${align === "end" ? "text-end" : ""} ${className}`}>
      <div
        className={`flex items-center gap-1.5 text-[15px] font-medium leading-snug ${
          align === "end" ? "flex-row-reverse" : ""
        } ${tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : "text-ink3"}`}
      >
        {icon ? (
          <span aria-hidden className="shrink-0">
            {icon}
          </span>
        ) : null}
        <span className="min-w-0">{label}</span>
      </div>
      <div
        className={`mt-1 text-[18px] font-bold leading-tight ${
          tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : "text-ink"
        }`}
      >
        {children}
      </div>
      {note ? <div className="mt-1 text-[15px] leading-snug text-ink3">{note}</div> : null}
    </div>
  );
}

/**
 * Entity card row: elevated surface with hover lift; warn/green get a
 * coloured inline-start edge so state reads before any word is read.
 */
export function EntityCard({
  tone,
  dimmed = false,
  className = "",
  children,
}: {
  tone?: "warn" | "green";
  dimmed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <li
      className={`rounded-lg border border-line bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition duration-150 hover:-translate-y-px hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)] sm:p-5 ${
        tone === "warn"
          ? "border-s-4 border-s-warn"
          : tone === "green"
            ? "border-s-4 border-s-primary"
            : ""
      } ${dimmed ? "opacity-55 hover:opacity-80" : ""} ${className}`}
    >
      {children}
    </li>
  );
}

/** Designed empty state: icon tile on a tinted slab, never a lone sentence. */
export function EmptyDesigned({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="grid place-items-center gap-3 rounded-lg bg-canvas px-4 py-10 text-center">
      <IconTile tone="idle" size="lg">
        {icon}
      </IconTile>
      <p className="text-[17px] font-semibold text-ink2">{children}</p>
    </div>
  );
}

/** Form section as a designed panel: tinted surface, icon + heading, fields inside. */
export function FormSection({
  icon,
  title,
  tone = "idle",
  className = "",
  children,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={`min-w-0 rounded-lg p-4 ${slabTone[tone]} ${className}`}>
      {title ? (
        <legend className="sr-only">{title}</legend>
      ) : null}
      {title ? (
        <div className="mb-3.5 flex items-center gap-2.5" aria-hidden>
          {icon ? (
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
              {icon}
            </span>
          ) : null}
          <span className="text-[15px] font-bold leading-snug text-ink2">{title}</span>
        </div>
      ) : null}
      {children}
    </fieldset>
  );
}

/** Folded-panel summary: icon tile + title + chevron tile (details > summary). */
export function FoldSummary({
  icon,
  tone = "idle",
  title,
  sub,
  end,
}: {
  icon: ReactNode;
  tone?: Tone;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-4 [&::-webkit-details-marker]:hidden">
      <IconTile tone={tone}>{icon}</IconTile>
      <span className="min-w-0">
        <span className="block text-[18px] font-bold leading-snug">{title}</span>
        {sub ? <span className="mt-0.5 block text-[15px] leading-snug text-ink3">{sub}</span> : null}
      </span>
      <span className="ms-auto flex shrink-0 items-center gap-2">
        {end}
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-lg bg-canvas text-ink2 transition-transform group-open:rotate-180"
        >
          <ChevronDown size={22} />
        </span>
      </span>
    </summary>
  );
}

/** Exception label with its icon tile inline — for ExceptionRow labels. */
export function ExceptionLabel({ icon, tone = "warn", children }: { icon: ReactNode; tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-3">
      <span
        aria-hidden
        className={`grid size-10 shrink-0 place-items-center rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)] ${
          tone === "green" ? "text-primary-dark" : "text-warn"
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** Signal meter: label + value on one line, thick track under it. */
export function SignalMeter({
  label,
  value,
  pct,
  tone = "green",
  ariaLabel,
  className = "",
}: {
  label?: ReactNode;
  value?: ReactNode;
  pct: number;
  tone?: "green" | "warn" | "idle" | "brass";
  ariaLabel: string;
  className?: string;
}) {
  const fill =
    tone === "warn"
      ? "var(--color-warn)"
      : tone === "idle"
        ? "var(--color-line-strong)"
        : tone === "brass"
          ? "var(--color-brass-bright)"
          : "var(--color-primary)";
  return (
    <div className={className}>
      {label || value ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-[15px] font-medium leading-snug text-ink3">{label}</span>
          {value ? <span className="shrink-0 text-[15px] font-bold leading-snug">{value}</span> : null}
        </div>
      ) : null}
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface2" role="img" aria-label={ariaLabel}>
        <span
          className="block h-full rounded-full transition-[width] duration-300"
          style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: fill }}
        />
      </div>
    </div>
  );
}

/* ── v17 additions for POS / closing / settings / board / login ──────
   Piece avatar, round karat stamp, ticket surface, field tile.
   Same grammar: surface + icon + anatomy + hover/selected/disabled. */

/** Karat as a round struck stamp: solid outer ring, dashed inner ring,
    «عيار» over the number. Brass on tint, or white-on-ink for heroes. */
export function KaratCoin({
  karat,
  digits,
  size = 54,
  tone = "brass",
  className = "",
}: {
  karat: number;
  digits?: DigitStyle;
  size?: number;
  tone?: "brass" | "ink" | "white";
  className?: string;
}) {
  const shell =
    tone === "ink"
      ? "bg-[#111] text-white border-[#111]"
      : tone === "white"
        ? "bg-white text-[#111] border-white"
        : "bg-[var(--color-gold-soft)] text-brass border-[rgba(154,111,22,0.45)]";
  return (
    <span
      role="img"
      aria-label={`${m.common.karat} ${karat}`}
      className={`relative grid shrink-0 place-items-center rounded-full border-2 leading-none ${shell} ${className}`}
      style={{ width: size, height: size } as CSSProperties}
    >
      <span aria-hidden className="absolute inset-[3px] rounded-full border border-dashed border-current opacity-50" />
      <span className="relative text-center" aria-hidden>
        <span className="block font-semibold opacity-80" style={{ fontSize: Math.max(15, Math.round(size * 0.24)) }}>
          {m.common.karat}
        </span>
        <span className="block font-bold" style={{ fontSize: Math.round(size * 0.38) }}>
          <Count value={karat} digits={digits} />
        </span>
      </span>
    </span>
  );
}

/** Piece avatar: drawn category glyph on a brass-tinted tile,
    karat stamp pinned over its lower corner. */
export function PieceAvatar({
  category,
  karat,
  digits,
  size = 68,
}: {
  category: string;
  karat?: number;
  digits?: DigitStyle;
  size?: number;
}) {
  return (
    <span
      aria-hidden
      className="relative grid shrink-0 place-items-center rounded-[10px] border border-[rgba(154,111,22,0.22)] bg-[var(--color-gold-soft)]"
      style={{ width: size, height: size } as CSSProperties}
    >
      <CategoryGlyph category={category} size={Math.round(size * 0.72)} />
      {karat ? (
        <KaratCoin
          karat={karat}
          digits={digits}
          size={Math.round(size * 0.52)}
          className="absolute -bottom-2 -end-2 shadow-[0_2px_8px_rgba(0,0,0,0.16)]"
        />
      ) : null}
    </span>
  );
}

/** Ticket surface: slab with punched side notches + dashed tear line.
    `notch` = colour behind the ticket so the punch reads as a hole. */
export function TicketSurface({
  tone = "ink",
  notch = "#ffffff",
  className = "",
  children,
}: {
  tone?: "ink" | "white";
  notch?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`relative overflow-visible rounded-[12px] ${
        tone === "ink" ? "bg-[#111] text-white shadow-[0_10px_32px_rgba(0,0,0,0.22)]" : "border border-line bg-white shadow-[0_8px_28px_rgba(0,0,0,0.08)]"
      } ${className}`}
    >
      <span aria-hidden className="absolute -start-[11px] top-[62%] z-10 size-[22px] rounded-full" style={{ background: notch }} />
      <span aria-hidden className="absolute -end-[11px] top-[62%] z-10 size-[22px] rounded-full" style={{ background: notch }} />
      {children}
    </div>
  );
}

/** Dashed tear line inside a ticket. */
export function TicketTear({ dark = true }: { dark?: boolean }) {
  return <div aria-hidden className={`border-t-2 border-dashed ${dark ? "border-white/25" : "border-line-strong"}`} />;
}

/**
 * Field tile: a labelled input living on its own surface with an icon
 * tile; focus-within ring, filled/selected edge, disabled dimming.
 * The input itself stays borderless inside (pass className from page).
 */
export function FieldTile({
  icon,
  label,
  htmlFor,
  tone = "idle",
  selected = false,
  className = "",
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  htmlFor?: string;
  tone?: Tone;
  selected?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-selected={selected || undefined}
      className={`min-w-0 rounded-[10px] border bg-white p-3 transition duration-150 focus-within:border-primary focus-within:shadow-[0_0_0_3px_rgba(10,107,63,0.16)] hover:border-line-strong has-[:disabled]:opacity-55 ${
        selected ? "border-primary bg-[var(--color-primary-soft)] shadow-[0_2px_10px_rgba(10,107,63,0.12)]" : "border-line"
      } ${className}`}
    >
      <label htmlFor={htmlFor} className="mb-2 flex items-center gap-2 text-[15px] font-bold leading-snug text-ink2">
        {icon ? (
          <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-md ${tileTone[tone]}`}>
            {icon}
          </span>
        ) : null}
        <span className="min-w-0">{label}</span>
      </label>
      {children}
    </div>
  );
}

/** Shared selectable-tile classes: hover lift, pressed = ink, disabled dim. */
export const selectTile =
  "transition duration-150 hover:-translate-y-px hover:shadow-[0_8px_24px_rgba(0,0,0,0.09)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-3 focus-visible:outline-[rgba(10,107,63,0.35)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none aria-pressed:border-[#111] aria-pressed:bg-[#111] aria-pressed:text-white";
