import {
  ANY_PAINT_BRAND, BRAND_RETAILER, HGTV_HOME, SHERWIN, inPaintPool,
  brandDisplayName, isLowesMatchColor, isRetiredPaint, isSherwinColor, isVerifiedPaint, lowesAlternateName, LOWES_MATCHES,
  type PaintColor,
} from "./paint.ts";
import { findClosestPaintMatches, preparePaintLabs } from "./paintMatch.ts";

export const MAX_PAINT_RESULTS = 48;

export const normalizePaintCode = (code: string) =>
  code.toUpperCase().replace(/\s+/g, "").replace(/^(HGSW|SW|PPG|COL)-/, "$1")
    // Lowe's cart separates the parts of Valspar numbers with an underscore.
    .replace(/^(\d{4})_(?=\d)/, "$1-")
    // Glidden publishes both COL and PPG identifiers for the same formula.
    .replace(/^COL(?=\d)/, "PPG");

export function paintSearchLabel(color: PaintColor): string {
  const display = [brandDisplayName(color.brand), color.code];
  if (isRetiredPaint(color)) display.push("Reference only");
  else if (color.archived) display.push("Archive · Check paint line");
  else if (isLowesMatchColor(color)) display.push(isSherwinColor(color) ? "Also at Lowe’s" : "Lowe’s");
  else if (color.brand === "Valspar") display.push("Independent retailer");
  return display.filter(Boolean).join(" · ");
}

export function previousPaintLabel(color: PaintColor, query: string): string | undefined {
  if (!query.trim() || !color.previousCode) return;
  if (!color.previousCode.includes(normalizePaintCode(query)) &&
      !color.previousName?.toLowerCase().includes(query.trim().toLowerCase())) return;
  return [color.previousCode, color.previousName].filter(Boolean).join(" · ");
}

