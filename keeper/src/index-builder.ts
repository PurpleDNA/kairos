// Builds a narrative basket from CoinGecko category data.
// Rules: top-N by market cap, liquidity floor, capped market-cap weights.

export interface CoinRow {
  id: string;
  symbol: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
  // Onchain (DEX) rows only:
  name?: string;
  liquidity_usd?: number;
  pool_created_at?: string;
  coingecko_id?: string;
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
  /** Rank and weight by "market_cap", or by pool "liquidity" (what it costs to move the price). */
  weightBy: "market_cap" | "liquidity";
  minLiquidityUsd?: number; // pool depth floor (onchain rows)
  minPoolAgeDays?: number; // skips fresh launches and rugs (onchain rows)
  /** Pool liquidity above this share of market cap means the pool holds the supply: not a real market. */
  maxLiquidityToMcap?: number;
  /** 24h volume must be at least this share of liquidity: idle liquidity isn't price discovery. */
  minTurnover?: number;
}

export const DEFAULT_RULES: BasketRules = {
  maxMembers: 10,
  maxWeightBps: 3500,
  minVolumeUsd: 1_000_000,
  weightBy: "market_cap",
};

/**
 * Long-tail rules for DEX-priced baskets. Volume is thinner out here, so the
 * guard is pool depth instead: a member needs $250k of liquidity in its pool,
 * a pool at least 30 days old, and is weighted by that liquidity — a token
 * that is cheap to push around gets little say in the index. Because weight
 * follows liquidity, liquidity itself must be real: a pool holding most of the
 * supply, or one nobody trades against, is excluded.
 */
export const ONCHAIN_RULES: BasketRules = {
  maxMembers: 10,
  maxWeightBps: 3500,
  minVolumeUsd: 25_000,
  weightBy: "liquidity",
  minLiquidityUsd: 250_000,
  minPoolAgeDays: 30,
  maxLiquidityToMcap: 0.5,
  minTurnover: 0.01,
};

const DAY_MS = 86_400_000;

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

/** Onchain rows (they carry pool liquidity) get the long-tail rules by default. */
export const rulesFor = (rows: CoinRow[]) => (rows.some((r) => r.liquidity_usd != null) ? ONCHAIN_RULES : DEFAULT_RULES);

export function buildBasket(rows: CoinRow[], rules = rulesFor(rows), now = Date.now()): Constituent[] {
  const size = (r: CoinRow) => (rules.weightBy === "liquidity" ? (r.liquidity_usd ?? 0) : r.market_cap);
  const seen = new Set<string>();
  const eligible = rows
    .filter(
      (r) =>
        r.current_price > 0 &&
        size(r) > 0 &&
        r.total_volume >= rules.minVolumeUsd &&
        !STABLE_IDS.has(r.id) &&
        !(r.coingecko_id && STABLE_IDS.has(r.coingecko_id)) &&
        !BRIDGED.test(`${r.coingecko_id ?? ""} ${r.name ?? ""}`) &&
        (rules.minLiquidityUsd == null || (r.liquidity_usd ?? 0) >= rules.minLiquidityUsd) &&
        (rules.minPoolAgeDays == null ||
          (r.pool_created_at != null && now - Date.parse(r.pool_created_at) >= rules.minPoolAgeDays * DAY_MS)) &&
        (rules.maxLiquidityToMcap == null || (r.market_cap > 0 && (r.liquidity_usd ?? 0) <= rules.maxLiquidityToMcap * r.market_cap)) &&
        (rules.minTurnover == null || r.total_volume >= rules.minTurnover * (r.liquidity_usd ?? 0)),
    )
    .sort((a, b) => size(b) - size(a))
    // On-chain members are keyed by symbol, so two tokens can't share one.
    .filter((r) => {
      const k = r.symbol.toUpperCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, rules.maxMembers);
  const weights = cappedWeights(eligible.map(size), rules.maxWeightBps);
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

// Bridged/wrapped copies of other chains' assets show up in onchain categories.
const BRIDGED = /bridged|wrapped|wormhole|portal|allbridge/i;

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
