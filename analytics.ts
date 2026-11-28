/**
 * Business analytics from REAL inventory & transactions only.
 * Realized results (sold items) are kept strictly separate from unrealized
 * estimates (owned, unsold items).
 */
import { OWNED_STAGES, type InventoryStage } from "./types";

export interface InventoryRecord {
  id: string;
  title: string;
  categorySlug: string;
  brand?: string | null;
  stage: InventoryStage;
  quantity?: number;
  purchasePrice: number;
  purchaseDate?: string | null;
  repairCost?: number;
  transportCost?: number;
  storageCost?: number;
  otherCost?: number;
  listPrice?: number | null;
  salePrice?: number | null;
  saleDate?: string | null;
  sellingFees?: number;
  estimatedResale?: number | null;
  estimatedProfit?: number | null;
  isDemo?: boolean;
}

export interface OperatingExpense {
  amount: number;
  date: string;
  category: string;
}

export const itemCost = (i: InventoryRecord) => i.purchasePrice + (i.repairCost ?? 0) + (i.transportCost ?? 0) + (i.storageCost ?? 0) + (i.otherCost ?? 0);

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface AnalyticsOptions {
  from?: Date;
  to?: Date;
  purchasingBudget?: number;
}

export function computeAnalytics(items: InventoryRecord[], expenses: OperatingExpense[] = [], opts: AnalyticsOptions = {}) {
  const from = opts.from?.getTime() ?? -Infinity;
  const to = opts.to?.getTime() ?? Infinity;
  const inRange = (d?: string | null) => !!d && new Date(d).getTime() >= from && new Date(d).getTime() <= to;

  const sold = items.filter((i) => i.stage === "sold" && i.salePrice != null && inRange(i.saleDate));
  const owned = items.filter((i) => OWNED_STAGES.includes(i.stage));
  const opex = expenses.filter((e) => inRange(e.date)).reduce((s, e) => s + e.amount, 0);

  const revenue = sold.reduce((s, i) => s + (i.salePrice ?? 0), 0);
  const cogs = sold.reduce((s, i) => s + itemCost(i), 0);
  const fees = sold.reduce((s, i) => s + (i.sellingFees ?? 0), 0);
  const grossProfit = revenue - cogs;
  const itemNet = (i: InventoryRecord) => (i.salePrice ?? 0) - itemCost(i) - (i.sellingFees ?? 0);
  const netBeforeOpex = sold.reduce((s, i) => s + itemNet(i), 0);
  const netProfit = netBeforeOpex - opex;
  const rois = sold.filter((i) => itemCost(i) > 0).map((i) => (itemNet(i) / itemCost(i)) * 100);

  const holding = sold.filter((i) => i.purchaseDate && i.saleDate).map((i) => (new Date(i.saleDate!).getTime() - new Date(i.purchaseDate!).getTime()) / DAY);
  const capitalTiedUp = owned.reduce((s, i) => s + itemCost(i), 0);
  const unsoldEstValue = owned.reduce((s, i) => s + (i.estimatedResale ?? i.listPrice ?? 0), 0);
  const unrealizedProfit = owned.reduce((s, i) => s + ((i.estimatedResale ?? i.listPrice ?? itemCost(i)) - itemCost(i)), 0);

  const monthly = new Map<string, { revenue: number; profit: number; sales: number }>();
  sold.forEach((i) => {
    const k = i.saleDate!.slice(0, 7);
    const m = monthly.get(k) ?? { revenue: 0, profit: 0, sales: 0 };
    m.revenue += i.salePrice ?? 0;
    m.profit += itemNet(i);
    m.sales++;
    monthly.set(k, m);
  });
  expenses.filter((e) => inRange(e.date)).forEach((e) => {
    const k = e.date.slice(0, 7);
    const m = monthly.get(k) ?? { revenue: 0, profit: 0, sales: 0 };
    m.profit -= e.amount;
    monthly.set(k, m);
  });

  const group = (key: (i: InventoryRecord) => string) => {
    const g = new Map<string, { key: string; sales: number; revenue: number; profit: number; cost: number }>();
    sold.forEach((i) => {
      const k = key(i) || "Unknown";
      const v = g.get(k) ?? { key: k, sales: 0, revenue: 0, profit: 0, cost: 0 };
      v.sales++;
      v.revenue += i.salePrice ?? 0;
      v.profit += itemNet(i);
      v.cost += itemCost(i);
      g.set(k, v);
    });
    return [...g.values()]
      .map((v) => ({ ...v, revenue: r2(v.revenue), profit: r2(v.profit), roiPct: v.cost ? r2((v.profit / v.cost) * 100) : null }))
      .sort((a, b) => b.profit - a.profit);
  };

  const withEst = sold.filter((i) => i.estimatedProfit != null);
  const actualVsEstimated = withEst.map((i) => ({ id: i.id, title: i.title, estimated: r2(i.estimatedProfit!), actual: r2(itemNet(i)), delta: r2(itemNet(i) - i.estimatedProfit!) }));

  // Turnover: COGS over period ÷ current inventory at cost (approximation of average inventory).
  const turnover = capitalTiedUp > 0 ? r2(cogs / capitalTiedUp) : null;

  const aging = owned.map((i) => ({ id: i.id, title: i.title, stage: i.stage, days: i.purchaseDate ? Math.round((Date.now() - new Date(i.purchaseDate).getTime()) / DAY) : null, cost: r2(itemCost(i)) }));

  return {
    realized: {
      salesCount: sold.length,
      revenue: r2(revenue),
      costOfGoods: r2(cogs),
      sellingFees: r2(fees),
      grossProfit: r2(grossProfit),
      operatingExpenses: r2(opex),
      netProfit: r2(netProfit),
      avgProfitPerSale: sold.length ? r2(netBeforeOpex / sold.length) : null,
      avgRoiPct: rois.length ? r2(rois.reduce((s, v) => s + v, 0) / rois.length) : null,
      avgHoldingDays: holding.length ? Math.round(holding.reduce((s, v) => s + v, 0) / holding.length) : null,
    },
    unrealized: {
      ownedCount: owned.length,
      capitalTiedUp: r2(capitalTiedUp),
      estimatedValue: r2(unsoldEstValue),
      estimatedProfit: r2(unrealizedProfit),
      label: "Estimates — not realized results",
    },
    availableCapital: opts.purchasingBudget !== undefined ? r2(opts.purchasingBudget - capitalTiedUp) : null,
    inventoryTurnover: turnover,
    monthly: [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, revenue: r2(v.revenue), profit: r2(v.profit), sales: v.sales })),
    byCategory: group((i) => i.categorySlug),
    byBrand: group((i) => i.brand ?? ""),
    actualVsEstimated,
    estimateAccuracyPct: actualVsEstimated.length ? r2((actualVsEstimated.reduce((s, x) => s + x.actual, 0) / Math.max(1, actualVsEstimated.reduce((s, x) => s + x.estimated, 0))) * 100) : null,
    aging: aging.sort((a, b) => (b.days ?? 0) - (a.days ?? 0)),
  };
}
export type Analytics = ReturnType<typeof computeAnalytics>;

