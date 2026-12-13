"use client";
import Link from "next/link";
import { Sparkline, downsample } from "@/components/sparkline";
import { fmtIndex, fmtPct, signClass } from "@/lib/format";
import { isLongTail, NARRATIVES, type NarrativeDef } from "@/lib/narratives";
import { isStale, useHistory } from "@/lib/use-markets";
import { useApp } from "./app-state";
import { ConnectButton, FaucetButton, MIN_SOL, SolFaucet } from "./shell";
import { Ticker } from "@/components/ticker";

export function NarrativesGrid() {
  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-5 py-8 md:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl md:text-5xl">Narratives</h1>
          <p className="mt-1 text-sm text-mist/60">One position on the whole story. Pick the one whose moment is now.</p>
        </div>
      </div>
      <Onboarding />
      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3 [&>*]:[animation-duration:.5s]">
        {NARRATIVES.map((n) => (
          <NarrativeCard key={n.slug} def={n} />
        ))}
      </div>
    </div>
  );
}

function Onboarding() {
  const { connected, account, sol } = useApp();
  const needSol = sol != null && sol < MIN_SOL;
  const needUsdc = account != null && account.usdc === 0;
  if (connected && !needSol && !needUsdc) return null;
  const step = !connected ? 1 : needSol ? 2 : 3;
  const steps = ["Connect wallet", "Get devnet SOL", "Get devnet USDC", "Pick a narrative"];
  const hint = [
    "Phantom, Solflare or Backpack — switched to devnet.",
    "Fees on devnet are paid in free SOL. The faucet opens in a new tab; your address is copied for you.",
    "Kairos mints its own devnet USDC — one click, straight from the program. Other USDC faucets won't work here.",
  ][step - 1];
  return (
    <div className="page-enter mb-8 rounded-2xl border border-white/8 p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {steps.map((s, i) => (
            <li key={s} className={`flex items-center gap-2 transition-colors duration-500 ${i + 1 === step ? "text-mist" : "text-mist/40"}`}>
              <span className={`num grid size-5 place-items-center rounded-full text-[11px] transition-colors duration-500 ${
                i + 1 < step ? "bg-white/10 text-mist/60" : i + 1 === step ? "bg-pink text-ink" : "border border-white/15"}`}>
                {i + 1 < step ? "✓" : i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
        <div key={step} className="page-enter w-full md:w-auto md:min-w-48">
          {step === 1 ? <ConnectButton primary /> : step === 2 ? <SolFaucet /> : <FaucetButton primary className="w-full" />}
        </div>
      </div>
      <p key={`h${step}`} className="page-enter mt-3 text-xs text-mist/50">{hint}</p>
    </div>
  );
}

function NarrativeCard({ def }: { def: NarrativeDef }) {
  const { markets, rows, now } = useApp();
  const chain = markets?.[def.slug];
  const row = rows?.find((r) => r.slug === def.slug);
  const api = row?.live ? row : null;
  const m = chain ?? api?.market ?? null;
  const notListed = markets != null && chain === null;
  const chg = api?.change24h ?? null;
  const stale = isStale(m, now);
  const { data: hist } = useHistory(def.slug, 7);
  const spark = hist ? downsample(hist.points.map((p) => p.value)) : null;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 truncate text-lg font-semibold tracking-[-0.02em]">
            {def.name}
            <span className="-translate-x-1 text-mist/50 opacity-0 transition-[opacity,transform] group-hover:translate-x-0 group-hover:opacity-100" aria-hidden>→</span>
          </h2>
          <p className="truncate text-xs text-mist/50">{def.tagline}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5">
          {isLongTail(def) && (
            <span title="Priced from Solana DEX pools via CoinGecko onchain data"
              className="rounded-md bg-pink px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink">
              Long tail
            </span>
          )}
          <span className="num rounded-md bg-white/6 px-1.5 py-0.5 text-[11px] text-mist/70">≤{def.params.maxLeverage}×</span>
        </span>
      </div>

      <div className="mt-6 flex items-end justify-between gap-3">
        <div>
          <p className="num text-3xl font-medium tracking-[-0.03em]"><Ticker value={m?.index} format={(v) => fmtIndex(v)} className="-mx-1 px-1" /></p>
          <p className={`num mt-1 text-sm ${signClass(chg)}`}>
            {chg == null ? " " : `${fmtPct(chg)} 24h`}
          </p>
        </div>
        <Sparkline values={spark} width={120} height={40}
          className={chg == null ? "text-mist/30" : chg >= 0 ? "text-long" : "text-short"} />
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-white/6 pt-4 text-xs">
        <div>
          <dt className="text-mist/45">Members</dt>
          <dd className="num mt-0.5 text-mist">{m ? m.members.length : "—"}</dd>
        </div>
        <div>
          <dt className="text-mist/45">Funding</dt>
          <dd className="num mt-0.5 text-mist">
            {m ? <FundingShort rate={m.fundingRateHourly} /> : "—"}
          </dd>
        </div>
      </dl>
      {stale && <p className="mt-3 text-xs text-mist/50">Oracle catching its breath — trading paused.</p>}
      {notListed && <p className="mt-3 text-xs text-mist/50">Market not created on devnet yet.</p>}
    </>
  );

  const cls = "group lift block rounded-2xl border border-white/8 bg-white/[0.02] p-5";
  if (notListed) return <div className={`${cls} opacity-60`}>{body}</div>;
  return (
    <Link href={`/app/${def.slug}`} className={`${cls} hover:border-white/16 hover:bg-white/[0.04] hover:shadow-[0_18px_40px_-24px_rgba(0,0,0,.9)]`}>
      {body}
    </Link>
  );
}

function FundingShort({ rate }: { rate: number }) {
  if (Math.abs(rate) < 1e-9) return <span className="text-mist/60">Balanced</span>;
  return (
    <span>
      {(Math.abs(rate) * 100).toFixed(3)}%/hr{" "}
      <span className="font-sans text-mist/50">{rate > 0 ? "longs pay" : "shorts pay"}</span>
    </span>
  );
}
