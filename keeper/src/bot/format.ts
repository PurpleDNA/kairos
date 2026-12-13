// Telegram message text (HTML parse mode). Every message ends with the
// CoinGecko attribution the hackathon requires.
import { QUADRANT_LABEL, isLongTail, type Alert, type RadarRowLite } from "./alerts.ts";

export const APP_URL = (process.env.KAIROS_APP_URL ?? "https://kairos-seven-gamma.vercel.app").replace(/\/$/, "");

export interface RadarCategory {
  id: string;
  name: string;
  change24h: number;
  marketCap: number;
  slug: string | null;
}
export interface RadarData {
  rows: (RadarRowLite & { breadth7d: { up: number; total: number }; turnover: number | null })[];
  categories: { total: number; considered: number; gainers: RadarCategory[]; losers: RadarCategory[] };
  ts: number;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const pct = (x: number | null | undefined, d = 1) => {
  if (x == null) return "—";
  const v = Math.abs(x * 100).toFixed(d);
  return Number(v) === 0 ? `${v}%` : `${x > 0 ? "+" : "−"}${v}%`;
};
const usd = (x: number) =>
  x >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(0)}M` : `$${x.toFixed(0)}`;

const FOOTER = `\n\n<i>Data by <a href="https://www.coingecko.com/en/api">CoinGecko API</a></i>`;
const trade = (slug: string) => `<a href="${APP_URL}/app/${slug}">Trade →</a>`;
const radarLink = `<a href="${APP_URL}/app/radar">Radar →</a>`;
const tag = (r: Pick<RadarRowLite, "category">) => (isLongTail(r) ? " <i>(long tail)</i>" : "");
const breadth = (r: RadarRowLite) => `${r.breadth.up}/${r.breadth.total} up`;

const QUAD_EMOJI = { leading: "🟢", cooling: "🟠", turning: "🔵", lagging: "🔴" } as const;

export function alertText(a: Alert): string {
  const r = a.row;
  const name = `<b>${esc(r.name)}</b>${tag(r)}`;
  switch (a.kind) {
    case "rotation":
      return (
        `🔄 ${name} rotated: ${QUAD_EMOJI[a.from]} ${QUADRANT_LABEL[a.from]} → ${QUAD_EMOJI[a.to]} <b>${QUADRANT_LABEL[a.to]}</b>\n` +
        `24h ${pct(r.change["24h"])} · 7d ${pct(r.change["7d"])} · ${breadth(r)}\n` +
        `${trade(r.slug)}` +
        FOOTER
      );
    case "move": {
      const up = a.change > 0;
      const head = `${up ? "🚀" : "📉"} ${name} ${pct(a.change)} in 24h`;
      const why = a.oneCoin
        ? `⚠️ One-coin move: <b>${esc(a.oneCoin.symbol)}</b> made ${Math.round(a.oneCoin.share * 100)}% of it`
        : `Broad: ${breadth(r)}`;
      const top = r.contributions
        .slice(0, 3)
        .map((c) => `${esc(c.symbol)} ${pct(c.pts, 2)}`)
        .join(" · ");
      return `${head}\n${why}\nTop drivers: ${top}\n${trade(r.slug)}` + FOOTER;
    }
    case "funding":
      return (
        `💸 Funding flipped on ${name}: <b>${a.payer === "longs" ? "longs now pay shorts" : "shorts now pay longs"}</b>\n` +
        `Rate ${(Math.abs(r.fundingRateHourly) * 100).toFixed(3)}%/h — the crowd switched sides.\n` +
        `${trade(r.slug)}` +
        FOOTER
      );
  }
}

export function liquidationText(e: { slug: string; name: string; isLong: boolean; leverage: number; size: number }) {
  return (
    `💥 Liquidation on <b>${esc(e.name)}</b>: a ${e.leverage.toFixed(1)}× <b>${e.isLong ? "long" : "short"}</b> ` +
    `(${usd(e.size)} notional) fell below maintenance margin and was closed by the keeper.\n` +
    `${trade(e.slug)}` +
    FOOTER
  );
}

export function rebalanceText(e: { slug: string; name: string; added: string[]; removed: string[]; members: string[] }) {
  const changes =
    e.added.length || e.removed.length
      ? [...e.added.map((s) => `+${esc(s)}`), ...e.removed.map((s) => `−${esc(s)}`)].join(" ")
      : "same members, weights refreshed";
  return (
    `⚖️ <b>${esc(e.name)}</b> rebalanced: ${changes}\n` +
    `Basket: ${e.members.map(esc).join(" ")}\n` +
    `Chain-linked, so the index doesn't jump. ${trade(e.slug)}` +
    FOOTER
  );
}

const line = (r: RadarRowLite) =>
  `${QUAD_EMOJI[quad(r)]} <a href="${APP_URL}/app/${r.slug}">${esc(r.name)}</a>  ${pct(r.change["24h"])} · 7d ${pct(r.change["7d"])}`;

