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

/** Top coins in a CoinGecko category, by market cap. */
export function categoryCoins(category: string, perPage = 30) {
  return get<CoinRow[]>("/coins/markets", {
    vs_currency: "usd",
    category,
    order: "market_cap_desc",
    per_page: perPage,
    page: 1,
  });
}

/** Current USD prices for specific coin ids (one call for many coins). */
export async function prices(ids: string[]): Promise<Record<string, number>> {
  const res = await get<Record<string, { usd: number }>>("/simple/price", {
    ids: ids.join(","),
    vs_currencies: "usd",
    precision: "full",
  });
  return Object.fromEntries(Object.entries(res).map(([id, v]) => [id, v.usd]));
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
