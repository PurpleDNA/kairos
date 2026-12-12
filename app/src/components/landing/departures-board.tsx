"use client";
// Landing "departures board": one live cell per narrative, Kai at the end looking right.
import Link from "next/link";
import { Kai } from "@/components/kai";
import { CoinGeckoAttribution } from "@/components/coingecko-attribution";
import { Sparkline, downsample } from "@/components/sparkline";
import { fmtIndex, fmtPct, signClass } from "@/lib/format";
import { NARRATIVES } from "@/lib/narratives";
import { useHistory, useNarrativeRows } from "@/lib/use-markets";

function Spark({ slug, up }: { slug: string; up: boolean | null }) {
  const { data } = useHistory(slug, 7);
  const values = data ? downsample(data.points.map((p) => p.value)) : null;
  return (
    <Sparkline
      values={values}
      width={88}
      height={24}
      className={up == null ? "text-ink/40" : up ? "text-long" : "text-short"}
    />
  );
}

export function DeparturesBoard() {
  const { data, error } = useNarrativeRows();
  const rows = data?.rows;

  return (
    <div className="w-full">
      <div className="mb-3 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-ink/50">
        <span>Narratives · now departing</span>
        <span className="flex items-center gap-2">
          <span className={`size-1.5 rounded-full ${rows ? "bg-long" : error ? "bg-short" : "bg-ink/30"}`} />
          {rows ? "Live · devnet" : error ? "Feed offline" : "Connecting"}
        </span>
      </div>
      {/* Wraps for any number of narratives; Kai fills whatever is left of the last row. */}
      <div className="overflow-hidden rounded-2xl border border-ink/10 bg-paper">
       <div className="-mr-px -mb-px flex flex-wrap items-stretch">
        {NARRATIVES.map((n) => {
          const row = rows?.find((r) => r.slug === n.slug);
          const live = row?.live ? row : null;
          const chg = live?.change24h ?? null;
          return (
            <Link
              key={n.slug}
              href={`/app/${n.slug}`}
              data-kai-excite
              className="group flex basis-1/2 flex-col gap-2 border-r border-b border-ink/10 px-4 py-3.5 transition-colors hover:bg-blush/60 sm:basis-1/3 lg:basis-1/4 xl:basis-1/5"
            >
              <span className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-ink/60">
                {n.slug.toUpperCase()}
                <span className="-translate-x-1 opacity-0 transition-[opacity,transform] group-hover:translate-x-0 group-hover:opacity-100" aria-hidden>→</span>
              </span>
              <div className="flex items-baseline justify-between gap-3">
                <span key={live?.market.index} className="num board-flip text-lg font-medium">
                  {live ? fmtIndex(live.market.index) : row ? "soon" : "—"}
                </span>
                <span className={`num text-xs ${signClass(chg)}`}>{live ? fmtPct(chg) : ""}</span>
              </div>
              <Spark slug={n.slug} up={chg == null ? null : chg >= 0} />
            </Link>
          );
        })}
        <div className="flex min-h-24 min-w-24 flex-1 items-center justify-end gap-5 border-r border-b border-ink/10 px-5">
          <span className="hidden min-w-0 truncate font-mono text-[11px] uppercase tracking-[0.14em] text-ink/45 sm:block">
            Next narrative boards when its moment arrives
          </span>
          <div className="roll-in shrink-0">
            <Kai mood="ahead" size={44} excitable className="kai-float" />
          </div>
        </div>
       </div>
      </div>
      <CoinGeckoAttribution className="mt-3 text-right font-mono text-[11px] uppercase tracking-[0.14em] text-ink/50" />
    </div>
  );
}
