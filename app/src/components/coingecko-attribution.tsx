/** Required by the CoinGecko API terms: every screen showing market data carries "Data by CoinGecko API". */
export function CoinGeckoAttribution({ className = "" }: { className?: string }) {
  return (
    <p className={className}>
      Data by{" "}
      <a
        href="https://www.coingecko.com/en/api"
        target="_blank"
        rel="noreferrer"
        className="underline decoration-current/30 underline-offset-4 hover:decoration-current"
      >
        CoinGecko API
      </a>
    </p>
  );
}
