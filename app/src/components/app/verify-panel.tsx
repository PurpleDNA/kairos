"use client";
// "Don't trust us" panel: the browser reads the market account straight from
// Solana, redoes the program's index math in exact integer arithmetic, and
// lists every recent transaction that touched the market.
import { useMemo, useRef } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { fetchJson, usePoll } from "@/lib/hooks";
import { marketPda } from "@/lib/kairos";
import { fmtAge, fmtIndex, fmtPct, shortAddr, signClass } from "@/lib/format";
import {
  explorerAccount, explorerTx, readMarket, recomputeIndex, toDecimal, toNum,
  CONSTITUENT_SCALE, PRICE_SCALE, RATIO_SCALE, type FeedKind, type RawMarket,
} from "@/lib/verify";
import type { ActivityItem, ActivityResponse } from "@/app/api/activity/[slug]/route";
import { useApp } from "./app-state";

// ── Verification state (shared by the stats-bar chip and the panel) ──

export interface Verification {
  market: RawMarket;
  recomputed: bigint;
  sum: bigint;
  terms: ReturnType<typeof recomputeIndex>["terms"];
  ok: boolean;
  checkedAt: number; // unix seconds
  checks: number;
  passed: number;
}

/** Re-reads the market from the chain every few seconds and re-runs the math. */
export function useVerification(slug: string, ms = 5_000) {
  const { connection } = useConnection();
  const pda = useMemo(() => marketPda(slug), [slug]);
  const tally = useRef({ slug, checks: 0, passed: 0 });
  return usePoll<Verification | null>(
    async () => {
      const market = await readMarket(connection, pda);
      if (!market) return null;
      const r = recomputeIndex(market);
      const ok = r.index === market.indexPrice;
      if (tally.current.slug !== slug) tally.current = { slug, checks: 0, passed: 0 };
      tally.current.checks++;
      if (ok) tally.current.passed++;
      return {
        market, recomputed: r.index, sum: r.sum, terms: r.terms, ok,
        checkedAt: Math.floor(Date.now() / 1000),
        checks: tally.current.checks, passed: tally.current.passed,
      };
    },
    ms,
    [connection, pda],
  );
}

/** Small stats-bar chip: opens the panel and scrolls to it. */
export function VerifiedChip({ v, onOpen }: { v: Verification | null; onOpen: () => void }) {
  return (
    <a
      href="#verify"
      onClick={onOpen}
      className={`num flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-white/5 ${
        !v ? "border-white/10 text-mist/50" : v.ok ? "border-long/30 text-long" : "border-short/40 text-short"
      }`}
    >
      {!v ? "Verifying…" : v.ok ? "✓ Verified on-chain" : "✕ Mismatch"}
    </a>
  );
}

// ── Panel (collapsible; the header keeps the live result visible when closed) ──

