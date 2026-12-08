// Verifiability: read a market straight from the chain, recompute its index
// with the program's exact integer math, and decode its recent on-chain
// history. No Kairos server in the loop — browser ↔ Solana RPC only.
import { BorshCoder, EventParser, type Idl } from "@anchor-lang/core";
import { Connection, PublicKey, type ConfirmedSignatureInfo } from "@solana/web3.js";
import idlJson from "./kairos-idl.json";

const idl = idlJson as Idl;
const coder = new BorshCoder(idl);
const PROGRAM_ID = new PublicKey(idl.address);
const events = new EventParser(PROGRAM_ID, coder);

// Same constants as programs/kairos/src/lib.rs.
// (BigInt() rather than 1n literals: the app's tsconfig targets ES2017.)
export const PRICE_SCALE = BigInt("1000000000"); // index, 9 decimals
export const CONSTITUENT_SCALE = BigInt("1000000000000000000"); // member prices, 18 decimals
export const RATIO_SCALE = BigInt("1000000000000"); // p/p0 ratios, 12 decimals
export const BPS = BigInt(10_000);
const ZERO = BigInt(0);

const decodeStr = (b: number[]) => new TextDecoder().decode(Uint8Array.from(b)).replace(/\0+$/, "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const big = (x: any) => BigInt(x.toString());

export interface RawMarket {
  address: string;
  slot: number;
  members: { symbol: string; weightBps: bigint; basePrice: bigint; lastPrice: bigint }[];
  indexBase: bigint;
  indexPrice: bigint;
  lastUpdate: number;
  maxMoveBps: number;
}

/** Fetch and decode the market account; `slot` is the slot the read was served at. */
export async function readMarket(connection: Connection, market: PublicKey): Promise<RawMarket | null> {
  const { context, value } = await connection.getAccountInfoAndContext(market, "confirmed");
  if (!value) return null;
  const m = coder.accounts.decode("Market", value.data);
  return {
    address: market.toBase58(),
    slot: context.slot,
    members: Array.from({ length: m.n as number }, (_, i) => ({
      symbol: decodeStr(m.names[i]),
      weightBps: BigInt(m.weights_bps[i]),
      basePrice: big(m.base_prices[i]),
      lastPrice: big(m.last_prices[i]),
    })),
    indexBase: big(m.index_base),
    indexPrice: big(m.index_price),
    lastUpdate: Number(m.last_update),
    maxMoveBps: m.max_move_bps,
  };
}

export async function readKeeper(connection: Connection): Promise<string | null> {
  const [pool] = PublicKey.findProgramAddressSync([new TextEncoder().encode("pool")], PROGRAM_ID);
  const info = await connection.getAccountInfo(pool, "confirmed");
  return info ? coder.accounts.decode("Pool", info.data).keeper.toBase58() : null;
}

export interface Term {
  symbol: string;
  weightBps: bigint;
  basePrice: bigint;
  lastPrice: bigint;
  /** p / p0, scaled by RATIO_SCALE (floored, as on-chain). */
  ratio: bigint;
  /** w · p / p0, scaled by RATIO_SCALE (floored, as on-chain). */
  weighted: bigint;
}

/**
 * Mirror of `Market::compute_index`, step for step, in BigInt:
 *   index = index_base × Σ wᵢ · (pᵢ / p0ᵢ)
 * Same operation order and integer flooring, so the result must equal the
 * on-chain `index_price` exactly — not approximately.
 */
export function recomputeIndex(m: RawMarket): { index: bigint; sum: bigint; terms: Term[] } {
  let sum = ZERO;
  const terms = m.members.map((x) => {
    const ratio = (x.lastPrice * RATIO_SCALE) / x.basePrice;
    const weighted = (ratio * x.weightBps) / BPS;
    sum += weighted;
    return { ...x, ratio, weighted };
  });
  return { index: (m.indexBase * sum) / RATIO_SCALE, sum, terms };
}

// ── Decimal helpers (exact, for display) ──

/** Fixed-point bigint → number. Only for display; comparisons stay in bigint. */
export const toNum = (x: bigint, scale: bigint) => Number(x) / Number(scale);

/** Exact decimal string of a fixed-point bigint, e.g. (1000123456789n, 1e9) → "1000.123456789". */
export function toDecimal(x: bigint, scale: bigint): string {
  const neg = x < ZERO;
  const a = neg ? -x : x;
  const digits = scale.toString().length - 1;
  const frac = (a % scale).toString().padStart(digits, "0");
  return `${neg ? "-" : ""}${(a / scale).toLocaleString("en-US")}.${frac}`;
}

// ── On-chain activity feed ──

export type FeedKind = "price" | "rebalance" | "open" | "close" | "liquidation" | "rejected" | "other";

export interface FeedItem {
  sig: string;
  slot: number;
  time: number | null; // unix seconds
  kind: FeedKind;
  signer: string | null;
  /** Index level the event reported (9-dec fixed point), if any. */
  index: bigint | null;
  isLong?: boolean;
  /** USDC notional, for trades. */
  size?: number;
  /** Program error message for rejected transactions. */
  error?: string;
}

const USDC = 1e6;
const FETCH_CONCURRENCY = 4;

function classify(sig: ConfirmedSignatureInfo, logs: string[] | null | undefined, signer: string | null): FeedItem {
  const base = { sig: sig.signature, slot: sig.slot, time: sig.blockTime ?? null, signer, index: null };
  if (sig.err) {
    const msg = logs?.map((l) => l.match(/Error Message: (.+?)\.?$/)?.[1]).find(Boolean);
    return { ...base, kind: "rejected", error: msg ?? "Transaction failed" };
  }
  for (const e of logs ? events.parseLogs(logs) : []) {
    const d = e.data as Record<string, unknown>;
    switch (e.name) {
      case "IndexUpdated":
        return { ...base, kind: "price", index: big(d.index) };
      case "Rebalanced":
        return { ...base, kind: "rebalance", index: big(d.index) };
      case "PositionOpened":
        return {
          ...base, kind: "open", index: big(d.entry_price),
          isLong: d.is_long as boolean, size: Number(big(d.size)) / USDC,
        };
      case "PositionClosed":
        return { ...base, kind: d.liquidated ? "liquidation" : "close", index: big(d.exit_price) };
    }
  }
  return { ...base, kind: "other" };
}

/**
 * Latest transactions that touched the market account, newest first.
 * `cache` keeps already-decoded transactions between polls, so each refresh
 * only fetches the handful that are new.
 */
export async function readFeed(
  connection: Connection,
  market: PublicKey,
  cache: Map<string, FeedItem>,
  limit = 20,
): Promise<FeedItem[]> {
  const sigs = await connection.getSignaturesForAddress(market, { limit }, "confirmed");
  const fresh = sigs.filter((s) => !cache.has(s.signature));
  // Public RPCs rate-limit batched getTransaction, so fetch a few at a time.
  // Failures aren't cached; they're retried on the next poll.
  for (let i = 0; i < fresh.length; i += FETCH_CONCURRENCY) {
    const chunk = fresh.slice(i, i + FETCH_CONCURRENCY);
    const res = await Promise.allSettled(
      chunk.map((s) =>
        connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }),
      ),
    );
    res.forEach((r, j) => {
      if (r.status !== "fulfilled" || !r.value) return;
      const tx = r.value;
      const signer = tx.transaction.message.staticAccountKeys[0]?.toBase58() ?? null;
      cache.set(chunk[j].signature, classify(chunk[j], tx.meta?.logMessages, signer));
    });
  }
  return sigs.map((s) => cache.get(s.signature)).filter((x): x is FeedItem => !!x);
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAccount = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=devnet`;
