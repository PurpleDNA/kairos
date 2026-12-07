// The narratives Kairos lists at launch. `category` is a CoinGecko category id.
// Risk params are per-narrative: wilder baskets get lower leverage and a
// looser circuit breaker.

export interface NarrativeDef {
  slug: string; // on-chain market seed (≤ 32 bytes)
  name: string;
  tagline: string;
  category: string;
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
];
