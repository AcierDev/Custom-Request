import {
  LOWES_MATCHES, LOWES_RETAILER, SHERWIN, VERIFIED_PAINT_COLORS, isLowesMatchColor, lowesAlternateName,
  lowesLookupCode, retailerFor, sherwinReference, verifyLowesChip, type PaintColor,
} from "./paint.ts";
import { normalizePaintCode } from "./paintSearch.ts";
import {
  LOWES_FALLBACK_MIN_DELTA_E,
  findGroundedPaintMatches, formatPaintMatchPercent, preparePaintLabs, type PaintMatch,
} from "./paintMatch.ts";
import type { SourceSwatch } from "./paintList.ts";

export type OfficialSource = { design: string; colors: SourceSwatch[] };
export type ComparisonRow = {
  design: string;
  position: number;
  hex: string;
  sherwin: PaintMatch;
  best: PaintMatch;
  lowes: PaintMatch;
};

export const needsSample = (match: PaintMatch) =>
  match.distance >= LOWES_FALLBACK_MIN_DELTA_E;

// A closer competitor swatch is a reference for the PRO+ custom-color field.
// Its percentage is for the original manufacturer's swatch, never a retint.
export function customReference({ best, sherwin }: ComparisonRow): string {
  return best.paintColor.brand !== SHERWIN && best.distance < sherwin.distance
    ? sherwinReference(best.paintColor) : "";
}

const bestOutsideLowes = (row: ComparisonRow) => !isLowesMatchColor(row.best.paintColor);
export type ComparisonFilter = keyof ReturnType<typeof comparisonGroups>;

export function comparisonGroups(rows: ComparisonRow[], query: string) {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ").replaceAll("’", "'");
  const code = normalizePaintCode(text);
  // A numbered swatch is exact: "Nevada #1" must not also return #10.
  const slot = text.match(/^(.*?)\s*#\s*(\d{1,2})$/);
  const all = rows.filter((row) => {
    if (!text) return true;
    const design = row.design.toLowerCase();
    if (slot) return (!slot[1] || design === slot[1]) && row.position === Number(slot[2]);
    if (design.includes(text) || text === design + " " + row.position || row.hex.toLowerCase().includes(text)) return true;
    if (customReference(row).toLowerCase().includes(text)) return true;
    return [row.sherwin, row.best, row.lowes].some(({ paintColor: paint }) => {
      if (paint.code && normalizePaintCode(paint.code).includes(code)) return true;
      return [paint.name, paint.brand, paint.hex, retailerFor(paint),
        isLowesMatchColor(paint) ? LOWES_RETAILER : "", lowesAlternateName(paint),
        paint.archived ? "archive" : ""].some(field => field?.toLowerCase().includes(text));
    });
  }).sort((a, b) => b.sherwin.distance - a.sherwin.distance);
  return {
    all,
    sherwin: all.filter(row => needsSample(row.sherwin)),
    custom: all.filter(row => customReference(row)),
    sample: all.filter(row => needsSample(row.best)).sort((a, b) => b.best.distance - a.best.distance),
    outsideLowes: all.filter(bestOutsideLowes),
    lowes: all.filter(row => needsSample(row.lowes)).sort((a, b) => b.lowes.distance - a.lowes.distance),
  };
}

// Use the very same inputs and tie-breaking as individual paint lists.
// Convert each pool only once, yield between swatches for slower phones.
export function* compareOfficialPaints(catalog: PaintColor[], palettes: OfficialSource[]) {
  const native = preparePaintLabs(catalog, SHERWIN);
  const all = preparePaintLabs(catalog, VERIFIED_PAINT_COLORS);
  const wall = preparePaintLabs(catalog, LOWES_MATCHES);
  if (!native.length || !all.length || !wall.length) throw new Error("Incomplete catalog");
  for (const { design, colors } of palettes) {
    for (const [index, swatch] of colors.entries()) {
      const sherwin = findGroundedPaintMatches(swatch, native, [], SHERWIN, 2).primaryMatch;
      const best = findGroundedPaintMatches(swatch, all, [], VERIFIED_PAINT_COLORS, 2).primaryMatch;
      const lowes = findGroundedPaintMatches(swatch, wall, [], LOWES_MATCHES, 2).primaryMatch;
      if (!sherwin || !best || !lowes) throw new Error("Missing paint match");
      yield { design, position: index + 1, hex: swatch.hex, sherwin, best, lowes } satisfies ComparisonRow;
    }
  }
}

function fields({ paintColor, distance }: PaintMatch, retailer = retailerFor(paintColor)) {
  return [
    paintColor.brand, paintColor.code || "", paintColor.name, paintColor.hex,
    formatPaintMatchPercent(distance).split(" ")[0], retailer,
    paintColor.archived ? "Archive" : "", distance >= LOWES_FALLBACK_MIN_DELTA_E ? "Yes" : "No",
  ];
}

export function comparisonCsv(rows: ComparisonRow[]) {
  const columns = (heading: string) => ["brand", "code", "paint", "HEX", "digital match", "retailer", "collection", "check sample"]
    .map(label => heading + " " + label);
  const data = [
    ["Palette", "Swatch", "Original HEX", ...columns("Sherwin-Williams"), "SW availability",
      ...columns("Best overall"), "PRO+ custom reference (verify sample)", ...columns("Lowe’s"),
      "Best overall code at Lowe’s", "Lowe’s lookup code", "Lowe’s alternate name", "Lowe’s check chip"],
    ...rows.map(r => [r.design, String(r.position), r.hex, ...fields(r.sherwin, SHERWIN),
      "Catalog code only · Confirm product and stock", ...fields(r.best), customReference(r), ...fields(r.lowes, LOWES_RETAILER),
      bestOutsideLowes(r) ? "Not listed" : "Listed", lowesLookupCode(r.lowes.paintColor) ?? "",
      lowesAlternateName(r.lowes.paintColor) ?? "", verifyLowesChip(r.lowes.paintColor) ? "Yes" : "No"]),
  ];
  return "\uFEFF" + data.map(line => line.map(field =>
    '"' + field.replace(/^(\s*[=+@-])/, "'$1").replaceAll('"', '""') + '"',
  ).join(",")).join("\r\n") + "\r\n";
}
