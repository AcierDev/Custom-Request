import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function StudioMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 34 34" className={cn("size-8 shrink-0", className)}>
      {/* Four faceted wood squares, in the Coastal Dream palette. */}
      <path fill="#d9b08f" d="M1 1h15v15H1z" />
      <path fill="#ae744e" d="M1 1l15 15H1z" />
      <path fill="#d4d2bf" d="M18 1h15v15H18z" />
      <path fill="#99a69c" d="M18 16 33 1v15z" />
      <path fill="#9db8c6" d="M1 18h15v15H1z" />
      <path fill="#688995" d="M1 18h15L1 33z" />
      <path fill="#35606a" d="M18 18h15v15H18z" />
      <path fill="#598292" d="M18 18h15v15z" />
    </svg>
  );
}

export function StudioBrand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-xl font-semibold tracking-tight text-white">
      <StudioMark className="size-7" />
      Everwood
    </span>
  );
}

export function StudioLoading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center gap-2.5 bg-[#0c111b] text-sm text-slate-200">
      <Loader2 aria-hidden className="size-4 animate-spin" />
      Opening Everwood…
    </div>
  );
}
