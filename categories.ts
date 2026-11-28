/**
 * Dynamic category registry.
 *
 * These definitions are the built-in defaults. At runtime the database table
 * `product_categories` (editable from the Admin dashboard) is the source of
 * truth; rows there override or extend this list without a rebuild. The same
 * shape is stored as JSON in the DB, so admins can add new categories freely.
 */
import type { Condition } from "./types";

export type AttributeType = "text" | "number" | "boolean" | "select";

export interface AttributeDef {
  key: string;
  label: string;
  type: AttributeType;
  options?: string[];
  unit?: string;
  /** Attribute materially changes value; missing → research-confidence penalty */
  valueDriver?: boolean;
}

export type ValuationMethod =
  | "comps_depreciation" // vehicles, equipment: comps + age/usage depreciation
  | "comps_condition" // most goods: comps with condition adjustment
  | "comps_scarcity" // collectibles, luxury: comps with scarcity/provenance weighting
  | "lot_breakdown"; // wholesale/liquidation lots: per-unit valuation × sell-through

export interface CategoryDefinition {
  slug: string;
  name: string;
  group: string;
  icon: string;
  attributes: AttributeDef[];
  identifiers: ("vin" | "hin" | "serial" | "barcode" | "model_number" | "cert_number")[];
  valuation: {
    method: ValuationMethod;
    /** Typical annual value loss (0..1) used only when comps are thin */
    annualDepreciation: number;
    /** Typical days to sell at expected price */
    typicalDaysToSell: number;
    /** Months (1-12) with stronger demand */
    peakMonths?: number[];
    conditionMultipliers?: Partial<Record<Condition, number>>;
  };
  defaults: {
    marketplaceFeePct: number;
    paymentFeePct: number;
    prepCost: number;
    storageCostPerDay: number;
  };
  riskFactors: string[];
  inspectionChecklist: string[];
  researchSources: string[];
  demandIndicators: string[];
  onboardingQuestions: OnboardingQuestion[];
  /** Requires licensing, title, or regulatory compliance */
  complianceNotes?: string[];
  enabled: boolean;
}

export interface OnboardingQuestion {
  id: string;
  label: string;
  type: "text" | "number" | "select" | "multiselect" | "boolean";
  options?: string[];
}

export const DEFAULT_CONDITION_MULTIPLIERS: Record<Condition, number> = {
  new: 1.15,
  like_new: 1.05,
  excellent: 1.0,
  good: 0.9,
  fair: 0.75,
  poor: 0.55,
  for_parts: 0.3,
};

// ── Group templates ────────────────────────────────────────────────────────
type Template = Omit<CategoryDefinition, "slug" | "name" | "icon" | "enabled">;

const vehicleTemplate: Template = {
  group: "Vehicles",
  attributes: [
    { key: "make", label: "Make", type: "text", valueDriver: true },
    { key: "model", label: "Model", type: "text", valueDriver: true },
    { key: "year", label: "Model year", type: "number", valueDriver: true },
    { key: "trim", label: "Trim", type: "text" },
    { key: "mileage", label: "Mileage", type: "number", unit: "mi", valueDriver: true },
    { key: "title_status", label: "Title status", type: "select", options: ["clean", "rebuilt", "salvage", "lien", "missing", "unknown"], valueDriver: true },
    { key: "drivetrain", label: "Drivetrain", type: "select", options: ["FWD", "RWD", "AWD", "4WD"] },
    { key: "transmission", label: "Transmission", type: "select", options: ["automatic", "manual", "CVT"] },
    { key: "vin", label: "VIN", type: "text" },
  ],
  identifiers: ["vin"],
  valuation: { method: "comps_depreciation", annualDepreciation: 0.12, typicalDaysToSell: 30, peakMonths: [3, 4, 5, 6] },
  defaults: { marketplaceFeePct: 0, paymentFeePct: 0, prepCost: 350, storageCostPerDay: 5 },
  riskFactors: ["Title brand or lien", "Odometer discrepancy", "Flood or frame damage", "Hidden mechanical failure", "Curbstoning / unlicensed dealer"],
  inspectionChecklist: ["Match VIN on dash, door jamb and title", "Run a vehicle history report", "Cold-start and test drive", "OBD-II scan for codes", "Inspect for rust, frame damage, flood signs", "Verify seller ID matches title", "Pre-purchase inspection by a mechanic"],
  researchSources: ["Authorized valuation providers", "Dealer auction results (licensed)", "Completed private sales", "NHTSA vPIC (VIN decode)", "NHTSA recalls"],
  demandIndicators: ["Days on market for comparable units", "Regional supply", "Fuel price trend", "Seasonality"],
  onboardingQuestions: [
    { id: "makes", label: "Which manufacturers do you focus on?", type: "text" },
    { id: "year_range", label: "Preferred model-year range", type: "text" },
    { id: "max_mileage", label: "Maximum mileage you'll buy", type: "number" },
    { id: "title_ok", label: "Title statuses you accept", type: "multiselect", options: ["clean", "rebuilt", "salvage"] },
    { id: "dealer_license", label: "Do you hold a dealer license?", type: "boolean" },
    { id: "recon", label: "Reconditioning capabilities", type: "multiselect", options: ["detailing", "mechanical", "body", "paint", "none"] },
    { id: "transport", label: "How do you transport vehicles?", type: "select", options: ["drive", "trailer", "transporter", "varies"] },
  ],
  complianceNotes: ["Most US states limit vehicle sales by unlicensed individuals per year (curbstoning laws). Verify your state's threshold.", "Title transfer and sales tax rules vary by state."],
};

