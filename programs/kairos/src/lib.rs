//! Kairos — leveraged long/short perpetuals on crypto narrative indexes.
//!
//! Model (peer-to-pool, like Jupiter Perps / GMX):
//! - A single USDC `vault` holds LP liquidity + trader collateral. LPs are the
//!   counterparty to every trade.
//! - Each `Market` is a narrative index (e.g. "AI Agents") built from up to
//!   MAX_CONSTITUENTS tokens. The keeper pushes each constituent's price; the
//!   program computes the index on-chain from stored weights, so the math is
//!   verifiable.
//! - Index is chain-linked: rebalancing never moves the index level.
//! - Funding is skew-based: the heavier side pays, accrued per second.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, MintTo, Token, TokenAccount, Transfer},
};

declare_id!("mURmwMtHn1KnfzirXCpzBdvohY6wdD9Lk5jvx9ccNzT");

pub const MAX_CONSTITUENTS: usize = 10;
pub const NAME_LEN: usize = 16;
pub const SLUG_LEN: usize = 32;

/// Index level is fixed-point with 9 decimals (1000.0 = 1_000_000_000_000).
pub const PRICE_SCALE: u128 = 1_000_000_000;
/// Constituent prices are u128 with 18 decimals, so a $0.0000000002 memecoin
/// and $3,700 tokenized gold both keep full precision.
pub const CONSTITUENT_SCALE: u128 = 1_000_000_000_000_000_000;
pub const RATIO_SCALE: u128 = 1_000_000_000_000;
pub const FUNDING_SCALE: i128 = 1_000_000_000_000;
pub const BPS: u128 = 10_000;
/// Every index starts at 1000.00.
pub const INDEX_START: u64 = 1_000 * PRICE_SCALE as u64;
/// Trading halts if the oracle hasn't updated within this window.
pub const MAX_PRICE_AGE_SECS: i64 = 120;
/// Liquidator bounty, as bps of the position's collateral.
pub const LIQ_BOUNTY_BPS: u128 = 100;
/// Test-USDC faucet amount (6 decimals) — devnet demo only.
pub const FAUCET_AMOUNT: u64 = 10_000 * 1_000_000;

#[program]
pub mod kairos {
    use super::*;

