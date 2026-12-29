import {
  LOWES_MATCHES, isLowesMatchColor, lowesAlternateName, lowesLookupCode, retailerFor, verifyLowesChip, type PaintColor,
} from "./paint.ts";
import { normalizePaintCode } from "./paintSearch.ts";
import {
  DEFAULT_PAINT_MATCH_BRAND, LOWES_FALLBACK_MIN_DELTA_E,
  findGroundedPaintMatches, formatPaintMatchPercent, preparePaintLabs, type PaintMatch,
} from "./paintMatch.ts";
import type { SourceSwatch } from "./paintList.ts";

export type OfficialSource = { design: string; colors: SourceSwatch[] };
export type ComparisonRow = {
  design: string;
  position: number;
  hex: string;
  best: PaintMatch;
  lowes: PaintMatch;
};

export const needsSample = (match: PaintMatch) =>
  match.distance >= LOWES_FALLBACK_MIN_DELTA_E;

// Catalog coverage and digital similarity answer different questions.
export const askDesk = (row: ComparisonRow) => !isLowesMatchColor(row.best.paintColor);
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
    return [row.best, row.lowes].some(({ paintColor: paint }) => {
      if (paint.code && normalizePaintCode(paint.code).includes(code)) return true;
      return [paint.name, paint.brand, paint.hex, retailerFor(paint), lowesAlternateName(paint),
        paint.archived ? "archive" : ""].some(field => field?.toLowerCase().includes(text));
    });
  }).sort((a, b) => b.best.distance - a.best.distance);
  return {
    all,
    desk: all.filter(askDesk),
    sample: all.filter(row => needsSample(row.best)),
    lowes: all.filter(row => needsSample(row.lowes)).sort((a, b) => b.lowes.distance - a.lowes.distance),
  };
}

// Use the very same inputs and tie-breaking as individual paint lists.
// Convert the two pools only once, yield between swatches for slower phones.
export function* compareOfficialPaints(catalog: PaintColor[], palettes: OfficialSource[]) {
  const all = preparePaintLabs(catalog, DEFAULT_PAINT_MATCH_BRAND);
  const wall = preparePaintLabs(catalog, LOWES_MATCHES);
  if (!all.length || !wall.length) throw new Error("Incomplete catalog");
  for (const { design, colors } of palettes) {
    for (const [index, swatch] of colors.entries()) {
      const best = findGroundedPaintMatches(swatch, all, [], DEFAULT_PAINT_MATCH_BRAND, 2).primaryMatch;
      const lowes = findGroundedPaintMatches(swatch, wall, [], LOWES_MATCHES, 2).primaryMatch;
      if (!best || !lowes) throw new Error("Missing paint match");
      yield { design, position: index + 1, hex: swatch.hex, best, lowes } satisfies ComparisonRow;
    }
  }
}

function fields({ paintColor, distance }: PaintMatch) {
  return [
    paintColor.brand, paintColor.code || "", paintColor.name, paintColor.hex,
    formatPaintMatchPercent(distance).split(" ")[0], retailerFor(paintColor),
    paintColor.archived ? "Archive" : "", distance >= LOWES_FALLBACK_MIN_DELTA_E ? "Yes" : "No",
  ];
}

export function comparisonCsv(rows: ComparisonRow[]) {
  const columns = ["Brand", "Code", "Paint", "HEX", "Digital match", "Retailer", "Collection", "Check sample"];
  const data = [
    ["Palette", "Swatch", "Original HEX", ...columns, ...columns.map(label => "Lowe’s " + label),
      "Best at Lowe’s", "Lowe’s lookup code", "Lowe’s alternate name", "Lowe’s check chip"],
    ...rows.map(r => [r.design, String(r.position), r.hex, ...fields(r.best), ...fields(r.lowes),
      askDesk(r) ? "Ask desk" : "Listed", lowesLookupCode(r.lowes.paintColor) ?? "",
      lowesAlternateName(r.lowes.paintColor) ?? "", verifyLowesChip(r.lowes.paintColor) ? "Yes" : "No"]),
  ];
  return "\uFEFF" + data.map(line => line.map(field =>
    '"' + field.replace(/^(\s*[=+@-])/, "'$1").replaceAll('"', '""') + '"',
  ).join(",")).join("\r\n") + "\r\n";
}
