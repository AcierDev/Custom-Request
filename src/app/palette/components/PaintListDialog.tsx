"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Check, ChevronDown, Clipboard, Download, Link2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import {
  LOWES_MATCHES, VERIFIED_PAINT_COLORS, brandDisplayName, configuredPaintMixAnchors,
  isLowesMatchColor, lowesAlternateName, lowesLookupCode, purchaseLabel, verifyLowesChip,
  type BrandOption, type PaintColor,
} from "@/lib/paint";
import { findCloserPaintMix } from "@/lib/paintMixOptimizer";
import { DEFAULT_PAINT_MATCH_BRAND, formatPaintMatchPercent, paintPoolLabel } from "@/lib/paintMatch";
import {
  buildPaintList, hasSelectedPaint, paintListHtml, paintListSubset, paintListText, officialPaintQuery,
  PAINT_SHEENS, PAINT_CAN_SIZES, type OfficialPaintLink,
  type PaintLightnessMode, type PaintListRow, type PaintListScope, type SourceSwatch,
} from "@/lib/paintList";
import { toast } from "@/lib/toast";
import { PaintCodeButton } from "./PaintCodeButton";
import { downloadPaletteFile } from "./paletteDownload";

function printLabels(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;bottom:0;right:0";
  frame.onload = () => {
    const target = frame.contentWindow;
    if (!target) return;
    target.addEventListener("afterprint", () => frame.remove(), { once: true });
    // Some mobile print sheets don't send afterprint.
    window.setTimeout(() => frame.remove(), 120000);
    target.focus();
    target.print();
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}

type PaletteMix = { paints: PaintColor[]; anchors: PaintColor[] };

function MatchRow({ row, mix, best }: { row: PaintListRow; mix?: PaletteMix; best?: PaintListRow }) {
  const { primary, sourceHex, backup } = row;
  const [expanded, setExpanded] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const recipe = useMemo(() => expanded && mix
    ? findCloserPaintMix(sourceHex, primary, mix.paints, mix.anchors)
    : undefined, [expanded, mix, sourceHex, primary]);
  useEffect(() => {
    if (expanded) details.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);
  const paint = primary.paintColor;
  const lookup = lowesLookupCode(paint);
  const alternateName = lowesAlternateName(paint);
  const closer = best && best.primary.distance < primary.distance &&
    !isLowesMatchColor(best.primary.paintColor) ? best.primary : undefined;
  const brand = brandDisplayName(paint.brand);
  return (
    <details ref={details} onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="group scroll-mt-9 border-b border-white/10 last:border-0">
      <summary className="grid min-h-16 cursor-pointer list-none grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 px-1 py-2.5 text-sm hover:bg-white/[.035] sm:gap-x-3 sm:px-3 [&::-webkit-details-marker]:hidden">
        <span className="w-5 shrink-0 text-center text-xs tabular-nums text-slate-400">{row.position}</span>
        <span className="flex h-10 w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/20 max-[360px]:w-8 sm:w-20"
          aria-label={"Original " + sourceHex + ", paint " + paint.hex}>
          <span className="flex-1" style={{ backgroundColor: sourceHex }} />
          <span className="flex-1 border-l border-black/10" style={{ backgroundColor: paint.hex }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium leading-snug text-white">{paint.name}</span>
          <span className="block text-xs text-slate-400">
            {brand} {paint.code && <b className="whitespace-nowrap font-medium text-blue-200">{paint.code}</b>}
            {paint.archived && " · Archive"}
          </span>
        </span>
        <span className="shrink-0 text-right text-[11px] tabular-nums sm:text-xs">
          <span className={row.checkSample ? "text-amber-300" : "text-teal-200"}>{formatPaintMatchPercent(primary.distance)}</span>
          <span className={lookup ? "block text-slate-300" : "block text-amber-200"}>
            {lookup ? "Lowe’s" : "Ask desk"}
          </span>
          {row.checkSample && <span className="block text-amber-300">Check sample</span>}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
        {closer && (
          <span className="col-start-2 col-end-6 text-xs leading-snug text-amber-200 sm:col-start-3">
            Ask desk · {closer.paintColor.code} {closer.paintColor.name} · {formatPaintMatchPercent(closer.distance)}
          </span>
        )}
      </summary>
      <div className="space-y-1 bg-white/[.035] px-3 py-2.5 text-xs leading-relaxed text-slate-300 sm:pl-11">
        {lookup ? (
          <p>Search Lowe’s for <PaintCodeButton code={lookup} lowes />
            {alternateName && <> · Listed as {alternateName}</>}
            {verifyLowesChip(paint) && " Check the physical chip before tinting."}
          </p>
        ) : (
          <p>
            {paint.archived && "Sherwin-Williams archive color. "}
            Lowe’s doesn’t list {paint.code ? <PaintCodeButton code={paint.code} /> : "this color"} online.
            Ask the desk to check the formula or match a dried sample.
          </p>
        )}
        {closer && (
          <p className="text-amber-100">
            {purchaseLabel(closer.paintColor)}. Choose Best matches to save the paint desk list.
          </p>
        )}
        <p>Original {sourceHex.toUpperCase()} → Paint {paint.hex.toUpperCase()}</p>
        {backup && <p>
          <span className={row.outside ? "text-amber-200" : "text-slate-400"}>
            {row.outside ? "Closer outside Lowe’s" : "Backup"}
          </span>
          {" · "}{purchaseLabel(backup.paintColor)} · {formatPaintMatchPercent(backup.distance)}
        </p>}
        {recipe && (
          <div className="space-y-1 rounded-lg bg-violet-400/10 p-2">
            <p className="font-medium text-violet-200">
              Optional mix · {formatPaintMatchPercent(recipe.deltaE)}
            </p>
            {recipe.components.map(({ parts, paintColor }) => (
              <p key={purchaseLabel(paintColor)}>
                <b>{parts} {parts === 1 ? "part" : "parts"}</b> · {purchaseLabel(paintColor)}
              </p>
            ))}
            <p className="text-slate-400">Digital estimate. Test a small batch first.</p>
          </div>
        )}
      </div>
    </details>
  );
}

type PaintListProps = {
  title: string;
  palette: SourceSwatch[];
  initialList?: OfficialPaintLink;
  brand?: BrandOption;
  mode?: PaintLightnessMode;
  children: ReactElement;
};

export function PaintListDialog({
  title, palette, initialList, brand: selectedBrand, mode = "independent", children,
}: PaintListProps) {
  const [open, setOpen] = useState(!!initialList);
  // The editor already has a brand selector. Official palette cards open
  // this dialog directly, so expose the full catalog there as well.
  const [listBrand, setListBrand] = useState<BrandOption>(initialList?.catalog ? LOWES_MATCHES : DEFAULT_PAINT_MATCH_BRAND);
  const brand = selectedBrand ?? listBrand;
  const [sheen, setSheen] = useState(initialList?.sheen ?? "Semi-Gloss");
  const [size, setSize] = useState(initialList?.size ?? "Sample (8 oz)");
  const [copied, setCopied] = useState(false);
  const [checksOnly, setChecksOnly] = useState(false);
  const [scope, setScope] = useState<PaintListScope>(initialList?.scope ?? "all");
  const heading = useRef<HTMLHeadingElement>(null);
  const { colors, loaded, error, retry } = usePaintCatalog(open);
  const selectedCount = palette.filter(hasSelectedPaint).length;
  const allSelected = selectedCount > 0 && selectedCount === palette.length;
  const bestList = useMemo(() => open && loaded && !selectedBrand
    ? buildPaintList(colors, palette, VERIFIED_PAINT_COLORS, mode) : [],
    [open, loaded, selectedBrand, colors, palette, mode]);
  const list = useMemo(() => !open || !loaded ? []
    : !selectedBrand && brand === VERIFIED_PAINT_COLORS ? bestList
    : buildPaintList(colors, palette, brand, mode),
    [open, loaded, selectedBrand, bestList, colors, palette, brand, mode]);
  const bestByPosition = new Map(bestList.flat().map(row => [row.position, row]));
  // The editor has its own mix controls. For official palettes, only
  // calculate an optional recipe when that specific row is opened.
  const mix = useMemo(() => selectedBrand || !list.length ? undefined : {
    paints: list.map(([row]) => row.primary.paintColor),
    anchors: configuredPaintMixAnchors(colors),
  }, [selectedBrand, list, colors]);
  const listed = paintListSubset(list, "listed").length;
  const desk = list.length - listed;
  const canFilter = (listed > 0 && desk > 0) || scope !== "all";
  const visibleList = paintListSubset(list, scope);
  const rows = visibleList.flat().sort((a, b) => a.position - b.position);
  const checks = rows.filter((row) => row.checkSample);
  const review = checksOnly && checks.length > 0;
  const options = { title, sheen, size, scope };
  const copyLink = async () => {
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.search = officialPaintQuery({ ...options, catalog: brand === LOWES_MATCHES });
      await navigator.clipboard.writeText(url.href);
      toast.success("Link copied. It opens these settings with the latest matches.");
    } catch {
      toast.error("Couldn’t copy a link. Download the list instead.");
    }
  };
  const switchScope = (next: PaintListScope) => {
    setScope(next);
    setChecksOnly(false);
    setCopied(false);
  };
  const saveList = () => {
    const blob = new Blob([paintListText(list, options)], { type: "text/plain;charset=utf-8" });
    const suffix = scope === "desk" ? "paint-desk" : scope === "listed" ? "lowes-listed" : "paint-list";
    downloadPaletteFile(blob, (title.replace(/[^a-z0-9]+/gi, "-").slice(0, 70) || "Everwood") + "-" + suffix + ".txt");
  };
  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(paintListText(list, options));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Clipboard unavailable. Use Download to save the paint list.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); switchScope("all"); }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1.25rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-2xl border-white/15 bg-slate-950 p-0 text-white sm:p-0 [@media(max-height:540px)]:overflow-y-auto"
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
        <DialogHeader className="shrink-0 px-4 py-3 text-left sm:px-5 sm:py-4">
          <div className="flex items-center gap-1 pr-6">
            <DialogTitle ref={heading} tabIndex={-1} className="min-w-0 flex-1 truncate text-xl outline-none">
              {title} · Paint list
            </DialogTitle>
            {!selectedBrand && visibleList.length > 0 && (
              <button type="button" aria-label="Copy link to this paint list" title="Copy link to this paint list"
                onClick={copyLink} className="grid size-9 shrink-0 place-items-center rounded-lg text-sky-200 hover:bg-white/10">
                <Link2 className="size-4" />
              </button>
            )}
          </div>
          <DialogDescription className={selectedBrand ? "text-xs text-slate-300" : "sr-only"}>
            {allSelected ? "Single paints shown on your palette"
              : selectedCount ? `Palette paints · ${paintPoolLabel(brand)} for unmatched colors`
              : `${paintPoolLabel(brand)} · Single paints`}
          </DialogDescription>
          {!selectedBrand && (
            <div role="group" aria-label="Paint selection" className="flex rounded-lg bg-white/5 p-1 text-xs">
              {([VERIFIED_PAINT_COLORS, LOWES_MATCHES] as const).map(option => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === brand}
                  className="min-h-9 flex-1 rounded-md px-2 font-medium text-slate-300 hover:text-white aria-pressed:bg-blue-600 aria-pressed:text-white"
                  onClick={() => {
                    setListBrand(option);
                    switchScope("all");
                  }}
                >
                  {option === LOWES_MATCHES ? "Lowe’s catalog" : "Best matches"}
                </button>
              ))}
            </div>
          )}
        </DialogHeader>
        {error ? (
          <Button variant="ghost" onClick={retry}>Couldn’t load paints. Retry</Button>
        ) : !list.length ? (
          <p role="status" className="p-5 text-sm">
            {!loaded ? "Matching paints…" : selectedCount
              ? `A palette paint couldn’t be verified. Close this list and choose “${allSelected ? "Refresh matches" : "Rematch all"}” to update the palette before printing.`
              : "No matching paints."}
          </p>
        ) : !visibleList.length ? (
          <div role="status" className="p-5 text-sm">
            No colors match this filter in the current catalog.
            <Button variant="link" onClick={() => switchScope("all")}>Show all colors</Button>
          </div>
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-y border-white/10 bg-white/[.04] px-3 py-2 text-xs sm:px-5">
              {canFilter ? (
                <div role="group" aria-label="Filter paint list" className="flex flex-wrap gap-1">
                  {([["all", "All", list.length], ["listed", "Lowe’s", listed], ["desk", "Paint desk", desk]] as const)
                    .map(([key, name, count]) => (
                      <button key={key} type="button" aria-pressed={key === scope} disabled={!count}
                        onClick={() => switchScope(key)}
                        className="min-h-8 rounded-full px-2 text-slate-300 hover:bg-white/10 aria-pressed:bg-slate-700 aria-pressed:text-white sm:px-2.5">
                        {name} · {count}
                      </button>
                    ))}
                </div>
              ) : (
                <span>{palette.length} {palette.length === 1 ? "swatch" : "swatches"} · {list.length} distinct {list.length === 1 ? "paint" : "paints"}</span>
              )}
              {checks.length > 0 && (
                <button type="button" aria-pressed={review} onClick={() => setChecksOnly(!review)}
                  className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-amber-200 hover:bg-amber-300/20">
                  {review ? "Show all swatches" : "Check samples · " + checks.length}
                </button>
              )}
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 [@media(max-height:540px)]:shrink-0 [@media(max-height:540px)]:overflow-visible" key={brand + scope + review}>
              <div className="sticky top-0 flex justify-between gap-1 bg-slate-950 py-2 text-[11px] text-slate-400">
                <span>Original → Paint</span>
                <span>Estimated match</span>
              </div>
              {(review ? checks : rows).map((row) => <MatchRow key={row.position} row={row}
                best={bestByPosition.get(row.position)} mix={scope === "all" ? mix : undefined} />)}
            </div>
            <div className="shrink-0 space-y-2 border-t border-white/10 bg-slate-900 px-4 py-3 sm:px-5">
              <p className="text-xs text-slate-300">
                {review ? <>Exports include all {visibleList.length} paints in this list. Check flagged colors with a physical sample.</>
                  : scope === "desk" ? "Only desk requests will be saved. Ask for the exact formula or bring a dried sample."
                  : scope === "listed" ? "Only listed matches will be saved. Expand a color for its Lowe’s search code."
                  : !selectedBrand && brand === LOWES_MATCHES ? "Includes Valspar, HGTV Home and listed Sherwin-Williams codes. Desk suggestions won’t be added."
                  : canFilter ? "Choose Lowe’s or Paint desk to save separate lists. Expand a color for details."
                  : "Check physical samples before tinting. Expand a color for details."}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Sheen", current: sheen, change: setSheen, values: PAINT_SHEENS },
                  { label: "Can size", current: size, change: setSize, values: PAINT_CAN_SIZES },
                ].map(({ label, current, change, values }) => (
                  <label className="space-y-1 text-xs text-slate-400" key={label}>
                    {label}
                    <select value={current} onChange={(e) => { change(e.target.value); setCopied(false); }}
                      className="block h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-sm text-white">
                      {values.map((v) => <option key={v}>{v}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button onClick={copyList} className="flex-1 gap-1 bg-slate-800 px-2 text-white hover:bg-slate-700">
                  {copied ? <Check /> : <Clipboard />} {copied ? "Copied" : "Copy list"}
                </Button>
                <Button onClick={saveList} aria-label="Download paint list" title="Download paint list"
                  className="gap-1 bg-slate-800 px-3 text-white hover:bg-slate-700">
                  <Download /><span className="hidden sm:inline">Download</span>
                </Button>
                <Button onClick={() => printLabels(paintListHtml(list, options))}
                  className="flex-1 gap-1 bg-blue-600 px-2 text-white hover:bg-blue-500">
                  <Printer /> Print 4×6
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
