/**
 * Central environment access. Server-only secrets are read lazily inside
 * server code; nothing here is exposed to the browser except NEXT_PUBLIC_*.
 */
export const env = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

export function isSupabaseConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** Demo mode: no Supabase configured, or explicitly forced. */
export function isDemoMode(): boolean {
  if (process.env.FLIPRADAR_DEMO_MODE === "true") return true;
  if (process.env.FLIPRADAR_DEMO_MODE === "false") return false;
  return !isSupabaseConfigured();
}

export function isAiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export interface FeatureStatus {
  key: string;
  label: string;
  status: "live" | "demo" | "requires_credentials" | "planned";
  detail: string;
  env?: string[];
}

/** Single source of truth for the "what actually works right now" panels. */
export function featureStatuses(): FeatureStatus[] {
  const has = (k: string) => !!process.env[k];
  return [
    { key: "db", label: "Database & auth (Supabase)", status: isSupabaseConfigured() ? "live" : "demo", detail: isSupabaseConfigured() ? "Connected" : "Running on in-memory demo store — data resets on restart", env: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] },
    { key: "ai", label: "Claude AI (identification, screenshots, advisor)", status: isAiConfigured() ? "live" : "requires_credentials", detail: isAiConfigured() ? `Model ${process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5"}` : "Rule-based fallbacks active; AI features disabled", env: ["ANTHROPIC_API_KEY"] },
    { key: "redis", label: "Background jobs (Redis)", status: has("REDIS_URL") ? "live" : "requires_credentials", detail: has("REDIS_URL") ? "BullMQ queue" : "Falls back to DB job table + cron route", env: ["REDIS_URL"] },
    { key: "stripe", label: "Billing (Stripe test mode)", status: has("STRIPE_SECRET_KEY") && process.env.STRIPE_SECRET_KEY!.length > 10 ? "live" : "requires_credentials", detail: "Test mode only until launch requirements are met", env: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"] },
    { key: "ebay", label: "eBay Browse API", status: has("EBAY_CLIENT_ID") && has("EBAY_CLIENT_SECRET") ? "live" : "requires_credentials", detail: "Active listings only; sold data needs Marketplace Insights approval", env: ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"] },
    { key: "email", label: "Email alerts (Resend)", status: has("RESEND_API_KEY") ? "live" : "requires_credentials", detail: "In-app notifications always on", env: ["RESEND_API_KEY"] },
    { key: "sms", label: "SMS alerts (Twilio)", status: has("TWILIO_ACCOUNT_SID") ? "live" : "requires_credentials", detail: "Optional", env: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"] },
    { key: "push", label: "Web push", status: has("VAPID_PRIVATE_KEY") ? "live" : "requires_credentials", detail: "Requires VAPID keys", env: ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"] },
    { key: "vin", label: "VIN decoding (NHTSA vPIC)", status: "live", detail: "Free public U.S. government API — no key required" },
  ];
}
