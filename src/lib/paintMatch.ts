import {
  ANY_PAINT_BRAND,
  SHERWIN,
  isSherwinColor,
  LOWES_MATCHES,
  LOWES_WITH_FALLBACK,
  inPaintPool,
  isVerifiedPaint,
  brandDisplayName,
  VERIFIED_PAINT_COLORS,
  isLowesMatchColor,
  purchaseLabel,
  type BrandOption,
  type PaintColor,
} from "./paint.ts";
import {
  deltaE2000,
  hexToLab,
  type Lab,
} from "./paintMixSimulator.ts";

export type ResolvedPaintLightnessMode =
  | "independent"
  | "lighter"
  | "darker";

export type PaintMatch = {
  paintColor: PaintColor;
  distance: number;
};

export type PaintLab = {
  paintColor: PaintColor;
  lab: Lab;
};

type PaintSourceNamedColor = {
  name?: string;
  paintSourceHex?: string;
  paintSourceName?: string;
};

type PaintSourceColor = PaintSourceNamedColor & {
  hex: string;
};

export const DEFAULT_PAINT_MATCH_BRAND: BrandOption = SHERWIN;
export const LAB_LIGHTNESS_INDEX = 0;
/** @deprecated Match quality is now evaluated directly from Delta E. */
export const LOWES_FALLBACK_MAX_MATCH_PERCENT = 97;
export const LOWES_FALLBACK_MIN_DELTA_E = 3;
export const LOWES_FALLBACK_MATCH_COUNT = 1;

const LIGHTNESS_DIRECTION_TOLERANCE = 0.25;
// CIEDE2000's lightness divisor S_L is <= 1 + 0.015 * |mean L* - 50|
// for k_L = 1. A conservative upper bound for sRGB colors is 2.
const MAX_LIGHTNESS_DIVISOR = 2;
const MATCH_LIST_START_INDEX = 0;
const EQUAL_DISTANCE = 0;
const SORT_BEFORE = -1;
const SORT_AFTER = 1;
const PAINT_MATCH_PERCENT_MIN = 0;
const PAINT_MATCH_PERCENT_MAX = 100;
const PAINT_MATCH_DE_FALLOFF = 1;
const INDEPENDENT_LIGHTNESS_MODE: ResolvedPaintLightnessMode = "independent";
const EXACT_MATCH_MAX_DELTA_E = 0.1;
const VERY_CLOSE_MATCH_MAX_DELTA_E = 2;
const CLOSE_MATCH_MAX_DELTA_E = 4;
const NOTICEABLE_MATCH_MAX_DELTA_E = 8;
const PAINT_MATCH_DISPLAY_SCALE = 10;

export type PaintMatchQuality =
  | "Exact"
  | "Very close"
  | "Close"
  | "Noticeable difference"
  | "Poor match";

export type PaintMatchAssessment = {
  label: PaintMatchQuality;
};

export type PaintMatchSelection = {
  primaryMatch?: PaintMatch;
  backupMatch?: PaintMatch;
  lowesMatchIsPoor: boolean;
  hasBetterAlternative: boolean;
};

export type GroundedPaintMatches = PaintMatchSelection & {
  matches: PaintMatch[];
};

// Studio similarity score derived from CIEDE2000. Rank paints and flag
// samples using the original distance, never the rounded display score.
function paintMatchScore(deltaE: number): number {
  return Math.max(PAINT_MATCH_PERCENT_MIN, Math.min(
    PAINT_MATCH_PERCENT_MAX,
    PAINT_MATCH_PERCENT_MAX - deltaE * PAINT_MATCH_DE_FALLOFF,
  ));
}

// Keep the whole-number score for previously saved palette data.
export function paintMatchPercent(deltaE: number): number {
  return Math.round(paintMatchScore(deltaE));
}

export function formatPaintMatchPercent(deltaE: number): string {
  const scale = PAINT_MATCH_DISPLAY_SCALE;
  const rounded = Math.round(paintMatchScore(deltaE) * scale) / scale;
  // Rounding a very close color up to 100 would imply identical RGB.
  const ceiling = PAINT_MATCH_PERCENT_MAX - (deltaE > 0 ? 1 / scale : 0);
  return Math.min(rounded, ceiling) + "% match";
}

