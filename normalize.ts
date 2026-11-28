/**
 * Listing normalization: converts any adapter's raw payload (or manual/CSV
 * input) into the unified NormalizedListing shape, and computes a fingerprint
 * used for duplicate / cross-post detection.
 */
import { z } from "zod";
import { categories } from "./categories";
import type { Condition, NormalizedListing, SellerType } from "./types";
import { CONDITIONS } from "./types";

export const rawListingSchema = z.object({
  source: z.string().min(1).max(64),
  sourceListingId: z.string().max(200).optional(),
  url: z.string().url().max(2048).optional().or(z.literal("").transform(() => undefined)),
  title: z.string().min(2).max(300),
  description: z.string().max(20_000).optional(),
  category: z.string().max(80).optional(),
  brand: z.string().max(120).optional(),
  model: z.string().max(160).optional(),
  year: z.coerce.number().int().min(1880).max(2100).optional(),
  condition: z.string().max(40).optional(),
  price: z.union([z.number(), z.string()]),
  currency: z.string().length(3).optional(),
  quantity: z.coerce.number().int().min(1).max(1_000_000).optional(),
  city: z.string().max(120).optional(),
  region: z.string().max(120).optional(),
  postalCode: z.string().max(20).optional(),
  country: z.string().max(60).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  sellerType: z.string().max(40).optional(),
  shippingAvailable: z.boolean().optional(),
  imageUrls: z.array(z.string().url()).max(50).optional(),
  attributes: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  listedAt: z.string().optional(),
  origin: z.enum(["demo", "user", "integration", "ai"]).optional(),
});
export type RawListing = z.input<typeof rawListingSchema>;

/** "$1,299.99", "1.299,99 €", "1299" → number */
export function parsePrice(v: number | string): number {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : NaN;
  let s = v.replace(/[^\d.,-]/g, "");
  if (/,\d{2}$/.test(s) && s.includes(".")) s = s.replace(/\./g, "").replace(",", "."); // EU format
  else if (/,\d{2}$/.test(s) && !s.includes(".")) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

const CONDITION_SYNONYMS: [RegExp, Condition][] = [
  [/\b(brand new|new in box|nib|sealed|bnib|new with tags|nwt)\b/i, "new"],
  [/\b(like new|mint|open box|nwot|barely used)\b/i, "like_new"],
  [/\b(excellent|great condition|very good)\b/i, "excellent"],
  [/\b(good|used|pre-?owned|gently used)\b/i, "good"],
  [/\b(fair|worn|cosmetic damage|scratches|needs tlc)\b/i, "fair"],
  [/\b(poor|damaged|needs work|needs repair|project)\b/i, "poor"],
  [/\b(for parts|not working|broken|as[- ]is|parts only)\b/i, "for_parts"],
];

export function normalizeCondition(input?: string, fallbackText?: string): Condition | undefined {
  if (input) {
    const k = input.toLowerCase().replace(/[\s-]+/g, "_") as Condition;
    if (CONDITIONS.includes(k)) return k;
  }
  const text = `${input ?? ""} ${fallbackText ?? ""}`;
  // Most severe match wins (a "like new except broken screen" is not like new).
  let found: Condition | undefined;
  for (const [re, c] of CONDITION_SYNONYMS) if (re.test(text)) found = c;
  return found;
}

const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/\b(vin|sedan|suv|pickup|truck|coupe|hatchback|minivan|toyota|honda|ford|chevy|chevrolet|nissan|subaru|tesla|camry|civic|corolla|f-?150|silverado|accord|rav4|tacoma)\b/i, "cars-trucks"],
  [/\b(motorcycle|harley|ducati|kawasaki|yamaha r\d|ninja|dirt ?bike|ktm|sportbike)\b/i, "motorcycles"],
  [/\b(rv|camper|travel trailer|motorhome|fifth wheel)\b/i, "rvs"],
  [/\b(boat|jet ?ski|pontoon|kayak|outboard|sea-?doo|waverunner)\b/i, "boats"],
  [/\b(e-?bike|bicycle|road bike|mountain bike|trek|specialized|cannondale|giant)\b/i, "bicycles"],
  [/\b(iphones?|galaxy s\d+|pixel \d|smartphones?|android phones?)\b/i, "smartphones"],
  [/\b(macbook|laptop|thinkpad|desktop pc|gaming pc|imac|chromebook|dell xps)\b/i, "computers"],
  [/\b(ps5|ps4|playstation|xbox|nintendo|switch oled|steam deck)\b/i, "gaming"],
  [/\b(camera|dslr|mirrorless|lens|canon eos|sony a7|nikon z|fujifilm x)\b/i, "cameras"],
  [/\b(sofa|couch|dresser|table|chair|sectional|credenza|nightstand|mid-?century|herman miller|eames|knoll)\b/i, "furniture"],
  [/\b(refrigerator|fridge|washer|dryer|dishwasher|oven|range|microwave)\b/i, "appliances"],
  [/\b(jordan|yeezy|dunk|sneakers?|new balance \d{3,4}|air max)\b/i, "sneakers"],
  [/\b(rolex|omega|seiko|tudor|cartier|watch|chronograph)\b/i, "watches"],
  [/\b(ring|necklace|bracelet|14k|18k|carat|diamond|sterling)\b/i, "jewelry"],
  [/\b(louis vuitton|gucci|chanel|hermes|prada|handbag|designer bag)\b/i, "luxury"],
  [/\b(pokemon|psa \d+|bgs|topps|panini|trading card|mtg|magic the gathering)\b/i, "trading-cards"],
  [/\b(antique|victorian|circa 18|primitive)\b/i, "antiques"],
  [/\b(guitar|fender|gibson|amp|piano|keyboard synth|drum kit|violin)\b/i, "musical-instruments"],
  [/\b(treadmill|peloton|dumbbells?|squat rack|elliptical|rowing machine)\b/i, "fitness"],
  [/\b(excavator|skid steer|backhoe|bulldozer|forklift|telehandler|bobcat)\b/i, "construction-equipment"],
  [/\b(tractor|combine|baler|john deere|kubota)\b/i, "agricultural-equipment"],
  [/\b(drill|impact driver|circular saw|milwaukee|dewalt|makita|ryobi)\b/i, "power-tools"],
  [/\b(pallet|liquidation|customer returns|truckload|manifest)\b/i, "liquidation"],
  [/\b(wholesale|bulk lot|case pack|moq)\b/i, "wholesale"],
  [/\b(golf clubs|skis|snowboard|tennis racket|baseball bat)\b/i, "sporting"],
  [/\b(printer|copier|office chair|cubicle)\b/i, "office-equipment"],
  [/\b(oem|alternator|transmission assembly|headlight|wheels and tires|rims)\b/i, "auto-parts"],
];

