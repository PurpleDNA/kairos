"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { fmtAge, fmtCompactUsd, fmtIndex, fmtPct, signClass } from "@/lib/format";
import { isLongTail, NARRATIVES, type NarrativeDef } from "@/lib/narratives";
import { isStale } from "@/lib/use-markets";
import { useApp } from "./app-state";
import { BasketStrip } from "./basket-strip";
import { IndexChart } from "./index-chart";
import { PositionsTable } from "./positions-table";
import { STALE_COPY, TradeTicket } from "./trade-ticket";
import { useVerification, VerifiedChip, VerifyPanel } from "./verify-panel";
import { Ticker } from "@/components/ticker";

export function NarrativeDetail({ slug }: { slug: string }) {
  const def = NARRATIVES.find((n) => n.slug === slug) as NarrativeDef;
  const { markets, rows, now } = useApp();
  const market = markets?.[slug] ?? null;
  const row = rows?.find((r) => r.slug === slug);
  const api = row?.live ? row : null;
  const stale = isStale(market, now);
  const { data: verification } = useVerification(slug);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const extra = useMemo(
    () => Object.fromEntries((api?.market.members ?? []).map((m) => [m.symbol, { change24h: m.change24h, name: m.name }])),
    [api],
  );

  return (
    <div key={slug} className="page-enter flex min-h-full flex-col">
      {/* Selector + stats bar */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-white/8 px-4 py-3">
        <Selector current={def} />
        <div>
          <p className="text-[11px] text-mist/45">Index</p>
          <p className="num text-base font-medium"><Ticker value={market?.index} format={(v) => fmtIndex(v)} className="-mx-1 px-1" /></p>
        </div>
        <Stat label="24h" value={fmtPct(api?.change24h)} cls={signClass(api?.change24h)} />
        <Stat label="Funding" value={market ? `${(market.fundingRateHourly * 100).toFixed(4)}%/hr` : "—"} />
        <Stat label="Long OI" value={fmtCompactUsd(market?.oiLong)} />
        <Stat label="Short OI" value={fmtCompactUsd(market?.oiShort)} />
        <Stat label="Max leverage" value={market ? `${market.maxLeverage}×` : "—"} />
        <Stat
          label="Oracle"
          value={market && now ? fmtAge(now - market.lastUpdate) : "—"}
          cls={stale ? "text-short" : undefined}
        />
        {market && <VerifiedChip v={verification} onOpen={() => setVerifyOpen(true)} />}
      </div>

      {stale && (
        <div className="border-b border-white/8 bg-white/[0.03] px-4 py-2.5 text-sm text-mist/80">{STALE_COPY}</div>
      )}
      {markets && !market && (
        <div className="border-b border-white/8 px-4 py-2.5 text-sm text-mist/70">
          This market hasn&rsquo;t been created on devnet yet.
        </div>
      )}

      {/* Chart + strip | ticket */}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col border-white/8 lg:border-r">
          <div className="h-[380px] lg:h-[440px]">
            <IndexChart slug={slug} liveIndex={market?.index ?? null} liveTime={market?.lastUpdate ?? null} />
          </div>
          <div className="border-t border-white/8">
            <BasketStrip members={market?.members ?? null} indexBase={market?.indexBase ?? null} extra={extra} />
          </div>
        </div>
        <aside className="border-t border-white/8 lg:border-t-0">
          <div className="border-b border-white/8 px-4 py-3">
            <p className="text-sm font-semibold">Trade {def.name}</p>
            <p className="text-xs text-mist/45">{def.tagline}</p>
            {isLongTail(def) && (
              <p className="mt-2.5 rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-mist/60">
                <span className="mr-1.5 rounded bg-pink px-1 py-px text-[10px] font-semibold uppercase tracking-[0.1em] text-ink">Long tail</span>
                Built from CoinGecko&rsquo;s onchain categories and priced from Solana DEX pools. Members need $250k of pool
                liquidity, a pool at least 30 days old and real trading against it, and are weighted by liquidity, so
                a token that is cheap to push around gets little say. Wilder basket, lower leverage.
              </p>
            )}
          </div>
          <TradeTicket def={def} market={market} stale={stale} />
        </aside>
      </div>

      {market && (
        <VerifyPanel slug={slug} v={verification} open={verifyOpen} onToggle={() => setVerifyOpen((o) => !o)} />
      )}

      {/* Positions */}
      <div className="border-t border-white/8">
        <div className="px-4 pt-3 text-xs uppercase tracking-[0.12em] text-mist/45">Your positions</div>
        <PositionsTable highlightSlug={slug} />
      </div>
    </div>
  );
}

function Selector({ current }: { current: NarrativeDef }) {
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-1.5 text-lg font-semibold tracking-[-0.02em] hover:bg-white/5 [&::-webkit-details-marker]:hidden">
        {current.name}
        <span className="text-xs text-mist/50 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="toast-in absolute top-full left-0 z-20 mt-1 w-60 rounded-xl border border-white/10 bg-[#141215] p-1 shadow-2xl shadow-black/50">
        {NARRATIVES.map((n) => (
          <Link
            key={n.slug}
            href={`/app/${n.slug}`}
            className={`block rounded-lg px-3 py-2 text-sm transition-colors ${n.slug === current.slug ? "bg-white/8" : "hover:bg-white/5"}`}
          >
            {n.name}
            <span className="num ml-2 text-[11px] text-mist/40">≤{n.params.maxLeverage}×</span>
            {isLongTail(n) && <span className="ml-1.5 text-[10px] uppercase tracking-[0.1em] text-pink">Long tail</span>}
          </Link>
        ))}
      </div>
    </details>
  );
}

function Stat({ label, value, cls, big }: { label: string; value: string; cls?: string; big?: boolean }) {
  return (
    <div>
      <p className="text-[11px] text-mist/45">{label}</p>
      <p className={`num ${big ? "text-base font-medium" : "text-sm"} ${cls ?? ""}`}>{value}</p>
    </div>
  );
}