    /// One-time setup: global pool, USDC vault and the test-USDC mint.
    pub fn initialize(ctx: Context<Initialize>, keeper: Pubkey) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        pool.admin = ctx.accounts.admin.key();
        pool.keeper = keeper;
        pool.usdc_mint = ctx.accounts.usdc_mint.key();
        pool.vault = ctx.accounts.vault.key();
        pool.lp_shares_total = 0;
        pool.total_collateral = 0;
        pool.bump = ctx.bumps.pool;
        Ok(())
    }

    pub fn set_keeper(ctx: Context<AdminOnly>, keeper: Pubkey) -> Result<()> {
        ctx.accounts.pool.keeper = keeper;
        Ok(())
    }

    /// Devnet faucet: mints test USDC so judges can try the app.
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        let seeds: &[&[u8]] = &[b"pool", &[ctx.accounts.pool.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                Token::id(),
                MintTo {
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.user_usdc.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                &[seeds],
            ),
            FAUCET_AMOUNT,
        )
    }

    /// Create a narrative market. `prices` are the constituents' current
    /// prices, which become the index base (index = 1000 at creation).
    pub fn create_market(
        ctx: Context<CreateMarket>,
        slug: [u8; SLUG_LEN],
        params: MarketParams,
        constituents: Vec<[u8; NAME_LEN]>,
        weights_bps: Vec<u16>,
        prices: Vec<u128>,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        m.slug = slug;
        m.bump = ctx.bumps.market;
        m.apply_params(&params)?;
        m.set_basket(&constituents, &weights_bps, &prices)?;
        m.index_base = INDEX_START;
        m.index_price = INDEX_START;
        m.last_update = now;
        m.last_funding_ts = now;
        emit!(IndexUpdated { market: m.key(), index: m.index_price, ts: now });
        Ok(())
    }

    pub fn update_params(ctx: Context<UpdateParams>, params: MarketParams) -> Result<()> {
        ctx.accounts.market.apply_params(&params)
    }

    /// Keeper pushes each constituent's latest price; the program computes the
    /// index on-chain, applies the circuit breaker and accrues funding.
    pub fn push_prices(ctx: Context<KeeperMarket>, prices: Vec<u128>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(prices.len() == m.n as usize, PerpError::BadBasket);
        require!(prices.iter().all(|p| *p > 0), PerpError::BadPrice);

        m.accrue_funding(now);
        let new_index = m.compute_index(&prices)?;
        let old = m.index_price as u128;
        let diff = (new_index as u128).abs_diff(old);
        require!(
            diff * BPS <= old * m.max_move_bps as u128,
            PerpError::CircuitBreaker
        );

        m.last_prices[..prices.len()].copy_from_slice(&prices);
        m.index_price = new_index;
        m.last_update = now;
        emit!(IndexUpdated { market: m.key(), index: new_index, ts: now });
        Ok(())
    }

    /// Replace the basket. Chain-linked: the index level carries over, so
    /// adding/removing members never makes the price jump.
    pub fn rebalance(
        ctx: Context<KeeperMarket>,
        constituents: Vec<[u8; NAME_LEN]>,
        weights_bps: Vec<u16>,
        prices: Vec<u128>,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        m.accrue_funding(now);
        // The keeper pushes prices for the old basket right before calling
        // this, so index_price is current; the new basket starts from it.
        m.index_base = m.index_price;
        m.set_basket(&constituents, &weights_bps, &prices)?;
        m.last_update = now;
        emit!(Rebalanced { market: m.key(), index: m.index_price, ts: now });
        Ok(())
    }

    /// Provide liquidity. Shares are priced against pool value
    /// (vault balance minus trader collateral).
    pub fn deposit_lp(ctx: Context<LpAction>, amount: u64) -> Result<()> {
        require!(amount > 0, PerpError::ZeroAmount);
        let pool_value = ctx.accounts.pool_value();
        let pool = &mut ctx.accounts.pool;
        let shares = if pool.lp_shares_total == 0 || pool_value == 0 {
            amount
        } else {
            (amount as u128 * pool.lp_shares_total as u128 / pool_value as u128) as u64
        };
        require!(shares > 0, PerpError::ZeroAmount);

        token::transfer(
            CpiContext::new(
                Token::id(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
        )?;

        let lp = &mut ctx.accounts.lp_account;
        lp.owner = ctx.accounts.owner.key();
        lp.bump = ctx.bumps.lp_account;
        lp.shares += shares;
        pool.lp_shares_total += shares;
        Ok(())
    }

    pub fn withdraw_lp(ctx: Context<LpAction>, shares: u64) -> Result<()> {
        require!(shares > 0, PerpError::ZeroAmount);
        require!(ctx.accounts.lp_account.shares >= shares, PerpError::InsufficientShares);
        let pool_value = ctx.accounts.pool_value();
        let total = ctx.accounts.pool.lp_shares_total;
        let amount = (shares as u128 * pool_value as u128 / total as u128) as u64;

        ctx.accounts.vault_transfer_to_user(amount)?;
        ctx.accounts.lp_account.shares -= shares;
        ctx.accounts.pool.lp_shares_total -= shares;
        Ok(())
    }

    /// Open a leveraged long or short. One position per (market, trader).
    pub fn open_position(
        ctx: Context<OpenPosition>,
        is_long: bool,
        collateral: u64,
        leverage: u8,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(now - m.last_update <= MAX_PRICE_AGE_SECS, PerpError::StalePrice);
        require!(leverage >= 1 && leverage <= m.max_leverage, PerpError::BadLeverage);
        require!(collateral > 0, PerpError::ZeroAmount);
        m.accrue_funding(now);

        let size = collateral
            .checked_mul(leverage as u64)
            .ok_or(PerpError::MathOverflow)?;
        let fee = (size as u128 * m.fee_bps as u128 / BPS) as u64;
        require!(collateral > fee, PerpError::ZeroAmount);
        let net_collateral = collateral - fee;

        let side_oi = if is_long { m.oi_long } else { m.oi_short };
        require!(side_oi + size <= m.max_oi_per_side, PerpError::OiCap);

        token::transfer(
            CpiContext::new(
                Token::id(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            collateral,
        )?;

        if is_long { m.oi_long += size } else { m.oi_short += size }
        ctx.accounts.pool.total_collateral += net_collateral;

        let p = &mut ctx.accounts.position;
        p.owner = ctx.accounts.owner.key();
        p.market = m.key();
        p.is_long = is_long;
        p.collateral = net_collateral;
        p.size = size;
        p.entry_price = m.index_price;
        p.entry_funding = m.cum_funding;
        p.opened_at = now;
        p.bump = ctx.bumps.position;

        emit!(PositionOpened {
            owner: p.owner, market: p.market, is_long, size,
            collateral: net_collateral, entry_price: p.entry_price,
        });
        Ok(())
    }

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(now - m.last_update <= MAX_PRICE_AGE_SECS, PerpError::StalePrice);
        m.accrue_funding(now);

        let p = &ctx.accounts.position;
        let equity = p.equity(m.index_price, m.cum_funding);
        let fee = (p.size as u128 * m.fee_bps as u128 / BPS) as i128;
        let payout = (equity - fee).max(0) as u64;
        let payout = payout.min(ctx.accounts.vault.amount);

        if p.is_long { m.oi_long -= p.size } else { m.oi_short -= p.size }
        ctx.accounts.pool.total_collateral -= p.collateral;

        let seeds: &[&[u8]] = &[b"pool", &[ctx.accounts.pool.bump]];
        if payout > 0 {
            token::transfer(
                CpiContext::new_with_signer(
                    Token::id(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.user_usdc.to_account_info(),
                        authority: ctx.accounts.pool.to_account_info(),
                    },
                    &[seeds],
                ),
                payout,
            )?;
        }
        emit!(PositionClosed {
            owner: p.owner, market: p.market, exit_price: m.index_price,
            pnl: payout as i64 - p.collateral as i64, liquidated: false,
        });
        Ok(())
    }

    /// Anyone can liquidate an underwater position and earn a bounty.
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(now - m.last_update <= MAX_PRICE_AGE_SECS, PerpError::StalePrice);
        m.accrue_funding(now);

        let p = &ctx.accounts.position;
        let equity = p.equity(m.index_price, m.cum_funding);
        let maintenance = (p.size as u128 * m.maintenance_bps as u128 / BPS) as i128;
        require!(equity < maintenance, PerpError::NotLiquidatable);

        let bounty_cap = (p.collateral as u128 * LIQ_BOUNTY_BPS / BPS) as i128;
        let bounty = equity.max(0).min(bounty_cap) as u64;

        if p.is_long { m.oi_long -= p.size } else { m.oi_short -= p.size }
        ctx.accounts.pool.total_collateral -= p.collateral;

        let seeds: &[&[u8]] = &[b"pool", &[ctx.accounts.pool.bump]];
        if bounty > 0 {
            token::transfer(
                CpiContext::new_with_signer(
                    Token::id(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.liquidator_usdc.to_account_info(),
                        authority: ctx.accounts.pool.to_account_info(),
                    },
                    &[seeds],
                ),
                bounty,
            )?;
        }
        emit!(PositionClosed {
            owner: p.owner, market: p.market, exit_price: m.index_price,
            pnl: -(p.collateral as i64), liquidated: true,
        });
        Ok(())
    }
}

// ───────────────────────────── State ─────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub lp_shares_total: u64,
    /// Sum of all open positions' collateral (not LP money).
    pub total_collateral: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace, Default)]
