"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Check, Loader2, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import {
  ANY_PAINT_BRAND, LOWES_MATCHES, PAINT_SEARCH_BRANDS, brandDisplayName,
  lowesAlternateName, purchaseLabel, verifyLowesChip, type PaintColor,
} from "@/lib/paint";
import {
  MAX_PAINT_RESULTS,
  paintDeskCandidates,
  paintSearchLabel,
  previousPaintLabel,
  pickerPaintSearch,
} from "@/lib/paintSearch";
import { formatPaintMatchPercent, LOWES_FALLBACK_MIN_DELTA_E } from "@/lib/paintMatch";

const NAMED_PAINT_SEARCH_ID = "named-paint-search";

export function PaintColorPicker({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (hex: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { colors, loaded, error, retry } = usePaintCatalog(open);
  const [chosen, setChosen] = useState<PaintColor>();
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState<string>(ANY_PAINT_BRAND);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus the search as soon as the panel opens, so it's type-to-find.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Different catalog codes can share an RGB value. Retain the exact chip
  // the user chose and avoid assigning a random name to a custom wall.
  const activePaint = chosen?.hex.toLowerCase() === value.toLowerCase() ? chosen : undefined;

  return (
    <div className={className}>
      {/* Disclosure header — keeps the section calm until it's wanted. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={NAMED_PAINT_SEARCH_ID}
        className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/[0.09] bg-white/[0.035] px-3 py-2 text-left shadow-inner shadow-black/15 outline-none backdrop-blur-md transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-amber-100/60"
      >
        <span className="flex items-center gap-2 text-[12px] text-slate-100">
          {activePaint ? (
            <>
              <span
                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/30"
                style={{ backgroundColor: activePaint.hex }}
              />
              <span className="text-slate-200">{activePaint.name}</span>
            </>
          ) : (
            "Match a specific paint color"
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        // Solid dark panel — the surrounding card is translucent glass, so a
        // light wall color would otherwise bleed through and wash the text
        // out. This keeps the suggestions readable over any wall.
        <div
          id={NAMED_PAINT_SEARCH_ID}
          className="mt-2 space-y-2 rounded-2xl border border-white/[0.09] bg-black/35 p-2.5 shadow-inner shadow-black/20 backdrop-blur-md"
        >
          {/* Search + brand filter. */}
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search paint colors"
                placeholder="Name or code"
                className="h-10 w-full rounded-xl border border-white/[0.09] bg-black/30 pl-8 pr-2 text-[12px] text-slate-200 placeholder:text-slate-600 outline-none transition-colors focus:border-amber-100/50 focus:ring-2 focus:ring-amber-100/10"
              />
            </div>
            <select
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              aria-label="Paint brand"
              className="h-10 max-w-[45%] rounded-xl border border-white/[0.09] bg-black/30 px-2 text-[11px] text-slate-300 outline-none transition-colors focus:border-amber-100/50 focus:ring-2 focus:ring-amber-100/10"
            >
              {PAINT_SEARCH_BRANDS.map((b) => (
                <option key={b} value={b} className="bg-stone-900 text-slate-200">
                  {brandDisplayName(b)}
                </option>
              ))}
            </select>
          </div>

          {/* Results. */}
          {error ? (
            <button type="button" onClick={retry} className="p-2 text-xs text-amber-100">
              Couldn’t load the paint catalog. Retry
            </button>
          ) : !loaded ? (
            <div className="flex items-center gap-2 px-1 py-3 text-[12px] text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading paint colors…
            </div>
          ) : !query.trim() && brand === ANY_PAINT_BRAND ? (
            <p className="px-1 py-2 text-[11px] text-slate-400">
              Try a name, current or former code, HEX (#7A8F97) or RGB (122, 143, 151).
            </p>
          ) : (
            <PaintSearchResults
              key={brand + "|" + query}
              colors={colors}
              brand={brand}
              query={query}
              selectedPaint={activePaint}
              onSelect={(paint) => { setChosen(paint); onChange(paint.hex); }}
              compact
            />
          )}
        </div>
      )}
    </div>
  );
}

type PaintSearchResultsProps = {
  colors: PaintColor[];
  brand: string;
  query: string;
  selectedPaint?: PaintColor;
  selectedHex?: string;
  onSelect: (paint: PaintColor) => void;
  compact?: boolean;
};

// Palette, viewer and shared viewer use the same ordering, comparisons and
// pagination. Callers key by query and brand to reset both page and scroll.
export function PaintSearchResults({
  colors,
  brand,
  query,
  selectedPaint,
  selectedHex,
  onSelect,
  compact = false,
}: PaintSearchResultsProps) {
  const [page, setPage] = useState(0);
  const { results, targetHex, reference } = useMemo(
    () => pickerPaintSearch(colors, brand, query),
    [colors, brand, query],
  );
  const start = page * MAX_PAINT_RESULTS;
  const end = Math.min(start + MAX_PAINT_RESULTS, results.length);
  const desk = useMemo(() => brand === LOWES_MATCHES && !targetHex
    ? paintDeskCandidates(colors, query, results) : [], [brand, targetHex, colors, query, results]);
  const guidance = reference ? (
    <p role="status" className="rounded-lg bg-amber-200/10 p-2 text-xs leading-relaxed text-amber-100">
      <b>{reference.name} · {reference.code}</b> is no longer listed at Lowe’s.
      {results.length ? " Closest listed colors below. Confirm the tint and finish before ordering." : " No listed alternatives found."}
    </p>
  ) : desk.length > 0 && (
    <p role="status" className="rounded-lg bg-amber-200/10 p-2 text-xs leading-relaxed text-amber-100">
      {desk.length > 1 ? "Multiple formulas share this name or code." : "This formula isn’t listed at Lowe’s."}
      {desk.map(paint => <b key={purchaseLabel(paint)} className="block py-0.5">{purchaseLabel(paint)}</b>)}
      Ask the paint desk to check the exact code or match a dried sample.
      {results.length > 0 && " The results below are different colors."}
    </p>
  );
  if (!results.length) {
    if (guidance) return guidance;
    return (
      <p role="status" className="px-1 py-3 text-xs text-slate-400">
        {/^(?:#|rgb|\d+\s*,)/i.test(query.trim()) && !targetHex
          ? "Use #7A8F97 or RGB values from 0 to 255, like 122, 143, 151."
          : "No paints match. Try another code or brand."}
      </p>
    );
  }

  const pageButton =
    "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-35";
  return (
    <>
      {guidance}
      {targetHex && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-300">
          <span className="h-5 w-5 rounded-md ring-1 ring-white/25" style={{ backgroundColor: targetHex }} />
          <span className="font-mono text-white">{targetHex}</span>
          <span>Input left · Paint right</span>
          <span>Estimated digital match</span>
        </div>
      )}
      <ul
        key={page}
        className={cn(
          "space-y-0.5 overflow-y-auto overscroll-contain pr-1",
          compact ? "max-h-[min(13rem,34dvh)]" : "max-h-[min(16rem,34dvh)]",
        )}
      >
        {results.slice(start, end).map(({ paintColor: paint, distance }) => {
          const selected = selectedPaint
            ? paint === selectedPaint
            : selectedHex?.toLowerCase() === paint.hex.toLowerCase();
          const former = previousPaintLabel(paint, query);
          const alias = lowesAlternateName(paint);
          const year = paint.collections?.find((s) => s.endsWith(" Color of the Year"));
          return (
            <li key={[paint.brand, paint.code ?? paint.name, paint.hex].join("-")}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(paint)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-xl border px-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sky-300/60",
                  compact ? "py-1.5 text-xs" : "py-2 text-sm",
                  selected
                    ? "border-sky-300/60 bg-sky-500/15"
                    : "border-transparent hover:border-white/15 hover:bg-white/5",
                )}
              >
                <span
                  className={cn("shrink-0 overflow-hidden rounded-md ring-1 ring-white/10", compact ? "h-6 w-6" : "h-8 w-8")}
                  style={{ backgroundColor: paint.hex }}
                >
                  {targetHex && <span className="block h-full w-1/2" style={{ backgroundColor: targetHex }} />}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block break-words text-slate-100">{paint.name}</span>
                  <span className={cn("block text-slate-400", compact ? "text-[10px]" : "text-xs")}>
                    {paintSearchLabel(paint)}
                  </span>
                  {verifyLowesChip(paint) && (
                    <span className="block text-[11px] text-amber-200">
                      {alias && <>Listed as {alias} · </>}Verify chip
                    </span>
                  )}
                  {(former || year) && (
                    <span className="block text-[11px] text-sky-200/80">
                      {former ? "Formerly " + former : year}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[11px] tabular-nums">
                  {distance !== undefined && (
                    <span className={cn("block", distance >= LOWES_FALLBACK_MIN_DELTA_E ? "text-amber-200" : "text-emerald-200")}>
                      {formatPaintMatchPercent(distance)}
                    </span>
                  )}
                  {!compact && (
                    <span className="hidden font-mono text-slate-400 sm:inline">{paint.hex.toUpperCase()}</span>
                  )}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-sky-200" />}
              </button>
            </li>
          );
        })}
      </ul>
      {results.length > MAX_PAINT_RESULTS && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={pageButton} aria-label="Previous paint results"
            disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span role="status" className="text-xs tabular-nums text-slate-300">
            {start + 1}–{end} of {results.length.toLocaleString("en-US")}
          </span>
          <button type="button" className={pageButton} aria-label="Next paint results"
            disabled={end >= results.length} onClick={() => setPage(page + 1)}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
