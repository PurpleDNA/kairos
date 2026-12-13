"use client";
import { useState } from "react";

const QA: { q: string; a: React.ReactNode }[] = [
  {
    q: "What is Kairos, in one sentence?",
    a: "A perpetuals exchange on Solana where each market is a whole crypto narrative — AI Agents, DePIN, memecoins — so you can go long or short on the story with one position instead of buying thirty tokens.",
  },
  {
    q: "What exactly am I trading?",
    a: "An index. Each narrative's index starts at 1,000 and tracks a weighted basket of that category's largest tokens. If the basket's prices rise 10%, the index rises 10%. You never hold the tokens themselves; you hold a USDC-settled position on the index.",
  },
  {
    q: "Who picks the tokens in a basket?",
    a: "Rules, not people. Each market maps to a CoinGecko category. The keeper takes its ten largest tokens by market cap, drops anything trading under $1M a day, removes stablecoins and wrapped majors, and caps any single token at 35% of the basket.",
  },
  {
    q: "What are the long-tail markets?",
    a: "Baskets of small Solana tokens that most venues won't touch, like Solana AI Agents and Solana Animals. They come from CoinGecko's onchain (DEX) categories and are priced straight from Solana pools. Because pool depth matters more than market cap out here, members need $250k of liquidity, a pool at least 30 days old and real trading against it, and are weighted by liquidity, so a token that is cheap to push around gets little say. They carry lower leverage (3×) and wider circuit breakers.",
  },
  {
    q: "Who opens new markets?",
    a: "Kairos does, and only Kairos. Creating a market is an admin-only instruction in the program, so nobody else can list a narrative. Each listing gets its own risk settings — wilder baskets like memecoins get lower max leverage and wider circuit breakers than calmer ones like real-world assets.",
  },
  {
    q: "What happens when the basket changes?",
    a: "Once a day the basket is rebuilt from fresh CoinGecko data. Rebalancing is chain-linked: the new basket starts at the old index level, so tokens can enter or leave without the price jumping and without touching anyone's PnL.",
  },
  {
    q: "Where do prices come from?",
    a: "A keeper pushes CoinGecko prices on-chain every ~20 seconds and the program computes the index itself. If prices go more than two minutes without an update, trading pauses. If a single update moves the index too far, a circuit breaker rejects it.",
  },
  {
    q: "Who's on the other side of my trade?",
    a: "A shared USDC liquidity vault (peer-to-pool). It takes the opposite side of every position, which is why you can always short, even when everyone else is long.",
  },
  {
    q: "How does funding work?",
    a: "Every hour, the more crowded side pays the quieter side. The rate scales with how lopsided open interest is, up to each market's cap (e.g. 0.10%/hr for AI Agents). The trade ticket says it in plain English, like “Shorts are paying longs 0.01%/hr.”",
  },
  {
    q: "When do I get liquidated?",
    a: "When your position's equity falls to the market's maintenance margin — 3% of size for AI Agents, for example. The ticket shows your liquidation price before you open. Anyone can liquidate an underwater position and earns a small bounty for doing it.",
  },
  {
    q: "What does it cost?",
    a: "A small fee on open and on close, set per market (0.10% of position size for AI Agents), plus funding while you hold. No other fees.",
  },
  {
    q: "Is this real money?",
    a: "Not yet. Kairos runs on Solana devnet. Grab free devnet SOL for fees from faucet.solana.com, then mint 10,000 test USDC in the app with one click.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-ink/10 border-y border-ink/10">
      {QA.map((item, k) => {
        const isOpen = open === k;
        return (
          <div key={k}>
            <button
              onClick={() => setOpen(isOpen ? null : k)}
              aria-expanded={isOpen}
              className="group flex w-full items-center gap-6 py-6 text-left"
            >
              <span className="num w-8 shrink-0 text-xs text-ink/35">{String(k + 1).padStart(2, "0")}</span>
              <span className="flex-1 text-lg font-medium tracking-[-0.02em] transition-transform duration-300 group-hover:translate-x-1 md:text-xl">
                {item.q}
              </span>
              <span
                className={`relative size-8 shrink-0 rounded-full border transition-colors duration-300 ${
                  isOpen ? "border-ink bg-ink" : "border-ink/15 group-hover:border-ink/40"
                }`}
                aria-hidden
              >
                <span className={`absolute top-1/2 left-1/2 h-px w-3 -translate-1/2 transition-colors ${isOpen ? "bg-paper" : "bg-ink"}`} />
                <span
                  className={`absolute top-1/2 left-1/2 h-3 w-px -translate-1/2 transition-[transform,background-color] duration-300 ${
                    isOpen ? "scale-y-0 bg-paper" : "bg-ink"
                  }`}
                />
              </span>
            </button>
            <div className={`grid transition-[grid-template-rows] duration-400 ease-[cubic-bezier(.3,.8,.3,1)] ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
              <div className="overflow-hidden">
                <p className={`max-w-2xl pb-7 pl-14 text-ink/65 transition-opacity duration-300 ${isOpen ? "opacity-100" : "opacity-0"}`}>
                  {item.a}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
