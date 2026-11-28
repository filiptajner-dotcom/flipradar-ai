/**
 * Opportunity analysis orchestrator — combines valuation, financials, risk,
 * deal score and negotiation into one report. Fully deterministic; the AI
 * layer only supplies *inputs* (identification, extracted fields, suggested
 * comps clearly labeled ai_estimate) and optional prose.
 */
import { categories, checkProhibited } from "./categories";
import { calculateScenarios, maxPurchasePrice, type DealCostInput, type DealFinancials, type MaxPurchaseResult, type ScenarioName } from "./finance";
import { valueProduct, type ValuationOptions, type ValuationResult } from "./valuation";
import { assessRisk, type RiskAssessment } from "./risk";
import { computeDealScore, type BusinessModel, type DealScoreResult, type ScoreWeights } from "./dealScore";
import { planOffer, templateMessage, type CommunicationStyle, type OfferPlan } from "./negotiation";
import { haversineMiles } from "./dedupe";
import type { Comparable, NormalizedListing } from "./types";

export interface UserDealPreferences {
  minProfit: number;
  minRoiPct: number;
  businessModel: BusinessModel;
  sourcingRadiusMiles: number;
  home?: { lat: number; lng: number };
  style?: CommunicationStyle;
  customWeights?: Partial<ScoreWeights>;
  /** Override default selling fees (e.g. user sells on a specific marketplace) */
  sellingFeePct?: number;
}

export const DEFAULT_PREFS: UserDealPreferences = { minProfit: 100, minRoiPct: 25, businessModel: "individual", sourcingRadiusMiles: 50, style: "friendly" };

export type CostAssumptions = Partial<Omit<DealCostInput, "purchasePrice" | "resalePrice">>;

export interface OpportunityReport {
  listing: NormalizedListing;
  category: { slug: string; name: string; group: string };
  blocked: { blocked: boolean; reasons: string[] };
  valuation: ValuationResult;
  costAssumptions: DealCostInput;
  assumptionNotes: string[];
  scenarios: Record<ScenarioName, DealFinancials> | null;
  atAsking: DealFinancials | null;
  maxPurchase: MaxPurchaseResult | null;
  offer: OfferPlan;
  score: DealScoreResult;
  risk: RiskAssessment;
  estimatedDaysToSell: number;
  distanceMiles: number | null;
  sellerQuestions: string[];
  messages: { inquiry: string; offer: string };
  disclaimer: string;
  generatedAt: string;
}

const REPAIR_SHARE_BY_CONDITION: Record<string, number> = { fair: 0.05, poor: 0.15, for_parts: 0.3 };

