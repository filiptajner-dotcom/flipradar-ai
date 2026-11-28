/**
 * Stripe integration — TEST MODE ONLY by default.
 * Live keys are refused unless STRIPE_ALLOW_LIVE === "I_UNDERSTAND", which
 * should only be set after legal, tax and payment-account requirements are met.
 */
import type { PlanId } from "../core/plans";

export class BillingConfigError extends Error {}

export function assertTestModeKey(key: string | undefined): string {
  if (!key || key.length < 12) throw new BillingConfigError("Stripe is not configured (STRIPE_SECRET_KEY missing).");
  const live = key.startsWith("sk_live_") || key.startsWith("rk_live_");
  if (live && process.env.STRIPE_ALLOW_LIVE !== "I_UNDERSTAND") throw new BillingConfigError("Live Stripe keys are blocked. FlipRadar runs Stripe in test mode until launch requirements are satisfied.");
  return key;
}

export function priceIdFor(plan: PlanId): string | null {
  const map: Partial<Record<PlanId, string | undefined>> = { starter: process.env.STRIPE_PRICE_STARTER, pro: process.env.STRIPE_PRICE_PRO, business: process.env.STRIPE_PRICE_BUSINESS };
  return map[plan] || null;
}

export function planForPriceId(priceId: string): PlanId | null {
  if (priceId && priceId === process.env.STRIPE_PRICE_STARTER) return "starter";
  if (priceId && priceId === process.env.STRIPE_PRICE_PRO) return "pro";
  if (priceId && priceId === process.env.STRIPE_PRICE_BUSINESS) return "business";
  return null;
}

type StripeCtor = new (key: string, opts: object) => StripeClient;
export interface StripeClient {
  checkout: { sessions: { create(p: object): Promise<{ url: string | null; id: string }> } };
  billingPortal: { sessions: { create(p: object): Promise<{ url: string }> } };
  webhooks: { constructEvent(body: string, sig: string, secret: string): { type: string; data: { object: Record<string, unknown> }; livemode: boolean } };
  subscriptions: { retrieve(id: string): Promise<{ id: string; status: string; current_period_end: number; cancel_at_period_end: boolean; items: { data: { price: { id: string } }[] }; metadata: Record<string, string>; customer: string }> };
}

let client: StripeClient | null = null;
export async function getStripe(): Promise<StripeClient> {
  if (client) return client;
  const key = assertTestModeKey(process.env.STRIPE_SECRET_KEY);
  const mod = (await import("stripe")) as unknown as { default: StripeCtor };
  client = new mod.default(key, { apiVersion: "2024-12-18.acacia", typescript: true });
  return client;
}
