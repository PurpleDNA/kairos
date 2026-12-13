// The narratives Kairos lists at launch. `category` is a CoinGecko category id.
// Risk params are per-narrative: wilder baskets get lower leverage and a
// looser circuit breaker.

export interface NarrativeDef {
  slug: string; // on-chain market seed (≤ 32 bytes)
  name: string;
  tagline: string;
  category: string; // CoinGecko category id, or onchain:<network>:<cat>[+<cat>…] for DEX-priced long-tail baskets
  params: {
    maxLeverage: number;
    maintenanceBps: number;
    feeBps: number;
    maxMoveBps: number; // max index move per oracle update
    fundingBpsPerHour: number;
    maxOiPerSideUsdc: number;
  };
}

export const NARRATIVES: NarrativeDef[] = [
  {
    slug: "ai-agents",
    name: "AI Agents",
    tagline: "Autonomous agents are the next big thing",
    category: "ai-agents",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "solana-memes",
    name: "Solana Memes",
    tagline: "Memecoin season, without picking one coin",
    category: "solana-meme-coins",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  {
    slug: "depin",
    name: "DePIN",
    tagline: "Real-world networks, onchain",
    category: "depin",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "rwa",
    name: "Real World Assets",
    tagline: "TradFi is coming onchain",
    category: "real-world-assets-rwa",
    params: { maxLeverage: 20, maintenanceBps: 200, feeBps: 8, maxMoveBps: 1000, fundingBpsPerHour: 8, maxOiPerSideUsdc: 400_000 },
  },
  {
    slug: "dog-coins",
    name: "Dog Coins",
    tagline: "Who let the dogs out",
    category: "dog-themed-coins",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  {
    slug: "perp-dexs",
    name: "Perp DEXs",
    tagline: "The venues are the trade",
    category: "decentralized-perpetuals",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "zk",
    name: "Zero Knowledge",
    tagline: "Prove everything, reveal nothing",
    category: "zero-knowledge-zk",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "layer-2",
    name: "Layer 2s",
    tagline: "Scaling, as one position",
    category: "layer-2",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "defi-lending",
    name: "DeFi Lending",
    tagline: "Onchain credit, one ticker",
    category: "lending-borrowing",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "oracles",
    name: "Oracles",
    tagline: "Every market needs a price",
    category: "oracle",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "liquid-staking",
    name: "Liquid Staking",
    tagline: "Staking's governance layer",
    category: "liquid-staking-governance-tokens",
    params: { maxLeverage: 10, maintenanceBps: 300, feeBps: 10, maxMoveBps: 1500, fundingBpsPerHour: 10, maxOiPerSideUsdc: 250_000 },
  },
  {
    slug: "gamefi",
    name: "GameFi",
    tagline: "Player one has entered the chain",
    category: "gaming",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  {
    slug: "pump-fun",
    name: "Pump.fun",
    tagline: "Born on the bonding curve",
    category: "pump-fun",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  {
    slug: "frog-coins",
    name: "Frog Coins",
    tagline: "Feels good, man",
    category: "frog-themed-coins",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  {
    slug: "cat-coins",
    name: "Cat Coins",
    tagline: "The dogs had their run",
    category: "cat-themed-coins",
    params: { maxLeverage: 5, maintenanceBps: 500, feeBps: 15, maxMoveBps: 2500, fundingBpsPerHour: 15, maxOiPerSideUsdc: 150_000 },
  },
  // ── Long tail: CoinGecko onchain (DEX) categories, priced and weighted by Solana pools ──
  {
    slug: "sol-ai-agents",
    name: "Solana AI Agents",
    tagline: "The long tail of onchain agents, priced on DEXs",
    category: "onchain:solana:ai-agents",
    params: { maxLeverage: 3, maintenanceBps: 800, feeBps: 20, maxMoveBps: 3000, fundingBpsPerHour: 20, maxOiPerSideUsdc: 75_000 },
  },
  {
    slug: "sol-animals",
    name: "Solana Animals",
    tagline: "Cats, dogs and a squirrel, straight from the pools",
    category: "onchain:solana:animal+cat+dog",
    params: { maxLeverage: 3, maintenanceBps: 800, feeBps: 20, maxMoveBps: 3000, fundingBpsPerHour: 20, maxOiPerSideUsdc: 75_000 },
  },
];

/** Long-tail markets read CoinGecko's onchain (DEX) categories: `onchain:<network>:<cat>[+<cat>…]`. */
export const isLongTail = (n: Pick<NarrativeDef, "category">) => n.category.startsWith("onchain:");
