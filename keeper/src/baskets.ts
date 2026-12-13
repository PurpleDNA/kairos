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
// Markets created after first boot: adopt their bundled basket, never touch existing ones.
if (FILE !== BUNDLED && existsSync(FILE) && existsSync(BUNDLED)) {
  const live = JSON.parse(readFileSync(FILE, "utf8"));
  const bundled = JSON.parse(readFileSync(BUNDLED, "utf8"));
  const added = Object.keys(bundled).filter((slug) => !(slug in live));
  if (added.length) {
    for (const slug of added) live[slug] = bundled[slug];
    writeFileSync(FILE, JSON.stringify(live, null, 2));
    console.log(`adopted bundled baskets: ${added.join(", ")}`);
  }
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