const electronicsTemplate: Template = {
  group: "Electronics",
  attributes: [
    { key: "brand", label: "Brand", type: "text", valueDriver: true },
    { key: "model", label: "Model", type: "text", valueDriver: true },
    { key: "storage", label: "Storage", type: "text", valueDriver: true },
    { key: "battery_health", label: "Battery health", type: "number", unit: "%" },
    { key: "carrier", label: "Carrier / lock", type: "select", options: ["unlocked", "carrier locked", "n/a"] },
    { key: "accessories", label: "Included accessories", type: "text" },
    { key: "serial", label: "Serial / IMEI", type: "text" },
  ],
  identifiers: ["serial", "model_number", "barcode"],
  valuation: { method: "comps_condition", annualDepreciation: 0.3, typicalDaysToSell: 10, peakMonths: [9, 11, 12] },
  defaults: { marketplaceFeePct: 13.25, paymentFeePct: 0, prepCost: 10, storageCostPerDay: 0 },
  riskFactors: ["Activation / iCloud / account lock", "Blacklisted IMEI", "Counterfeit or refurbished-as-new", "Hidden screen or board damage", "Stolen goods"],
  inspectionChecklist: ["Confirm device is signed out of all accounts", "Check IMEI/serial status with carrier tools", "Test screen, cameras, ports, buttons", "Check battery health", "Verify model number matches listing", "Meet in a safe public place"],
  researchSources: ["eBay completed/sold data (authorized)", "Manufacturer spec sheets", "Retail prices", "Trade-in quotes"],
  demandIndicators: ["New-generation release dates", "Sell-through rate", "Trade-in value trend"],
  onboardingQuestions: [
    { id: "brands", label: "Which manufacturers do you deal in?", type: "text" },
    { id: "repair", label: "Repair capabilities", type: "multiselect", options: ["screens", "batteries", "board-level", "none"] },
    { id: "locked_ok", label: "Will you buy carrier-locked devices?", type: "boolean" },
    { id: "auth", label: "Can you verify authenticity/serials?", type: "boolean" },
  ],
};

const homeTemplate: Template = {
  group: "Home",
  attributes: [
    { key: "brand", label: "Brand / maker", type: "text", valueDriver: true },
    { key: "style", label: "Style", type: "text", valueDriver: true },
    { key: "material", label: "Material", type: "text", valueDriver: true },
    { key: "dimensions", label: "Dimensions", type: "text" },
    { key: "age", label: "Approx. age", type: "text" },
  ],
  identifiers: ["model_number"],
  valuation: { method: "comps_condition", annualDepreciation: 0.08, typicalDaysToSell: 21 },
  defaults: { marketplaceFeePct: 0, paymentFeePct: 0, prepCost: 40, storageCostPerDay: 1 },
  riskFactors: ["Bulky transport costs", "Hidden damage / pests", "Reproduction sold as designer original", "Storage space consumption"],
  inspectionChecklist: ["Measure dimensions vs. your vehicle and doorways", "Check joints, frame, and upholstery", "Inspect for pests, odors, water damage", "Look for maker's marks or labels"],
  researchSources: ["Completed local sales", "Designer resale platforms", "Retail prices"],
  demandIndicators: ["Style trends", "Moving season", "Local saturation"],
  onboardingQuestions: [
    { id: "styles", label: "Styles you specialize in", type: "text" },
    { id: "restore", label: "Restoration capabilities", type: "multiselect", options: ["cleaning", "refinishing", "upholstery", "repair", "none"] },
    { id: "storage_sqft", label: "Available storage (sq ft)", type: "number" },
    { id: "vehicle", label: "Transport vehicle", type: "select", options: ["car", "SUV", "pickup", "van/box truck", "none"] },
  ],
};

