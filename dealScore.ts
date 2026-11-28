/**
 * FlipRadar Deal Score (0–100).
 *
 * Default weights: ROI 25, net profit 20, demand 15, resale speed 15,
 * condition/repair risk 10, research confidence 10, acquisition convenience 5.
 * Weights are re-balanced per business profile and can be fully customized.
 *
 * Guard rails so weak research can't produce a misleadingly high score:
 *  • research confidence < 30 → score capped at 64 ("Moderate")
 *  • no completed sales        → score capped at 79 ("Worth investigating")
 *  • non-positive profit       → score capped at 30
 */
export type ScoreFactor = "roi" | "profit" | "demand" | "speed" | "conditionRisk" | "confidence" | "convenience";

export type ScoreWeights = Record<ScoreFactor, number>;

export const DEFAULT_WEIGHTS: ScoreWeights = {
  roi: 25,
  profit: 20,
  demand: 15,
  speed: 15,
  conditionRisk: 10,
  confidence: 10,
  convenience: 5,
};

export type BusinessModel = "beginner" | "individual" | "professional" | "dealer" | "wholesale" | "enterprise";

/** Profile adjustments; values are added to defaults then re-normalized to 100. */
export const PROFILE_WEIGHT_ADJUSTMENTS: Record<BusinessModel, Partial<ScoreWeights>> = {
  beginner: { conditionRisk: 6, confidence: 4, profit: -5, roi: -5 },
  individual: {},
  professional: { speed: 3, profit: 2, convenience: -2, conditionRisk: -3 },
  dealer: { profit: 6, speed: 4, roi: -5, convenience: -3, conditionRisk: -2 },
  wholesale: { speed: 6, roi: 4, profit: -4, convenience: -3, conditionRisk: -3 },
  enterprise: { profit: 5, speed: 5, roi: -4, convenience: -4, conditionRisk: -2 },
};

export function resolveWeights(model: BusinessModel = "individual", custom?: Partial<ScoreWeights>): ScoreWeights {
  const base = { ...DEFAULT_WEIGHTS };
  const adj = PROFILE_WEIGHT_ADJUSTMENTS[model] ?? {};
  (Object.keys(base) as ScoreFactor[]).forEach((k) => {
    base[k] = Math.max(0, (custom?.[k] ?? base[k] + (adj[k] ?? 0)));
  });
  const total = Object.values(base).reduce((s, v) => s + v, 0) || 1;
  (Object.keys(base) as ScoreFactor[]).forEach((k) => (base[k] = (base[k] / total) * 100));
  return base;
}

export interface RiskFlag {
  code: string;
  severity: "low" | "medium" | "high";
  message: string;
}

export interface DealScoreInput {
  roiPct: number | null;
  netProfit: number;
  /** user's minimums, used to calibrate the ROI and profit curves */
  minRoiPct: number;
  minProfit: number;
  /** 0-100 market demand indicator; null = unknown (scored neutral-low) */
  demand: number | null;
  expectedDaysToSell: number | null;
  typicalDaysToSell: number;
  /** repair + refurbishment as a share of total investment, 0..1 */
  repairShare: number;
  /** 0-100 from valuation */
  researchConfidence: number;
  hasCompletedSales: boolean;
  /** distance in miles from user; null = unknown/shipping */
  distanceMiles?: number | null;
  sourcingRadiusMiles?: number;
  shippingAvailable?: boolean;
  riskFlags: RiskFlag[];
  missingInfo: string[];
  businessModel?: BusinessModel;
  customWeights?: Partial<ScoreWeights>;
}

export interface DealScoreResult {
  score: number;
  label: "Exceptional" | "Strong" | "Worth investigating" | "Moderate" | "Low priority";
  factors: { factor: ScoreFactor; label: string; raw: number; weight: number; contribution: number; note: string }[];
  penalties: { reason: string; points: number }[];
  caps: string[];
  explanation: string;
}

const FACTOR_LABELS: Record<ScoreFactor, string> = {
  roi: "Expected ROI",
  profit: "Expected net profit",
  demand: "Market demand",
  speed: "Estimated resale speed",
  conditionRisk: "Condition & repair risk",
  confidence: "Research confidence",
  convenience: "Acquisition convenience",
};

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

/** Saturating curve: reaching the user's minimum earns 60 points; 2× ≈ 84; 3× ≈ 94. */
export function saturate(value: number, target: number): number {
  if (value <= 0) return 0;
  const t = target > 0 ? target : 1;
  const k = t / Math.log(2.5);
  return clamp(100 * (1 - Math.exp(-value / k)));
}

export function scoreLabel(score: number): DealScoreResult["label"] {
  if (score >= 90) return "Exceptional";
  if (score >= 80) return "Strong";
  if (score >= 65) return "Worth investigating";
  if (score >= 50) return "Moderate";
  return "Low priority";
}

