/**
 * Deterministic financial engine. No AI is involved in any number produced here.
 *
 *   Total investment = purchase price + acquisition + preparation + transportation
 *   Net profit       = resale revenue − total investment − selling expenses − holding expenses
 *   ROI              = net profit ÷ total investment × 100
 *   Profit margin    = net profit ÷ resale revenue × 100
 *
 * Every expense lives in exactly one bucket to avoid double counting:
 *   • inbound shipping/transport → transportation
 *   • outbound shipping to the buyer → selling
 *   • percentage fees on the purchase (buyer's premium, purchase tax) → acquisition
 *   • percentage fees on the sale (marketplace, payment processing) → selling
 */
import { z } from "zod";

const nonNeg = z.number().finite().min(0);
const pct = z.number().finite().min(0).max(100);

export const dealCostSchema = z.object({
  purchasePrice: nonNeg,
  resalePrice: nonNeg,
  acquisition: z
    .object({
      buyerPremiumPct: pct.default(0),
      purchaseTaxPct: pct.default(0),
      flatFees: nonNeg.default(0), // title, registration, auction gate fees, etc.
    })
    .default({}),
  preparation: z
    .object({
      repair: nonNeg.default(0),
      refurbishment: nonNeg.default(0),
      cleaning: nonNeg.default(0),
    })
    .default({}),
  transportation: z
    .object({
      transport: nonNeg.default(0), // fuel, trailer, hauling to you
      inboundShipping: nonNeg.default(0),
    })
    .default({}),
  selling: z
    .object({
      marketplaceFeePct: pct.default(0),
      paymentFeePct: pct.default(0),
      auctionSellerFeePct: pct.default(0),
      fixedFees: nonNeg.default(0), // listing fees, per-order fees
      outboundShipping: nonNeg.default(0), // only if seller-paid
      salesTaxCollectedByYou: nonNeg.default(0), // pass-through you must remit, if not handled by the marketplace
    })
    .default({}),
  holding: z
    .object({
      storagePerDay: nonNeg.default(0),
      holdingDays: nonNeg.default(0),
      capitalCostAnnualPct: pct.default(0), // opportunity cost / financing interest
    })
    .default({}),
});

export type DealCostInput = z.input<typeof dealCostSchema>;
export type DealCost = z.output<typeof dealCostSchema>;