const luxuryTemplate: Template = {
  group: "Luxury & Collectibles",
  attributes: [
    { key: "brand", label: "Brand", type: "text", valueDriver: true },
    { key: "model", label: "Model / reference", type: "text", valueDriver: true },
    { key: "serial", label: "Serial / date code", type: "text" },
    { key: "box_papers", label: "Box & papers", type: "boolean", valueDriver: true },
    { key: "provenance", label: "Provenance / receipts", type: "text" },
  ],
  identifiers: ["serial", "cert_number"],
  valuation: {
    method: "comps_scarcity",
    annualDepreciation: 0.02,
    typicalDaysToSell: 35,
    conditionMultipliers: { new: 1.2, like_new: 1.08, excellent: 1.0, good: 0.85, fair: 0.68, poor: 0.45, for_parts: 0.2 },
  },
  defaults: { marketplaceFeePct: 15, paymentFeePct: 3, prepCost: 25, storageCostPerDay: 0 },
  riskFactors: ["Counterfeit risk", "Missing provenance", "Stolen goods", "Price manipulation", "Condition grading disputes"],
  inspectionChecklist: ["Professional authentication before payment", "Compare serials against documentation", "Inspect hardware, stitching, engravings", "Request original receipt", "Use escrow or authenticated marketplace"],
  researchSources: ["Authenticated resale platforms", "Auction house results", "Brand retail pricing"],
  demandIndicators: ["Brand heat", "Retail price increases", "Waitlist dynamics"],
  onboardingQuestions: [
    { id: "brands", label: "Brands you specialize in", type: "text" },
    { id: "auth", label: "Authentication capabilities", type: "select", options: ["in-house expert", "third-party service", "none"] },
    { id: "docs", label: "Do you require box/papers?", type: "boolean" },
  ],
};

const equipmentTemplate: Template = {
  group: "Equipment",
  attributes: [
    { key: "make", label: "Make", type: "text", valueDriver: true },
    { key: "model", label: "Model", type: "text", valueDriver: true },
    { key: "year", label: "Year", type: "number", valueDriver: true },
    { key: "hours", label: "Operating hours", type: "number", unit: "hrs", valueDriver: true },
    { key: "serial", label: "Serial / PIN", type: "text" },
  ],
  identifiers: ["serial", "model_number"],
  valuation: { method: "comps_depreciation", annualDepreciation: 0.1, typicalDaysToSell: 45 },
  defaults: { marketplaceFeePct: 0, paymentFeePct: 0, prepCost: 300, storageCostPerDay: 4 },
  riskFactors: ["Heavy transport / freight", "Undisclosed hydraulic or engine wear", "Liens on financed equipment", "Stolen equipment"],
  inspectionChecklist: ["Verify serial/PIN with seller documents", "Check for liens (UCC search)", "Inspect hydraulics, undercarriage, engine", "Request maintenance logs", "Plan freight before purchase"],
  researchSources: ["Public auction results", "Dealer listings", "Government surplus results"],
  demandIndicators: ["Construction/ag season", "Interest rates", "Regional project activity"],
  onboardingQuestions: [
    { id: "makes", label: "Manufacturers you focus on", type: "text" },
    { id: "freight", label: "Freight access", type: "select", options: ["own trailer", "hire freight", "none"] },
    { id: "mechanic", label: "In-house mechanic?", type: "boolean" },
  ],
};