export function VerifyPanel({
  slug, v, open, onToggle,
}: {
  slug: string;
  v: Verification | null;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <section id="verify" className="scroll-mt-4 border-t border-white/8">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="verify-body"
        className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 text-left transition-colors hover:bg-white/[0.03]"
      >
        <span className="flex items-center gap-3">
          <span className={`text-xs text-mist/50 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden>▸</span>
          <span className="text-xs uppercase tracking-[0.12em] text-mist/60">Verify this index</span>
        </span>
        <span className="num flex items-center gap-3 text-xs">
          {!v ? (
            <span className="animate-pulse text-mist/50">Reading from Solana…</span>
          ) : (
            <>
              <span className={v.ok ? "text-long" : "text-short"}>{v.ok ? "✓ exact match" : "✕ mismatch"}</span>
              <span className="text-mist/70">{toDecimal(v.market.indexPrice, PRICE_SCALE)}</span>
              <span className="hidden text-mist/45 sm:inline">{v.passed}/{v.checks} checks</span>
            </>
          )}
          <span className="text-mist/45">{open ? "Hide" : "Show the math"}</span>
        </span>
      </button>
      {open && (
        <div id="verify-body" className="page-enter">
          <div className="flex flex-wrap items-end justify-between gap-4 px-4 pb-4">
            <p className="max-w-2xl text-sm text-mist/70">
              Don&rsquo;t trust us. Your browser reads this market&rsquo;s account straight from Solana and
              redoes the program&rsquo;s math, digit for digit, with no Kairos server in between. Every
              transaction that moved it links to the explorer.
            </p>
            {v && (
              <a
                href={explorerAccount(v.market.address)}
                target="_blank"
                rel="noreferrer"
                className="num text-xs text-mist/55 underline-offset-4 hover:text-mist hover:underline"
              >
                Market account {shortAddr(v.market.address)} ↗
              </a>
            )}
          </div>
          <div className="grid border-t border-white/8 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="min-w-0 border-white/8 xl:border-r">
              <Recompute v={v} />
            </div>
            <ActivityFeed slug={slug} />
          </div>
        </div>
      )}
    </section>
  );
}

function Recompute({ v }: { v: Verification | null }) {
  const { now } = useApp();
  if (!v) return <p className="animate-pulse px-4 py-10 text-sm text-mist/50">Reading the market account from Solana…</p>;
  const m = v.market;
  const base = toNum(m.indexBase, PRICE_SCALE);

  return (
    <div className="px-4 py-5">
      {/* The check */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Figure label="Stored on-chain (index_price)" value={toDecimal(m.indexPrice, PRICE_SCALE)} />
        <Figure
          label="Recomputed in your browser"
          value={toDecimal(v.recomputed, PRICE_SCALE)}
          badge={v.ok ? <span className="text-long">✓ exact match</span> : <span className="text-short">✕ mismatch</span>}
        />
      </div>
      <p className="num mt-4 overflow-x-auto whitespace-nowrap text-xs text-mist/55">
        index = index_base × Σ wᵢ·pᵢ/p0ᵢ = {toDecimal(m.indexBase, PRICE_SCALE)} × {toDecimal(v.sum, RATIO_SCALE)}
      </p>
      <p className="mt-1.5 text-xs text-mist/45">
        Read at slot <span className="num">{m.slot.toLocaleString("en-US")}</span>
        {now != null && <> · checked {fmtAge(now - v.checkedAt)}</>}
        {" · "}
        <span className="num">{v.passed}/{v.checks}</span> checks matched since you opened this page
      </p>

      {/* The working */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-xs text-mist/45">
              <th className="py-2 pr-3 font-normal">Token</th>
              <th className="py-2 pr-3 text-right font-normal">Weight w</th>
              <th className="py-2 pr-3 text-right font-normal">Base price p0</th>
              <th className="py-2 pr-3 text-right font-normal">Last price p</th>
              <th className="py-2 pr-3 text-right font-normal">p / p0</th>
              <th className="py-2 text-right font-normal">Index points</th>
            </tr>
          </thead>
          <tbody>
            {v.terms.map((t) => {
              const ratio = toNum(t.ratio, RATIO_SCALE);
              return (
                <tr key={t.symbol} className="border-t border-white/6">
                  <td className="num py-2 pr-3">{t.symbol}</td>
                  <td className="num py-2 pr-3 text-right text-mist/75">{(Number(t.weightBps) / 100).toFixed(2)}%</td>
                  <td className="num py-2 pr-3 text-right text-mist/75">{fmtPrice(t.basePrice)}</td>
                  <td className="num py-2 pr-3 text-right text-mist/75">{fmtPrice(t.lastPrice)}</td>
                  <td className={`num py-2 pr-3 text-right ${signClass(ratio - 1)}`}>{ratio.toFixed(6)}</td>
                  <td className="num py-2 text-right">{fmtIndex(base * toNum(t.weighted, RATIO_SCALE), 4)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-white/15">
              <td className="py-2 pr-3 text-xs text-mist/50" colSpan={5}>Sum = index</td>
              <td className="num py-2 text-right font-medium">{fmtIndex(toNum(v.recomputed, PRICE_SCALE), 4)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-4 max-w-2xl text-xs leading-relaxed text-mist/50">
        Base prices p0 were locked at the last rebalance, when the index stood at{" "}
        <span className="num text-mist/75">{fmtIndex(base)}</span> (index_base). At that moment every p/p0 is
        exactly 1, so the new basket starts at the old level. That&rsquo;s why the basket can change without
        the line jumping.
      </p>
    </div>
  );
}

function Figure({ label, value, badge }: { label: string; value: string; badge?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3">
      <p className="flex items-center justify-between gap-2 text-[11px] text-mist/45">
        {label}
        {badge && <span className="num text-[11px]">{badge}</span>}
      </p>
      <p className="num mt-1 truncate text-xl font-medium tracking-[-0.02em]">{value}</p>
    </div>
  );
}

/** Member prices span $1e-8 memecoins to $700 tokens: show 6 significant digits. */
function fmtPrice(x: bigint) {
  const n = toNum(x, CONSTITUENT_SCALE);
  return "$" + n.toLocaleString("en-US", { maximumSignificantDigits: 6, minimumSignificantDigits: 4 });
}

// ── Activity feed ──

const KIND: Record<FeedKind, string> = {
  price: "Price update",
  rebalance: "Rebalance",
  open: "Position opened",
  close: "Position closed",
  liquidation: "Liquidation",
  rejected: "Rejected",
  other: "Transaction",
};

function ActivityFeed({ slug }: { slug: string }) {
  const { now } = useApp();
  const { data, error } = usePoll(
    () => fetchJson<ActivityResponse>(`/api/activity/${slug}`),
    10_000,
    [slug],
  );

  return (
    <div className="min-w-0 border-t border-white/8 xl:border-t-0">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-5 pb-3">
        <p className="text-sm font-medium">On-chain activity</p>
        <p className="text-[11px] text-mist/45">Every transaction that touched this market</p>
      </div>
      {!data ? (
        <p className={`px-4 pb-6 text-sm text-mist/50 ${error ? "" : "animate-pulse"}`}>
          {error ? "Couldn't load activity right now." : "Loading transactions…"}
        </p>
      ) : (
        <ol className="max-h-[560px] overflow-y-auto">
          {data.items.map((it, i) => (
            <FeedRow key={it.sig} it={it} older={data.items.slice(i + 1).find((x) => x.index != null)} keeper={data.keeper} now={now} />
          ))}
        </ol>
      )}
    </div>
  );
}

function FeedRow({
  it, older, keeper, now,
}: {
  it: ActivityItem;
  older?: ActivityItem;
  keeper: string | null;
  now: number | null;
}) {
  const idx = it.index != null ? toNum(BigInt(it.index), PRICE_SCALE) : null;
  const prev = older?.index != null ? toNum(BigInt(older.index), PRICE_SCALE) : null;
  const byKeeper = keeper != null && it.signer === keeper;

  let detail: React.ReactNode = null;
  if (it.kind === "price" && idx != null && prev != null) {
    const d = idx / prev - 1;
    detail = <span className={signClass(d)}>{fmtPct(d, 3)}</span>;
  } else if (it.kind === "rebalance" && idx != null) {
    const same = older?.index === it.index;
    detail = (
      <span className={same ? "text-long" : "text-mist/60"}>
        {prev != null ? `${fmtIndex(prev)} → ${fmtIndex(idx)}` : fmtIndex(idx)} {same && "✓ no jump"}
      </span>
    );
  } else if ((it.kind === "open") && it.size != null) {
    detail = <span className={it.isLong ? "text-long" : "text-short"}>{it.isLong ? "Long" : "Short"} ${it.size.toLocaleString("en-US")}</span>;
  } else if (it.kind === "rejected") {
    detail = <span className="text-short">{it.error}</span>;
  }

  return (
    <li className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 border-t border-white/6 px-4 py-2.5 text-sm">
      <span className="num text-xs text-mist/45">{it.time != null && now != null ? fmtAge(now - it.time) : "—"}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className={it.kind === "rejected" ? "text-short" : it.kind === "rebalance" ? "text-pink" : ""}>{KIND[it.kind]}</span>
          {idx != null && it.kind !== "rebalance" && <span className="num text-xs text-mist/60">{fmtIndex(idx)}</span>}
        </span>
        <span className="num flex flex-wrap gap-x-2 text-[11px] text-mist/45">
          {detail}
          <span>{byKeeper ? "signed by keeper ✓" : it.signer ? `by ${shortAddr(it.signer)}` : ""}</span>
        </span>
      </span>
      <a
        href={explorerTx(it.sig)}
        target="_blank"
        rel="noreferrer"
        className="num text-xs text-mist/50 underline-offset-4 hover:text-mist hover:underline"
      >
        {shortAddr(it.sig, 4)} ↗
      </a>
    </li>
  );
}
