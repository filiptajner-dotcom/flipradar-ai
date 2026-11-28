/**
 * Alert evaluation for monitoring. Pure functions: the worker loads saved
 * searches + fresh listings, calls `evaluateAlerts`, and persists results.
 * Dedupe keys are unique in the DB (notifications.dedupe_key) so the same
 * event can never notify twice.
 */
import { matchesFilters, type SearchFilters, type SearchableOpportunity } from "./search";

export type AlertKind =
  | "new_match"
  | "undervalued"
  | "price_drop"
  | "meets_requirements"
  | "high_score"
  | "auction_closing"
  | "watched_changed"
  | "wholesale_lot";

export interface AlertRule {
  savedSearchId: string;
  userId: string;
  filters: SearchFilters;
  minDealScore?: number;
  maxPrice?: number;
  channels: ("in_app" | "email" | "push" | "sms")[];
  frequency: "instant" | "hourly" | "daily";
}

export interface MonitoredListing extends SearchableOpportunity {
  id: string;
  previousPrice?: number | null;
  auctionEndsAt?: string | null;
  isWatched?: boolean;
  changedFields?: string[];
}

export interface AlertEvent {
  userId: string;
  savedSearchId: string | null;
  listingId: string;
  kind: AlertKind;
  title: string;
  body: string;
  dedupeKey: string;
  channels: AlertRule["channels"];
}

export function evaluateAlerts(rules: AlertRule[], listings: MonitoredListing[], now = new Date()): AlertEvent[] {
  const out: AlertEvent[] = [];
  const seen = new Set<string>();
  const push = (e: AlertEvent) => {
    if (!seen.has(e.dedupeKey)) {
      seen.add(e.dedupeKey);
      out.push(e);
    }
  };
  for (const r of rules) {
    for (const l of listings) {
      if (!matchesFilters(l, r.filters, now)) continue;
      if (r.maxPrice !== undefined && l.askingPrice > r.maxPrice) continue;
      const base = { userId: r.userId, savedSearchId: r.savedSearchId, listingId: l.id, channels: r.channels };
      if (l.previousPrice && l.askingPrice < l.previousPrice) {
        const drop = l.previousPrice - l.askingPrice;
        push({ ...base, kind: "price_drop", title: `Price drop: ${l.title}`, body: `Now $${l.askingPrice.toLocaleString()} (−$${drop.toLocaleString()}).`, dedupeKey: `${r.userId}:${l.id}:price:${l.askingPrice}` });
      }
      if (l.auctionEndsAt) {
        const hrs = (new Date(l.auctionEndsAt).getTime() - now.getTime()) / 3_600_000;
        if (hrs > 0 && hrs <= 3) push({ ...base, kind: "auction_closing", title: `Auction closing soon: ${l.title}`, body: `Ends in ${Math.max(1, Math.round(hrs * 60))} minutes.`, dedupeKey: `${r.userId}:${l.id}:auction` });
      }
      if (l.isWatched && l.changedFields?.length) push({ ...base, kind: "watched_changed", title: `Watched listing updated: ${l.title}`, body: `Changed: ${l.changedFields.join(", ")}.`, dedupeKey: `${r.userId}:${l.id}:changed:${l.changedFields.sort().join(",")}:${l.askingPrice}` });

      const scoreOk = (l.dealScore ?? 0) >= (r.minDealScore ?? 0);
      if (!scoreOk) continue;
      if ((l.dealScore ?? 0) >= 80) push({ ...base, kind: "high_score", title: `High deal score (${l.dealScore}): ${l.title}`, body: `Est. profit $${Math.round(l.netProfit ?? 0).toLocaleString()} · ROI ${l.roiPct?.toFixed(0) ?? "—"}%.`, dedupeKey: `${r.userId}:${l.id}:score` });
      else if (l.expectedResale && l.askingPrice <= l.expectedResale * 0.65 && l.confidence >= 40) push({ ...base, kind: "undervalued", title: `Possibly undervalued: ${l.title}`, body: `Asking $${l.askingPrice.toLocaleString()} vs. est. $${Math.round(l.expectedResale).toLocaleString()}.`, dedupeKey: `${r.userId}:${l.id}:under` });
      else if (["liquidation", "wholesale"].includes(l.categorySlug)) push({ ...base, kind: "wholesale_lot", title: `Wholesale/liquidation lot: ${l.title}`, body: `${l.quantity} units · $${l.askingPrice.toLocaleString()}.`, dedupeKey: `${r.userId}:${l.id}:lot` });
      else push({ ...base, kind: "new_match", title: `New match: ${l.title}`, body: `$${l.askingPrice.toLocaleString()} · score ${l.dealScore ?? "—"}.`, dedupeKey: `${r.userId}:${l.id}:new` });
    }
  }
  return out;
}

/** Collapse events for digest delivery (hourly/daily). */
export function digest(events: AlertEvent[]) {
  const byUser = new Map<string, AlertEvent[]>();
  events.forEach((e) => byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), e]));
  return [...byUser.entries()].map(([userId, ev]) => ({ userId, count: ev.length, subject: `${ev.length} new FlipRadar alert${ev.length === 1 ? "" : "s"}`, lines: ev.map((e) => `• ${e.title} — ${e.body}`) }));
}
