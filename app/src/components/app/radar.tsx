"use client";
// Narrative Radar: which narratives are leading, which are turning, and
// whether a move is broad or one coin carrying the basket.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmtCompactUsd, fmtPct, signClass } from "@/lib/format";
import { QUADRANT_LABEL, quadrant, type Quadrant } from "@/lib/radar";
import { useRadar, type RadarCategory, type RadarRow } from "@/lib/use-markets";

// Brand long/short, used as a diverging pair with a transparent midpoint.
const LONG = "47,214,138";
const SHORT = "255,122,69";

export function Radar() {
  const { data, error } = useRadar();
  const rows = data?.rows ?? null;

  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-5 py-8 md:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl md:text-5xl">Radar</h1>
          <p className="mt-1 max-w-2xl text-sm text-mist/60">
            Where the money is rotating. Every number is computed over each market&rsquo;s on-chain basket with the same
            weights the index uses, from live CoinGecko data.
          </p>
        </div>
        <a
          href="https://t.me/kairosdotbot"
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-white/12 px-4 py-2 text-sm text-mist/80 transition-colors hover:border-pink/60 hover:text-mist"
        >
          Get alerts on Telegram ↗
        </a>
      </div>

      {error && !data && (
        <p className="rounded-2xl border border-white/8 p-5 text-sm text-mist/60">Radar feed is offline: {error}</p>
      )}
      {!data && !error && <RadarSkeleton />}

      {rows && (
        <div className="space-y-10">
          <Headlines rows={rows} />
          <section>
            <SectionTitle
              title="Rotation map"
              sub="Right = up this week. Up = up today. Narratives move clockwise: turning up → leading → cooling off → lagging."
            />
            <RotationMap rows={rows} />
          </section>
          <section>
            <SectionTitle
              title="Narrative pulse"
              sub="Breadth counts basket members up in 24h. Driver is the member that moved the index most. A move is one-coin when a single member made most of it."
            />
            <PulseTable rows={rows} />
          </section>
          {data && <CategoryMovers cats={data.categories} />}
        </div>
      )}
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-0.5 max-w-3xl text-xs text-mist/50">{sub}</p>
    </div>
  );
}

function RadarSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[0.03]" />)}
      </div>
      <div className="h-96 animate-pulse rounded-2xl bg-white/[0.03]" />
    </div>
  );
}

// ── Headlines ──

function Headlines({ rows }: { rows: RadarRow[] }) {
  const by = (f: (r: RadarRow) => number | null) =>
    [...rows].filter((r) => f(r) != null).sort((a, b) => (f(b) as number) - (f(a) as number))[0];
  const today = by((r) => r.change["24h"]);
  const week = by((r) => r.change["7d"]);
  const broad = by((r) => (r.breadth.total ? r.breadth.up / r.breadth.total : null));
  const tiles = [
    { k: "Leading today", r: today, v: today && fmtPct(today.change["24h"]), sign: today?.change["24h"] },
    { k: "Strongest week", r: week, v: week && fmtPct(week.change["7d"]), sign: week?.change["7d"] },
    { k: "Broadest move", r: broad, v: broad && `${broad.breadth.up}/${broad.breadth.total} up`, sign: null },
  ];
  return (
    <div className="stagger grid gap-4 sm:grid-cols-3">
      {tiles.map((t) =>
        t.r ? (
          <Link key={t.k} href={`/app/${t.r.slug}`}
            className="group lift rounded-2xl border border-white/8 bg-white/[0.02] p-5 hover:border-white/16 hover:bg-white/[0.04]">
            <p className="text-[11px] uppercase tracking-[0.12em] text-mist/45">{t.k}</p>
            <p className="mt-2 flex items-center gap-1.5 text-lg font-semibold tracking-[-0.02em]">
              {t.r.name}
              <span className="-translate-x-1 text-mist/50 opacity-0 transition-[opacity,transform] group-hover:translate-x-0 group-hover:opacity-100" aria-hidden>→</span>
            </p>
            <p className={`num mt-0.5 text-sm ${t.sign == null ? "text-mist/70" : signClass(t.sign)}`}>{t.v}</p>
          </Link>
        ) : null,
      )}
    </div>
  );
}

