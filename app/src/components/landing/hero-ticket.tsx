"use client";
// Hero centerpiece: a real-data trade ticket that plays itself.
// PICK → SIDE → SIZE → OPEN → "You caught the moment." then the next narrative.
import { useEffect, useState } from "react";
import { Kai } from "@/components/kai";
import { Sparkline, downsample } from "@/components/sparkline";
import { fmtIndex, fmtPct, fmtUsd, signClass } from "@/lib/format";
import { NARRATIVES } from "@/lib/narratives";
import { useHistory, useNarrativeRows } from "@/lib/use-markets";

const STEPS = ["Pick", "Side", "Size", "Open"] as const;
const STEP_MS = [2000, 1300, 1500, 1100, 2400];
const SHADES = ["bg-mist/85", "bg-mist/60", "bg-mist/42", "bg-mist/28", "bg-mist/18"];

export function HeroTicket() {
  const { data } = useNarrativeRows();
  const [i, setI] = useState(0);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);

  const def = NARRATIVES[i % NARRATIVES.length];
  const row = data?.rows.find((r) => r.slug === def.slug);
  const live = row?.live ? row : null;
  const isLong = i % 2 === 0;
  const lev = Math.min(5, def.params.maxLeverage);
  const { data: hist } = useHistory(def.slug, 7);
  const spark = hist ? downsample(hist.points.map((p) => p.value), 64) : null;
  const members = live ? [...live.market.members].sort((a, b) => b.weight - a.weight) : [];

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => {
      if (step >= 4) {
        setStep(0);
        setI((k) => k + 1);
      } else setStep((s) => s + 1);
    }, STEP_MS[step]);
    return () => clearTimeout(t);
  }, [step, paused]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-white/8 bg-void text-mist shadow-[0_40px_80px_-40px_rgba(26,10,18,.55)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/8 px-5 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-mist/45">
        <span>Trade ticket</span>
        <span className="flex items-center gap-1.5">
          <span className={`size-1.5 rounded-full ${live ? "bg-long" : "bg-mist/30"}`} />
          {paused ? "Paused" : "Live · devnet"}
        </span>
      </div>

      <div key={def.slug} className="ticket-swap px-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className={`transition-opacity duration-500 ${step === 0 ? "opacity-100" : "opacity-90"}`}>
            <p className="text-xl font-semibold tracking-[-0.03em]">{def.name}</p>
            <p className="text-xs text-mist/45">{def.tagline}</p>
          </div>
          <span className={`num shrink-0 rounded-md px-2 py-1 text-xs ${live ? (live.change24h >= 0 ? "bg-long/12" : "bg-short/12") : "bg-white/5"} ${signClass(live?.change24h)}`}>
            {live ? fmtPct(live.change24h) : "—"}
          </span>
        </div>
        <p className="num mt-4 text-[44px] leading-none font-medium tracking-[-0.04em]">
          {live ? fmtIndex(live.market.index) : "—"}
        </p>
        <Sparkline
          values={spark}
          width={400}
          height={56}
          strokeWidth={1.75}
          className={`mt-3 w-full ${live ? (live.change24h >= 0 ? "text-long" : "text-short") : "text-mist/30"}`}
        />
        {/* Basket */}
        <div className="mt-3 flex h-6 gap-[2px] overflow-hidden rounded-md">
          {members.length === 0 && <div className="h-full w-full animate-pulse bg-white/5" />}
          {members.map((m, k) => (
            <div
              key={m.symbol}
              className={`grow-in flex items-center overflow-hidden text-ink ${SHADES[Math.min(k, SHADES.length - 1)]}`}
              style={{ flexGrow: m.weight, flexBasis: 0, animationDelay: `${k * 40}ms` }}
            >
              {m.weight > 0.12 && <span className="num truncate px-1.5 text-[10px] font-medium">{m.symbol}</span>}
            </div>
          ))}
        </div>
        <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-mist/40">
          {members.length || "—"} tokens · one position
        </p>
      </div>

      <div className="space-y-3 px-5 pt-4 pb-5">
        {/* Side */}
        <div className="relative grid grid-cols-2 rounded-lg bg-white/5 p-1 text-sm font-semibold">
          <span
            className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md transition-[transform,background-color,opacity] duration-500 ease-[cubic-bezier(.3,.9,.3,1.2)] ${
              step >= 1 ? "opacity-100" : "opacity-0"
            } ${isLong ? "translate-x-0 bg-long/15" : "translate-x-full bg-short/15"}`}
          />
          <span className={`relative py-1.5 text-center transition-colors ${step >= 1 && isLong ? "text-long" : "text-mist/45"}`}>Long</span>
          <span className={`relative py-1.5 text-center transition-colors ${step >= 1 && !isLong ? "text-short" : "text-mist/45"}`}>Short</span>
        </div>
        {/* Size */}
        <div className={`num flex items-center justify-between rounded-lg border px-3 py-2 text-sm transition-colors duration-500 ${
          step >= 2 ? "border-white/15 text-mist" : "border-white/6 text-mist/40"}`}>
          <span>{fmtUsd(100, 0)}</span>
          <span className="text-mist/40">×</span>
          <span>{lev}×</span>
          <span className="text-mist/40">=</span>
          <span className={step >= 2 ? "text-mist" : ""}>{fmtUsd(100 * lev, 0)}</span>
        </div>
        {/* Action */}
        <div
          className={`flex h-11 items-center justify-center rounded-lg bg-pink text-sm font-semibold text-ink transition-[transform,filter] duration-200 ${
            step === 3 ? "scale-[0.97] brightness-110" : ""
          }`}
        >
          {isLong ? "Ride" : "Fade"} {def.name}
        </div>
      </div>

      {/* Stepper */}
      <div className="relative grid grid-cols-4 border-t border-white/8 font-mono text-[10px] uppercase tracking-[0.14em]">
        <span
          className="absolute top-0 left-0 h-px w-1/4 bg-pink transition-transform duration-500 ease-out"
          style={{ transform: `translateX(${Math.min(step, 3) * 100}%)` }}
        />
        {STEPS.map((s, k) => (
          <button
            key={s}
            onClick={() => setStep(k)}
            className={`py-3 transition-colors ${k === Math.min(step, 3) ? "text-mist" : "text-mist/35 hover:text-mist/70"}`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Success */}
      <div
        className={`absolute inset-x-0 bottom-0 flex items-center gap-3 border-t border-white/8 bg-void px-5 py-4 transition-[transform,opacity] duration-500 ease-[cubic-bezier(.2,.9,.3,1.25)] ${
          step === 4 ? "translate-y-0 opacity-100" : "translate-y-full opacity-0"
        }`}
        aria-hidden={step !== 4}
      >
        <Kai mood="hyped" size={40} decorative className={step === 4 ? "kai-pop" : ""} />
        <div>
          <p className="text-sm font-semibold">You caught the moment.</p>
          <p className="num text-xs text-mist/50">
            {isLong ? "LONG" : "SHORT"} {def.slug.toUpperCase()} · {lev}× · {fmtUsd(100 * lev, 0)}
          </p>
        </div>
      </div>
    </div>
  );
}
