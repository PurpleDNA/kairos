// Narrative Radar analytics. Pure functions over a market's on-chain basket
// (weights + base prices) and CoinGecko per-coin changes, so the numbers use
// the same weighted formula the program uses for the index:
//   index ∝ Σ wᵢ · pᵢ / p0ᵢ

export type Horizon = "24h" | "7d" | "30d";
export const HORIZONS: Horizon[] = ["24h", "7d", "30d"];

export interface RadarMemberInput {
  symbol: string;
  weight: number; // fraction, sums to ~1
  basePrice: number; // p0
  price: number; // current price
  /** Fractional change per horizon (0.05 = +5%); null when CoinGecko has none. */
  change: Record<Horizon, number | null>;
  volume24h: number | null;
  marketCap: number | null;
}

export interface Contribution {
  symbol: string;
  /** Share of the index move this member produced, in index fraction (0.012 = +1.2 pts of %). */
  pts: number;
}

export interface RadarStats {
  change: Record<Horizon, number | null>;
  /** Members up over 24h / members with data. */
  breadth: { up: number; total: number };
  breadth7d: { up: number; total: number };
  /** 24h attribution, largest |pts| first. */
  contributions: Contribution[];
  /** Share of total absolute 24h attribution taken by the top member (0..1). */
  driverShare: number | null;
  /** Σ 24h volume / Σ market cap of members. */
  turnover: number | null;
  volume24h: number | null;
}

/** Index change over a horizon and each member's contribution to it. */
export function indexMove(members: RadarMemberInput[], h: Horizon) {
  let now = 0;
  let then = 0;
  const parts: { symbol: string; now: number; then: number }[] = [];
  for (const m of members) {
    const chg = m.change[h];
    if (chg == null || m.basePrice <= 0 || chg <= -1) continue;
    const a = (m.weight * m.price) / m.basePrice;
    const b = a / (1 + chg);
    now += a;
    then += b;
    parts.push({ symbol: m.symbol, now: a, then: b });
  }
  if (then <= 0) return null;
  return {
    change: now / then - 1,
    contributions: parts.map((p) => ({ symbol: p.symbol, pts: (p.now - p.then) / then })),
  };
}

export function radarStats(members: RadarMemberInput[]): RadarStats {
  const change = Object.fromEntries(HORIZONS.map((h) => [h, indexMove(members, h)?.change ?? null])) as Record<
    Horizon,
    number | null
  >;
  const move24 = indexMove(members, "24h");
  const contributions = (move24?.contributions ?? []).sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
  const absTotal = contributions.reduce((s, c) => s + Math.abs(c.pts), 0);

  const breadthOf = (h: Horizon) => {
    const withData = members.filter((m) => m.change[h] != null);
    return { up: withData.filter((m) => (m.change[h] as number) > 0).length, total: withData.length };
  };

  let vol = 0;
  let cap = 0;
  let any = false;
  for (const m of members) {
    if (m.volume24h != null && m.marketCap != null && m.marketCap > 0) {
      vol += m.volume24h;
      cap += m.marketCap;
      any = true;
    }
  }

  return {
    change,
    breadth: breadthOf("24h"),
    breadth7d: breadthOf("7d"),
    contributions,
    driverShare: absTotal > 0 ? Math.abs(contributions[0].pts) / absTotal : null,
    turnover: any && cap > 0 ? vol / cap : null,
    volume24h: any ? vol : null,
  };
}

/**
 * Rotation quadrant from short- vs medium-term momentum (RRG-style):
 * 7d sets the trend, 24h the direction it's turning.
 */
export type Quadrant = "leading" | "cooling" | "lagging" | "turning";
export function quadrant(c24: number, c7: number): Quadrant {
  if (c7 >= 0) return c24 >= 0 ? "leading" : "cooling";
  return c24 >= 0 ? "turning" : "lagging";
}

export const QUADRANT_LABEL: Record<Quadrant, string> = {
  leading: "Leading",
  cooling: "Cooling off",
  lagging: "Lagging",
  turning: "Turning up",
};
