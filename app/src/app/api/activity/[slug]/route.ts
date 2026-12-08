// GET /api/activity/:slug
// Latest on-chain transactions that touched a market, decoded from the
// program's events. Every row carries its signature, so anyone can check it
// on an explorer; this route only saves the browser from rate-limited RPCs.
import { NextResponse } from "next/server";
import { Connection } from "@solana/web3.js";
import { marketPda, RPC_URL } from "@/lib/kairos";
import { NARRATIVES } from "@/lib/narratives";
import { readFeed, readKeeper, type FeedItem } from "@/lib/verify";

export type ActivityItem = Omit<FeedItem, "index"> & { index: string | null };
export interface ActivityResponse {
  slug: string;
  keeper: string | null;
  items: ActivityItem[];
}

// Server-side RPC (keyed, higher limits) when configured; never sent to the browser.
const connection = new Connection(process.env.SOLANA_RPC_URL ?? RPC_URL, "confirmed");
// Decoded transactions never change, so cache them across requests.
const cache = new Map<string, FeedItem>();
let keeper: { value: string | null; at: number } | null = null;

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!NARRATIVES.some((n) => n.slug === slug)) {
    return NextResponse.json({ error: "unknown market" }, { status: 404 });
  }
  try {
    if (!keeper || Date.now() - keeper.at > 300_000) {
      keeper = { value: await readKeeper(connection), at: Date.now() };
    }
    const feed = await readFeed(connection, marketPda(slug), cache, 25);
    if (cache.size > 5_000) cache.clear();
    const body: ActivityResponse = {
      slug,
      keeper: keeper.value,
      items: feed.map((f) => ({ ...f, index: f.index?.toString() ?? null })),
    };
    return NextResponse.json(body, {
      headers: { "cache-control": "s-maxage=10, stale-while-revalidate=30" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
