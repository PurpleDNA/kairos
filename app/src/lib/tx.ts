"use client";
// Guards wallet transactions against promises that never settle. Some wallets
// never resolve or reject when the popup is closed instead of "Reject", which
// would leave a button stuck on its loading label forever.
import { useCallback, useRef, useState } from "react";

export class TxAbandoned extends Error {
  constructor(reason: "cancelled" | "timeout") {
    super(reason === "cancelled" ? "Cancelled." : "The wallet didn't respond. Try again.");
    this.name = "TxAbandoned";
  }
}

/**
 * `run(fn)` executes a wallet action with a timeout; `cancel()` releases the
 * button immediately. A transaction the wallet signs late may still land — the
 * caller should refresh state either way.
 */
export function useTx(timeoutMs = 90_000) {
  const [busy, setBusy] = useState(false);
  const abort = useRef<((e: Error) => void) | null>(null);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      setBusy(true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          fn(),
          new Promise<never>((_, reject) => {
            abort.current = reject;
            timer = setTimeout(() => reject(new TxAbandoned("timeout")), timeoutMs);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        abort.current = null;
        setBusy(false);
      }
    },
    [timeoutMs],
  );

  const cancel = useCallback(() => abort.current?.(new TxAbandoned("cancelled")), []);
  return { busy, run, cancel };
}
