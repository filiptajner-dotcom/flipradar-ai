/**
 * Structured search filters + a deterministic natural-language parser.
 * When ANTHROPIC_API_KEY is configured, the AI parser (src/lib/ai/tasks.ts)
 * produces the same `SearchFilters` shape validated by `searchFiltersSchema`;
 * this rule-based parser is the always-available fallback.
 */
import { z } from "zod";
import { categories } from "./categories";
import { CONDITIONS, type Condition } from "./types";
import { guessCategory } from "./normalize";

export const searchFiltersSchema = z.object({
  query: z.string().max(500).optional(),
  categories: z.array(z.string()).max(40).optional(),
  brands: z.array(z.string().max(60)).max(20).optional(),
  models: z.array(z.string().max(80)).max(20).optional(),
  location: z.string().max(120).optional(),
  radiusMiles: z.number().min(0).max(5000).optional(),
  minPrice: z.number().min(0).optional(),
  maxPrice: z.number().min(0).optional(),
  minResale: z.number().min(0).optional(),
  minProfit: z.number().optional(),
  minRoiPct: z.number().optional(),
  conditions: z.array(z.enum(CONDITIONS as [Condition, ...Condition[]])).optional(),
  maxListingAgeDays: z.number().min(0).optional(),
  maxDaysToSell: z.number().min(0).optional(),
  sources: z.array(z.string()).optional(),
  minDealScore: z.number().min(0).max(100).optional(),
  minConfidence: z.number().min(0).max(100).optional(),
  maxRisk: z.enum(["low", "medium", "high", "critical"]).optional(),
  repairNeeded: z.boolean().optional(),
  sellerTypes: z.array(z.string()).optional(),
  minQuantity: z.number().int().min(1).optional(),
  shippingAvailable: z.boolean().optional(),
  titleStatus: z.array(z.string()).optional(),
  maxMileage: z.number().optional(),
  budget: z.number().min(0).optional(),
  sort: z.enum(["deal_score", "profit", "roi", "price_asc", "newest"]).optional(),
});
export type SearchFilters = z.infer<typeof searchFiltersSchema>;

const num = (s: string) => {
  const m = s.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m)?/i);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  return m[2]?.toLowerCase() === "k" ? n * 1000 : m[2]?.toLowerCase() === "m" ? n * 1_000_000 : n;
};

const KNOWN_BRANDS = ["toyota", "honda", "ford", "chevrolet", "chevy", "nissan", "subaru", "tesla", "bmw", "lexus", "mazda", "hyundai", "kia", "jeep", "apple", "samsung", "google", "sony", "nintendo", "microsoft", "dell", "lenovo", "canon", "nikon", "fujifilm", "herman miller", "knoll", "west elm", "rolex", "omega", "nike", "jordan", "adidas", "louis vuitton", "gucci", "chanel", "fender", "gibson", "trek", "specialized", "dewalt", "milwaukee", "makita", "john deere", "kubota", "caterpillar", "bobcat", "peloton", "harley-davidson", "yamaha", "kawasaki", "ducati"];

/** Rule-based parse of a natural-language sourcing query. */
export function parseNaturalLanguageSearch(q: string): { filters: SearchFilters; understood: string[] } {
  const text = q.toLowerCase();
  const f: SearchFilters = { query: q };
  const understood: string[] = [];

  const under = text.match(/(?:under|below|less than|max(?:imum)?|up to|<)\s*\$?\s*([\d,.]+\s*[km]?)/);
  if (under) {
    f.maxPrice = num(under[1]);
    understood.push(`price ≤ $${f.maxPrice.toLocaleString()}`);
  }
  const over = text.match(/(?:over|above|more than|at least|>)\s*\$?\s*([\d,.]+\s*[km]?)\s*(?:in )?(?:net )?(profit)?/);
  const profit = text.match(/(?:at least|minimum|min|over)\s*\$?\s*([\d,.]+\s*[km]?)\s*(?:in\s+)?(?:net\s+)?profit/);
  if (profit) {
    f.minProfit = num(profit[1]);
    understood.push(`net profit ≥ $${f.minProfit.toLocaleString()}`);
  }
  const roi = text.match(/roi\s*(?:above|over|of at least|>|≥|of)?\s*(\d+)\s*%|(\d+)\s*%\s*roi/);
  if (roi) {
    f.minRoiPct = Number(roi[1] ?? roi[2]);
    understood.push(`ROI ≥ ${f.minRoiPct}%`);
  }
  const resell = text.match(/resell (?:for )?(?:over|above|more than)\s*\$?\s*([\d,.]+\s*[km]?)/);
  if (resell) {
    f.minResale = num(resell[1]);
    understood.push(`resale ≥ $${f.minResale.toLocaleString()}`);
  } else if (over && !profit && !under && over[2] === undefined) {
    f.minPrice = num(over[1]);
  }
  const radius = text.match(/within\s*(\d+)\s*(?:mi|miles)/);
  if (radius) {
    f.radiusMiles = Number(radius[1]);
    understood.push(`within ${f.radiusMiles} mi`);
  }
  const budget = text.match(/\$?\s*([\d,.]+\s*[km]?)\s*(?:purchasing\s+)?budget/);
  if (budget) {
    f.budget = num(budget[1]);
    understood.push(`budget $${f.budget.toLocaleString()}`);
  }
  if (/clean[- ]title/.test(text)) {
    f.titleStatus = ["clean"];
    understood.push("clean title");
  }
  const miles = text.match(/under\s*([\d,]+k?)\s*miles/);
  if (miles) {
    f.maxMileage = num(miles[1]);
    understood.push(`≤ ${f.maxMileage.toLocaleString()} miles`);
  }
  if (/significantly below|undervalued|below (comparable|market)/.test(text)) {
    f.minDealScore = 65;
    understood.push("priced well below comparables");
  }
  if (/all categories|across all|anything/.test(text)) understood.push("all categories");
  else {
    const cats = new Set<string>();
    categories.list().forEach((c) => {
      const words = [c.name.toLowerCase(), c.slug.replace("-", " ")];
      if (words.some((w) => text.includes(w.replace(/ & .*/, "")))) cats.add(c.slug);
    });
    if (/\b(vehicles?|cars?)\b/.test(text)) cats.add("cars-trucks");
    const guessed = guessCategory(text);
    if (guessed !== "general") cats.add(guessed);
    if (cats.size) {
      f.categories = [...cats];
      understood.push(`categories: ${f.categories.map((s) => categories.get(s).name).join(", ")}`);
    }
  }
  const brands = KNOWN_BRANDS.filter((b) => new RegExp(`\\b${b}s?\\b`).test(text));
  if (brands.length) {
    f.brands = brands;
    understood.push(`brands: ${brands.join(", ")}`);
  }
  if (/\bused\b/.test(text)) f.conditions = ["like_new", "excellent", "good", "fair"];
  if (/\bnew\b(?! balance)/.test(text) && !/\bused\b/.test(text)) f.conditions = ["new", "like_new"];
  f.sort = "deal_score";
  return { filters: searchFiltersSchema.parse(f), understood };
}

