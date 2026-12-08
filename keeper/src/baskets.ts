// Off-chain record of which CoinGecko ids back each market's on-chain basket.
// (On-chain we store symbols + weights + prices; CoinGecko ids live here.)
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Constituent } from "./index-builder.ts";

// Repo copy of the state. On a host, KEEPER_STATE_DIR points at a persistent
// volume, seeded from the repo copy on first boot. It must persist: after a
// rebalance, a stale basket list would push prices in the wrong member order.
const BUNDLED = join(dirname(fileURLToPath(import.meta.url)), "../state/baskets.json");
const FILE = process.env.KEEPER_STATE_DIR ? join(process.env.KEEPER_STATE_DIR, "baskets.json") : BUNDLED;
if (FILE !== BUNDLED && !existsSync(FILE) && existsSync(BUNDLED)) {
  mkdirSync(dirname(FILE), { recursive: true });
  copyFileSync(BUNDLED, FILE);
}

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
