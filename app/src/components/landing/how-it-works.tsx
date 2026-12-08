"use client";
// Sticky scroll-stepper: four steps, one live visual each. On small screens
// the steps simply stack.
import { useEffect, useRef, useState } from "react";
import { fmtIndex } from "@/lib/format";
import { useNarrativeRows, type ApiMember } from "@/lib/use-markets";

const STEPS = [
  {
    tag: "CoinGecko categories",
    title: "A narrative is a basket.",
    body: "Each market tracks a CoinGecko category. We take the ten largest tokens, drop anything trading under $1M a day, and cap any single token at 35%.",
  },
  {
    tag: "On-chain index math",
    title: "The program does the maths.",
    body: "Every weight and base price lives in the market account. The Solana program computes the index itself — nobody hands it a number.",
  },
  {
    tag: "Chain-linked rebalancing",
    title: "The basket changes. The line doesn't jump.",
    body: "Once a day the basket is rebuilt. The new basket starts at the old level, so members re-slice and your PnL carries on untouched.",
  },
  {
    tag: "Peer-to-pool perps",
    title: "Someone always takes the other side.",
    body: "A shared USDC vault is the counterparty to every trade. Funding flows from the crowded side to the quiet one, so shorting is always open.",
  },
];

export function HowItWorks() {
  const { data } = useNarrativeRows();
  const ai = data?.rows.find((r) => r.slug === "ai-agents");
  const market = ai?.live ? ai.market : null;
  const members = market ? [...market.members].sort((a, b) => b.weight - a.weight) : [];

  const wrap = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [within, setWithin] = useState(0);

  useEffect(() => {
    const on = () => {
      const el = wrap.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = Math.min(Math.max(-r.top / Math.max(total, 1), 0), 0.9999);
      setActive(Math.floor(p * STEPS.length));
      setWithin((p * STEPS.length) % 1);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);

  const visuals = [
    <Categories key="c" members={members} />,
    <IndexMath key="i" members={members} base={market?.indexBase ?? null} index={market?.index ?? null} />,
    <Rebalance key="r" members={members} index={market?.index ?? null} />,
    <Pool key="p" />,
  ];

  return (
    <>
      {/* Desktop: pinned */}
      <div ref={wrap} className="relative hidden h-[400vh] md:block">
        <div className="sticky top-0 flex h-screen items-center">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-16 px-6">
            <div className="relative aspect-[5/4] w-full overflow-hidden rounded-2xl border border-paper/10 bg-paper/[0.03]">
              {visuals.map((v, k) => (
                <div
                  key={k}
                  className={`absolute inset-0 grid place-items-center p-8 transition-[opacity,transform] duration-500 ${
                    k === active ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0"
                  }`}
                >
                  {k === active && v}
                </div>
              ))}
            </div>
            <div>
              <div className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.16em] text-paper/45">
                <span>{STEPS[active].tag}</span>
                <span className="h-px flex-1 bg-paper/15" />
                <span className="num text-paper">0{active + 1} / 04</span>
              </div>
              <div className="relative mt-6 min-h-[16rem]">
                {STEPS.map((s, k) => (
                  <div
                    key={k}
                    className={`absolute inset-0 transition-[opacity,transform] duration-500 ${
                      k === active ? "" : k < active ? "-translate-y-4 opacity-0" : "translate-y-4 opacity-0"
                    }`}
                    aria-hidden={k !== active}
                  >
                    <h3 className="font-display text-5xl leading-[0.95] tracking-[-0.01em] lg:text-6xl">{s.title}</h3>
                    <p className="mt-5 max-w-md text-lg text-paper/65">{s.body}</p>
                  </div>
                ))}
              </div>
              <div className="mt-8 grid grid-cols-4 gap-2">
                {STEPS.map((_, k) => (
                  <span key={k} className="h-0.5 overflow-hidden rounded-full bg-paper/12">
                    <span
                      className="block h-full bg-pink"
                      style={{ width: k < active ? "100%" : k === active ? `${Math.max(within * 100, 4)}%` : "0%" }}
                    />
                  </span>
                ))}
              </div>
              <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-paper/35">Scroll to step through</p>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile: stacked */}
      <div className="mx-auto flex max-w-xl flex-col gap-16 px-6 py-20 md:hidden">
        {STEPS.map((s, k) => (
          <div key={k} className="reveal">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-paper/45">0{k + 1} / {s.tag}</p>
            <h3 className="mt-3 font-display text-4xl leading-[0.95]">{s.title}</h3>
            <p className="mt-3 text-paper/65">{s.body}</p>
            <div className="mt-6 grid aspect-[5/4] place-items-center overflow-hidden rounded-2xl border border-paper/10 bg-paper/[0.03] p-5">
              {visuals[k]}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ── Visuals ────────────────────────────────────────────────────────────────

const FALLBACK = ["VVV", "KITE", "FET", "VIRTUAL", "AI16Z", "AIXBT", "GOAT", "ARC", "SWARMS", "COOKIE"];

function Categories({ members }: { members: ApiMember[] }) {
  const syms = members.length ? members.map((m) => m.symbol) : FALLBACK;
  const rules = ["Top 10 by market cap", "≥ $1M daily volume", "No token above 35%"];
  return (
    <div className="w-full max-w-sm">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper/40">coingecko.com/categories/ai-agents</p>
      <div className="mt-4 space-y-2">
        {rules.map((r, k) => (
          <div key={r} className="pop-in flex items-center gap-3 text-sm" style={{ animationDelay: `${150 + k * 220}ms` }}>
            <span className="grid size-5 place-items-center rounded-full bg-long/15 text-[11px] text-long">✓</span>
            {r}
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-1.5">
        {syms.map((s, k) => (
          <span
            key={s}
            className="pop-in rounded-md border border-paper/15 px-2 py-1 font-mono text-[11px] text-paper/80"
            style={{ animationDelay: `${850 + k * 60}ms` }}
          >
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function IndexMath({ members, base, index }: { members: ApiMember[]; base: number | null; index: number | null }) {
  const rows = members.slice(0, 4);
  return (
    <div className="w-full max-w-md">
      <p className="text-center font-display text-3xl italic">
        index = base × Σ w<sub>i</sub> · p<sub>i</sub> / p<sub>0,i</sub>
      </p>
      <table className="num mt-6 w-full text-sm">
        <thead>
          <tr className="text-left font-mono text-[10px] uppercase tracking-[0.14em] text-paper/40">
            <th className="pb-2 font-normal">Token</th>
            <th className="pb-2 text-right font-normal">w</th>
            <th className="pb-2 text-right font-normal">p / p₀</th>
            <th className="pb-2 text-right font-normal">w · p/p₀</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, k) => (
            <tr key={m.symbol} className="pop-in border-t border-paper/8" style={{ animationDelay: `${k * 120}ms` }}>
              <td className="py-1.5">{m.symbol}</td>
              <td className="py-1.5 text-right text-paper/70">{(m.weight * 100).toFixed(1)}%</td>
              <td className="py-1.5 text-right text-paper/70">{(m.price / m.basePrice).toFixed(4)}</td>
              <td className="py-1.5 text-right">{((m.weight * m.price) / m.basePrice).toFixed(4)}</td>
            </tr>
          ))}
          <tr className="border-t border-paper/8 text-paper/40">
            <td className="py-1.5" colSpan={4}>+ {Math.max(members.length - 4, 0)} more</td>
          </tr>
        </tbody>
      </table>
      <div className="pop-in mt-4 flex items-baseline justify-between rounded-lg bg-paper/[0.05] px-4 py-3" style={{ animationDelay: "600ms" }}>
        <span className="num text-sm text-paper/60">{fmtIndex(base)} × Σ</span>
        <span className="num text-2xl">= {fmtIndex(index)}</span>
      </div>
    </div>
  );
}

function Rebalance({ members, index }: { members: ApiMember[]; index: number | null }) {
  const a = members.length ? members.map((m) => ({ s: m.symbol, w: m.weight })) : FALLBACK.map((s, k) => ({ s, w: (10 - k) / 55 }));
  // A plausible "next" basket: last member drops out, a newcomer enters, weights shift.
  const b = [
    ...a.slice(0, -1).map((m, k) => ({ s: m.s, w: m.w * (k % 2 ? 1.12 : 0.9) })),
    { s: "NEW", w: 0.07 },
  ];
  const [flip, setFlip] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setFlip((f) => !f), 2200);
    return () => clearInterval(t);
  }, []);
  const cur = flip ? b : a;
  const all = [...a, ...b.filter((x) => !a.some((y) => y.s === x.s))];
  return (
    <div className="w-full max-w-md">
      <svg viewBox="0 0 400 140" className="w-full">
        <path
          d="M0,90 C30,80 50,95 80,78 S130,60 160,70 S200,50 210,58 L210,58 C230,64 250,40 280,46 S330,30 360,38 S390,28 400,30"
          fill="none" stroke="currentColor" strokeWidth="2" className="text-paper" pathLength={1}
          style={{ strokeDasharray: 1, strokeDashoffset: 0 }}
        />
        <line x1="210" x2="210" y1="8" y2="132" stroke="#FF4FA3" strokeDasharray="3 4" />
        <circle cx="210" cy="58" r="4" fill="#FF4FA3" className={flip ? "ping-dot" : ""} />
        <text x="218" y="18" className="fill-paper/60 font-mono text-[10px] uppercase tracking-[0.14em]">rebalance</text>
      </svg>
      <div className="mt-4 flex h-10 gap-[2px] overflow-hidden rounded-md">
        {all.map((m, k) => {
          const w = cur.find((x) => x.s === m.s)?.w ?? 0;
          return (
            <div
              key={m.s}
              className={`flex items-center overflow-hidden text-ink transition-[flex-grow] duration-[900ms] ease-[cubic-bezier(.65,0,.35,1)] ${
                m.s === "NEW" ? "bg-pink" : ["bg-paper/85", "bg-paper/62", "bg-paper/45", "bg-paper/32", "bg-paper/22"][Math.min(k, 4)]
              }`}
              style={{ flexGrow: w, flexBasis: 0 }}
            >
              {w > 0.09 && <span className="num truncate px-1.5 text-[10px] font-medium">{m.s}</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex justify-between font-mono text-[11px] text-paper/55">
        <span>{flip ? "New basket" : "Old basket"}</span>
        <span className="num text-paper">index {fmtIndex(index ?? 1000)} → {fmtIndex(index ?? 1000)}</span>
      </div>
    </div>
  );
}

function Pool() {
  return (
    <div className="w-full max-w-md">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="rounded-xl border border-long/30 bg-long/10 px-4 py-5 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-long">Longs</p>
          <p className="num mt-1 text-xl">62%</p>
        </div>
        <div className="relative rounded-xl border border-paper/20 bg-paper/[0.06] px-5 py-7 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper/60">USDC vault</p>
          <p className="mt-1 text-sm text-paper/80">takes the other side</p>
        </div>
        <div className="rounded-xl border border-short/30 bg-short/10 px-4 py-5 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-short">Shorts</p>
          <p className="num mt-1 text-xl">38%</p>
        </div>
      </div>
      {/* Funding flows from the crowded side (longs) to the quiet one (shorts). */}
      <div className="relative mx-6 mt-6 h-8">
        <div className="absolute inset-x-0 top-1/2 h-px bg-paper/15" />
        {[0, 1, 2, 3].map((k) => (
          <span key={k} className="flow-dot absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-paper" style={{ animationDelay: `${k * 0.55}s` }} />
        ))}
      </div>
      <p className="mt-2 text-center text-sm text-paper/70">
        Longs are crowded, so <span className="text-long">longs</span> pay <span className="text-short">shorts</span> — up to 0.10%/hr.
      </p>
    </div>
  );
}
