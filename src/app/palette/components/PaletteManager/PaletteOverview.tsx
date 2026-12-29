import Link from "next/link";
import { Box } from "lucide-react";
import type { CustomColor } from "@/store/customStore";

// The editor reserves space below the Save controls for this navigator.
export function PaletteOverview({ colors }: { colors: readonly CustomColor[] }) {
  if (!colors.length) return null;

  function showSwatch(id: string) {
    const swatch = document.getElementById("palette-swatch-" + id);
    swatch?.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    swatch?.focus({ preventScroll: true });
  }

  return (
    <aside aria-label="Entire palette preview"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0c111b]/95 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1 shadow-lg backdrop-blur-xl sm:px-6 lg:left-[var(--desktop-nav-rail-width)]">
      <div className="mb-1 flex items-center justify-between gap-3 text-xs text-slate-300">
        <span>{colors.length} {colors.length === 1 ? "color" : "colors"}<span className="hidden sm:inline"> · Choose a swatch to jump to its card</span></span>
        <Link href="/viewer" prefetch={false} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-sky-200 hover:bg-sky-200/10">
          <Box className="size-4" /> View in 3D
        </Link>
      </div>
      <div role="list" aria-label="Palette colors in order" className="flex h-9 w-full overflow-hidden rounded-lg ring-1 ring-white/15">
        {colors.map((color, index) => {
          const label = `${index + 1}. ${color.name || color.hex} (${color.hex})`;
          return (
            <div key={color.id} role="listitem" aria-label={label} className="min-w-0 flex-1">
              <button type="button" aria-label={`Go to ${label}`} title={label}
                onClick={() => showSwatch(color.id)} data-color-swatch
                className="block size-full hover:ring-2 hover:ring-inset hover:ring-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                style={{ backgroundColor: color.hex }} />
            </div>
          );
        })}
      </div>
    </aside>
  );
}
