// Solana/Anchor plumbing shared by the keeper and setup scripts.
import anchor, { AnchorProvider, Program, type Idl } from "@anchor-lang/core";
// BN/Wallet are only on the CJS default export under Node ESM.
export const { BN, Wallet } = anchor;
export type BN = InstanceType<typeof anchor.BN>;
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import idlJson from "./idl/kairos.json" with { type: "json" };

export const idl = idlJson as Idl;
export const PROGRAM_ID = new PublicKey(idl.address);

export function loadKeypair(path = process.env.KEEPER_KEYPAIR ?? "~/.config/solana/id.json") {
  // Hosted deploys pass the keypair's JSON byte array as a secret instead of a file.
  const inline = process.env.KEEPER_KEYPAIR_JSON;
  if (inline) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(inline)));
  const p = path.replace(/^~/, homedir());
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8"))));
}

export function makeProgram(rpc = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com") {
  const keypair = loadKeypair();
  const connection = new Connection(rpc, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(keypair), { commitment: "confirmed" });
  // Untyped program: methods/accounts are resolved from the IDL at runtime.
  const program = new Program(idl, provider) as Program<Idl> & { account: any; methods: any };
  return { program, provider, connection, keypair };
}

// ── PDAs ──
const seed = (s: string) => Buffer.from(s);
export const poolPda = () => PublicKey.findProgramAddressSync([seed("pool")], PROGRAM_ID)[0];
export const usdcMintPda = () => PublicKey.findProgramAddressSync([seed("usdc")], PROGRAM_ID)[0];
export const vaultPda = () => PublicKey.findProgramAddressSync([seed("vault")], PROGRAM_ID)[0];
export const marketPda = (slug: string) =>
  PublicKey.findProgramAddressSync([seed("market"), slugBytes(slug)], PROGRAM_ID)[0];
export const positionPda = (market: PublicKey, owner: PublicKey) =>
  PublicKey.findProgramAddressSync([seed("position"), market.toBuffer(), owner.toBuffer()], PROGRAM_ID)[0];
export const userUsdc = (owner: PublicKey) => getAssociatedTokenAddressSync(usdcMintPda(), owner);

// ── Encoding helpers ──
export function fixedBytes(s: string, len: number): number[] {
  const b = Buffer.alloc(len);
  Buffer.from(s, "utf8").copy(b, 0, 0, len);
  return [...b];
}
export const slugBytes = (slug: string) => Buffer.from(fixedBytes(slug, 32));
export const nameBytes = (s: string) => fixedBytes(s, 16);
export const decodeName = (b: number[]) => Buffer.from(b).toString("utf8").replace(/\0+$/, "");

/** USD float → u128 constituent price (18 decimals) as BN. */
export function priceBn(usd: number): BN {
  // Go through a fixed-precision string to avoid float → BigInt surprises.
  const [int, frac = ""] = usd.toFixed(18).split(".");
  return new BN(int + frac.padEnd(18, "0").slice(0, 18));
}

export const INDEX_SCALE = 1e9;
export const USDC_SCALE = 1e6;
export const usdcBn = (x: number) => new BN(Math.round(x * USDC_SCALE));
