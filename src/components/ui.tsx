import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, Info } from "lucide-react";
import { Count } from "./num";
import { messages } from "@/lib/i18n";
import type { DigitStyle } from "@/lib/format";

const m = messages("ar");

/* ── v17 designed-component primitives ───────────────────────────────
   No white paper with writing: every crumb is a component with a
   surface, an anatomy (icon tile → label → value → note), and states
   (hover / active / selected / disabled / focus) from the token scale
   in globals.css (--r-*, --e-*, --tint-*, --state-*). Geopulse science:
   KPI slabs with icon tiles, pump (spark) cards on tint, health ring
   on a disc, signal bars inside row cards, status pills.
   Colour discipline: emerald = action/health, brass = gold identity,
   ember = fault only; tints are surfaces, not extra signals. */

export type Tone = "neutral" | "green" | "brass" | "warn" | "dark" | "card";
export type StatusTone = "ok" | "warn" | "idle" | "brass";

const toneClass = (base: string, tone?: Tone) =>
  tone && tone !== "neutral" ? `${base} ${base}--${tone}` : base;

/** The atom: a designed tile every component leads with. */
export function IconTile({
  children,
  tone = "neutral",
  size = "md",
  onTint = false,
  className = "",
}: {
  children: ReactNode;
  /** neutral = grey tile · ghost-* = tinted tile, coloured glyph ·
   *  green/brass/warn/dark = filled tile, white glyph */
  tone?: "neutral" | "ghost-green" | "ghost-brass" | "ghost-warn" | "green" | "brass" | "warn" | "dark";
  size?: "sm" | "md" | "lg";
  /** sitting on a tinted slab → white tile with elevation */
  onTint?: boolean;
  className?: string;
}) {
  const cls = [
    "ds-icon-tile",
    size !== "md" ? `ds-icon-tile--${size}` : "",
    tone !== "neutral" ? `ds-icon-tile--${tone}` : onTint ? "ds-icon-tile--on-tint" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={cls} aria-hidden>
      {children}
    </span>
  );
}

/** Tinted slab surface. Interactive when given href (hover/active). */
export function Surface({
  tone = "card",
  href,
  className = "",
  children,
}: {
  tone?: Tone;
  href?: string;
  className?: string;
  children: ReactNode;
}) {
  const cls = `${toneClass("ds-surface", tone === "card" ? undefined : tone)} ${className}`;
  return href ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <div className={cls}>{children}</div>
  );
}

/** Status pill: tinted surface + dot + one bold word. */
export function StatusPill({ tone = "idle", children }: { tone?: StatusTone; children: ReactNode }) {
  const pill = tone === "ok" ? "ds-pill--ok" : tone === "warn" ? "ds-pill--warn" : tone === "brass" ? "ds-pill--brass" : "";
  const dot = tone === "ok" ? "ok" : tone === "warn" ? "warn" : tone === "brass" ? "brass" : "idle";
  return (
    <span className={`ds-pill ${pill}`}>
      <span className={`ds-status-dot ds-status-dot--${dot}`} aria-hidden />
      {children}
    </span>
  );
}

