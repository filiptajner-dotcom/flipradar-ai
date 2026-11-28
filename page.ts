import "server-only";
import { redirect } from "next/navigation";
import { getStore, syncCategories } from "./data";
import type { OpportunitySummary } from "./data/types";
import type { OpportunityRow } from "@/components/app/bits";

export async function loadApp() {
  const store = await getStore();
  const session = await store.session();
  if (!session) redirect("/login");
  await syncCategories();
  return { store, session };
}

export function toRow(o: OpportunitySummary): OpportunityRow {
  return {
    id: o.id,
    isDemo: o.isDemo,
    title: o.listing.title,
    categoryName: o.report.category.name,
    askingPrice: o.listing.askingPrice,
    expectedResale: o.report.valuation.expected,
    netProfit: o.report.atAsking?.netProfit ?? null,
    roiPct: o.report.atAsking?.roiPct ?? null,
    score: o.report.score.score,
    label: o.report.score.label,
    confidence: o.report.valuation.confidence,
    risk: o.report.risk.level,
    source: o.isDemo ? "Demo data" : o.listing.source,
    url: o.listing.url ?? null,
    lastCheckedAt: o.listing.lastCheckedAt,
  };
}
