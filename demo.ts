/**
 * DEMONSTRATION DATA — clearly labeled sample listings, comparables and
 * inventory across many industries. These are NOT real listings: they have
 * no URLs, carry origin "demo", source "demo", and render with a DEMO badge.
 * Kept separate from real data (is_demo = true in the DB).
 */
import { normalizeListing, type RawListing } from "../core/normalize";
import type { Comparable, NormalizedListing } from "../core/types";
import type { InventoryRecord, OperatingExpense } from "../core/analytics";

export const DEMO_LABEL = "Demonstration data — not a real listing";

interface DemoSpec {
  raw: Omit<RawListing, "source" | "origin">;
  /** [price, evidence, daysAgo, condition?] */
  comps: [number, Comparable["evidence"], number, Comparable["condition"]?][];
  daysListed: number;
  previousPrice?: number;
}

const SPECS: DemoSpec[] = [
  { raw: { title: "2013 Honda Civic LX sedan", year: 2013, price: 5200, condition: "good", city: "Sacramento", region: "CA", postalCode: "95814", lat: 38.58, lng: -121.49, sellerType: "private", description: "One owner, clean title, 118k miles, regular oil changes. Minor scuffs on rear bumper. AC blows cold.", attributes: { make: "Honda", model: "Civic", year: 2013, mileage: 118000, title_status: "clean", transmission: "automatic" }, imageUrls: [] }, comps: [[7600, "verified_sale", 12, "good"], [7900, "verified_sale", 20, "good"], [7350, "reported_sale", 30, "good"], [8400, "active_listing", 3, "good"], [8100, "verified_sale", 41, "good"]], daysListed: 9 },
  { raw: { title: "2011 Toyota Corolla LE", year: 2011, price: 4400, condition: "fair", city: "Stockton", region: "CA", postalCode: "95202", lat: 37.96, lng: -121.29, sellerType: "private", description: "Runs and drives. 152k miles. Check engine light on (O2 sensor per scan). Clean title.", attributes: { make: "Toyota", model: "Corolla", year: 2011, mileage: 152000, title_status: "clean" } }, comps: [[6300, "verified_sale", 18, "good"], [6000, "verified_sale", 25, "good"], [5900, "reported_sale", 9, "fair"], [6900, "active_listing", 2, "good"]], daysListed: 23, previousPrice: 4800 },
  { raw: { title: "2018 Ford F-150 XLT 4x4 SuperCrew", year: 2018, price: 23900, condition: "good", city: "Fresno", region: "CA", postalCode: "93721", lat: 36.74, lng: -119.78, sellerType: "dealer", description: "3.5L EcoBoost, 96k miles, tow package. Rebuilt title after hail damage repair.", attributes: { make: "Ford", model: "F-150", year: 2018, mileage: 96000, title_status: "rebuilt", drivetrain: "4WD" } }, comps: [[27500, "verified_sale", 15, "good"], [28900, "verified_sale", 33, "excellent"], [26800, "reported_sale", 20, "good"]], daysListed: 14 },
  { raw: { title: "2019 Yamaha MT-07 motorcycle", year: 2019, price: 5100, condition: "excellent", city: "San Jose", region: "CA", postalCode: "95112", lat: 37.35, lng: -121.89, sellerType: "private", description: "8,200 miles, frame sliders, new rear tire. Clean title in hand.", attributes: { make: "Yamaha", model: "MT-07", year: 2019, mileage: 8200, title_status: "clean" } }, comps: [[6300, "verified_sale", 22, "excellent"], [6100, "verified_sale", 35, "good"], [6600, "active_listing", 4, "excellent"]], daysListed: 5 },
  { raw: { title: "iPhone 14 Pro 256GB unlocked — Deep Purple", price: 520, condition: "good", city: "Oakland", region: "CA", postalCode: "94612", lat: 37.8, lng: -122.27, sellerType: "private", shippingAvailable: true, description: "Battery health 88%. Signed out of iCloud. Small scratch on frame. Includes case.", attributes: { brand: "Apple", model: "iPhone 14 Pro", storage: "256GB", battery_health: 88, carrier: "unlocked" } }, comps: [[655, "verified_sale", 4, "good"], [640, "verified_sale", 7, "good"], [670, "verified_sale", 10, "good"], [630, "verified_sale", 14, "good"], [720, "active_listing", 1, "good"]], daysListed: 2 },
  { raw: { title: "MacBook Pro 14\" M1 Pro 16GB 512GB", price: 900, condition: "excellent", city: "San Francisco", region: "CA", postalCode: "94110", lat: 37.75, lng: -122.42, sellerType: "private", description: "212 battery cycles, AppleCare expired. Comes with charger.", attributes: { brand: "Apple", model: "MacBook Pro 14 M1 Pro", cpu: "M1 Pro", ram: "16GB", storage: "512GB", battery_cycles: 212 } }, comps: [[1180, "verified_sale", 6, "excellent"], [1120, "verified_sale", 12, "good"], [1210, "reported_sale", 18, "excellent"]], daysListed: 4 },
  { raw: { title: "PS5 Disc Edition bundle w/ 2 controllers", price: 300, condition: "good", city: "Hayward", region: "CA", postalCode: "94541", lat: 37.67, lng: -122.08, sellerType: "private", description: "Works perfectly. Two controllers and 3 games.", attributes: { brand: "Sony", model: "PS5 Disc" } }, comps: [[390, "verified_sale", 5, "good"], [410, "verified_sale", 9, "good"], [375, "verified_sale", 16, "good"]], daysListed: 1 },
  { raw: { title: "Sony A7 III body — 23k shutter", price: 950, condition: "excellent", city: "Berkeley", region: "CA", postalCode: "94704", lat: 37.87, lng: -122.27, sellerType: "private", description: "Shutter count ~23,000. Two batteries, original box.", attributes: { brand: "Sony", model: "A7 III", shutter_count: 23000, mount: "E" } }, comps: [[1150, "verified_sale", 8, "excellent"], [1100, "verified_sale", 15, "good"], [1200, "reported_sale", 22, "excellent"]], daysListed: 12 },
  { raw: { title: "Herman Miller Aeron Size B, fully loaded", price: 300, condition: "good", city: "Palo Alto", region: "CA", postalCode: "94301", lat: 37.44, lng: -122.16, sellerType: "business", description: "Office clearout. PostureFit, adjustable arms, tilt limiter. Light wear on armrests.", attributes: { brand: "Herman Miller", style: "office", material: "mesh" }, quantity: 1 }, comps: [[650, "verified_sale", 20, "good"], [700, "verified_sale", 27, "excellent"], [600, "reported_sale", 40, "good"], [850, "active_listing", 6, "good"]], daysListed: 31 },
  { raw: { title: "Mid-century walnut credenza (vintage)", price: 450, condition: "fair", city: "Sacramento", region: "CA", postalCode: "95816", lat: 38.57, lng: -121.47, sellerType: "private", description: "Solid walnut, sliding doors. Some veneer chips and water rings on top; needs refinishing.", attributes: { style: "mid-century modern", material: "walnut", dimensions: "66x18x30 in" } }, comps: [[1100, "reported_sale", 35, "excellent"], [950, "reported_sale", 60, "good"], [1400, "active_listing", 10, "excellent"]], daysListed: 18 },
  { raw: { title: "Samsung Bespoke French-door refrigerator", price: 700, condition: "good", city: "Modesto", region: "CA", postalCode: "95354", lat: 37.64, lng: -121.0, sellerType: "private", description: "Moving sale, works great, 3 years old.", attributes: { brand: "Samsung", style: "French door" } }, comps: [[1150, "reported_sale", 25, "good"], [1300, "active_listing", 5, "excellent"]], daysListed: 6 },
  { raw: { title: "Nike Dunk Low Panda size 10 DS", price: 85, condition: "new", city: "Oakland", region: "CA", postalCode: "94607", lat: 37.8, lng: -122.29, sellerType: "private", shippingAvailable: true, description: "Deadstock with box and receipt.", attributes: { brand: "Nike", size: "10", sku: "DD1391-100", tags: true } }, comps: [[115, "verified_sale", 3, "new"], [110, "verified_sale", 6, "new"], [120, "verified_sale", 9, "new"]], daysListed: 3 },
  { raw: { title: "Omega Speedmaster Professional — box & papers", price: 3600, condition: "excellent", city: "San Mateo", region: "CA", postalCode: "94401", lat: 37.56, lng: -122.32, sellerType: "private", description: "Ref 311.30.42.30.01.005, 2019 card, serviced 2024. Full set.", attributes: { brand: "Omega", model: "Speedmaster 311.30.42.30.01.005", box_papers: true, serial: "on request" } }, comps: [[4700, "verified_sale", 10, "excellent"], [4850, "verified_sale", 22, "excellent"], [4600, "reported_sale", 35, "good"]], daysListed: 11 },
  { raw: { title: "Louis Vuitton Neverfull MM monogram", price: 600, condition: "good", city: "San Jose", region: "CA", postalCode: "95110", lat: 37.34, lng: -121.9, sellerType: "private", description: "Date code present. No receipt. Some patina on handles.", attributes: { brand: "Louis Vuitton", model: "Neverfull MM", box_papers: false } }, comps: [[1150, "verified_sale", 14, "good"], [1050, "verified_sale", 28, "fair"], [1250, "active_listing", 2, "good"]], daysListed: 8 },
  { raw: { title: "PSA 10 2020 Prizm Justin Herbert RC", price: 180, condition: "excellent", sellerType: "private", shippingAvailable: true, description: "Cert verifiable on PSA site.", attributes: { set: "2020 Panini Prizm", card: "Justin Herbert RC", grade: "PSA 10", cert_number: "demo-0000" } }, comps: [[240, "verified_sale", 5], [255, "verified_sale", 11], [230, "verified_sale", 19]], daysListed: 2 },
  { raw: { title: "Fender American Professional II Stratocaster", price: 1050, condition: "excellent", city: "Santa Cruz", region: "CA", postalCode: "95060", lat: 36.97, lng: -122.03, sellerType: "private", description: "2021, with original hardshell case. No mods.", attributes: { brand: "Fender", model: "American Professional II Stratocaster", year: 2021, case: true } }, comps: [[1350, "verified_sale", 12, "excellent"], [1300, "verified_sale", 26, "excellent"], [1400, "reported_sale", 8, "excellent"]], daysListed: 15 },
  { raw: { title: "Specialized Turbo Vado 4.0 e-bike (M)", price: 1500, condition: "good", city: "Davis", region: "CA", postalCode: "95616", lat: 38.54, lng: -121.74, sellerType: "private", description: "2021, ~1,400 miles. Battery holds charge well. Serial registered.", attributes: { brand: "Specialized", model: "Turbo Vado 4.0", year: 2021, frame_size: "M", battery: "710Wh" } }, comps: [[2300, "verified_sale", 20, "good"], [2150, "reported_sale", 30, "good"], [2600, "active_listing", 5, "excellent"]], daysListed: 19 },
  { raw: { title: "Rogue Fitness squat rack + 300lb bumper set", price: 900, condition: "good", city: "Roseville", region: "CA", postalCode: "95678", lat: 38.75, lng: -121.29, sellerType: "private", description: "Garage gym liquidation. Bring a truck.", attributes: { brand: "Rogue" } }, comps: [[1500, "reported_sale", 40, "good"], [1650, "active_listing", 7, "good"]], daysListed: 27 },
  { raw: { title: "2016 Bobcat S570 skid steer, 2,100 hrs", year: 2016, price: 21000, condition: "good", city: "Lodi", region: "CA", postalCode: "95240", lat: 38.13, lng: -121.27, sellerType: "business", description: "Enclosed cab with heat, aux hydraulics, new tires. Maintenance records available.", attributes: { make: "Bobcat", model: "S570", year: 2016, hours: 2100 } }, comps: [[27500, "verified_sale", 20, "good"], [28800, "verified_sale", 35, "good"], [26900, "reported_sale", 50, "good"]], daysListed: 21 },
  { raw: { title: "Milwaukee M18 Fuel hammer drill + impact kit", price: 120, condition: "good", city: "Sacramento", region: "CA", postalCode: "95811", lat: 38.58, lng: -121.5, sellerType: "private", description: "Two 5.0Ah batteries and charger. Works great.", attributes: { brand: "Milwaukee", model: "2997-22", voltage: "M18", batteries: 2 } }, comps: [[230, "verified_sale", 6, "good"], [215, "verified_sale", 13, "good"], [240, "reported_sale", 20, "good"]], daysListed: 4 },
  { raw: { title: "Kubota B2650 compact tractor w/ loader", year: 2014, price: 16500, condition: "good", city: "Chico", region: "CA", postalCode: "95926", lat: 39.73, lng: -121.84, sellerType: "private", description: "980 hours, 4WD, hydrostatic.", attributes: { make: "Kubota", model: "B2650", year: 2014, hours: 980 } }, comps: [[19800, "verified_sale", 45, "good"], [20500, "reported_sale", 30, "good"]], daysListed: 33 },
  { raw: { title: "Pallet: small kitchen appliance customer returns (manifested, 32 units)", price: 900, quantity: 32, category: "liquidation", sellerType: "wholesale", shippingAvailable: true, description: "Manifest MSRP $4,100. Air fryers, blenders, toasters. Untested customer returns.", attributes: { unit_count: 32, manifest: true, lot_condition: "customer returns", msrp_total: 4100, pallets: 1 } }, comps: [[55, "verified_sale", 10], [60, "verified_sale", 15], [48, "reported_sale", 20]], daysListed: 3 },
  { raw: { title: "Wholesale case: 48 × wireless earbuds (new, sealed)", price: 720, quantity: 48, category: "wholesale", sellerType: "wholesale", shippingAvailable: true, description: "Factory sealed generic-brand earbuds. MOQ 48.", attributes: { unit_count: 48, manifest: true, lot_condition: "new", moq: 48 } }, comps: [[28, "verified_sale", 5, "new"], [25, "verified_sale", 9, "new"], [30, "active_listing", 2, "new"]], daysListed: 6 },
  { raw: { title: "iPhone 15 Pro Max 1TB — brand new, shipping only", price: 250, condition: "new", sellerType: "private", shippingAvailable: true, description: "I'm deployed overseas so shipping only. Payment by gift cards or wire transfer. Text me at 555-010-0199.", attributes: { brand: "Apple", model: "iPhone 15 Pro Max", storage: "1TB" } }, comps: [[980, "verified_sale", 5, "new"], [1010, "verified_sale", 8, "new"]], daysListed: 1 },
];

