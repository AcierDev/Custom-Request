import {
  LOWES_WITH_FALLBACK,
  isLowesMatchColor,
  purchaseLabel,
  type BrandOption,
  type PaintColor,
} from "./paint.ts";
import {
  LOWES_FALLBACK_MIN_DELTA_E,
  findClosestPaintMatches,
  findGroundedPaintMatches,
  formatPaintMatchPercent,
  getGroundablePaintColors,
  getLowesFallbackPaintColors,
  paintSourceHexOf,
  paintSourceNameOf,
  type PaintLab,
  type PaintMatch,
  type ResolvedPaintLightnessMode,
} from "./paintMatch.ts";
import { hexToLab } from "./paintMixSimulator.ts";

export type PaintLightnessMode = ResolvedPaintLightnessMode | "auto";
export type SourceSwatch = {
  hex: string;
  name?: string;
  paintSourceHex?: string;
  paintSourceName?: string;
};

function resolveLightness(mode: PaintLightnessMode, palette: SourceSwatch[], labs: PaintLab[]) {
  if (mode !== "auto") return mode;
  const total = (direction: "lighter" | "darker") =>
    palette.reduce((sum, color) => {
      const [match] = findClosestPaintMatches(
        paintSourceHexOf(color), labs, 1, direction, paintSourceNameOf(color),
      );
      return sum + (match?.distance ?? Number.POSITIVE_INFINITY);
    }, 0);
  return total("lighter") <= total("darker") ? "lighter" : "darker";
}

// Converting a palette and making a list use the same original colors,
// lightness direction and retail catalog, including on saved palettes.
export function preparePaintMatches(
  catalog: PaintColor[],
  brand: BrandOption,
  mode: PaintLightnessMode,
  palette: SourceSwatch[],
) {
  const toLab = (paintColor: PaintColor) => ({ paintColor, lab: hexToLab(paintColor.hex) });
  const paintLabs = getGroundablePaintColors(catalog, brand).map(toLab);
  return {
    paintLabs,
    fallbackPaintLabs: brand === LOWES_WITH_FALLBACK
      ? getLowesFallbackPaintColors(catalog).map(toLab)
      : [],
    resolvedLightnessMode: resolveLightness(mode, palette, paintLabs),
  };
}

export type PaintListRow = {
  position: number;
  sourceHex: string;
  primary: PaintMatch;
  backup?: PaintMatch;
  outside: boolean;
  checkSample: boolean;
};

export type PaintListOptions = { title: string; size: string; sheen: string };

export function buildPaintList(
  catalog: PaintColor[],
  palette: SourceSwatch[],
  brand: BrandOption,
  mode: PaintLightnessMode,
) {
  const { paintLabs, fallbackPaintLabs, resolvedLightnessMode } =
    preparePaintMatches(catalog, brand, mode, palette);
  if (!paintLabs.length) return [];
  const groups = new Map<string, PaintListRow[]>();
  for (const [index, source] of palette.entries()) {
    const { primaryMatch, backupMatch, hasBetterAlternative } = findGroundedPaintMatches(
      source, paintLabs, fallbackPaintLabs, brand, 2, resolvedLightnessMode,
    );
    if (!primaryMatch) return [];
    const paint = primaryMatch.paintColor;
    // Group by counter identity. Distinct formulas can share a screen RGB.
    const key = JSON.stringify([paint.brand, paint.code ?? [paint.name, paint.hex]]);
    const rows = groups.get(key) ?? [];
    rows.push({
      position: index + 1,
      sourceHex: paintSourceHexOf(source),
      primary: primaryMatch,
      backup: backupMatch,
      outside: hasBetterAlternative,
      checkSample: primaryMatch.distance >= LOWES_FALLBACK_MIN_DELTA_E,
    });
    groups.set(key, rows);
  }
  return Array.from(groups.values());
}

export type PaintList = ReturnType<typeof buildPaintList>;

function slots(rows: PaintListRow[]) {
  return rows.map((r) => r.position).join(", ");
}

// Multiple swatches can use the same paint. Show the least similar
// match so the printed or copied list never overstates their similarity.
function groupMatch(distances: number[]) {
  const worst = Math.max(...distances);
  return formatPaintMatchPercent(worst) + (distances.some((d) => d < worst) ? " minimum" : "");
}

export function paintListText(list: PaintList, options: PaintListOptions) {
  const allLowes = list.every(([row]) => isLowesMatchColor(row.primary.paintColor));
  const lines = list.map((rows) => {
    const paint = rows[0].primary.paintColor;
    const sample = rows.some((row) => row.checkSample) ? " · Check sample" : "";
    const match = groupMatch(rows.map((r) => r.primary.distance));
    return purchaseLabel(paint) + " · #" + slots(rows) + " · " + match + sample;
  });
  return [
    options.title + (allLowes ? " · Lowe’s" : "") + " · Paint list",
    options.sheen + " · " + options.size,
    ...lines,
  ].join("\n");
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// One entry per paint on 4×6 stock. Keep alternatives separate from the
// shopping list and don't show a common backup for different source shades.
export function paintListHtml(list: PaintList, options: PaintListOptions) {
  const perPage = 5;
  const pageCount = Math.ceil(list.length / perPage);
  const pages = [];
  for (let i = 0; i < pageCount; i++) {
    const entries = list.slice(i * perPage, (i + 1) * perPage).map((rows) => {
      const { primary, backup, outside } = rows[0];
      const backups = rows.flatMap((row) => row.backup ? [row.backup] : []);
      const sharedBackup = backup && backups.length === rows.length &&
        backups.every((match) => match.paintColor === backup.paintColor);
      const alternative = sharedBackup
        ? '<small>' + (outside ? 'Outside Lowe’s' : 'Backup') + ' · ' +
          escapeHtml(purchaseLabel(backup.paintColor)) + ' · ' +
          groupMatch(backups.map((b) => b.distance)) + '</small>'
        : '';
      const match = groupMatch(rows.map((r) => r.primary.distance));
      const check = rows.some((row) => row.checkSample) ? ' · Check sample' : '';
      const index = rows.length > 10 ? rows.length + ' swatches' : '#' + slots(rows);
      return '<li><b>' + escapeHtml(purchaseLabel(primary.paintColor)) + '</b>' +
        '<div>' + index + ' · ' + match + check + '</div>' + alternative + '</li>';
    });
    pages.push('<section><header>EVERWOOD &nbsp; / &nbsp; PAINT LIST <span>' +
      (i + 1) + ' / ' + pageCount + '</span></header><h1>' + escapeHtml(options.title) +
      '</h1><p>' + escapeHtml(options.sheen) + ' · ' + escapeHtml(options.size) +
      '</p><ul>' + entries.join("") + '</ul></section>');
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Everwood · Paint list</title>
    <style>
      @page { size:4in 6in; margin:0 }
      * { box-sizing:border-box; margin:0; padding:0 }
      body { width:4in; color:black; font:8pt/1.2 Arial,sans-serif }
      section { padding:0.2in; break-after:page }
      section:last-child { break-after:auto }
      header { letter-spacing:1pt; font-weight:bold }
      span { float:right }
      h1 { font-size:13pt; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin:4pt 0 }
      p { font-size:10pt; margin-bottom:5pt }
      li { list-style:none; padding:5pt 0; border-top:1px solid; break-inside:avoid }
      b { font-size:10pt; overflow-wrap:anywhere }
      div { margin:2pt 0 }
      small { font-size:7pt }
    </style><body>${pages.join("")}</body></html>`;
}
