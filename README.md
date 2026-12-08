# Kairos

**Every narrative has its moment.**

Kairos lets you go long or short on whole crypto *narratives* — AI Agents, Solana Memes, DePIN, Perp DEXs, Pump.fun, Real World Assets and more — with leverage, settled on Solana.

Today, betting on "AI tokens will outperform this month" means buying 30 tokens, most of them illiquid long-tail coins, and you can't short any of them easily. On Kairos it's one position.

> 🚧 Built during the Solana **Perps & Prediction Markets** hackathon (Dec 2026). Work in progress.

## How it works

1. **Narrative indexes from CoinGecko.** For each narrative, the keeper takes the top tokens in the matching CoinGecko category, drops anything with < $1M daily volume, and weights by market cap with a 35% cap per token.
2. **On-chain index math.** The keeper pushes each member's price; the Solana program computes the index itself (`index = base × Σ wᵢ·pᵢ/p0ᵢ`), so anyone can verify it.
3. **Chain-linked rebalancing.** When a basket changes, the index level carries over — new listings never cause a price jump. (CoinGecko's raw category market cap does jump when tokens are added; ours doesn't.)
4. **Peer-to-pool perps.** A USDC liquidity pool is the counterparty to every trade. Skew-based funding (the crowded side pays), maintenance margin, permissionless liquidations with a bounty, stale-price guard, and a circuit breaker on oracle updates.

## Repo layout

| Path | What |
|---|---|
| `programs/kairos` | Anchor 1.2 program (Rust) + unit tests for the index / funding / PnL math |
| `keeper/` | TypeScript oracle + liquidation bot: CoinGecko → `push_prices` every 60s |
| `app/` | Frontend (coming) |

## Running

```bash
# Program math tests
cargo test -p kairos

# Keeper (needs keeper/.env — see keeper/.env.example)
pnpm install
pnpm setup:markets   # create pool, seed test liquidity, create markets
pnpm keeper          # run the oracle + liquidation loop
```

Program ID (devnet): `mURmwMtHn1KnfzirXCpzBdvohY6wdD9Lk5jvx9ccNzT`

Market data by [CoinGecko](https://www.coingecko.com/en/api).
