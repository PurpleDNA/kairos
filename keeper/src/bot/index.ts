// Kairos Radar Telegram bot.
//   every POLL_MS: fetch the live app's /api/radar (no extra CoinGecko calls,
//                  same numbers as the site) → alert rules → post to the channel
//   09:00 UTC:     daily digest
//   always:        answer /radar /top /movers /n /help in DMs and groups
// Runs inside the keeper process (startBot) so liquidations and rebalances
// post directly, or on its own with `pnpm bot`.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, emptyState, digestDue, type BotState } from "./alerts.ts";
import {
  APP_URL, HELP, alertText, digestText, liquidationText, moversText, narrativeText,
  radarText, rebalanceText, topText, type RadarData,
} from "./format.ts";
import { CHANNEL, enabled, getMe, getUpdates, send, setCommands } from "./telegram.ts";

const POLL_MS = Number(process.env.BOT_POLL_MS ?? 120_000);
const FILE = join(
  process.env.KEEPER_STATE_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "../../state"),
  "bot.json",
);
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "[bot]", ...a);
const errMsg = (e: unknown) => (e as Error)?.message ?? String(e);

function loadState(): BotState {
  try {
    return existsSync(FILE) ? { ...emptyState(), ...JSON.parse(readFileSync(FILE, "utf8")) } : emptyState();
  } catch {
    return emptyState();
  }
}
function saveState(s: BotState) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(s));
}

async function fetchRadar(): Promise<RadarData> {
  const res = await fetch(`${APP_URL}/api/radar`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`/api/radar ${res.status}`);
  const d = (await res.json()) as RadarData;
  if (!Array.isArray(d.rows) || d.rows.length === 0) throw new Error("/api/radar returned no rows");
  return d;
}

/** Post to the channel; never throws (alerts must not break the keeper). */
export async function post(html: string) {
  if (!enabled) return;
  try {
    await send(CHANNEL, html);
  } catch (e) {
    log("post failed:", errMsg(e));
  }
}

export const notifyLiquidation = (e: Parameters<typeof liquidationText>[0]) => post(liquidationText(e));
export const notifyRebalance = (e: Parameters<typeof rebalanceText>[0]) => post(rebalanceText(e));

async function alertLoop() {
  for (;;) {
    const started = Date.now();
    try {
      const data = await fetchRadar();
      const prev = loadState();
      const { alerts, state } = evaluate(prev, data.rows, Date.now());
      if (digestDue(state, Date.now())) {
        state.digestDay = new Date().toISOString().slice(0, 10);
        log("digest");
        await post(digestText(data));
      }
      saveState(state); // before posting: a crash mid-send must not re-fire on restart
      for (const a of alerts) {
        log(`alert ${a.kind} ${a.row.slug}`);
        await post(alertText(a));
      }
    } catch (e) {
      log("poll failed:", errMsg(e));
    }
    await new Promise((r) => setTimeout(r, Math.max(0, POLL_MS - (Date.now() - started))));
  }
}

function findRow(d: RadarData, q: string) {
  const k = q.trim().toLowerCase().replace(/\s+/g, "-");
  if (!k) return null;
  const name = (r: RadarData["rows"][number]) => r.name.toLowerCase().replace(/\s+/g, "-");
  return (
    d.rows.find((r) => r.slug === k || name(r) === k) ??
    d.rows.find((r) => r.slug.startsWith(k) || name(r).startsWith(k)) ??
    d.rows.find((r) => r.slug.includes(k) || name(r).includes(k)) ??
    null
  );
}

async function reply(text: string): Promise<string> {
  const [cmdRaw, ...rest] = text.trim().split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@.*$/, ""); // "/radar@KairosBot" in groups
  if (cmd === "/start" || cmd === "/help") return HELP;
  if (!["/radar", "/top", "/movers", "/n"].includes(cmd)) return "";
  const d = await fetchRadar();
  if (cmd === "/radar") return radarText(d);
  if (cmd === "/top") return topText(d);
  if (cmd === "/movers") return moversText(d);
  const row = findRow(d, rest.join(" "));
  return row
    ? narrativeText(row)
    : `Which narrative? Try one of:\n${d.rows.map((r) => `<code>/n ${r.slug}</code>`).join("\n")}`;
}

async function commandLoop() {
  let offset = 0;
  for (;;) {
    try {
      for (const u of await getUpdates(offset)) {
        offset = u.update_id + 1;
        const m = u.message;
        if (!m?.text?.startsWith("/")) continue;
        try {
          const out = await reply(m.text);
          if (out) await send(m.chat.id, out);
        } catch (e) {
          log("command failed:", errMsg(e));
          await send(m.chat.id, "Radar is catching its breath, try again in a minute.").catch(() => {});
        }
      }
    } catch (e) {
      log("getUpdates failed:", errMsg(e));
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}

/** Start the bot in the background. No-op without TELEGRAM_BOT_TOKEN + TELEGRAM_CHANNEL. */
export function startBot() {
  if (!enabled) {
    console.log("telegram bot off (set TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL to enable)");
    return;
  }
  getMe()
    .then((me) => log(`@${me.username} → ${CHANNEL}, radar every ${POLL_MS / 1000}s from ${APP_URL}`))
    .catch((e) => log("getMe failed:", errMsg(e)));
  setCommands().catch((e) => log("setMyCommands failed:", errMsg(e)));
  void alertLoop();
  void commandLoop();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) startBot();
