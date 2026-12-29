import { StudioMark } from "@/components/StudioBrand";

export function SharedBrandPill() {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-slate-950/90 px-3.5 py-2 shadow-lg backdrop-blur-xl">
      <StudioMark className="size-7 max-[410px]:hidden" />
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight text-white">
          Everwood
        </span>
        <span className="block text-[10px] uppercase tracking-wider text-slate-300">
          Shared with you
        </span>
      </span>
    </div>
  );
}