/** A short hex needs # to avoid consuming names and codes like ACE. */
export function parsePaintQuery(query: string): string | undefined {
  const value = query.trim();
  if (/^#[\da-f]{3}$/i.test(value)) {
    return value.toUpperCase().replace(/[\dA-F]/g, "$&$&");
  }
  if (/^#?[\da-f]{6}$/i.test(value)) {
    return "#" + value.replace(/^#/, "").toUpperCase();
  }
  const channels = value.match(/^rgb\s*\((.*)\)$/i)?.[1] ?? value;
  if (!/^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*$/.test(channels)) return;
  const rgb = channels.split(",").map(Number);
  if (rgb.some(channel => channel > 255)) return;
  return "#" + rgb.map(channel => channel.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export interface PaintSearchResult {
  paintColor: PaintColor;
  distance?: number;
}

// Keep manufacturer-qualified lookups (including a copied PRO+ reference)
// distinct from same-name colors and shared numbers in the other catalogs.
const manufacturerPrefixes = [
  ...Object.keys(BRAND_RETAILER).map(brand => [brand.toLowerCase(), brand]),
  ["hgtv home", HGTV_HOME], ["bm", "Benjamin Moore"], ["sherwin williams", SHERWIN],
];

function searchTerms(query: string) {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ");
  // PPG is also a code prefix. Keep spaced PPG codes equivalent to PPG0993-1.
  const prefix = /^ppg \d/.test(text) ? undefined
    : manufacturerPrefixes.find(([name]) => text.startsWith(name + " "));
  const q = prefix ? text.slice(prefix[0].length + 1) : text;
  return { q, code: normalizePaintCode(q), manufacturer: prefix?.[1] };
}

function matchesCodeAndName(color: PaintColor, code: string, current = normalizePaintCode(color.code ?? "")) {
  return !!current && code.startsWith(current) && code === normalizePaintCode(color.code + " " + color.name);
}

// Never imply that "Pumpkin Pie Oh My!" or a partial code is an exact
// match for a missing formula. Disambiguate names before giving guidance.
export function paintDeskCandidates(colors: PaintColor[], query: string, results: PaintSearchResult[]): PaintColor[] {
  const { q, code, manufacturer } = searchTerms(query);
  if (!q) return [];
  const exact = (c: PaintColor) => (!manufacturer || c.brand === manufacturer) &&
    (normalizePaintCode(c.code ?? "") === code || c.name.toLowerCase() === q ||
      matchesCodeAndName(c, code));
  if (results.some(({ paintColor: c }) => exact(c) ||
    c.previousCode === code || c.previousName?.toLowerCase() === q ||
    lowesAlternateName(c)?.toLowerCase() === q)) return [];
  const requested = colors.filter(c => isVerifiedPaint(c) && exact(c));
  return requested.filter(target => !isLowesMatchColor(target) &&
    !results.some(({ paintColor }) => paintColor.code === "HG" + code &&
      target.name.toLowerCase() === paintColor.name.toLowerCase() &&
      target.hex.toLowerCase() === paintColor.hex.toLowerCase()));
}

// Match by distance first. Shared lab preparation prefers Sherwin-Williams
// in ties, without changing what an explicit code or narrower filter means.
export function rankPaintSearch(colors: PaintColor[], brand: string, query: string) {
  // DE5000 and DEA100 are paint identifiers as well as valid bare HEX.
  // An explicit # always means RGB, even if a paint has the same code.
  const code = normalizePaintCode(query);
  const identifier = /^DE[A-F0-9]{4}$/.test(code) &&
    colors.some(c => c.code === code);
  const targetHex = identifier ? undefined : parsePaintQuery(query);
  if (!targetHex) return { targetHex, results: searchByNameOrCode(colors, brand, query) };

  const labs = preparePaintLabs(colors, brand);
  return { targetHex, results: findClosestPaintMatches(targetHex, labs, labs.length) };
}

// Only the interactive picker offers alternatives. Code imports and exact
// lookups must never silently replace a requested formula.
export function pickerPaintSearch(colors: PaintColor[], brand: string, query: string) {
  const normal = rankPaintSearch(colors, brand, query);
  const unchanged = { ...normal, reference: undefined as PaintColor | undefined };
  if (brand !== LOWES_MATCHES || normal.targetHex || !query.trim()) return unchanged;
  const { q, code, manufacturer } = searchTerms(query);
  const exact = (c: PaintColor) => (!manufacturer || manufacturer === c.brand) &&
    (normalizePaintCode(c.code ?? "") === code || c.name.toLowerCase() === q || matchesCodeAndName(c, code));
  if (normal.results.some(({ paintColor: c }) => exact(c) || c.previousCode === code ||
      c.previousName?.toLowerCase() === q || lowesAlternateName(c)?.toLowerCase() === q)) return unchanged;
  const matches = colors.filter(exact);
  if (matches.length !== 1 || !isRetiredPaint(matches[0])) return unchanged;
  const reference = matches[0];
  return { ...rankPaintSearch(colors, brand, reference.hex), reference };
}

/** Compact first-page lookup for consumers that need only the swatches. */
export function searchPaints(colors: PaintColor[], brand: string, query: string): PaintColor[] {
  return rankPaintSearch(colors, brand, query).results
    .slice(0, MAX_PAINT_RESULTS)
    .map(({ paintColor }) => paintColor);
}

function searchByNameOrCode(colors: PaintColor[], brand: string, query: string): PaintSearchResult[] {
  const { q, code, manufacturer } = searchTerms(query);
  if (!q && brand === ANY_PAINT_BRAND) return [];
  // Only map a SW number to an HGTV listing when both current manufacturer
  // records actually agree. Never infer a tint by changing prefixes alone.
  const equivalent = !manufacturer && brand === LOWES_MATCHES && /^SW\d{4}$/.test(code)
    ? colors.find(c => isSherwinColor(c) &&
        !c.archived && normalizePaintCode(c.code ?? "") === code)
    : undefined;
  const hits: { paintColor: PaintColor; rank: number }[] = [];
  for (const color of colors) {
    if (manufacturer && manufacturer !== color.brand) continue;
    const allowReference = isRetiredPaint(color) && !!q &&
      (brand === ANY_PAINT_BRAND || brand === color.brand);
    if (!allowReference && !inPaintPool(color, brand)) continue;
    const lowes = isLowesMatchColor(color);
    const current = normalizePaintCode(color.code ?? "");
    const name = color.name.toLowerCase();
    const prior = color.previousName?.toLowerCase();
    const alias = lowesAlternateName(color)?.toLowerCase();
    const exactCode = !!code && (current === code || matchesCodeAndName(color, code, current));
    const exactName = !!q && name === q;
    // Discontinued chips can be used as a visual source only by exact search.
    if (isRetiredPaint(color) && !(exactCode || exactName)) continue;
    let rank = 4;
    if (!q) {
      const year = color.collections?.find((s) => s.endsWith(" Color of the Year"));
      if (year && lowes) rank = -Number(year.slice(0, 4));
    } else if (exactCode) rank = 0;
    else if (equivalent && current === "HG" + code && name === equivalent.name.toLowerCase()
        && color.hex.toLowerCase() === equivalent.hex.toLowerCase()) rank = 0;
    else if (/^SW\d{4}$/.test(code) && current.startsWith("HG")) continue;
    else if (color.previousCode === code) rank = 1;
    else if (exactName || prior === q || alias === q) rank = 2;
    else if (name.startsWith(q) || current.startsWith(code)) rank = 3;
    else if (!name.includes(q) && !current.includes(code) &&
             !color.previousCode?.includes(code) && !prior?.includes(q) && !alias?.includes(q) &&
             !color.collections?.some((s) => s.toLowerCase().includes(q))) continue;
    // Native SW first only within a relevance tier. For instance, an exact
    // Valspar code always beats a partial SW name or collection match.
    const priority = brand !== LOWES_MATCHES && isSherwinColor(color)
      ? 0 : lowes ? 1 : isRetiredPaint(color) ? 3 : 2;
    hits.push({ paintColor: color, rank: rank * 4 + priority });
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

// Match full identifiers only. An HGSW number must never resolve to SW,
// even when the current retailer catalog lacks the HGSW number.
const PAINT_CODE = /\b(?:(?:PPG|COL)[\s-]*(?:\d{4}-\d|\d{2}-\d{2})|DE[A-Z]{0,2}\s*\d{2,4}|\d{2}[A-Z]{2}\s*\d{2}\/\d{3}|(?:HG)?SW[\s-]*\d{1,4}|\d{4}\s*[-_]\s*\d{1,2}[A-Z]?|[MPTV]\d{3}(?:-\d)?|CI\d+)\b(?!-\w)/gi;

export function parsePaintCodes(text: string, colors: PaintColor[]) {
  if (!text.trim()) return [];
  const entries = text.split(/[,;\n]+/).map(part => ({ part: part.trim(), ...searchTerms(part) }));
  const brands = new Set(entries.map(entry => entry.manufacturer));
  const index = new Map<string, PaintColor>();
  for (const color of colors) {
    if (!isVerifiedPaint(color)) continue;
    if (color.previousCode) index.set(normalizePaintCode(color.previousCode), color);
    const code = normalizePaintCode(color.code!);
    // Valspar and Benjamin Moore share two identifiers (2011-10 and 2009-10).
    // Existing bare codes use Valspar. "BM 2011-10" selects the other formula.
    if (!index.has(code) || color.brand === "Valspar") index.set(code, color);
    if (brands.has(color.brand)) {
      const prefix = color.brand + ":";
      index.set(prefix + code, color);
      if (color.previousCode) index.set(prefix + normalizePaintCode(color.previousCode), color);
      // A copied PRO+ reference includes the exact name. A few Valspar
      // names contain a comma, which is also the list delimiter.
      index.set(prefix + normalizePaintCode(color.code + " " + color.name.split(",")[0]), color);
    }
  }
  return entries.flatMap(({ part, manufacturer, code }) => {
    const key = manufacturer ? manufacturer + ":" + code : code;
    // Exact delimited codes include numeric and irregular dealer identifiers.
    // Free text and numbered lists still require an unmistakable paint pattern.
    const exact = index.get(key);
    if (manufacturer || exact) return [{ code: exact?.code ?? part, color: exact }];
    return Array.from(part.matchAll(PAINT_CODE), ([token]) => {
      const code = normalizePaintCode(token).replace(/^(HGSW|SW)(\d+)$/, (_, brand, n) =>
        brand + n.padStart(4, "0"));
      const color = index.get(code);
      return { code: color?.code ?? token.trim().toUpperCase(), color };
    });
  });
}
