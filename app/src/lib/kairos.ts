// Kairos on-chain client: PDAs, account decoding, transaction builders.
// Works both in the browser (with a wallet) and on the server (read-only).
import { AnchorProvider, BN, Program, type Idl } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import idlJson from "./kairos-idl.json";

export const idl = idlJson as Idl;
export const PROGRAM_ID = new PublicKey(idl.address);
export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";

export const INDEX_SCALE = 1e9;
export const USDC_SCALE = 1e6;
export const FUNDING_SCALE = 1e12;
export const MAX_PRICE_AGE_SECS = 120;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type KairosProgram = Program<Idl> & { account: any; methods: any };

/** Read-only program (no wallet needed) — dummy signer never signs. */
export function readProgram(connection = new Connection(RPC_URL, "confirmed")): KairosProgram {
  const dummy = Keypair.generate();
  const wallet = {
    publicKey: dummy.publicKey,
    signTransaction: async () => { throw new Error("read-only"); },
    signAllTransactions: async () => { throw new Error("read-only"); },
  } as unknown as AnchorWallet;
  return new Program(idl, new AnchorProvider(connection, wallet, {})) as KairosProgram;
}

export function walletProgram(connection: Connection, wallet: AnchorWallet): KairosProgram {
  return new Program(idl, new AnchorProvider(connection, wallet, { commitment: "confirmed" })) as KairosProgram;
}

// ── PDAs ──
const enc = (s: string) => new TextEncoder().encode(s);
export const poolPda = () => PublicKey.findProgramAddressSync([enc("pool")], PROGRAM_ID)[0];
export const usdcMintPda = () => PublicKey.findProgramAddressSync([enc("usdc")], PROGRAM_ID)[0];
export const vaultPda = () => PublicKey.findProgramAddressSync([enc("vault")], PROGRAM_ID)[0];
export const slugBytes = (slug: string) => {
  const b = new Uint8Array(32);
  b.set(enc(slug).slice(0, 32));
  return b;
};
export const marketPda = (slug: string) =>
  PublicKey.findProgramAddressSync([enc("market"), slugBytes(slug)], PROGRAM_ID)[0];
export const positionPda = (market: PublicKey, owner: PublicKey) =>
  PublicKey.findProgramAddressSync([enc("position"), market.toBytes(), owner.toBytes()], PROGRAM_ID)[0];
export const lpPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([enc("lp"), owner.toBytes()], PROGRAM_ID)[0];
export const userUsdc = (owner: PublicKey) => getAssociatedTokenAddressSync(usdcMintPda(), owner);

const decodeStr = (b: number[]) => new TextDecoder().decode(Uint8Array.from(b)).replace(/\0+$/, "");

// ── Decoded views (plain numbers for the UI) ──
export interface MarketView {
  address: string;
  slug: string;
  members: { symbol: string; weight: number; price: number; basePrice: number }[];
  index: number;
  /** Index level at the last rebalance (chain-link point). */
  indexBase: number;
  lastUpdate: number; // unix seconds
  maxLeverage: number;
  maintenance: number; // fraction
  fee: number; // fraction
  fundingPerHourMax: number; // fraction
  oiLong: number; // USDC
  oiShort: number;
  maxOiPerSide: number;
  cumFunding: number; // per unit notional
  /** Current hourly funding rate paid by longs (negative = shorts pay). */
  fundingRateHourly: number;
}

const u128ToUsd = (x: BN) => Number(x.toString()) / 1e18;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function decodeMarket(address: PublicKey, m: any): MarketView {
  const n = m.n as number;
  const members = Array.from({ length: n }, (_, i) => ({
    symbol: decodeStr(m.names[i]),
    weight: m.weightsBps[i] / 10_000,
    price: u128ToUsd(m.lastPrices[i]),
    basePrice: u128ToUsd(m.basePrices[i]),
  }));
  const oiLong = Number(m.oiLong) / USDC_SCALE;
  const oiShort = Number(m.oiShort) / USDC_SCALE;
  const total = oiLong + oiShort;
  const fundingPerHourMax = m.fundingBpsPerHour / 10_000;
  return {
    address: address.toBase58(),
    slug: decodeStr(m.slug),
    members,
    index: Number(m.indexPrice) / INDEX_SCALE,
    indexBase: Number(m.indexBase) / INDEX_SCALE,
    lastUpdate: Number(m.lastUpdate),
    maxLeverage: m.maxLeverage,
    maintenance: m.maintenanceBps / 10_000,
    fee: m.feeBps / 10_000,
    fundingPerHourMax,
    oiLong,
    oiShort,
    maxOiPerSide: Number(m.maxOiPerSide) / USDC_SCALE,
    cumFunding: Number(m.cumFunding.toString()) / FUNDING_SCALE,
    fundingRateHourly: total === 0 ? 0 : ((oiLong - oiShort) / total) * fundingPerHourMax,
  };
}

