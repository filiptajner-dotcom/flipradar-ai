/**
 * Capital allocation optimizer.
 *
 * Chooses a subset of opportunities that maximizes risk-adjusted expected
 * profit per unit of time, subject to:
 *   • total investment ≤ budget − cash reserve
 *   • per-category concentration ≤ maxConcentrationPct of deployable capital
 *   • optional max number of concurrent items (inventory capacity)
 *
 * Exact branch-and-bound for ≤ 22 candidates, greedy (by efficiency) otherwise.
 * It only RECOMMENDS — the user makes all purchasing decisions.
 */
export interface AllocationCandidate {
  id: string;
  title: string;
  categorySlug: string;
  totalInvestment: number;
  expectedProfit: number;
  conservativeProfit: number;
  holdingDays: number;
  confidence: number; // 0-100
  storageUnits?: number;
}

export interface AllocationConstraints {
  budget: number;
  cashReservePct?: number; // default 15
  monthlyOperatingExpenses?: number; // reserved on top of cash reserve
  maxConcentrationPct?: number; // default 50
  maxItems?: number;
  storageCapacity?: number;
  riskAversion?: number; // 0 (use expected) .. 1 (use conservative). default 0.5
}

export interface AllocationResult {
  selected: AllocationCandidate[];
  deployable: number;
  invested: number;
  remainingCash: number;
  expectedProfit: number;
  riskAdjustedProfit: number;
  weightedHoldingDays: number;
  byCategory: Record<string, number>;
  excluded: { id: string; reason: string }[];
  method: "exact" | "greedy";
  notes: string[];
}

function utility(c: AllocationCandidate, riskAversion: number) {
  const p = c.expectedProfit * (1 - riskAversion) + c.conservativeProfit * riskAversion;
  const conf = 0.5 + 0.5 * (c.confidence / 100); // shrink toward 0 when evidence is weak
  // Capital that turns faster can be redeployed: normalize to a 30-day cycle (bounded).
  const velocity = Math.min(2, 30 / Math.max(7, c.holdingDays));
  return p * conf * (0.6 + 0.4 * velocity);
}

export function optimizeAllocation(cands: AllocationCandidate[], k: AllocationConstraints): AllocationResult {
  const reservePct = k.cashReservePct ?? 15;
  const ra = Math.min(1, Math.max(0, k.riskAversion ?? 0.5));
  const deployable = Math.max(0, k.budget * (1 - reservePct / 100) - (k.monthlyOperatingExpenses ?? 0));
  const maxPerCat = deployable * ((k.maxConcentrationPct ?? 50) / 100);
  const excluded: AllocationResult["excluded"] = [];
  const notes: string[] = [`Holding ${reservePct}% of budget as cash reserve${k.monthlyOperatingExpenses ? ` plus $${k.monthlyOperatingExpenses.toLocaleString()} for operating expenses` : ""}.`];

  const viable = cands.filter((c) => {
    if (c.totalInvestment <= 0) return excluded.push({ id: c.id, reason: "No investment amount" }), false;
    if (c.totalInvestment > deployable) return excluded.push({ id: c.id, reason: "Exceeds deployable capital" }), false;
    if (c.totalInvestment > maxPerCat) return excluded.push({ id: c.id, reason: "Exceeds category concentration limit" }), false;
    if (utility(c, ra) <= 0) return excluded.push({ id: c.id, reason: "Risk-adjusted profit is not positive" }), false;
    return true;
  });

  const feasible = (set: AllocationCandidate[]) => {
    const spend = set.reduce((s, c) => s + c.totalInvestment, 0);
    if (spend > deployable + 1e-6) return false;
    if (k.maxItems !== undefined && set.length > k.maxItems) return false;
    if (k.storageCapacity !== undefined && set.reduce((s, c) => s + (c.storageUnits ?? 0), 0) > k.storageCapacity) return false;
    const cat: Record<string, number> = {};
    for (const c of set) {
      cat[c.categorySlug] = (cat[c.categorySlug] ?? 0) + c.totalInvestment;
      if (cat[c.categorySlug] > maxPerCat + 1e-6) return false;
    }
    return true;
  };

  let best: AllocationCandidate[] = [];
  let bestU = 0;
  let method: AllocationResult["method"] = "exact";

  const sorted = [...viable].sort((a, b) => utility(b, ra) / b.totalInvestment - utility(a, ra) / a.totalInvestment);
  if (sorted.length <= 22) {
    const us = sorted.map((c) => utility(c, ra));
    const suffix = us.map((_, i) => us.slice(i).reduce((s, v) => s + v, 0));
    const rec = (i: number, cur: AllocationCandidate[], u: number) => {
      if (u > bestU) {
        bestU = u;
        best = [...cur];
      }
      if (i >= sorted.length || u + suffix[i] <= bestU) return;
      const next = [...cur, sorted[i]];
      if (feasible(next)) rec(i + 1, next, u + us[i]);
      rec(i + 1, cur, u);
    };
    rec(0, [], 0);
  } else {
    method = "greedy";
    for (const c of sorted) {
      const next = [...best, c];
      if (feasible(next)) best = next;
    }
    bestU = best.reduce((s, c) => s + utility(c, ra), 0);
    notes.push("Large candidate set — used a greedy efficiency heuristic (near-optimal, not guaranteed optimal).");
  }

  sorted.filter((c) => !best.includes(c)).forEach((c) => excluded.push({ id: c.id, reason: "Not selected — better risk-adjusted uses of capital, or constraint limits" }));

  const invested = best.reduce((s, c) => s + c.totalInvestment, 0);
  const byCategory: Record<string, number> = {};
  best.forEach((c) => (byCategory[c.categorySlug] = (byCategory[c.categorySlug] ?? 0) + c.totalInvestment));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    selected: best,
    deployable: r2(deployable),
    invested: r2(invested),
    remainingCash: r2(k.budget - invested),
    expectedProfit: r2(best.reduce((s, c) => s + c.expectedProfit, 0)),
    riskAdjustedProfit: r2(bestU),
    weightedHoldingDays: invested ? Math.round(best.reduce((s, c) => s + c.holdingDays * c.totalInvestment, 0) / invested) : 0,
    byCategory,
    excluded,
    method,
    notes,
  };
}
