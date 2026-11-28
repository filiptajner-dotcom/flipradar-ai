/**
 * Core domain types shared across the engine, API routes, AI layer and UI.
 * Everything in src/lib/core is framework-free and deterministic so it can be
 * unit-tested and reused by workers or future native apps.
 */

export type Condition =
  | "new"
  | "like_new"
  | "excellent"
  | "good"
  | "fair"
  | "poor"
  | "for_parts";

export const CONDITIONS: Condition[] = ["new", "like_new", "excellent", "good", "fair", "poor", "for_parts"];

/** Strength of a price observation. Ordered strongest → weakest. */
export type EvidenceType =
  | "verified_sale" // completed sale confirmed by an authorized data source
  | "reported_sale" // completed sale reported by a user or unverified source
  | "active_listing" // current asking price — NOT a transaction value
  | "retail_price" // new retail / MSRP
  | "ai_estimate"; // model-generated estimate, lowest trust

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
  verified_sale: "Verified completed sale",
  reported_sale: "Reported completed sale",
  active_listing: "Active asking price",
  retail_price: "Retail / MSRP",
  ai_estimate: "AI-generated estimate",
};

export type DataOrigin = "demo" | "user" | "integration" | "ai";

export interface Comparable {
  id: string;
  title: string;
  price: number;
  evidence: EvidenceType;
  condition?: Condition;
  /** ISO date of the sale or observation */
  observedAt: string;
  source: string;
  url?: string;
  location?: string;
  /** 0..1 similarity to subject product as judged by matcher/user */
  similarity?: number;
  origin: DataOrigin;
}

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface Money {
  amount: number;
  currency: string;
}

export type InventoryStage =
  | "discovered"
  | "saved"
  | "contacted"
  | "negotiating"
  | "purchased"
  | "in_transit"
  | "inspecting"
  | "repairing"
  | "preparing"
  | "listed"
  | "reserved"
  | "sold"
  | "returned"
  | "archived";

export const INVENTORY_STAGES: { id: InventoryStage; label: string }[] = [
  { id: "discovered", label: "Discovered" },
  { id: "saved", label: "Saved" },
  { id: "contacted", label: "Contacted" },
  { id: "negotiating", label: "Negotiating" },
  { id: "purchased", label: "Purchased" },
  { id: "in_transit", label: "In transit" },
  { id: "inspecting", label: "Being inspected" },
  { id: "repairing", label: "Being repaired" },
  { id: "preparing", label: "Being prepared" },
  { id: "listed", label: "Listed for resale" },
  { id: "reserved", label: "Reserved" },
  { id: "sold", label: "Sold" },
  { id: "returned", label: "Returned" },
  { id: "archived", label: "Archived" },
];

/** Stages where capital is committed (item owned, not yet sold). */
export const OWNED_STAGES: InventoryStage[] = [
  "purchased",
  "in_transit",
  "inspecting",
  "repairing",
  "preparing",
  "listed",
  "reserved",
];

export type SellerType = "private" | "dealer" | "business" | "auction" | "government" | "wholesale" | "unknown";

/** Unified listing format every marketplace adapter normalizes into. */
export interface NormalizedListing {
  id: string;
  source: string; // adapter id, e.g. "ebay", "manual", "demo"
  sourceListingId?: string;
  url?: string;
  title: string;
  description?: string;
  categorySlug: string;
  brand?: string;
  model?: string;
  year?: number;
  condition?: Condition;
  askingPrice: number;
  currency: string;
  quantity: number;
  location?: { city?: string; region?: string; postalCode?: string; country?: string; lat?: number; lng?: number };
  sellerType: SellerType;
  shippingAvailable?: boolean;
  imageUrls: string[];
  attributes: Record<string, string | number | boolean>;
  listedAt?: string;
  lastCheckedAt: string;
  origin: DataOrigin;
  fingerprint: string;
}
