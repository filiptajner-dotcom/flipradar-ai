import "server-only";
import type { Store } from "./data/types";
import { categoryMetrics, whatToFlipNext, type CategoryEvidence } from "./core/market";

/** Gather per-category evidence from the store (comps + current opportunities). */
export async function marketEvidence(store: Store) {
  const ops = await store.listOpportunities();
  const by = new Map<string, CategoryEvidence>();
  for (const o of ops) {
    const e = by.get(o.listing.categorySlug) ?? { categorySlug: o.listing.categorySlug, comps: [], opportunityScores: [], opportunityProfits: [], askingPrices: [], isDemo: true };
    e.comps.push(...o.report.valuation.compsUsed);
    e.opportunityScores.push(o.report.score.score);
    if (o.report.atAsking) e.opportunityProfits.push(o.report.atAsking.netProfit);
    e.askingPrices.push(o.listing.askingPrice);
    e.isDemo = e.isDemo && o.isDemo;
    by.set(o.listing.categorySlug, e);
  }
  return { ops, metrics: categoryMetrics([...by.values()]) };
}

export async function flipNext(store: Store) {
  const [{ metrics }, profile, inv] = await Promise.all([marketEvidence(store), store.getProfile(), store.listInventory()]);
  const o = profile.onboarding;
  return whatToFlipNext(metrics, { budget: profile.prefs.purchasingBudget, maxPerItem: profile.prefs.maxPerItem, experience: o.experience ?? "beginner", repairCapabilities: o.repairCapabilities ?? [], logistics: o.logistics ?? [], industries: o.industries ?? [], riskTolerance: profile.prefs.riskTolerance }, inv);
}
