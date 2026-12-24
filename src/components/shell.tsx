"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calculator,
  ClipboardCheck,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Monitor,
  PackageSearch,
  Printer,
  Scale,
  Search,
  Settings,
  Users,
  Warehouse,
  Wifi,
  WifiOff,
  X,
  Activity,
  ChevronUp,
} from "lucide-react";
import { messages } from "@/lib/i18n";
import { formatNumber, formatPricePerGram, type DigitStyle } from "@/lib/format";
import { flushQueue, queueLength } from "@/lib/offline";
import { createInvoiceAction, logoutAction } from "@/lib/infra/actions";
import { Num } from "./num";
import { VoiceButton } from "./voice";
import { IconTile } from "./designed";

const m = messages("ar");

export interface ShellProps {
  userName: string;
  role: "OWNER" | "SALES" | "CASHIER";
  shopName: string;
  digits: DigitStyle;
  board: {
    version: number;
    createdAt: string;
    lines: { karat: number; sellPiastersPerGram: number; buyPiastersPerGram: number }[];
  } | null;
  /** Today's daily closing, if the drawer was already closed. */
  closing?: { closedAt: string; byName: string } | null;
  children: React.ReactNode;
}

const NAV = [
  { href: "/", label: m.nav.dashboard, icon: LayoutDashboard, roles: ["OWNER"] },
  { href: "/pos", label: m.nav.pos, icon: Calculator, roles: ["OWNER", "SALES", "CASHIER"] },
  { href: "/inventory", label: m.nav.inventory, icon: PackageSearch, roles: ["OWNER", "SALES", "CASHIER"] },
  { href: "/customers", label: m.nav.customers, icon: Users, roles: ["OWNER", "SALES", "CASHIER"] },
  { href: "/workshops", label: m.nav.workshops, icon: Warehouse, roles: ["OWNER"] },
  { href: "/closing", label: m.nav.closing, icon: ClipboardCheck, roles: ["OWNER", "CASHIER"] },
] as const;


