# v26 — clipping / voids fix (no redesign, no logic change)

Scope: only the verified v25 defects + same-class sweep, 9 pages + login at
1440×900 and 1366×768. Borderless v25 language, Arabic-Indic numerals, RTL
preserved. Note: a v27 layer (merged topbar, row-card tables) landed in the
tree mid-round from the parent session; v26 fixes were kept compatible with
it and the final screenshots include both.

## Defect → fix → proof (qa/v26-final/, 23 shots, read by eye)

1. Workshops balance row 2 clipped mid-row, red ١٬٣٥٠ cut; supplier name
   wrapped 3 lines; movements last row clipped; rail label «الورش والموردين»
   wider than black tile.
   → Fixed-layout tables with colgroups (name 23%), one-line name with
   ellipsis + `title`, sublines wrap at 12.5px, balance flex 1.7, rail
   column 126px / tile 106px / label 12px, movements scroller fade+snap+
   visible thin scrollbar. Both balance rows whole at both sizes, name one
   line, label inside tile. Proof: workshops-1440x900, workshops-1366x768.
2. Dashboard bottom modules clipped by viewport, inventory عيار ١٨ cut
   mid-row, radial dock over module content.
   → Dock lane reserved (`main` bottom padding 86/78px), topbar/head/KPI/
   module rhythm tightened, short-screen (≤840px height) compression so
   centre numbers + formula and both bottom modules fit whole above dock.
   Proof: dashboard-1440x900, dashboard-1366x768, dock-open-*.
3. POS empty invoice = dead white void; «ادفع واطبع» washed-out; pieces
   last row clipped; discount input cut at panel edge.
   → Designed empty state (icon tile + existing words, centred), breakdown
   always anchored (due row ٠ when empty), disabled primary = designed
   quiet state (solid tone, readable label, no opacity wash), actions wrap
   inside panel, pieces scroller fade+snap+scrollbar, compact breakdown
   rows so selected line stays visible beside breakdown.
   Proof: pos-1440x900, pos-1366x768, pos-ticket-1440 (pay enabled=true,
   no sale submitted in QA).
4. Same class sweep:
   - Inventory: sticky total row was clipped under dock → whole above dock
     lane, scroll-padding for footer. inventory-*.
   - Customers: ledger/custody rows sliced at panel edge → fade+snap+
     scrollbar. customers-*.
   - Closing: «عكس» action column cut horizontally → table cell padding
     tightened, button whole; disabled «خلصت العدّ» readable. closing-*.
   - Settings: «ضيف مستخدم» wrapped/split, sessions row sliced, form
     scrollers silent → summary title nowrap, fade/scrollbar affordance on
     users/sessions/form scrollers. settings-*.
   - System: next heading sliced at panel edge → fade+scrollbar (no snap,
     snap was pulling first heading under the edge). system-*.
   - Board/login: no clipping found; unchanged. board-*, login-*.
   - All pages: no document scroll overflow at either size (script check
     sy/sw false ×18).

## Verification
- `npm test`: 85/85 passed (11 files).
- `npm run build`: passed (TypeScript + static generation).
- Screenshots: `qa/shots-v26.mjs` → `qa/v26-final/` (23 PNGs). QA did not
  submit a sale/closing; POS ticket proof is selection only.

## Honest gaps
- Inventory: the row above the sticky total is still partly behind that
  total until scrolled (scrollbar + snap present; total itself whole).
- POS pieces table header/body column mismatch predates v26 (6 headers,
  4 body cells — karat/net columns absent in body); left untouched per
  no-logic/no-redesign scope, flagging for parent.
- Workshops at 1366×768 is tight: both balance rows whole, but wastage
  sublines wrap to 2–3 short lines.
- Mobile widths were out of this round's scope (only 1440/1366 verified).
- Seed data changed during QA (earlier sale), so counts differ from v25
  shots; layout conclusions unaffected.
