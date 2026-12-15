import {
  ANY_PAINT_BRAND, HGTV_HOME, inPaintPool,
  brandDisplayName, isLowesMatchColor, isVerifiedPaint,
  type PaintColor,
} from "./paint.ts";

export const MAX_PAINT_RESULTS = 48;

export const normalizePaintCode = (code: string) =>
  code.toUpperCase().replace(/\s+/g, "").replace(/^(HGSW|SW)-/, "$1");

export function paintSearchLabel(color: PaintColor): string {
  const display = [brandDisplayName(color.brand), color.code];
  if (color.available === false) display.push("Reference only");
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

// Filter before limiting the results. Current counter codes rank before
// former names, partial matches and same-name dealer colors.
export function searchPaints(colors: PaintColor[], brand: string, query: string): PaintColor[] {
  const q = query.trim().toLowerCase();
  const code = normalizePaintCode(q);
  if (!q && brand === ANY_PAINT_BRAND) return [];
  const hits: { color: PaintColor; rank: number }[] = [];
  for (const color of colors) {
    const allowReference = color.available === false && !!q &&
      (brand === ANY_PAINT_BRAND || brand === color.brand);
    if (!allowReference && !inPaintPool(color, brand)) continue;
    const lowes = isLowesMatchColor(color);
    const current = normalizePaintCode(color.code ?? "");
    const name = color.name.toLowerCase();
    const prior = color.previousName?.toLowerCase();
    const exactCode = !!code && current === code;
    const exactName = !!q && name === q;
    // Discontinued chips can be used as a visual source only by exact search.
    if (color.available === false && !(exactCode || exactName)) continue;
    let rank = 4;
    if (!q) {
      const year = color.collections?.find((s) => s.endsWith(" Color of the Year"));
      if (year && lowes) rank = -Number(year.slice(0, 4));
    } else if (exactCode) rank = 0;
    else if (color.previousCode === code) rank = 1;
    else if (exactName || prior === q) rank = 2;
    else if (name.startsWith(q) || current.startsWith(code)) rank = 3;
    else if (!name.includes(q) && !current.includes(code) &&
             !color.previousCode?.includes(code) && !prior?.includes(q) &&
             !color.collections?.some((s) => s.toLowerCase().includes(q))) continue;
    hits.push({ color, rank: rank * 3 + (lowes ? 0 : color.available === false ? 2 : 1) });
  }
  return hits.sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_PAINT_RESULTS).map(({ color }) => color);
}

// Match full identifiers only. An HGSW number must never resolve to SW,
// even when the current retailer catalog lacks the HGSW number.
const PAINT_CODE = /\b(?:(?:HG)?SW[\s-]*\d{1,4}|\d{4}\s*-\s*\d{1,2}[A-Z]?|[MPTV]\d{3}(?:-\d)?|CI\d+)\b(?!-\w)/gi;

export function parsePaintCodes(text: string, colors: PaintColor[]) {
  if (!text.trim()) return [];
  const index = new Map<string, PaintColor>();
  for (const color of colors) {
    if (!isVerifiedPaint(color) ||
        ![HGTV_HOME, "Sherwin-Williams", "Valspar"].includes(color.brand)) continue;
    if (color.previousCode) index.set(normalizePaintCode(color.previousCode), color);
    index.set(normalizePaintCode(color.code!), color);
  }
  return Array.from(text.matchAll(PAINT_CODE), ([token]) => {
    const key = normalizePaintCode(token).replace(/^(HGSW|SW)(\d+)$/, (_, prefix, n) =>
      prefix + n.padStart(4, "0"));
    const color = index.get(key);
    return { code: color?.code ?? token.trim().toUpperCase(), color };
  });
}
