"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { messages } from "@/lib/i18n";
import { stocktakeAction } from "@/lib/infra/actions";
import type { DigitStyle } from "@/lib/format";
import { Count, Weight } from "@/components/num";

const m = messages("ar");

/** Blind stocktake: expected/missing stay hidden until the count is closed
 *  (anti-anchoring, 08) — only what was actually counted is shown.
 *  Panel: title + counted line, scan row, counted/missing as plain divided
 *  rows scrolling inside, finish action pinned visible at the bottom. */
export function StocktakeClient({
  pieces,
  digits,
}: {
  pieces: { tag: string; name: string; netMg: number }[];
  digits: DigitStyle;
}) {
  const [input, setInput] = useState("");
  const [counted, setCounted] = useState<string[]>([]);
  const [result, setResult] = useState<{ missingTags: string[]; counted: number; expected: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const countedMg = pieces.filter((p) => counted.includes(p.tag)).reduce((s, p) => s + p.netMg, 0);

  function add() {
    const tag = input.trim();
    if (!tag) return;
    if (pieces.some((p) => p.tag === tag) && !counted.includes(tag)) setCounted((c) => [...c, tag]);
    setInput("");
  }

  async function finish() {
    setBusy(true);
    try {
      setResult(await stocktakeAction(counted));
    } finally {
      setBusy(false);
    }
  }

  /** سطر قطعة سادة: الاسم والكود، والوزن على الطرف. */
  function pieceRow(tag: string, missing = false) {
    const piece = pieces.find((p) => p.tag === tag);
    return (
      <li key={tag} className="flex items-center gap-3 py-2">
        <span className="min-w-0 flex-1">
          {piece ? (
            <span
              className={`block truncate font-semibold leading-snug ${missing ? "text-warn" : ""}`}
              title={piece.name}
            >
              {piece.name}
            </span>
          ) : null}
          <span className="mt-0.5 block text-[14px] text-ink3">
            <bdi className="break-all">{tag}</bdi>
          </span>
        </span>
        {piece ? (
          <span className="shrink-0 whitespace-nowrap font-bold">
            <Weight mg={piece.netMg} digits={digits} />
          </span>
        ) : null}
      </li>
    );
  }

  return (
    <section className="module flex min-h-0 shrink flex-col !p-5">
      <div className="flex shrink-0 items-baseline justify-between gap-3">
        <h2 className="text-[18px] font-bold leading-snug">{m.inventory.stocktake}</h2>
        <span className="text-[14px] text-ink3">{m.inventory.blindNote}</span>
      </div>

      <div className="mt-3 flex shrink-0 items-center gap-2">
        <label htmlFor="stocktake-tag" className="sr-only">
          {m.inventory.tag}
        </label>
        <input
          id="stocktake-tag"
          className="field min-w-0 flex-1 !min-h-12"
          placeholder={m.inventory.tag}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button type="button" className="btn-primary shrink-0 !min-h-12 !px-5" onClick={add}>
          {m.common.add}
        </button>
      </div>

      {/* أعمى: اللي اتعدّ بس هو اللي يبان — مفيش مفروض ولا ناقص قبل القفل */}
      <p className="mt-3 shrink-0 text-[15px] text-ink2">
        {m.inventory.countedSoFar}:{" "}
        {counted.length > 0 ? (
          <span className="font-bold text-ink">
            <Count value={counted.length} digits={digits} /> {m.common.pieces} ·{" "}
            <Weight mg={countedMg} digits={digits} />
          </span>
        ) : (
          <span className="text-ink3">—</span>
        )}
      </p>

      <div className="min-h-0 overflow-y-auto">
        {counted.length > 0 ? (
          <details className="group mt-1">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-ink2 [&::-webkit-details-marker]:hidden">
              <span className="flex-1">
                {m.inventory.counted} · <Count value={counted.length} digits={digits} />
              </span>
              <ChevronDown size={18} className="text-ink3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="divide-y divide-line">{counted.map((tag) => pieceRow(tag))}</ul>
          </details>
        ) : null}

        {result ? (
          <div className="mt-2" role="status">
            {result.missingTags.length ? (
              <>
                <p className="text-[16px] font-bold text-warn">
                  {m.inventory.missing}: <Count value={result.missingTags.length} digits={digits} />{" "}
                  {m.common.pieces}
                </p>
                <ul className="divide-y divide-line">{result.missingTags.map((tag) => pieceRow(tag, true))}</ul>
              </>
            ) : (
              <p className="text-[16px] font-bold text-primary-dark">{m.common.allGood}</p>
            )}
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-ink2">
              <span>
                {m.inventory.counted}:{" "}
                <span className="font-bold text-ink">
                  <Count value={result.counted} digits={digits} /> {m.common.pieces}
                </span>
              </span>
              <span>
                {m.inventory.expected}:{" "}
                <span className="font-bold text-ink">
                  <Count value={result.expected} digits={digits} /> {m.common.pieces}
                </span>
              </span>
            </p>
          </div>
        ) : null}
      </div>

      <button
        type="button"
        className="btn-primary mt-3 w-full shrink-0 !min-h-12 whitespace-normal px-4 text-center leading-snug"
        disabled={busy}
        onClick={finish}
      >
        {m.inventory.finishStocktake}
      </button>
    </section>
  );
}
