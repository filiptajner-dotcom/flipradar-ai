/**
 * VIN validation (ISO 3779 check digit, North America) + decoding via the
 * official NHTSA vPIC API (free, public, no key): https://vpic.nhtsa.dot.gov/api/
 */
const TRANSLIT: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

export function validateVin(raw: string): { valid: boolean; vin: string; reason?: string } {
  const vin = raw.trim().toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return { valid: false, vin, reason: "A VIN has 17 characters and never contains I, O or Q." };
  const sum = vin.split("").reduce((s, ch, i) => s + (/\d/.test(ch) ? Number(ch) : TRANSLIT[ch]) * WEIGHTS[i], 0);
  const check = sum % 11 === 10 ? "X" : String(sum % 11);
  if (vin[8] !== check) return { valid: false, vin, reason: `Check digit mismatch (expected ${check}). Non-North-American VINs may not use a check digit.` };
  return { valid: true, vin };
}

export interface VinDecode {
  vin: string;
  make?: string;
  model?: string;
  year?: number;
  trim?: string;
  bodyClass?: string;
  driveType?: string;
  engine?: string;
  fuelType?: string;
  transmission?: string;
  plantCountry?: string;
  errors: string[];
  source: "NHTSA vPIC";
}

export async function decodeVin(raw: string, signal?: AbortSignal): Promise<VinDecode> {
  const v = validateVin(raw);
  if (!/^[A-HJ-NPR-Z0-9]{11,17}$/.test(v.vin)) throw new Error(v.reason ?? "Invalid VIN");
  const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(v.vin)}?format=json`, { signal, next: { revalidate: 86_400 } } as RequestInit);
  if (!res.ok) throw new Error(`NHTSA vPIC error ${res.status}`);
  const j = (await res.json()) as { Results: Record<string, string>[] };
  const r = j.Results?.[0] ?? {};
  const s = (k: string) => (r[k] && r[k] !== "Not Applicable" ? r[k] : undefined);
  const errors = [s("ErrorText")].filter((e): e is string => !!e && !e.startsWith("0 -"));
  if (!v.valid && v.reason) errors.unshift(v.reason);
  return {
    vin: v.vin,
    make: s("Make"),
    model: s("Model"),
    year: s("ModelYear") ? Number(s("ModelYear")) : undefined,
    trim: s("Trim"),
    bodyClass: s("BodyClass"),
    driveType: s("DriveType"),
    engine: [s("DisplacementL") && `${Number(s("DisplacementL")).toFixed(1)}L`, s("EngineCylinders") && `${s("EngineCylinders")}-cyl`].filter(Boolean).join(" ") || undefined,
    fuelType: s("FuelTypePrimary"),
    transmission: s("TransmissionStyle"),
    plantCountry: s("PlantCountry"),
    errors,
    source: "NHTSA vPIC",
  };
}