// ── Rotation map (scatter: x = 7d, y = 24h) ──

const W = 760;
const H = 440;
const PAD = { l: 52, r: 24, t: 20, b: 50 };

function niceStep(span: number) {
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
}

function RotationMap({ rows }: { rows: RadarRow[] }) {
  const router = useRouter();
  const [hover, setHover] = useState<string | null>(null);
  const pts = rows.filter((r) => r.change["24h"] != null && r.change["7d"] != null);

  const geo = useMemo(() => {
    const mx = Math.max(0.02, ...pts.map((r) => Math.abs(r.change["7d"] as number))) * 1.18;
    const my = Math.max(0.01, ...pts.map((r) => Math.abs(r.change["24h"] as number))) * 1.25;
    const x = (v: number) => PAD.l + ((v + mx) / (2 * mx)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + ((my - v) / (2 * my)) * (H - PAD.t - PAD.b);
    const ticks = (m: number) => {
      const s = niceStep(2 * m);
      const out: number[] = [];
      for (let v = Math.ceil(-m / s) * s; v <= m + 1e-12; v += s) out.push(+v.toFixed(10));
      return out;
    };

    // Direct labels: try right, left, above, below; drop the label if all collide.
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const labels = pts.map((r) => {
      const cx = x(r.change["7d"] as number);
      const cy = y(r.change["24h"] as number);
      const w = r.name.length * 6.4;
      const cands = [
        { x: cx + 10, y: cy + 4, anchor: "start" as const },
        { x: cx - 10, y: cy + 4, anchor: "end" as const },
        { x: cx, y: cy - 11, anchor: "middle" as const },
        { x: cx, y: cy + 19, anchor: "middle" as const },
        { x: cx + 8, y: cy - 8, anchor: "start" as const },
        { x: cx - 8, y: cy - 8, anchor: "end" as const },
        { x: cx + 8, y: cy + 16, anchor: "start" as const },
        { x: cx - 8, y: cy + 16, anchor: "end" as const },
      ];
      for (const c of cands) {
        const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2;
        const b = { x0: x0 - 2, x1: x0 + w + 2, y0: c.y - 10, y1: c.y + 3 };
        const inside = b.x0 >= PAD.l && b.x1 <= W - PAD.r && b.y0 >= PAD.t && b.y1 <= H - PAD.b;
        const hitsDot = pts.some((o) => {
          const ox = x(o.change["7d"] as number);
          const oy = y(o.change["24h"] as number);
          return ox > b.x0 - 4 && ox < b.x1 + 4 && oy > b.y0 - 4 && oy < b.y1 + 4 && o.slug !== r.slug;
        });
        if (inside && !hitsDot && !boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) {
          boxes.push(b);
          return { slug: r.slug, ...c };
        }
      }
      return { slug: r.slug, x: 0, y: 0, anchor: "start" as const, hidden: true };
    });
    return { x, y, xt: ticks(mx), yt: ticks(my), labels };
  }, [pts]);

  const hovered = pts.find((r) => r.slug === hover) ?? null;
  const corner: { q: Quadrant; x: number; y: number; anchor: "start" | "end" }[] = [
    { q: "turning", x: PAD.l + 8, y: PAD.t + 14, anchor: "start" },
    { q: "leading", x: W - PAD.r - 8, y: PAD.t + 14, anchor: "end" },
    { q: "lagging", x: PAD.l + 8, y: H - PAD.b - 8, anchor: "start" },
    { q: "cooling", x: W - PAD.r - 8, y: H - PAD.b - 8, anchor: "end" },
  ];

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/8 bg-white/[0.02] p-2 sm:p-4">
     <div className="relative min-w-[600px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
        aria-label="Rotation map: each narrative plotted by 7-day change (horizontal) and 24-hour change (vertical).">
        {/* Grid */}
        {geo.xt.map((v) => (
          <g key={`x${v}`}>
            <line x1={geo.x(v)} x2={geo.x(v)} y1={PAD.t} y2={H - PAD.b}
              stroke="currentColor" className={v === 0 ? "text-mist/30" : "text-mist/[0.07]"} strokeWidth={1} />
            <text x={geo.x(v)} y={H - PAD.b + 17} textAnchor="middle" className="num fill-mist/45 text-[11px]">
              {fmtPct(v, 0)}
            </text>
          </g>
        ))}
        {geo.yt.map((v) => (
          <g key={`y${v}`}>
            <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(v)} y2={geo.y(v)}
              stroke="currentColor" className={v === 0 ? "text-mist/30" : "text-mist/[0.07]"} strokeWidth={1} />
            <text x={PAD.l - 8} y={geo.y(v) + 4} textAnchor="end" className="num fill-mist/45 text-[11px]">
              {fmtPct(v, Math.abs(v) < 0.01 && v !== 0 ? 1 : 0)}
            </text>
          </g>
        ))}
        <text x={W - PAD.r} y={H - 4} textAnchor="end" className="fill-mist/40 text-[11px]">7d change →</text>
        <text x={14} y={PAD.t + 4} textAnchor="start" className="fill-mist/40 text-[11px]"
          transform={`rotate(-90 14 ${PAD.t + 4})`} dx={-90}>24h change →</text>

        {/* Quadrant names */}
        {corner.map((c) => (
          <text key={c.q} x={c.x} y={c.y} textAnchor={c.anchor}
            className="fill-mist/25 text-[11px] uppercase tracking-[0.14em]">
            {QUADRANT_LABEL[c.q]}
          </text>
        ))}

        {/* Labels first, dots on top */}
        {geo.labels.map((l) => {
          const r = pts.find((p) => p.slug === l.slug)!;
          if ("hidden" in l && l.hidden && hover !== l.slug) return null;
          return (
            <text key={`l${l.slug}`} x={l.x} y={l.y} textAnchor={l.anchor}
              className={`pointer-events-none text-[11px] ${hover === l.slug ? "fill-mist" : "fill-mist/65"}`}>
              {r.name}
            </text>
          );
        })}
        {pts.map((r) => {
          const cx = geo.x(r.change["7d"] as number);
          const cy = geo.y(r.change["24h"] as number);
          const on = hover === r.slug;
          return (
            <g key={r.slug} className="cursor-pointer" tabIndex={0} role="link"
              aria-label={`${r.name}: ${fmtPct(r.change["7d"])} 7d, ${fmtPct(r.change["24h"])} 24h`}
              onPointerEnter={() => setHover(r.slug)} onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(r.slug)} onBlur={() => setHover(null)}
              onClick={() => router.push(`/app/${r.slug}`)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/app/${r.slug}`)}>
              <circle cx={cx} cy={cy} r={14} fill="transparent" />
              <circle cx={cx} cy={cy} r={on ? 6 : 4.5} stroke="#0B0A0C" strokeWidth={2}
                className={`transition-[r] ${on ? "fill-pink" : "fill-mist"}`} />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <MapTooltip row={hovered} x={geo.x(hovered.change["7d"] as number) / W} y={geo.y(hovered.change["24h"] as number) / H} />
      )}
     </div>
    </div>
  );
}

function MapTooltip({ row, x, y }: { row: RadarRow; x: number; y: number }) {
  const q = quadrant(row.change["24h"] as number, row.change["7d"] as number);
  const left = x > 0.6;
  return (
    <div className="pointer-events-none absolute z-10 w-52 rounded-xl border border-white/10 bg-[#141215] px-3 py-2.5 text-xs shadow-2xl shadow-black/50"
      style={{
        left: `calc(${x * 100}% ${left ? "- 13.5rem" : "+ 1rem"})`,
        top: `calc(${y * 100}% - 2.5rem)`,
      }}>
      <p className="font-medium text-mist">{row.name}</p>
      <p className="text-mist/50">{QUADRANT_LABEL[q]}</p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
        {(["24h", "7d", "30d"] as const).map((h) => (
          <div key={h} className="contents">
            <dt className="text-mist/50">{h}</dt>
            <dd className="num text-right text-mist">{fmtPct(row.change[h])}</dd>
          </div>
        ))}
        <dt className="text-mist/50">Breadth</dt>
        <dd className="num text-right text-mist">{row.breadth.up}/{row.breadth.total} up</dd>
      </dl>
    </div>
  );
}

// ── Pulse table ──

type SortKey = "name" | "24h" | "7d" | "30d" | "breadth" | "turnover" | "funding";

const moveKind = (r: RadarRow) => {
  if (r.driverShare == null) return null;
  if (r.driverShare >= 0.6) return { label: "One-coin", cls: "text-mist/80 border-white/15" };
  if (r.breadth.total && r.breadth.up / r.breadth.total >= 0.6 && r.driverShare < 0.45)
    return { label: "Broad", cls: "text-mist border-white/25" };
  return { label: "Mixed", cls: "text-mist/55 border-white/10" };
};

function heat(v: number | null, max: number) {
  if (v == null || max <= 0) return undefined;
  const a = Math.min(Math.abs(v) / max, 1) * 0.32;
  return { backgroundColor: `rgba(${v >= 0 ? LONG : SHORT},${a.toFixed(3)})` };
}

function PulseTable({ rows }: { rows: RadarRow[] }) {
  const router = useRouter();
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: "24h", desc: true });
  const val = (r: RadarRow, k: SortKey): number | string | null => {
    switch (k) {
      case "name": return r.name;
      case "breadth": return r.breadth.total ? r.breadth.up / r.breadth.total : null;
      case "turnover": return r.turnover;
      case "funding": return r.fundingRateHourly;
      default: return r.change[k];
    }
  };
  const sorted = [...rows].sort((a, b) => {
    const va = val(a, sort.k);
    const vb = val(b, sort.k);
    if (va == null) return 1;
    if (vb == null) return -1;
    const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
    return sort.desc ? -c : c;
  });
  const max = (h: "24h" | "7d" | "30d") => Math.max(0, ...rows.map((r) => Math.abs(r.change[h] ?? 0)));
  const maxes = { "24h": max("24h"), "7d": max("7d"), "30d": max("30d") };

  const th = (k: SortKey, label: string, right = true) => (
    <SortTh k={k} sort={sort} onSort={(k) => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "name" }))} right={right}>
      {label}
    </SortTh>
  );

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/8">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="border-b border-white/8 text-[11px] uppercase tracking-[0.12em] text-mist/45">
          <tr>
            {th("name", "Narrative", false)}
            {th("24h", "24h")}
            {th("7d", "7d")}
            {th("30d", "30d")}
            {th("breadth", "Breadth", false)}
            <th className="px-3 py-2.5 text-left font-normal">Driver (24h)</th>
            {th("turnover", "Turnover")}
            {th("funding", "Funding")}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const kind = moveKind(r);
            const d = r.contributions[0];
            const dm = d && r.members.find((m) => m.symbol === d.symbol);
            return (
              <tr key={r.slug} tabIndex={0}
                onClick={() => router.push(`/app/${r.slug}`)}
                onKeyDown={(e) => e.key === "Enter" && router.push(`/app/${r.slug}`)}
                className="cursor-pointer border-b border-white/[0.05] transition-colors last:border-0 hover:bg-white/[0.04] focus-visible:bg-white/[0.04] focus-visible:outline-none">
                <td className="px-3 py-3">
                  <span className="font-medium text-mist">{r.name}</span>
                  <span className="ml-2 text-xs text-mist/40">
                    {QUADRANT_LABEL[quadrant(r.change["24h"] ?? 0, r.change["7d"] ?? 0)]}
                  </span>
                </td>
                {(["24h", "7d", "30d"] as const).map((h) => (
                  <td key={h} className="num px-3 py-3 text-right text-mist" style={heat(r.change[h], maxes[h])}>
                    {fmtPct(r.change[h], 1)}
                  </td>
                ))}
                <td className="px-3 py-3">
                  <Breadth up={r.breadth.up} total={r.breadth.total} />
                </td>
                <td className="px-3 py-3">
                  {d ? (
                    <span className="flex items-center gap-2">
                      {dm?.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={dm.image} alt="" width={16} height={16} className="size-4 rounded-full" />
                      )}
                      <span className="num text-mist">{d.symbol}</span>
                      <span className={`num text-xs ${signClass(d.pts)}`}>{fmtPct(d.pts, 2).replace("%", " pts")}</span>
                      {kind && (
                        <span className={`ml-auto rounded-md border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] ${kind.cls}`}>
                          {kind.label}
                        </span>
                      )}
                    </span>
                  ) : "—"}
                </td>
                <td className="num px-3 py-3 text-right text-mist/80">{r.turnover == null ? "—" : fmtPct(r.turnover, 1).replace("+", "")}</td>
                <td className="num px-3 py-3 text-right text-mist/80">
                  {Math.abs(r.fundingRateHourly) < 1e-9 ? (
                    <span className="font-sans text-mist/45">Balanced</span>
                  ) : (
                    <>
                      {(Math.abs(r.fundingRateHourly) * 100).toFixed(3)}%
                      <span className="ml-1 font-sans text-xs text-mist/45">{r.fundingRateHourly > 0 ? "longs pay" : "shorts pay"}</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SortTh({ k, sort, onSort, right, children }: {
  k: SortKey;
  sort: { k: SortKey; desc: boolean };
  onSort: (k: SortKey) => void;
  right: boolean;
  children: React.ReactNode;
}) {
  return (
    <th className={`px-3 py-2.5 font-normal ${right ? "text-right" : "text-left"}`}
      aria-sort={sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 uppercase tracking-[0.12em] hover:text-mist ${sort.k === k ? "text-mist" : ""}`}>
        {children}
        <span className="num w-2 text-[10px]">{sort.k === k ? (sort.desc ? "↓" : "↑") : ""}</span>
      </button>
    </th>
  );
}

function Breadth({ up, total }: { up: number; total: number }) {
  if (!total) return <span className="text-mist/40">—</span>;
  return (
    <span className="flex items-center gap-2" title={`${up} of ${total} members up in 24h`}>
      <span className="flex gap-[2px]" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-3 w-1.5 rounded-[1px] ${i < up ? "bg-long" : "bg-white/12"}`} />
        ))}
      </span>
      <span className="num text-xs text-mist/70">{up}/{total}</span>
    </span>
  );
}

// ── Beyond our list: every CoinGecko category ──

function CategoryMovers({ cats }: { cats: { total: number; considered: number; minCap: number; gainers: RadarCategory[]; losers: RadarCategory[] } }) {
  return (
    <section>
      <SectionTitle
        title="Across all of CoinGecko"
        sub={`The biggest 24h movers among ${cats.considered} narrative categories over ${fmtCompactUsd(cats.minCap)} (of ${cats.total} tracked). These are CoinGecko's raw category market caps, which jump when tokens are added. Kairos indexes are chain-linked, so they don't.`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <MoverList title="Rising" items={cats.gainers} />
        <MoverList title="Falling" items={cats.losers} />
      </div>
      <p className="mt-4 text-xs text-mist/50">
        Most of these can&rsquo;t be traded on Kairos yet.{" "}
        <Link href="/#next" className="text-mist/80 underline decoration-mist/25 underline-offset-4 hover:decoration-mist">
          Listing any category is what&rsquo;s next →
        </Link>
      </p>
    </section>
  );
}

function MoverList({ title, items }: { title: string; items: RadarCategory[] }) {
  return (
    <div className="rounded-2xl border border-white/8">
      <p className="border-b border-white/8 px-4 py-2.5 text-[11px] uppercase tracking-[0.12em] text-mist/45">{title}</p>
      <ul>
        {items.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-b border-white/[0.05] px-4 py-2.5 text-sm last:border-0">
            <a href={`https://www.coingecko.com/en/categories/${c.id}`} target="_blank" rel="noreferrer"
              className="min-w-0 flex-1 truncate text-mist hover:underline hover:decoration-mist/30 hover:underline-offset-4">
              {c.name}
            </a>
            {c.slug ? (
              <Link href={`/app/${c.slug}`}
                className="shrink-0 rounded-md bg-pink px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink hover:brightness-110">
                Trade
              </Link>
            ) : null}
            <span className="num w-16 shrink-0 text-right text-xs text-mist/50">{fmtCompactUsd(c.marketCap)}</span>
            <span className={`num w-16 shrink-0 text-right ${signClass(c.change24h)}`}>{fmtPct(c.change24h, 1)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
