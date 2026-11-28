/**
 * Universal valuation engine.
 *
 * Principles (enforced in code, not just docs):
 *  1. Completed sales outweigh asking prices. Active listings are discounted
 *     toward likely transaction value and carry low weight.
 *  2. AI estimates are only used when no other evidence exists, and they cap
 *     confidence very low.
 *  3. Every adjustment is recorded in `adjustments` so the UI can explain it.
 *  4. Without any completed sale, confidence cannot exceed 40.
 */
import { categories, DEFAULT_CONDITION_MULTIPLIERS } from "./categories";
import type { Comparable, Condition, EvidenceType } from "./types";
import { round2 } from "./finance";

export const EVIDENCE_WEIGHT: Record<EvidenceType, number> = {
  verified_sale: 1.0,
  reported_sale: 0.6,
  active_listing: 0.3,
  retail_price: 0.15,
  ai_estimate: 0.05,
};

/** Asking prices typically close below list; default discount to approximate a transaction. */
export const ASK_TO_SALE_FACTOR = 0.92;
const RECENCY_HALF_LIFE_DAYS = 90;

export interface ValuationSubject {
  categorySlug: string;
  condition?: Condition;
  year?: number;
  /** Original retail / MSRP if known */
  retailPrice?: number;
  attributes?: Record<string, unknown>;
  quantity?: number;
}

export interface ValuationOptions {
  now?: Date;
  /** user overrides — always win, flagged as manual */
  overrides?: Partial<Record<"conservative" | "expected" | "optimistic", number>>;
  sellerProfile?: "private" | "dealer";
}

export interface Adjustment {
  label: string;
  detail: string;
  effectPct?: number;
}

export interface ValuationResult {
  conservative: number | null;
  expected: number | null;
  optimistic: number | null;
  wholesale: number | null;
  quickSale: number | null;
  retail: number | null;
  /** 0-100 */
  confidence: number;
  confidenceLabel: "very low" | "low" | "moderate" | "high";
  uncertaintyPct: number | null;
  method: string;
  evidence: {
    counts: Record<EvidenceType, number>;
    used: number;
    effectiveSampleSize: number;
    newestDays: number | null;
    oldestDays: number | null;
    hasCompletedSales: boolean;
  };
  compsUsed: (Comparable & { adjustedPrice: number; weight: number })[];
  adjustments: Adjustment[];
  warnings: string[];
  isManualOverride: boolean;
}

const DAY = 86_400_000;

function weightedQuantile(values: { v: number; w: number }[], q: number): number {
  const sorted = [...values].sort((a, b) => a.v - b.v);
  const total = sorted.reduce((s, x) => s + x.w, 0);
  if (total <= 0) return NaN;
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    const prev = acc;
    acc += sorted[i].w;
    if (acc / total >= q) {
      // linear interpolate within the bucket for smoother output
      if (i === 0 || sorted.length === 1) return sorted[i].v;
      const frac = (q * total - prev) / sorted[i].w;
      return sorted[i - 1].v + (sorted[i].v - sorted[i - 1].v) * Math.min(1, Math.max(0, frac));
    }
  }
  return sorted[sorted.length - 1].v;
}

function conditionMult(slug: string, c?: Condition) {
  return c ? categories.conditionMultiplier(slug, c) : 1;
}

