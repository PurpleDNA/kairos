// Landing "What's next": the roadmap item we're building after the hackathon.
// Three steps from "any CoinGecko category" to "a live market".

const STEPS = [
  {
    n: "i",
    title: "Pick a category.",
    body: "CoinGecko tracks 600+ categories. Choose any of them, from the obvious to the obscure.",
  },
  {
    n: "ii",
    title: "Preview and backtest.",
    body: "See the basket the rules would build: members, weights, liquidity cuts. Then replay the index over the past year from CoinGecko history before risking anything.",
  },
  {
    n: "iii",
    title: "List it.",
    body: "Create the market permissionlessly. Risk settings (leverage, breakers, funding cap) come from how volatile the backtest was, not from who asked.",
  },
];

export function FuturePlans() {
  return (
    <div className="grid gap-px overflow-hidden rounded-2xl border border-ink/10 bg-ink/10 md:grid-cols-3">
      {STEPS.map((s) => (
        <div key={s.n} className="flex flex-col gap-4 bg-paper p-7">
          <span className="font-display text-3xl italic text-pink">{s.n}.</span>
          <h3 className="text-xl font-medium tracking-[-0.02em]">{s.title}</h3>
          <p className="text-ink/60">{s.body}</p>
        </div>
      ))}
    </div>
  );
}