const RISK_ORDER = { low: 0, medium: 1, high: 2, critical: 3 } as const;

export interface SearchableOpportunity {
  title: string;
  categorySlug: string;
  brand?: string;
  model?: string;
  askingPrice: number;
  expectedResale: number | null;
  netProfit: number | null;
  roiPct: number | null;
  dealScore: number | null;
  confidence: number;
  risk: keyof typeof RISK_ORDER;
  condition?: Condition;
  source: string;
  sellerType: string;
  quantity: number;
  shippingAvailable?: boolean;
  listedAt?: string;
  distanceMiles?: number | null;
  daysToSell?: number | null;
  repairCost?: number;
  attributes: Record<string, unknown>;
}

export function matchesFilters(o: SearchableOpportunity, f: SearchFilters, now = new Date()): boolean {
  if (f.categories?.length && !f.categories.includes(o.categorySlug)) return false;
  if (f.brands?.length) {
    const hay = `${o.brand ?? ""} ${o.title}`.toLowerCase();
    if (!f.brands.some((b) => hay.includes(b.toLowerCase().replace(/^chevy$/, "chev")))) return false;
  }
  if (f.models?.length && !f.models.some((m) => `${o.model ?? ""} ${o.title}`.toLowerCase().includes(m.toLowerCase()))) return false;
  if (f.minPrice !== undefined && o.askingPrice < f.minPrice) return false;
  if (f.maxPrice !== undefined && o.askingPrice > f.maxPrice) return false;
  if (f.budget !== undefined && o.askingPrice > f.budget) return false;
  if (f.minResale !== undefined && (o.expectedResale ?? 0) < f.minResale) return false;
  if (f.minProfit !== undefined && (o.netProfit ?? -Infinity) < f.minProfit) return false;
  if (f.minRoiPct !== undefined && (o.roiPct ?? -Infinity) < f.minRoiPct) return false;
  if (f.conditions?.length && o.condition && !f.conditions.includes(o.condition)) return false;
  if (f.minDealScore !== undefined && (o.dealScore ?? 0) < f.minDealScore) return false;
  if (f.minConfidence !== undefined && o.confidence < f.minConfidence) return false;
  if (f.maxRisk && RISK_ORDER[o.risk] > RISK_ORDER[f.maxRisk]) return false;
  if (f.sources?.length && !f.sources.includes(o.source)) return false;
  if (f.sellerTypes?.length && !f.sellerTypes.includes(o.sellerType)) return false;
  if (f.minQuantity !== undefined && o.quantity < f.minQuantity) return false;
  if (f.shippingAvailable && !o.shippingAvailable) return false;
  if (f.radiusMiles !== undefined && o.distanceMiles !== null && o.distanceMiles !== undefined && o.distanceMiles > f.radiusMiles && !o.shippingAvailable) return false;
  if (f.maxDaysToSell !== undefined && (o.daysToSell ?? Infinity) > f.maxDaysToSell) return false;
  if (f.repairNeeded !== undefined && (o.repairCost ?? 0) > 0 !== f.repairNeeded) return false;
  if (f.titleStatus?.length && o.attributes.title_status !== undefined && !f.titleStatus.includes(String(o.attributes.title_status))) return false;
  if (f.maxMileage !== undefined && typeof o.attributes.mileage === "number" && o.attributes.mileage > f.maxMileage) return false;
  if (f.maxListingAgeDays !== undefined && o.listedAt) {
    const age = (now.getTime() - new Date(o.listedAt).getTime()) / 86_400_000;
    if (age > f.maxListingAgeDays) return false;
  }
  return true;
}

export function sortOpportunities<T extends SearchableOpportunity>(list: T[], sort: SearchFilters["sort"] = "deal_score"): T[] {
  const s = [...list];
  const by = (fn: (o: T) => number) => s.sort((a, b) => fn(b) - fn(a));
  switch (sort) {
    case "profit":
      return by((o) => o.netProfit ?? -Infinity);
    case "roi":
      return by((o) => o.roiPct ?? -Infinity);
    case "price_asc":
      return s.sort((a, b) => a.askingPrice - b.askingPrice);
    case "newest":
      return by((o) => (o.listedAt ? new Date(o.listedAt).getTime() : 0));
    default:
      return by((o) => o.dealScore ?? 0);
  }
}