export function analyzeOpportunity(listing: NormalizedListing, comps: Comparable[], prefs: UserDealPreferences = DEFAULT_PREFS, costs: CostAssumptions = {}, opts: { now?: Date; overrides?: ValuationOptions["overrides"]; demandIndex?: number | null; listingAgeDays?: number; priceDrops?: number } = {}): OpportunityReport {
  const now = opts.now ?? new Date();
  const cat = categories.get(listing.categorySlug);
  const blocked = checkProhibited(`${listing.title} ${listing.description ?? ""}`);
  const notes: string[] = [];

  const valuation = valueProduct(
    { categorySlug: cat.slug, condition: listing.condition, year: listing.year ?? (typeof listing.attributes.year === "number" ? listing.attributes.year : undefined), attributes: listing.attributes },
    comps,
    { now, overrides: opts.overrides },
  );

  const qty = Math.max(1, listing.quantity);
  const expected = valuation.expected;

  // Default cost assumptions — every one is visible & editable in the UI.
  let repair = costs.preparation?.repair;
  if (repair === undefined) {
    const share = REPAIR_SHARE_BY_CONDITION[listing.condition ?? ""] ?? 0;
    repair = expected ? Math.round(expected * share * qty) : 0;
    if (repair > 0) notes.push(`Repair estimate of $${repair.toLocaleString()} assumed from "${listing.condition}" condition — replace with a real quote.`);
  }
  const holdingDays = costs.holding?.holdingDays ?? Math.round(cat.valuation.typicalDaysToSell * (listing.condition === "poor" || listing.condition === "for_parts" ? 1.5 : 1) * (qty > 1 ? Math.min(3, 1 + Math.log10(qty)) : 1));
  const marketplaceFeePct = costs.selling?.marketplaceFeePct ?? prefs.sellingFeePct ?? cat.defaults.marketplaceFeePct;
  if (costs.selling?.marketplaceFeePct === undefined) notes.push(`Selling fee ${marketplaceFeePct}% is the ${cat.name} default — set your actual marketplace fee.`);
  notes.push(`Holding period ~${holdingDays} days is a category-typical estimate, not observed data.`);

  const costInput: DealCostInput = {
    purchasePrice: listing.askingPrice,
    resalePrice: (expected ?? 0) * qty,
    acquisition: { buyerPremiumPct: 0, purchaseTaxPct: 0, flatFees: 0, ...costs.acquisition },
    preparation: { refurbishment: 0, cleaning: cat.defaults.prepCost * Math.min(qty, 50), ...costs.preparation, repair },
    transportation: { transport: 0, inboundShipping: 0, ...costs.transportation },
    selling: { paymentFeePct: cat.defaults.paymentFeePct, fixedFees: 0, outboundShipping: 0, auctionSellerFeePct: 0, salesTaxCollectedByYou: 0, ...costs.selling, marketplaceFeePct },
    holding: { storagePerDay: cat.defaults.storageCostPerDay, capitalCostAnnualPct: 0, ...costs.holding, holdingDays },
  };

  const hasValue = valuation.conservative !== null && valuation.expected !== null && valuation.optimistic !== null;
  const scenarios = hasValue
    ? calculateScenarios(costInput, { resale: { conservative: valuation.conservative! * qty, expected: valuation.expected! * qty, optimistic: valuation.optimistic! * qty } })
    : null;
  const atAsking = scenarios?.expected ?? null;
  const { purchasePrice: _p, ...noPrice } = costInput;
  const maxPurchase = hasValue ? maxPurchasePrice(noPrice, prefs.minProfit, prefs.minRoiPct) : null;

  const distanceMiles = prefs.home && listing.location?.lat !== undefined && listing.location.lng !== undefined ? Math.round(haversineMiles(prefs.home, { lat: listing.location.lat, lng: listing.location.lng })) : null;

  const risk = assessRisk({ categorySlug: cat.slug, title: listing.title, description: listing.description, askingPrice: listing.askingPrice / qty, expectedValue: expected, attributes: { ...listing.attributes, year: listing.year ?? listing.attributes.year }, imageCount: listing.imageUrls.length, year: listing.year, sellerType: listing.sellerType });

  const ti = atAsking?.totalInvestment ?? listing.askingPrice;
  const repairShare = ti > 0 ? ((costInput.preparation?.repair ?? 0) + (costInput.preparation?.refurbishment ?? 0)) / ti : 0;

  const score = computeDealScore({
    roiPct: atAsking?.roiPct ?? null,
    netProfit: atAsking?.netProfit ?? 0,
    minRoiPct: prefs.minRoiPct,
    minProfit: prefs.minProfit,
    demand: opts.demandIndex ?? null,
    expectedDaysToSell: holdingDays,
    typicalDaysToSell: cat.valuation.typicalDaysToSell,
    repairShare,
    researchConfidence: valuation.confidence,
    hasCompletedSales: valuation.evidence.hasCompletedSales,
    distanceMiles,
    sourcingRadiusMiles: prefs.sourcingRadiusMiles,
    shippingAvailable: listing.shippingAvailable,
    riskFlags: risk.flags,
    missingInfo: risk.missingInfo,
    businessModel: prefs.businessModel,
    customWeights: prefs.customWeights,
  });
  if (blocked.blocked) {
    score.score = 0;
    score.label = "Low priority";
    score.caps.push("Blocked: prohibited or restricted merchandise.");
  }

  const listingAgeDays = opts.listingAgeDays ?? (listing.listedAt ? Math.round((now.getTime() - new Date(listing.listedAt).getTime()) / 86_400_000) : undefined);
  const offer = planOffer({ askingPrice: listing.askingPrice, maxPurchasePrice: maxPurchase?.maxPurchasePrice ?? null, expectedResale: expected, listingAgeDays, priceDrops: opts.priceDrops, quantity: qty });

  const sellerQuestions = [
    ...risk.missingInfo.slice(0, 4).map((m) => `Could you share the ${m.toLowerCase()}?`),
    ...cat.inspectionChecklist.slice(0, 3).map((c) => `Would you be OK with me checking this: ${c.charAt(0).toLowerCase() + c.slice(1)}?`),
    "Are there any known issues or repairs I should know about?",
  ].slice(0, 7);

  const style = prefs.style ?? "friendly";
  return {
    listing,
    category: { slug: cat.slug, name: cat.name, group: cat.group },
    blocked,
    valuation,
    costAssumptions: costInput,
    assumptionNotes: notes,
    scenarios,
    atAsking,
    maxPurchase,
    offer,
    score,
    risk,
    estimatedDaysToSell: holdingDays,
    distanceMiles,
    sellerQuestions,
    messages: {
      inquiry: templateMessage("inquiry", { title: listing.title, style, questions: sellerQuestions.slice(0, 3) }),
      offer: templateMessage(qty > 5 ? "bulk" : prefs.businessModel === "dealer" ? "dealer" : "offer", { title: listing.title, offer: offer.openingOffer, style, quantity: qty }),
    },
    disclaimer: "Estimates only — not a guarantee of returns. Values derive from the evidence shown; verify condition, authenticity and ownership before purchasing.",
    generatedAt: now.toISOString(),
  };
}
