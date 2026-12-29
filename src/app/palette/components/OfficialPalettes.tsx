"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Box, Check, Copy, Download, PaintBucket, Pencil, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PaletteLoadConfirmDialog } from "@/components/PaletteLoadConfirmDialog";
import { usePaletteLoadConfirm } from "@/hooks/usePaletteLoadConfirm";
import { useCustomStore } from "@/store/customStore";
import { ItemDesigns } from "@/typings/types";
import { DESIGN_COLORS, DESIGN_IMAGES } from "@/typings/color-maps";
import { toast } from "@/lib/toast";
import { readOfficialPaintLink } from "@/lib/paintList";
import { PaintListDialog } from "./PaintListDialog";
import { downloadPaletteFile } from "./paletteDownload";
import { OfficialPaintComparison } from "./OfficialPaintComparison";

const palettes = Object.values(ItemDesigns)
  .filter((design) => design !== ItemDesigns.Custom)
  .map((design) => {
    const colors = Object.values(DESIGN_COLORS[design]);
    const search = [design, ...colors.flatMap(c => [c.name, c.hex])].join(" ").toLowerCase();
    return { design, colors, search };
  });
type OfficialPalette = typeof palettes[number];

function PaletteExport({ design, colors }: OfficialPalette) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<"JSON" | "CSV" | null>(null);
  const filename = design.replace(/\s+/g, "-").toLowerCase() + "-official";
  const swatches = colors.map(({ name, hex }) => ({ hex, name: name || "" }));
  const formats = {
    JSON: JSON.stringify(swatches, null, 2),
    CSV: swatches.map(c => `${c.hex}, ${c.name || c.hex}`).join("\n"),
  };

  async function copy(format: keyof typeof formats) {
    try {
      await navigator.clipboard.writeText(formats[format]);
      setCopied(format);
    } catch {
      toast.error("Select the text below and copy it manually.");
      setCopied(null);
    }
  }

  function downloadPalette() {
    const json = JSON.stringify({
      version: "1.0.0", format: "palette", name: design, type: "official",
      created: new Date().toISOString(), colors: swatches,
    }, null, 2);
    downloadPaletteFile(new Blob([json], { type: "application/json" }), filename + ".palette");
    setOpen(false);
  }

  // Draw only the swatches, without rasterizing DOM or mounting an off-screen
  // layout. Integer boundaries prevent seams between adjacent colors.
  function downloadImage() {
    const canvas = document.createElement("canvas");
    const bandWidth = Math.ceil(2400 / colors.length);
    canvas.width = colors.length * bandWidth;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    if (!context) return toast.error("Couldn’t create the image on this device.");
    // A border would be picked up as an extra color when reimporting the PNG.
    colors.forEach((color, index) => {
      context.fillStyle = color.hex;
      context.fillRect(index * bandWidth, 0, bandWidth, canvas.height);
    });
    canvas.toBlob(blob => {
      if (!blob) return toast.error("Couldn’t export the image. Please try again.");
      downloadPaletteFile(blob, filename + ".png");
      setOpen(false);
    }, "image/png");
  }

  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); setCopied(null); }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Export ${design}`} title="Export palette"
          className="size-10 shrink-0 rounded-xl text-slate-300 hover:bg-white/10">
          <Download className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-2xl border-white/10 bg-[#111827]">
        <DialogHeader className="text-left">
          <DialogTitle>Export {design}</DialogTitle>
          <DialogDescription>Save the original colors for Everwood or another design tool.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={downloadPalette} className="gap-1.5 bg-sky-200 text-slate-950 hover:bg-sky-100"><Download className="size-4" /> .palette file</Button>
          <Button onClick={downloadImage} variant="outline" className="gap-1.5 border-white/10 bg-white/5"><Download className="size-4" /> PNG image</Button>
        </div>
        {(["JSON", "CSV"] as const).map(format => (
          <div key={format} className="min-w-0">
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-sm font-medium" htmlFor={`palette-${format}`}>{format === "CSV" ? "Trycolors CSV" : "JSON"}</label>
              <Button variant="ghost" size="sm" className="gap-1.5 text-sky-200" onClick={() => copy(format)}>
                {copied === format ? <Check className="size-4" /> : <Copy className="size-4" />}
                <span aria-live="polite">{copied === format ? "Copied" : `Copy ${format}`}</span>
              </Button>
            </div>
            <textarea id={`palette-${format}`} readOnly value={formats[format]} onFocus={e => e.target.select()}
              className="h-24 w-full resize-none rounded-lg border border-white/10 bg-black/20 p-3 font-mono text-xs text-slate-200" />
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}

export function OfficialPalettes() {
  const preview = useCustomStore(s => s.previewOfficialPalette);
  const customize = useCustomStore(s => s.loadOfficialPalette);
  const params = useSearchParams();
  const [linkedList, setLinkedList] = useState(() => params
    ? readOfficialPaintLink(params, palettes.map(p => p.design)) : undefined);
  const [search, setSearch] = useState(linkedList?.title ?? "");
  useEffect(() => {
    if (!linkedList) return;
    const url = new URL(window.location.href);
    for (const key of ["paint", "list", "sheen", "size"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url);
    // The matching dialog already owns the selection. Searching again or
    // returning to this tab should never trigger another auto-open.
    setLinkedList(undefined);
  }, [linkedList]);
  const router = useRouter();
  const { isConfirmDialogOpen, paletteToLoad, requestPaletteLoad, handleConfirm, handleCancel } = usePaletteLoadConfirm();
  const query = search.trim().toLowerCase();
  const matches = palettes.filter(p => p.search.includes(query));
  const edit = (design: ItemDesigns) => {
    requestPaletteLoad({ name: design, type: "official", design }, () => customize(design));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input aria-label="Search official palettes" placeholder="Search by palette, color or hex"
            className="h-10 w-full min-w-0 rounded-xl border border-white/10 bg-white/[.035] pl-9 pr-10 text-base text-white placeholder:text-slate-400 focus:border-sky-300/60 focus:outline-none sm:text-sm"
            value={search} onChange={event => setSearch(event.target.value)} />
          {search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-300">
            <X className="size-4" />
          </button>}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span role="status" className="text-xs text-slate-400">{matches.length} {matches.length === 1 ? "palette" : "palettes"}</span>
          <OfficialPaintComparison palettes={palettes} />
        </div>
      </div>
      {matches.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-300">
          No palettes match this search.
          <button className="ml-2 text-sky-200 underline underline-offset-4" onClick={() => setSearch("")}>Show all</button>
        </div>
      )}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))]">
        {matches.map(palette => {
          const { design, colors } = palette;
          return (
            <article key={design} aria-label={design} className="overflow-hidden rounded-2xl border border-white/10 bg-[#151e2c] transition-colors hover:border-white/25">
              <button type="button" onClick={() => edit(design)} aria-label={`Customize ${design}`}
                className="group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-200">
                <div className="relative aspect-[2.45] w-full overflow-hidden bg-slate-800">
                  <img src={DESIGN_IMAGES[design]} alt="" loading="lazy" decoding="async"
                    className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.035]" />
                </div>
                <span className="flex h-7 w-full">
                  {colors.map((color, i) =>
                    <span key={i} data-color-swatch className="h-full flex-1" style={{ backgroundColor: color.hex }}
                      title={`${color.name || design} · ${color.hex}`} />)}
                </span>
              </button>
              <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold text-white">{design}</h2>
                  <p className="text-xs text-slate-400">{colors.length} colors</p>
                </div>
                <PaletteExport {...palette} />
              </div>
              <div className="grid grid-cols-[auto_auto_auto] gap-1 px-2 pb-2">
                <PaintListDialog title={design} palette={colors}
                  initialList={linkedList?.title === design ? linkedList : undefined}>
                  <Button variant="ghost" aria-label={design + " paint list"}
                    className="h-10 gap-1 rounded-lg bg-teal-300/10 px-1.5 text-xs font-medium text-teal-100 hover:bg-teal-300/20 hover:text-teal-50">
                    <PaintBucket className="size-3.5" /> Paint list
                  </Button>
                </PaintListDialog>
                <Button variant="ghost" className="h-10 gap-1 rounded-lg px-1 text-xs text-slate-200 hover:bg-white/10"
                  aria-label={`Edit ${design} colors`} onClick={() => edit(design)}>
                  <Pencil className="size-3.5" /> Customize
                </Button>
                <Button variant="ghost" className="h-10 gap-1 rounded-lg px-1.5 text-xs font-medium text-sky-200 hover:bg-sky-200/10"
                  aria-label={`View ${design} in 3D`} onClick={() => { preview(design); router.push("/viewer"); }}>
                  <Box className="size-4" /> 3D
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      {paletteToLoad && <PaletteLoadConfirmDialog isOpen={isConfirmDialogOpen} onClose={handleCancel}
        onConfirm={handleConfirm} paletteToLoad={paletteToLoad} />}
    </div>
  );
}
