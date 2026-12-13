"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Kai, type KaiMood } from "@/components/kai";
import { faucet } from "@/lib/kairos";
import { fmtUsd, shortAddr, txErrorMessage } from "@/lib/format";
import { isStale } from "@/lib/use-markets";
import { TxAbandoned, useTx } from "@/lib/tx";
import { Ticker } from "@/components/ticker";
import { CoinGeckoAttribution } from "@/components/coingecko-attribution";
import { AppStateProvider, useApp } from "./app-state";

export function AppShell({ children }: { children: ReactNode }) {
  // useKairos() builds a read-only program with a random dummy keypair during
  // render, so everything that reads app state streams in behind this boundary.
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-void text-mist [color-scheme:dark]">
      <aside className="hidden h-screen w-56 shrink-0 flex-col border-r border-white/8 px-4 py-5 md:flex">
        <span className="flex items-center gap-2 px-2 text-xl font-semibold tracking-[-0.04em]">
          <Kai mood="ahead" size={30} />
          kairos
        </span>
      </aside>
      <div className="flex-1" />
    </div>
  );
}

function AppShellInner({ children }: { children: ReactNode }) {
  return (
    <AppStateProvider>
      <div className="flex min-h-screen bg-void text-mist [color-scheme:dark]">
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-white/8 px-4 py-5 md:flex">
          <Link href="/" className="flex items-center gap-2 px-2 text-xl font-semibold tracking-[-0.04em]">
            <Suspense fallback={<Kai mood="ahead" size={30} />}>
              <ShellKai size={30} />
            </Suspense>
            kairos
          </Link>
          <Suspense fallback={<nav className="mt-8" />}>
            <Nav />
          </Suspense>
          <div className="mt-auto">
            <WalletPanel />
            <CoinGeckoAttribution className="mt-3 px-1 text-[11px] text-mist/45" />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile top bar */}
          <header className="flex items-center justify-between border-b border-white/8 px-4 py-3 md:hidden">
            <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-[-0.04em]">
              <Suspense fallback={<Kai mood="ahead" size={26} />}>
                <ShellKai size={26} />
              </Suspense>
              kairos
            </Link>
            <ConnectButton compact />
          </header>
          <Suspense fallback={null}>
            <Nav mobile />
          </Suspense>
          <main className="min-w-0 flex-1">{children}</main>
          <footer className="border-t border-white/8 px-4 py-3 md:hidden">
            <CoinGeckoAttribution className="text-[11px] text-mist/45" />
          </footer>
        </div>
      </div>
      <Toasts />
    </AppStateProvider>
  );
}

/** The app's one Kai. Sleeps when the market on screen (or every market) has a stale oracle. */
function ShellKai({ size }: { size: number }) {
  const { kaiFlash, markets, now } = useApp();
  const pathname = usePathname();
  const slug = pathname.match(/^\/app\/([^/]+)$/)?.[1];
  let mood: KaiMood = "ahead";
  if (markets && now) {
    if (slug && slug !== "positions" && slug !== "radar") {
      if (isStale(markets[slug], now)) mood = "sleep";
    } else {
      const live = Object.values(markets).filter(Boolean);
      if (live.length > 0 && live.every((m) => isStale(m, now))) mood = "sleep";
    }
  }
  return <Kai mood={kaiFlash ?? mood} size={size} />;
}

