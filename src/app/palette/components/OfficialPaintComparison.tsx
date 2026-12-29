"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronLeft, ChevronRight, Download, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import { brandDisplayName, lowesAlternateName, lowesLookupCode, verifyLowesChip } from "@/lib/paint";
import { PaintCodeButton } from "./PaintCodeButton";
import { formatPaintMatchPercent, type PaintMatch } from "@/lib/paintMatch";
import {
  compareOfficialPaints, comparisonCsv, comparisonGroups, customReference, needsSample,
  type ComparisonFilter, type ComparisonRow, type OfficialSource,
} from "@/lib/officialComparison";
import { downloadPaletteFile } from "./paletteDownload";

const PAGE_SIZE = 20;

const HEADINGS = { sherwin: "Sherwin-Williams", best: "Best overall", lowes: "Lowe’s catalog" };

function Match({ match, column, reference }: { match: PaintMatch; column: keyof typeof HEADINGS; reference?: string }) {
  const paint = match.paintColor;
  const sample = needsSample(match);
  const lowes = column === "lowes";
  const code = lowes ? lowesLookupCode(paint) : paint.code;
  const alternateName = lowes && lowesAlternateName(paint);
  return (
    <div role="group" aria-label={HEADINGS[column]}
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 md:grid-cols-[auto_minmax(0,1fr)] md:content-start md:items-start">
      <span aria-hidden data-color-swatch style={{ backgroundColor: paint.hex }} title={paint.hex.toUpperCase()}
        className="size-8 rounded-lg ring-1 ring-inset ring-white/15 lg:size-10" />
      <div className="min-w-0 break-words">
        <span className={column === "sherwin" ? "text-xs font-medium text-sky-200 md:hidden" : "text-xs text-slate-400 md:hidden"}>
          {HEADINGS[column]}
        </span>
        <p className="text-sm font-medium leading-tight text-white">{paint.name}</p>
        {column !== "sherwin" && <p className="mt-0.5 text-xs text-slate-300">{brandDisplayName(paint.brand)}</p>}
        {paint.archived && <p className="text-xs text-slate-300">Archive · Check product</p>}
        {alternateName && <p className="text-xs text-slate-300">Listed as {alternateName}</p>}
        {lowes && verifyLowesChip(paint) && <p className="text-xs text-amber-200">Verify chip</p>}
      </div>
      <div className="flex max-w-28 flex-col items-end text-right md:col-start-2 md:max-w-none md:items-start md:text-left">
        {code && <PaintCodeButton code={code} lowes={lowes} />}
        <span className={sample ? "text-xs font-medium text-amber-200" : "text-xs text-teal-200"}>
          {formatPaintMatchPercent(match.distance)}
          {sample && <span className="block">Check sample</span>}
        </span>
      </div>
      {reference && <div className="col-span-2 col-start-2 md:col-span-1 md:col-start-2">
        <PaintCodeButton code={reference} custom />
      </div>}
    </div>
  );
}

