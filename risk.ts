/**
 * Rule-based risk & fraud-indicator assessment.
 * Language is deliberately non-accusatory: these are *indicators to verify*,
 * never findings of fraud.
 */
import { categories } from "./categories";
import type { RiskFlag } from "./dealScore";
import type { RiskLevel } from "./types";

export interface RiskInput {
  categorySlug: string;
  title: string;
  description?: string;
  askingPrice: number;
  expectedValue?: number | null;
  attributes?: Record<string, unknown>;
  imageCount?: number;
  year?: number;
  sellerType?: string;
}

export interface RiskAssessment {
  level: RiskLevel;
  flags: RiskFlag[];
  missingInfo: string[];
  inspectionChecklist: string[];
  recommendProfessional: string[];
  safeTransactionTips: string[];
  complianceNotes: string[];
  disclaimer: string;
}

const PAYMENT_PATTERNS: [RegExp, string][] = [
  [/\b(wire transfer|western union|moneygram)\b/i, "Requests wire/money-transfer payment, which offers no buyer protection"],
  [/\b(gift ?cards?|itunes card|steam card)\b/i, "Mentions gift-card payment — a common scam pattern"],
  [/\b(bitcoin|crypto|usdt|btc|eth)\b/i, "Requests cryptocurrency payment"],
  [/\b(deposit to hold|pay (a )?deposit|holding fee)\b/i, "Asks for a deposit before inspection"],
  [/\b(zelle|cash ?app|venmo) only\b/i, "Insists on an irreversible peer-to-peer payment method"],
  [/\b(shipping only|will ship only|out of (the )?country|deployed|military.{0,20}overseas)\b/i, "Seller unavailable for in-person inspection"],
];
const OFF_PLATFORM = /(\b[\w.+-]+@[\w-]+\.[\w.]+\b)|(\btext me at\b)|(\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)/i;
const URGENCY = /\b(must sell (today|now|asap)|first \$?\d+ takes it|leaving town tomorrow)\b/i;