pub struct Market {
    pub slug: [u8; SLUG_LEN],
    pub n: u8,
    pub names: [[u8; NAME_LEN]; MAX_CONSTITUENTS],
    pub weights_bps: [u16; MAX_CONSTITUENTS],
    /// Constituent prices at the last rebalance (the chain-link point).
    pub base_prices: [u128; MAX_CONSTITUENTS],
    pub last_prices: [u128; MAX_CONSTITUENTS],
    /// Index level at the last rebalance.
    pub index_base: u64,
    pub index_price: u64,
    pub last_update: i64,

    // Risk params
    pub max_leverage: u8,
    pub maintenance_bps: u16,
    pub fee_bps: u16,
    pub max_move_bps: u16,
    pub funding_bps_per_hour: u16,
    pub max_oi_per_side: u64,

    pub oi_long: u64,
    pub oi_short: u64,
    /// Cumulative funding per unit of notional (FUNDING_SCALE). Positive =
    /// longs have paid shorts.
    pub cum_funding: i128,
    pub last_funding_ts: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct MarketParams {
    pub max_leverage: u8,
    pub maintenance_bps: u16,
    pub fee_bps: u16,
    pub max_move_bps: u16,
    pub funding_bps_per_hour: u16,
    pub max_oi_per_side: u64,
}

impl Market {
    fn apply_params(&mut self, p: &MarketParams) -> Result<()> {
        require!(p.max_leverage >= 1 && p.max_leverage <= 50, PerpError::BadParams);
        require!(p.maintenance_bps > 0 && p.maintenance_bps < 5_000, PerpError::BadParams);
        require!(p.max_move_bps > 0, PerpError::BadParams);
        // Maintenance margin must be below initial margin at max leverage,
        // otherwise a max-leverage position is liquidatable on open.
        require!(
            (p.maintenance_bps as u128) * (p.max_leverage as u128) < BPS,
            PerpError::BadParams
        );
        self.max_leverage = p.max_leverage;
        self.maintenance_bps = p.maintenance_bps;
        self.fee_bps = p.fee_bps;
        self.max_move_bps = p.max_move_bps;
        self.funding_bps_per_hour = p.funding_bps_per_hour;
        self.max_oi_per_side = p.max_oi_per_side;
        Ok(())
    }

