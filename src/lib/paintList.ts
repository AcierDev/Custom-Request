import {
  LOWES_WITH_FALLBACK,
  isLowesMatchColor,
  lowesAlternateName,
  lowesLookupCode,
  verifyLowesChip,
  purchaseLabel,
  type BrandOption,
  type PaintColor,
} from "./paint.ts";
import {
  LOWES_FALLBACK_MIN_DELTA_E,
  findClosestPaintMatches,
  findGroundedPaintMatches,
  formatPaintMatchPercent,
  preparePaintLabs,
  getLowesFallbackPaintColors,
  paintSourceHexOf,
  paintSourceNameOf,
  type PaintLab,
  type PaintMatch,
  type ResolvedPaintLightnessMode,
} from "./paintMatch.ts";
import { deltaE2000, hexToLab } from "./paintMixSimulator.ts";

export type PaintLightnessMode = ResolvedPaintLightnessMode | "auto";
export type SourceSwatch = {
  hex: string;
  name?: string;
  paintSourceHex?: string;
  paintSourceName?: string;
  paintMatch?: number;
  paintMatchDeltaE?: number;
  paintBackup?: string;
  paintLowesWarning?: boolean;
};

export function hasSelectedPaint(swatch: SourceSwatch) {
  return typeof swatch.paintMatch === "number" || typeof swatch.paintMatchDeltaE === "number";
}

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