export function assessPaintMatch(deltaE: number): PaintMatchAssessment {
  if (deltaE <= EXACT_MATCH_MAX_DELTA_E) return { label: "Exact" };
  if (deltaE <= VERY_CLOSE_MATCH_MAX_DELTA_E) return { label: "Very close" };
  if (deltaE <= CLOSE_MATCH_MAX_DELTA_E) return { label: "Close" };
  if (deltaE <= NOTICEABLE_MATCH_MAX_DELTA_E) {
    return { label: "Noticeable difference" };
  }
  return { label: "Poor match" };
}

/** User-facing labels make broad pools and Lowe's translation unambiguous. */
export function paintPoolLabel(brand: BrandOption): string {
  if (brand === ANY_PAINT_BRAND) return "All colors";
  if (brand === VERIFIED_PAINT_COLORS) return "All verified colors";
  if (brand === LOWES_MATCHES) return "Lowe's colors only";
  if (brand === LOWES_WITH_FALLBACK) {
    return "Lowe's first + other-brand fallback";
  }
  return brandDisplayName(brand);
}

export function paintSourceNameOf(
  color: PaintSourceNamedColor,
): string | undefined {
  return color.paintSourceHex !== undefined
    ? color.paintSourceName
    : color.name;
}

export function paintSourceHexOf(color: PaintSourceColor): string {
  return color.paintSourceHex ?? color.hex;
}

export function getGroundablePaintColors(
  allPaintColors: PaintColor[],
  brand: BrandOption = DEFAULT_PAINT_MATCH_BRAND,
  verified = false,
): PaintColor[] {
  return allPaintColors.filter((color) =>
    inPaintPool(color, brand) && (!verified || isVerifiedPaint(color))
  );
}

// Use the same stable ordering for HEX searches, paint lists and recipes.
// Exact ties respect a previous selection, then native SW colors, then
// other Lowe's codes. Explicit Lowe's searches keep their original order.
export function preparePaintLabs(colors: PaintColor[], brand: string): PaintLab[] {
  const sherwin: PaintLab[] = [];
  const preferSherwin = brand !== LOWES_MATCHES && brand !== LOWES_WITH_FALLBACK;
  const direct: PaintLab[] = [];
  const verified: PaintLab[] = [];
  const remaining: PaintLab[] = [];
  for (const paintColor of colors) {
    if (!inPaintPool(paintColor, brand)) continue;
    const group = preferSherwin && isSherwinColor(paintColor) ? sherwin : isLowesMatchColor(paintColor)
      ? direct
      : isVerifiedPaint(paintColor) ? verified : remaining;
    group.push({ paintColor, lab: hexToLab(paintColor.hex) });
  }
  return sherwin.concat(direct, verified, remaining);
}

export function getLowesFallbackPaintColors(
  allPaintColors: PaintColor[],
  verified = true,
): PaintColor[] {
  return getGroundablePaintColors(
    allPaintColors,
    ANY_PAINT_BRAND,
    verified,
  ).filter((color) => !isLowesMatchColor(color));
}

export function selectPaintMatchResults(
  matches: PaintMatch[],
  fallbackMatches: PaintMatch[],
  brand: BrandOption,
): PaintMatchSelection {
  const primaryMatch = matches[MATCH_LIST_START_INDEX];
  const lowesMatchIsPoor = Boolean(
    primaryMatch &&
      brand === LOWES_WITH_FALLBACK &&
      primaryMatch.distance >= LOWES_FALLBACK_MIN_DELTA_E,
  );
  const primaryLabel = primaryMatch
    ? purchaseLabel(primaryMatch.paintColor)
    : undefined;
  const samePoolBackup = primaryLabel
    ? matches.find(
        (match) => purchaseLabel(match.paintColor) !== primaryLabel,
      )
    : undefined;

  const alternative = fallbackMatches[MATCH_LIST_START_INDEX];
  const preferAlternative = Boolean(
    lowesMatchIsPoor && alternative && alternative.distance < primaryMatch.distance,
  );
  return {
    primaryMatch,
    backupMatch: preferAlternative ? alternative : samePoolBackup,
    lowesMatchIsPoor,
    hasBetterAlternative: preferAlternative,
  };
}

// Saved palettes used "Sherwin-Williams" for both SW and HGSW. The
// manufacturer code remains definitive when two paints have identical RGB.
function matchesPreferredLabel(color: PaintColor, label: string): boolean {
  return purchaseLabel(color) === label ||
    (!!color.code && label.split(" — ")[1] === color.code);
}