const apparelTemplate: Template = {
  group: "Apparel",
  attributes: [
    { key: "brand", label: "Brand", type: "text", valueDriver: true },
    { key: "size", label: "Size", type: "text", valueDriver: true },
    { key: "colorway", label: "Color / colorway", type: "text" },
    { key: "sku", label: "Style code / SKU", type: "text" },
    { key: "tags", label: "New with tags", type: "boolean" },
  ],
  identifiers: ["barcode", "model_number"],
  valuation: { method: "comps_condition", annualDepreciation: 0.1, typicalDaysToSell: 14 },
  defaults: { marketplaceFeePct: 20, paymentFeePct: 0, prepCost: 3, storageCostPerDay: 0 },
  riskFactors: ["Counterfeit risk", "Size-dependent demand", "Stains / odor not visible in photos"],
  inspectionChecklist: ["Check tags, stitching and labels", "Verify style code matches colorway", "Inspect for stains, pilling, odor"],
  researchSources: ["Sold listings on fashion resale platforms", "Brand retail prices"],
  demandIndicators: ["Season", "Trend velocity", "Size run availability"],
  onboardingQuestions: [
    { id: "brands", label: "Brands you source", type: "text" },
    { id: "sizes", label: "Sizes that sell best for you", type: "text" },
  ],
};

const generalTemplate: Template = {
  group: "General",
  attributes: [
    { key: "brand", label: "Brand", type: "text", valueDriver: true },
    { key: "model", label: "Model", type: "text", valueDriver: true },
  ],
  identifiers: ["barcode", "model_number"],
  valuation: { method: "comps_condition", annualDepreciation: 0.12, typicalDaysToSell: 20 },
  defaults: { marketplaceFeePct: 13.25, paymentFeePct: 0, prepCost: 10, storageCostPerDay: 0.25 },
  riskFactors: ["Thin comparable data", "Unknown condition"],
  inspectionChecklist: ["Test all functions", "Confirm completeness", "Verify model number"],
  researchSources: ["Completed sales", "Retail prices"],
  demandIndicators: ["Sell-through rate"],
  onboardingQuestions: [],
};

const bulkTemplate: Template = {
  group: "Wholesale & Liquidation",
  attributes: [
    { key: "unit_count", label: "Unit count", type: "number", valueDriver: true },
    { key: "manifest", label: "Manifest available", type: "boolean", valueDriver: true },
    { key: "lot_condition", label: "Lot condition", type: "select", options: ["new", "shelf pulls", "customer returns", "salvage", "mixed"], valueDriver: true },
    { key: "msrp_total", label: "Manifest MSRP total", type: "number" },
    { key: "pallets", label: "Pallets", type: "number" },
  ],
  identifiers: [],
  valuation: { method: "lot_breakdown", annualDepreciation: 0.15, typicalDaysToSell: 60 },
  defaults: { marketplaceFeePct: 13.25, paymentFeePct: 0, prepCost: 150, storageCostPerDay: 3 },
  riskFactors: ["Manifest inaccuracy", "High defect rate in returns", "Freight cost", "Slow sell-through on long tail", "Labor to list many SKUs"],
  inspectionChecklist: ["Request a manifest and verify sample units", "Ask for historical defect rates", "Price freight before bidding", "Check auction buyer's premium and taxes"],
  researchSources: ["Liquidation marketplace results", "Per-SKU completed sales"],
  demandIndicators: ["Category sell-through", "Retailer return seasons (post-holiday)"],
  onboardingQuestions: [
    { id: "warehouse", label: "Warehouse space (pallets)", type: "number" },
    { id: "labor", label: "Listing labor capacity (items/week)", type: "number" },
    { id: "resale_cert", label: "Do you have a resale certificate?", type: "boolean" },
  ],
};

function def(slug: string, name: string, icon: string, t: Template, overrides: Partial<Template> = {}): CategoryDefinition {
  return {
    slug,
    name,
    icon,
    enabled: true,
    ...t,
    ...overrides,
    valuation: { ...t.valuation, ...(overrides.valuation ?? {}) },
    defaults: { ...t.defaults, ...(overrides.defaults ?? {}) },
  };
}