/** Section header: icon tile + title/sub stack + trailing action. */
export function SectionHeader({
  icon,
  iconTone,
  title,
  sub,
  action,
  className = "",
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ds-section-head ${className}`}>
      {icon ? <IconTile tone={iconTone}>{icon}</IconTile> : null}
      <div className="ds-head-text">
        <h2 className="ds-title">{title}</h2>
        {sub ? <p className="ds-note mt-0.5">{sub}</p> : null}
      </div>
      {action ? <div className="ds-head-action">{action}</div> : null}
    </div>
  );
}

/**
 * Stat tile: icon tile + label on top, value anchored below, note last —
 * always on a tinted slab, never bare text. href/button → full states.
 */
export function StatTile({
  icon,
  iconTone,
  label,
  note,
  tone = "neutral",
  valueTone,
  href,
  selected,
  disabled,
  className = "",
  children,
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  label: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  valueTone?: "warn" | "green";
  href?: string;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const cls = `${toneClass("ds-stat-tile", tone)} ${selected ? "is-selected" : ""} ${className}`;
  const body = (
    <>
      <span className="ds-stat-top">
        <span className="ds-label">{label}</span>
        {icon ? (
          <IconTile size="sm" tone={iconTone} onTint={tone !== "card" && tone !== "dark"}>
            {icon}
          </IconTile>
        ) : null}
      </span>
      <span
        className={`ds-value ${valueTone === "warn" ? "text-warn" : valueTone === "green" ? "text-primary-dark" : ""}`}
      >
        {children}
      </span>
      {note ? <span className="ds-note -mt-2">{note}</span> : null}
    </>
  );
  if (href && !disabled)
    return (
      <Link href={href} className={cls} aria-current={selected ? "true" : undefined}>
        {body}
      </Link>
    );
  return (
    <div className={cls} aria-disabled={disabled || undefined} aria-current={selected ? "true" : undefined}>
      {body}
    </div>
  );
}

/**
 * Row card: leading icon tile (or status dot in a tile) · title/sub ·
 * trailing value + chevron. The list atom — alerts, pieces, custody.
 */
export function RowCard({
  icon,
  iconTone,
  status,
  title,
  sub,
  value,
  href,
  chevron,
  tone = "neutral",
  selected,
  disabled,
  className = "",
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  /** no icon → status dot centred in the leading tile */
  status?: StatusTone;
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  href?: string;
  chevron?: boolean;
  tone?: Tone;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const cls = `${toneClass("ds-row-card", tone)} ${selected ? "is-selected" : ""} ${className}`;
  const body = (
    <>
      {icon ? (
        <IconTile size="sm" tone={iconTone} onTint={tone !== "card" && tone !== "dark"}>
          {icon}
        </IconTile>
      ) : status ? (
        <IconTile size="sm" onTint={tone !== "card" && tone !== "dark"}>
          <span className={`ds-status-dot ds-status-dot--${status}`} />
        </IconTile>
      ) : null}
      <span className="ds-row-main">
        <span className="ds-row-title block">{title}</span>
        {sub ? <span className="ds-row-sub block">{sub}</span> : null}
      </span>
      {value ? <span className="ds-row-value">{value}</span> : null}
      {chevron || href ? (
        <span className="ds-row-chev" aria-hidden>
          <ChevronLeft size={22} />
        </span>
      ) : null}
    </>
  );
  if (href && !disabled)
    return (
      <Link href={href} className={cls} aria-current={selected ? "true" : undefined}>
        {body}
      </Link>
    );
  return (
    <div className={cls} aria-disabled={disabled || undefined} aria-current={selected ? "true" : undefined}>
      {body}
    </div>
  );
}

/** Progress meter: tinted track, solid fill, white end knob. */
export function ProgressMeter({
  pct,
  tone = "ok",
  ariaLabel,
  className = "",
}: {
  pct: number;
  tone?: "ok" | "warn" | "brass" | "idle";
  ariaLabel: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div
      className={`ds-meter ${tone !== "ok" ? `ds-meter--${tone}` : ""} ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
    >
      <span style={{ width: `${clamped}%` }} />
    </div>
  );
}

/* ── Controls ─────────────────────────────────────────────────────── */

export function Button({
  variant = "primary",
  size = "md",
  icon,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "text";
  size?: "sm" | "md";
  icon?: ReactNode;
}) {
  const cls = variant === "primary" ? "btn-primary" : variant === "ghost" ? "btn-ghost" : "btn-text";
  return (
    <button className={`${cls} ${size === "sm" ? "btn-sm" : ""} ${className}`} {...props}>
      {icon}
      {children}
    </button>
  );
}

export function Field({
  label,
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <label className="block">
      {label ? <span className="lbl">{label}</span> : null}
      <input className={`field ${className}`} aria-invalid={error ? true : undefined} {...props} />
      {error ? (
        <span className="ds-pill ds-pill--warn mt-2">
          <AlertTriangle size={16} aria-hidden />
          {error}
        </span>
      ) : null}
    </label>
  );
}

export function EmptyState({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="mb-4 flex justify-center">
        <IconTile size="lg" onTint>
          {icon ?? <Info size={26} />}
        </IconTile>
      </div>
      {children}
    </div>
  );
}

export function Toast({ children }: { children: ReactNode }) {
  return (
    <div className="toast" role="status">
      <CheckCircle2 size={22} aria-hidden className="shrink-0" />
      {children}
    </div>
  );
}

/** Page head: icon tile + title/sub + the one filled action. */
export function PageHead({
  icon,
  title,
  sub,
  action,
}: {
  kicker?: string;
  icon?: ReactNode;
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-4">
      {icon ? (
        <IconTile size="lg" tone="dark">
          {icon}
        </IconTile>
      ) : null}
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {sub ? <p className="page-sub">{sub}</p> : null}
      </div>
      {action ? <div className="ms-auto flex flex-wrap items-center gap-3">{action}</div> : null}
    </header>
  );
}

export function PanelHead({
  icon,
  iconTone,
  title,
  sub,
  action,
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  dark?: boolean;
}) {
  return <SectionHeader icon={icon} iconTone={iconTone} title={title} sub={sub} action={action} />;
}

