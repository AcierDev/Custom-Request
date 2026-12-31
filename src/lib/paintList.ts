import {
  HGTV_HOME,
  LOWES_WITH_FALLBACK,
  SHERWIN,
  VERIFIED_PAINT_COLORS,
  isLowesMatchColor,
  isRetiredPaint,
  isSherwinColor,
  lowesAlternateName,
  lowesLookupCode,
  sherwinReference,
  sherwinSatinLine,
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
  /** Exists only for an automatic match with a verified Lowe’s counterpart. */
  lowesEquivalent?: PaintColor;
  outside: boolean;
  checkSample: boolean;
};

export type PaintListScope = "all" | "native" | "custom" | "listed" | "desk";
export type PaintListOptions = {
  title: string; size: string; sheen: string; scope?: PaintListScope;
  sherwin?: boolean;
  catalog?: boolean;
};
export const PAINT_SHEENS = ["Flat", "Matte", "Eggshell", "Satin", "Semi-Gloss", "High-Gloss"];
export const PAINT_CAN_SIZES = ["Sample (8 oz)", "Quart", "Gallon", "5 Gallon"];
export type OfficialPaintLink = PaintListOptions & { catalog: boolean };

// Share the official palette and selections only. Never forward the page's
// existing workspace ID, a customer's draft, or other query parameters.
export function officialPaintQuery(options: OfficialPaintLink) {
  const scope = options.scope ?? "all";
  const list = options.catalog ? "catalog" : options.sherwin && scope === "all" ? "sherwin" : scope;
  return new URLSearchParams({
    tab: "official", paint: options.title, list,
    sheen: options.sheen, size: options.size,
  }).toString();
}