export const BUILTIN_CATEGORIES: CategoryDefinition[] = [
  def("cars-trucks", "Cars & trucks", "car", vehicleTemplate),
  def("motorcycles", "Motorcycles", "bike", vehicleTemplate, { group: "Powersports", valuation: { ...vehicleTemplate.valuation, annualDepreciation: 0.1, peakMonths: [3, 4, 5, 6, 7] } }),
  def("rvs", "Recreational vehicles", "caravan", vehicleTemplate, { group: "Powersports", valuation: { ...vehicleTemplate.valuation, annualDepreciation: 0.09, typicalDaysToSell: 45, peakMonths: [3, 4, 5] }, defaults: { ...vehicleTemplate.defaults, storageCostPerDay: 10 } }),
  def("boats", "Boats & watercraft", "sailboat", vehicleTemplate, {
    group: "Marine",
    identifiers: ["hin"],
    valuation: { ...vehicleTemplate.valuation, annualDepreciation: 0.08, typicalDaysToSell: 50, peakMonths: [3, 4, 5, 6] },
    riskFactors: ["Hull/transom rot", "Engine hours", "Trailer title separate from hull", "Registration liens"],
    inspectionChecklist: ["Match HIN to registration", "Marine survey for larger vessels", "Compression test", "Inspect transom and stringers", "Verify trailer title"],
  }),
  def("bicycles", "Bicycles & e-bikes", "bike", generalTemplate, {
    group: "Bikes",
    attributes: [
      { key: "brand", label: "Brand", type: "text", valueDriver: true },
      { key: "model", label: "Model", type: "text", valueDriver: true },
      { key: "year", label: "Year", type: "number" },
      { key: "frame_size", label: "Frame size", type: "text", valueDriver: true },
      { key: "groupset", label: "Groupset", type: "text" },
      { key: "battery", label: "E-bike battery (Wh / health)", type: "text" },
      { key: "serial", label: "Frame serial", type: "text" },
    ],
    identifiers: ["serial"],
    valuation: { method: "comps_condition", annualDepreciation: 0.15, typicalDaysToSell: 18, peakMonths: [3, 4, 5, 6] },
    riskFactors: ["Stolen bikes (check registries)", "Frame cracks (carbon)", "E-bike battery degradation"],
    inspectionChecklist: ["Check frame serial against stolen-bike registries", "Inspect carbon for cracks", "Test e-bike battery range"],
  }),
  def("electronics", "Electronics", "cpu", electronicsTemplate),
  def("smartphones", "Smartphones", "smartphone", electronicsTemplate),
  def("computers", "Computers & laptops", "laptop", electronicsTemplate, {
    attributes: [
      { key: "brand", label: "Brand", type: "text", valueDriver: true },
      { key: "model", label: "Model", type: "text", valueDriver: true },
      { key: "cpu", label: "CPU", type: "text", valueDriver: true },
      { key: "ram", label: "RAM", type: "text", valueDriver: true },
      { key: "storage", label: "Storage", type: "text", valueDriver: true },
      { key: "gpu", label: "GPU", type: "text" },
      { key: "battery_cycles", label: "Battery cycles", type: "number" },
      { key: "serial", label: "Serial", type: "text" },
    ],
  }),
  def("gaming", "Gaming consoles", "gamepad", electronicsTemplate, { valuation: { ...electronicsTemplate.valuation, annualDepreciation: 0.2, peakMonths: [11, 12] } }),
  def("cameras", "Cameras & photography", "camera", electronicsTemplate, {
    attributes: [
      { key: "brand", label: "Brand", type: "text", valueDriver: true },
      { key: "model", label: "Model", type: "text", valueDriver: true },
      { key: "shutter_count", label: "Shutter count", type: "number", valueDriver: true },
      { key: "mount", label: "Lens mount", type: "text" },
      { key: "serial", label: "Serial", type: "text" },
    ],
    valuation: { ...electronicsTemplate.valuation, annualDepreciation: 0.15, typicalDaysToSell: 14 },
  }),
  def("furniture", "Furniture", "sofa", homeTemplate),
  def("appliances", "Home appliances", "refrigerator", homeTemplate, {
    valuation: { method: "comps_condition", annualDepreciation: 0.12, typicalDaysToSell: 14 },
    riskFactors: ["Non-functional components", "Delivery/installation costs", "Recalls"],
    inspectionChecklist: ["See it running", "Check model/serial plate", "Search recalls", "Measure for transport"],
  }),
  def("clothing", "Clothing", "shirt", apparelTemplate),
  def("sneakers", "Sneakers", "footprints", apparelTemplate, { valuation: { method: "comps_condition", annualDepreciation: 0.05, typicalDaysToSell: 10 }, defaults: { ...apparelTemplate.defaults, marketplaceFeePct: 12 } }),
  def("watches", "Watches", "watch", luxuryTemplate),
  def("jewelry", "Jewelry", "gem", luxuryTemplate, {
    attributes: [
      { key: "metal", label: "Metal / purity", type: "text", valueDriver: true },
      { key: "weight_g", label: "Weight", type: "number", unit: "g", valueDriver: true },
      { key: "stones", label: "Stones", type: "text", valueDriver: true },
      { key: "certificate", label: "Grading certificate", type: "text" },
      { key: "brand", label: "Maker / brand", type: "text" },
    ],
    inspectionChecklist: ["Verify hallmarks", "Independent appraisal / gemological certificate", "Check melt value as a price floor"],
  }),
  def("luxury", "Luxury goods", "crown", luxuryTemplate),
  def("collectibles", "Collectibles", "star", luxuryTemplate, { valuation: { ...luxuryTemplate.valuation, typicalDaysToSell: 25 } }),
  def("trading-cards", "Trading cards", "layers", luxuryTemplate, {
    attributes: [
      { key: "set", label: "Set / year", type: "text", valueDriver: true },
      { key: "card", label: "Card / player", type: "text", valueDriver: true },
      { key: "grade", label: "Grade (company + score)", type: "text", valueDriver: true },
      { key: "cert_number", label: "Cert number", type: "text" },
    ],
    identifiers: ["cert_number"],
    valuation: { ...luxuryTemplate.valuation, typicalDaysToSell: 12 },
    inspectionChecklist: ["Verify grading cert on the grader's site", "Inspect slab for tampering", "Compare centering/surface to grade"],
  }),
  def("antiques", "Antiques", "landmark", luxuryTemplate, { valuation: { ...luxuryTemplate.valuation, typicalDaysToSell: 60 } }),
  def("musical-instruments", "Musical instruments", "music", generalTemplate, {
    group: "Music",
    attributes: [
      { key: "brand", label: "Brand", type: "text", valueDriver: true },
      { key: "model", label: "Model", type: "text", valueDriver: true },
      { key: "year", label: "Year", type: "number" },
      { key: "serial", label: "Serial", type: "text" },
      { key: "case", label: "Case included", type: "boolean" },
    ],
    identifiers: ["serial"],
    valuation: { method: "comps_condition", annualDepreciation: 0.03, typicalDaysToSell: 21 },
    defaults: { marketplaceFeePct: 5, paymentFeePct: 2.9, prepCost: 40, storageCostPerDay: 0 },
    riskFactors: ["Counterfeit headstocks", "Neck/structural repairs", "Non-original parts"],
    inspectionChecklist: ["Check serial against maker's dating", "Inspect neck, frets, electronics", "Look for refinishing or replaced parts"],
  }),
  def("sporting", "Sporting equipment", "trophy", generalTemplate, { group: "Sports", valuation: { method: "comps_condition", annualDepreciation: 0.15, typicalDaysToSell: 20 } }),
  def("fitness", "Fitness equipment", "dumbbell", homeTemplate, { group: "Sports", valuation: { method: "comps_condition", annualDepreciation: 0.15, typicalDaysToSell: 18, peakMonths: [1, 2] } }),
  def("construction-equipment", "Construction equipment", "construction", equipmentTemplate),
  def("heavy-machinery", "Heavy machinery", "tractor", equipmentTemplate, { defaults: { ...equipmentTemplate.defaults, prepCost: 800, storageCostPerDay: 8 } }),
  def("power-tools", "Power tools", "wrench", generalTemplate, {
    group: "Tools",
    attributes: [
      { key: "brand", label: "Brand", type: "text", valueDriver: true },
      { key: "model", label: "Model", type: "text", valueDriver: true },
      { key: "voltage", label: "Battery platform", type: "text" },
      { key: "batteries", label: "Batteries included", type: "number" },
    ],
    valuation: { method: "comps_condition", annualDepreciation: 0.12, typicalDaysToSell: 12 },
    riskFactors: ["Stolen tools (often engraved)", "Worn batteries", "Bare tool sold as kit"],
    inspectionChecklist: ["Check for engraved/ground-off markings", "Test under load", "Count and test batteries"],
  }),
  def("agricultural-equipment", "Agricultural equipment", "tractor", equipmentTemplate, { valuation: { ...equipmentTemplate.valuation, peakMonths: [2, 3, 4] } }),
  def("commercial-equipment", "Commercial equipment", "store", equipmentTemplate, { valuation: { ...equipmentTemplate.valuation, annualDepreciation: 0.14 } }),
  def("office-equipment", "Office equipment", "printer", homeTemplate, { valuation: { method: "comps_condition", annualDepreciation: 0.18, typicalDaysToSell: 25 } }),
  def("auto-parts", "Automotive parts", "cog", generalTemplate, {
    group: "Parts",
    attributes: [
      { key: "part_number", label: "OEM part number", type: "text", valueDriver: true },
      { key: "fitment", label: "Fitment (year/make/model)", type: "text", valueDriver: true },
      { key: "brand", label: "Brand", type: "text" },
    ],
    identifiers: ["model_number"],
    valuation: { method: "comps_condition", annualDepreciation: 0.05, typicalDaysToSell: 30 },
  }),
  def("home-improvement", "Home improvement", "hammer", generalTemplate, { group: "Home" }),
  def("liquidation", "Liquidation inventory", "package", bulkTemplate),
  def("wholesale", "Wholesale merchandise", "boxes", bulkTemplate, { attributes: [...bulkTemplate.attributes, { key: "moq", label: "Minimum order qty", type: "number" }] }),
  def("general", "General secondhand goods", "tag", generalTemplate),
];