export function OfficialPaintComparison({ palettes }: { palettes: OfficialSource[] }) {
  const [open, setOpen] = useState(false);
  const { colors, loaded, error, retry } = usePaintCatalog(open);
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ComparisonFilter>("all");
  const [page, setPage] = useState(0);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !loaded || rows.length || failed) return;
    const iterator = compareOfficialPaints(colors, palettes);
    const results: ComparisonRow[] = [];
    let timer: number;
    function step() {
      const start = performance.now();
      try {
        do {
          const next = iterator.next();
          if (next.done) {
            setRows(results);
            return;
          }
          results.push(next.value);
        } while (performance.now() - start < 8);
        timer = window.setTimeout(step, 0);
      } catch {
        setFailed(true);
      }
    }
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [colors, loaded, open, rows, palettes, failed]);

  const groups = useMemo(() => comparisonGroups(rows, query), [rows, query]);
  const visible = groups[filter];
  const start = page * PAGE_SIZE;
  const end = Math.min(visible.length, start + PAGE_SIZE);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [page, query, filter, open]);
  return (
    <Dialog open={open} onOpenChange={value => {
      setOpen(value);
      if (!value) { setPage(0); setQuery(""); setFilter("all"); }
    }}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 rounded-xl border border-teal-200/20 bg-teal-200/[.07] px-3 text-sm text-teal-100 hover:bg-teal-200/15">
          <ArrowLeftRight className="size-4" /> Compare paints
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[min(92dvh,48rem)] max-h-[92dvh] max-w-5xl flex-col gap-3 overflow-hidden rounded-2xl border-white/10 bg-[#111827] p-4 sm:p-6 [@media(max-height:540px)]:gap-2 [@media(max-height:540px)]:p-3">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Official paint matches</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-slate-300 sm:text-sm [@media(max-height:540px)]:sr-only">
            Digital matches, lowest first. Confirm the SW product and stock.
            {" "}For other brands, paste the request into “Add a Custom Color” in PRO+ and test a sample.
          </DialogDescription>
        </DialogHeader>
        {error || failed ? (
          <div role="alert" className="py-4 text-center text-sm">Couldn’t compare the complete catalog.
            <Button variant="link" onClick={() => { setFailed(false); retry(); }}>Retry</Button>
          </div>
        ) : !rows.length ? (
          <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm">
            <Loader2 className="size-4 animate-spin" /> Comparing colors…
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row [@media(min-width:510px)_and_(max-height:540px)]:flex-row">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 focus-within:border-sky-300">
                <Search className="size-4 shrink-0 text-slate-400" />
                <input aria-label="Search paint comparisons" type="search" placeholder="Palette, paint, code or hex" value={query}
                  onChange={e => { setQuery(e.target.value); setPage(0); }}
                  className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400 sm:text-sm" />
              </label>
              <select aria-label="Filter paint comparisons" value={filter} onChange={e => { setFilter(e.target.value as ComparisonFilter); setPage(0); }}
                className="h-10 min-w-0 max-w-full rounded-xl border border-white/15 bg-slate-800 px-3 text-sm text-slate-100 sm:h-auto">
                <option value="all">All colors ({groups.all.length})</option>
                <option value="sherwin">Check sample · SW ({groups.sherwin.length})</option>
                <option value="custom">Closer custom references ({groups.custom.length})</option>
                <option value="sample">Check sample · Best ({groups.sample.length})</option>
                <option value="lowes">Check sample · Lowe’s ({groups.lowes.length})</option>
                <option value="outsideLowes">Best code outside Lowe’s ({groups.outsideLowes.length})</option>
              </select>
            </div>
            <div className="hidden grid-cols-[.85fr_1fr_1.1fr_1fr] gap-4 border-b border-white/10 px-2 pb-2 text-xs font-medium text-slate-300 md:grid">
              <span>Original</span><span className="text-sky-200">{HEADINGS.sherwin}</span>
              <span>{HEADINGS.best}</span><span>{HEADINGS.lowes}</span>
            </div>
            <div ref={body} tabIndex={0} aria-label="Paint comparison results" role="region" className="min-h-0 flex-1 divide-y divide-white/10 overflow-y-auto overscroll-contain pr-1">
              {!visible.length && <p role="status" className="py-8 text-center text-sm text-slate-300">No matches. Try a different search or filter.</p>}
              {visible.slice(start, end).map(row => (
                <article key={row.design + row.position} aria-label={row.design + " " + row.position}
                  className="grid grid-cols-1 gap-2.5 py-4 first:pt-1 md:grid-cols-[.85fr_1fr_1.1fr_1fr] md:gap-4 md:px-2">
                  <div className="flex min-w-0 items-center gap-2 md:items-start">
                    <span data-color-swatch aria-hidden className="size-8 shrink-0 rounded-lg ring-1 ring-inset ring-white/15 sm:size-10" style={{ backgroundColor: row.hex }} />
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-1 md:block">
                      <h3 className="text-sm font-semibold text-white">{row.design} #{row.position}</h3>
                      <span className="select-all font-mono text-xs uppercase text-slate-300">{row.hex}</span>
                    </div>
                  </div>
                  <Match match={row.sherwin} column="sherwin" />
                  <Match match={row.best} column="best" reference={customReference(row)} />
                  <Match match={row.lowes} column="lowes" />
                </article>
              ))}
            </div>
            <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-3">
              <Button variant="ghost" aria-label="Download filtered paint comparisons as CSV" disabled={!visible.length}
                className="h-10 gap-1.5 rounded-lg bg-white/5 px-2 text-xs text-sky-100 sm:px-3 sm:text-sm"
                onClick={() => downloadPaletteFile(new Blob([comparisonCsv(visible)], { type: "text/csv;charset=utf-8" }), "everwood-paint-matches.csv")}>
                <Download className="size-4" /> CSV
              </Button>
              <span role="status" className="text-xs tabular-nums text-slate-300">{visible.length ? start + 1 : 0}–{end} of {visible.length}</span>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label="Previous colors" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
                <Button variant="ghost" size="icon" aria-label="Next colors" disabled={end === visible.length} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
