"use client";
import Link from "next/link";
import { TxAbandoned, useTx } from "@/lib/tx";
import { Ticker } from "@/components/ticker";
import { useWallet } from "@solana/wallet-adapter-react";
import { closePosition, liquidationPrice, positionPnl, type PositionView } from "@/lib/kairos";
import { fmtIndex, fmtPct, fmtSignedUsd, fmtUsd, signClass, txErrorMessage } from "@/lib/format";
import { SLUG_BY_MARKET } from "@/lib/use-markets";
import { useApp } from "./app-state";
import { ConnectButton, TxButton } from "./shell";

export function PositionsTable({ highlightSlug }: { highlightSlug?: string }) {
  const { connected, account, markets } = useApp();

  if (!connected) {
    return (
      <Empty>
        <p>Connect a wallet to see your positions.</p>
        <div className="mt-4 w-44"><ConnectButton /></div>
      </Empty>
    );
  }
  if (!account) return <Empty><p className="animate-pulse">Loading positions…</p></Empty>;
  if (account.positions.length === 0) {
    return (
      <Empty>
        <p>No positions yet. Every narrative has its moment — pick one.</p>
        {!highlightSlug && (
          <Link href="/app" className="mt-4 rounded-lg border border-white/12 px-3 py-2 text-sm hover:bg-white/5">
            Browse narratives
          </Link>
        )}
      </Empty>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs text-mist/45">
            {["Market", "Side", "Size", "Entry", "Mark", "Liq. price", "PnL", ""].map((h, i) => (
              <th key={i} className={`px-4 py-2.5 font-normal ${i >= 2 && i <= 6 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {account.positions.map((p) => {
            const def = SLUG_BY_MARKET[p.market];
            const m = def ? markets?.[def.slug] ?? null : null;
            return <PositionRow key={p.address} p={p} slug={def?.slug} name={def?.name ?? "Unknown"} m={m} highlight={def?.slug === highlightSlug} />;
          })}
        </tbody>
      </table>
    </div>
  );
}

function PositionRow({
  p, slug, name, m, highlight,
}: {
  p: PositionView;
  slug?: string;
  name: string;
  m: Parameters<typeof positionPnl>[1] | null;
  highlight: boolean;
}) {
  const { program, refreshAccount, refreshMarkets, toast, flashKai, markClosing } = useApp();
  const { publicKey } = useWallet();
  const tx = useTx();
  const r = m ? positionPnl(p, m) : null;
  const net = r ? r.pnl - r.funding : null;
  const liq = m ? liquidationPrice(p.isLong, p.entry, p.collateral, p.size, m.maintenance) : null;

  const close = async () => {
    if (!publicKey || !slug) return;
    markClosing(p.address);
    try {
      await tx.run(() => closePosition(program, publicKey, slug));
      toast({
        tone: "success",
        title: `Closed ${name}`,
        body: net != null ? `Realised ${fmtSignedUsd(net)} (${fmtPct(r!.pnlPct)})` : undefined,
      });
      if (net != null && net > 0) flashKai("hyped");
      await Promise.all([refreshAccount(), refreshMarkets()]);
    } catch (e) {
      if (!(e instanceof TxAbandoned && e.message === "Cancelled.")) {
        toast({ tone: "error", title: "Close failed", body: txErrorMessage(e) });
        flashKai("rekt");
      }
    } finally {
      refreshAccount();
    }
  };

  return (
    <tr className={`toast-in border-t border-white/6 transition-colors hover:bg-white/[0.04] ${highlight ? "bg-white/[0.03]" : ""}`}>
      <td className="px-4 py-3">
        {slug ? <Link href={`/app/${slug}`} className="font-medium hover:underline">{name}</Link> : name}
      </td>
      <td className="px-4 py-3">
        <span className={`num rounded-full px-2 py-0.5 text-xs ${p.isLong ? "bg-long/15 text-long" : "bg-short/15 text-short"}`}>
          {p.isLong ? "LONG" : "SHORT"} {p.leverage.toFixed(0)}×
        </span>
      </td>
      <td className="num px-4 py-3 text-right">{fmtUsd(p.size)}</td>
      <td className="num px-4 py-3 text-right">{fmtIndex(p.entry)}</td>
      <td className="num px-4 py-3 text-right"><Ticker value={m?.index} format={(v) => fmtIndex(v)} /></td>
      <td className="num px-4 py-3 text-right text-mist/70">{fmtIndex(liq)}</td>
      <td className={`num px-4 py-3 text-right ${signClass(net)}`}>
        <Ticker value={net} format={(v) => fmtSignedUsd(v)} />
        <span className="ml-1.5 text-xs opacity-75">{r ? fmtPct(r.pnlPct) : ""}</span>
      </td>
      <td className="px-4 py-3 text-right">
        <TxButton tx={tx} onClick={close} disabled={!slug} busyLabel="Closing… (cancel)" className="px-3 py-1.5 text-xs">
          Close
        </TxButton>
      </td>
    </tr>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col items-center justify-center px-4 py-12 text-center text-sm text-mist/55">{children}</div>;
}
