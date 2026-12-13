// Minimal Telegram Bot API client over fetch. The token never leaves this module
// and is never logged.
const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
export const CHANNEL = process.env.TELEGRAM_CHANNEL ?? "";
export const enabled = TOKEN !== "" && CHANNEL !== "";

async function call<T>(method: string, body: Record<string, unknown>, timeoutMs = 15_000): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string; parameters?: { retry_after?: number } };
  if (!json.ok) {
    const retry = json.parameters?.retry_after;
    throw new Error(`telegram ${method}: ${json.description ?? res.status}${retry ? ` (retry after ${retry}s)` : ""}`);
  }
  return json.result;
}

export function send(chatId: string | number, html: string) {
  return call("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
}

export interface Update {
  update_id: number;
  message?: { chat: { id: number; type: string }; text?: string };
}

/** Long poll for commands sent to the bot. */
export function getUpdates(offset: number) {
  return call<Update[]>("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] }, 65_000);
}

export function setCommands() {
  return call("setMyCommands", {
    commands: [
      { command: "radar", description: "Every Kairos narrative, by 24h" },
      { command: "top", description: "Today's leaders and laggards" },
      { command: "movers", description: "Biggest moves across all CoinGecko narratives" },
      { command: "n", description: "One narrative in detail, e.g. /n depin" },
      { command: "help", description: "What this bot does" },
    ],
  });
}

export const getMe = () => call<{ username: string }>("getMe", {});
