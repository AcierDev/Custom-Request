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
  SHERWIN,
  brandDisplayName,
  isLowesMatchColor,
  isSherwinColor,
  isVerifiedPaint,
  sherwinReference,
  type PaintColor,
} from "@/lib/paint";
import { PaintSearchResults } from "@/components/preview/PaintColorPicker";
import { paintSearchLabel } from "@/lib/paintSearch";
import { findClosestPaintMatches, formatPaintMatchPercent, preparePaintLabs } from "@/lib/paintMatch";
import { PaintCodeButton } from "../PaintCodeButton";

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
  // Alternatives are explicit choices. A matching RGB alone never changes
  // the selected manufacturer's code or implies a compatible paint line.
  const alternatives = useMemo(() => {
    if (!selectedPaint) return [];
    const closest = (pool: string) =>
      findClosestPaintMatches(selectedPaint.hex, preparePaintLabs(colors, pool), 1)[0];
    const sw = isSherwinColor(selectedPaint) ? undefined : closest(SHERWIN);
    const lowes = isLowesMatchColor(selectedPaint) ? undefined : closest(LOWES_MATCHES);
    return [
      ...(sw ? [{ label: SHERWIN, match: sw }] : []),
      ...(lowes && lowes.paintColor !== sw?.paintColor ? [{ label: "Lowe’s", match: lowes }] : []),
    ];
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
        <div key={sherwinReference(selectedPaint)}
          className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs leading-snug text-slate-300">
          {isSherwinColor(selectedPaint) ? (
            <>
              <div className="flex flex-wrap items-center gap-x-2">
                <strong className="text-white">{selectedPaint.name}</strong>
                <PaintCodeButton code={sherwinReference(selectedPaint)} />
              </div>
              <p>{selectedPaint.archived && "Archive color. "}Check the paint line and sheen at Sherwin-Williams.</p>
            </>
          ) : isVerifiedPaint(selectedPaint) ? (
            <>
              <p className="font-medium text-white">PRO+ · Add a Custom Color</p>
              <PaintCodeButton code={sherwinReference(selectedPaint)} />
              <p>Confirm the paint line and base with the store. A new match may need a chip.</p>
            </>
          ) : (
            <p>{selectedPaint.name} · {paintSearchLabel(selectedPaint)}. Bring a physical sample for a custom match.</p>
          )}
          {alternatives.length > 0 && (
            <div className="mt-2 border-t border-white/10 pt-1.5">
              <p className="text-[11px] text-slate-400">Alternatives · Estimated digital match</p>
              {alternatives.map(({ label, match: { paintColor, distance } }) => (
                <button key={label} type="button"
                  className="flex min-h-10 w-full items-center gap-2 rounded py-1 text-left hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-sky-300"
                  onClick={() => onSelect(paintColor)}>
                  <span aria-hidden className="size-6 shrink-0 rounded ring-1 ring-white/20" style={{ backgroundColor: paintColor.hex }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-sky-200">Use {label} · {paintColor.code}</span>
                    <span>{paintColor.name}{paintColor.archived && " · Archive"}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatPaintMatchPercent(distance)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {loading ? (
        <div className="flex items-center gap-2 px-1 py-4 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading paint colors…
        </div>
      ) : !query.trim() && brand === ANY_PAINT_BRAND ? (
        <div className="px-1 py-2 text-xs text-slate-400">
          Try SW 2927, a brand and code, #7A8F97 or 122, 143, 151.
          <div className="mt-2 flex flex-wrap items-center gap-x-3">
            <button type="button" className="min-h-9 rounded-lg bg-sky-300/10 px-2.5 font-medium text-sky-200 hover:bg-sky-300/20" onClick={() => onBrandChange(SHERWIN)}>
              Browse Sherwin-Williams
            </button>
            <button type="button" className="min-h-9 text-slate-300 hover:underline" onClick={() => onBrandChange(LOWES_MATCHES)}>
              Browse Lowe’s
            </button>
          </div>
        </div>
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