// Unconverted swatches and explicit rematches use the same matching rules.
export function preparePaintMatches(
  catalog: PaintColor[],
  brand: BrandOption,
  mode: PaintLightnessMode,
  palette: SourceSwatch[],
) {
  const toLab = (paintColor: PaintColor) => ({ paintColor, lab: hexToLab(paintColor.hex) });
  const paintLabs = preparePaintLabs(catalog, brand);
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

export type PaintListScope = "all" | "listed" | "desk";
export type PaintListOptions = {
  title: string; size: string; sheen: string; scope?: PaintListScope;
};
export const PAINT_SHEENS = ["Flat", "Matte", "Eggshell", "Satin", "Semi-Gloss", "High-Gloss"];
export const PAINT_CAN_SIZES = ["Sample (8 oz)", "Quart", "Gallon", "5 Gallon"];
export type OfficialPaintLink = PaintListOptions & { catalog: boolean };

// Share the official palette and selections only. Never forward the page's
// existing workspace ID, a customer's draft, or other query parameters.
export function officialPaintQuery(options: OfficialPaintLink) {
  return new URLSearchParams({
    tab: "official", paint: options.title, list: options.catalog ? "catalog" : options.scope ?? "all",
    sheen: options.sheen, size: options.size,
  }).toString();
}

export function readOfficialPaintLink(params: Pick<URLSearchParams, "get">, names: readonly string[]): OfficialPaintLink | undefined {
  const title = params.get("paint");
  if (!title || !names.includes(title) || params.get("id")) return;
  const list = params.get("list") ?? "all";
  if (list !== "catalog" && list !== "all" && list !== "listed" && list !== "desk") return;
  const sheen = params.get("sheen") ?? "Semi-Gloss";
  const size = params.get("size") ?? "Sample (8 oz)";
  if (!PAINT_SHEENS.includes(sheen) || !PAINT_CAN_SIZES.includes(size)) return;
  return { title, sheen, size, catalog: list === "catalog", scope: list === "catalog" ? "all" : list };
}

// A converted swatch is a purchase decision. On reopen or undo the editor's
// filters can differ from those originally used to pick this exact formula.
function selectedMatches(source: SourceSwatch, byLabel: Map<string, PaintColor>) {
  const paint = source.name && byLabel.get(source.name);
  if (!paint || paint.hex.toLowerCase() !== source.hex.toLowerCase()) return;
  const target = hexToLab(paintSourceHexOf(source));
  const score = (paintColor: PaintColor) => ({
    paintColor, distance: deltaE2000(target, hexToLab(paintColor.hex)),
  });
  const primaryMatch = score(paint);
  const backup = source.paintBackup && byLabel.get(source.paintBackup);
  const backupMatch = backup && backup !== paint ? score(backup) : undefined;
  return {
    primaryMatch,
    backupMatch,
    hasBetterAlternative: Boolean(source.paintLowesWarning && backupMatch &&
      isLowesMatchColor(paint) && !isLowesMatchColor(backupMatch.paintColor) &&
      backupMatch.distance < primaryMatch.distance),
  };
}

export function buildPaintList(
  catalog: PaintColor[],
  palette: SourceSwatch[],
  brand: BrandOption,
  mode: PaintLightnessMode,
) {
  const unmatched = palette.filter((swatch) => !hasSelectedPaint(swatch));
  const search = unmatched.length ? preparePaintMatches(catalog, brand, mode, unmatched) : undefined;
  const byLabel = new Map<string, PaintColor>();
  if (unmatched.length < palette.length) {
    for (const paint of catalog) {
      if (paint.available !== false) byLabel.set(purchaseLabel(paint), paint);
    }
  }
  const groups = new Map<string, PaintListRow[]>();
  for (const [index, source] of palette.entries()) {
    const result = hasSelectedPaint(source) ? selectedMatches(source, byLabel)
      : search && findGroundedPaintMatches(
        source, search.paintLabs, search.fallbackPaintLabs, brand, 2, search.resolvedLightnessMode,
      );
    // Never print a partial list or silently substitute for a missing formula.
    if (!result?.primaryMatch) return [];
    const { primaryMatch, backupMatch, hasBetterAlternative } = result;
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

// Filter whole cans, preserving the original source numbers. A desk list
// never changes the formula to its nearest online alternative.
export function paintListSubset(list: PaintList, scope: PaintListScope = "all"): PaintList {
  if (scope === "all") return list;
  return list.filter(([row]) => isLowesMatchColor(row.primary.paintColor) === (scope === "listed"));
}

function lookupNote(paint: PaintColor) {
  const code = lowesLookupCode(paint);
  if (!code) return "Ask paint desk";
  const alias = lowesAlternateName(paint);
  return "Lowe’s" + (code !== paint.code ? " · Search " + code : "") +
    (alias ? " · " + alias : "") + (verifyLowesChip(paint) ? " · Verify chip" : "");
}

function slots(rows: PaintListRow[]) {
  return rows.map((r) => r.position).join(", ");
}

// Multiple swatches can use the same paint. Show the least similar
// match so the printed or copied list never overstates their similarity.
function groupMatch(distances: number[]) {
  const worst = Math.max(...distances);
  return formatPaintMatchPercent(worst) + (distances.some((d) => d < worst) ? " minimum" : "");
}

export function paintListText(fullList: PaintList, options: PaintListOptions) {
  const list = paintListSubset(fullList, options.scope);
  const desk = options.scope === "desk";
  const allLowes = list.every(([row]) => isLowesMatchColor(row.primary.paintColor));
  const lines = list.map((rows) => {
    const paint = rows[0].primary.paintColor;
    const sample = rows.some((row) => row.checkSample) ? " · Check sample" : "";
    const match = groupMatch(rows.map((r) => r.primary.distance));
    const note = lookupNote(paint);
    return purchaseLabel(paint) + " · #" + slots(rows) + " · " + match + sample +
      (desk || (allLowes && note === "Lowe’s") ? "" : " · " + note);
  });
  return [
    options.title + (desk ? " · Paint desk" : (allLowes ? " · Lowe’s" : "") + " · Paint list"),
    options.sheen + " · " + options.size,
    ...(desk ? ["Check these exact formulas first. Confirm a dried sample before any custom match."] : []),
    ...lines,
  ].join("\n");
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// One entry per paint on 4×6 stock. Keep alternatives separate from the
// shopping list and don't show a common backup for different source shades.
export function paintListHtml(fullList: PaintList, options: PaintListOptions) {
  const list = paintListSubset(fullList, options.scope);
  const desk = options.scope === "desk";
  const perPage = 5;
  const pageCount = Math.ceil(list.length / perPage);
  const pages = [];
  for (let i = 0; i < pageCount; i++) {
    const entries = list.slice(i * perPage, (i + 1) * perPage).map((rows) => {
      const { primary, backup, outside } = rows[0];
      const backups = rows.flatMap((row) => row.backup ? [row.backup] : []);
      const sharedBackup = backup && backups.length === rows.length &&
        backups.every((match) => match.paintColor === backup.paintColor);
      const alternative = sharedBackup && (!options.scope || options.scope === "all")
        ? '<small>' + (outside ? 'Outside Lowe’s' : 'Backup') + ' · ' +
          escapeHtml(purchaseLabel(backup.paintColor)) + ' · ' +
          groupMatch(backups.map((b) => b.distance)) + '</small>'
        : '';
      const match = groupMatch(rows.map((r) => r.primary.distance));
      const check = rows.some((row) => row.checkSample) ? ' · Check sample' : '';
      const index = rows.length > 10 ? rows.length + ' swatches' : '#' + slots(rows);
      return '<li><b>' + escapeHtml(purchaseLabel(primary.paintColor)) + '</b>' +
        '<div>' + index + ' · ' + match + check +
        (desk ? '' : ' · ' + escapeHtml(lookupNote(primary.paintColor))) + '</div>' + alternative + '</li>';
    });
    pages.push('<section><header>EVERWOOD &nbsp; / &nbsp; ' +
      (desk ? 'PAINT DESK' : 'PAINT LIST') + ' <span>' +
      (i + 1) + ' / ' + pageCount + '</span></header><h1>' + escapeHtml(options.title) +
      '</h1><p>' + escapeHtml(options.sheen) + ' · ' + escapeHtml(options.size) +
      (desk ? ' · Check exact formulas first' : '') +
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
