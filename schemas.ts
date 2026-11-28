/**
 * Structured AI output contracts. Every model response is forced through a
 * tool call whose input must validate against these schemas; anything that
 * fails validation is rejected (retried once), never shown as fact.
 * JSON Schemas are hand-written to mirror the zod schemas exactly.
 */
import { z } from "zod";
import { CONDITIONS, type Condition } from "../core/types";

const conditionEnum = z.enum(CONDITIONS as [Condition, ...Condition[]]);
const confidence = z.number().min(0).max(100);

export const identificationSchema = z.object({
  categorySlug: z.string().max(60),
  manufacturer: z.string().max(120).nullable(),
  model: z.string().max(160).nullable(),
  modelYear: z.number().int().min(1880).max(2100).nullable(),
  generation: z.string().max(120).nullable(),
  configuration: z.string().max(300).nullable(),
  visibleCondition: conditionEnum.nullable(),
  originalRetailPriceUsd: z.number().min(0).nullable(),
  originalRetailIsEstimate: z.boolean(),
  aftermarketModifications: z.array(z.string().max(200)).max(20),
  missingComponents: z.array(z.string().max(200)).max(20),
  valuableFeatures: z.array(z.string().max(200)).max(20),
  commonDefects: z.array(z.string().max(200)).max(20),
  authenticityConcerns: z.array(z.string().max(300)).max(20),
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])),
  confidence,
  fieldConfidence: z.record(confidence),
  warnings: z.array(z.string().max(400)).max(20),
});
export type Identification = z.infer<typeof identificationSchema>;

export const extractedListingSchema = z.object({
  title: z.string().min(2).max(300),
  askingPrice: z.number().min(0).nullable(),
  currency: z.string().length(3).default("USD"),
  description: z.string().max(5000).nullable(),
  marketplace: z.string().max(60).nullable(),
  location: z.string().max(160).nullable(),
  listedAgo: z.string().max(60).nullable(),
  sellerName: z.string().max(120).nullable(),
  condition: conditionEnum.nullable(),
  quantity: z.number().int().min(1).default(1),
  categorySlug: z.string().max(60),
  brand: z.string().max(120).nullable(),
  model: z.string().max(160).nullable(),
  year: z.number().int().min(1880).max(2100).nullable(),
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])),
  visibleIssues: z.array(z.string().max(200)).max(20),
  confidence,
  warnings: z.array(z.string().max(400)).max(20),
});
export type ExtractedListing = z.infer<typeof extractedListingSchema>;

export const listingDraftSchema = z.object({
  title: z.string().max(120),
  description: z.string().max(6000),
  specifications: z.array(z.object({ label: z.string().max(60), value: z.string().max(200) })).max(40),
  keywords: z.array(z.string().max(40)).max(30),
  marketplaceCategory: z.string().max(120),
  recommendedPhotos: z.array(z.string().max(160)).max(15),
  disclosures: z.array(z.string().max(300)).max(20),
  negotiationStrategy: z.string().max(800),
});
export type ListingDraft = z.infer<typeof listingDraftSchema>;

// ── JSON Schemas for tool definitions ──────────────────────────────────
const nStr = { type: ["string", "null"] };
const strArr = { type: "array", items: { type: "string" } };
const attrs = { type: "object", additionalProperties: { type: ["string", "number", "boolean"] } };
const condJson = { type: ["string", "null"], enum: [...CONDITIONS, null] };

export const identificationJsonSchema = {
  type: "object",
  required: ["categorySlug", "manufacturer", "model", "modelYear", "generation", "configuration", "visibleCondition", "originalRetailPriceUsd", "originalRetailIsEstimate", "aftermarketModifications", "missingComponents", "valuableFeatures", "commonDefects", "authenticityConcerns", "attributes", "confidence", "fieldConfidence", "warnings"],
  properties: {
    categorySlug: { type: "string" },
    manufacturer: nStr,
    model: nStr,
    modelYear: { type: ["integer", "null"] },
    generation: nStr,
    configuration: nStr,
    visibleCondition: condJson,
    originalRetailPriceUsd: { type: ["number", "null"] },
    originalRetailIsEstimate: { type: "boolean" },
    aftermarketModifications: strArr,
    missingComponents: strArr,
    valuableFeatures: strArr,
    commonDefects: strArr,
    authenticityConcerns: strArr,
    attributes: attrs,
    confidence: { type: "number", minimum: 0, maximum: 100 },
    fieldConfidence: { type: "object", additionalProperties: { type: "number" } },
    warnings: strArr,
  },
};

export const extractedListingJsonSchema = {
  type: "object",
  required: ["title", "askingPrice", "currency", "description", "marketplace", "location", "listedAgo", "sellerName", "condition", "quantity", "categorySlug", "brand", "model", "year", "attributes", "visibleIssues", "confidence", "warnings"],
  properties: {
    title: { type: "string" },
    askingPrice: { type: ["number", "null"] },
    currency: { type: "string" },
    description: nStr,
    marketplace: nStr,
    location: nStr,
    listedAgo: nStr,
    sellerName: nStr,
    condition: condJson,
    quantity: { type: "integer", minimum: 1 },
    categorySlug: { type: "string" },
    brand: nStr,
    model: nStr,
    year: { type: ["integer", "null"] },
    attributes: attrs,
    visibleIssues: strArr,
    confidence: { type: "number" },
    warnings: strArr,
  },
};

export const searchFiltersJsonSchema = {
  type: "object",
  properties: {
    categories: strArr,
    brands: strArr,
    models: strArr,
    location: { type: "string" },
    radiusMiles: { type: "number" },
    minPrice: { type: "number" },
    maxPrice: { type: "number" },
    minResale: { type: "number" },
    minProfit: { type: "number" },
    minRoiPct: { type: "number" },
    conditions: { type: "array", items: { type: "string", enum: CONDITIONS } },
    maxListingAgeDays: { type: "number" },
    maxDaysToSell: { type: "number" },
    minDealScore: { type: "number" },
    maxRisk: { type: "string", enum: ["low", "medium", "high", "critical"] },
    repairNeeded: { type: "boolean" },
    sellerTypes: strArr,
    shippingAvailable: { type: "boolean" },
    titleStatus: strArr,
    maxMileage: { type: "number" },
    budget: { type: "number" },
    sort: { type: "string", enum: ["deal_score", "profit", "roi", "price_asc", "newest"] },
  },
};

export const listingDraftJsonSchema = {
  type: "object",
  required: ["title", "description", "specifications", "keywords", "marketplaceCategory", "recommendedPhotos", "disclosures", "negotiationStrategy"],
  properties: {
    title: { type: "string", maxLength: 120 },
    description: { type: "string" },
    specifications: { type: "array", items: { type: "object", required: ["label", "value"], properties: { label: { type: "string" }, value: { type: "string" } } } },
    keywords: strArr,
    marketplaceCategory: { type: "string" },
    recommendedPhotos: strArr,
    disclosures: strArr,
    negotiationStrategy: { type: "string" },
  },
};
