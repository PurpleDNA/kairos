"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/kai";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#markets", label: "Markets" },
  { href: "#faq", label: "FAQ" },
  { href: "#next", label: "What's next" },
  { href: "#kairos", label: "The myth" },
];

/** Sticky nav: transparent over the hero, hairline + solid Paper once you scroll. */
export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,border-color] duration-300 ${
        scrolled ? "border-ink/10 bg-paper" : "border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        <Link href="/" aria-label="Kairos home">
          <Wordmark size={28} />
        </Link>
        <nav className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="group relative font-mono text-[11px] uppercase tracking-[0.14em] text-ink/60 transition-colors hover:text-ink"
            >
              {l.label}
              <span className="absolute -bottom-1 left-0 h-px w-full origin-left scale-x-0 bg-ink transition-transform duration-300 group-hover:scale-x-100" />
            </a>
          ))}
        </nav>
        <Link href="/app" data-kai-excite className="btn-primary h-9 px-4">
          Launch app <span aria-hidden>↗</span>
        </Link>
      </div>
    </header>
  );
}