/** «منذ ٣٥ دقيقة / منذ ٤ ساعة / منذ يومين» — board freshness in plain Masri. */
function boardAgeLabel(ageMs: number, digits: DigitStyle): string {
  const mins = Math.max(0, Math.floor(ageMs / 60_000));
  if (mins < 60) return `${m.system.boardFresh} ${formatNumber(Math.max(mins, 1), { digits })} ${m.system.minute}`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${m.system.boardFresh} ${formatNumber(hours, { digits })} ${m.system.hour}`;
  return `${m.system.boardFresh} ${formatNumber(Math.floor(hours / 24), { digits })} ${m.system.dayUnit}`;
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd dir="ltr" className="sys-kbd">
      {children}
    </kbd>
  );
}

function ShortcutRow({ keys, label }: { keys: React.ReactNode; label: string }) {
  return (
    <div className="flex min-h-11 items-center gap-3 border-b border-line px-1 py-1.5 last:border-b-0">
      <span className="flex shrink-0 items-center gap-1">{keys}</span>
      <span className="text-[15px] font-medium text-ink2">{label}</span>
    </div>
  );
}

/**
 * v6 shell — Geopulse grammar: slim icon rail (inline-start = right in
 * RTL, one filled active icon), top filter bar (logo · karat price
 * filter · status · search/settings), porcelain stage. No dock, no
 * price ticker, no hero. One signal colour; brass identity only.
 */
export function Shell({ userName, role, shopName, digits, board, closing = null, children }: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [dock, setDock] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [paletteQuery, setPaletteQuery] = useState("");
  const [karat, setKarat] = useState(21);
  const paletteRef = useRef<HTMLInputElement>(null);
  const roleRef = useRef(role);
  roleRef.current = role;
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine);
      setQueued(queueLength());
      if (navigator.onLine && queueLength() > 0) {
        flushQueue(createInvoiceAction).then(() => setQueued(queueLength()));
      }
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("almizan-outbox", sync);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHelp(false);
        setPalette(true);
        return;
      }
      if (e.key === "Escape") {
        setPalette(false);
        setHelp(false);
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      // «؟» (Shift+/ on Arabic layouts too) opens the shortcuts sheet.
      if (!typing && !e.ctrlKey && !e.metaKey && (e.key === "?" || e.key === "؟")) {
        e.preventDefault();
        setPalette(false);
        setHelp((v) => !v);
        return;
      }
      // Alt+1..6 — jump to a screen by its rail position (role-filtered).
      const digit = /^Digit([1-9])$/.exec(e.code)?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null);
      if (e.altKey && !e.ctrlKey && !e.metaKey && digit) {
        const target = NAV.filter((n) => (n.roles as readonly string[]).includes(roleRef.current))[
          Number(digit) - 1
        ];
        if (target) {
          e.preventDefault();
          setPalette(false);
          setHelp(false);
          routerRef.current.push(target.href);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("almizan-outbox", sync);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (palette) paletteRef.current?.focus();
  }, [palette]);

  const pageTitle = pathname === "/" ? "حالة المحل" : pathname.startsWith("/pos") ? m.nav.pos : pathname.startsWith("/inventory") ? m.nav.inventory : pathname.startsWith("/customers") ? m.nav.customers : pathname.startsWith("/workshops") ? m.nav.workshops : pathname.startsWith("/closing") ? m.nav.closing : pathname.startsWith("/settings") ? "الإعدادات" : pathname.startsWith("/board") ? "شاشة الأسعار" : pathname.startsWith("/system") ? "النظام" : m.appName;
  const items = useMemo(() => NAV.filter((n) => (n.roles as readonly string[]).includes(role)), [role]);
  const line = board?.lines.find((l) => l.karat === karat) ?? null;
  const boardAgeMs = board ? now - new Date(board.createdAt).getTime() : Number.POSITIVE_INFINITY;
  const boardAgeH = boardAgeMs / 3_600_000;
  const stale = boardAgeH > 26;
  const paletteItems = items.filter((i) => paletteQuery.trim() === "" || i.label.includes(paletteQuery.trim()));
  const home = role === "OWNER" ? "/" : "/pos";
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="sys-shell">
      {/* ── سكة الأيقونات ── */}
      <nav className="rail no-print" aria-label={m.common.searchScreen}>
        <div className="rail-cluster">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} className={isActive(item.href) ? "active" : ""}>
              <Icon size={20} strokeWidth={1.9} aria-hidden /><span>{item.label}</span>
            </Link>
          );
        })}
        </div>
        <div className="rail-utils">
        <Link href="/board" title={m.nav.priceBoard} aria-label={m.nav.priceBoard} className={isActive("/board") ? "active" : ""}>
          <Monitor size={20} strokeWidth={1.9} aria-hidden /><span>{m.nav.priceBoard}</span>
        </Link>
        {role === "OWNER" ? (
          <Link href="/settings" title={m.nav.settings} aria-label={m.nav.settings} className={isActive("/settings") ? "active" : ""}>
            <Settings size={20} strokeWidth={1.9} aria-hidden /><span>{m.nav.settings}</span>
          </Link>
        ) : null}
        <form action={logoutAction} className="rail-hide-mobile">
          <button type="submit" title={m.nav.logout} aria-label={m.nav.logout}>
            <LogOut size={20} strokeWidth={1.9} aria-hidden /><span>{m.nav.logout}</span>
          </button>
        </form>
        </div>
      </nav>

      <div className="shell-main">
        {/* ── الشريط العلوي: شعار + فلاتر + بحث ── */}
        <header className="topbar no-print">
          <Link href={home} className="brand-mark" aria-label={m.appName}>
            <Scale size={21} strokeWidth={2.1} aria-hidden />
          </Link>
          <h1 className="topbar-title">{pageTitle}</h1>
          <span className="topbar-shop">{shopName}</span>

          <span className="filter ms-6">
            {m.common.karat}
            <select value={karat} onChange={(e) => setKarat(Number(e.target.value))} aria-label={m.common.karat}>
              {[24, 21, 18, 14].map((k) => (
                <option key={k} value={k}>
                  {formatNumber(k, { digits })}
                </option>
              ))}
            </select>
          </span>
          {line && !stale ? (
            <span className="filter"><span className="flex items-center gap-2">
              {m.common.sell}{" "}
              <Num className="font-bold text-ink">{formatPricePerGram(line.sellPiastersPerGram, { digits })}</Num>
              <span aria-hidden>·</span>
              {m.common.buy}{" "}
              <Num className="font-bold text-ink">{formatPricePerGram(line.buyPiastersPerGram, { digits })}</Num>
            </span></span>
          ) : (
            <span className="filter font-bold text-warn">{m.common.stalePrice}</span>
          )}
          {!online || queued > 0 ? (
            <span className="filter font-semibold text-warn">
              {!online ? m.common.offlineShort : null}
              {queued > 0 ? <><Num>{queued}</Num> {m.common.queued}</> : null}
            </span>
          ) : null}
          <span className="ms-auto flex items-center gap-1">
            
            <button type="button" onClick={() => setPalette(true)} aria-label={m.common.searchScreen} title={m.common.searchScreen} className="icon-btn">
              <Search size={24} aria-hidden />
            </button>
          </span>
        </header>

        <main className="sys-main">{children}</main>

      {/* لوحة أوامر */}
      {palette ? (
        <div className="no-print fixed inset-0 z-[70] grid place-items-start justify-center bg-black/45 px-3 pt-[12vh]" role="dialog" aria-label={m.common.searchScreen}>
          <div className="card w-full max-w-[520px] overflow-hidden !rounded-[6px]">
            <div className="flex items-center gap-2 border-b border-line px-5">
              <Search size={24} className="text-ink3" />
              <input
                ref={paletteRef}
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && paletteItems[0]) {
                    setPalette(false);
                    router.push(paletteItems[0].href);
                  }
                }}
                placeholder={m.common.goScreen}
                className="min-h-14 flex-1 bg-transparent text-[17px] outline-none"
              />
              <button type="button" aria-label={m.common.close} onClick={() => setPalette(false)} className="icon-btn" aria-hidden={false}>
                <X size={24} />
              </button>
            </div>
            <div className="grid p-2">
              {paletteItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => {
                      setPalette(false);
                      router.push(item.href);
                    }}
                    className="flex min-h-12 items-center gap-3 rounded-[6px] px-3 text-start text-[16px] font-medium hover:bg-surface2"
                  >
                    <Icon size={24} className="text-ink3" />
                    {item.label}
                  </button>
                );
              })}
              <p className="px-3 pb-2 pt-1 text-[15px] text-ink3">{m.common.orSay}</p>
            </div>
          </div>
        </div>
      ) : null}


      {/* ── دوك الحالة: نصف دائرة، ضغطة تفتح الأيقونات للفحص ── */}
      <div className={`radial-dock no-print ${dock ? "is-open" : ""}`} role="status" aria-label={m.system.statusBar}>
        {dock ? (
          <div className="dock-panel">
            <div className="dock-row"><span className="sys-avatar" aria-hidden>{userName.trim().charAt(0) || "؟"}</span>
              <span className="dock-main"><strong>{userName}</strong><small>{m.roles[role]} · {shopName}</small></span></div>
            <div className="dock-row">{online ? <Wifi size={19} aria-hidden /> : <WifiOff size={19} aria-hidden />}
              <span className="dock-main"><strong>{online ? m.system.connected : m.system.offlineNow}</strong>
              <small>{queued > 0 ? <><Num>{formatNumber(queued, { digits })}</Num> {m.system.queueWaiting}</> : m.system.queueEmpty}</small></span>
              <span className={`sys-dot ${online ? "sys-dot--ok" : "sys-dot--warn"}`} aria-hidden /></div>
            <Link href="/board" className="dock-row dock-row--link" onClick={() => setDock(false)}><Monitor size={19} aria-hidden />
              <span className="dock-main"><strong>{board ? <>{m.system.boardVersion} <Num>{formatNumber(board.version, { digits })}</Num></> : m.system.boardNone}</strong>
              <small className={stale ? "dock-warn" : undefined}>{board ? (stale ? m.common.stalePrice : boardAgeLabel(boardAgeMs, digits)) : ""}</small></span></Link>
            <Link href="/closing" className="dock-row dock-row--link" onClick={() => setDock(false)}><ClipboardCheck size={19} aria-hidden />
              <span className="dock-main"><strong>{closing ? m.system.shiftClosed : m.system.shiftOpen}</strong>
              {closing ? <small>{m.system.shiftClosedBy} {closing.byName}</small> : null}</span></Link>
            <div className="dock-row"><Scale size={19} aria-hidden />
              <span className="dock-main"><strong>{m.system.scale} · {m.system.printer}</strong><small>{m.system.notConnected}</small></span>
              <Printer size={19} aria-hidden /></div>
            <div className="dock-actions"><VoiceButton />
              <button type="button" className="dock-keys" onClick={() => { setDock(false); setHelp(true); }}
                aria-label={m.system.shortcuts} title={m.system.shortcuts}>
                <Keyboard size={17} aria-hidden /><Kbd>Ctrl K</Kbd><Kbd>?</Kbd>
              </button></div>
          </div>
        ) : null}
        <div className="dock-fan" aria-hidden={!dock}>
          {[Wifi, Monitor, ClipboardCheck, Scale, Printer].map((Icon, i) => (
            <span key={i} className="dock-orb" style={{ "--i": i } as React.CSSProperties}><Icon size={19} /></span>
          ))}
        </div>
        <button type="button" className="dock-core" onClick={() => setDock((v) => !v)}
          aria-expanded={dock} aria-label={m.system.statusBar} title={m.system.statusBar}>
          {dock ? <ChevronUp size={24} aria-hidden /> : <Activity size={24} aria-hidden />}
          {!online || stale || queued > 0 ? <span className="dock-alert" aria-hidden /> : null}
        </button>
      </div>

      {/* ── ورقة الاختصارات ── */}
      {help ? (
        <div
          className="no-print fixed inset-0 z-[70] grid place-items-start justify-center bg-black/45 px-3 pt-[8vh]"
          role="dialog"
          aria-modal="true"
          aria-label={m.system.shortcuts}
          onClick={() => setHelp(false)}
        >
          <div
            className="card max-h-[84vh] w-full max-w-[560px] overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center gap-3">
              <IconTile tone="ink" size="sm">
                <Keyboard size={22} aria-hidden />
              </IconTile>
              <h2 className="text-[19px] font-bold">{m.system.shortcuts}</h2>
              <button
                type="button"
                aria-label={m.common.close}
                onClick={() => setHelp(false)}
                className="icon-btn ms-auto"
              >
                <X size={22} />
              </button>
            </div>

            <h3 className="sys-help-head">{m.system.generalKeys}</h3>
            <ShortcutRow keys={<Kbd>Ctrl K</Kbd>} label={m.system.keyPalette} />
            <ShortcutRow keys={<Kbd>?</Kbd>} label={m.system.keyHelp} />
            <ShortcutRow keys={<Kbd>Esc</Kbd>} label={m.system.keyClose} />
            <ShortcutRow keys={<Kbd>Alt 1…6</Kbd>} label={m.system.keyNav} />

            <h3 className="sys-help-head">{m.system.navScreens}</h3>
            {items.map((item, i) => (
              <ShortcutRow
                key={item.href}
                keys={<Kbd>Alt {i + 1}</Kbd>}
                label={item.label}
              />
            ))}

            <h3 className="sys-help-head">{m.system.posKeys}</h3>
            <ShortcutRow keys={<Kbd>F2</Kbd>} label={m.system.keyPosSearch} />
            <ShortcutRow keys={<Kbd>Enter</Kbd>} label={m.system.keyPosScan} />
            <ShortcutRow keys={<Kbd>F8</Kbd>} label={m.system.keyPosTender} />
            <ShortcutRow keys={<Kbd>F9</Kbd>} label={m.system.keyPosSubmit} />
          </div>
        </div>
      ) : null}

      </div>
    </div>
  );
}
