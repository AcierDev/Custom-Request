"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Check, ChevronDown, Clipboard, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import {
  LOWES_MATCHES, VERIFIED_PAINT_COLORS, brandDisplayName, configuredPaintMixAnchors,
  isLowesMatchColor, purchaseLabel, type BrandOption, type PaintColor,
} from "@/lib/paint";
import { findCloserPaintMix } from "@/lib/paintMixOptimizer";
import { DEFAULT_PAINT_MATCH_BRAND, formatPaintMatchPercent, paintPoolLabel } from "@/lib/paintMatch";
import {
  buildPaintList, paintListHtml, paintListText,
  type PaintLightnessMode, type PaintListRow, type SourceSwatch,
} from "@/lib/paintList";
import { toast } from "@/lib/toast";

const SHEENS = ["Flat", "Matte", "Eggshell", "Satin", "Semi-Gloss", "High-Gloss"];
const SIZES = ["Sample (8 oz)", "Quart", "Gallon", "5 Gallon"];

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

function MatchRow({ row, mix }: { row: PaintListRow; mix?: PaletteMix }) {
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
  const same = sourceHex.toLowerCase() === paint.hex.toLowerCase();
  const label = same ? "Same RGB" : row.checkSample ? "Check sample" : "Close";
  const brand = brandDisplayName(paint.brand);
  return (
    <details ref={details} onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="group scroll-mt-9 border-b border-white/10 last:border-0">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-2 px-1 py-2.5 text-sm hover:bg-white/[.035] sm:gap-3 sm:px-3 [&::-webkit-details-marker]:hidden">
        <span className="w-5 shrink-0 text-center text-xs tabular-nums text-slate-400">{row.position}</span>
        <span className="flex h-10 w-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/20 sm:w-20"
          aria-label={"Original " + sourceHex + ", paint " + paint.hex}>
          <span className="flex-1" style={{ backgroundColor: sourceHex }} />
          <span className="flex-1 border-l border-black/10" style={{ backgroundColor: paint.hex }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium leading-snug text-white">{paint.name}</span>
          <span className="block text-xs text-slate-400">
            {brand} {paint.code && <b className="whitespace-nowrap font-medium text-blue-200">{paint.code}</b>}
            {paint.archived && " · Archive"}
            {paint.brand === "Valspar" && !isLowesMatchColor(paint) && " · Dealer"}
          </span>
        </span>
        <span className="shrink-0 text-right text-[11px] tabular-nums sm:text-xs">
          <span className={row.checkSample ? "text-amber-300" : "text-teal-200"}>{formatPaintMatchPercent(primary.distance)}</span>
          <span className="block text-slate-400">{label}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-1 bg-white/[.035] px-3 py-2.5 text-xs leading-relaxed text-slate-300 sm:pl-11">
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
  brand?: BrandOption;
  mode?: PaintLightnessMode;
  children: ReactElement;
};

export function PaintListDialog({
  title, palette, brand: selectedBrand, mode = "independent", children,
}: PaintListProps) {
  const [open, setOpen] = useState(false);
  // The editor already has a brand selector. Official palette cards open
  // this dialog directly, so expose the full catalog there as well.
  const [listBrand, setListBrand] = useState<BrandOption>(DEFAULT_PAINT_MATCH_BRAND);
  const brand = selectedBrand ?? listBrand;
  const [sheen, setSheen] = useState("Semi-Gloss");
  const [size, setSize] = useState("Sample (8 oz)");
  const [copied, setCopied] = useState(false);
  const [checksOnly, setChecksOnly] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { colors, loaded, error, retry } = usePaintCatalog(open);
  const list = useMemo(() =>
    open && loaded ? buildPaintList(colors, palette, brand, mode) : [],
    [open, loaded, colors, palette, brand, mode]);
  // The editor has its own mix controls. For official palettes, only
  // calculate an optional recipe when that specific row is opened.
  const mix = useMemo(() => selectedBrand || !list.length ? undefined : {
    paints: list.map(([row]) => row.primary.paintColor),
    anchors: configuredPaintMixAnchors(colors),
  }, [selectedBrand, list, colors]);
  const rows = list.flat().sort((a, b) => a.position - b.position);
  const checks = rows.filter((row) => row.checkSample);
  const options = { title, sheen, size };
  const saveList = () => {
    const blob = new Blob([paintListText(list, options)], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (title.replace(/[^a-z0-9]+/gi, "-").slice(0, 70) || "Everwood") + "-paint-list.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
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
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setChecksOnly(false); setCopied(false); }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="flex w-[calc(100vw-1.25rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-2xl border-white/15 bg-slate-950 p-0 text-white sm:p-0"
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
        <DialogHeader className="shrink-0 p-4 pr-10 text-left sm:p-5 sm:pr-10">
          <DialogTitle ref={heading} tabIndex={-1} className="truncate text-xl outline-none">
            {title} · Paint list
          </DialogTitle>
          <DialogDescription className={selectedBrand ? "text-xs text-slate-300" : "sr-only"}>
            {paintPoolLabel(brand)} · Single paints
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
                    setChecksOnly(false);
                    setCopied(false);
                  }}
                >
                  {option === LOWES_MATCHES ? "Lowe’s only" : "Best matches"}
                </button>
              ))}
            </div>
          )}
        </DialogHeader>
        {error ? (
          <Button variant="ghost" onClick={retry}>Couldn’t load paints. Retry</Button>
        ) : !list.length ? (
          <p role="status" className="p-5 text-sm">{loaded ? "No matching paints." : "Matching paints…"}</p>
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-y border-white/10 bg-white/[.04] px-4 py-2 text-xs sm:px-5">
              <span>{palette.length} {palette.length === 1 ? "swatch" : "swatches"} · {list.length} distinct {list.length === 1 ? "paint" : "paints"}</span>
              {checks.length > 0 && (
                <button type="button" aria-pressed={checksOnly} onClick={() => setChecksOnly(!checksOnly)}
                  className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-amber-200 hover:bg-amber-300/20">
                  {checksOnly ? "Show all swatches" : "Check samples · " + checks.length}
                </button>
              )}
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4" key={String(checksOnly)}>
              <div className="sticky top-0 flex justify-between gap-1 bg-slate-950 py-2 text-[11px] text-slate-400">
                <span>Original → Paint</span>
                <span>{brand === VERIFIED_PAINT_COLORS && "All brands · "}Estimated match</span>
              </div>
              {(checksOnly ? checks : rows).map((row) => <MatchRow key={row.position} row={row} mix={mix} />)}
            </div>
            <div className="shrink-0 space-y-3 border-t border-white/10 bg-slate-900 p-4 sm:px-5">
              <p className="text-xs text-slate-300">
                {checks.length > 0 && "Bring a physical sample for amber matches. "}
                {mix ? "Expand a color for alternatives. Shopping lists use single paints."
                  : <>Lists include all {list.length} distinct {list.length === 1 ? "paint" : "paints"}.</>}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Sheen", current: sheen, change: setSheen, values: SHEENS },
                  { label: "Can size", current: size, change: setSize, values: SIZES },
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
