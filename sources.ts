/**
 * Marketplace source catalog. `access` states HONESTLY how FlipRadar can
 * reach each marketplace. No source is scraped; sources without an official
 * or licensed API are "shortcut" sources: FlipRadar opens the marketplace's
 * own search page and the user imports listings by screenshot, URL
 * reference, manual entry or CSV.
 */
export type AccessMethod = "official_api" | "licensed_feed" | "shortcut" | "manual" | "demo";

export interface MarketplaceSource {
  id: string;
  name: string;
  kind: "general" | "vehicles" | "fashion" | "music" | "sneakers" | "bikes" | "marine" | "auction" | "government" | "liquidation" | "wholesale" | "dealer" | "import";
  access: AccessMethod;
  /** Env vars required for an official/licensed integration */
  requiresEnv?: string[];
  /** {q} is replaced with the URL-encoded query. Opens the marketplace's own search. */
  searchUrl?: string;
  notes: string;
}

export const MARKETPLACE_SOURCES: MarketplaceSource[] = [
  { id: "ebay", name: "eBay", kind: "general", access: "official_api", requiresEnv: ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"], searchUrl: "https://www.ebay.com/sch/i.html?_nkw={q}", notes: "Browse API (active listings) implemented. Sold/completed data requires Marketplace Insights API approval from eBay." },
  { id: "etsy", name: "Etsy", kind: "general", access: "official_api", requiresEnv: ["ETSY_API_KEY"], searchUrl: "https://www.etsy.com/search?q={q}", notes: "Open API v3 available; adapter interface prepared, not yet implemented." },
  { id: "reverb", name: "Reverb", kind: "music", access: "official_api", requiresEnv: ["REVERB_API_TOKEN"], searchUrl: "https://reverb.com/marketplace?query={q}", notes: "Public API available; adapter interface prepared, not yet implemented." },
  { id: "gsa-auctions", name: "GSA Auctions (US gov surplus)", kind: "government", access: "official_api", requiresEnv: ["DATA_GOV_API_KEY"], searchUrl: "https://gsaauctions.gov/auctions/auctions-list?searchText={q}", notes: "api.data.gov key required; adapter interface prepared, not yet implemented." },
  { id: "facebook", name: "Facebook Marketplace", kind: "general", access: "shortcut", searchUrl: "https://www.facebook.com/marketplace/search/?query={q}", notes: "No public search API. Use search shortcut + screenshot/manual import." },
  { id: "offerup", name: "OfferUp", kind: "general", access: "shortcut", searchUrl: "https://offerup.com/search?q={q}", notes: "No public API. Shortcut + import." },
  { id: "craigslist", name: "Craigslist", kind: "general", access: "shortcut", searchUrl: "https://www.craigslist.org/search/sss?query={q}", notes: "No public API; automated access prohibited by terms. Shortcut + import." },
  { id: "mercari", name: "Mercari", kind: "general", access: "shortcut", searchUrl: "https://www.mercari.com/search/?keyword={q}", notes: "No public API. Shortcut + import." },
  { id: "poshmark", name: "Poshmark", kind: "fashion", access: "shortcut", searchUrl: "https://poshmark.com/search?query={q}", notes: "No public API. Shortcut + import." },
  { id: "depop", name: "Depop", kind: "fashion", access: "shortcut", searchUrl: "https://www.depop.com/search/?q={q}", notes: "No public API. Shortcut + import." },
  { id: "stockx", name: "StockX", kind: "sneakers", access: "shortcut", searchUrl: "https://stockx.com/search?s={q}", notes: "Seller API is restricted. Shortcut + import." },
  { id: "goat", name: "GOAT", kind: "sneakers", access: "shortcut", searchUrl: "https://www.goat.com/search?query={q}", notes: "No public API. Shortcut + import." },
  { id: "autotrader", name: "AutoTrader", kind: "vehicles", access: "licensed_feed", requiresEnv: ["VEHICLE_FEED_API_KEY"], searchUrl: "https://www.autotrader.com/cars-for-sale/all-cars?keywords={q}", notes: "Inventory data available via licensed providers; configure a feed provider." },
  { id: "cars-com", name: "Cars.com", kind: "vehicles", access: "licensed_feed", requiresEnv: ["VEHICLE_FEED_API_KEY"], searchUrl: "https://www.cars.com/shopping/results/?keyword={q}", notes: "Licensed feed required." },
  { id: "cargurus", name: "CarGurus", kind: "vehicles", access: "shortcut", searchUrl: "https://www.cargurus.com/", notes: "No public API. Shortcut + import." },
  { id: "cycletrader", name: "Cycle Trader", kind: "vehicles", access: "shortcut", searchUrl: "https://www.cycletrader.com/motorcycles-for-sale?keyword={q}", notes: "No public API. Shortcut + import." },
  { id: "boattrader", name: "Boat Trader", kind: "marine", access: "shortcut", searchUrl: "https://www.boattrader.com/boats/", notes: "No public API. Shortcut + import." },
  { id: "pinkbike", name: "Pinkbike BuySell", kind: "bikes", access: "shortcut", searchUrl: "https://www.pinkbike.com/buysell/", notes: "No public API. Shortcut + import." },
  { id: "govdeals", name: "GovDeals", kind: "government", access: "shortcut", searchUrl: "https://www.govdeals.com/search?kWord={q}", notes: "No public API. Shortcut + import." },
  { id: "publicsurplus", name: "Public Surplus", kind: "government", access: "shortcut", searchUrl: "https://www.publicsurplus.com/", notes: "No public API. Shortcut + import." },
  { id: "liquidation-com", name: "Liquidation.com", kind: "liquidation", access: "shortcut", searchUrl: "https://www.liquidation.com/", notes: "No public API. Shortcut + manifest CSV import." },
  { id: "bstock", name: "B-Stock", kind: "liquidation", access: "shortcut", searchUrl: "https://bstock.com/", notes: "Buyer accounts required; manifests importable via CSV." },
  { id: "dealer-feed", name: "Authorized dealer inventory feed", kind: "dealer", access: "licensed_feed", requiresEnv: ["DEALER_FEED_URL"], notes: "CSV/JSON feed from a dealer you have permission to ingest." },
  { id: "manual", name: "Manual entry", kind: "import", access: "manual", notes: "Always available." },
  { id: "csv", name: "CSV upload", kind: "import", access: "manual", notes: "Always available." },
  { id: "screenshot", name: "Screenshot / photo", kind: "import", access: "manual", notes: "Requires ANTHROPIC_API_KEY for extraction; otherwise manual field entry." },
  { id: "url", name: "Listing URL reference", kind: "import", access: "manual", notes: "Stores the link as a reference; FlipRadar does not fetch or scrape the page. Enter details manually or via screenshot." },
  { id: "demo", name: "Demonstration data", kind: "import", access: "demo", notes: "Clearly labeled sample data. Not real listings." },
];

export function searchShortcut(sourceId: string, query: string): string | null {
  const s = MARKETPLACE_SOURCES.find((x) => x.id === sourceId);
  if (!s?.searchUrl) return null;
  return s.searchUrl.replace("{q}", encodeURIComponent(query.trim()));
}

export function sourceStatus(s: MarketplaceSource, env: Record<string, string | undefined> = process.env): "operational" | "requires_credentials" | "shortcut_only" | "not_available" | "available" {
  if (s.access === "manual" || s.access === "demo") return "available";
  if (s.access === "shortcut") return "shortcut_only";
  const configured = (s.requiresEnv ?? []).every((k) => !!env[k]);
  if (!configured) return "requires_credentials";
  // Only adapters with a real implementation can be operational.
  return IMPLEMENTED_ADAPTERS.has(s.id) ? "operational" : "not_available";
}

export const IMPLEMENTED_ADAPTERS = new Set(["ebay", "demo", "manual", "csv", "screenshot", "url"]);
