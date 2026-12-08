"use client";
// "30 tokens, can't short" → "1 narrative, 1 position". The chips collapse
// into a single position pill; flips by itself while on screen, or by hand.
import { useEffect, useRef, useState } from "react";

const TOKENS = [
  "VIRTUAL", "AI16Z", "FET", "TAO", "AIXBT", "GRIFFAIN", "ZEREBRO", "GOAT", "ARC", "SWARMS",
  "ALCH", "COOKIE", "TAI", "PIPPIN", "ACT", "LUNA", "VVAIFU", "AVA", "SPORE", "FAI",
  "SEKOIA", "ANON", "HEY", "VADER", "GAME", "BULLY", "MAX", "SNAI", "NEUR", "OLAS",
];

export function BeforeAfter() {
  const [after, setAfter] = useState(false);
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!auto || !visible) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setAfter((a) => !a), after ? 3400 : 2600);
    return () => clearTimeout(t);
  }, [after, auto, visible]);

  const pick = (v: boolean) => {
    setAuto(false);
    setAfter(v);
  };

  return (
    <div ref={ref} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center">
      <div>
        <div className="inline-grid grid-cols-2 rounded-lg border border-ink/10 p-1 font-mono text-[11px] uppercase tracking-[0.14em]">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              onClick={() => pick(v)}
              className={`rounded-md px-4 py-2 transition-colors ${after === v ? "bg-ink text-paper" : "text-ink/50 hover:text-ink"}`}
            >
              {v ? "With Kairos" : "Today"}
            </button>
          ))}
        </div>
        <div className="relative mt-8 h-[7.5rem] overflow-hidden">
          <p className={`absolute inset-0 text-3xl font-semibold tracking-[-0.03em] transition-[transform,opacity] duration-500 md:text-4xl ${after ? "-translate-y-6 opacity-0" : ""}`}>
            30 tokens.<br /><span className="text-ink/40">Can&rsquo;t short a single one.</span>
          </p>
          <p className={`absolute inset-0 text-3xl font-semibold tracking-[-0.03em] transition-[transform,opacity] duration-500 md:text-4xl ${after ? "" : "translate-y-6 opacity-0"}`}>
            1 narrative.<br /><span className="text-ink/40">1 position, either direction.</span>
          </p>
        </div>
        <p className="mt-4 max-w-md text-ink/60">
          {after
            ? "One basket of the category's top tokens, weighted and capped, settled in USDC. Long it or short it, up to 10×."
            : "Thirty swaps, thirty slippage bills, thirty wallets to watch. And if you think the hype is over, there's nowhere to go."}
        </p>
      </div>

      <div className="relative grid min-h-[300px] place-items-center rounded-2xl border border-ink/10 bg-paper p-6">
        <span className="absolute top-4 left-5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">
          {after ? "Your position" : "Your watchlist"}
        </span>
        <div className="flex max-w-lg flex-wrap justify-center gap-1.5">
          {TOKENS.map((t, i) => {
            // Each chip flies toward the centre with its own little spin.
            const dx = ((i % 10) - 4.5) * -14;
            const dy = (Math.floor(i / 10) - 1) * -22;
            const r = ((i * 37) % 21) - 10;
            return (
              <span
                key={t}
                style={{
                  transform: after ? `translate(${dx}px, ${dy}px) rotate(${r}deg) scale(.4)` : "none",
                  opacity: after ? 0 : 1,
                  transitionDelay: `${after ? i * 12 : (29 - i) * 10}ms`,
                }}
                className="rounded-md border border-ink/12 bg-paper px-2 py-1 font-mono text-[11px] text-ink/55 transition-[transform,opacity] duration-500 ease-[cubic-bezier(.6,0,.3,1)]"
              >
                {t}
              </span>
            );
          })}
        </div>
        <div
          className={`absolute flex items-center gap-2 rounded-xl bg-ink px-4 py-3 font-mono text-sm text-mist shadow-[0_20px_40px_-20px_rgba(26,10,18,.6)] transition-[transform,opacity] duration-500 ease-[cubic-bezier(.2,.9,.3,1.3)] ${
            after ? "scale-100 opacity-100 delay-300" : "scale-75 opacity-0"
          }`}
        >
          AI-AGENTS · 5×
          <span className="rounded-full bg-long/15 px-2.5 py-1 text-long">LONG</span>
          <span className="text-mist/35">/</span>
          <span className="rounded-full bg-short/15 px-2.5 py-1 text-short">SHORT</span>
        </div>
      </div>
    </div>
  );
}
