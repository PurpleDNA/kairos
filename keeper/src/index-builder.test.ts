import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBasket, ONCHAIN_RULES, DEFAULT_RULES, rulesFor, type CoinRow } from "./index-builder.ts";
import { parseOnchainCategory } from "./coingecko.ts";

const NOW = Date.parse("2026-12-13T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const pool = (symbol: string, liq: number, ageDays: number, extra: Partial<CoinRow> = {}): CoinRow => ({
  id: `solana:${symbol}mint`, symbol, current_price: 1, market_cap: 10_000_000, total_volume: 100_000,
  liquidity_usd: liq, pool_created_at: daysAgo(ageDays), ...extra,
});

test("onchain rows pick the long-tail rules", () => {
  assert.equal(rulesFor([pool("A", 1e6, 90)]), ONCHAIN_RULES);
  assert.equal(rulesFor([{ id: "x", symbol: "X", current_price: 1, market_cap: 1, total_volume: 1 }]), DEFAULT_RULES);
});

test("fresh pools, shallow pools, dead pools and bridged tokens are dropped", () => {
  const b = buildBasket([
    pool("OK", 1_000_000, 90),
    pool("FRESH", 5_000_000, 3), // launched this week
    pool("THIN", 100_000, 400), // $100k of liquidity
    pool("DEAD", 2_000_000, 400, { total_volume: 1_000 }),
    pool("ZEC", 900_000, 100, { coingecko_id: "omnibridge-bridged-zcash-solana" }),
  ], undefined, NOW);
  assert.deepEqual(b.map((m) => m.symbol), ["OK"]);
});

test("weights follow liquidity, not market cap, and stay capped", () => {
  const b = buildBasket([
    pool("DEEP", 9_000_000, 90, { market_cap: 20_000_000 }),
    pool("MID", 1_000_000, 90, { market_cap: 500_000_000 }),
    pool("LOW", 500_000, 90),
    pool("LOW2", 500_000, 90),
  ], undefined, NOW);
  assert.equal(b[0].symbol, "DEEP");
  assert.equal(b[0].weightBps, 3500);
  assert.equal(b.reduce((s, m) => s + m.weightBps, 0), 10_000);
});

test("duplicate symbols keep only the deepest token", () => {
  const b = buildBasket([
    pool("UOF", 300_000, 90, { id: "solana:a" }),
    pool("UOF", 800_000, 90, { id: "solana:b" }),
  ], undefined, NOW);
  assert.deepEqual(b.map((m) => m.id), ["solana:b"]);
});

test("onchain category ids parse; plain ids don't", () => {
  assert.deepEqual(parseOnchainCategory("onchain:solana:animal+cat"), { network: "solana", categories: ["animal", "cat"] });
  assert.equal(parseOnchainCategory("ai-agents"), null);
});

test("pools that hold the supply, or that nobody trades, don't count as liquidity", () => {
  const b = buildBasket([
    pool("REAL", 3_000_000, 400, { market_cap: 60_000_000, total_volume: 400_000 }),
    pool("WHALEPOOL", 126_000_000, 100, { market_cap: 127_000_000, total_volume: 2_000_000 }),
    pool("IDLE", 5_000_000, 400, { market_cap: 50_000_000, total_volume: 30_000 }),
  ], undefined, NOW);
  assert.deepEqual(b.map((m) => m.symbol), ["REAL"]);
});