/**
 * Merchandise FlipRadar will not analyze. Checked against titles/descriptions
 * at analysis time; matches are blocked with an explanation.
 */
export const PROHIBITED_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(firearm|handgun|pistol|rifle|shotgun|ammo|ammunition|suppressor|silencer|ghost gun|80% lower)\b/i, reason: "Firearms, ammunition and accessories are regulated and not supported." },
  { pattern: /\b(cocaine|heroin|meth|fentanyl|oxycodone|xanax|adderall|kratom)\b/i, reason: "Controlled substances and prescription drugs are not supported." },
  { pattern: /\b(prescription|rx only)\b/i, reason: "Prescription items cannot be resold." },
  { pattern: /\b(ivory|rhino horn|tortoiseshell|pangolin)\b/i, reason: "Wildlife products restricted under endangered-species law." },
  { pattern: /\b(counterfeit|replica|super ?fake|1:1 copy|inspired by .* logo)\b/i, reason: "Counterfeit or replica goods are not supported." },
  { pattern: /\b(recalled|recall notice)\b.*\b(car seat|crib|infant)\b/i, reason: "Recalled children's products cannot be resold." },
  { pattern: /\b(stolen|no questions asked|hot item)\b/i, reason: "Listing language suggests possibly stolen goods." },
];