export interface DealFinancials {
  purchasePrice: number;
  resalePrice: number;
  acquisitionExpenses: number;
  preparationExpenses: number;
  transportationExpenses: number;
  totalInvestment: number;
  sellingExpenses: number;
  holdingExpenses: number;
  netProfit: number;
  /** null when total investment is 0 (undefined ROI) */
  roiPct: number | null;
  /** null when resale revenue is 0 */
  marginPct: number | null;
  /** Resale price at which net profit = 0. null if fees ≥ 100% of revenue. */
  breakEvenResale: number | null;
  /** Cash that must be funded before the item sells */
  capitalAtRisk: number;
  holdingDays: number;
  breakdown: { label: string; bucket: "acquisition" | "preparation" | "transportation" | "selling" | "holding"; amount: number }[];
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const safeDiv = (a: number, b: number): number | null => (b > 0 ? a / b : null);

function sellingPctFraction(c: DealCost) {
  return (c.selling.marketplaceFeePct + c.selling.paymentFeePct + c.selling.auctionSellerFeePct) / 100;
}
function acquisitionPctFraction(c: DealCost) {
  return (c.acquisition.buyerPremiumPct + c.acquisition.purchaseTaxPct) / 100;
}
/** Costs that are fixed regardless of purchase price (part of total investment) */
function fixedInvestment(c: DealCost) {
  return (
    c.acquisition.flatFees +
    c.preparation.repair +
    c.preparation.refurbishment +
    c.preparation.cleaning +
    c.transportation.transport +
    c.transportation.inboundShipping
  );
}
function sellingFixed(c: DealCost) {
  return c.selling.fixedFees + c.selling.outboundShipping + c.selling.salesTaxCollectedByYou;
}
function holdingFor(c: DealCost, totalInvestment: number) {
  const storage = c.holding.storagePerDay * c.holding.holdingDays;
  const capital = totalInvestment * (c.holding.capitalCostAnnualPct / 100) * (c.holding.holdingDays / 365);
  return { storage, capital, total: storage + capital };
}

export function calculateDeal(input: DealCostInput): DealFinancials {
  const c = dealCostSchema.parse(input);
  const P = c.purchasePrice;
  const R = c.resalePrice;

  const buyerPremium = P * (c.acquisition.buyerPremiumPct / 100);
  const purchaseTax = P * (c.acquisition.purchaseTaxPct / 100);
  const acquisitionExpenses = buyerPremium + purchaseTax + c.acquisition.flatFees;
  const preparationExpenses = c.preparation.repair + c.preparation.refurbishment + c.preparation.cleaning;
  const transportationExpenses = c.transportation.transport + c.transportation.inboundShipping;
  const totalInvestment = P + acquisitionExpenses + preparationExpenses + transportationExpenses;

  const marketplaceFees = R * (c.selling.marketplaceFeePct / 100);
  const paymentFees = R * (c.selling.paymentFeePct / 100);
  const auctionFees = R * (c.selling.auctionSellerFeePct / 100);
  const sellingExpenses = marketplaceFees + paymentFees + auctionFees + sellingFixed(c);

  const holding = holdingFor(c, totalInvestment);
  const netProfit = R - totalInvestment - sellingExpenses - holding.total;

  const p = sellingPctFraction(c);
  const breakEvenResale = p < 1 ? (totalInvestment + sellingFixed(c) + holding.total) / (1 - p) : null;

  const breakdown: DealFinancials["breakdown"] = [
    { label: "Buyer's premium", bucket: "acquisition" as const, amount: buyerPremium },
    { label: "Purchase tax", bucket: "acquisition" as const, amount: purchaseTax },
    { label: "Acquisition fees", bucket: "acquisition" as const, amount: c.acquisition.flatFees },
    { label: "Repairs", bucket: "preparation" as const, amount: c.preparation.repair },
    { label: "Refurbishment", bucket: "preparation" as const, amount: c.preparation.refurbishment },
    { label: "Cleaning", bucket: "preparation" as const, amount: c.preparation.cleaning },
    { label: "Transport", bucket: "transportation" as const, amount: c.transportation.transport },
    { label: "Inbound shipping", bucket: "transportation" as const, amount: c.transportation.inboundShipping },
    { label: "Marketplace fees", bucket: "selling" as const, amount: marketplaceFees },
    { label: "Payment processing", bucket: "selling" as const, amount: paymentFees },
    { label: "Auction seller fees", bucket: "selling" as const, amount: auctionFees },
    { label: "Fixed selling fees", bucket: "selling" as const, amount: c.selling.fixedFees },
    { label: "Outbound shipping", bucket: "selling" as const, amount: c.selling.outboundShipping },
    { label: "Sales tax remitted", bucket: "selling" as const, amount: c.selling.salesTaxCollectedByYou },
    { label: "Storage", bucket: "holding" as const, amount: holding.storage },
    { label: "Cost of capital", bucket: "holding" as const, amount: holding.capital },
  ]
    .filter((b) => b.amount > 0)
    .map((b) => ({ ...b, amount: round2(b.amount) }));

  return {
    purchasePrice: round2(P),
    resalePrice: round2(R),
    acquisitionExpenses: round2(acquisitionExpenses),
    preparationExpenses: round2(preparationExpenses),
    transportationExpenses: round2(transportationExpenses),
    totalInvestment: round2(totalInvestment),
    sellingExpenses: round2(sellingExpenses),
    holdingExpenses: round2(holding.total),
    netProfit: round2(netProfit),
    roiPct: (() => {
      const v = safeDiv(netProfit, totalInvestment);
      return v === null ? null : round2(v * 100);
    })(),
    marginPct: (() => {
      const v = safeDiv(netProfit, R);
      return v === null ? null : round2(v * 100);
    })(),
    breakEvenResale: breakEvenResale === null ? null : round2(breakEvenResale),
    capitalAtRisk: round2(totalInvestment + holding.total),
    holdingDays: c.holding.holdingDays,
    breakdown,
  };
}

export interface MaxPurchaseResult {
  /** Highest purchase price satisfying BOTH min profit and min ROI. null → not viable at any price. */
  maxPurchasePrice: number | null;
  byProfit: number | null;
  byRoi: number | null;
  bindingConstraint: "profit" | "roi" | "none";
}

/**
 * Solve for the maximum purchase price P such that
 *   net(P) ≥ minProfit   and   net(P) / TI(P) ≥ minRoiPct/100
 *
 * With a = acquisition % on price, K = fixed investment, S = selling expenses,
 * H = holding expenses (cost of capital is approximated at the solved TI by
 * fixed-point iteration so the answer stays exact):
 *   TI(P)  = P(1+a) + K
 *   net(P) = R − S − H − TI(P)
 *   profit: P ≤ (R − S − H − K − minProfit) / (1+a)
 *   ROI:    P ≤ ((R − S − H)/(1+r) − K) / (1+a)
 */
export function maxPurchasePrice(input: Omit<DealCostInput, "purchasePrice">, minProfit: number, minRoiPct: number): MaxPurchaseResult {
  const c = dealCostSchema.parse({ ...input, purchasePrice: 0 });
  const R = c.resalePrice;
  const a = acquisitionPctFraction(c);
  const K = fixedInvestment(c);
  const S = R * sellingPctFraction(c) + sellingFixed(c);
  const r = Math.max(0, minRoiPct) / 100;
  const storage = c.holding.storagePerDay * c.holding.holdingDays;
  const capRate = (c.holding.capitalCostAnnualPct / 100) * (c.holding.holdingDays / 365);

  // H depends on TI through cost of capital: H = storage + capRate·TI. Solve in closed form.
  //   profit: R − S − storage − TI(1+capRate) ≥ minProfit → TI ≤ (R − S − storage − minProfit)/(1+capRate)
  //   ROI:    R − S − storage − TI(1+capRate) ≥ r·TI       → TI ≤ (R − S − storage)/(1+capRate+r)
  const tiByProfit = (R - S - storage - Math.max(0, minProfit)) / (1 + capRate);
  const tiByRoi = (R - S - storage) / (1 + capRate + r);
  const toP = (ti: number) => (ti - K) / (1 + a);
  const byProfit = toP(tiByProfit);
  const byRoi = toP(tiByRoi);
  const best = Math.min(byProfit, byRoi);

  // Round DOWN to the cent so the returned price never violates a constraint.
  const floor2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100;
  return {
    maxPurchasePrice: best > 0 ? floor2(best) : null,
    byProfit: byProfit > 0 ? floor2(byProfit) : null,
    byRoi: byRoi > 0 ? floor2(byRoi) : null,
    bindingConstraint: best <= 0 ? "none" : byProfit <= byRoi ? "profit" : "roi",
  };
}

export type ScenarioName = "conservative" | "expected" | "optimistic";

export interface ScenarioAssumptions {
  resale: Record<ScenarioName, number>;
  /** multipliers applied to repair/refurb/holding-days per scenario */
  repairMultiplier?: Partial<Record<ScenarioName, number>>;
  holdingMultiplier?: Partial<Record<ScenarioName, number>>;
}

const DEFAULT_REPAIR_MULT: Record<ScenarioName, number> = { conservative: 1.3, expected: 1, optimistic: 0.9 };
const DEFAULT_HOLD_MULT: Record<ScenarioName, number> = { conservative: 1.5, expected: 1, optimistic: 0.75 };

export function calculateScenarios(base: DealCostInput, s: ScenarioAssumptions): Record<ScenarioName, DealFinancials> {
  const parsed = dealCostSchema.parse(base);
  const out = {} as Record<ScenarioName, DealFinancials>;
  (["conservative", "expected", "optimistic"] as ScenarioName[]).forEach((name) => {
    const rm = s.repairMultiplier?.[name] ?? DEFAULT_REPAIR_MULT[name];
    const hm = s.holdingMultiplier?.[name] ?? DEFAULT_HOLD_MULT[name];
    out[name] = calculateDeal({
      ...parsed,
      resalePrice: s.resale[name],
      preparation: {
        repair: parsed.preparation.repair * rm,
        refurbishment: parsed.preparation.refurbishment * rm,
        cleaning: parsed.preparation.cleaning,
      },
      holding: { ...parsed.holding, holdingDays: Math.round(parsed.holding.holdingDays * hm) },
    });
  });
  return out;
}