function quad(r: RadarRowLite) {
  const c24 = r.change["24h"] ?? 0;
  const c7 = r.change["7d"] ?? 0;
  return c7 >= 0 ? (c24 >= 0 ? "leading" : "cooling") : c24 >= 0 ? "turning" : "lagging";
}

const by24 = (rows: RadarRowLite[]) => [...rows].filter((r) => r.change["24h"] != null).sort((a, b) => b.change["24h"]! - a.change["24h"]!);

export function radarText(d: RadarData): string {
  return `📡 <b>Kairos Radar</b>, by 24h\n\n${by24(d.rows).map(line).join("\n")}\n\n🟢 Leading 🟠 Cooling off 🔵 Turning up 🔴 Lagging\n${radarLink}` + FOOTER;
}

export function topText(d: RadarData): string {
  const s = by24(d.rows);
  return (
    `🏁 <b>Today's leaders</b>\n${s.slice(0, 3).map(line).join("\n")}\n\n` +
    `<b>Laggards</b>\n${s.slice(-3).reverse().map(line).join("\n")}\n${radarLink}` +
    FOOTER
  );
}

const catLine = (c: RadarCategory) =>
  `${pct(c.change24h)}  ${esc(c.name)} <i>(${usd(c.marketCap)})</i>${c.slug ? ` · <a href="${APP_URL}/app/${c.slug}">on Kairos</a>` : ""}`;

export function moversText(d: RadarData): string {
  return (
    `🌐 <b>Across all ${d.categories.considered} CoinGecko narratives</b> (24h, market cap ≥ $50M)\n\n` +
    `<b>Gainers</b>\n${d.categories.gainers.slice(0, 5).map(catLine).join("\n")}\n\n` +
    `<b>Losers</b>\n${d.categories.losers.slice(0, 5).map(catLine).join("\n")}\n\n` +
    `Want one listed? <a href="${APP_URL}/#next">What's next →</a>` +
    FOOTER
  );
}

export function narrativeText(r: RadarData["rows"][number]): string {
  const drivers = r.contributions.slice(0, 5).map((c) => `${esc(c.symbol)} ${pct(c.pts, 2)}`).join(" · ");
  return (
    `${QUAD_EMOJI[quad(r)]} <b>${esc(r.name)}</b>${tag(r)} · index ${r.index.toFixed(2)}\n` +
    `24h ${pct(r.change["24h"])} · 7d ${pct(r.change["7d"])} · 30d ${pct(r.change["30d"])}\n` +
    `Breadth ${breadth(r)} (7d ${r.breadth7d.up}/${r.breadth7d.total})` +
    (r.driverShare != null ? ` · top coin ${Math.round(r.driverShare * 100)}% of the move` : "") +
    `\nDrivers: ${drivers || "—"}\n` +
    `Funding ${Math.abs(r.fundingRateHourly) < 1e-9 ? "flat" : `${(r.fundingRateHourly * 100).toFixed(3)}%/h`}` +
    (r.turnover != null ? ` · turnover ${(r.turnover * 100).toFixed(1)}%` : "") +
    `\n${trade(r.slug)}` +
    FOOTER
  );
}

export function digestText(d: RadarData): string {
  const s = by24(d.rows);
  const week = [...d.rows].filter((r) => r.change["7d"] != null).sort((a, b) => b.change["7d"]! - a.change["7d"]!)[0];
  const broad = [...d.rows].sort((a, b) => b.breadth.up / (b.breadth.total || 1) - a.breadth.up / (a.breadth.total || 1))[0];
  const unlisted = d.categories.gainers.filter((c) => !c.slug).slice(0, 3);
  return (
    `☀️ <b>Kairos daily</b>, ${new Date(d.ts).toUTCString().slice(0, 16)}\n\n` +
    `<b>Leading:</b> ${s[0] ? `${esc(s[0].name)} ${pct(s[0].change["24h"])}` : "—"}\n` +
    `<b>Lagging:</b> ${s.at(-1) ? `${esc(s.at(-1)!.name)} ${pct(s.at(-1)!.change["24h"])}` : "—"}\n` +
    `<b>Strongest week:</b> ${week ? `${esc(week.name)} ${pct(week.change["7d"])}` : "—"}\n` +
    `<b>Broadest:</b> ${broad ? `${esc(broad.name)} (${breadth(broad)})` : "—"}\n\n` +
    `<b>Hot outside Kairos:</b> ${unlisted.map((c) => `${esc(c.name)} ${pct(c.change24h)}`).join(" · ") || "—"}\n\n` +
    `${radarLink}` +
    FOOTER
  );
}

export const HELP =
  `📡 <b>Kairos Radar bot</b>: narrative rotation alerts for <a href="${APP_URL}">Kairos</a>, perps on crypto narratives.\n\n` +
  `/radar: every Kairos narrative, by 24h\n` +
  `/top: today's leaders and laggards\n` +
  `/movers: biggest moves across all CoinGecko narratives\n` +
  `/n &lt;name&gt;: one narrative in detail (e.g. /n depin)\n\n` +
  `Alerts (rotations, big moves, funding flips, liquidations, rebalances) post to the channel.` +
  FOOTER;
