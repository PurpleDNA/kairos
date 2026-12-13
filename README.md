# Kairos

**Every narrative has its moment.**

Kairos lets you go long or short on whole crypto *narratives* (AI Agents, Solana Memes, DePIN, Perp DEXs, Pump.fun, Real World Assets and more) with leverage, settled on Solana.

Today, betting that "AI tokens will outperform this month" means buying 30 tokens, most of them illiquid long-tail coins, and you can't easily short any of them. On Kairos it's one position.

**Live app:** https://kairos-seven-gamma.vercel.app (Solana devnet)

> Built for the Solana **Perps & Prediction Markets** hackathon (Dec 2026).

## How it works

1. **Narrative indexes from CoinGecko.** For each narrative, the keeper takes the top tokens in the matching CoinGecko category, drops anything with less than $1M daily volume, and weights the rest by market cap, with a 35% cap per token (up to 10 members).
2. **On-chain index math.** The keeper pushes each member's price, and the Solana program computes the index itself (`index = base × Σ wᵢ·pᵢ/p0ᵢ`). Anyone can verify it.
3. **Chain-linked rebalancing.** When a basket changes, the index level carries over, so new listings never cause a price jump. (CoinGecko's raw category market cap does jump when tokens are added. Ours doesn't.)
4. **Peer-to-pool perps.** A USDC liquidity pool takes the other side of every trade. The protocol has skew-based funding (the crowded side pays), maintenance margin, permissionless liquidations with a 1% bounty, a stale-price guard (120s) and a per-update circuit breaker on oracle moves.
5. **Long-tail markets from DEX pools.** Some narratives live where centralized exchanges don't: small Solana tokens. These baskets come from CoinGecko's **onchain** categories and are priced from Solana DEX pools (`/onchain/categories/{id}/pools`, `/onchain/simple/networks/solana/token_price`). Market-cap rules don't work out there, so the rules change. A member needs $250k of pool liquidity, a pool at least 30 days old, and real trading against that liquidity (24h volume ≥ 1% of it), and the pool can't hold most of the supply. Members are weighted by liquidity, so a token that is cheap to push around gets little say in the index.
6. **Per-narrative risk.** Wilder baskets get lower leverage and looser breakers. For example, Real World Assets goes up to 20x and Solana Memes up to 5x.

## Narratives

AI Agents · Solana Memes · DePIN · Real World Assets · Dog Coins · Perp DEXs · Zero Knowledge · Layer 2s · DeFi Lending · Oracles · Liquid Staking · GameFi · Pump.fun · Frog Coins · Cat Coins

**Long tail (DEX-priced):** Solana AI Agents (ARC, PIPPIN, ZEREBRO, GRIFFAIN, SWARMS…) · Solana Animals (MEW, WIF, POPCAT, PNUT…). Up to 3× leverage.

The list is data-driven (`keeper/src/narratives.ts`), and the app adapts to however many markets exist.

## Radar

`/app/radar` shows where money is rotating across narratives. All of it is computed over each market's on-chain basket with the index's own weights:

- **Rotation map:** each narrative by 7-day vs 24-hour momentum, sorted into leading, cooling off, lagging and turning up.
- **Pulse table:** 24h/7d/30d change, **breadth** (how many members are up), the **driver** (the member that moved the index most), whether the move was broad or one coin, turnover and funding.
- **Across all of CoinGecko:** the biggest movers among every narrative category, including ones Kairos doesn't list yet.

**Alerts on Telegram:** [t.me/kairosdotbot](https://t.me/kairosdotbot). The keeper runs a bot that watches the same Radar data and posts when a narrative rotates to a new corner, moves ±5% in a day (±8% for long-tail markets, flagged when one coin did most of it), or its funding flips. It also posts liquidations, basket rebalances and a 09:00 UTC daily digest. DM the bot for `/radar`, `/top`, `/movers` or `/n <narrative>`. Rules are in `keeper/src/bot/alerts.ts`, each with a cooldown so the channel stays readable.

## Don't trust, verify

Each narrative page has a **Verify** panel. Your browser reads the market account straight from Solana RPC and recomputes the index using the program's exact integer math, with no Kairos server in between. It also decodes the market's recent on-chain activity (price pushes, opens, closes, liquidations) from program events.

## The app

- **Landing page:** the pitch, a live departures board of every narrative, and an FAQ.
- **Trade terminal** (`/app`): narratives grid, a detail view for each narrative with an index chart and basket breakdown, a trade ticket (long/short, size, leverage), and a positions table.
- **Devnet faucet:** one click mints 10,000 test USDC so anyone can try it.

## What's next

**Launch any narrative.** Today only Kairos can list a market (`create_market` is admin-only). Next, anyone can:

1. **Pick a category.** Any of CoinGecko's 600+ categories.
2. **Preview and backtest.** See the basket the rules would build (members, weights, liquidity cuts), then replay the index over the past year from CoinGecko history.
3. **List it.** Create the market permissionlessly, with risk settings (leverage, breakers, funding cap) derived from the backtest's volatility.

## Repo layout

| Path | What |
|---|---|
| `programs/kairos` | Anchor 1.2 program (Rust) + unit tests for the index, funding, PnL and liquidation math |
| `keeper/` | TypeScript oracle + liquidation bot: CoinGecko → `push_prices` on a loop, rebalances baskets, liquidates underwater positions. Deployed on Fly.io |
| `app/` | Next.js 16 frontend (wallet adapter, lightweight-charts, on-chain verification). Deployed on Vercel |
| `.github/workflows` | CI: Rust unit tests + SBF program build |

### Program instructions

`initialize`, `set_keeper`, `faucet`, `create_market`, `update_params`, `push_prices`, `rebalance`, `deposit_lp`, `withdraw_lp`, `open_position`, `close_position`, `liquidate`

## Running locally

```bash
# Program math tests
cargo test -p kairos

# Keeper (needs keeper/.env, see keeper/.env.example)
pnpm install
pnpm setup:markets   # create pool, seed test liquidity, create markets
pnpm keeper          # run the oracle + liquidation loop

# Frontend (needs app/.env.local with COINGECKO_API_KEY, COINGECKO_PLAN, SOLANA_RPC_URL, NEXT_PUBLIC_SOLANA_RPC_URL)
cd app
pnpm install
pnpm dev             # http://localhost:3000
```

### Deploying the keeper

```bash
fly deploy           # uses Dockerfile + fly.toml; state lives on the keeper_state volume
```

Program ID (devnet): `mURmwMtHn1KnfzirXCpzBdvohY6wdD9Lk5jvx9ccNzT`

Data by [CoinGecko API](https://www.coingecko.com/en/api).
