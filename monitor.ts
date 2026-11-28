/**
 * Marketplace monitoring job.
 *  1. Load saved searches with alerts enabled whose interval has elapsed.
 *  2. Query configured official adapters (respecting min poll intervals).
 *  3. Upsert listings (shared, org_id null), record price history, mark duplicates.
 *  4. Analyze, evaluate alert rules, insert notifications (unique dedupe key),
 *     and deliver to opted-in external channels.
 *  5. Record integration health.
 * Runs from the Redis worker (src/lib/jobs/worker.ts) or the cron route.
 */
import { evaluateAlerts, type AlertRule, type MonitoredListing } from "../core/alerts";
import { analyzeOpportunity, DEFAULT_PREFS } from "../core/analyze";
import { findDuplicateGroups } from "../core/dedupe";
import { activeAdapters } from "../marketplaces/registry";
import { deliver } from "../notify";
import type { NormalizedListing } from "../core/types";

type Admin = ReturnType<typeof import("../supabase/server").supabaseAdmin>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const FREQ_SECONDS = { instant: 900, hourly: 3600, daily: 86_400 } as const;

export async function runMonitor(admin: Admin, now = new Date()) {
  const report = { searches: 0, fetched: 0, notifications: 0, duplicates: 0, adapters: [] as { id: string; ok: boolean; error?: string }[] };
  const adapters = activeAdapters().filter((a) => a.id !== "demo");

  for (const a of adapters) {
    const h = await a.healthCheck();
    report.adapters.push({ id: a.id, ok: h.ok, error: h.error });
    await admin.from("integration_health").insert({ source_id: a.id, status: h.ok ? "operational" : "down", last_success_at: h.ok ? now.toISOString() : null, last_error: h.error ?? null, latency_ms: h.latencyMs });
  }
  const healthy = adapters.filter((a) => report.adapters.find((r) => r.id === a.id)?.ok);

  const { data: searchRows } = await admin.from("saved_searches").select("*").eq("alerts_enabled", true).limit(500);
  const userIds = [...new Set(((searchRows ?? []) as Row[]).map((s) => s.user_id))];
  const { data: profs } = userIds.length ? await admin.from("profiles").select("id, preferences").in("id", userIds) : { data: [] };
  const prefsByUser = new Map(((profs ?? []) as Row[]).map((p) => [p.id, p.preferences]));
  const searches: Row[] = ((searchRows ?? []) as Row[]).map((s) => ({ ...s, profiles: { preferences: prefsByUser.get(s.user_id) ?? {} } }));
  const due = searches.filter((s) => !s.last_run_at || now.getTime() - new Date(s.last_run_at).getTime() >= FREQ_SECONDS[s.frequency as keyof typeof FREQ_SECONDS] * 1000);
  report.searches = due.length;

  for (const s of due) {
    const fetched: NormalizedListing[] = [];
    for (const a of healthy) {
      try {
        const r = await a.search(s.filters, { limit: 50 });
        fetched.push(...r.listings);
      } catch {
        /* recorded via health next run */
      }
    }
    report.fetched += fetched.length;
    const monitored: MonitoredListing[] = [];
    for (const l of fetched) {
      const { data: existing } = await admin.from("listings").select("id, asking_price").eq("source_id", l.source).eq("source_listing_id", l.sourceListingId ?? "").is("org_id", null).maybeSingle();
      const row = { source_id: l.source, source_listing_id: l.sourceListingId, url: l.url, title: l.title, category_slug: l.categorySlug, condition: l.condition, asking_price: l.askingPrice, currency: l.currency, quantity: l.quantity, city: l.location?.city, region: l.location?.region, postal_code: l.location?.postalCode, image_urls: l.imageUrls, attributes: l.attributes, fingerprint: l.fingerprint, listed_at: l.listedAt, last_checked_at: now.toISOString(), origin: "integration", shipping_available: l.shippingAvailable };
      const { data: up } = existing ? await admin.from("listings").update(row).eq("id", existing.id).select("id").single() : await admin.from("listings").insert(row).select("id").single();
      if (!up) continue;
      const prefs = { ...DEFAULT_PREFS, ...(s.profiles?.preferences ?? {}) };
      const { data: comps } = await admin.from("comparable_sales").select("*").eq("category_slug", l.categorySlug).is("org_id", null).order("observed_at", { ascending: false }).limit(40);
      const rep = analyzeOpportunity({ ...l, id: up.id }, ((comps ?? []) as Row[]).map((c) => ({ id: c.id, title: c.title, price: Number(c.price), evidence: c.evidence, condition: c.condition, observedAt: c.observed_at, source: c.source, origin: c.origin })), prefs, {}, { now });
      monitored.push({ id: up.id, title: l.title, categorySlug: l.categorySlug, askingPrice: l.askingPrice, previousPrice: existing ? Number(existing.asking_price) : null, expectedResale: rep.valuation.expected, netProfit: rep.atAsking?.netProfit ?? null, roiPct: rep.atAsking?.roiPct ?? null, dealScore: rep.score.score, confidence: rep.valuation.confidence, risk: rep.risk.level, condition: l.condition, source: l.source, sellerType: l.sellerType, quantity: l.quantity, shippingAvailable: l.shippingAvailable, listedAt: l.listedAt, attributes: l.attributes });
    }
    const dup = findDuplicateGroups(fetched);
    report.duplicates += dup.groups.length;

    const rule: AlertRule = { savedSearchId: s.id, userId: s.user_id, filters: s.filters, minDealScore: s.min_deal_score ?? undefined, maxPrice: s.max_price ?? undefined, channels: s.channels, frequency: s.frequency };
    const events = evaluateAlerts([rule], monitored, now);
    for (const e of events) {
      const { error } = await admin.from("notifications").insert({ user_id: e.userId, org_id: s.org_id, kind: e.kind, title: e.title, body: e.body, listing_id: e.listingId, saved_search_id: e.savedSearchId, dedupe_key: e.dedupeKey, channels: e.channels });
      if (error) continue; // unique violation → already notified
      report.notifications++;
      if (e.channels.some((c) => c !== "in_app")) {
        const { data: u } = await admin.auth.admin.getUserById(e.userId);
        const { data: subs } = await admin.from("push_subscriptions").select("endpoint, keys").eq("user_id", e.userId);
        const res = await deliver(e, { email: u.user?.email ?? undefined, pushSubs: (subs ?? []) as never });
        await admin.from("notifications").update({ delivery: Object.fromEntries(res.map((r) => [r.channel, r])) }).eq("user_id", e.userId).eq("dedupe_key", e.dedupeKey);
      }
    }
    await admin.from("saved_searches").update({ last_run_at: now.toISOString() }).eq("id", s.id);
  }
  return report;
}

