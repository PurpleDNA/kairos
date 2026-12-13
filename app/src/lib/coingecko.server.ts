// Server-only CoinGecko client. The API key never reaches the browser.
import "server-only";

const plan = (process.env.COINGECKO_PLAN ?? "demo").toLowerCase();
const BASE = plan === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const HEADER = plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

export async function cg<T>(path: string, params: Record<string, string | number> = {}, revalidate = 60): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const key = process.env.COINGECKO_API_KEY;
  const res = await fetch(url, {
    headers: key ? { [HEADER]: key, accept: "application/json" } : {},
    next: { revalidate },
  });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

export interface CgCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
  price_change_percentage_24h: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  price_change_percentage_30d_in_currency?: number | null;
}

const MARKETS_PARAMS = { vs_currency: "usd", price_change_percentage: "24h,7d,30d" } as const;

/**
 * Coins for a narrative. Plain ids read CoinGecko coin categories; `onchain:`
 * ids (long-tail markets) read CoinGecko's onchain DEX categories, same as the keeper.
 */
export const categoryCoins = (category: string): Promise<CgCoin[]> => {
  const m = category.match(/^onchain:([a-z0-9-]+):(.+)$/);
  if (m) return onchainCoins(m[1], m[2].split("+"));
  return cg<CgCoin[]>("/coins/markets", { ...MARKETS_PARAMS, category, order: "market_cap_desc", per_page: 50, page: 1 });
};

/** Price history. Onchain ids (`<network>:<address>`) use the DEX token OHLCV instead. */
export const marketChart = async (id: string, days: number): Promise<{ prices: [number, number][] }> => {
  const k = id.indexOf(":");
  if (k < 0) return cg(`/coins/${id}/market_chart`, { vs_currency: "usd", days }, 600);
  const [network, address] = [id.slice(0, k), id.slice(k + 1)];
  const hourly = days <= 7;
  const res = await cg<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
    `/onchain/networks/${network}/tokens/${address}/ohlcv/${hourly ? "hour" : "day"}`,
    { limit: Math.min(hourly ? days * 24 : days, 1000), currency: "usd" },
    600,
  );
  const prices = res.data.attributes.ohlcv_list.map(([t, , , , c]) => [t * 1000, c] as [number, number]);
  return { prices: prices.sort((a, b) => a[0] - b[0]) };
};

interface OnchainPage {
  data: {
    attributes: {
      base_token_price_usd: string | null;
      reserve_in_usd: string | null;
      h24_volume_usd: string | null;
      market_cap_usd: string | null;
      fdv_usd: string | null;
      price_change_percentage: { h24?: string | null };
    };
    relationships: { base_token: { data: { id: string } }; network: { data: { id: string } } };
  }[];
  included?: { id: string; attributes: { address: string; symbol: string; name: string; image_url: string | null; coingecko_coin_id: string | null } }[];
}

const ONCHAIN_PAGES = 5;

/**
 * One row per token in the onchain categories (its deepest pool), deepest first,
 * with the onchain symbol so it matches the symbols the keeper wrote on-chain.
 * Tokens CoinGecko also tracks as coins get their coin id, image and 7d/30d change.
 */
async function onchainCoins(network: string, categories: string[]): Promise<CgCoin[]> {
  const best = new Map<string, CgCoin & { liquidity: number }>();
  for (const cat of categories) {
    for (let page = 1; page <= ONCHAIN_PAGES; page++) {
      const res = await cg<OnchainPage>(
        `/onchain/categories/${cat}/pools`,
        { page, sort: "h24_volume_usd_desc", include: "base_token,network" },
        600,
      );
      const tokens = new Map((res.included ?? []).map((t) => [t.id, t.attributes]));
      for (const p of res.data) {
        if (p.relationships.network.data.id !== network) continue;
        const t = tokens.get(p.relationships.base_token.data.id);
        if (!t) continue;
        const a = p.attributes;
        const liquidity = Number(a.reserve_in_usd ?? 0);
        const prev = best.get(t.address);
        if (prev && prev.liquidity >= liquidity) continue;
        const chg = a.price_change_percentage.h24 == null ? null : Number(a.price_change_percentage.h24);
        best.set(t.address, {
          id: t.coingecko_coin_id ?? `${network}:${t.address}`,
          symbol: t.symbol.replace(/^\$/, ""),
          name: t.name,
          image: t.image_url && t.image_url !== "missing.png" ? t.image_url : "",
          current_price: Number(a.base_token_price_usd ?? 0),
          market_cap: Number(a.market_cap_usd ?? 0) || Number(a.fdv_usd ?? 0),
          total_volume: Number(a.h24_volume_usd ?? 0),
          price_change_percentage_24h: chg,
          price_change_percentage_24h_in_currency: chg,
          liquidity,
        });
      }
      if (res.data.length < 20) break;
    }
  }
  const rows = [...best.values()].sort((a, b) => b.liquidity - a.liquidity);

  // Enrich the ones CoinGecko tracks as coins (image, 7d/30d change).
  const ids = rows.filter((r) => !r.id.includes(":")).map((r) => r.id).slice(0, 250);
  const coins = ids.length
    ? await cg<CgCoin[]>("/coins/markets", { ...MARKETS_PARAMS, ids: ids.join(","), per_page: 250, page: 1 }).catch(() => [])
    : [];
  const byId = new Map(coins.map((c) => [c.id, c]));
  return rows.map((row) => {
    const r: CgCoin = { ...row };
    delete (r as Partial<typeof row>).liquidity;
    const c = byId.get(r.id);
    return c ? { ...c, symbol: r.symbol, name: r.name || c.name, current_price: r.current_price || c.current_price } : r;
  });
}

export interface CgCategory {
  id: string;
  name: string;
  market_cap: number | null;
  market_cap_change_24h: number | null;
  volume_24h?: number | null;
  top_3_coins?: string[];
}

export const categoriesList = () =>
  cg<CgCategory[]>(
    "/coins/categories", {}, 300,
  );