export function computeDealScore(i: DealScoreInput): DealScoreResult {
  const w = resolveWeights(i.businessModel, i.customWeights);

  const raw: Record<ScoreFactor, { v: number; note: string }> = {
    roi: { v: i.roiPct === null ? 0 : saturate(i.roiPct, Math.max(1, i.minRoiPct)), note: i.roiPct === null ? "ROI undefined" : `${i.roiPct.toFixed(1)}% vs. your ${i.minRoiPct}% minimum` },
    profit: { v: saturate(i.netProfit, Math.max(1, i.minProfit)), note: `$${Math.round(i.netProfit).toLocaleString()} vs. your $${i.minProfit.toLocaleString()} minimum` },
    demand: { v: i.demand ?? 35, note: i.demand === null ? "Unknown — scored conservatively" : `Demand index ${Math.round(i.demand)}` },
    speed: (() => {
      if (i.expectedDaysToSell === null) return { v: 40, note: "Unknown — scored conservatively" };
      const ratio = i.expectedDaysToSell / Math.max(1, i.typicalDaysToSell);
      return { v: clamp(100 - (ratio - 0.5) * 60), note: `~${Math.round(i.expectedDaysToSell)} days (category typical ${i.typicalDaysToSell})` };
    })(),
    conditionRisk: (() => {
      const highFlags = i.riskFlags.filter((f) => f.severity === "high").length;
      const v = clamp(100 - i.repairShare * 150 - highFlags * 25);
      return { v, note: `Repairs ≈ ${(i.repairShare * 100).toFixed(0)}% of investment${highFlags ? `, ${highFlags} high-severity risk(s)` : ""}` };
    })(),
    confidence: { v: clamp(i.researchConfidence), note: `${Math.round(i.researchConfidence)}/100${i.hasCompletedSales ? "" : ", no completed sales"}` },
    convenience: (() => {
      if (i.distanceMiles === null || i.distanceMiles === undefined) return { v: i.shippingAvailable ? 70 : 50, note: i.shippingAvailable ? "Ships to you" : "Distance unknown" };
      const radius = Math.max(1, i.sourcingRadiusMiles ?? 50);
      return { v: clamp(100 - (i.distanceMiles / radius) * 60), note: `${Math.round(i.distanceMiles)} mi (radius ${radius})` };
    })(),
  };

  const factors = (Object.keys(raw) as ScoreFactor[]).map((f) => ({
    factor: f,
    label: FACTOR_LABELS[f],
    raw: Math.round(raw[f].v),
    weight: Math.round(w[f] * 10) / 10,
    contribution: Math.round(((raw[f].v * w[f]) / 100) * 10) / 10,
    note: raw[f].note,
  }));

  let score = factors.reduce((s, f) => s + (raw[f.factor].v * w[f.factor]) / 100, 0);

  const penalties: DealScoreResult["penalties"] = [];
  if (i.researchConfidence < 20) penalties.push({ reason: "Insufficient research evidence", points: 15 });
  else if (i.researchConfidence < 40) penalties.push({ reason: "Limited research evidence", points: 8 });
  i.riskFlags.forEach((f) => {
    const pts = f.severity === "high" ? 12 : f.severity === "medium" ? 5 : 2;
    penalties.push({ reason: f.message, points: pts });
  });
  if (i.repairShare > 0.3) penalties.push({ reason: "Significant repair expenses", points: 8 });
  if (i.missingInfo.length) penalties.push({ reason: `Missing information: ${i.missingInfo.slice(0, 4).join(", ")}`, points: Math.min(10, i.missingInfo.length * 2) });

  score -= penalties.reduce((s, p) => s + p.points, 0);

  const caps: string[] = [];
  if (i.netProfit <= 0 && score > 30) {
    score = 30;
    caps.push("Capped at 30: expected profit is not positive.");
  }
  if (i.researchConfidence < 30 && score > 64) {
    score = 64;
    caps.push("Capped at 64: research confidence too low to rate higher.");
  }
  if (!i.hasCompletedSales && score > 79) {
    score = 79;
    caps.push("Capped at 79: no completed sales support the valuation.");
  }

  const final = Math.round(clamp(score));
  const top = [...factors].sort((a, b) => b.contribution - a.contribution);
  const explanation =
    `${scoreLabel(final)} (${final}/100). Strongest drivers: ${top.slice(0, 2).map((f) => f.label).join(" and ")}. ` +
    (penalties.length ? `Penalties: ${penalties.map((p) => `${p.reason} (−${p.points})`).join("; ")}. ` : "") +
    caps.join(" ");

  return { score: final, label: scoreLabel(final), factors, penalties, caps, explanation: explanation.trim() };
}
