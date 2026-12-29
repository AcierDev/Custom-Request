"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Box, ChevronRight, ImagePlus, Palette, Pipette } from "lucide-react";
import { Onboarding } from "@/components/Onboarding";
import { useCustomStore } from "@/store/customStore";
import { DESIGN_COLORS, DESIGN_IMAGES } from "@/typings/color-maps";
import { ItemDesigns } from "@/typings/types";

const featured = [ItemDesigns.Coastal, ItemDesigns.Nevada, ItemDesigns.Forest, ItemDesigns.Timberline];

const actions = [
  { href: "/palette?tab=official", icon: Palette, title: "Choose a palette", text: "Browse colors and paint matches" },
  { href: "/palette?tab=extract", icon: Pipette, title: "Pick colors from a photo", text: "Make a palette from an image" },
  { href: "/room-photo", icon: ImagePlus, title: "See it in your room", text: "Try a photo or a sample wall" },
];

export default function WelcomePage() {
  const router = useRouter();
  const preview = useCustomStore((state) => state.previewOfficialPalette);
  const design = useCustomStore((state) => state.selectedDesign);
  const dimensions = useCustomStore((state) => state.dimensions);
  const colors = useCustomStore((state) => state.currentColors) ?? DESIGN_COLORS[design] ?? DESIGN_COLORS[ItemDesigns.Coastal];
  const hasSaved = useCustomStore((state) => state.savedPalettes.length > 0);

  return (
    <div className="mx-auto max-w-[1240px] px-5 pb-8 pt-5 sm:px-10 sm:pt-10 lg:px-14 lg:pt-12">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">
          <span className="hidden lg:inline">Everwood </span>Design Studio
        </h1>
        <Onboarding />
      </header>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-200/15 bg-[#1b283a] p-5 sm:mt-7 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-sky-200/10 text-sky-100">
            <Box aria-hidden className="size-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-300">Current design</p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
              <p className="truncate text-lg font-semibold text-white">{design}</p>
              <span className="text-sm text-slate-300">{dimensions.width} × {dimensions.height} squares</span>
            </div>
          </div>
        </div>
        <div aria-hidden className="hidden h-8 max-w-64 flex-1 overflow-hidden rounded-md ring-1 ring-white/10 md:flex">
          {Object.values(colors).map(({ hex }, i) => <span key={i} className="flex-1" style={{ backgroundColor: hex }} />)}
        </div>
        <Link href="/viewer" className="inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-xl bg-[#f7f4ee] px-5 text-sm font-semibold text-slate-950 hover:bg-white sm:w-auto">
          Open 3D viewer <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-4">
        {actions.map(({ href, title, icon: Icon, text }) => (
          <Link key={href} href={href} className="group flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.025] p-4 transition-colors hover:border-sky-200/35 hover:bg-white/5 sm:relative sm:block sm:p-5">
            <Icon aria-hidden className="size-5 shrink-0 text-sky-200 sm:mb-5" />
            <div className="flex-1">
              <h2 className="text-sm font-medium text-white lg:text-base">{title}</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-400 lg:text-sm">{text}</p>
            </div>
            <ChevronRight aria-hidden className="size-4 text-slate-400 group-hover:text-white sm:absolute sm:right-5 sm:top-6" />
          </Link>
        ))}
      </div>

      <section aria-labelledby="featured-title" className="mt-7 sm:mt-10">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="featured-title" className="text-lg font-semibold tracking-tight text-white sm:text-xl">Try a design in 3D</h2>
          <Link href="/palette?tab=official" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-sky-200 hover:underline">
            All palettes <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {featured.map((example) => (
            <button
              key={example}
              type="button"
              aria-label={"Preview " + example + " in 3D"}
              onClick={() => { preview(example); router.push("/viewer"); }}
              className="group text-left"
            >
              <div className="overflow-hidden rounded-xl bg-slate-800 ring-1 ring-white/10 group-hover:ring-sky-200/60">
                <img alt="" src={DESIGN_IMAGES[example]} className="aspect-[1.55] w-full object-cover" />
                <div aria-hidden className="flex h-3">
                  {Object.values(DESIGN_COLORS[example]).map(({ hex }, i) => <span key={i} className="flex-1" style={{ backgroundColor: hex }} />)}
                </div>
              </div>
              <span className="mt-2.5 flex items-center justify-between text-sm font-medium text-slate-200 group-hover:text-white">
                {example}<ChevronRight aria-hidden className="size-4 text-slate-400" />
              </span>
            </button>
          ))}
        </div>
      </section>

      <footer className="mt-8 flex items-center gap-5 border-t border-white/10 pt-2 text-sm text-slate-300">
        <Link className="py-3 hover:text-white" href="/palette?tab=create">Custom palette</Link>
        {hasSaved && <Link className="py-3 hover:text-white" href="/palette?tab=saved">Saved palettes</Link>}
        <Link className="ml-auto py-3 hover:text-white" href="/profile">Profile</Link>
      </footer>
    </div>
  );
}