/** Data-driven learning signal for the AI advisor: what has actually worked for THIS business. */
export function performanceInsights(items: InventoryRecord[]) {
  const a = computeAnalytics(items);
  const insights: string[] = [];
  const cats = a.byCategory.filter((c) => c.sales >= 2);
  if (cats.length >= 2) {
    const best = cats[0];
    const worst = cats[cats.length - 1];
    insights.push(`Best category by realized profit: ${best.key} ($${best.profit.toLocaleString()} over ${best.sales} sales, ROI ${best.roiPct ?? "n/a"}%).`);
    if (worst.profit < best.profit) insights.push(`Weakest category: ${worst.key} ($${worst.profit.toLocaleString()} over ${worst.sales} sales).`);
  }
  const brands = a.byBrand.filter((b) => b.sales >= 2 && b.key !== "Unknown");
  if (brands.length) insights.push(`Top brand: ${brands[0].key} (avg $${Math.round(brands[0].profit / brands[0].sales)} per sale).`);
  const returned = items.filter((i) => i.stage === "returned");
  if (returned.length) insights.push(`${returned.length} returned item(s) — review categories with returns before re-sourcing.`);
  if (a.estimateAccuracyPct !== null) insights.push(`Actual profit has been ${a.estimateAccuracyPct}% of estimated profit on tracked sales.`);
  const stale = a.aging.filter((x) => (x.days ?? 0) > 60);
  if (stale.length) insights.push(`${stale.length} item(s) held over 60 days, tying up $${Math.round(stale.reduce((s, x) => s + x.cost, 0)).toLocaleString()}.`);
  return { insights, sampleSize: a.realized.salesCount };
}
