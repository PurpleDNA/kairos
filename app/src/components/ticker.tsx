"use client";
// A number that briefly flashes up (long green) or down (short orange) when it changes.
import { useEffect, useRef, useState } from "react";

export function Ticker({
  value,
  format,
  className = "",
}: {
  value: number | null | undefined;
  format: (v: number) => string;
  className?: string;
}) {
  const prev = useRef<number | null | undefined>(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const [n, setN] = useState(0);

  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    if (p == null || value == null || p === value) return;
    setDir(value > p ? "up" : "down");
    setN((k) => k + 1);
  }, [value]);

  return (
    <span
      key={n}
      className={`inline-block rounded-sm ${dir === "up" ? "tick-up" : dir === "down" ? "tick-down" : ""} ${className}`}
    >
      {value == null ? "—" : format(value)}
    </span>
  );
}
