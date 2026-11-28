/**
 * Deterministic negotiation strategy. The AI layer may rephrase messages, but
 * numbers always come from here and messages must never contain fabricated
 * claims (no invented defects, competing offers or payment confirmations).
 */
import { round2 } from "./finance";

export type CommunicationStyle = "friendly" | "professional" | "direct" | "dealer";

export interface NegotiationInput {
  askingPrice: number;
  maxPurchasePrice: number | null;
  expectedResale: number | null;
  listingAgeDays?: number;
  priceDrops?: number;
  knownIssues?: string[];
  quantity?: number;
}

export interface OfferPlan {
  openingOffer: number | null;
  targetPrice: number | null;
  walkAwayPrice: number | null;
  /** asking price already at or below target → just accept */
  acceptAsking: boolean;
  viable: boolean;
  rationale: string[];
  counterLadder: number[];
}

const roundNice = (n: number) => (n >= 1000 ? Math.floor(n / 50) * 50 : n >= 100 ? Math.floor(n / 5) * 5 : Math.floor(n));

export function planOffer(i: NegotiationInput): OfferPlan {
  const rationale: string[] = [];
  if (i.maxPurchasePrice === null || i.maxPurchasePrice <= 0) {
    return { openingOffer: null, targetPrice: null, walkAwayPrice: null, acceptAsking: false, viable: false, rationale: ["No purchase price meets your minimum profit and ROI at the estimated resale value."], counterLadder: [] };
  }
  const walk = Math.min(i.maxPurchasePrice, i.askingPrice);
  // Older listings and repeated price drops signal a more motivated seller.
  const age = i.listingAgeDays ?? 7;
  let discount = age > 45 ? 0.22 : age > 21 ? 0.17 : age > 7 ? 0.13 : 0.1;
  if ((i.priceDrops ?? 0) > 0) {
    discount += 0.03;
    rationale.push("Seller has already reduced the price, suggesting flexibility.");
  }
  if (i.knownIssues?.length) {
    discount += Math.min(0.08, i.knownIssues.length * 0.03);
    rationale.push("Disclosed issues justify an offer below asking.");
  }
  if ((i.quantity ?? 1) > 5) {
    discount += 0.05;
    rationale.push("Bulk quantity supports a volume discount.");
  }
  rationale.push(age > 21 ? `Listing has been up ~${age} days.` : "Listing is fairly fresh; sellers are usually less flexible early.");

  const target = Math.min(walk, i.askingPrice * (1 - discount / 2));
  const opening = Math.min(target, i.askingPrice * (1 - discount), walk * 0.9);
  const acceptAsking = i.askingPrice <= target;
  if (i.askingPrice > i.maxPurchasePrice) rationale.push(`Asking price exceeds your maximum of $${i.maxPurchasePrice.toLocaleString()}; do not pay above it.`);

  const o = roundNice(opening);
  const t = roundNice(target);
  const w = roundNice(walk);
  const ladder = [o, roundNice(o + (t - o) * 0.5), t, w].filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx);
  return { openingOffer: round2(o), targetPrice: round2(t), walkAwayPrice: round2(w), acceptAsking, viable: true, rationale, counterLadder: ladder };
}

export type MessageKind = "inquiry" | "offer" | "counter" | "follow_up" | "inspection" | "wholesale" | "bulk" | "dealer";

/** Template messages — truthful by construction. AI may rewrite tone only. */
export function templateMessage(kind: MessageKind, ctx: { title: string; offer?: number | null; style: CommunicationStyle; questions?: string[]; quantity?: number }): string {
  const hi = ctx.style === "professional" || ctx.style === "dealer" ? "Hello," : ctx.style === "direct" ? "Hi —" : "Hi there!";
  const sign = ctx.style === "dealer" ? "\n\nBest regards," : ctx.style === "professional" ? "\n\nThank you," : "\n\nThanks!";
  const offer = ctx.offer ? `$${Math.round(ctx.offer).toLocaleString()}` : "a fair price";
  const qs = (ctx.questions ?? []).slice(0, 5).map((q) => `• ${q}`).join("\n");
  switch (kind) {
    case "inquiry":
      return `${hi} I'm interested in your ${ctx.title}. Is it still available?${qs ? `\n\nA few quick questions:\n${qs}` : ""}${sign}`;
    case "offer":
      return `${hi} Thanks for the details on the ${ctx.title}. Based on what I'm seeing for comparable sales, I'd like to offer ${offer}. I can pick up at a time that works for you.${sign}`;
    case "counter":
      return `${hi} I appreciate the counteroffer. I can come up to ${offer}, which is the most I can do on my end. Let me know if that works.${sign}`;
    case "follow_up":
      return `${hi} Just following up on the ${ctx.title}. My offer of ${offer} still stands if it's available.${sign}`;
    case "inspection":
      return `${hi} Before we finalize the ${ctx.title}, could you help with the following?\n${qs || "• Could I inspect it in person?"}${sign}`;
    case "wholesale":
    case "bulk":
      return `${hi} I'm a reseller interested in purchasing ${ctx.quantity ? `${ctx.quantity} units of ` : ""}${ctx.title}. Could you share a manifest or unit list, condition breakdown, and your best price for the full lot? My initial offer is ${offer}, subject to inspection.${sign}`;
    case "dealer":
      return `${hi} We're a dealership interested in the ${ctx.title}. Could you confirm availability, title status and any known issues? We can offer ${offer}, subject to inspection, and can arrange transport.${sign}`;
  }
}

/** Phrases the negotiation assistant must never output. Used to validate AI text. */
export const DECEPTIVE_PATTERNS: RegExp[] = [
  /\b(i('ve| have)? (already )?(sent|paid|transferred)( you)?)\b/i,
  /\bpayment (has been|was) (sent|confirmed|completed)\b/i,
  /\b(another|other) buyer (offered|is offering)\b/i,
  /\b(i('m| am)) a (police|government|official)\b/i,
  /\bcheck (the )?(attached|this) (receipt|confirmation)\b/i,
];

export function violatesHonesty(text: string): string[] {
  return DECEPTIVE_PATTERNS.filter((p) => p.test(text)).map((p) => p.source);
}
