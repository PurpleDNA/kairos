"use client";
// Shared state for the trade app: one poll per data source, toasts, and the
// app's single Kai (its mood reflects what just happened).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useAccount, useKairos, usePoll } from "@/lib/hooks";
import { liquidationPrice, type MarketView, type PositionView } from "@/lib/kairos";
import { fmtIndex } from "@/lib/format";
import { SLUG_BY_MARKET, useMarkets, useNarrativeRows, useNowSecs, type NarrativeRow } from "@/lib/use-markets";
import type { KaiMood } from "@/components/kai";

export interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  title: string;
  body?: string;
  href?: string;
}

interface AppState {
  program: ReturnType<typeof useKairos>["program"];
  connected: boolean;
  markets: Record<string, MarketView | null> | null;
  marketsError: string | null;
  refreshMarkets: () => Promise<void>;
  rows: NarrativeRow[] | null;
  account: { positions: PositionView[]; usdc: number } | null;
  refreshAccount: () => Promise<void>;
  /** Devnet SOL for fees (null while unknown / disconnected). */
  sol: number | null;
  refreshSol: () => Promise<void>;
  now: number | null;
  toasts: Toast[];
  toast: (t: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
  /** Briefly change Kai's mood (hyped on success, rekt on failure). */
  flashKai: (mood: KaiMood, ms?: number) => void;
  kaiFlash: KaiMood | null;
  /** Tell the shell a position is being closed by the user, so it isn't reported as a liquidation. */
  markClosing: (positionAddress: string) => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppStateProvider>");
  return v;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { program, connected } = useKairos();
  const { publicKey } = useWallet();
  const markets = useMarkets();
  const rows = useNarrativeRows();
  const account = useAccount();
  const now = useNowSecs();
  const { connection } = useConnection();
  const solPoll = usePoll(
    async () => (publicKey ? (await connection.getBalance(publicKey)) / LAMPORTS_PER_SOL : null),
    15_000,
    [publicKey?.toBase58(), connection],
  );

  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.tone === "error" ? 9000 : 6000);
    },
    [dismiss],
  );

  const [kaiFlash, setKaiFlash] = useState<KaiMood | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashKai = useCallback((mood: KaiMood, ms = 4000) => {
    setKaiFlash(mood);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setKaiFlash(null), ms);
  }, []);

  // ── Liquidation detection: a position that vanishes without the user closing it. ──
  const closing = useRef(new Set<string>());
  const markClosing = useCallback((a: string) => void closing.current.add(a), []);
  const prev = useRef<{ owner: string | null; positions: PositionView[] }>({ owner: null, positions: [] });
  const owner = publicKey?.toBase58() ?? null;
  const positions = account.data?.positions;
  const marketMap = markets.data;
  useEffect(() => {
    if (!positions) return;
    const before = prev.current;
    if (before.owner === owner) {
      for (const p of before.positions) {
        if (positions.some((q) => q.address === p.address)) continue;
        if (closing.current.delete(p.address)) continue;
        const def = SLUG_BY_MARKET[p.market];
        const m = def ? marketMap?.[def.slug] : null;
        const liq = m ? liquidationPrice(p.isLong, p.entry, p.collateral, p.size, m.maintenance) : null;
        toast({
          tone: "error",
          title: `The moment passed. Position liquidated at ${fmtIndex(liq)}.`,
          body: def ? `${def.name} · ${p.isLong ? "Long" : "Short"} ${p.leverage.toFixed(0)}×` : undefined,
        });
        flashKai("rekt", 6000);
      }
    }
    prev.current = { owner, positions };
  }, [positions, owner, marketMap, toast, flashKai]);

  const value = useMemo<AppState>(
    () => ({
      program,
      connected,
      markets: markets.data,
      marketsError: markets.error,
      refreshMarkets: markets.refresh,
      rows: rows.data?.rows ?? null,
      account: connected ? account.data : null,
      refreshAccount: account.refresh,
      sol: connected ? solPoll.data : null,
      refreshSol: solPoll.refresh,
      now,
      toasts,
      toast,
      dismiss,
      flashKai,
      kaiFlash,
      markClosing,
    }),
    [program, connected, markets.data, markets.error, markets.refresh, rows.data, account.data, account.refresh, solPoll.data, solPoll.refresh,
      now, toasts, toast, dismiss, flashKai, kaiFlash, markClosing],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
