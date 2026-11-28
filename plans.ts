/**
 * Subscription tiers & entitlements. Prices are initial hypotheses — not
 * validated market pricing. Everything here is overridable via the
 * `plan_config` DB table (Admin → Plans) without redeploying.
 */
export type PlanId = "free" | "starter" | "pro" | "business" | "enterprise";

export type Feature =
  | "basic_calculator"
  | "advanced_calculator"
  | "inventory_basic"
  | "inventory_advanced"
  | "ai_advisor_basic"
  | "ai_advisor_personal"
  | "ai_research_advanced"
  | "screenshot_analyzer"
  | "monitoring"
  | "notifications"
  | "market_intelligence"
  | "financial_analytics"
  | "negotiation"
  | "listing_generator"
  | "multi_user"
  | "bulk_analysis"
  | "suppliers"
  | "permissions"
  | "business_analytics"
  | "multi_location"
  | "custom_integrations"
  | "audit_logs"
  | "capital_allocation";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  priceMonthly: number | null; // null = custom
  tagline: string;
  features: Feature[];
  limits: {
    analysesPerMonth: number; // -1 = unlimited
    savedSearches: number;
    inventoryItems: number;
    monitoredSearches: number;
    seats: number;
    aiMessagesPerMonth: number;
  };
  highlights: string[];
}

const F_FREE: Feature[] = ["basic_calculator", "inventory_basic", "screenshot_analyzer"];
const F_STARTER: Feature[] = [...F_FREE, "advanced_calculator", "ai_advisor_basic", "listing_generator"];
const F_PRO: Feature[] = [...F_STARTER, "ai_advisor_personal", "ai_research_advanced", "monitoring", "notifications", "market_intelligence", "financial_analytics", "negotiation", "capital_allocation"];
const F_BUSINESS: Feature[] = [...F_PRO, "multi_user", "bulk_analysis", "inventory_advanced", "suppliers", "permissions", "business_analytics", "audit_logs"];
const F_ENTERPRISE: Feature[] = [...F_BUSINESS, "multi_location", "custom_integrations"];

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    tagline: "Try the profit engine",
    features: F_FREE,
    limits: { analysesPerMonth: 10, savedSearches: 2, inventoryItems: 25, monitoredSearches: 0, seats: 1, aiMessagesPerMonth: 10 },
    highlights: ["10 product analyses / month", "Basic profit calculator", "Basic inventory tracking", "2 saved searches"],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthly: 19.99,
    tagline: "For growing side hustles",
    features: F_STARTER,
    limits: { analysesPerMonth: 100, savedSearches: 10, inventoryItems: 250, monitoredSearches: 0, seats: 1, aiMessagesPerMonth: 150 },
    highlights: ["100 analyses / month", "Advanced profit calculations", "Basic AI advisor", "10 saved searches", "Expanded inventory"],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 49.99,
    tagline: "For full-time resellers",
    features: F_PRO,
    limits: { analysesPerMonth: 1000, savedSearches: 50, inventoryItems: 2500, monitoredSearches: 15, seats: 1, aiMessagesPerMonth: 1500 },
    highlights: ["Advanced AI research", "Personalized AI advisor", "Marketplace monitoring", "Deal notifications", "Market intelligence", "Financial analytics", "Negotiation assistant"],
  },
  business: {
    id: "business",
    name: "Business",
    priceMonthly: 149.99,
    tagline: "For teams & dealerships",
    features: F_BUSINESS,
    limits: { analysesPerMonth: 10000, savedSearches: 250, inventoryItems: 25000, monitoredSearches: 100, seats: 10, aiMessagesPerMonth: 10000 },
    highlights: ["Multi-user accounts", "Bulk product analysis", "Advanced inventory", "Supplier management", "Employee permissions", "Advanced business analytics"],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceMonthly: null,
    tagline: "For large-scale operations",
    features: F_ENTERPRISE,
    limits: { analysesPerMonth: -1, savedSearches: -1, inventoryItems: -1, monitoredSearches: -1, seats: -1, aiMessagesPerMonth: -1 },
    highlights: ["Large-scale inventory", "Custom integrations", "Advanced reporting", "Multiple locations", "Custom usage limits", "Enterprise security controls"],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "starter", "pro", "business", "enterprise"];

export function hasFeature(plan: PlanId, f: Feature): boolean {
  return PLANS[plan]?.features.includes(f) ?? false;
}

export function minimumPlanFor(f: Feature): PlanId {
  return PLAN_ORDER.find((p) => hasFeature(p, f)) ?? "enterprise";
}

export function withinLimit(plan: PlanId, limit: keyof PlanDefinition["limits"], used: number): boolean {
  const l = PLANS[plan].limits[limit];
  return l < 0 || used < l;
}
