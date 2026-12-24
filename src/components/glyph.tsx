// Drawn jewellery glyphs — the shop's own iconography, not stock icons.
// Thin brass line work, one consistent stroke, geometric like a hallmark
// punch. Categories match Piece.category in the schema.
const S = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function CategoryGlyph({ category, size = 44 }: { category: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 64 64",
    className: "text-ink3",
    "aria-hidden": true,
  };
  switch (category) {
    case "BANGLE": // غويشة — stacked bangles
      return (
        <svg {...common}>
          <ellipse cx="32" cy="26" rx="19" ry="13" {...S} />
          <ellipse cx="32" cy="36" rx="19" ry="13" {...S} opacity="0.65" />
          <ellipse cx="32" cy="46" rx="19" ry="13" {...S} opacity="0.35" />
        </svg>
      );
    case "RING": // خاتم — band + stone
      return (
        <svg {...common}>
          <path d="M24 22 L32 12 L40 22 L32 30 Z" {...S} />
          <path d="M24 22 H40 M32 12 V30" {...S} opacity="0.55" />
          <circle cx="32" cy="42" r="14" {...S} />
        </svg>
      );
    case "CHAIN": // سلسلة — linked ovals + pendant
      return (
        <svg {...common}>
          <path d="M14 12 C14 34 22 44 32 44 C42 44 50 34 50 12" {...S} strokeDasharray="1 6" strokeWidth={3.4} />
          <circle cx="32" cy="50" r="6" {...S} />
          <circle cx="32" cy="50" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case "EARRING": // حلقان — pair of drops
      return (
        <svg {...common}>
          <path d="M22 12 a5 5 0 1 1 5 5" {...S} />
          <path d="M22 22 L16 40 a6.5 6.5 0 1 0 12 0 Z" {...S} />
          <path d="M42 12 a5 5 0 1 1 5 5" {...S} opacity="0.6" />
          <path d="M42 22 L36 40 a6.5 6.5 0 1 0 12 0 Z" {...S} opacity="0.6" />
        </svg>
      );
    case "BRACELET": // أسورة — cuff with clasp
      return (
        <svg {...common}>
          <path d="M16 22 a18 18 0 1 0 32 0" {...S} />
          <path d="M16 22 a18 18 0 1 0 32 0" {...S} opacity="0.4" transform="translate(0 7)" />
          <rect x="27" y="8" width="10" height="8" rx="2" {...S} />
        </svg>
      );
    case "SET": // شبكة — necklace + earrings + ring
      return (
        <svg {...common}>
          <path d="M12 10 C12 30 20 40 32 40 C44 40 52 30 52 10" {...S} />
          <path d="M32 40 l-5 8 h10 Z" {...S} />
          <circle cx="14" cy="52" r="4.5" {...S} opacity="0.7" />
          <circle cx="50" cy="52" r="4.5" {...S} opacity="0.7" />
        </svg>
      );
    case "COIN": // جنيه دهب — struck coin
      return (
        <svg {...common}>
          <circle cx="32" cy="32" r="20" {...S} />
          <circle cx="32" cy="32" r="15" {...S} opacity="0.5" strokeDasharray="2 4" />
          <path d="M32 22 v20 M26 28 h12 M26 36 h12" {...S} />
        </svg>
      );
    case "BAR": // سبيكة — ingot trapezoid
      return (
        <svg {...common}>
          <path d="M18 24 h28 l6 20 H12 Z" {...S} />
          <path d="M18 24 l4 20 M46 24 l-4 20" {...S} opacity="0.45" />
          <path d="M26 34 h12" {...S} />
        </svg>
      );
    default: // أخرى — gem
      return (
        <svg {...common}>
          <path d="M18 20 h28 l-6 26 H24 Z" {...S} />
          <path d="M18 20 l14 12 14-12 M32 32 v14" {...S} opacity="0.55" />
        </svg>
      );
  }
}

/** The الميزان mark: a balance beam with two pans, drawn not icon-fonted. */
export function ScaleMark({ size = 30, className = "text-brass" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={className}>
      <path d="M32 8 v40 M20 56 h24" {...S} strokeWidth={3} />
      <path d="M10 16 h44" {...S} strokeWidth={3} />
      <circle cx="32" cy="12" r="3.4" fill="currentColor" stroke="none" />
      <path d="M10 16 L4 32 M10 16 L16 32" {...S} strokeWidth={2.2} />
      <path d="M3 32 a7 5 0 0 0 14 0 Z" {...S} strokeWidth={2.2} />
      <path d="M54 16 L48 32 M54 16 L60 32" {...S} strokeWidth={2.2} />
      <path d="M47 32 a7 5 0 0 0 14 0 Z" {...S} strokeWidth={2.2} />
    </svg>
  );
}