    fn set_basket(
        &mut self,
        names: &[[u8; NAME_LEN]],
        weights: &[u16],
        prices: &[u128],
    ) -> Result<()> {
        let n = names.len();
        require!(n >= 1 && n <= MAX_CONSTITUENTS, PerpError::BadBasket);
        require!(weights.len() == n && prices.len() == n, PerpError::BadBasket);
        require!(
            weights.iter().map(|w| *w as u128).sum::<u128>() == BPS,
            PerpError::BadBasket
        );
        require!(prices.iter().all(|p| *p > 0), PerpError::BadPrice);
        self.n = n as u8;
        self.names = [[0; NAME_LEN]; MAX_CONSTITUENTS];
        self.weights_bps = [0; MAX_CONSTITUENTS];
        self.base_prices = [0; MAX_CONSTITUENTS];
        self.last_prices = [0; MAX_CONSTITUENTS];
        self.names[..n].copy_from_slice(names);
        self.weights_bps[..n].copy_from_slice(weights);
        self.base_prices[..n].copy_from_slice(prices);
        self.last_prices[..n].copy_from_slice(prices);
        Ok(())
    }

    /// index = index_base × Σ wᵢ · (pᵢ / p0ᵢ)
    fn compute_index(&self, prices: &[u128]) -> Result<u64> {
        let mut acc: u128 = 0;
        for i in 0..self.n as usize {
            let ratio = prices[i]
                .checked_mul(RATIO_SCALE)
                .ok_or(PerpError::MathOverflow)?
                / self.base_prices[i];
            acc += ratio * self.weights_bps[i] as u128 / BPS;
        }
        let idx = (self.index_base as u128)
            .checked_mul(acc)
            .ok_or(PerpError::MathOverflow)?
            / RATIO_SCALE;
        u64::try_from(idx).map_err(|_| PerpError::MathOverflow.into())
    }

    /// Skew-based funding: rate ∝ (OI_long − OI_short) / (OI_long + OI_short).
    fn accrue_funding(&mut self, now: i64) {
        let dt = (now - self.last_funding_ts).max(0) as i128;
        self.last_funding_ts = now;
        let total = self.oi_long as i128 + self.oi_short as i128;
        if dt == 0 || total == 0 {
            return;
        }
        let skew_bps = (self.oi_long as i128 - self.oi_short as i128) * BPS as i128 / total;
        // Multiply by dt before dividing so per-second rounding doesn't leak.
        self.cum_funding += skew_bps * self.funding_bps_per_hour as i128 * FUNDING_SCALE * dt
            / (BPS as i128 * BPS as i128 * 3600);
    }
}

#[account]
#[derive(InitSpace, Default)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub is_long: bool,
    pub collateral: u64,
    /// Notional size in USDC (collateral × leverage at open).
    pub size: u64,
    pub entry_price: u64,
    pub entry_funding: i128,
    pub opened_at: i64,
    pub bump: u8,
}

impl Position {
    /// collateral + PnL − funding owed (USDC, can be negative).
    pub fn equity(&self, price: u64, cum_funding: i128) -> i128 {
        let size = self.size as i128;
        let mut pnl = size * (price as i128 - self.entry_price as i128) / self.entry_price as i128;
        let mut funding = size * (cum_funding - self.entry_funding) / FUNDING_SCALE;
        if !self.is_long {
            pnl = -pnl;
            funding = -funding;
        }
        self.collateral as i128 + pnl - funding
    }
}

#[account]
#[derive(InitSpace)]
pub struct LpAccount {
    pub owner: Pubkey,
    pub shares: u64,
    pub bump: u8,
}

