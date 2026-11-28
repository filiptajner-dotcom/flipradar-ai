/**
 * Duplicate & cross-post detection.
 * Two listings are considered the same item when they share an exact
 * fingerprint, a source+sourceListingId, identical identifiers (VIN/serial),
 * or a strong combined similarity (title tokens, price, location, images).
 */
import type { NormalizedListing } from "./types";
import { normalizeTitle } from "./normalize";

const ID_KEYS = ["vin", "hin", "serial", "imei", "cert_number"];

export function tokenJaccard(a: string, b: string): number {
  const A = new Set(normalizeTitle(a).split(" ").filter((t) => t.length > 1));
  const B = new Set(normalizeTitle(b).split(" ").filter((t) => t.length > 1));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((t) => B.has(t) && inter++);
  return inter / (A.size + B.size - inter);
}

function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export { haversineMiles };

export interface DuplicateMatch {
  a: string;
  b: string;
  score: number;
  reasons: string[];
  kind: "exact" | "cross_post" | "likely";
}

export function compareListings(a: NormalizedListing, b: NormalizedListing): DuplicateMatch | null {
  const reasons: string[] = [];
  if (a.source === b.source && a.sourceListingId && a.sourceListingId === b.sourceListingId)
    return { a: a.id, b: b.id, score: 1, reasons: ["Same source listing ID"], kind: "exact" };
  for (const k of ID_KEYS) {
    const va = String(a.attributes[k] ?? "").trim().toUpperCase();
    const vb = String(b.attributes[k] ?? "").trim().toUpperCase();
    if (va && va.length >= 6 && va === vb) return { a: a.id, b: b.id, score: 1, reasons: [`Same ${k.toUpperCase()}`], kind: a.source === b.source ? "exact" : "cross_post" };
  }
  if (a.categorySlug !== b.categorySlug) return null;

  const titleSim = tokenJaccard(a.title, b.title);
  const priceSim = 1 - Math.min(1, Math.abs(a.askingPrice - b.askingPrice) / Math.max(1, Math.max(a.askingPrice, b.askingPrice)) / 0.15);
  let locSim = 0.5;
  if (a.location?.lat !== undefined && b.location?.lat !== undefined && a.location.lng !== undefined && b.location.lng !== undefined) {
    const d = haversineMiles(a.location as { lat: number; lng: number }, b.location as { lat: number; lng: number });
    locSim = d < 5 ? 1 : d < 25 ? 0.7 : d < 60 ? 0.3 : 0;
  } else if (a.location?.postalCode && b.location?.postalCode) {
    locSim = a.location.postalCode === b.location.postalCode ? 1 : a.location.postalCode.slice(0, 3) === b.location.postalCode.slice(0, 3) ? 0.7 : 0;
  }
  const imgShared = a.imageUrls.some((u) => b.imageUrls.includes(u));

  const score = 0.5 * titleSim + 0.25 * Math.max(0, priceSim) + 0.25 * locSim + (imgShared ? 0.25 : 0);
  if (titleSim > 0.6) reasons.push(`Titles ${Math.round(titleSim * 100)}% similar`);
  if (priceSim > 0.6) reasons.push("Similar price");
  if (locSim >= 0.7) reasons.push("Same area");
  if (imgShared) reasons.push("Shared photo URL");
  if (a.fingerprint === b.fingerprint) {
    reasons.push("Identical fingerprint");
    return { a: a.id, b: b.id, score: Math.max(score, 0.9), reasons, kind: a.source === b.source ? "exact" : "cross_post" };
  }
  if (score >= 0.75) return { a: a.id, b: b.id, score: Math.min(1, score), reasons, kind: a.source !== b.source ? "cross_post" : "likely" };
  return null;
}

/** Group listings into clusters of duplicates using union-find. O(n²) within category buckets. */
export function findDuplicateGroups(listings: NormalizedListing[]): { groups: string[][]; matches: DuplicateMatch[] } {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  const matches: DuplicateMatch[] = [];
  const byCat = new Map<string, NormalizedListing[]>();
  listings.forEach((l) => {
    parent.set(l.id, l.id);
    const k = l.categorySlug;
    byCat.set(k, [...(byCat.get(k) ?? []), l]);
  });
  // Identifier matches may cross categories (misclassified items), so check them globally.
  const all = listings;
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const sameCat = all[i].categorySlug === all[j].categorySlug;
      const m = compareListings(all[i], all[j]);
      if (m && (sameCat || m.score === 1)) {
        matches.push(m);
        union(all[i].id, all[j].id);
      }
    }
  const groups = new Map<string, string[]>();
  listings.forEach((l) => {
    const r = find(l.id);
    groups.set(r, [...(groups.get(r) ?? []), l.id]);
  });
  return { groups: [...groups.values()].filter((g) => g.length > 1), matches };
}
