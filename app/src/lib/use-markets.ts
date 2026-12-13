"use client";
// Screen-level data hooks built on top of hooks.ts, kairos.ts and /api/*.
import { useEffect, useState } from "react";
import { fetchJson, useKairos, usePoll } from "./hooks";
import { decodeMarket, marketPda, MAX_PRICE_AGE_SECS, type MarketView } from "./kairos";
import { NARRATIVES, type NarrativeDef } from "./narratives";
import type { Horizon, RadarStats } from "./radar";

// ── /api/narratives ──
export type ApiMember = MarketView["members"][number] & {
  id: string | null;
  name: string;
  image: string | null;
  change24h: number;
};

export type NarrativeRow = NarrativeDef &
  (
    | { live: false }
    | {
        live: true;
        market: Omit<MarketView, "members"> & { members: ApiMember[] };
        change24h: number;
        rawCategory: { marketCap: number | null; change24h: number } | null;
      }
  );

export function useNarrativeRows() {
  return usePoll(() => fetchJson<{ rows: NarrativeRow[]; ts: number }>("/api/narratives"), 30_000);
}

// ── /api/history/:slug ──
export interface HistoryResponse {
  slug: string;
  days: number;
  current: number;
  members: (MarketView["members"][number] & { id: string | null; image: string | null })[];
  points: { time: number; value: number }[];
}

export function useHistory(slug: string, days: number, ms = 300_000) {
  return usePoll(
    () => fetchJson<HistoryResponse>(`/api/history/${slug}?days=${days}`),
    ms,
    [slug, days],
  );
}

// ── On-chain markets, polled straight from the program ──
const PDAS = NARRATIVES.map((n) => marketPda(n.slug));
export const SLUG_BY_MARKET: Record<string, NarrativeDef> = Object.fromEntries(
  NARRATIVES.map((n, i) => [PDAS[i].toBase58(), n]),
);

/** Every listed market's live on-chain state, keyed by slug (null = not created yet). */
export function useMarkets(ms = 5_000) {
  const { program } = useKairos();
  return usePoll(
    async () => {
      const raw = await program.account.market.fetchMultiple(PDAS);
      return Object.fromEntries(
        NARRATIVES.map((n, i) => [n.slug, raw[i] ? decodeMarket(PDAS[i], raw[i]) : null]),
      ) as Record<string, MarketView | null>;
    },
    ms,
    [program],
  );
}

/** Wall-clock seconds, updated in an effect so it never runs during prerender. */
export function useNowSecs(ms = 1_000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function isStale(m: Pick<MarketView, "lastUpdate"> | null | undefined, now: number | null) {
  if (!m || now == null) return false;
  return now - m.lastUpdate > MAX_PRICE_AGE_SECS;
}

// ── /api/radar ──
export interface RadarRow extends RadarStats {
  slug: string;
  name: string;
  category: string;
  index: number;
  fundingRateHourly: number;
  oiLong: number;
  oiShort: number;
  members: { symbol: string; name: string; image: string | null; weight: number; change: Record<Horizon, number | null> }[];
}

export interface RadarCategory {
  id: string;
  name: string;
  marketCap: number;
  change24h: number;
  volume24h: number | null;
  slug: string | null;
}

export interface RadarResponse {
  rows: RadarRow[];
  categories: { total: number; considered: number; minCap: number; gainers: RadarCategory[]; losers: RadarCategory[] };
  ts: number;
}

export function useRadar() {
  return usePoll(() => fetchJson<RadarResponse>("/api/radar"), 60_000);
}