/** Karat as a brass pill surface — «عيار ٢١». */
export function KaratStamp({ karat, digits }: { karat: number; digits?: DigitStyle; size?: number }) {
  return (
    <span className="stamp">
      <small>{m.common.karat}</small>
      <Count value={karat} digits={digits} />
    </span>
  );
}

/** Supporting figure on a tinted tile (kept API; now a StatTile). */
export function StatCell({
  label,
  children,
  note,
  tone,
  icon,
}: {
  label: string;
  children: ReactNode;
  note?: ReactNode;
  tone?: "gold" | "warn" | "green";
  icon?: ReactNode;
}) {
  return (
    <StatTile
      label={label}
      note={note}
      icon={icon}
      tone={tone === "gold" ? "brass" : tone === "warn" ? "warn" : tone === "green" ? "green" : "neutral"}
      valueTone={tone === "warn" ? "warn" : tone === "green" ? "green" : undefined}
    >
      {children}
    </StatTile>
  );
}

/** Geopulse health ring on a tinted disc, score + status beside it. */
export function HealthRing({
  score,
  label,
  note,
  status,
}: {
  score: number;
  label: string;
  note?: ReactNode;
  status?: StatusTone;
}) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const arc = c * 0.86; // open gap, like the reference
  const tone: StatusTone = status ?? (clamped >= 70 ? "ok" : "warn");
  const stroke = tone === "warn" ? "var(--color-warn)" : "var(--color-primary)";
  const endAngle = ((115 + (arc * clamped) / 100 / c * 360) * Math.PI) / 180;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className={`ds-ring-disc ${tone === "warn" ? "ds-ring-disc--warn" : ""}`}>
        <svg width="88" height="88" viewBox="0 0 84 84" role="img" aria-label={`${label} ${clamped}`} className="shrink-0">
          <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(17,17,17,.10)" strokeWidth="5"
            strokeDasharray={`${arc} ${c}`} transform="rotate(115 42 42)" strokeLinecap="round" />
          <circle cx="42" cy="42" r={r} fill="none" stroke={stroke} strokeWidth="5"
            strokeDasharray={`${(arc * clamped) / 100} ${c}`} transform="rotate(115 42 42)" strokeLinecap="round" />
          <circle cx={42 + r * Math.cos(endAngle)} cy={42 + r * Math.sin(endAngle)} r="4.5"
            fill="#fff" stroke={stroke} strokeWidth="3" />
        </svg>
      </div>
      <div className="min-w-0">
        <div dir="ltr" className="num flex items-baseline gap-1 text-end">
          <span className="text-[42px] font-bold leading-none"><Count value={clamped} /></span>
          <span className="text-[17px] font-medium text-ink3">/١٠٠</span>
        </div>
        <div className="mt-2">
          <StatusPill tone={tone}>{label}</StatusPill>
        </div>
        {note ? <div className="mt-2 text-[15px] text-ink3">{note}</div> : null}
      </div>
    </div>
  );
}

/** Sparkline geometry: smooth bezier, tinted area dissolving down. */
function SparkSvg({ points, label, tone }: { points: number[]; label: string; tone: "ok" | "warn" | "brass" }) {
  const w = 280, h = 88, pad = 4;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = Math.max(max - min, 1);
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const pts = points.map((v, i) => [pad + i * step, h - 8 - ((v - min) / span) * (h - 22)] as const);
  let d = pts.length ? `M ${pts[0][0]} ${pts[0][1]}` : "";
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  const color = tone === "warn" ? "var(--color-warn)" : tone === "brass" ? "var(--color-brass-bright)" : "var(--color-primary)";
  const gid = `spark-${label.length}-${points.length}-${Math.round(max)}-${tone}`;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={label} preserveAspectRatio="none" style={{ height: 88 }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {pts.length ? <path d={`${d} L ${w - pad} ${h} L ${pad} ${h} Z`} fill={`url(#${gid})`} /> : null}
      <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {last ? <circle cx={last[0]} cy={last[1]} r="4" fill="#fff" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" /> : null}
    </svg>
  );
}

/** Bare sparkline (kept API) — prefer SparkCard for a designed surface. */
export function Sparkline({
  points,
  label,
  note,
  tone = "ok",
}: {
  points: number[];
  label: string;
  note?: ReactNode;
  tone?: "ok" | "warn" | "brass";
}) {
  return (
    <div>
      <div className="ds-label !text-ink2">{label}</div>
      {note ? <div className="ds-note mt-0.5">{note}</div> : null}
      <div className="mt-3">
        <SparkSvg points={points} label={label} tone={tone} />
      </div>
    </div>
  );
}

/**
 * Pump card (Geopulse): tinted surface, icon tile + label, value at the
 * trailing edge, sparkline filling the body. One movement, one card.
 */
export function SparkCard({
  icon,
  iconTone,
  label,
  value,
  note,
  points,
  tone = "neutral",
  sparkTone = "ok",
  footer,
  className = "",
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  label: string;
  value?: ReactNode;
  note?: ReactNode;
  points: number[];
  tone?: Tone;
  sparkTone?: "ok" | "warn" | "brass";
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`${toneClass("ds-spark-card", tone)} ${className}`}>
      <div className="ds-spark-head">
        {icon ? (
          <IconTile size="sm" tone={iconTone} onTint={tone !== "card"}>
            {icon}
          </IconTile>
        ) : null}
        <span className="min-w-0">
          <span className="ds-label block">{label}</span>
          {note ? <span className="ds-note block">{note}</span> : null}
        </span>
        {value ? <span className="ds-spark-value">{value}</span> : null}
      </div>
      <div className="mt-4">
        <SparkSvg points={points} label={label} tone={sparkTone} />
      </div>
      {footer ? <div className="mt-4">{footer}</div> : null}
    </div>
  );
}

