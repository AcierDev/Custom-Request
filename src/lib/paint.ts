import { VALSPAR_LISTED, VALSPAR_RETIRED, HGTV_LISTED, HGTV_RETIRED } from "./lowesAvailability.ts";
import { isLowesSherwinCode, LOWES_NAME_BY_CODE, VERIFY_CHIP_CODES } from "./lowesPaintCodes.ts";

// Shared paint-color schema + brand/retailer mapping.
//
// A catalog code identifies a manufacturer's color, not local stock or a
// guarantee that a particular base or finish can be tinted at a given store.

// Shared by every browser viewer and by full-catalog ranking tests.
export const PAINT_CATALOGS = [
  "behr", "sherwin", "valspar", "ppg", "benjamin_moore", "hgtv_home", "dunn_edwards", "glidden",
] as const;

export type Brand =
  | "Behr"
  | "Sherwin-Williams"
  | "Valspar"
  | "PPG"
  | "Dunn-Edwards"
  | "Glidden"
  | "Benjamin Moore"
  | "HGTV Home by Sherwin-Williams";

export interface PaintColor {
  name: string;
  hex: string;
  brand: Brand | string;
  /** Manufacturer color code, e.g. "SW 6258" — give this at the counter. */
  code?: string;
  /** Where this brand is actually sold. */
  retailer?: string;
  /** A retired identifier that the manufacturer maps to this current one. */
  previousCode?: string;
  previousName?: string;
  /** false = reference only, never recommended as a purchase. */
  available?: boolean;
  /** Off the current wall, but still sold by the manufacturer. */
  archived?: boolean;
  /** Light Reflectance Value (0–100), if the source provides it. */
  lrv?: number;
  /** Official manufacturer collection names, when provided by the source. */
  collections?: string[];
  /** Transient: ΔE distance from a queried color. Not persisted. */
  distance?: number;
}

export const HGTV_HOME = "HGTV Home by Sherwin-Williams";
export const SHERWIN = "Sherwin-Williams";
export const LOWES_RETAILER = "Lowe's";
export const SHERWIN_HISTORIC_INTERIOR_COLLECTION =
  "Historic Interior Color Wall";

// Retailer defaults. A row's explicit retailer takes precedence.
export const BRAND_RETAILER: Record<Brand, string> = {
  "Sherwin-Williams": "Sherwin-Williams",
  Behr: "The Home Depot",
  PPG: "The Home Depot",
  "Dunn-Edwards": "Dunn-Edwards",
  Glidden: "The Home Depot",
  Valspar: LOWES_RETAILER,
  "HGTV Home by Sherwin-Williams": LOWES_RETAILER,
  "Benjamin Moore": "Benjamin Moore",
};

export const ANY_PAINT_BRAND = "Any";
export const VERIFIED_PAINT_COLORS = "Verified colors";
export const LOWES_MATCHES = "Lowe's matches";
export const LOWES_WITH_FALLBACK = "Lowe's + fallback";

// Options for the brand selector used by the palette grounding flow.
// "Any" disables brand filtering. Lowe’s includes all three groups
// selectable by code in its online paint configurator.
export const BRAND_OPTIONS = [
  SHERWIN,
  VERIFIED_PAINT_COLORS,
  ANY_PAINT_BRAND,
  LOWES_WITH_FALLBACK,
  LOWES_MATCHES,
  HGTV_HOME,
  "Valspar",
  "Benjamin Moore",
  "Behr",
  "PPG",
  "Dunn-Edwards",
  "Glidden",
] as const;
export type BrandOption = (typeof BRAND_OPTIONS)[number];

export const PAINT_SEARCH_BRANDS = BRAND_OPTIONS.filter(
  (brand) => brand !== LOWES_WITH_FALLBACK,
);

// Only orderable manufacturer codes qualify. Reference swatches stay searchable.
export const VERIFIED_BRANDS: ReadonlySet<string> = new Set([
  "Sherwin-Williams",
  "Valspar",
  "Benjamin Moore",
  "Behr",
  "PPG",
  "Dunn-Edwards",
  "Glidden",
  "HGTV Home by Sherwin-Williams",
]);

// The same two shop paints adjust mixes regardless of the base paint filter.
// Always use the actual catalog entries (including the published color), and
// never substitute unrelated dark colors or a synthetic white.
export const MIX_BLACK_PAINT_CODE = "8006-8G";
export const MIX_WHITE_PAINT_CODE = "7006-24";

export function configuredPaintMixAnchors(catalog: PaintColor[]): PaintColor[] {
  return [MIX_BLACK_PAINT_CODE, MIX_WHITE_PAINT_CODE].flatMap((code) => {
    const paint = catalog.find((c) => c.code === code && c.brand === "Valspar" && isLowesMatchColor(c));
    return paint ? [paint] : [];
  });
}

type RetailPaint = Pick<PaintColor, "brand" | "retailer" | "code" | "available" | "archived">;

/** Native color identity only. The product, base and local stock need a separate check. */
export function isSherwinColor(paint: RetailPaint): boolean {
  return paint.available !== false && paint.brand === SHERWIN && /^SW\s*\d{4}$/i.test(paint.code?.trim() ?? "");
}

/** Text to paste into the SW color box or the PRO+ custom-color field. */
export function sherwinReference(paint: PaintColor): string {
  if (isSherwinColor(paint)) return "SW " + paint.code!.trim().slice(-4);
  return [brandDisplayName(paint.brand), paint.code, paint.name].filter(Boolean).join(" ");
}

