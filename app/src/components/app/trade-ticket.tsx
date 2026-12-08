"use client";
import { useState } from "react";
import { TxAbandoned, useTx } from "@/lib/tx";
import { Ticker } from "@/components/ticker";
import { useWallet } from "@solana/wallet-adapter-react";
import { liquidationPrice, marketPda, openPosition, positionPda, type MarketView } from "@/lib/kairos";
import { fmtIndex, fmtUsd, fundingSentence, txErrorMessage } from "@/lib/format";
import type { NarrativeDef } from "@/lib/narratives";
import { useApp } from "./app-state";
import { ConnectButton, FaucetButton, MIN_SOL, SolFaucet, TxButton } from "./shell";

const LEVERAGE_STEPS = [2, 5, 10];
export const STALE_COPY = "Prices are catching their breath. Trading resumes when the oracle does.";

export function TradeTicket({ def, market, stale }: { def: NarrativeDef; market: MarketView | null; stale: boolean }) {
  const { program, connected, account, sol, refreshAccount, refreshMarkets, refreshSol, toast, flashKai } = useApp();
  const { publicKey } = useWallet();
  const [isLong, setIsLong] = useState(true);
  const [amount, setAmount] = useState("100");
  const [levIdx, setLevIdx] = useState(1);
  const tx = useTx();

  const steps = LEVERAGE_STEPS.filter((l) => !market || l <= market.maxLeverage);
  const lev = steps[Math.min(levIdx, steps.length - 1)];
  const collateral = Number(amount) || 0;
  const size = collateral * lev;
  const entry = market?.index ?? null;
  const liq = market && entry && size > 0 ? liquidationPrice(isLong, entry, collateral, size, market.maintenance) : null;
  const fee = market ? size * market.fee : null;

  const existing = publicKey
    ? account?.positions.find((p) => p.address === positionPda(marketPda(def.slug), publicKey).toBase58())
    : undefined;
  const sideOi = market ? (isLong ? market.oiLong : market.oiShort) : 0;
  const overCap = market ? sideOi + size > market.maxOiPerSide : false;
  const balance = account?.usdc ?? 0;

  let blocker: string | null = null;
  if (!market) blocker = "Market isn't live yet.";
  else if (stale) blocker = STALE_COPY;
  else if (existing) blocker = "You already hold this narrative. Close it below to open a new one.";
  else if (collateral <= 0) blocker = "Enter an amount.";
  else if (connected && account && collateral > balance) blocker = "Not enough test USDC.";
  else if (overCap) blocker = "Open-interest cap reached for this side.";

  const submit = async () => {
    if (!publicKey || !market) return;
    try {
      await tx.run(() => openPosition(program, publicKey, def.slug, isLong, collateral, lev));
      toast({
        tone: "success",
        title: "You caught the moment.",
        body: `${isLong ? "Riding" : "Fading"} ${def.name} · ${fmtUsd(size)} at ${lev}×`,
      });
      flashKai("hyped");
      await Promise.all([refreshAccount(), refreshMarkets()]);
    } catch (e) {
      if (e instanceof TxAbandoned && e.message === "Cancelled.") return;
      const msg = txErrorMessage(e);
      if (/stale|circuit/i.test(msg)) {
        toast({ tone: "info", title: STALE_COPY, body: msg });
        flashKai("sleep", 6000);
      } else {
        toast({ tone: "error", title: "Transaction failed", body: msg });
        flashKai("rekt");
      }
    } finally {
      refreshAccount();
      refreshSol();
    }
  };

  const verb = isLong ? "Ride" : "Fade";

  return (
    <div className="flex flex-col gap-5 p-4">
      {/* Side */}
      <div className="relative grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1" role="radiogroup" aria-label="Side">
        <span
          aria-hidden
          className={`absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-lg transition-[transform,background-color] duration-300 ease-[cubic-bezier(.3,.9,.3,1.2)] ${
            isLong ? "translate-x-0 bg-long/15" : "translate-x-[calc(100%+4px)] bg-short/15"
          }`}
        />
        {[true, false].map((long) => (
          <button
            key={String(long)}
            role="radio"
            aria-checked={isLong === long}
            data-kai-bounce
            onClick={() => setIsLong(long)}
            className={`press relative z-10 rounded-lg py-2 text-sm font-semibold transition-colors ${
              isLong === long ? (long ? "text-long" : "text-short") : "text-mist/50 hover:text-mist"
            }`}
          >
            {long ? "Long" : "Short"}
          </button>
        ))}
      </div>

      {/* Amount */}
      <label className="block">
        <span className="flex justify-between text-xs text-mist/45">
          <span>Collateral</span>
          {connected && (
            <button type="button" onClick={() => setAmount(String(Math.floor(balance * 100) / 100))}
              className="num hover:text-mist">
              Bal {fmtUsd(balance)}
            </button>
          )}
        </span>
        <span className="mt-1.5 flex items-center rounded-xl border border-white/10 px-3 focus-within:border-pink">
          <input
            type="number"
            inputMode="decimal"
            min={0}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="num w-full bg-transparent py-2.5 text-lg outline-none"
            aria-label="Collateral in USDC"
          />
          <span className="num text-sm text-mist/45">USDC</span>
        </span>
      </label>

      {/* Leverage */}
      <div>
        <div className="flex justify-between text-xs text-mist/45">
          <span>Leverage</span>
          <span className="num text-mist">{lev}×</span>
        </div>
        <input
          type="range"
          min={0}
          max={steps.length - 1}
          step={1}
          value={Math.min(levIdx, steps.length - 1)}
          onChange={(e) => setLevIdx(Number(e.target.value))}
          className="mt-3 w-full accent-mist"
          aria-label="Leverage"
          aria-valuetext={`${lev}x`}
        />
        <div className="num mt-1 flex justify-between text-[11px] text-mist/45">
          {steps.map((s, i) => (
            <button key={s} onClick={() => setLevIdx(i)} className={s === lev ? "text-mist" : "hover:text-mist"}>
              {s}×
            </button>
          ))}
        </div>
      </div>

      {/* Summary */}
      <dl className="space-y-2 border-t border-white/6 pt-4 text-xs">
        <Row k="Position size" v={fmtUsd(size)} />
        <div className="flex justify-between">
          <dt className="text-mist/45">Entry (index)</dt>
          <dd className="num text-mist"><Ticker value={entry} format={(v) => fmtIndex(v)} /></dd>
        </div>
        <Row k="Liquidation price" v={fmtIndex(liq)} />
        <Row k="Open fee" v={fmtUsd(fee)} />
      </dl>
      <p className="rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-mist/70">
        {market ? fundingSentence(market.fundingRateHourly) : "—"}
      </p>

      {/* Action */}
      {!connected ? (
        <ConnectButton primary />
      ) : sol != null && sol < MIN_SOL ? (
        <div className="space-y-2">
          <p className="text-xs text-mist/60">You need a little devnet SOL for transaction fees first.</p>
          <SolFaucet />
        </div>
      ) : account && balance === 0 && !existing ? (
        <FaucetButton primary className="w-full py-3" />
      ) : (
        <TxButton
          tx={tx}
          onClick={submit}
          disabled={!!blocker}
          primary
          data-kai-bounce
          busyLabel="Confirm in wallet… (click to cancel)"
          className="h-12 rounded-xl text-base"
        >
          {verb} {def.name}
        </TxButton>
      )}
      {blocker && connected && <p className="-mt-2 text-center text-xs text-mist/55">{blocker}</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-mist/45">{k}</dt>
      <dd className="num text-mist">{v}</dd>
    </div>
  );
}