function Nav({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { account } = useApp();
  const open = account?.positions.length ?? 0;
  const items = [
    { href: "/app", label: "Narratives", active: pathname === "/app" || (pathname.startsWith("/app/") && !/^\/app\/(positions|radar)/.test(pathname)) },
    { href: "/app/radar", label: "Radar", active: pathname.startsWith("/app/radar") },
    { href: "/app/positions", label: "Positions", active: pathname.startsWith("/app/positions"), badge: open || null },
  ];
  if (mobile) {
    return (
      <nav className="flex gap-1 border-b border-white/8 px-3 py-2 md:hidden">
        {items.map((i) => (
          <Link key={i.href} href={i.href}
            className={`rounded-lg px-3 py-1.5 text-sm ${i.active ? "bg-white/8 text-mist" : "text-mist/60"}`}>
            {i.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav className="mt-8 flex flex-col gap-1">
      {items.map((i) => (
        <Link key={i.href} href={i.href}
          className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
            i.active ? "bg-white/8 text-mist" : "text-mist/60 hover:bg-white/4 hover:text-mist"
          }`}>
          {i.label}
          {i.badge && <span className="num rounded-full bg-white/10 px-1.5 text-[11px]">{i.badge}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function ConnectButton({ compact = false, primary = false }: { compact?: boolean; primary?: boolean }) {
  const { publicKey, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();
  if (publicKey) {
    return (
      <button onClick={() => disconnect()} title="Disconnect"
        className="press num group w-full rounded-lg border border-white/10 px-3 py-2 text-left text-xs text-mist/80 hover:border-white/20">
        <span className="group-hover:hidden">{shortAddr(publicKey.toBase58())}</span>
        <span className="hidden font-sans group-hover:inline">Disconnect</span>
      </button>
    );
  }
  return (
    <button onClick={() => setVisible(true)} disabled={connecting}
      className={`press rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
        compact ? "" : "w-full"
      } ${primary ? "bg-pink text-ink hover:brightness-110" : "border border-white/12 text-mist hover:bg-white/5"}`}>
      {connecting ? "Connecting…" : "Connect wallet"}
    </button>
  );
}

export const SOL_FAUCET_URL = "https://faucet.solana.com";
/** Below this, a wallet can't reliably pay devnet fees + account rent. */
export const MIN_SOL = 0.01;

export function FaucetButton({ primary = false, className = "" }: { primary?: boolean; className?: string }) {
  const { program, refreshAccount, toast, flashKai } = useApp();
  const { publicKey } = useWallet();
  const tx = useTx();
  if (!publicKey) return null;
  const run = async () => {
    try {
      await tx.run(() => faucet(program, publicKey));
      toast({ tone: "success", title: "Devnet USDC landed.", body: "Pick a narrative." });
      flashKai("hyped", 2500);
    } catch (e) {
      if (e instanceof TxAbandoned && e.message === "Cancelled.") return;
      toast({ tone: "error", title: "Mint failed", body: txErrorMessage(e) });
    } finally {
      refreshAccount();
    }
  };
  return (
    <TxButton tx={tx} onClick={run} primary={primary} className={className} busyLabel="Minting… (click to cancel)">
      Get devnet USDC
    </TxButton>
  );
}

/** Devnet SOL for fees: the official faucet first, in-app airdrop as a fallback. */
export function SolFaucet({ compact = false }: { compact?: boolean }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { refreshSol, toast } = useApp();
  const tx = useTx(45_000);
  if (!publicKey) return null;
  const airdrop = async () => {
    try {
      await tx.run(async () => {
        const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
        const bh = await connection.getLatestBlockhash();
        await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
      });
      toast({ tone: "success", title: "1 devnet SOL airdropped." });
    } catch (e) {
      if (e instanceof TxAbandoned && e.message === "Cancelled.") return;
      const msg = txErrorMessage(e);
      toast({
        tone: "error",
        title: "Airdrop refused",
        body: /429|limit|Too Many/i.test(msg)
          ? "The devnet RPC is rate-limiting airdrops. Use faucet.solana.com instead."
          : msg,
      });
    } finally {
      refreshSol();
    }
  };
  return (
    <div className={`flex ${compact ? "flex-col" : "flex-col sm:flex-row"} gap-2`}>
      <a
        href={SOL_FAUCET_URL}
        target="_blank"
        rel="noreferrer"
        onClick={() => {
          navigator.clipboard?.writeText(publicKey.toBase58()).catch(() => {});
          toast({ tone: "info", title: "Address copied", body: "Paste it into the faucet, then come back." });
        }}
        className="press flex-1 rounded-lg bg-pink px-3 py-2 text-center text-sm font-semibold text-ink transition-[filter] hover:brightness-110"
      >
        Get devnet SOL ↗
      </a>
      <TxButton tx={tx} onClick={airdrop} className="flex-1" busyLabel="Airdropping… (cancel)">
        Airdrop in app
      </TxButton>
    </div>
  );
}

/** A button bound to a useTx(); while busy, clicking it releases a stuck wallet prompt. */
export function TxButton({
  tx, onClick, primary = false, className = "", busyLabel, disabled, children, ...rest
}: {
  tx: ReturnType<typeof useTx>;
  onClick: () => void;
  primary?: boolean;
  className?: string;
  busyLabel: string;
  disabled?: boolean;
  children: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "children">) {
  return (
    <button
      {...rest}
      onClick={tx.busy ? tx.cancel : onClick}
      disabled={disabled && !tx.busy}
      title={tx.busy ? "Stuck? Click to cancel." : rest.title}
      className={`press rounded-lg px-3 py-2 text-sm font-semibold transition-[filter,background-color,opacity] disabled:cursor-not-allowed disabled:opacity-40 ${
        primary ? "bg-pink text-ink hover:brightness-110" : "border border-white/12 text-mist hover:bg-white/5"
      } ${tx.busy ? "animate-pulse" : ""} ${className}`}
    >
      {tx.busy ? busyLabel : children}
    </button>
  );
}

function WalletPanel() {
  const { account, connected, sol } = useApp();
  const lowSol = sol != null && sol < MIN_SOL;
  return (
    <div className="space-y-2">
      {connected && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/8 bg-white/8">
          <div className="bg-void px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.12em] text-mist/45">USDC</p>
            <p className="num mt-0.5 text-sm"><Ticker value={account?.usdc ?? null} format={(v) => fmtUsd(v)} /></p>
          </div>
          <div className="bg-void px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.12em] text-mist/45">SOL</p>
            <p className={`num mt-0.5 text-sm ${lowSol ? "text-short" : ""}`}>{sol == null ? "—" : sol.toFixed(3)}</p>
          </div>
        </div>
      )}
      {connected && lowSol && <SolFaucet compact />}
      {connected && !lowSol && <FaucetButton className="w-full" />}
      <ConnectButton />
    </div>
  );
}

function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id}
          className="toast-in pointer-events-auto flex items-start gap-3 rounded-xl border border-white/10 bg-[#141215] px-4 py-3 text-mist shadow-2xl shadow-black/50">
          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${
            t.tone === "success" ? "bg-pink" : t.tone === "error" ? "bg-short" : "bg-mist/40"}`} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{t.title}</p>
            {t.body && <p className="mt-0.5 break-words text-xs text-mist/60">{t.body}</p>}
          </div>
          <button onClick={() => dismiss(t.id)} className="text-mist/40 hover:text-mist" aria-label="Dismiss">×</button>
        </div>
      ))}
    </div>
  );
}
