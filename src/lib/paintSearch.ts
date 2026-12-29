import {
  ANY_PAINT_BRAND, inPaintPool,
  brandDisplayName, isLowesMatchColor, isVerifiedPaint, lowesAlternateName, LOWES_MATCHES,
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
  if (color.available === false) display.push("Reference only");
  else if (color.archived) display.push("Archive · Orderable");
  else if (isLowesMatchColor(color)) display.push("Lowe’s");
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

// Never imply that "Pumpkin Pie Oh My!" or a partial code is an exact
// match for a missing formula. Disambiguate names before giving guidance.
export function paintDeskCandidates(colors: PaintColor[], query: string, results: PaintSearchResult[]): PaintColor[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const code = normalizePaintCode(q);
  const exact = (c: PaintColor) => normalizePaintCode(c.code ?? "") === code ||
    c.name.toLowerCase() === q;
  if (results.some(({ paintColor: c }) => exact(c) ||
    c.previousCode === code || c.previousName?.toLowerCase() === q ||
    lowesAlternateName(c)?.toLowerCase() === q)) return [];
  const requested = colors.filter(c => isVerifiedPaint(c) && exact(c));
  return requested.filter(target => !isLowesMatchColor(target) &&
    !results.some(({ paintColor }) => paintColor.code === "HG" + code &&
      target.name.toLowerCase() === paintColor.name.toLowerCase() &&
      target.hex.toLowerCase() === paintColor.hex.toLowerCase()));
}

// A stable tie resolves to a Lowe’s code, then another coded paint, then
// a name-only chip. The UI can page through all matches without re-sorting.
export function rankPaintSearch(colors: PaintColor[], brand: string, query: string) {
  // DE5000 and DEA100 are paint identifiers as well as valid bare HEX.
  // An explicit # always means RGB, even if a paint has the same code.
  const code = normalizePaintCode(query);
  const identifier = /^DE[A-F0-9]{4}$/.test(code) &&
    colors.some(c => c.code === code && inPaintPool(c, brand));
  const targetHex = identifier ? undefined : parsePaintQuery(query);
  if (!targetHex) return { targetHex, results: searchByNameOrCode(colors, brand, query) };

  const labs = preparePaintLabs(colors, brand);
  return { targetHex, results: findClosestPaintMatches(targetHex, labs, labs.length) };
}

/** Compact first-page lookup for consumers that need only the swatches. */
export function searchPaints(colors: PaintColor[], brand: string, query: string): PaintColor[] {
  return rankPaintSearch(colors, brand, query).results
    .slice(0, MAX_PAINT_RESULTS)
    .map(({ paintColor }) => paintColor);
}

function searchByNameOrCode(colors: PaintColor[], brand: string, query: string): PaintSearchResult[] {
  const q = query.trim().toLowerCase();
  const code = normalizePaintCode(q);
  if (!q && brand === ANY_PAINT_BRAND) return [];
  // Only map a SW number to an HGTV listing when both current manufacturer
  // records actually agree. Never infer a tint by changing prefixes alone.
  const equivalent = brand === LOWES_MATCHES && /^SW\d{4}$/.test(code)
    ? colors.find(c => c.brand === "Sherwin-Williams" && c.available !== false &&
        !c.archived && normalizePaintCode(c.code ?? "") === code)
    : undefined;
  const hits: { paintColor: PaintColor; rank: number }[] = [];
  for (const color of colors) {
    const allowReference = color.available === false && !!q &&
      (brand === ANY_PAINT_BRAND || brand === color.brand);
    if (!allowReference && !inPaintPool(color, brand)) continue;
    const lowes = isLowesMatchColor(color);
    const current = normalizePaintCode(color.code ?? "");
    const name = color.name.toLowerCase();
    const prior = color.previousName?.toLowerCase();
    const alias = lowesAlternateName(color)?.toLowerCase();
    const exactCode = !!code && current === code;
    const exactName = !!q && name === q;
    // Discontinued chips can be used as a visual source only by exact search.
    if (color.available === false && !(exactCode || exactName)) continue;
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
    hits.push({ paintColor: color, rank: rank * 3 + (lowes ? 0 : color.available === false ? 2 : 1) });
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

// Match full identifiers only. An HGSW number must never resolve to SW,
// even when the current retailer catalog lacks the HGSW number.
const PAINT_CODE = /\b(?:(?:PPG|COL)[\s-]*(?:\d{4}-\d|\d{2}-\d{2})|DE[A-Z]{0,2}\s*\d{2,4}|\d{2}[A-Z]{2}\s*\d{2}\/\d{3}|(?:HG)?SW[\s-]*\d{1,4}|\d{4}\s*[-_]\s*\d{1,2}[A-Z]?|[MPTV]\d{3}(?:-\d)?|CI\d+)\b(?!-\w)/gi;

export function parsePaintCodes(text: string, colors: PaintColor[]) {
  if (!text.trim()) return [];
  const index = new Map<string, PaintColor>();
  for (const color of colors) {
    if (!isVerifiedPaint(color)) continue;
    if (color.previousCode) index.set(normalizePaintCode(color.previousCode), color);
    const code = normalizePaintCode(color.code!);
    // Valspar and Benjamin Moore share two identifiers (2011-10 and 2009-10).
    // Existing bare codes use Valspar. "BM 2011-10" selects the other formula.
    if (!index.has(code) || color.brand === "Valspar") index.set(code, color);
    if (color.brand === "Benjamin Moore") index.set("BM:" + code, color);
    if (color.brand === "Behr") index.set("BEHR:" + code, color);
  }
  return text.split(/[,;\n]+/).flatMap((entry) => {
    const part = entry.trim();
    const prefix = part.match(/^(BM|Benjamin Moore|Behr)\s+(.+)$/i);
    const key = prefix
      ? (/^Behr$/i.test(prefix[1]) ? "BEHR:" : "BM:") + normalizePaintCode(prefix[2])
      : normalizePaintCode(part);
    // Exact delimited codes include numeric and irregular dealer identifiers.
    // Free text and numbered lists still require an unmistakable paint pattern.
    const exact = index.get(key);
    if (prefix || exact) return [{ code: exact?.code ?? part, color: exact }];
    return Array.from(part.matchAll(PAINT_CODE), ([token]) => {
      const code = normalizePaintCode(token).replace(/^(HGSW|SW)(\d+)$/, (_, brand, n) =>
        brand + n.padStart(4, "0"));
      const color = index.get(code);
      return { code: color?.code ?? token.trim().toUpperCase(), color };
    });
  });
}