export function guessCategory(text: string): string {
  for (const [re, slug] of CATEGORY_KEYWORDS) if (re.test(text)) return slug;
  return "general";
}

const SELLER: Record<string, SellerType> = { private: "private", individual: "private", dealer: "dealer", business: "business", auction: "auction", government: "government", wholesale: "wholesale" };

export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(obo|firm|must sell|wow|look|l@@k|nice|great|deal|cheap)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stable fingerprint for cross-post detection: category + brand/model tokens + price bucket + region. */
export function listingFingerprint(l: { title: string; categorySlug: string; askingPrice: number; location?: { postalCode?: string; region?: string } }): string {
  const tokens = normalizeTitle(l.title).split(" ").filter((t) => t.length > 1).sort().slice(0, 12).join("-");
  const bucket = Math.round(Math.log(Math.max(1, l.askingPrice)) * 10);
  const area = (l.location?.postalCode?.slice(0, 3) ?? l.location?.region ?? "").toLowerCase();
  let h = 2166136261;
  for (const ch of `${l.categorySlug}|${tokens}|${bucket}|${area}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

let counter = 0;
const genId = () => `lst_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function normalizeListing(raw: RawListing, now = new Date()): NormalizedListing {
  const r = rawListingSchema.parse(raw);
  const price = parsePrice(r.price);
  if (!Number.isFinite(price)) throw new Error(`Invalid price: ${String(r.price)}`);
  const text = `${r.title} ${r.description ?? ""}`;
  const slugCandidate = r.category?.toLowerCase().trim();
  const categorySlug = slugCandidate && categories.has(slugCandidate) ? slugCandidate : guessCategory(text);
  const location = r.city || r.region || r.postalCode || r.country || r.lat !== undefined ? { city: r.city, region: r.region, postalCode: r.postalCode, country: r.country, lat: r.lat, lng: r.lng } : undefined;

  const base = {
    id: genId(),
    source: r.source,
    sourceListingId: r.sourceListingId,
    url: r.url,
    title: r.title.trim(),
    description: r.description?.trim(),
    categorySlug,
    brand: r.brand?.trim(),
    model: r.model?.trim(),
    year: r.year,
    condition: normalizeCondition(r.condition, text),
    askingPrice: Math.round(price * 100) / 100,
    currency: (r.currency ?? "USD").toUpperCase(),
    quantity: r.quantity ?? 1,
    location,
    sellerType: SELLER[r.sellerType?.toLowerCase() ?? ""] ?? "unknown",
    shippingAvailable: r.shippingAvailable,
    imageUrls: r.imageUrls ?? [],
    attributes: r.attributes ?? {},
    listedAt: r.listedAt ? new Date(r.listedAt).toISOString() : undefined,
    lastCheckedAt: now.toISOString(),
    origin: r.origin ?? "user",
  } satisfies Omit<NormalizedListing, "fingerprint">;
  return { ...base, fingerprint: listingFingerprint(base) };
}

/** Minimal RFC-4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (!nonEmpty.length) return [];
  const header = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

/** CSV row → RawListing. Unknown columns become attributes. */
export function csvRowToRaw(row: Record<string, string>, source = "csv"): RawListing {
  const known = new Set(["title", "description", "category", "brand", "model", "year", "condition", "price", "currency", "quantity", "city", "region", "postal_code", "url", "seller_type", "listed_at"]);
  const attributes: Record<string, string> = {};
  Object.entries(row).forEach(([k, v]) => {
    if (!known.has(k.toLowerCase()) && v) attributes[k] = v;
  });
  const g = (k: string) => row[k] ?? row[k.toUpperCase()] ?? row[k[0].toUpperCase() + k.slice(1)];
  return {
    source,
    title: g("title") ?? "",
    description: g("description") || undefined,
    category: g("category") || undefined,
    brand: g("brand") || undefined,
    model: g("model") || undefined,
    year: g("year") ? Number(g("year")) : undefined,
    condition: g("condition") || undefined,
    price: g("price") ?? "",
    currency: g("currency") || undefined,
    quantity: g("quantity") ? Number(g("quantity")) : undefined,
    city: g("city") || undefined,
    region: g("region") || undefined,
    postalCode: row["postal_code"] || undefined,
    url: g("url") || undefined,
    sellerType: row["seller_type"] || undefined,
    listedAt: row["listed_at"] || undefined,
    attributes,
  };
}
