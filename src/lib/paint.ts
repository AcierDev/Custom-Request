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
// "Any" disables brand filtering; "Lowe's matches" restricts to the
// Lowe's paint wall. Ordered code-bearing brands first (those ground to
// a real, purchasable color number).
export const BRAND_OPTIONS = [
  ANY_PAINT_BRAND,
  VERIFIED_PAINT_COLORS,
  LOWES_WITH_FALLBACK,
  LOWES_MATCHES,
  HGTV_HOME,
  "Valspar",
  "Sherwin-Williams",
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

// Physical black/white paints used by the studio's mix recipes. Catalog
// pool extremes previously changed with the selected matching filter and
// did not represent the paints actually being mixed.
export const MIX_BLACK_PAINT_BRAND = "Sherwin-Williams";
export const MIX_BLACK_PAINT_CODE = "SW 6258";
export const UNTINTED_WHITE_PAINT: PaintColor = Object.freeze({
  name: "Plain Untinted White",
  hex: "#FFFFFF",
  brand: "Untinted base",
  available: true,
});
const FALLBACK_DARK_ANCHOR_INDEX = 0;

export function configuredPaintMixAnchors(
  allPaintColors: PaintColor[],
  fallbackAnchors: PaintColor[],
  pool?: BrandOption,
): PaintColor[] {
  const lowes = pool === LOWES_MATCHES || pool === LOWES_WITH_FALLBACK || pool === HGTV_HOME;
  const tricornBlack = allPaintColors.find(
    (color) =>
      color.available !== false &&
      (lowes
        ? isLowesMatchColor(color) && color.code === "HGSW6258"
        : color.brand === MIX_BLACK_PAINT_BRAND && color.code === MIX_BLACK_PAINT_CODE),
  );
  const darkAnchor =
    tricornBlack ?? fallbackAnchors[FALLBACK_DARK_ANCHOR_INDEX];

  return darkAnchor
    ? [darkAnchor, UNTINTED_WHITE_PAINT]
    : [UNTINTED_WHITE_PAINT];
}

/** Resolve a color's retailer, falling back to the brand map. */
export function retailerFor(c: Pick<PaintColor, "brand" | "retailer">): string {
  if (c.retailer) return c.retailer;
  return BRAND_RETAILER[c.brand as Brand] ?? "";
}

export function isVerifiedPaint(color: PaintColor): boolean {
  return color.available !== false && !!color.code?.trim() && VERIFIED_BRANDS.has(color.brand);
}

/** Only active codes from the two Lowe's catalogs. A match by physical
 * sample is a separate service, not evidence that a code is on the wall. */
export function isLowesMatchColor(
  color: Pick<PaintColor, "brand" | "retailer" | "code" | "available">
): boolean {
  return color.available !== false && !!color.code?.trim() &&
    (color.brand === "Valspar" || color.brand === HGTV_HOME) &&
    retailerFor(color) === LOWES_RETAILER;
}

export function inPaintPool(color: PaintColor, brand: string): boolean {
  if (color.available === false) return false;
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
  const suffix = c.available === false ? " (reference only)"
    : c.archived ? " (archive)"
    : c.brand === "Valspar" && !isLowesMatchColor(c) ? " (dealer)" : "";
  const brand = brandDisplayName(c.brand) + suffix;
  return c.code
    ? `${brand} — ${c.code} — ${c.name}`
    : `${brand} — ${c.name}`;
}
