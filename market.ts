/**
 * Market intelligence computed ONLY from available evidence (comparables,
 * current opportunities, the user's own transactions). Every metric carries
 * its sample size; categories without data are reported as "insufficient data".
 */
import { categories } from "./categories";
import type { Comparable } from "./types";
import type { InventoryRecord } from "./analytics";
import { computeAnalytics } from "./analytics";

export interface CategoryEvidence {
  categorySlug: string;
  comps: Comparable[];
  opportunityScores: number[];
  opportunityProfits: number[];
  askingPrices: number[];
  isDemo: boolean;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface CategoryMetrics {
  categorySlug: string;
  name: string;
  group: string;
  sampleSize: number;
  completedSales90d: number;
  medianSalePrice: number | null;
  medianAskingPrice: number | null;
  /** (median active ask − median sale) / median sale. Positive = sellers ask above what sells. */
  askToSaleSpreadPct: number | null;
  /** price trend: median of last 45d sales vs prior 45-90d, null if either side < 2 points */
  trendPct: number | null;
  avgOpportunityScore: number | null;
  medianOpportunityProfit: number | null;
  inSeason: boolean;
  typicalDaysToSell: number;
  dataQuality: "insufficient" | "thin" | "adequate";
  isDemo: boolean;
}

export function categoryMetrics(ev: CategoryEvidence[], now = new Date()): CategoryMetrics[] {
  const month = now.getMonth() + 1;
  return ev.map((e) => {
    const cat = categories.get(e.categorySlug);
    const ageDays = (c: Comparable) => (now.getTime() - new Date(c.observedAt).getTime()) / 86_400_000;
    const sales = e.comps.filter((c) => c.evidence === "verified_sale" || c.evidence === "reported_sale");
    const asks = e.comps.filter((c) => c.evidence === "active_listing").map((c) => c.price);
    const recent = sales.filter((c) => ageDays(c) <= 45).map((c) => c.price);
    const prior = sales.filter((c) => ageDays(c) > 45 && ageDays(c) <= 90).map((c) => c.price);
    const ms = median(sales.map((c) => c.price));
    const ma = median(asks);
    const mr = median(recent);
    const mp = median(prior);
    const n = e.comps.length;
    return {
      categorySlug: e.categorySlug,
      name: cat.name,
      group: cat.group,
      sampleSize: n,
      completedSales90d: sales.filter((c) => ageDays(c) <= 90).length,
      medianSalePrice: ms,
      medianAskingPrice: ma,
      askToSaleSpreadPct: ms && ma ? Math.round(((ma - ms) / ms) * 1000) / 10 : null,
      trendPct: recent.length >= 2 && prior.length >= 2 && mp ? Math.round(((mr! - mp) / mp) * 1000) / 10 : null,
      avgOpportunityScore: e.opportunityScores.length ? Math.round(e.opportunityScores.reduce((s, v) => s + v, 0) / e.opportunityScores.length) : null,
      medianOpportunityProfit: median(e.opportunityProfits),
      inSeason: !!cat.valuation.peakMonths?.includes(month),
      typicalDaysToSell: cat.valuation.typicalDaysToSell,
      dataQuality: n < 3 ? "insufficient" : n < 8 ? "thin" : "adequate",
      isDemo: e.isDemo,
    };
  });
}

export interface FlipNextInput {
  budget: number;
  maxPerItem: number;
  experience: "beginner" | "intermediate" | "expert";
  repairCapabilities: string[];
  logistics: string[]; // "pickup truck", "trailer", "storage", "shipping"
  industries: string[];
  riskTolerance: "low" | "medium" | "high";
}

export interface FlipNextRecommendation {
  categorySlug: string;
  name: string;
  fit: number; // 0-100
  reasons: string[];
  cautions: string[];
  basis: string;
}

/** "What should I flip next?" — transparent, rule-based fit scoring. */
export function whatToFlipNext(metrics: CategoryMetrics[], input: FlipNextInput, history: InventoryRecord[] = []): FlipNextRecommendation[] {
  const hist = computeAnalytics(history).byCategory;
  const heavy = new Set(["Vehicles", "Powersports", "Marine", "Equipment"]);
  return metrics
    .filter((m) => m.dataQuality !== "insufficient" || hist.some((h) => h.key === m.categorySlug))
    .map((m) => {
      const cat = categories.get(m.categorySlug);
      const reasons: string[] = [];
      const cautions: string[] = [];
      let fit = 50;
      const price = m.medianSalePrice ?? m.medianAskingPrice ?? 0;
      if (price > 0 && price * 0.7 > input.maxPerItem) {
        fit -= 30;
        cautions.push(`Typical items (~$${Math.round(price).toLocaleString()}) exceed your per-item max.`);
      } else if (price > 0) {
        fit += 8;
        reasons.push(`Typical sale price ~$${Math.round(price).toLocaleString()} fits your budget.`);
      }
      if (m.avgOpportunityScore !== null) {
        fit += (m.avgOpportunityScore - 50) * 0.4;
        reasons.push(`Current opportunities average a ${m.avgOpportunityScore} deal score.`);
      }
      if (m.medianOpportunityProfit !== null && m.medianOpportunityProfit > 0) reasons.push(`Median estimated profit on current opportunities: $${Math.round(m.medianOpportunityProfit).toLocaleString()}.`);
      if (m.inSeason) {
        fit += 5;
        reasons.push("Seasonal demand is typically stronger now.");
      }
      if (m.typicalDaysToSell <= 14) {
        fit += 5;
        reasons.push(`Fast-moving category (~${m.typicalDaysToSell} days to sell).`);
      }
      const h = hist.find((x) => x.key === m.categorySlug);
      if (h && h.sales >= 2) {
        const bump = Math.max(-20, Math.min(20, (h.roiPct ?? 0) / 5));
        fit += bump;
        (bump >= 0 ? reasons : cautions).push(`Your history: ${h.sales} sales, ${h.roiPct ?? "n/a"}% avg ROI.`);
      }
      if (heavy.has(cat.group) && !input.logistics.some((l) => /truck|trailer|transport/i.test(l))) {
        fit -= 12;
        cautions.push("Usually requires a truck, trailer or paid transport.");
      }
      if (cat.valuation.method === "comps_scarcity" && input.experience === "beginner") {
        fit -= 10;
        cautions.push("Authentication risk is high for beginners — budget for professional authentication.");
      }
      if ((cat.complianceNotes?.length ?? 0) > 0) cautions.push(cat.complianceNotes![0]);
      if (input.riskTolerance === "low" && (cat.valuation.method === "comps_scarcity" || cat.group === "Wholesale & Liquidation")) fit -= 8;
      if (input.industries.includes(m.categorySlug)) {
        fit += 6;
        reasons.push("Matches an industry you selected.");
      }
      if (m.dataQuality === "thin") cautions.push(`Limited data (${m.sampleSize} data points) — treat as directional.`);
      return { categorySlug: m.categorySlug, name: m.name, fit: Math.round(Math.max(0, Math.min(100, fit))), reasons, cautions, basis: `${m.sampleSize} data points${m.isDemo ? " (demo data)" : ""}` };
    })
    .sort((a, b) => b.fit - a.fit);
}
