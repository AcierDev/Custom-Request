"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Check, Loader2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import { PAINT_SEARCH_BRANDS, brandDisplayName, type PaintColor } from "@/lib/paint";
import { paintSearchLabel, previousPaintLabel, searchPaints } from "@/lib/paintSearch";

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
  const [brand, setBrand] = useState<string>("Any");
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus the search as soon as the panel opens, so it's type-to-find.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const results = useMemo(() => searchPaints(colors, brand, query), [colors, query, brand]);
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
                placeholder='Name or code, e.g. "Sea Salt"'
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
          ) : !query.trim() && brand === "Any" ? (
            <p className="px-1 py-2 text-[11px] text-slate-400">
              Search by name or code, including former HGTV codes.
            </p>
          ) : results.length === 0 ? (
            <p className="px-1 py-2 text-[11px] text-slate-400">
              No paints match that.
            </p>
          ) : (
            <ul className="max-h-52 space-y-0.5 overflow-y-auto pr-0.5 no-scrollbar">
              {results.map((c) => {
                const selected = activePaint === c;
                const previous = previousPaintLabel(c, query);
                return (
                  <li key={`${c.brand}-${c.code ?? c.name}-${c.hex}`}>
                    <button
                      type="button"
                      onClick={() => { setChosen(c); onChange(c.hex); }}
                      title={`${brandDisplayName(c.brand)}${c.code ? ` · ${c.code}` : ""} · ${c.hex.toUpperCase()}`}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-100/50",
                        selected
                          ? "border-white/60 bg-white/[0.1]"
                          : "border-transparent hover:border-white/20 hover:bg-white/5"
                      )}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-md ring-1 ring-black/30"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[12px] text-slate-100">
                          {c.name}
                        </span>
                        <span className="block truncate text-[10px] text-slate-400">
                          {paintSearchLabel(c)}
                        </span>
                        {previous && <span className="block text-[10px] text-amber-100">Formerly {previous}</span>}
                      </span>
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-amber-100" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
