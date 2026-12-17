"use client";

import { useMemo } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ANY_PAINT_BRAND,
  PAINT_SEARCH_BRANDS,
  LOWES_MATCHES,
  brandDisplayName,
  isLowesMatchColor,
  type PaintColor,
} from "@/lib/paint";
import { PaintSearchResults } from "@/components/preview/PaintColorPicker";
import { paintSearchLabel } from "@/lib/paintSearch";
import { findClosestPaintMatches, formatPaintMatchDeltaE } from "@/lib/paintMatch";
import { hexToLab } from "@/lib/paintMixSimulator";

type PaintColorSearchProps = {
  colors: PaintColor[];
  loading: boolean;
  query: string;
  brand: string;
  selectedPaint?: PaintColor;
  selectedHex?: string;
  onQueryChange: (query: string) => void;
  onBrandChange: (brand: string) => void;
  onSelect: (color: PaintColor) => void;
};

export function PaintColorSearch({
  colors,
  loading,
  query,
  brand,
  selectedHex,
  selectedPaint,
  onQueryChange,
  onBrandChange,
  onSelect,
}: PaintColorSearchProps) {
  const nearest = useMemo(() => {
    if (!selectedPaint || isLowesMatchColor(selectedPaint)) return;
    const labs = colors.filter(isLowesMatchColor).map((paintColor) => ({
      paintColor, lab: hexToLab(paintColor.hex),
    }));
    return findClosestPaintMatches(selectedPaint.hex, labs, 1)[0];
  }, [colors, selectedPaint]);

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Name or code, HEX or RGB"
            aria-label="Search paint colors"
            autoFocus
            className="h-10 border-white/10 bg-gray-800/60 pl-9 text-white placeholder:text-slate-500"
          />
        </div>
        <Select value={brand} onValueChange={onBrandChange}>
          <SelectTrigger
            aria-label="Paint brand"
            className="h-10 w-full border-white/10 bg-gray-800/60 text-slate-200 sm:w-40"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="border-white/10 bg-gray-950 text-slate-100">
            {PAINT_SEARCH_BRANDS.map((brandOption) => (
              <SelectItem key={brandOption} value={brandOption}>
                {brandOption === ANY_PAINT_BRAND ? "Any brand" : brandDisplayName(brandOption)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectedPaint && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-slate-300">
          <p className="font-medium text-white">{selectedPaint.name} · {paintSearchLabel(selectedPaint)}</p>
          {nearest && (
            <button type="button" className="mt-2 flex w-full items-center gap-2 text-left text-sky-200 hover:underline"
              onClick={() => onSelect(nearest.paintColor)}>
              <span className="h-5 w-5 shrink-0 rounded" style={{ backgroundColor: nearest.paintColor.hex }} />
              Use closest Lowe’s color · {nearest.paintColor.name} {nearest.paintColor.code} · ΔE {formatPaintMatchDeltaE(nearest.distance)}
            </button>
          )}
          {selectedPaint.archived && (
            <p className="mt-1">Sherwin-Williams sells this archive color as paint or a Color to Go sample.</p>
          )}
          {selectedPaint.available === false && (
            <p className="mt-1">This code is off the current wall. Bring a physical sample for a custom match.</p>
          )}
        </div>
      )}
      {loading ? (
        <div className="flex items-center gap-2 px-1 py-4 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading paint colors…
        </div>
      ) : !query.trim() && brand === ANY_PAINT_BRAND ? (
        <p className="px-1 py-3 text-xs text-slate-400">
          Try a name, current or former code, #7A8F97 or 122, 143, 151.{" "}
          <button type="button" className="font-medium text-sky-200 hover:underline" onClick={() => onBrandChange(LOWES_MATCHES)}>
            Browse Lowe’s colors
          </button>
        </p>
      ) : (
        <PaintSearchResults
          key={brand + "|" + query}
          colors={colors}
          brand={brand}
          query={query}
          selectedHex={selectedHex}
          selectedPaint={selectedPaint}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}
