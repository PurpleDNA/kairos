// Number formatting for the UI. Everything here ends up in Geist Mono.

const MINUS = "−";

export function fmtIndex(x: number | null | undefined, digits = 2) {
  if (x == null || !Number.isFinite(x)) return "—";
  return x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtUsd(x: number | null | undefined, digits = 2) {
  if (x == null || !Number.isFinite(x)) return "—";
  const s = Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${x < 0 ? MINUS : ""}$${s}`;
}

export function fmtCompactUsd(x: number | null | undefined) {
  if (x == null || !Number.isFinite(x)) return "—";
  return "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(x);
}

/** Signed percentage from a fraction: 0.1842 → "+18.42%". */
export function fmtPct(x: number | null | undefined, digits = 2) {
  if (x == null || !Number.isFinite(x)) return "—";
  const v = (Math.abs(x) * 100).toFixed(digits);
  if (Number(v) === 0) return `${(0).toFixed(digits)}%`;
  return `${x < 0 ? MINUS : "+"}${v}%`;
}

export function fmtSignedUsd(x: number | null | undefined) {
  if (x == null || !Number.isFinite(x)) return "—";
  return `${x < 0 ? MINUS : "+"}$${Math.abs(x).toFixed(2)}`;
}

export const shortAddr = (a: string, n = 4) => `${a.slice(0, n)}…${a.slice(-n)}`;

/** Text color for a signed value. Pink never means profit/loss. */
export const signClass = (x: number | null | undefined) =>
  x == null || x === 0 || !Number.isFinite(x) ? "text-current opacity-70" : x > 0 ? "text-long" : "text-short";

/** "Shorts are paying longs 0.01%/hr" — funding in plain English. */
export function fundingSentence(rateHourly: number) {
  const pct = `${(Math.abs(rateHourly) * 100).toFixed(3)}%/hr`;
  if (Math.abs(rateHourly) < 1e-9) return "Funding is balanced — nobody is paying right now.";
  return rateHourly > 0 ? `Longs are paying shorts ${pct}` : `Shorts are paying longs ${pct}`;
}

export function fmtAge(secs: number) {
  if (secs < 60) return `${Math.max(0, Math.floor(secs))}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  return `${Math.floor(secs / 3600)}h ago`;
}

/** Turn an Anchor/wallet error into something a human can read. */
export function txErrorMessage(e: unknown): string {
  const err = e as { error?: { errorMessage?: string }; message?: string };
  const msg = err?.error?.errorMessage ?? err?.message ?? String(e);
  if (/User rejected/i.test(msg)) return "You rejected the transaction.";
  const m = msg.match(/Error Message: ([^.]+\.?)/);
  return m ? m[1] : msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}
