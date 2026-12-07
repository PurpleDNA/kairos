//! Unit tests for Kairos' core math. Run with `cargo test` (no validator needed).

use super::*;

const USDC: u64 = 1_000_000; // 6 decimals

fn usd(x: f64) -> u128 {
    (x * 1e18) as u128
}

fn name(s: &str) -> [u8; NAME_LEN] {
    let mut n = [0u8; NAME_LEN];
    n[..s.len()].copy_from_slice(s.as_bytes());
    n
}

fn params() -> MarketParams {
    MarketParams {
        max_leverage: 10,
        maintenance_bps: 250, // 2.5%
        fee_bps: 10,
        max_move_bps: 2_000,
        funding_bps_per_hour: 10,
        max_oi_per_side: 1_000_000 * USDC,
    }
}

/// The worked example from the design discussion: A 50% / B 30% / C 20%.
fn abc_market() -> Market {
    let mut m = Market::default();
    m.apply_params(&params()).unwrap();
    m.set_basket(
        &[name("A"), name("B"), name("C")],
        &[5_000, 3_000, 2_000],
        &[usd(10.0), usd(6.0), usd(4.0)],
    )
    .unwrap();
    m.index_base = INDEX_START;
    m.index_price = INDEX_START;
    m
}

fn index_f(x: u64) -> f64 {
    x as f64 / PRICE_SCALE as f64
}

#[test]
fn index_starts_at_1000_and_tracks_weighted_moves() {
    let m = abc_market();
    assert_eq!(m.compute_index(&[usd(10.0), usd(6.0), usd(4.0)]).unwrap(), INDEX_START);
    // A +10%, B −5%, C +20%  →  1000 × (0.55 + 0.285 + 0.24) = 1075
    let idx = m.compute_index(&[usd(11.0), usd(5.7), usd(4.8)]).unwrap();
    assert!((index_f(idx) - 1075.0).abs() < 1e-6, "got {}", index_f(idx));
}

#[test]
fn rebalance_is_chain_linked_no_jump() {
    let mut m = abc_market();
    m.index_price = m.compute_index(&[usd(11.0), usd(5.7), usd(4.8)]).unwrap();
    let before = m.index_price;
    // Swap in a brand-new, huge member D. The level must not move.
    m.index_base = m.index_price;
    m.set_basket(
        &[name("A"), name("D")],
        &[3_500, 6_500],
        &[usd(11.0), usd(250.0)],
    )
    .unwrap();
    let after = m.compute_index(&[usd(11.0), usd(250.0)]).unwrap();
    assert_eq!(before, after);
    // And future moves follow the new weights: D +10% → index +6.5%.
    let moved = m.compute_index(&[usd(11.0), usd(275.0)]).unwrap();
    assert!((index_f(moved) / index_f(after) - 1.065).abs() < 1e-9);
}

#[test]
fn sub_nanodollar_memecoin_keeps_precision() {
    // BABYDOGE-style price: $0.000000000218. Would round to 0 at 9 decimals.
    let mut m = Market::default();
    m.apply_params(&params()).unwrap();
    m.set_basket(&[name("BABYDOGE")], &[10_000], &[usd(2.18e-10)]).unwrap();
    m.index_base = INDEX_START;
    let idx = m.compute_index(&[usd(4.36e-10)]).unwrap(); // doubles
    assert!((index_f(idx) - 2000.0).abs() < 1e-3, "got {}", index_f(idx));
}

#[test]
fn large_prices_do_not_overflow() {
    // $250k per token (BTC-scale) with a 10x move.
    let mut m = Market::default();
    m.apply_params(&params()).unwrap();
    m.set_basket(&[name("BIG")], &[10_000], &[usd(250_000.0)]).unwrap();
    m.index_base = INDEX_START;
    let idx = m.compute_index(&[usd(2_500_000.0)]).unwrap();
    assert!((index_f(idx) - 10_000.0).abs() < 1e-3);
}

#[test]
fn basket_validation() {
    let mut m = Market::default();
    // weights don't sum to 100%
    assert!(m.set_basket(&[name("A"), name("B")], &[5_000, 4_000], &[usd(1.0), usd(1.0)]).is_err());
    // zero price
    assert!(m.set_basket(&[name("A")], &[10_000], &[0]).is_err());
    // too many members
    let names = vec![name("X"); MAX_CONSTITUENTS + 1];
    let w = vec![0u16; MAX_CONSTITUENTS + 1];
    let p = vec![usd(1.0); MAX_CONSTITUENTS + 1];
    assert!(m.set_basket(&names, &w, &p).is_err());
}

#[test]
fn params_reject_instant_liquidation_at_max_leverage() {
    let mut m = Market::default();
    let mut p = params();
    p.max_leverage = 50;
    p.maintenance_bps = 250; // 2.5% × 50 = 125% of collateral → invalid
    assert!(m.apply_params(&p).is_err());
    p.max_leverage = 20;
    p.maintenance_bps = 250; // 2.5% × 20 = 50% → fine
    assert!(m.apply_params(&p).is_ok());
}

fn long_5x() -> Position {
    Position {
        is_long: true,
        collateral: 100 * USDC,
        size: 500 * USDC,
        entry_price: INDEX_START,
        ..Default::default()
    }
}

#[test]
fn long_pnl_matches_the_worked_example() {
    // $100 at 5x, index 1000 → 1075 (+7.5%) → +$37.50
    let p = long_5x();
    let eq = p.equity(1_075 * PRICE_SCALE as u64, 0);
    assert_eq!(eq, (137.5 * USDC as f64) as i128);
}

#[test]
fn short_pnl_is_mirror_image() {
    let mut p = long_5x();
    p.is_long = false;
    let eq = p.equity(1_075 * PRICE_SCALE as u64, 0);
    assert_eq!(eq, (62.5 * USDC as f64) as i128);
}

#[test]
fn liquidation_threshold() {
    let p = long_5x();
    let maintenance = (p.size as u128 * 250 / BPS) as i128; // $12.50
    // −10%: equity $50 → safe
    assert!(p.equity(900 * PRICE_SCALE as u64, 0) > maintenance);
    // −18%: equity $10 → liquidatable
    assert!(p.equity(820 * PRICE_SCALE as u64, 0) < maintenance);
}

#[test]
fn funding_heavy_side_pays() {
    let mut m = abc_market();
    m.oi_long = 1_000 * USDC;
    m.oi_short = 0;
    m.last_funding_ts = 0;
    m.accrue_funding(3_600); // one hour, fully skewed long, 10 bps/h
    // 10 bps = 0.001 per unit notional
    assert_eq!(m.cum_funding, FUNDING_SCALE / 1_000);

    let long = Position { entry_funding: 0, ..long_5x() };
    let short = Position { is_long: false, entry_funding: 0, ..long_5x() };
    // $500 notional × 0.1% = $0.50
    assert_eq!(long.equity(INDEX_START, m.cum_funding), (99.5 * USDC as f64) as i128);
    assert_eq!(short.equity(INDEX_START, m.cum_funding), (100.5 * USDC as f64) as i128);
}

#[test]
fn funding_balanced_book_is_zero() {
    let mut m = abc_market();
    m.oi_long = 500 * USDC;
    m.oi_short = 500 * USDC;
    m.accrue_funding(86_400);
    assert_eq!(m.cum_funding, 0);
}
