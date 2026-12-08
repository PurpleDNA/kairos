# Kairos — Brand & UI Spec

Approved direction. Build the frontend to this spec; don't re-litigate it.

## Story
Greeks had two words for time: *chronos* (clock time) and *kairos* (the right moment). Kairos was depicted with a single forelock — grab him as he approaches, or he's gone. Narratives (AI Agents, DePIN, memes…) each have a moment; Kairos lets you go long/short on the whole narrative in one position.

- Hero line: **Every narrative has its moment.** (key word italic pink)
- Subhead: **Trade the story, not the tickers.**
- Social/close line: **Catch it by the forelock.**

## Themes
- **Landing page = light** (`Paper` bg, faint 24px dot grid, no gradients/blobs/glass).
- **Trade app = dark** (`Void` bg), layout inspired by a classic perps terminal: sidebar, narrative selector + stats bar, chart, trade ticket right, positions table bottom.
- Pink is the *only* accent. Pink never means profit/loss.

## Color tokens
| Token | Hex | Use |
|---|---|---|
| pink | `#FF4FA3` | mark, primary buttons, focus, one accent per screen |
| blush | `#FFD6E8` | light chips, hover, selected rows |
| paper | `#FFF7FA` | light bg (never pure white) |
| ink | `#1A0A12` | text on light, Kai's eyes |
| void | `#0B0A0C` | dark bg |
| long | `#2FD68A` | long / positive |
| short | `#FF7A45` | short / negative — **orange, not red** (red clashes with brand pink) |

Put these in Tailwind 4 `@theme` in `src/app/globals.css`.

## Type (via `next/font/google`)
- **Instrument Serif** — display headlines only.
- **Geist** — UI.
- **Geist Mono** — every number, ticker, price, PnL, address.

## Logo & mascot (Kai)
Assets in `public/brand/`:
- `kai-mark.svg` — logo mark (pink circle, forward forelock, eyes looking right = future).
- `kai-glyph.svg` — eyeless silhouette for favicon / <24px.
- `sheet.html` — reference for all five expressions (SVG eye paths are in its `<script>`).
- Wordmark: lowercase `kairos`, Geist 600, letter-spacing -0.04em, mark on the left.

Build a `<Kai mood size />` component. Moods map to product state:
| mood | when |
|---|---|
| `neutral` | empty states, idle |
| `ahead` (default) | nav logo, loading |
| `hyped` | position opened, profit, success toast |
| `rekt` | liquidation, failed tx |
| `sleep` | oracle stale (> `MAX_PRICE_AGE_SECS`) or circuit breaker |

Motion (CSS only): blink every ~6s; forelock bounce when hovering Long/Short. At most one Kai per view.

## Screens
1. **Landing (`/`)**: hero headline + live narrative ticker row with sparklines ("departures board"), Kai at end looking right, single CTA *Launch app* → myth section (3 lines + big Kai) → before/after ("30 tokens, can't short" → "1 narrative, 1 position") → 4 how-it-works cards (CoinGecko categories, on-chain index math, chain-linked rebalancing, peer-to-pool perps) → footer (CoinGecko credit, program ID in mono, sleeping Kai).
2. **Narratives grid (app home)**: card per narrative — name, index level, 24h %, sparkline, member count, funding. This is the differentiator; do not open on a candle chart.
3. **Narrative detail**: chart (lightweight-charts) + trade ticket + **basket strip** under the chart: horizontal segmented bar of constituents sized by weight. On rebalance the strip re-slices with animation while the index line stays continuous (this is the demo wow moment).
4. **Trade ticket**: Long/Short toggle, USDC amount, leverage slider snapping 2/5/10×, liquidation price, funding in plain English ("Shorts are paying longs 0.01%/hr").
5. **Positions table**: market, side, size, entry, mark, liq price, PnL; close button.
6. **Onboarding**: connect wallet → one-click *Get devnet USDC* (`faucet`) → narratives grid.

## Microcopy
- Long button: **Ride {Narrative}** · Short button: **Fade {Narrative}**
- Opened: *You caught the moment.*
- No positions: *No positions yet. Every narrative has its moment — pick one.*
- Liquidated: *The moment passed. Position liquidated at {price}.*
- Stale oracle: *Prices are catching their breath. Trading resumes when the oracle does.*

## Demo flow (~90s)
Landing myth → launch → grid → AI Agents → point at basket strip ("12 tokens, one position") → Fade at 5× (Kai hyped) → trigger a rebalance live: strip re-slices, index line doesn't jump → "chain-linked, verifiable on-chain."
