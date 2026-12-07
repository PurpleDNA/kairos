// One-time (idempotent) setup: pool, seed liquidity, and all narrative markets.
//   pnpm setup:markets
import { SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  makeProgram, poolPda, usdcMintPda, vaultPda, marketPda, userUsdc,
  slugBytes, nameBytes, priceBn, usdcBn,
} from "./client.ts";
import { categoryCoins } from "./coingecko.ts";
import { buildBasket } from "./index-builder.ts";
import { NARRATIVES } from "./narratives.ts";
import { saveBasket } from "./baskets.ts";

const SEED_LIQUIDITY_FAUCET_CALLS = 10; // 10 × 10k = 100k test USDC

const { program, connection, keypair } = makeProgram();
const me = keypair.publicKey;
console.log("admin/keeper:", me.toBase58());

// 1. Pool
if (!(await connection.getAccountInfo(poolPda()))) {
  const sig = await program.methods
    .initialize(me)
    .accountsPartial({
      admin: me, pool: poolPda(), usdcMint: usdcMintPda(), vault: vaultPda(),
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("initialized pool", sig);
} else console.log("pool exists");

// 2. Seed LP liquidity
const pool = await program.account.pool.fetch(poolPda());
if (pool.lpSharesTotal.isZero()) {
  for (let i = 0; i < SEED_LIQUIDITY_FAUCET_CALLS; i++) {
    await program.methods.faucet().accountsPartial({
      user: me, pool: poolPda(), usdcMint: usdcMintPda(), userUsdc: userUsdc(me),
      tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    }).rpc();
  }
  const sig = await program.methods.depositLp(usdcBn(SEED_LIQUIDITY_FAUCET_CALLS * 10_000))
    .accountsPartial({ owner: me, pool: poolPda(), vault: vaultPda(), userUsdc: userUsdc(me) })
    .rpc();
  console.log(`seeded ${SEED_LIQUIDITY_FAUCET_CALLS * 10_000} USDC liquidity`, sig);
} else console.log("pool already has liquidity");

// 3. Markets
for (const n of NARRATIVES) {
  const market = marketPda(n.slug);
  if (await connection.getAccountInfo(market)) {
    console.log(`market ${n.slug} exists`);
    continue;
  }
  const members = buildBasket(await categoryCoins(n.category));
  if (members.length === 0) {
    console.warn(`no eligible members for ${n.category}; skipping`);
    continue;
  }
  const p = n.params;
  const sig = await program.methods
    .createMarket(
      [...slugBytes(n.slug)],
      {
        maxLeverage: p.maxLeverage, maintenanceBps: p.maintenanceBps, feeBps: p.feeBps,
        maxMoveBps: p.maxMoveBps, fundingBpsPerHour: p.fundingBpsPerHour,
        maxOiPerSide: usdcBn(p.maxOiPerSideUsdc),
      },
      members.map((m) => nameBytes(m.symbol)),
      members.map((m) => m.weightBps),
      members.map((m) => priceBn(m.price)),
    )
    .accountsPartial({ admin: me, pool: poolPda(), market, systemProgram: SystemProgram.programId })
    .rpc();
  saveBasket(n.slug, { members, rebalancedAt: Date.now() });
  console.log(`created ${n.name}: ${members.map((m) => `${m.symbol} ${m.weightBps / 100}%`).join(", ")}`);
  console.log("  tx", sig);
  await new Promise((r) => setTimeout(r, 2000)); // be gentle with the CoinGecko rate limit
}