/** Signal bars: each row a card — leading tile, thick track, value. */
export function SignalBars({
  rows,
}: {
  rows: { label: ReactNode; pct: number; value: ReactNode; icon?: ReactNode; tone?: "ok" | "warn" | "brass" }[];
}) {
  return (
    <ul className="ds-signal-list">
      {rows.map((row, i) => (
        <li key={i} className={`ds-signal-row ${row.tone && row.tone !== "ok" ? `ds-signal-row--${row.tone}` : ""}`}>
          {row.icon ? (
            <IconTile size="sm" onTint>{row.icon}</IconTile>
          ) : (
            <span className="ds-pill ds-pill--brass">{row.label}</span>
          )}
          <span className="ds-signal-track" aria-hidden>
            <span className="ds-signal-fill" style={{ width: `${Math.max(2, Math.min(100, row.pct))}%` }} />
          </span>
          <span className="ds-signal-value">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Status row = RowCard with a status-dot tile (kept API). */
export function StatusRow({
  tone,
  children,
  value,
  href,
}: {
  tone: "ok" | "warn" | "idle";
  children: ReactNode;
  value?: ReactNode;
  href?: string;
}) {
  return (
    <li className="list-none">
      <RowCard
        status={tone}
        title={children}
        value={value}
        href={href}
        tone={tone === "warn" ? "warn" : tone === "ok" ? "green" : "neutral"}
      />
    </li>
  );
}

/** Module: designed surface + section header (icon tile + title). */
export function Module({
  icon,
  iconTone,
  title,
  sub,
  action,
  tone,
  footer,
  className = "",
  children,
}: {
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  title?: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  tone?: "tinted" | "dark";
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`module ${tone ? `module--${tone}` : ""} ${className}`}>
      {title ? <SectionHeader icon={icon} iconTone={iconTone} title={title} sub={sub} action={action} /> : null}
      {children}
      {footer ? <div className="mt-6">{footer}</div> : null}
    </section>
  );
}

/**
 * KPI slab (Geopulse): icon tile + label header row, big value anchored
 * at the bottom, note/status under it — on card or a tinted/dark slab.
 */
export function KpiSlab({
  label,
  icon,
  iconTone,
  note,
  status,
  tone,
  surface = "card",
  href,
  selected,
  children,
}: {
  label: ReactNode;
  icon?: ReactNode;
  iconTone?: Parameters<typeof IconTile>[0]["tone"];
  note?: ReactNode;
  status?: ReactNode;
  tone?: "warn" | "green";
  surface?: Tone;
  href?: string;
  selected?: boolean;
  children: ReactNode;
}) {
  const cls = `kpi ${surface !== "card" ? `kpi--${surface}` : ""} ${selected ? "is-selected" : ""}`;
  const body = (
    <>
      <span className="kpi-top">
        <span className="kpi-label">{label}</span>
        {icon ? (
          iconTone ? (
            <IconTile tone={iconTone}>{icon}</IconTile>
          ) : (
            <span className="kpi-icon" aria-hidden>{icon}</span>
          )
        ) : null}
      </span>
      <span>
        <span className={`kpi-value ${tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : ""}`}>
          {children}
        </span>
        {status ? <span className="mt-2 block">{status}</span> : null}
        {note ? <span className="kpi-note block">{note}</span> : null}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={cls} aria-current={selected ? "true" : undefined}>
      {body}
    </Link>
  ) : (
    <div className={cls} aria-current={selected ? "true" : undefined}>
      {body}
    </div>
  );
}

/* ── Ledger anatomy (v15, now on designed surfaces) ─────────────────
   Label above value above note; an exception is a structured surface —
   icon tile | label | value | action — never a red sentence. */

export function Figure({
  label,
  note,
  tone,
  size = "md",
  align = "start",
  icon,
  surface,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  tone?: "warn" | "green";
  size?: "md" | "lg";
  align?: "start" | "end";
  icon?: ReactNode;
  /** opt-in tinted tile; default keeps in-grid anatomy */
  surface?: Tone;
  children: ReactNode;
}) {
  if (surface)
    return (
      <StatTile
        label={label}
        note={note}
        icon={icon}
        tone={surface}
        valueTone={tone}
        className={align === "end" ? "text-end" : ""}
      >
        {children}
      </StatTile>
    );
  return (
    <div className={`min-w-0 ${align === "end" ? "text-end" : ""}`}>
      <div className="flex items-center gap-2">
        {icon ? (
          <IconTile size="sm" tone={tone === "warn" ? "ghost-warn" : tone === "green" ? "ghost-green" : "neutral"}>
            {icon}
          </IconTile>
        ) : null}
        <div className="ds-label">{label}</div>
      </div>
      <div
        className={`mt-1 font-bold leading-tight ${
          size === "lg" ? "text-[22px] min-[480px]:text-[26px] sm:text-[30px]" : "text-[18px]"
        } ${tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : "text-ink"}`}
      >
        {children}
      </div>
      {note ? <div className="ds-note mt-1">{note}</div> : null}
    </div>
  );
}

/** Status as a pill surface (kept API). */
export function StatusWord({ tone, children }: { tone: "ok" | "warn" | "idle"; children: ReactNode }) {
  return <StatusPill tone={tone}>{children}</StatusPill>;
}

/** Relative-size signal: one solid bar in a tinted track. */
export function SignalBar({
  pct,
  tone = "ok",
  ariaLabel,
  className = "",
}: {
  pct: number;
  tone?: "ok" | "warn" | "idle";
  ariaLabel: string;
  className?: string;
}) {
  return (
    <ProgressMeter
      pct={pct}
      tone={tone}
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}

/**
 * Exception surface: filled icon tile | label | value | action on a
 * tinted slab; `detail` (formula/breakdown) opens below on demand.
 */
export function ExceptionRow({
  label,
  value,
  action,
  detail,
  detailLabel,
  tone = "warn",
  icon,
  className = "",
}: {
  label: ReactNode;
  value?: ReactNode;
  action?: ReactNode;
  detail?: ReactNode;
  detailLabel?: ReactNode;
  tone?: "warn" | "green" | "brass";
  icon?: ReactNode;
  className?: string;
}) {
  const row = (
    <>
      <IconTile size="sm" tone={tone === "warn" ? "warn" : tone === "green" ? "green" : "brass"}>
        {icon ?? (tone === "warn" ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />)}
      </IconTile>
      <span
        className={`min-w-0 flex-1 basis-40 text-[15px] font-bold leading-snug ${
          tone === "warn" ? "text-warn" : tone === "green" ? "text-primary-dark" : "text-brass"
        }`}
      >
        {label}
      </span>
      {value ? (
        <span className="whitespace-nowrap text-end text-[18px] font-bold leading-tight text-ink">{value}</span>
      ) : null}
      {action ? <span className="flex shrink-0 flex-wrap items-center gap-2">{action}</span> : null}
    </>
  );
  const cls = `ds-exception ${tone !== "warn" ? `ds-exception--${tone}` : ""} ${className}`;
  if (!detail) return <div className={`${cls} ds-exception-row`}>{row}</div>;
  return (
    <details className={cls}>
      <summary className="ds-exception-row">
        {row}
        <span className="inline-flex shrink-0 items-center gap-1 text-[15px] font-semibold text-ink2">
          {detailLabel}
          <ChevronDown size={20} className="ds-chev shrink-0" aria-hidden />
        </span>
      </summary>
      <div className="ds-exception-detail">{detail}</div>
    </details>
  );
}

/** Formula disclosure as a designed row: info tile + label + chevron. */
export function FormulaDisclosure({ label, lines }: { label: ReactNode; lines: string[] }) {
  return (
    <details className="ds-disclosure">
      <summary>
        <IconTile size="sm" onTint>
          <Info size={20} />
        </IconTile>
        {label}
        <ChevronDown size={20} className="ds-chev" aria-hidden />
      </summary>
      <div className="ds-disclosure-body">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}
