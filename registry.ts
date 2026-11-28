import type { MarketplaceAdapter } from "./adapter";
import { ebayAdapter } from "./ebay";
import { MARKETPLACE_SOURCES, sourceStatus } from "./sources";
import { demoListings } from "../data/demo";
import { matchesFilters } from "../core/search";

/** Demo adapter: serves labeled sample data through the same interface as real adapters. */
export const demoAdapter: MarketplaceAdapter = {
  id: "demo",
  capabilities: { search: true, completedSales: true, listingById: true, polling: true },
  minPollIntervalSeconds: 60,
  isConfigured: () => true,
  async search(filters) {
    const all = demoListings();
    const listings = all
      .filter(({ listing: l }) =>
        matchesFilters(
          { ...l, expectedResale: null, netProfit: null, roiPct: null, dealScore: null, confidence: 100, risk: "low", attributes: l.attributes },
          { ...filters, minProfit: undefined, minRoiPct: undefined, minResale: undefined, minDealScore: undefined, minConfidence: undefined, maxRisk: undefined },
        ),
      )
      .map((x) => x.listing);
    return { listings, fetchedAt: new Date().toISOString(), warnings: ["Demonstration data — not real listings."] };
  },
  async completedSales(_q, categorySlug) {
    return demoListings().filter((x) => x.listing.categorySlug === categorySlug).flatMap((x) => x.comps);
  },
  async getListing(id) {
    return demoListings().find((x) => x.listing.id === id)?.listing ?? null;
  },
  async healthCheck() {
    return { ok: true, latencyMs: 0 };
  },
};

export const ADAPTERS: Record<string, MarketplaceAdapter> = { ebay: ebayAdapter, demo: demoAdapter };

export function integrationOverview(env: Record<string, string | undefined> = process.env) {
  return MARKETPLACE_SOURCES.map((s) => ({ ...s, status: sourceStatus(s, env), implemented: !!ADAPTERS[s.id] || s.access === "manual" }));
}

export function activeAdapters(): MarketplaceAdapter[] {
  return Object.values(ADAPTERS).filter((a) => a.isConfigured());
}