const NOW = () => new Date();

export function demoListings(now = NOW()): { listing: NormalizedListing; comps: Comparable[]; previousPrice?: number }[] {
  return SPECS.map((s, idx) => {
    const listedAt = new Date(now.getTime() - s.daysListed * 86_400_000).toISOString();
    const listing = normalizeListing({ ...s.raw, source: "demo", origin: "demo", listedAt }, now);
    listing.id = `demo-${idx + 1}`;
    const comps: Comparable[] = s.comps.map(([price, evidence, d, condition], i) => ({
      id: `demo-${idx + 1}-c${i + 1}`,
      title: `${s.raw.title.split(/[—,(]/)[0].trim()} (comparable)`,
      price,
      evidence,
      condition,
      observedAt: new Date(now.getTime() - d * 86_400_000).toISOString(),
      source: "Demo data",
      origin: "demo",
      similarity: 0.85,
    }));
    return { listing, comps, previousPrice: s.previousPrice };
  });
}

const d = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

export function demoInventory(): InventoryRecord[] {
  return [
    { id: "inv-1", title: "2012 Toyota Camry SE", categorySlug: "cars-trucks", brand: "Toyota", stage: "sold", purchasePrice: 4800, repairCost: 350, transportCost: 60, purchaseDate: d(120), salePrice: 7200, saleDate: d(92), sellingFees: 0, estimatedProfit: 1700, isDemo: true },
    { id: "inv-2", title: "2010 Honda Accord EX", categorySlug: "cars-trucks", brand: "Honda", stage: "sold", purchasePrice: 3900, repairCost: 600, purchaseDate: d(100), salePrice: 5600, saleDate: d(64), sellingFees: 0, estimatedProfit: 1300, isDemo: true },
    { id: "inv-3", title: "iPhone 13 128GB", categorySlug: "smartphones", brand: "Apple", stage: "sold", purchasePrice: 280, purchaseDate: d(80), salePrice: 410, saleDate: d(74), sellingFees: 54.33, estimatedProfit: 80, isDemo: true },
    { id: "inv-4", title: "iPhone 12 Pro 256GB", categorySlug: "smartphones", brand: "Apple", stage: "returned", purchasePrice: 300, purchaseDate: d(70), salePrice: null, isDemo: true },
    { id: "inv-5", title: "Herman Miller Embody", categorySlug: "furniture", brand: "Herman Miller", stage: "sold", purchasePrice: 400, transportCost: 30, purchaseDate: d(60), salePrice: 950, saleDate: d(40), sellingFees: 0, estimatedProfit: 450, isDemo: true },
    { id: "inv-6", title: "Steelcase Leap V2", categorySlug: "furniture", brand: "Steelcase", stage: "sold", purchasePrice: 150, transportCost: 20, purchaseDate: d(55), salePrice: 380, saleDate: d(38), sellingFees: 0, estimatedProfit: 180, isDemo: true },
    { id: "inv-7", title: "DeWalt 20V combo kit", categorySlug: "power-tools", brand: "DeWalt", stage: "sold", purchasePrice: 110, purchaseDate: d(45), salePrice: 210, saleDate: d(33), sellingFees: 27.83, estimatedProfit: 70, isDemo: true },
    { id: "inv-8", title: "Nintendo Switch OLED", categorySlug: "gaming", brand: "Nintendo", stage: "sold", purchasePrice: 190, purchaseDate: d(30), salePrice: 265, saleDate: d(24), sellingFees: 35.11, estimatedProfit: 50, isDemo: true },
    { id: "inv-9", title: "2009 Nissan Altima", categorySlug: "cars-trucks", brand: "Nissan", stage: "sold", purchasePrice: 3100, repairCost: 900, purchaseDate: d(50), salePrice: 4300, saleDate: d(12), sellingFees: 0, estimatedProfit: 700, isDemo: true },
    { id: "inv-10", title: "Eames-style lounge chair (replica)", categorySlug: "furniture", brand: "Unknown", stage: "listed", purchasePrice: 220, purchaseDate: d(75), listPrice: 450, estimatedResale: 380, isDemo: true },
    { id: "inv-11", title: "Canon R6 body", categorySlug: "cameras", brand: "Canon", stage: "listed", purchasePrice: 1150, purchaseDate: d(9), listPrice: 1500, estimatedResale: 1420, isDemo: true },
    { id: "inv-12", title: "2014 Mazda3 hatchback", categorySlug: "cars-trucks", brand: "Mazda", stage: "repairing", purchasePrice: 5200, repairCost: 450, purchaseDate: d(6), estimatedResale: 7400, isDemo: true },
    { id: "inv-13", title: "Trek Marlin 7 (L)", categorySlug: "bicycles", brand: "Trek", stage: "preparing", purchasePrice: 380, purchaseDate: d(4), estimatedResale: 620, isDemo: true },
    { id: "inv-14", title: "Sony WH-1000XM5 ×6 lot", categorySlug: "electronics", brand: "Sony", stage: "in_transit", quantity: 6, purchasePrice: 900, transportCost: 25, purchaseDate: d(2), estimatedResale: 1500, isDemo: true },
  ];
}

export function demoExpenses(): OperatingExpense[] {
  return [
    { amount: 49.99, date: d(95), category: "Software" },
    { amount: 49.99, date: d(65), category: "Software" },
    { amount: 49.99, date: d(35), category: "Software" },
    { amount: 120, date: d(60), category: "Storage unit" },
    { amount: 120, date: d(30), category: "Storage unit" },
    { amount: 85, date: d(20), category: "Supplies" },
  ];
}

export const DEMO_SUPPLIERS = [
  { id: "sup-1", name: "Valley Public Auto Auction", kind: "auction", contactName: "Front desk", email: "", phone: "", notes: "Demo supplier. Wednesday sales, 10% buyer premium.", rating: 4 },
  { id: "sup-2", name: "Bay Office Liquidators", kind: "liquidator", contactName: "", email: "", phone: "", notes: "Demo supplier. Office furniture clearouts.", rating: 5 },
  { id: "sup-3", name: "Central Returns Wholesale", kind: "wholesaler", contactName: "", email: "", phone: "", notes: "Demo supplier. Manifested customer-return pallets.", rating: 3 },
];
