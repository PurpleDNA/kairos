"use client";
// Data hooks shared by all screens — layout-agnostic.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import {
  walletProgram, readProgram, decodePosition, userUsdc, USDC_SCALE,
  type PositionView, type KairosProgram,
} from "./kairos";

export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async () => {
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    run();
    const t = setInterval(run, ms);
    return () => clearInterval(t);
  }, [run, ms]);
  return { data, error, refresh: run };
}

export const fetchJson = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
};

/** Program bound to the connected wallet (or read-only when disconnected). */
export function useKairos(): { program: KairosProgram; connected: boolean } {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  return useMemo(
    () => ({
      program: wallet ? walletProgram(connection, wallet) : readProgram(connection),
      connected: !!wallet,
    }),
    [connection, wallet],
  );
}

/** The connected wallet's open positions + test-USDC balance. */
export function useAccount() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const { program } = useKairos();
  return usePoll(
    async () => {
      if (!wallet) return { positions: [] as PositionView[], usdc: 0 };
      const owner = wallet.publicKey;
      const [positions, bal] = await Promise.all([
        program.account.position.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }]),
        connection.getTokenAccountBalance(userUsdc(owner)).catch(() => null),
      ]);
      return {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        positions: positions.map((p: any) => decodePosition(p.publicKey, p.account)) as PositionView[],
        usdc: bal ? Number(bal.value.amount) / USDC_SCALE : 0,
      };
    },
    10_000,
    [wallet?.publicKey?.toBase58(), program],
  );
}
