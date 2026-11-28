/**
 * Marketplace adapter architecture. To add a marketplace:
 *   1. add a MarketplaceSource entry in sources.ts
 *   2. implement MarketplaceAdapter (official API / licensed feed only)
 *   3. register it in registry.ts and add its id to IMPLEMENTED_ADAPTERS
 * Adapters must respect rate limits (use `RateLimiter`) and never bypass
 * authentication, CAPTCHAs, or platform restrictions.
 */
import type { Comparable, NormalizedListing } from "../core/types";
import type { SearchFilters } from "../core/search";

export interface AdapterCapabilities {
  search: boolean;
  completedSales: boolean;
  listingById: boolean;
  polling: boolean;
}

export interface AdapterSearchResult {
  listings: NormalizedListing[];
  fetchedAt: string;
  nextCursor?: string;
  warnings: string[];
}

export interface MarketplaceAdapter {
  id: string;
  capabilities: AdapterCapabilities;
  /** minimum seconds between polls, honoring the platform's limits */
  minPollIntervalSeconds: number;
  isConfigured(): boolean;
  search(filters: SearchFilters, opts?: { limit?: number; cursor?: string; signal?: AbortSignal }): Promise<AdapterSearchResult>;
  completedSales?(query: string, categorySlug: string, opts?: { limit?: number }): Promise<Comparable[]>;
  getListing?(sourceListingId: string): Promise<NormalizedListing | null>;
  healthCheck(): Promise<{ ok: boolean; latencyMs: number; error?: string }>;
}

export class AdapterNotConfiguredError extends Error {
  constructor(public adapterId: string, public missing: string[]) {
    super(`${adapterId} integration is not configured (missing: ${missing.join(", ")}).`);
  }
}

/** Token-bucket rate limiter (per adapter, per process). Redis-backed limiter used in workers. */
export class RateLimiter {
  private tokens: number;
  private last = Date.now();
  constructor(private capacity: number, private refillPerSec: number) {
    this.tokens = capacity;
  }
  tryTake(n = 1): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.refillPerSec);
    this.last = now;
    if (this.tokens >= n) {
      this.tokens -= n;
      return true;
    }
    return false;
  }
}

/** Retry with exponential backoff + jitter for transient (429/5xx) failures. */
export async function withRetry<T>(fn: () => Promise<T>, { retries = 3, baseMs = 500 } = {}): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const status = (e as { status?: number }).status;
      if (status && status < 500 && status !== 429) throw e;
      if (i < retries) await new Promise((r) => setTimeout(r, baseMs * 2 ** i + Math.random() * baseMs));
    }
  }
  throw lastErr;
}
