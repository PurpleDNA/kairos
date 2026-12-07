// Off-chain record of which CoinGecko ids back each market's on-chain basket.
// (On-chain we store symbols + weights + prices; CoinGecko ids live here.)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Constituent } from "./index-builder.ts";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "../state/baskets.json");

export interface BasketRecord {
  members: Constituent[];
  rebalancedAt: number; // unix ms
}

export function loadBaskets(): Record<string, BasketRecord> {
  return existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
}

export function saveBasket(slug: string, rec: BasketRecord) {
  const all = loadBaskets();
  all[slug] = rec;
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(all, null, 2));
}