export function valueProduct(subject: ValuationSubject, comps: Comparable[], opts: ValuationOptions = {}): ValuationResult {
  const now = opts.now ?? new Date();
  const cat = categories.get(subject.categorySlug);
  const adjustments: Adjustment[] = [];
  const warnings: string[] = [];
  const counts = { verified_sale: 0, reported_sale: 0, active_listing: 0, retail_price: 0, ai_estimate: 0 } as Record<EvidenceType, number>;
  comps.forEach((c) => counts[c.evidence]++);

  const hasNonAi = comps.some((c) => c.evidence !== "ai_estimate");
  const pool = comps.filter((c) => c.price > 0 && (hasNonAi ? c.evidence !== "ai_estimate" : true));
  if (!hasNonAi && comps.length) warnings.push("Only AI-generated estimates are available. Treat this valuation as a rough guess and gather completed sales.");

  const subjMult = conditionMult(cat.slug, subject.condition);
  let askDiscountApplied = false;
  let retailUsed = false;

  const used = pool.map((c) => {
    let adjusted = c.price;
    if (c.evidence === "active_listing") {
      adjusted *= ASK_TO_SALE_FACTOR;
      askDiscountApplied = true;
    }
    if (c.evidence === "retail_price") {
      // Convert new retail into a used value using category depreciation and age.
      const ageYears = subject.year ? Math.max(0, now.getFullYear() - subject.year) : 1;
      adjusted *= Math.pow(1 - cat.valuation.annualDepreciation, Math.max(1, ageYears));
      retailUsed = true;
    }
    const compMult = c.evidence === "retail_price" ? DEFAULT_CONDITION_MULTIPLIERS.excellent : conditionMult(cat.slug, c.condition);
    if (subject.condition && (c.condition || c.evidence === "retail_price")) adjusted *= subjMult / compMult;

    const ageDays = Math.max(0, (now.getTime() - new Date(c.observedAt).getTime()) / DAY);
    const recency = Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
    const similarity = c.similarity ?? 0.8;
    const weight = EVIDENCE_WEIGHT[c.evidence] * recency * similarity;
    return { ...c, adjustedPrice: round2(adjusted), weight: Math.round(weight * 1000) / 1000, ageDays };
  });

  if (askDiscountApplied)
    adjustments.push({ label: "Asking-price discount", detail: `Active listings are asking prices, not sales. Discounted ×${ASK_TO_SALE_FACTOR} and given low weight.`, effectPct: round2((ASK_TO_SALE_FACTOR - 1) * 100) });
  if (retailUsed)
    adjustments.push({ label: "Retail depreciation", detail: `Retail/MSRP converted to used value at ${(cat.valuation.annualDepreciation * 100).toFixed(0)}%/yr typical depreciation for ${cat.name}.` });
  if (subject.condition)
    adjustments.push({ label: "Condition adjustment", detail: `Comparables normalized to "${subject.condition.replace("_", " ")}" condition (×${subjMult.toFixed(2)} vs. excellent).` });

  // Retail price provided on the subject but no comps → still allow a low-confidence estimate.
  if (!used.length && subject.retailPrice && subject.retailPrice > 0) {
    const ageYears = subject.year ? Math.max(1, now.getFullYear() - subject.year) : 1;
    const v = subject.retailPrice * Math.pow(1 - cat.valuation.annualDepreciation, ageYears) * subjMult;
    used.push({
      id: "subject-retail",
      title: "Subject original retail price",
      price: subject.retailPrice,
      evidence: "retail_price",
      observedAt: now.toISOString(),
      source: "User-provided MSRP",
      origin: "user",
      adjustedPrice: round2(v),
      weight: EVIDENCE_WEIGHT.retail_price,
      ageDays: 0,
    });
    adjustments.push({ label: "Retail-only estimate", detail: "No comparables available — derived from MSRP and typical depreciation." });
  }

  const totalW = used.reduce((s, c) => s + c.weight, 0);
  const sumW2 = used.reduce((s, c) => s + c.weight * c.weight, 0);
  const ess = sumW2 > 0 ? (totalW * totalW) / sumW2 : 0;
  const ages = used.map((c) => c.ageDays);
  const hasCompletedSales = used.some((c) => c.evidence === "verified_sale" || c.evidence === "reported_sale");

  const evidence = {
    counts,
    used: used.length,
    effectiveSampleSize: Math.round(ess * 10) / 10,
    newestDays: ages.length ? Math.round(Math.min(...ages)) : null,
    oldestDays: ages.length ? Math.round(Math.max(...ages)) : null,
    hasCompletedSales,
  };

  if (!used.length || totalW <= 0) {
    const ov = opts.overrides;
    const manual = ov?.expected ?? null;
    return {
      conservative: ov?.conservative ?? manual,
      expected: manual,
      optimistic: ov?.optimistic ?? manual,
      wholesale: null,
      quickSale: null,
      retail: null,
      confidence: manual ? 10 : 0,
      confidenceLabel: "very low",
      uncertaintyPct: null,
      method: "insufficient data",
      evidence,
      compsUsed: [],
      adjustments,
      warnings: [...warnings, "No usable comparable data. FlipRadar will not estimate a value without evidence — add completed sales or enter your own estimate."],
      isManualOverride: !!manual,
    };
  }

  const vals = used.map((c) => ({ v: c.adjustedPrice, w: c.weight }));
  let expected = weightedQuantile(vals, 0.5);
  let conservative = weightedQuantile(vals, 0.25);
  let optimistic = weightedQuantile(vals, 0.75);

  // Thin data → force a wider band so the range honestly reflects uncertainty.
  const minSpread = ess < 3 ? 0.2 : ess < 6 ? 0.12 : 0.06;
  conservative = Math.min(conservative, expected * (1 - minSpread));
  optimistic = Math.max(optimistic, expected * (1 + minSpread));

  const month = now.getMonth() + 1;
  if (cat.valuation.peakMonths?.includes(month)) {
    expected *= 1.03;
    optimistic *= 1.03;
    adjustments.push({ label: "Seasonality", detail: `${cat.name} demand is typically stronger this month.`, effectPct: 3 });
  }

  // Confidence: effective sample size, completed-sale share, freshness, dispersion.
  const mean = vals.reduce((s, x) => s + x.v * x.w, 0) / totalW;
  const variance = vals.reduce((s, x) => s + x.w * (x.v - mean) ** 2, 0) / totalW;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
  const saleShare = used.filter((c) => c.evidence === "verified_sale" || c.evidence === "reported_sale").reduce((s, c) => s + c.weight, 0) / totalW;
  const freshness = evidence.newestDays === null ? 0 : Math.pow(0.5, evidence.newestDays / 120);
  let confidence = 100 * (0.4 * Math.min(1, ess / 8) + 0.3 * saleShare + 0.15 * freshness + 0.15 * Math.max(0, 1 - cv * 2));
  if (!hasCompletedSales) {
    confidence = Math.min(confidence, 40);
    warnings.push("No completed sales found — value is based on asking prices or retail data only.");
  }
  if (!hasNonAi) confidence = Math.min(confidence, 15);
  if (ess < 2) warnings.push("Very small sample — a single comparable dominates this estimate.");
  if (cv > 0.35) warnings.push("Comparable prices vary widely; verify condition and configuration match.");

  // Missing value-driving attributes reduce confidence.
  const missingDrivers = cat.attributes.filter((a) => a.valueDriver && (subject.attributes?.[a.key] === undefined || subject.attributes?.[a.key] === ""));
  if (missingDrivers.length) {
    confidence -= Math.min(20, missingDrivers.length * 5);
    warnings.push(`Missing value-driving details: ${missingDrivers.map((a) => a.label).join(", ")}.`);
  }
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));

  const wholesaleFactor = cat.valuation.method === "comps_depreciation" ? 0.8 : cat.valuation.method === "comps_scarcity" ? 0.7 : 0.6;
  const retailPremium = cat.valuation.method === "comps_depreciation" ? 1.12 : 1.08;

  const ov = opts.overrides ?? {};
  const isManualOverride = Object.values(ov).some((v) => typeof v === "number");
  if (isManualOverride) adjustments.push({ label: "Manual override", detail: "You adjusted one or more values. Overrides are used as-is." });

  const fin = {
    conservative: ov.conservative ?? conservative,
    expected: ov.expected ?? expected,
    optimistic: ov.optimistic ?? optimistic,
  };

  return {
    conservative: round2(fin.conservative),
    expected: round2(fin.expected),
    optimistic: round2(fin.optimistic),
    wholesale: round2(fin.expected * wholesaleFactor),
    quickSale: round2(fin.conservative * 0.9),
    retail: round2(fin.expected * retailPremium),
    confidence,
    confidenceLabel: confidence >= 75 ? "high" : confidence >= 50 ? "moderate" : confidence >= 25 ? "low" : "very low",
    uncertaintyPct: fin.expected > 0 ? round2(((fin.optimistic - fin.conservative) / 2 / fin.expected) * 100) : null,
    method: `${cat.valuation.method.replace("_", " + ")} (${cat.name})`,
    evidence,
    compsUsed: used.map(({ ageDays: _a, ...c }) => c),
    adjustments,
    warnings,
    isManualOverride,
  };
}

export interface LotItem {
  title: string;
  quantity: number;
  expectedUnitValue: number;
  condition?: Condition;
}

/** Wholesale/liquidation lot: per-item value × sell-through, minus expected defects. */
export function valueLot(items: LotItem[], opts: { sellThroughPct?: number; defectRatePct?: number } = {}) {
  const sellThrough = (opts.sellThroughPct ?? 85) / 100;
  const defect = (opts.defectRatePct ?? 10) / 100;
  const lines = items.map((i) => {
    const gross = i.quantity * i.expectedUnitValue;
    const realizable = gross * sellThrough * (1 - defect);
    return { ...i, gross: round2(gross), realizable: round2(realizable) };
  });
  const gross = lines.reduce((s, l) => s + l.gross, 0);
  const realizable = lines.reduce((s, l) => s + l.realizable, 0);
  const units = items.reduce((s, i) => s + i.quantity, 0);
  return {
    lines,
    units,
    grossValue: round2(gross),
    realizableValue: round2(realizable),
    perUnitRealizable: units ? round2(realizable / units) : 0,
    assumptions: { sellThroughPct: sellThrough * 100, defectRatePct: defect * 100 },
  };
}
