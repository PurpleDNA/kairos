// Kairos keeper: the oracle + liquidation bot.
//   every TICK:  CoinGecko prices → push_prices for each market (index computed on-chain)
//                scan positions → liquidate anything below maintenance margin
//   every REBALANCE_MS: rebuild each basket from CoinGecko → rebalance (chain-linked)
//   pnpm keeper
import { PublicKey } from "@solana/web3.js";
import {
  makeProgram, poolPda, vaultPda, marketPda, userUsdc,
  nameBytes, priceBn, INDEX_SCALE, USDC_SCALE,
} from "./client.ts";
import { categoryCoins, prices } from "./coingecko.ts";
import { buildBasket } from "./index-builder.ts";
import { NARRATIVES } from "./narratives.ts";
import { loadBaskets, saveBasket } from "./baskets.ts";

const TICK_MS = Number(process.env.KEEPER_TICK_MS ?? 20_000);
const REBALANCE_MS = Number(process.env.KEEPER_REBALANCE_MS ?? 24 * 3600_000);

const { program, keypair } = makeProgram();
const me = keypair.publicKey;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function pushAll(): Promise<Record<string, number>> {
  const baskets = loadBaskets();
  const ids = [...new Set(Object.values(baskets).flatMap((b) => b.members.map((m) => m.id)))];
  if (ids.length === 0) throw new Error("no baskets — run `pnpm setup:markets` first");
  const px = await prices(ids);

  // All markets in parallel: one market failing doesn't hold up the others.
  const live = NARRATIVES.filter((n) => baskets[n.slug]);
  const results = await Promise.allSettled(
    live.map((n) => {
      // Missing quote → fall back to the last known price for that member.
      const memberPrices = baskets[n.slug].members.map((m) => px[m.id] ?? m.price);
      return program.methods
        .pushPrices(memberPrices.map(priceBn))
        .accountsPartial({ keeper: me, pool: poolPda(), market: marketPda(n.slug) })
        .rpc();
    }),
  );
  const accs = await program.account.market.fetchMultiple(live.map((n) => marketPda(n.slug)));
  log(
    live
      .map((n, i) =>
        results[i].status === "fulfilled"
          ? `${n.slug} ${(Number(accs[i]?.indexPrice) / INDEX_SCALE).toFixed(2)}`
          : `${n.slug} FAILED (${errMsg((results[i] as PromiseRejectedResult).reason)})`,
      )
      .join(" · "),
  );
  return px;
}

async function liquidateAll() {
  const positions: { publicKey: PublicKey; account: any }[] = await program.account.position.all();
  const markets = new Map<string, any>();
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
    } catch (e) {
      log(`rebalance failed for ${n.slug}:`, errMsg(e));
    }
  }
}

function errMsg(e: unknown): string {
  const any = e as { error?: { errorMessage?: string }; message?: string };
  return any?.error?.errorMessage ?? any?.message ?? String(e);
}

log(`keeper ${me.toBase58()} — tick ${TICK_MS / 1000}s`);
for (;;) {
  const started = Date.now();
  try {
    const px = await pushAll();
    await liquidateAll();
    await rebalanceDue(px);
  } catch (e) {
    log("tick error:", errMsg(e));
  }
  await new Promise((r) => setTimeout(r, Math.max(0, TICK_MS - (Date.now() - started))));
}