export function findClosestPaintMatches(
  hex: string,
  paintLabs: PaintLab[],
  matchCount: number,
  lightnessMode: ResolvedPaintLightnessMode = INDEPENDENT_LIGHTNESS_MODE,
  preferredPurchaseLabel?: string,
): PaintMatch[] {
  const targetLab = hexToLab(hex);
  if (!paintLabs.length || matchCount === 0) return [];
  const targetLightness = targetLab[LAB_LIGHTNESS_INDEX];
  const minLightness = lightnessMode === "lighter"
    ? targetLightness - LIGHTNESS_DIRECTION_TOLERANCE
    : -Infinity;
  const maxLightness = lightnessMode === "darker"
    ? targetLightness + LIGHTNESS_DIRECTION_TOLERANCE
    : Infinity;
  const preferredLabel = preferredPurchaseLabel?.trim();
  const compare = (first: PaintMatch, second: PaintMatch) => {
    const difference = first.distance - second.distance;
    if (difference !== EQUAL_DISTANCE || !preferredLabel) return difference;
    const firstIsPreferred = matchesPreferredLabel(first.paintColor, preferredLabel);
    const secondIsPreferred = matchesPreferredLabel(second.paintColor, preferredLabel);
    if (firstIsPreferred === secondIsPreferred) return EQUAL_DISTANCE;
    return firstIsPreferred ? SORT_BEFORE : SORT_AFTER;
  };

  // Keep the best K after every K new contenders. Stable sort preserves the
  // original order across batches. Full-catalog searches sort only once.
  const limit = matchCount >= 1 ? Math.trunc(matchCount) : paintLabs.length;
  const matches: PaintMatch[] = [];
  let cutoff = Infinity;
  for (const { paintColor, lab } of paintLabs) {
    const lightness = lab[LAB_LIGHTNESS_INDEX];
    if (lightness < minLightness || lightness > maxLightness) continue;

    // The chroma and hue terms together contribute a nonnegative amount
    // to squared ΔE. Lightness alone can rule out a candidate, never a tie.
    if (
      Math.abs(lightness - targetLightness) > MAX_LIGHTNESS_DIVISOR * cutoff &&
      lightness >= 0 && lightness <= 100
    ) continue;
    const distance = deltaE2000(targetLab, lab);
    if (distance > cutoff) continue;
    matches.push({ paintColor, distance });
    if (matches.length === 2 * limit) {
      matches.sort(compare);
      matches.length = limit;
      cutoff = matches[limit - 1].distance;
    }
  }

  if (!matches.length && lightnessMode !== INDEPENDENT_LIGHTNESS_MODE) {
    return findClosestPaintMatches(
      hex,
      paintLabs,
      matchCount,
      INDEPENDENT_LIGHTNESS_MODE,
      preferredLabel,
    );
  }
  matches.sort(compare);
  return matchCount >= matches.length
    ? matches
    : matches.slice(MATCH_LIST_START_INDEX, matchCount);
}

export function findClosestLowesFallbackMatches(
  hex: string,
  paintLabs: PaintLab[],
  matchCount: number,
  preferredPurchaseLabel?: string,
): PaintMatch[] {
  return findClosestPaintMatches(
    hex,
    paintLabs,
    matchCount,
    INDEPENDENT_LIGHTNESS_MODE,
    preferredPurchaseLabel,
  );
}

export function findGroundedPaintMatches(
  color: PaintSourceColor,
  paintLabs: PaintLab[],
  fallbackPaintLabs: PaintLab[],
  brand: BrandOption,
  matchCount: number,
  lightnessMode: ResolvedPaintLightnessMode = INDEPENDENT_LIGHTNESS_MODE,
): GroundedPaintMatches {
  const sourceHex = paintSourceHexOf(color);
  const sourceName = paintSourceNameOf(color);
  const matches = findClosestPaintMatches(
    sourceHex,
    paintLabs,
    matchCount,
    lightnessMode,
    sourceName,
  );
  const initialSelection = selectPaintMatchResults(matches, [], brand);
  const fallbackMatches =
    initialSelection.lowesMatchIsPoor &&
    fallbackPaintLabs.length > MATCH_LIST_START_INDEX
      ? findClosestLowesFallbackMatches(
          sourceHex,
          fallbackPaintLabs,
          LOWES_FALLBACK_MATCH_COUNT,
          sourceName,
        )
      : [];

  return {
    matches,
    ...selectPaintMatchResults(matches, fallbackMatches, brand),
  };
}