export function checkProhibited(text: string): { blocked: boolean; reasons: string[] } {
  const reasons = PROHIBITED_PATTERNS.filter((p) => p.pattern.test(text)).map((p) => p.reason);
  return { blocked: reasons.length > 0, reasons };
}

export class CategoryRegistry {
  private map = new Map<string, CategoryDefinition>();
  constructor(defs: CategoryDefinition[] = BUILTIN_CATEGORIES) {
    defs.forEach((d) => this.map.set(d.slug, d));
  }
  /** Admin/DB overrides merge on top of built-ins. */
  merge(overrides: CategoryDefinition[]) {
    overrides.forEach((d) => this.map.set(d.slug, { ...(this.map.get(d.slug) ?? {}), ...d }));
    return this;
  }
  get(slug: string): CategoryDefinition {
    return this.map.get(slug) ?? this.map.get("general")!;
  }
  has(slug: string) {
    return this.map.has(slug);
  }
  list({ includeDisabled = false } = {}): CategoryDefinition[] {
    return [...this.map.values()].filter((c) => includeDisabled || c.enabled);
  }
  groups(): Record<string, CategoryDefinition[]> {
    return this.list().reduce<Record<string, CategoryDefinition[]>>((acc, c) => {
      (acc[c.group] ??= []).push(c);
      return acc;
    }, {});
  }
  conditionMultiplier(slug: string, condition: Condition | undefined): number {
    if (!condition) return 1;
    const c = this.get(slug);
    return c.valuation.conditionMultipliers?.[condition] ?? DEFAULT_CONDITION_MULTIPLIERS[condition];
  }
}

export const categories = new CategoryRegistry();