export interface PositionView {
  address: string;
  owner: string;
  market: string;
  isLong: boolean;
  collateral: number; // USDC
  size: number; // USDC notional
  leverage: number;
  entry: number; // index level
  entryFunding: number;
  openedAt: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function decodePosition(address: PublicKey, p: any): PositionView {
  const collateral = Number(p.collateral) / USDC_SCALE;
  const size = Number(p.size) / USDC_SCALE;
  return {
    address: address.toBase58(),
    owner: p.owner.toBase58(),
    market: p.market.toBase58(),
    isLong: p.isLong,
    collateral,
    size,
    leverage: size / collateral,
    entry: Number(p.entryPrice) / INDEX_SCALE,
    entryFunding: Number(p.entryFunding.toString()) / FUNDING_SCALE,
    openedAt: Number(p.openedAt),
  };
}

// ── Position math (mirrors the program) ──
export function positionPnl(p: PositionView, m: MarketView) {
  const dir = p.isLong ? 1 : -1;
  const pnl = (dir * p.size * (m.index - p.entry)) / p.entry;
  const funding = dir * p.size * (m.cumFunding - p.entryFunding);
  const equity = p.collateral + pnl - funding;
  return { pnl, funding, equity, pnlPct: (pnl - funding) / p.collateral };
}

/** Index level at which a position hits maintenance margin (ignores future funding). */
export function liquidationPrice(isLong: boolean, entry: number, collateral: number, size: number, maintenance: number) {
  // equity = collateral + dir·size·(P−E)/E = maintenance·size
  const dir = isLong ? 1 : -1;
  return entry * (1 + (dir * (maintenance * size - collateral)) / size);
}

// ── Instructions ──
export async function faucet(program: KairosProgram, user: PublicKey) {
  return program.methods.faucet().accountsPartial({
    user, pool: poolPda(), usdcMint: usdcMintPda(), userUsdc: userUsdc(user),
    tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  }).rpc();
}

export async function openPosition(
  program: KairosProgram, owner: PublicKey, slug: string,
  isLong: boolean, collateralUsdc: number, leverage: number,
) {
  const market = marketPda(slug);
  return program.methods
    .openPosition(isLong, new BN(Math.round(collateralUsdc * USDC_SCALE)), leverage)
    .accountsPartial({
      owner, pool: poolPda(), market, position: positionPda(market, owner),
      vault: vaultPda(), userUsdc: userUsdc(owner),
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .rpc();
}

export async function closePosition(program: KairosProgram, owner: PublicKey, slug: string) {
  const market = marketPda(slug);
  return program.methods.closePosition().accountsPartial({
    owner, pool: poolPda(), market, position: positionPda(market, owner),
    vault: vaultPda(), userUsdc: userUsdc(owner), tokenProgram: TOKEN_PROGRAM_ID,
  }).rpc();
}

export async function depositLp(program: KairosProgram, owner: PublicKey, usdc: number) {
  return program.methods.depositLp(new BN(Math.round(usdc * USDC_SCALE))).accountsPartial({
    owner, pool: poolPda(), vault: vaultPda(), userUsdc: userUsdc(owner), lpAccount: lpPda(owner),
    tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).rpc();
}

export async function withdrawLp(program: KairosProgram, owner: PublicKey, shares: BN) {
  return program.methods.withdrawLp(shares).accountsPartial({
    owner, pool: poolPda(), vault: vaultPda(), userUsdc: userUsdc(owner), lpAccount: lpPda(owner),
    tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).rpc();
}