// The US product picker accepted these color + line combinations for a
// one-gallon satin can on Dec 29, 2026. This says nothing about store stock.
const SHERWIN_PRODUCTS = {
  "All Surface Enamel Latex": "all-surface-enamel-latex",
  "Duration Home": "duration-home-interior-acrylic-latex",
  "SuperPaint Interior": "superpaint-interior-acrylic-latex",
} as const;
const SATIN_LINES: Readonly<Record<string, keyof typeof SHERWIN_PRODUCTS>> = {
  "SW 0008": "SuperPaint Interior",
  "SW 2839": "SuperPaint Interior",
  "SW 2924": "All Surface Enamel Latex",
  "SW 2927": "All Surface Enamel Latex",
  "SW 6048": "SuperPaint Interior",
  "SW 6636": "Duration Home",
  "SW 7105": "SuperPaint Interior",
  "SW 7722": "SuperPaint Interior",
  "SW 9011": "SuperPaint Interior",
};

export function sherwinSatinLine(paint: PaintColor) {
  return isSherwinColor(paint) ? SATIN_LINES[sherwinReference(paint)] : undefined;
}

// Product pages can reset sheen and size. Never claim a link adds a specific can.
export function sherwinProductUrl(paint: PaintColor, satinGallon: boolean) {
  const base = "https://www.sherwin-williams.com/homeowners/products/";
  if (!isSherwinColor(paint)) return base + SHERWIN_PRODUCTS["SuperPaint Interior"];
  const code = sherwinReference(paint).replace(" ", "");
  const line = satinGallon && sherwinSatinLine(paint);
  return line ? base + SHERWIN_PRODUCTS[line] + "?colorPartNumber=" + code + "&colorType=PALETTE"
    : base + "interior-paint-coatings/interior-paint?selectedColorNumber=" + code;
}

function listedSherwin(c: RetailPaint) {
  return c.brand === "Sherwin-Williams" && !!c.code && c.available !== false &&
    !c.archived && isLowesSherwinCode(c.code);
}

/** Keep the native seller independent from availability at other retailers. */
export function retailerFor(c: RetailPaint): string {
  if (isSherwinColor(c)) return SHERWIN;
  if (c.retailer) return c.retailer;
  return BRAND_RETAILER[c.brand as Brand] ?? "";
}

function nativeCode(code: string) {
  return code.toUpperCase().replace(/\s+/g, "").replace("_", "-").replace(/^HGSW-/, "HGSW");
}

export function isRetiredPaint(paint: { brand: string; code?: string; available?: boolean }): boolean {
  if (paint.available === false) return true;
  if (!paint.code) return false;
  if (paint.brand === "Valspar") return VALSPAR_RETIRED.has(nativeCode(paint.code));
  return paint.brand === HGTV_HOME && HGTV_RETIRED.has(nativeCode(paint.code));
}

export function isVerifiedPaint(color: PaintColor): boolean {
  return !isRetiredPaint(color) && !!color.code?.trim() && VERIFIED_BRANDS.has(color.brand);
}

/** A desk may match a physical sample even when its code isn't listed.
 * Preserve that distinction instead of assuming all SW numbers are offered. */
export function isLowesMatchColor(color: RetailPaint): boolean {
  if (color.available === false || !color.code) return false;
  if (listedSherwin(color)) return true;
  if (retailerFor(color) !== LOWES_RETAILER) return false;
  if (color.brand === "Valspar") return VALSPAR_LISTED.has(nativeCode(color.code));
  return color.brand === HGTV_HOME && HGTV_LISTED.has(nativeCode(color.code));
}

/** Exact search text. The configurator rejects spaces in SW numbers. */
export function lowesLookupCode(paint: RetailPaint): string | undefined {
  return isLowesMatchColor(paint) ? paint.code?.replace(/\s+/g, "").toUpperCase() : undefined;
}

export function lowesAlternateName(paint: RetailPaint): string | undefined {
  const code = lowesLookupCode(paint);
  return code ? LOWES_NAME_BY_CODE[code] : undefined;
}

export function verifyLowesChip(paint: RetailPaint) {
  const code = lowesLookupCode(paint);
  return !!code && (VERIFY_CHIP_CODES.has(code) || !!LOWES_NAME_BY_CODE[code]);
}

export function inPaintPool(color: PaintColor, brand: string): boolean {
  if (isRetiredPaint(color)) return false;
  if (brand === SHERWIN) return isSherwinColor(color);
  if (brand === LOWES_MATCHES || brand === LOWES_WITH_FALLBACK) return isLowesMatchColor(color);
  if (brand === VERIFIED_PAINT_COLORS) return isVerifiedPaint(color);
  return brand === ANY_PAINT_BRAND || color.brand === brand;
}

const BRAND_DISPLAY_OVERRIDES: Record<string, string> = {
  [HGTV_HOME]: "HGTV Home",
};

/** How a brand should read to the user (see BRAND_DISPLAY_OVERRIDES). */
export function brandDisplayName(brand: string): string {
  return BRAND_DISPLAY_OVERRIDES[brand] ?? brand;
}

/**
 * What to tell / search for at the counter. Always leads with the
 * brand (so the line is unambiguous even when the code alone doesn't
 * imply it, e.g. Valspar "5001-1A"), then the manufacturer code when
 * we have it, then the readable name — separated by " — " so the
 * swatch can stack the brand/code above the name.
 */
export function purchaseLabel(c: PaintColor): string {
  const suffix = isRetiredPaint(c) ? " (reference only)"
    : c.archived ? " (archive)"
    : c.brand === "Valspar" && !isLowesMatchColor(c) ? " (dealer)" : "";
  const brand = brandDisplayName(c.brand) + suffix;
  return c.code
    ? `${brand} — ${c.code} — ${c.name}`
    : `${brand} — ${c.name}`;
}
