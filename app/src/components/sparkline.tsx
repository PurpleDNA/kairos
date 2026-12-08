/** Tiny SVG line. Stroke uses currentColor, so color it with text-long / text-short. */
export function Sparkline({
  values,
  width = 96,
  height = 28,
  strokeWidth = 1.5,
  className = "",
  animate = true,
}: {
  values: number[] | null | undefined;
  width?: number;
  height?: number;
  strokeWidth?: number;
  className?: string;
  animate?: boolean;
}) {
  if (!values || values.length < 2) {
    return (
      <svg width={width} height={height} className={className} aria-hidden>
        <line
          x1="0" x2={width} y1={height / 2} y2={height / 2}
          stroke="currentColor" strokeOpacity="0.2" strokeDasharray="2 3"
        />
      </svg>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = strokeWidth;
  const step = width / (values.length - 1);
  const d = values
    .map((v, i) => {
      const x = i * step;
      const y = pad + (1 - (v - min) / span) * (height - pad * 2);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={`${animate ? "spark-draw" : ""} ${className}`} aria-hidden>
      <path d={d} pathLength={1} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Downsample a long series to roughly `n` points for sparklines. */
export function downsample(values: number[], n = 48) {
  if (values.length <= n) return values;
  const step = (values.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => values[Math.round(i * step)]);
}
