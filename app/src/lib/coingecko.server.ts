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

export const categoryCoins = (category: string) =>
  cg<CgCoin[]>("/coins/markets", {
    vs_currency: "usd", category, order: "market_cap_desc", per_page: 50, page: 1,
    price_change_percentage: "24h,7d,30d",
  });

export const marketChart = (id: string, days: number) =>
  cg<{ prices: [number, number][] }>(`/coins/${id}/market_chart`, { vs_currency: "usd", days }, 600);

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
