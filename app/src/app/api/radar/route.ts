// GET /api/radar
// Narrative Radar: per-market momentum (24h/7d/30d), breadth, 24h move
// attribution and turnover, computed over each market's on-chain basket; plus
// the biggest movers across every CoinGecko category, listed or not.
import { NextResponse } from "next/server";
import { categoryCoins, categoriesList } from "@/lib/coingecko.server";
import { readProgram, marketPda, decodeMarket } from "@/lib/kairos";
import { NARRATIVES } from "@/lib/narratives";
import { radarStats, type RadarMemberInput } from "@/lib/radar";

/** Categories below this market cap are too thin for the movers list to mean anything. */
const MIN_CATEGORY_CAP = 50_000_000;
const MOVERS = 8;
/** Categories that aren't narratives: pegged assets, wrappers, chain/VC/launchpad groupings. */
const NOT_A_NARRATIVE =
  /stablecoin|bridged|wrapped|tokenized|backed|ETF|ETP|ecosystem|portfolio|launchpad|holdings|binance|coinbase|alpha|exchange-based|index|FTX|made in|world liberty|presale|airdrop|fan token|seed|alleged/i;

const pct = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : x / 100);

export async function GET() {
  try {
    const program = readProgram();
    const pdas = NARRATIVES.map((n) => marketPda(n.slug));
    const [raw, cats] = await Promise.all([
      program.account.market.fetchMultiple(pdas),
      categoriesList().catch(() => []),
    ]);

    const rows = await Promise.all(
      NARRATIVES.map(async (n, i) => {
        const acc = raw[i];
        if (!acc) return null;
        const m = decodeMarket(pdas[i], acc);
        const coins = await categoryCoins(n.category).catch(() => []);
        const members: (RadarMemberInput & { name: string; image: string | null })[] = m.members.map((mem) => {
          const c = coins.find((x) => x.symbol.toUpperCase() === mem.symbol);
          return {
            symbol: mem.symbol,
            name: c?.name ?? mem.symbol,
            image: c?.image ?? null,
            weight: mem.weight,
            basePrice: mem.basePrice,
            price: c?.current_price ?? mem.price,
            change: {
              "24h": pct(c?.price_change_percentage_24h_in_currency ?? c?.price_change_percentage_24h),
              "7d": pct(c?.price_change_percentage_7d_in_currency),
              "30d": pct(c?.price_change_percentage_30d_in_currency),
            },
            volume24h: c?.total_volume ?? null,
            marketCap: c?.market_cap ?? null,
          };
        });
        return {
          slug: n.slug,
          name: n.name,
          category: n.category,
          index: m.index,
          fundingRateHourly: m.fundingRateHourly,
          oiLong: m.oiLong,
          oiShort: m.oiShort,
          members: members.map(({ symbol, name, image, weight, change }) => ({ symbol, name, image, weight, change })),
          ...radarStats(members),
        };
      }),
    );

    const listed = new Map(NARRATIVES.map((n) => [n.category, n.slug]));
    const sized = cats
      .filter(
        (c) =>
          (c.market_cap ?? 0) >= MIN_CATEGORY_CAP &&
          c.market_cap_change_24h != null &&
          (listed.has(c.id) || !NOT_A_NARRATIVE.test(c.name)),
      )
      .map((c) => ({
        id: c.id,
        name: c.name,
        marketCap: c.market_cap as number,
        change24h: (c.market_cap_change_24h as number) / 100,
        volume24h: c.volume_24h ?? null,
        slug: listed.get(c.id) ?? null,
      }))
      .sort((a, b) => b.change24h - a.change24h);

    return NextResponse.json(
      {
        rows: rows.filter((r) => r !== null),
        categories: {
          total: cats.length,
          considered: sized.length,
          minCap: MIN_CATEGORY_CAP,
          gainers: sized.slice(0, MOVERS),
          losers: sized.slice(-MOVERS).reverse(),
        },
        ts: Date.now(),
      },
      { headers: { "cache-control": "s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