// ─────────────────────────── Accounts ────────────────────────────

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Pool::INIT_SPACE, seeds = [b"pool"], bump)]
    pub pool: Account<'info, Pool>,
    #[account(
        init, payer = admin, seeds = [b"usdc"], bump,
        mint::decimals = 6, mint::authority = pool,
    )]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init, payer = admin, seeds = [b"vault"], bump,
        token::mint = usdc_mint, token::authority = pool,
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"pool"], bump = pool.bump, has_one = admin)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [b"pool"], bump = pool.bump, has_one = usdc_mint)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init_if_needed, payer = user,
        associated_token::mint = usdc_mint, associated_token::authority = user,
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(slug: [u8; SLUG_LEN])]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [b"pool"], bump = pool.bump, has_one = admin)]
    pub pool: Account<'info, Pool>,
    #[account(
        init, payer = admin, space = 8 + Market::INIT_SPACE,
        seeds = [b"market", slug.as_ref()], bump,
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateParams<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [b"pool"], bump = pool.bump, has_one = admin)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [b"market", market.slug.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct KeeperMarket<'info> {
    pub keeper: Signer<'info>,
    #[account(seeds = [b"pool"], bump = pool.bump, has_one = keeper)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [b"market", market.slug.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct LpAction<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"pool"], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = pool.usdc_mint, associated_token::authority = owner,
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    #[account(
        init_if_needed, payer = owner, space = 8 + LpAccount::INIT_SPACE,
        seeds = [b"lp", owner.key().as_ref()], bump,
    )]
    pub lp_account: Account<'info, LpAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> LpAction<'info> {
    /// LP-owned value = vault balance − trader collateral.
    /// (Prototype: ignores traders' unrealized PnL.)
    fn pool_value(&self) -> u64 {
        self.vault.amount.saturating_sub(self.pool.total_collateral)
    }

    fn vault_transfer_to_user(&self, amount: u64) -> Result<()> {
        let seeds: &[&[u8]] = &[b"pool", &[self.pool.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                Token::id(),
                Transfer {
                    from: self.vault.to_account_info(),
                    to: self.user_usdc.to_account_info(),
                    authority: self.pool.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )
    }
}

#[derive(Accounts)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"pool"], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [b"market", market.slug.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(
        init, payer = owner, space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), owner.key().as_ref()], bump,
    )]
    pub position: Account<'info, Position>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = pool.usdc_mint, associated_token::authority = owner,
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"pool"], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [b"market", market.slug.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(
        mut, close = owner, has_one = owner, has_one = market,
        seeds = [b"position", market.key().as_ref(), owner.key().as_ref()], bump = position.bump,
    )]
    pub position: Account<'info, Position>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = pool.usdc_mint, associated_token::authority = owner,
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub liquidator: Signer<'info>,
    #[account(mut, seeds = [b"pool"], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [b"market", market.slug.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    /// CHECK: receives the position's rent; must be the position owner.
    #[account(mut, address = position.owner)]
    pub owner: UncheckedAccount<'info>,
    #[account(
        mut, close = owner, has_one = market,
        seeds = [b"position", market.key().as_ref(), position.owner.as_ref()], bump = position.bump,
    )]
    pub position: Account<'info, Position>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.usdc_mint)]
    pub liquidator_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

// ──────────────────────────── Events ─────────────────────────────

#[event]
pub struct IndexUpdated { pub market: Pubkey, pub index: u64, pub ts: i64 }

#[event]
pub struct Rebalanced { pub market: Pubkey, pub index: u64, pub ts: i64 }

#[event]
pub struct PositionOpened {
    pub owner: Pubkey, pub market: Pubkey, pub is_long: bool,
    pub size: u64, pub collateral: u64, pub entry_price: u64,
}

#[event]
pub struct PositionClosed {
    pub owner: Pubkey, pub market: Pubkey, pub exit_price: u64,
    pub pnl: i64, pub liquidated: bool,
}

// ──────────────────────────── Errors ─────────────────────────────

#[error_code]
pub enum PerpError {
    #[msg("Basket must have 1-10 members, matching weights summing to 10000 bps, and prices")]
    BadBasket,
    #[msg("Prices must be positive")]
    BadPrice,
    #[msg("Index moved more than the circuit-breaker limit in one update")]
    CircuitBreaker,
    #[msg("Oracle price is stale; trading paused")]
    StalePrice,
    #[msg("Leverage out of range for this market")]
    BadLeverage,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Open-interest cap reached for this side")]
    OiCap,
    #[msg("Position is not below maintenance margin")]
    NotLiquidatable,
    #[msg("Not enough LP shares")]
    InsufficientShares,
    #[msg("Invalid market parameters")]
    BadParams,
    #[msg("Math overflow")]
    MathOverflow,
}

#[cfg(test)]
mod tests;
