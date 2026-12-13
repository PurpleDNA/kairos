// Kairos keeper: the oracle + liquidation bot.
//   every TICK:  CoinGecko prices → push_prices for each market (index computed on-chain),
//                packed several markets per transaction to keep RPC usage low
//   every LIQ_EVERY ticks: scan positions → liquidate anything below maintenance margin
//   every REBALANCE_MS: rebuild each basket from CoinGecko → rebalance (chain-linked)
//   pnpm keeper
import { PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import {
  makeProgram, poolPda, vaultPda, marketPda, userUsdc,
  nameBytes, priceBn, INDEX_SCALE, USDC_SCALE,
} from "./client.ts";
import { categoryCoins, prices } from "./coingecko.ts";
import { buildBasket } from "./index-builder.ts";
import { NARRATIVES } from "./narratives.ts";
import { loadBaskets, saveBasket } from "./baskets.ts";
import { startBot, notifyLiquidation, notifyRebalance } from "./bot/index.ts";
import { basketDiff } from "./bot/alerts.ts";

const TICK_MS = Number(process.env.KEEPER_TICK_MS ?? 30_000);
// Liquidation scan (a getProgramAccounts call) runs every Nth tick, not every tick.
const LIQ_EVERY = Math.max(1, Number(process.env.KEEPER_LIQ_EVERY ?? 2));
// push_prices instructions per transaction. ~4 ten-member pushes fit in the 1232-byte limit.
const PUSH_BATCH = Math.max(1, Number(process.env.KEEPER_PUSH_BATCH ?? 4));
const REBALANCE_MS = Number(process.env.KEEPER_REBALANCE_MS ?? 24 * 3600_000);

const { program, provider, keypair } = makeProgram();
const me = keypair.publicKey;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

type MarketMap = Map<string, any>;

async function pushAll(): Promise<{ px: Record<string, number>; markets: MarketMap }> {
  const baskets = loadBaskets();
  const ids = [...new Set(Object.values(baskets).flatMap((b) => b.members.map((m) => m.id)))];
  if (ids.length === 0) throw new Error("no baskets — run `pnpm setup:markets` first");
  const px = await prices(ids);

  const live = NARRATIVES.filter((n) => baskets[n.slug]);
  const ixs = await Promise.all(
    live.map((n) => {
      // Missing quote → fall back to the last known price for that member.
      const memberPrices = baskets[n.slug].members.map((m) => px[m.id] ?? m.price);
      return program.methods
        .pushPrices(memberPrices.map(priceBn))
        .accountsPartial({ keeper: me, pool: poolPda(), market: marketPda(n.slug) })
        .instruction() as Promise<TransactionInstruction>;
    }),
  );

  // Several markets per transaction. If a batch fails (e.g. one market trips its
  // circuit breaker), retry its markets one by one so the others still update.
  const errors = new Map<string, string>();
  const send = (list: TransactionInstruction[]) => provider.sendAndConfirm(new Transaction().add(...list));
  const batches: number[][] = [];
  for (let i = 0; i < live.length; i += PUSH_BATCH) batches.push(live.slice(i, i + PUSH_BATCH).map((_, j) => i + j));
  await Promise.all(
    batches.map(async (idx) => {
      try {
        await send(idx.map((i) => ixs[i]));
      } catch {
        await Promise.all(
          idx.map((i) => send([ixs[i]]).catch((e) => void errors.set(live[i].slug, errMsg(e)))),
        );
      }
    }),
  );

  const accs = await program.account.market.fetchMultiple(live.map((n) => marketPda(n.slug)));
  const markets: MarketMap = new Map();
  live.forEach((n, i) => accs[i] && markets.set(marketPda(n.slug).toBase58(), accs[i]));
  log(
    live
      .map((n, i) =>
        errors.has(n.slug)
          ? `${n.slug} FAILED (${errors.get(n.slug)})`
          : `${n.slug} ${(Number(accs[i]?.indexPrice) / INDEX_SCALE).toFixed(2)}`,
      )
      .join(" · "),
  );
  return { px, markets };
}

async function liquidateAll(markets: MarketMap) {
  const positions: { publicKey: PublicKey; account: any }[] = await program.account.position.all();
  for (const { publicKey, account: p } of positions) {
    const key = p.market.toBase58();
    if (!markets.has(key)) markets.set(key, await program.account.market.fetch(p.market));
    const m = markets.get(key);
    const eq = equity(p, m);
    const maintenance = (Number(p.size) * m.maintenanceBps) / 10_000;
    if (eq >= maintenance) continue;
    try {
      const sig = await program.methods.liquidate()
        .accountsPartial({
          liquidator: me, pool: poolPda(), market: p.market, owner: p.owner,
          position: publicKey, vault: vaultPda(), liquidatorUsdc: userUsdc(me),
        })
        .rpc();
      log(`LIQUIDATED ${p.owner.toBase58().slice(0, 6)}… equity $${(eq / USDC_SCALE).toFixed(2)}`, sig);
      const n = NARRATIVES.find((x) => marketPda(x.slug).equals(p.market));
      if (n) {
        void notifyLiquidation({
          slug: n.slug,
          name: n.name,
          isLong: p.isLong,
          leverage: Number(p.size) / Math.max(1, Number(p.collateral)),
          size: Number(p.size) / USDC_SCALE,
        });
      }
    } catch (e) {
      log("liquidation failed:", errMsg(e));
    }
  }
}

/** Off-chain mirror of Position::equity (USDC base units). */
function equity(p: any, m: any): number {
  const size = Number(p.size);
  const entry = Number(p.entryPrice);
  const px = Number(m.indexPrice);
  const dir = p.isLong ? 1 : -1;
  const pnl = (dir * size * (px - entry)) / entry;
  const funding = (dir * size * Number(m.cumFunding.sub(p.entryFunding))) / 1e12;
  return Number(p.collateral) + pnl - funding;
}

async function rebalanceDue(px: Record<string, number>) {
  const baskets = loadBaskets();
  for (const n of NARRATIVES) {
    const b = baskets[n.slug];
    if (!b || Date.now() - b.rebalancedAt < REBALANCE_MS) continue;
    try {
      const members = buildBasket(await categoryCoins(n.category));
      if (members.length === 0) continue;
      // Use the same prices just pushed where available so the link is exact.
      const mp = members.map((m) => px[m.id] ?? m.price);
      await program.methods
        .rebalance(members.map((m) => nameBytes(m.symbol)), members.map((m) => m.weightBps), mp.map(priceBn))
        .accountsPartial({ keeper: me, pool: poolPda(), market: marketPda(n.slug) })
        .rpc();
      saveBasket(n.slug, { members: members.map((m, i) => ({ ...m, price: mp[i] })), rebalancedAt: Date.now() });
      log(`rebalanced ${n.slug}: ${members.map((m) => m.symbol).join(" ")}`);
      const after = members.map((m) => m.symbol);
      void notifyRebalance({ slug: n.slug, name: n.name, members: after, ...basketDiff(b.members.map((m) => m.symbol), after) });
    } catch (e) {
      log(`rebalance failed for ${n.slug}:`, errMsg(e));
    }
  }
}

function errMsg(e: unknown): string {
  const any = e as { error?: { errorMessage?: string }; message?: string };
  return any?.error?.errorMessage ?? any?.message ?? String(e);
}

startBot();
log(`keeper ${me.toBase58()} — tick ${TICK_MS / 1000}s, liquidation scan every ${LIQ_EVERY} ticks, ${PUSH_BATCH} pushes/tx`);
for (let tick = 0; ; tick++) {
  const started = Date.now();
  try {
    const { px, markets } = await pushAll();
    if (tick % LIQ_EVERY === 0) await liquidateAll(markets);
    await rebalanceDue(px);
  } catch (e) {
    log("tick error:", errMsg(e));
  }
  await new Promise((r) => setTimeout(r, Math.max(0, TICK_MS - (Date.now() - started))));
}