/** Demo-mode monitor: evaluates saved searches against labeled demo data and writes in-app alerts. */
export async function runDemoMonitor() {
  const { memoryStore } = await import("../data/memoryStore");
  const [searches, ops] = await Promise.all([memoryStore.listSavedSearches(), memoryStore.listOpportunities()]);
  const monitored: MonitoredListing[] = ops.map((o) => ({ id: o.id, title: `[DEMO] ${o.listing.title}`, categorySlug: o.listing.categorySlug, brand: o.listing.brand, askingPrice: o.listing.askingPrice, previousPrice: o.previousPrice, expectedResale: o.report.valuation.expected, netProfit: o.report.atAsking?.netProfit ?? null, roiPct: o.report.atAsking?.roiPct ?? null, dealScore: o.report.score.score, confidence: o.report.valuation.confidence, risk: o.report.risk.level, condition: o.listing.condition, source: o.listing.source, sellerType: o.listing.sellerType, quantity: o.listing.quantity, shippingAvailable: o.listing.shippingAvailable, listedAt: o.listing.listedAt, attributes: o.listing.attributes }));
  const rules: AlertRule[] = searches.filter((s) => s.alertsEnabled).map((s) => ({ savedSearchId: s.id, userId: "demo-user", filters: s.filters, minDealScore: s.minDealScore ?? undefined, channels: ["in_app"], frequency: s.frequency }));
  const events = evaluateAlerts(rules, monitored);
  const added = await memoryStore.addNotifications(events.map((e) => ({ kind: e.kind, title: e.title, body: e.body, listingId: e.listingId, dedupeKey: e.dedupeKey })));
  return { searches: rules.length, evaluated: monitored.length, notifications: added };
}