export function readOfficialPaintLink(params: Pick<URLSearchParams, "get">, names: readonly string[]): OfficialPaintLink | undefined {
  const title = params.get("paint");
  if (!title || !names.includes(title) || params.get("id")) return;
  const list = params.get("list") ?? "sherwin";
  const sheen = params.get("sheen") ?? "Satin";
  const size = params.get("size") ?? "Gallon";
  if (!PAINT_SHEENS.includes(sheen) || !PAINT_CAN_SIZES.includes(size)) return;
  if (list === "sherwin") return { title, sheen, size, catalog: false, sherwin: true, scope: "all" };
  if (list !== "catalog" && list !== "all" && list !== "listed" && list !== "desk" &&
      list !== "native" && list !== "custom") return;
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

// A tie can now prefer a native code such as SW 6048 over HGSW6048.
// Preserve the earlier Lowe’s list only when the current catalog confirms
// the same four digits, name, published RGB and Lowe’s eligibility. Archives
// and codes explicitly chosen by the user never use this projection.
function lowesCounterpart(paint: PaintColor, hgtvByCode: Map<string, PaintColor>) {
  if (!isSherwinColor(paint) || paint.archived || isLowesMatchColor(paint)) return;
  const candidate = hgtvByCode.get("HG" + sherwinReference(paint).replace(" ", ""));
  if (candidate && candidate.name.trim().toLowerCase() === paint.name.trim().toLowerCase() &&
      candidate.hex.toLowerCase() === paint.hex.toLowerCase()) return candidate;
}

function groupByCan(rows: PaintListRow[]) {
  const groups = new Map<string, PaintListRow[]>();
  for (const row of rows) {
    const paint = row.primary.paintColor;
    // Distinct counter formulas can share a screen RGB.
    const key = JSON.stringify([paint.brand, paint.code ?? [paint.name, paint.hex]]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values());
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
  const hgtvByCode = new Map<string, PaintColor>();
  const hasSelections = unmatched.length < palette.length;
  const checkCounterparts = brand === VERIFIED_PAINT_COLORS && unmatched.length > 0;
  if (hasSelections || checkCounterparts) {
    for (const paint of catalog) {
      if (hasSelections && !isRetiredPaint(paint)) byLabel.set(purchaseLabel(paint), paint);
      if (checkCounterparts && paint.brand === HGTV_HOME && !paint.archived && isLowesMatchColor(paint)) {
        hgtvByCode.set(lowesLookupCode(paint)!, paint);
      }
    }
  }
  const rows: PaintListRow[] = [];
  for (const [index, source] of palette.entries()) {
    const result = hasSelectedPaint(source) ? selectedMatches(source, byLabel)
      : search && findGroundedPaintMatches(
        source, search.paintLabs, search.fallbackPaintLabs, brand, 2, search.resolvedLightnessMode,
      );
    // Never print a partial list or silently substitute for a missing formula.
    if (!result?.primaryMatch) return [];
    const { primaryMatch, backupMatch, hasBetterAlternative } = result;
    const paint = primaryMatch.paintColor;
    const equivalent = checkCounterparts && !hasSelectedPaint(source) && source.name !== purchaseLabel(paint)
      ? lowesCounterpart(paint, hgtvByCode) : undefined;
    rows.push({
      position: index + 1,
      sourceHex: paintSourceHexOf(source),
      primary: primaryMatch,
      backup: backupMatch,
      ...(equivalent ? { lowesEquivalent: equivalent } : {}),
      outside: hasBetterAlternative,
      checkSample: primaryMatch.distance >= LOWES_FALLBACK_MIN_DELTA_E,
    });
  }
  return groupByCan(rows);
}

export type PaintList = ReturnType<typeof buildPaintList>;

export function usesMixedSatinLines(list: PaintList, options: PaintListOptions): boolean {
  if (options.catalog || options.scope === "listed" || options.scope === "desk" ||
    options.sheen !== "Satin" || options.size !== "Gallon") return false;
  const lines = list.map(([row]) => sherwinSatinLine(row.primary.paintColor)).filter(Boolean);
  return new Set(lines).size > 1;
}

export const SATIN_COMPARISON_NOTE = "Satin varies by paint line. Compare dried samples in side light.";

// Keep the original source positions and never replace a primary match on
// the best list. Only the legacy Lowe’s list uses verified HG counterparts.
export function paintListSubset(list: PaintList, scope: PaintListScope = "all"): PaintList {
  if (scope === "all") return list;
  if (scope === "native" || scope === "custom") {
    return list.filter(([row]) => isSherwinColor(row.primary.paintColor) === (scope === "native"));
  }
  const selected: PaintListRow[] = [];
  for (const group of list) {
    const paint = group[0].primary.paintColor;
    const equivalent = group.every(row => row.lowesEquivalent) ? group[0].lowesEquivalent : undefined;
    if ((isLowesMatchColor(paint) || !!equivalent) !== (scope === "listed")) continue;
    for (const row of group) {
      selected.push(equivalent ? { ...row, primary: { ...row.primary, paintColor: equivalent } } : row);
    }
  }
  return groupByCan(selected);
}

function lookupNote(paint: PaintColor) {
  const code = lowesLookupCode(paint);
  if (!code) return "Ask paint desk";
  return [
    code !== paint.code ? "Search " + code : "",
    lowesAlternateName(paint),
    verifyLowesChip(paint) ? "Verify chip" : "",
  ].filter(Boolean).join(" · ");
}

// A native SW code can also appear at Lowe’s. Route each export by the
// chosen ordering workflow, even for a list of entirely dual-listed colors.
function orderFormat(options: PaintListOptions) {
  const desk = options.scope === "desk";
  const lowes = desk || options.scope === "listed" || !!options.catalog;
  const seller = lowes ? "Lowe’s" : SHERWIN;
  const heading = desk ? "Paint desk" : options.scope === "custom" ? "PRO+ custom requests"
    : options.scope === "native" ? "SW codes" : "Paint list";
  const satinGallon = options.sheen === "Satin" && options.size === "Gallon";
  function details(paint: PaintColor) {
    if (lowes) return { label: purchaseLabel(paint), note: desk ? "" : lookupNote(paint) };
    const reference = sherwinReference(paint);
    if (!isSherwinColor(paint)) return { label: reference, note: "PRO+ custom · Verify base and sample" };
    const label = reference + " " + paint.name + (paint.archived ? " · Archive" : "");
    const line = satinGallon ? sherwinSatinLine(paint) : undefined;
    return { label, note: line ?? "Check product line" };
  }
  return { desk, lowes, seller, heading, details };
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
  const { desk, lowes, seller, heading, details } = orderFormat(options);
  const lines = list.map((rows) => {
    const { label, note } = details(rows[0].primary.paintColor);
    const sample = rows.some((row) => row.checkSample) ? " · Check sample" : "";
    const match = groupMatch(rows.map((r) => r.primary.distance));
    return label + " · #" + slots(rows) + " · " + match + sample + (note ? " · " + note : "");
  });
  return [
    options.title + " · " + seller + " · " + heading,
    options.sheen + " · " + options.size,
    ...(desk ? ["Check these exact formulas first. Confirm a dried sample before any custom match."] : []),
    ...(!lowes ? ["Confirm tint compatibility and store stock before ordering."] : []),
    ...(usesMixedSatinLines(list, options) ? [SATIN_COMPARISON_NOTE] : []),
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
  const { desk, lowes, seller, heading, details } = orderFormat(options);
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
        ? '<small>' + (lowes && outside ? 'Outside Lowe’s' : 'Backup') + ' · ' +
          escapeHtml(purchaseLabel(backup.paintColor)) + ' · ' +
          groupMatch(backups.map((b) => b.distance)) + '</small>'
        : '';
      const { label, note } = details(primary.paintColor);
      const match = groupMatch(rows.map((r) => r.primary.distance));
      const check = rows.some((row) => row.checkSample) ? ' · Check sample' : '';
      const index = rows.length > 10 ? rows.length + ' swatches' : '#' + slots(rows);
      return '<li><b>' + escapeHtml(label) + '</b>' +
        '<div>' + index + ' · ' + match + check +
        (note ? ' · ' + escapeHtml(note) : '') + '</div>' + alternative + '</li>';
    });
    pages.push('<section><header>EVERWOOD &nbsp; / &nbsp; ' +
      seller + ' <span>' +
      (i + 1) + ' / ' + pageCount + '</span></header><h1>' + escapeHtml(options.title) +
      '</h1><p>' + escapeHtml(options.sheen) + ' · ' + escapeHtml(options.size) +
      ' · ' + heading + (desk ? ' · Verify code' : !lowes ? ' · Verify stock' : '') +
      '</p><ul>' + entries.join("") + '</ul>' +
      (usesMixedSatinLines(list, options) ? '<small>' + SATIN_COMPARISON_NOTE + '</small>' : '') +
      '</section>');
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Everwood · Paint list</title>
    <style>
      @page { size:4in 6in; margin:0 }
      * { box-sizing:border-box; margin:0; padding:0 }
      body { width:4in; color:black; font:8pt/1.15 Arial,sans-serif }
      section { padding:0.2in; break-after:page }
      section:last-child { break-after:auto }
      header { letter-spacing:1pt; font-weight:bold }
      span { float:right }
      h1 { font-size:13pt; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin:4pt 0 }
      p { font-size:9pt; margin-bottom:4pt }
      li { list-style:none; padding:4pt 0; border-top:1px solid; break-inside:avoid; overflow-wrap:anywhere }
      b { font-size:9.5pt }
      div { margin:1pt 0 }
      small { font-size:7.5pt }
    </style><body>${pages.join("")}</body></html>`;
}
