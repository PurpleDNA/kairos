"use client";
// Horizontal segmented bar of constituents sized by weight. When the keeper
// rebalances, segments re-slice with a width transition: new members grow in
// from zero, dropped members shrink out. The index line stays continuous.
import { useEffect, useRef, useState } from "react";
import { fmtIndex, fmtPct, signClass } from "@/lib/format";
import type { MarketView } from "@/lib/kairos";

type Member = MarketView["members"][number] & { change24h?: number; name?: string };
type Slice = Member & { shown: number; leaving: boolean };

const DURATION = 900;
// Neutral shades so the strip reads as one object; pink stays reserved.
const SHADES = ["bg-mist/80", "bg-mist/60", "bg-mist/45", "bg-mist/32", "bg-mist/22"];

export function BasketStrip({
  members,
  indexBase,
  extra,
}: {
  members: Member[] | null;
  indexBase: number | null;
  extra?: Record<string, { change24h?: number; name?: string }>;
}) {
  const [slices, setSlices] = useState<Slice[]>([]);
  const [rebalancedAt, setRebalancedAt] = useState<number | null>(null);
  const sig = useRef<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // Timers live outside the effect: the 5s market poll re-runs it, and that
  // must not cancel an in-flight re-slice.
  const pending = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => pending.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!members) return;
    const next = [...members].sort((a, b) => b.weight - a.weight);
    const newSig = next.map((m) => `${m.symbol}:${m.weight.toFixed(4)}`).join("|");
    const first = sig.current === null;
    const changed = !first && sig.current !== newSig;
    sig.current = newSig;

    if (first) {
      setSlices(next.map((m) => ({ ...m, shown: m.weight, leaving: false })));
      return;
    }
    if (!changed) {
      // Prices moved, weights didn't: update in place.
      setSlices((cur) => cur.map((s) => ({ ...s, ...(next.find((m) => m.symbol === s.symbol) ?? {}) })));
      return;
    }

    // Rebalance. Phase 1: keep every symbol, entering ones at width 0.
    setSlices((cur) => {
      const merged: Slice[] = next.map((m) => {
        const old = cur.find((s) => s.symbol === m.symbol);
        return { ...m, shown: old ? old.shown : 0, leaving: false };
      });
      for (const s of cur) if (!next.some((m) => m.symbol === s.symbol)) merged.push({ ...s, leaving: true });
      return merged;
    });
    // Phase 2 (next frame): animate to target widths.
    const timers = pending.current;
    timers.forEach(clearTimeout);
    timers.length = 0;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        setSlices((cur) => cur.map((s) => ({ ...s, shown: s.leaving ? 0 : s.weight }))),
      ),
    );
    // Phase 3: drop the leavers.
    timers.push(setTimeout(() => setSlices((cur) => cur.filter((s) => !s.leaving)), DURATION + 50));
    setRebalancedAt(Date.now());
    timers.push(setTimeout(() => setRebalancedAt(null), 12_000));
  }, [members]);

  const active = slices.filter((s) => !s.leaving);
  const focus = hover ? slices.find((s) => s.symbol === hover) : null;

  return (
    <div className="px-4 py-4">
      <div className="mb-2.5 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-mist/45">
          Basket · <span className="num text-mist">{active.length || "—"}</span> tokens, one position
        </span>
        <span className="text-mist/45" aria-live="polite">
          {rebalancedAt ? (
            <span className="text-mist">
              Rebalanced — chain-linked at <span className="num">{fmtIndex(indexBase)}</span>, no jump.
            </span>
          ) : indexBase ? (
            <>Chain-link base <span className="num text-mist/70">{fmtIndex(indexBase)}</span></>
          ) : null}
        </span>
      </div>

      <div className="flex h-11 w-full gap-[2px] overflow-hidden rounded-lg" role="list" aria-label="Basket weights">
        {slices.length === 0 && <div className="h-full w-full animate-pulse rounded-lg bg-white/5" />}
        {slices.map((s, i) => (
          <div
            key={s.symbol}
            role="listitem"
            aria-label={`${s.symbol} ${(s.weight * 100).toFixed(1)}%`}
            onMouseEnter={() => setHover(s.symbol)}
            onMouseLeave={() => setHover(null)}
            className={`relative flex min-w-0 items-center overflow-hidden text-ink transition-[flex-grow,background-color,opacity] ease-[cubic-bezier(.65,0,.35,1)] ${
              hover === s.symbol ? "bg-blush" : SHADES[Math.min(i, SHADES.length - 1)]
            } ${s.leaving ? "opacity-40" : ""}`}
            style={{ flexGrow: s.shown, flexBasis: 0, transitionDuration: `${DURATION}ms` }}
          >
            {s.shown > 0.06 && (
              <span className="num truncate px-2 text-[11px] font-medium">
                {s.symbol} <span className="opacity-60">{(s.weight * 100).toFixed(0)}%</span>
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="mt-2 h-4 text-xs text-mist/55">
        {focus ? (
          <span className="num">
            {focus.symbol}
            {(extra?.[focus.symbol]?.name ?? focus.name) && (
              <span className="font-sans text-mist/40"> · {extra?.[focus.symbol]?.name ?? focus.name}</span>
            )}
            {" · "}weight {(focus.weight * 100).toFixed(2)}% · ${focus.price.toPrecision(4)} · vs base{" "}
            <span className={signClass(focus.price / focus.basePrice - 1)}>{fmtPct(focus.price / focus.basePrice - 1)}</span>
            {extra?.[focus.symbol]?.change24h != null && (
              <>
                {" · "}24h <span className={signClass(extra[focus.symbol].change24h)}>{fmtPct(extra[focus.symbol].change24h)}</span>
              </>
            )}
          </span>
        ) : (
          <span>Hover a slice for its weight and price.</span>
        )}
      </div>
    </div>
  );
}