export function assessRisk(i: RiskInput): RiskAssessment {
  const cat = categories.get(i.categorySlug);
  const text = `${i.title}\n${i.description ?? ""}`;
  const flags: RiskFlag[] = [];
  const attrs = i.attributes ?? {};

  if (i.expectedValue && i.expectedValue > 0) {
    const ratio = i.askingPrice / i.expectedValue;
    if (ratio < 0.4) flags.push({ code: "price_far_below", severity: "high", message: `Asking price is ${Math.round(ratio * 100)}% of estimated value — unusually low; verify legitimacy` });
    else if (ratio < 0.6) flags.push({ code: "price_below", severity: "medium", message: `Asking price is ${Math.round(ratio * 100)}% of estimated value — confirm condition and ownership` });
  }
  PAYMENT_PATTERNS.forEach(([re, msg]) => re.test(text) && flags.push({ code: "payment_request", severity: "high", message: msg }));
  if (OFF_PLATFORM.test(i.description ?? "")) flags.push({ code: "off_platform", severity: "medium", message: "Asks to move communication off-platform" });
  if (URGENCY.test(text)) flags.push({ code: "urgency", severity: "low", message: "High-pressure urgency language" });
  if (i.imageCount === 0) flags.push({ code: "no_photos", severity: "medium", message: "No photos provided" });

  // Vehicles: title status
  const title = String(attrs.title_status ?? "").toLowerCase();
  if (cat.identifiers.includes("vin") || cat.identifiers.includes("hin")) {
    if (["salvage", "missing"].includes(title)) flags.push({ code: "title_status", severity: "high", message: `Title status: ${title}` });
    else if (["rebuilt", "lien"].includes(title)) flags.push({ code: "title_status", severity: "medium", message: `Title status: ${title} — affects value and transfer` });
    else if (!title || title === "unknown") flags.push({ code: "title_unknown", severity: "medium", message: "Title status not stated" });
    if (/\b(no title|lost title|bill of sale only)\b/i.test(text)) flags.push({ code: "no_title", severity: "high", message: "Listing mentions no title / bill of sale only" });
  }

  // Inconsistent year
  const yearsInText = [...text.matchAll(/\b(19[5-9]\d|20[0-4]\d)\b/g)].map((m) => Number(m[1]));
  const declaredYear = i.year ?? (typeof attrs.year === "number" ? attrs.year : undefined);
  if (declaredYear && yearsInText.length && !yearsInText.includes(declaredYear) && cat.valuation.method === "comps_depreciation")
    flags.push({ code: "year_mismatch", severity: "medium", message: `Year ${declaredYear} doesn't match years mentioned in listing (${[...new Set(yearsInText)].join(", ")})` });

  // Conflicting storage capacities
  const storages = [...new Set([...text.matchAll(/\b(\d{2,4})\s?(gb|tb)\b/gi)].map((m) => `${m[1]}${m[2].toUpperCase()}`))];
  if (cat.group === "Electronics" && storages.length > 1) flags.push({ code: "spec_conflict", severity: "low", message: `Multiple storage capacities mentioned (${storages.join(", ")})` });

  // Activation lock
  if (/\b(icloud|activation) lock(ed)?\b|\bfor parts\b|\bblacklist(ed)?\b|\bbad imei\b/i.test(text) && cat.group === "Electronics")
    flags.push({ code: "device_lock", severity: "high", message: "Mentions lock/blacklist/parts — device may be unusable" });

  // Luxury: authenticity
  if (cat.valuation.method === "comps_scarcity") {
    if (attrs.box_papers === false || /\bno (box|papers|receipt)\b/i.test(text)) flags.push({ code: "no_provenance", severity: "medium", message: "No box, papers or receipt — authentication strongly recommended" });
    if (/\b(rep|replica|inspired|mirror quality|aaa)\b/i.test(text)) flags.push({ code: "counterfeit_language", severity: "high", message: "Wording commonly associated with replicas" });
  }

  const missingInfo = cat.attributes.filter((a) => a.valueDriver && (attrs[a.key] === undefined || attrs[a.key] === "" || attrs[a.key] === null)).map((a) => a.label);
  if (!i.description || i.description.trim().length < 40) missingInfo.push("Detailed description");

  const score = flags.reduce((s, f) => s + (f.severity === "high" ? 3 : f.severity === "medium" ? 1.5 : 0.5), 0);
  const level: RiskLevel = flags.some((f) => f.code === "payment_request") && score >= 6 ? "critical" : score >= 4 ? "high" : score >= 1.5 ? "medium" : "low";

  const recommendProfessional: string[] = [];
  if (cat.group === "Vehicles" || cat.group === "Powersports") recommendProfessional.push("Pre-purchase inspection by an independent mechanic", "Vehicle history report from an authorized provider");
  if (cat.group === "Marine") recommendProfessional.push("Marine survey");
  if (cat.valuation.method === "comps_scarcity") recommendProfessional.push("Third-party authentication before payment");
  if (cat.group === "Equipment") recommendProfessional.push("Equipment inspection and UCC lien search");
  if (cat.slug === "jewelry") recommendProfessional.push("Independent appraisal / gemological certificate");

  return {
    level,
    flags,
    missingInfo,
    inspectionChecklist: cat.inspectionChecklist,
    recommendProfessional,
    safeTransactionTips: [
      "Inspect in person before paying whenever possible; meet in a public place or police-station exchange zone.",
      "Use payment methods with buyer protection; avoid wires, gift cards and crypto for private-party purchases.",
      "Verify the seller's ID matches ownership documents (title, receipt, registration).",
      "Never pay a deposit for an item you haven't seen.",
      "Get a written bill of sale with serial/VIN, price, date and both parties' signatures.",
    ],
    complianceNotes: cat.complianceNotes ?? [],
    disclaimer: "Indicators are generated automatically and are not accusations. Many legitimate listings trigger one or more flags. Photos cannot verify authenticity, ownership or mechanical condition.",
  };
}
