// GET /api/history/:slug?days=30
// Replays the on-chain index formula over CoinGecko price history:
//   index(t) = index_base × Σ wᵢ · pᵢ(t) / p0ᵢ
// using the market's current on-chain basket (weights + base prices).
import { NextResponse } from "next/server";
import { categoryCoins, marketChart } from "@/lib/coingecko.server";
import { readProgram, marketPda, decodeMarket } from "@/lib/kairos";
import { NARRATIVES } from "@/lib/narratives";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const days = Math.min(Math.max(Number(new URL(req.url).searchParams.get("days") ?? 30), 1), 365);
  const def = NARRATIVES.find((n) => n.slug === slug);
  if (!def) return NextResponse.json({ error: "unknown market" }, { status: 404 });

  try {
    const program = readProgram();
    const pda = marketPda(slug);
    const market = decodeMarket(pda, await program.account.market.fetch(pda));

    // Map on-chain symbols → CoinGecko ids via the category listing.
    const coins = await categoryCoins(def.category);
    const ids = market.members.map(
      (m) => coins.find((c) => c.symbol.toUpperCase() === m.symbol)?.id,
    );

    const charts = await Promise.all(
      ids.map((id) => (id ? marketChart(id, days).then((c) => c.prices) : Promise.resolve([]))),
    );

    // Time grid: the longest series. Forward-fill each member onto it.
    const grid = charts.reduce((a, b) => (b.length > a.length ? b : a), [] as [number, number][]).map(([t]) => t);
    const filled = charts.map((series) => {
      let j = 0;
      let last = series[0]?.[1];
      return grid.map((t) => {
        while (j < series.length && series[j][0] <= t) last = series[j++][1];
        return last;
      });
    });

    const points = grid.map((t, k) => {
      let acc = 0;
      let wsum = 0;
      market.members.forEach((m, i) => {
        const p = filled[i][k];
        if (p && m.basePrice > 0) {
          acc += m.weight * (p / m.basePrice);
          wsum += m.weight;
        }
      });
      // Renormalise if a member had no data at this point.
      return { time: Math.floor(t / 1000), value: wsum > 0 ? (market.indexBase * acc) / wsum : null };
    }).filter((p) => p.value !== null);

    return NextResponse.json(
      {
        slug,
        days,
        current: market.index,
        members: market.members.map((m, i) => ({
          ...m,
          id: ids[i] ?? null,
          image: coins.find((c) => c.id === ids[i])?.image ?? null,
        })),
        points,
      },
      { headers: { "cache-control": "s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
