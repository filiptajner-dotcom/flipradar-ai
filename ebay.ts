/**
 * eBay adapter — official Buy > Browse API (active listings).
 * Docs: https://developer.ebay.com/api-docs/buy/browse/overview.html
 *
 * Completed/sold prices are NOT available through Browse; they require the
 * Marketplace Insights API (restricted, approval-based). Until approved,
 * eBay results are stored as `active_listing` evidence — never as sales.
 */
import { AdapterNotConfiguredError, RateLimiter, withRetry, type MarketplaceAdapter } from "./adapter";
import { normalizeListing } from "../core/normalize";
import type { SearchFilters } from "../core/search";
import type { Comparable } from "../core/types";

const HOSTS = { sandbox: "https://api.sandbox.ebay.com", production: "https://api.ebay.com" };
const limiter = new RateLimiter(5, 1); // conservative: 5 burst, 1 req/s

let token: { value: string; exp: number } | null = null;

function env() {
  const id = process.env.EBAY_CLIENT_ID;
  const secret = process.env.EBAY_CLIENT_SECRET;
  const host = HOSTS[(process.env.EBAY_ENV as keyof typeof HOSTS) ?? "sandbox"] ?? HOSTS.sandbox;
  return { id, secret, host };
}

async function getToken(): Promise<string> {
  const { id, secret, host } = env();
  if (!id || !secret) throw new AdapterNotConfiguredError("ebay", ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"].filter((k) => !process.env[k]));
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const res = await fetch(`${host}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" }),
  });
  if (!res.ok) throw Object.assign(new Error(`eBay OAuth failed: ${res.status}`), { status: res.status });
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return token.value;
}

const CONDITION_MAP: Record<string, string> = { NEW: "new", LIKE_NEW: "like_new", NEW_OTHER: "like_new", USED_EXCELLENT: "excellent", USED_VERY_GOOD: "excellent", USED_GOOD: "good", USED_ACCEPTABLE: "fair", FOR_PARTS_OR_NOT_WORKING: "for_parts" };

interface EbayItemSummary {
  itemId: string;
  title: string;
  price?: { value: string; currency: string };
  condition?: string;
  conditionId?: string;
  itemWebUrl?: string;
  image?: { imageUrl: string };
  itemLocation?: { city?: string; stateOrProvince?: string; postalCode?: string; country?: string };
  seller?: { feedbackPercentage?: string };
  itemCreationDate?: string;
  shippingOptions?: unknown[];
}

export const ebayAdapter: MarketplaceAdapter = {
  id: "ebay",
  capabilities: { search: true, completedSales: false, listingById: true, polling: true },
  minPollIntervalSeconds: 900,
  isConfigured: () => !!(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET),

  async search(filters: SearchFilters, opts = {}) {
    if (!limiter.tryTake()) return { listings: [], fetchedAt: new Date().toISOString(), warnings: ["eBay rate limit reached locally; try again shortly."] };
    const { host } = env();
    const t = await getToken();
    const q = [filters.query?.slice(0, 100), ...(filters.brands ?? []), ...(filters.models ?? [])].filter(Boolean).join(" ") || "*";
    const filterParts: string[] = [];
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) filterParts.push(`price:[${filters.minPrice ?? 0}..${filters.maxPrice ?? ""}],priceCurrency:USD`);
    const params = new URLSearchParams({ q, limit: String(Math.min(opts.limit ?? 50, 200)) });
    if (filterParts.length) params.set("filter", filterParts.join(","));
    if (opts.cursor) params.set("offset", opts.cursor);
    const res = await withRetry(async () => {
      const r = await fetch(`${host}/buy/browse/v1/item_summary/search?${params}`, { headers: { Authorization: `Bearer ${t}`, "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" }, signal: opts.signal });
      if (!r.ok) throw Object.assign(new Error(`eBay search failed: ${r.status}`), { status: r.status });
      return r.json() as Promise<{ itemSummaries?: EbayItemSummary[]; next?: string; offset?: number; limit?: number }>;
    });
    const now = new Date();
    const listings = (res.itemSummaries ?? []).flatMap((it) => {
      try {
        return [
          normalizeListing(
            {
              source: "ebay",
              sourceListingId: it.itemId,
              url: it.itemWebUrl,
              title: it.title,
              price: it.price?.value ?? "0",
              currency: it.price?.currency,
              condition: CONDITION_MAP[it.condition?.toUpperCase().replace(/[\s-]+/g, "_") ?? ""] ?? it.condition,
              imageUrls: it.image?.imageUrl ? [it.image.imageUrl] : [],
              city: it.itemLocation?.city,
              region: it.itemLocation?.stateOrProvince,
              postalCode: it.itemLocation?.postalCode,
              country: it.itemLocation?.country,
              shippingAvailable: (it.shippingOptions?.length ?? 0) > 0,
              listedAt: it.itemCreationDate,
              sellerType: "unknown",
              origin: "integration",
              category: filters.categories?.length === 1 ? filters.categories[0] : undefined,
            },
            now,
          ),
        ];
      } catch {
        return [];
      }
    });
    return { listings, fetchedAt: now.toISOString(), nextCursor: res.next ? String((res.offset ?? 0) + (res.limit ?? 50)) : undefined, warnings: [] };
  },

  /** Active eBay listings for comparison — labeled as asking prices, never sales. */
  async completedSales(query: string, categorySlug: string): Promise<Comparable[]> {
    const r = await this.search({ query, categories: [categorySlug] }, { limit: 30 });
    return r.listings.map((l) => ({ id: `ebay-${l.sourceListingId}`, title: l.title, price: l.askingPrice, evidence: "active_listing" as const, condition: l.condition, observedAt: r.fetchedAt, source: "eBay (active listing)", url: l.url, origin: "integration" as const }));
  },

  async healthCheck() {
    const start = Date.now();
    try {
      await getToken();
      return { ok: true, latencyMs: Date.now() - start };
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - start, error: (e as Error).message };
    }
  },
};
