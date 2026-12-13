import Link from "next/link";
import { Wordmark } from "@/components/kai";
import { BeforeAfter } from "@/components/landing/before-after";
import { DeparturesBoard } from "@/components/landing/departures-board";
import { Faq } from "@/components/landing/faq";
import { FuturePlans } from "@/components/landing/future-plans";
import { HeroTicket } from "@/components/landing/hero-ticket";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Myth } from "@/components/landing/myth";
import { LandingNav } from "@/components/landing/nav";
import { PROGRAM_ID } from "@/lib/kairos";
import { NARRATIVES } from "@/lib/narratives";

const COUNT = NARRATIVES.length;
const MAX_LEVERAGE = Math.max(...NARRATIVES.map((n) => n.params.maxLeverage));

function SectionHead({ n, label, children }: { n: string; label: string; children: React.ReactNode }) {
  return (
    <div className="reveal">
      <div className="eyebrow flex items-center gap-4 text-ink/45">
        <span>{n} / {label}</span>
        <span className="h-px flex-1 bg-ink/10" />
      </div>
      <h2 className="mt-6 max-w-4xl font-display text-[clamp(2.75rem,6vw,5.5rem)] leading-[0.92] tracking-[-0.015em]">
        {children}
      </h2>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="dot-grid flex min-h-screen flex-col text-ink">
      <LandingNav />

      {/* ── Hero ── */}
      <section className="mx-auto grid w-full max-w-7xl items-center gap-14 px-6 pt-14 pb-24 md:pt-20 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:pb-32">
        <div>
          <p className="enter enter-1 eyebrow text-ink/50">001 / Narrative perpetuals · Solana devnet</p>
          <h1 className="enter enter-2 mt-7 font-display text-[clamp(4rem,9.5vw,9.25rem)] leading-[0.86] tracking-[-0.025em]">
            Every narrative has its <em className="sweep-under text-pink">moment.</em>
          </h1>
          <p className="enter enter-3 mt-8 max-w-md text-xl text-ink/65">
            Trade the story, not the tickers. Long or short a whole crypto narrative in one position.
          </p>
          <div className="enter enter-4 mt-10 flex flex-wrap gap-3">
            <Link href="/app" data-kai-excite className="btn-primary h-12 px-6">
              Launch app <span aria-hidden>↗</span>
            </Link>
            <a href="#how" className="btn-ghost h-12 px-6 text-ink">
              How it works
            </a>
          </div>
          <dl className="enter enter-5 mt-14 grid max-w-lg grid-cols-3 gap-6 border-t border-ink/10 pt-6">
            {[
              [String(COUNT), "narratives live"],
              [`≤${MAX_LEVERAGE}×`, "leverage"],
              ["100%", "index math on-chain"],
            ].map(([v, k]) => (
              <div key={k}>
                <dt className="num text-2xl font-medium tracking-[-0.03em]">{v}</dt>
                <dd className="mt-1 text-xs text-ink/50">{k}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="enter enter-4 flex justify-center lg:justify-end">
          <HeroTicket />
        </div>
      </section>

      {/* ── Markets ── */}
      <section id="markets" className="scroll-mt-20 mx-auto w-full max-w-7xl px-6 pb-28">
        <SectionHead n="01" label="Markets">
          Every story gets a ticker. <span className="text-ink/40">Trade the theme, not the coin.</span>
        </SectionHead>
        <div className="reveal mt-12">
          <DeparturesBoard />
        </div>
      </section>

      {/* ── Problem ── */}
      <section className="border-t border-ink/10 bg-paper">
        <div className="mx-auto w-full max-w-7xl px-6 py-28">
          <SectionHead n="02" label="The problem">
            Picking the right coin is the hard part. <em className="text-ink/40">So don&rsquo;t.</em>
          </SectionHead>
          <div className="reveal mt-14">
            <BeforeAfter />
          </div>
        </div>
      </section>

      {/* ── How it works (dark band) ── */}
      <section id="how" className="scroll-mt-0 bg-ink text-paper">
        <div className="mx-auto w-full max-w-7xl px-6 pt-28 md:pb-4">
          <div className="reveal">
            <div className="eyebrow flex items-center gap-4 text-paper/45">
              <span>03 / How it works</span>
              <span className="h-px flex-1 bg-paper/12" />
            </div>
            <h2 className="mt-6 max-w-4xl font-display text-[clamp(2.75rem,6vw,5.5rem)] leading-[0.92] tracking-[-0.015em]">
              An index you can verify. <span className="text-paper/40">A market you can always short.</span>
            </h2>
          </div>
        </div>
        <HowItWorks />
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="scroll-mt-20 mx-auto w-full max-w-7xl px-6 py-28">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHead n="04" label="FAQ">
              New here? <span className="text-ink/40">Start with these.</span>
            </SectionHead>
            <p className="reveal mt-6 max-w-sm text-ink/60">
              Everything you need before your first trade. Still stuck?{" "}
              <Link href="/app" className="underline decoration-ink/25 underline-offset-4 hover:decoration-ink">
                Open the app
              </Link>{" "}
              — it&rsquo;s devnet, so it&rsquo;s free to try.
            </p>
          </div>
          <div className="reveal">
            <Faq />
          </div>
        </div>
      </section>

      {/* ── What's next ── */}
      <section id="next" className="scroll-mt-20 border-t border-ink/10 bg-paper">
        <div className="mx-auto w-full max-w-7xl px-6 py-28">
          <SectionHead n="05" label="What's next">
            Today, we pick the narratives. <em className="text-ink/40">Next, you do.</em>
          </SectionHead>
          <p className="reveal mt-6 max-w-xl text-ink/60">
            Right now only Kairos can list a market. The next step is permissionless listing: any CoinGecko category becomes a
            tradable narrative, built by the same rules and priced by the same on-chain math.
          </p>
          <div className="reveal mt-12">
            <FuturePlans />
          </div>
        </div>
      </section>

      {/* ── The myth ── */}
      <section id="kairos" className="scroll-mt-16 overflow-x-clip border-t border-ink/10 bg-paper pt-14 pb-6">
        <Myth />
      </section>

      {/* ── Close ── */}
      <section className="bg-ink text-paper">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-10 px-6 py-28 md:flex-row md:items-end md:justify-between">
          <h2 className="reveal font-display text-[clamp(3.25rem,8vw,7.5rem)] leading-[0.88] tracking-[-0.02em]">
            Catch it by<br />the <em className="text-pink">forelock.</em>
          </h2>
          <Link href="/app" data-kai-excite className="btn-primary h-14 shrink-0 px-8 text-xs">
            Launch app <span aria-hidden>↗</span>
          </Link>
        </div>
        <footer className="border-t border-paper/10">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-6 py-10 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-5">
              <span className="text-paper"><Wordmark size={26} mood="sleep" /></span>
            </div>
            <div className="flex flex-col gap-2 text-sm text-paper/55 md:items-end">
              <p>
                Data by{" "}
                <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="text-paper underline decoration-paper/25 underline-offset-4 hover:decoration-paper">
                  CoinGecko API
                </a>{" "}
                · Devnet only. Test USDC has no value.
              </p>
              <p className="flex flex-wrap items-center gap-2">
                Program <span className="num break-all text-xs text-paper/85">{PROGRAM_ID.toBase58()}</span>
              </p>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
