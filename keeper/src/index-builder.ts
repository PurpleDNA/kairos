// Builds a narrative basket from CoinGecko category data.
// Rules: top-N by market cap, liquidity floor, capped market-cap weights.

export interface CoinRow {
  id: string;
  symbol: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
}

export interface Constituent {
  id: string;
  symbol: string;
  weightBps: number;
  price: number;
}

export interface BasketRules {
  maxMembers: number; // ≤ 10 (on-chain limit)
  maxWeightBps: number; // per-member cap, e.g. 3500 = 35%
  minVolumeUsd: number; // 24h volume floor — keeps thin, manipulable tokens out
}

export const DEFAULT_RULES: BasketRules = {
  maxMembers: 10,
  maxWeightBps: 3500,
  minVolumeUsd: 1_000_000,
};

/**
 * Capped market-cap weighting. Any member above the cap is clipped and the
 * excess is redistributed pro-rata to the uncapped members, repeated until
 * stable. Result sums to exactly 10_000 bps.
 */
export function cappedWeights(caps: number[], maxBps: number): number[] {
  const n = caps.length;
  if (n === 0) return [];
  const cap = Math.max(maxBps / 10_000, 1 / n); // cap can't be below equal weight
  const w = new Array<number>(n).fill(0);
  const fixed = new Array<boolean>(n).fill(false);
  let remaining = 1;
  for (let iter = 0; iter < n; iter++) {
    const free = caps.reduce((s, c, i) => (fixed[i] ? s : s + c), 0);
    let clipped = false;
    for (let i = 0; i < n; i++) {
      if (fixed[i]) continue;
      w[i] = (caps[i] / free) * remaining;
      if (w[i] > cap) {
        w[i] = cap;
        fixed[i] = true;
        remaining -= cap;
        clipped = true;
      }
    }
    if (!clipped) break;
  }
  // Convert to integer bps that sum to exactly 10_000 (largest remainder).
  const raw = w.map((x) => x * 10_000);
  const bps = raw.map(Math.floor);
  let short = 10_000 - bps.reduce((a, b) => a + b, 0);
  const order = raw
    .map((x, i) => [x - Math.floor(x), i] as const)
    .sort((a, b) => b[0] - a[0]);
  for (let k = 0; short > 0; k = (k + 1) % n, short--) bps[order[k][1]]++;
  return bps;
}

export function buildBasket(rows: CoinRow[], rules = DEFAULT_RULES): Constituent[] {
  const eligible = rows
    .filter(
      (r) =>
        r.current_price > 0 &&
        r.market_cap > 0 &&
        r.total_volume >= rules.minVolumeUsd &&
        !STABLE_IDS.has(r.id),
    )
    .sort((a, b) => b.market_cap - a.market_cap)
    .slice(0, rules.maxMembers);
  const weights = cappedWeights(
    eligible.map((r) => r.market_cap),
    rules.maxWeightBps,
  );
  return eligible.map((r, i) => ({
    id: r.id,
    symbol: r.symbol.toUpperCase(),
    weightBps: weights[i],
    price: r.current_price,
  }));
}

/** Off-chain mirror of the on-chain formula, for previews and tests. */
export function indexLevel(
  indexBase: number,
  members: { weightBps: number; basePrice: number; price: number }[],
): number {
  return (
    indexBase *
    members.reduce((s, m) => s + (m.weightBps / 10_000) * (m.price / m.basePrice), 0)
  );
}

/** USD float → on-chain constituent price (u128, 18 decimals). */
export function toOnchainPrice(usd: number): bigint {
  return BigInt(Math.round(usd * 1e18));
}

// Stablecoins and wrapped majors sometimes get tagged into narrative categories.
const STABLE_IDS = new Set([
  "tether",
  "usd-coin",
  "dai",
  "ethena-usde",
  "first-digital-usd",
  "wrapped-bitcoin",
  "weth",
]);
