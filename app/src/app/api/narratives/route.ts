// GET /api/narratives
// One row per market: on-chain state + 24h index change + CoinGecko's raw
// category market-cap change (to show why we don't use the raw number).
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { categoryCoins, categoriesList } from "@/lib/coingecko.server";
import { readProgram, marketPda, decodeMarket, type MarketView } from "@/lib/kairos";
import { NARRATIVES } from "@/lib/narratives";

export async function GET() {
  try {
    const program = readProgram();
    const pdas = NARRATIVES.map((n) => marketPda(n.slug));
    const raw = await program.account.market.fetchMultiple(pdas);
    const cats = await categoriesList().catch(() => []);

    const rows = await Promise.all(
      NARRATIVES.map(async (n, i) => {
        const acc = raw[i];
        if (!acc) return { ...n, live: false as const };
        const m: MarketView = decodeMarket(pdas[i] as PublicKey, acc);
        const coins = await categoryCoins(n.category).catch(() => []);

        // 24h index change, using the same weighted formula:
        // ratio = Σ w·p_now/p0  ÷  Σ w·p_24h/p0
        let now = 0;
        let then = 0;
        const members = m.members.map((mem) => {
          const c = coins.find((x) => x.symbol.toUpperCase() === mem.symbol);
          const chg = (c?.price_change_percentage_24h ?? 0) / 100;
          const pNow = c?.current_price ?? mem.price;
          now += mem.weight * (pNow / mem.basePrice);
          then += mem.weight * (pNow / (1 + chg) / mem.basePrice);
          return { ...mem, id: c?.id ?? null, name: c?.name ?? mem.symbol, image: c?.image ?? null, change24h: chg };
        });

        const cat = cats.find((c) => c.id === n.category);
        return {
          ...n,
          live: true as const,
          market: { ...m, members },
          change24h: then > 0 ? now / then - 1 : 0,
          rawCategory: cat
            ? { marketCap: cat.market_cap, change24h: (cat.market_cap_change_24h ?? 0) / 100 }
            : null,
        };
      }),
    );

    return NextResponse.json({ rows, ts: Date.now() }, {
      headers: { "cache-control": "s-maxage=30, stale-while-revalidate=60" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
