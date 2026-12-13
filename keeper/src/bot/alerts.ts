// Kairos Radar alert rules. Pure: (previous state, fresh /api/radar data, now)
// → (alerts to post, next state). No I/O, so every rule is unit-tested.
//
// Anti-spam, per rule:
//   rotation  — a corner change must hold for CONFIRM polls, and an axis only
//               flips sign once it clears a ±DEADBAND band (no flicker at 0%)
//   big move  — fires when the 24h move enters a new ±threshold band
//               (5%, 10%, 15%… or 8%, 16%… for long-tail) and re-arms only
//               after the move fades below 60% of the threshold
//   funding   — fires when the payer side flips, ignoring near-zero rates
//   every rule also has a per-market cooldown

export type Quadrant = "leading" | "cooling" | "lagging" | "turning";

export const QUADRANT_LABEL: Record<Quadrant, string> = {
  leading: "Leading",
  cooling: "Cooling off",
  lagging: "Lagging",
  turning: "Turning up",
};

/** The slice of an /api/radar row the rules need. */
export interface RadarRowLite {
  slug: string;
  name: string;
  category: string;
  index: number;
  fundingRateHourly: number;
  change: { "24h": number | null; "7d": number | null; "30d": number | null };
  breadth: { up: number; total: number };
  contributions: { symbol: string; pts: number }[];
  driverShare: number | null;
}

export interface Sign2 {
  c24: 1 | -1;
  c7: 1 | -1;
}

export interface BotState {
  /** Confirmed quadrant per market, as axis signs. */
  quad: Record<string, Sign2>;
  /** Candidate quadrant waiting for confirmation. */
  pending: Record<string, { q: Quadrant; n: number }>;
  /** Last alerted 24h band per market (0 = re-armed). */
  band: Record<string, number>;
  /** Last confirmed funding payer: 1 longs pay, -1 shorts pay. */
  fund: Record<string, 1 | -1>;
  /** `${rule}:${slug}` → unix ms of last alert. */
  last: Record<string, number>;
  /** UTC date (YYYY-MM-DD) of the last daily digest. */
  digestDay: string | null;
}

export const emptyState = (): BotState => ({ quad: {}, pending: {}, band: {}, fund: {}, last: {}, digestDay: null });

export type Alert =
  | { kind: "rotation"; row: RadarRowLite; from: Quadrant; to: Quadrant }
  | { kind: "move"; row: RadarRowLite; change: number; threshold: number; oneCoin: { symbol: string; share: number } | null }
  | { kind: "funding"; row: RadarRowLite; payer: "longs" | "shorts" };

export const RULES = {
  /** Polls a new quadrant must hold before it is announced. */
  CONFIRM: 2,
  /** An axis must clear ±this to flip sign. */
  DEADBAND: 0.005,
  MOVE: 0.05,
  MOVE_LONG_TAIL: 0.08,
  /** Re-arm the move alert once |24h| falls below this fraction of the threshold. */
  REARM: 0.6,
  /** A move is "one coin" when the top member made at least this share of it. */
  ONE_COIN: 0.6,
  /** Hourly funding below this magnitude counts as zero. */
  FUNDING_EPS: 0.00005,
  COOLDOWN_MS: { rotation: 6 * 3600_000, move: 3 * 3600_000, funding: 6 * 3600_000 },
  DIGEST_HOUR_UTC: 9,
} as const;

export const isLongTail = (row: Pick<RadarRowLite, "category">) => row.category.startsWith("onchain:");

export function quadrantOf(s: Sign2): Quadrant {
  if (s.c7 > 0) return s.c24 > 0 ? "leading" : "cooling";
  return s.c24 > 0 ? "turning" : "lagging";
}

/** Sign with a deadband: inside ±band, keep the previous sign. */
function stickySign(x: number, prev: 1 | -1 | undefined, band: number): 1 | -1 {
  if (x >= band) return 1;
  if (x <= -band) return -1;
  return prev ?? (x >= 0 ? 1 : -1);
}

const cooled = (s: BotState, key: string, now: number, ms: number) => s.last[key] == null || now - s.last[key] >= ms;

export function evaluate(prev: BotState, rows: RadarRowLite[], now: number): { alerts: Alert[]; state: BotState } {
  const s: BotState = structuredClone(prev);
  const alerts: Alert[] = [];

  for (const row of rows) {
    const c24 = row.change["24h"];
    const c7 = row.change["7d"];

    // ── Rotation ──
    if (c24 != null && c7 != null) {
      const old = s.quad[row.slug];
      const next: Sign2 = {
        c24: stickySign(c24, old?.c24, RULES.DEADBAND),
        c7: stickySign(c7, old?.c7, RULES.DEADBAND),
      };
      if (!old) {
        s.quad[row.slug] = next; // first sight: learn, don't announce
      } else {
        const from = quadrantOf(old);
        const to = quadrantOf(next);
        if (to === from) {
          delete s.pending[row.slug];
        } else {
          const p = s.pending[row.slug];
          const n = p?.q === to ? p.n + 1 : 1;
          s.pending[row.slug] = { q: to, n };
          if (n >= RULES.CONFIRM) {
            s.quad[row.slug] = next;
            delete s.pending[row.slug];
            const key = `rotation:${row.slug}`;
            if (cooled(s, key, now, RULES.COOLDOWN_MS.rotation)) {
              s.last[key] = now;
              alerts.push({ kind: "rotation", row, from, to });
            }
          }
        }
      }
    }

    // ── Big move ──
    if (c24 != null) {
      const t = isLongTail(row) ? RULES.MOVE_LONG_TAIL : RULES.MOVE;
      const band = Math.sign(c24) * Math.floor(Math.abs(c24) / t);
      const had = s.band[row.slug] ?? 0;
      if (Math.abs(c24) < t * RULES.REARM) {
        s.band[row.slug] = 0;
      } else if (band !== 0 && (Math.sign(band) !== Math.sign(had) || Math.abs(band) > Math.abs(had))) {
        s.band[row.slug] = band;
        const key = `move:${row.slug}`;
        if (cooled(s, key, now, RULES.COOLDOWN_MS.move)) {
          s.last[key] = now;
          const top = row.contributions[0];
          const oneCoin =
            top && row.driverShare != null && row.driverShare >= RULES.ONE_COIN && Math.sign(top.pts) === Math.sign(c24)
              ? { symbol: top.symbol, share: row.driverShare }
              : null;
          alerts.push({ kind: "move", row, change: c24, threshold: t, oneCoin });
        }
      }
    }

    // ── Funding flip ──
    const f = row.fundingRateHourly;
    if (Math.abs(f) >= RULES.FUNDING_EPS) {
      const payer: 1 | -1 = f > 0 ? 1 : -1;
      const had = s.fund[row.slug];
      s.fund[row.slug] = payer;
      const key = `funding:${row.slug}`;
      if (had != null && had !== payer && cooled(s, key, now, RULES.COOLDOWN_MS.funding)) {
        s.last[key] = now;
        alerts.push({ kind: "funding", row, payer: payer > 0 ? "longs" : "shorts" });
      }
    }
  }

  return { alerts, state: s };
}

/** True once per UTC day, at or after the digest hour. */
export function digestDue(s: BotState, now: number): boolean {
  const d = new Date(now);
  return d.getUTCHours() >= RULES.DIGEST_HOUR_UTC && s.digestDay !== d.toISOString().slice(0, 10);
}

/** Basket change for a rebalance alert. */
export function basketDiff(before: string[], after: string[]) {
  return { added: after.filter((x) => !before.includes(x)), removed: before.filter((x) => !after.includes(x)) };
}
