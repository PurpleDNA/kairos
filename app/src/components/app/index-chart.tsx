"use client";
import { useEffect, useRef, useState } from "react";
import { AreaSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useHistory } from "@/lib/use-markets";

const RANGES = [
  { label: "1D", days: 1 },
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
] as const;

const MIST = "#F5EEF1";

/**
 * Index level over time. History is the on-chain formula replayed over
 * CoinGecko prices (/api/history); the live on-chain level is appended as it
 * updates. Rebalances are chain-linked, so the line never jumps.
 */
export function IndexChart({ slug, liveIndex, liveTime }: { slug: string; liveIndex: number | null; liveTime: number | null }) {
  const [days, setDays] = useState<number>(7);
  const { data, error } = useHistory(slug, days);
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Area"> | null>(null);
  const lastTime = useRef<number>(0);

  // Create once.
  useEffect(() => {
    if (!box.current) return;
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim();
    const c = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "rgba(245,238,241,0.45)",
        fontFamily: mono || "monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.03)" },
        horzLines: { color: "rgba(255,255,255,0.04)" },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: "rgba(245,238,241,0.25)", labelBackgroundColor: "#1f1c21" },
        horzLine: { color: "rgba(245,238,241,0.25)", labelBackgroundColor: "#1f1c21" },
      },
      handleScroll: false,
      handleScale: false,
    });
    series.current = c.addSeries(AreaSeries, {
      lineColor: MIST,
      lineWidth: 2,
      topColor: "rgba(245,238,241,0.14)",
      bottomColor: "rgba(245,238,241,0)",
      priceLineColor: "rgba(245,238,241,0.35)",
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
      lastValueVisible: true,
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, []);

  // History.
  useEffect(() => {
    if (!series.current || !data) return;
    const pts = dedupe(data.points);
    series.current.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    lastTime.current = pts.at(-1)?.time ?? 0;
    chart.current?.timeScale().fitContent();
  }, [data]);

  // Live on-chain level.
  useEffect(() => {
    if (!series.current || !data || liveIndex == null || liveTime == null) return;
    if (liveTime <= lastTime.current) return;
    series.current.update({ time: liveTime as UTCTimestamp, value: liveIndex });
    lastTime.current = liveTime;
  }, [liveIndex, liveTime, data]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-3">
        <span className="text-xs text-mist/45">Index level</span>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button key={r.label} onClick={() => setDays(r.days)}
              className={`num rounded-md px-2 py-1 text-[11px] transition-colors ${
                days === r.days ? "bg-white/10 text-mist" : "text-mist/45 hover:text-mist"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="absolute inset-0" />
        {!data && (
          <div className="absolute inset-0 grid place-items-center text-xs text-mist/40">
            {error ? `Chart unavailable: ${error}` : "Replaying the index…"}
          </div>
        )}
      </div>
    </div>
  );
}

/** lightweight-charts needs strictly increasing timestamps. */
function dedupe(points: { time: number; value: number }[]) {
  const out: typeof points = [];
  for (const p of points) {
    if (out.length && p.time <= out[out.length - 1].time) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}
