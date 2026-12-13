// Minimal CoinGecko client. Key comes from env — never hard-code or log it.
import type { CoinRow } from "./index-builder.ts";

const plan = (process.env.COINGECKO_PLAN ?? "demo").toLowerCase();
const key = process.env.COINGECKO_API_KEY ?? "";
const BASE =
  plan === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const HEADER = plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

async function get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: key ? { [HEADER]: key, accept: "application/json" } : {} });
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
      continue;
    }
    throw new Error(`CoinGecko ${res.status} on ${path}`);
  }
}

/**
 * Candidate rows for a narrative's basket. A plain category id reads CoinGecko's
 * coin categories (ranked by market cap). An `onchain:<network>:<cat>[+<cat>…]`
 * id reads CoinGecko's onchain (DEX) categories instead: the long tail that
 * trades on Solana pools, priced and weighted by its pools.
 */
export function categoryCoins(category: string, perPage = 30): Promise<CoinRow[]> {
  const onchain = parseOnchainCategory(category);
  if (onchain) return onchainCategoryRows(onchain.network, onchain.categories);
  return get<CoinRow[]>("/coins/markets", {
    vs_currency: "usd",
    category,
    order: "market_cap_desc",
    per_page: perPage,
    page: 1,
  });
}

/**
 * Current USD prices for basket member ids. CoinGecko coin ids go through
 * /simple/price; onchain members (`<network>:<token address>`) go through the
 * onchain token-price endpoint, i.e. the DEX price.
 */
export async function prices(ids: string[]): Promise<Record<string, number>> {
  const coinIds = ids.filter((id) => !isOnchainId(id));
  const out: Record<string, number> = {};
  if (coinIds.length) {
    const res = await get<Record<string, { usd: number }>>("/simple/price", {
      ids: coinIds.join(","),
      vs_currencies: "usd",
      precision: "full",
    });
    for (const [id, v] of Object.entries(res)) out[id] = v.usd;
  }
  const byNetwork = new Map<string, string[]>();
  for (const id of ids.filter(isOnchainId)) {
    const [network, address] = splitOnchainId(id);
    byNetwork.set(network, [...(byNetwork.get(network) ?? []), address]);
  }
  for (const [network, addrs] of byNetwork) {
    for (let i = 0; i < addrs.length; i += ONCHAIN_PRICE_BATCH) {
      const chunk = addrs.slice(i, i + ONCHAIN_PRICE_BATCH);
      const res = await get<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(
        `/onchain/simple/networks/${network}/token_price/${chunk.join(",")}`,
      );
      for (const [addr, px] of Object.entries(res.data.attributes.token_prices)) {
        const v = Number(px);
        if (px != null && Number.isFinite(v) && v > 0) out[`${network}:${addr}`] = v;
      }
    }
  }
  return out;
}

// ── Onchain (DEX) categories ──

const ONCHAIN_PRICE_BATCH = 30;
/** Pages of each onchain category to scan (20 pools/page, sorted by 24h volume). */
const ONCHAIN_PAGES = 5;

export const isOnchainId = (id: string) => id.includes(":");
const splitOnchainId = (id: string) => {
  const k = id.indexOf(":");
  return [id.slice(0, k), id.slice(k + 1)] as const;
};

export function parseOnchainCategory(category: string) {
  const m = category.match(/^onchain:([a-z0-9-]+):(.+)$/);
  return m ? { network: m[1], categories: m[2].split("+") } : null;
}

interface OnchainPool {
  attributes: {
    address: string;
    base_token_price_usd: string | null;
    reserve_in_usd: string | null;
    h24_volume_usd: string | null;
    market_cap_usd: string | null;
    fdv_usd: string | null;
    pool_created_at: string | null;
  };
  relationships: {
    base_token: { data: { id: string } };
    network: { data: { id: string } };
  };
}
interface OnchainToken {
  id: string;
  attributes: { address: string; symbol: string; name: string; coingecko_coin_id: string | null };
}

/**
 * Every pool on `network` in the given onchain categories, one row per base
 * token (its deepest pool). Rows carry liquidity and pool age so the basket
 * builder can apply the long-tail rules.
 */
export async function onchainCategoryRows(network: string, categories: string[]): Promise<CoinRow[]> {
  const best = new Map<string, CoinRow>();
  for (const cat of categories) {
    for (let page = 1; page <= ONCHAIN_PAGES; page++) {
      const res = await get<{ data: OnchainPool[]; included?: OnchainToken[] }>(
        `/onchain/categories/${cat}/pools`,
        { page, sort: "h24_volume_usd_desc", include: "base_token,network" },
      );
      const tokens = new Map((res.included ?? []).map((t) => [t.id, t.attributes]));
      for (const p of res.data) {
        if (p.relationships.network.data.id !== network) continue;
        const t = tokens.get(p.relationships.base_token.data.id);
        if (!t) continue;
        const a = p.attributes;
        const liquidity = Number(a.reserve_in_usd ?? 0);
        const row: CoinRow = {
          id: `${network}:${t.address}`,
          symbol: t.symbol.replace(/^\$/, ""),
          current_price: Number(a.base_token_price_usd ?? 0),
          market_cap: Number(a.market_cap_usd ?? 0) || Number(a.fdv_usd ?? 0),
          total_volume: Number(a.h24_volume_usd ?? 0),
          liquidity_usd: liquidity,
          pool_created_at: a.pool_created_at ?? undefined,
          coingecko_id: t.coingecko_coin_id ?? undefined,
          name: t.name,
        };
        const prev = best.get(row.id);
        // Keep the deepest pool's numbers, but count volume across all its pools.
        if (!prev) best.set(row.id, row);
        else if (liquidity > (prev.liquidity_usd ?? 0)) best.set(row.id, { ...row, total_volume: row.total_volume + prev.total_volume });
        else prev.total_volume += row.total_volume;
      }
      if (res.data.length < 20) break;
    }
  }
  return [...best.values()];
}

/** Daily price history, used for backtests and risk parameters. */
export function marketChart(id: string, days: number | "max") {
  return get<{ prices: [number, number][]; total_volumes: [number, number][] }>(
    `/coins/${id}/market_chart`,
    { vs_currency: "usd", days, interval: "daily" },
  );
}

/** Raw category stats — shown next to our index to illustrate the jump problem. */
export function categories() {
  return get<
    { id: string; name: string; market_cap: number; market_cap_change_24h: number }[]
  >("/coins/categories");
}
