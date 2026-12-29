"use client";

import Link from "next/link";
import { Download, Ellipsis, Eye, EyeOff, ImagePlus, Loader2, Scan } from "lucide-react";
import { ARButton } from "@/components/ARButton";
import { BlenderDownloadButton } from "@/components/BlenderDownloadButton";
import { DesignTutorial } from "@/components/DesignTutorial";
import { FusionPackageDownloadButton } from "@/components/FusionPackageDownloadButton";
import { ShareDesignButton } from "@/components/ShareDesignButton";
import { StepDownloadButton } from "@/components/StepDownloadButton";
import type { TimeOfDay } from "@/components/preview/RotatableLighting";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type ViewerDockProps = {
  mobile: boolean;
  visible: boolean;
  concealed: boolean;
  ready: boolean;
  saving: boolean;
  wallColor: string;
  timeOfDay: TimeOfDay;
  lampOn: boolean;
  toggle: () => void;
  fit: () => void;
  save: () => void;
  share: () => void;
};

const action = "inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-full px-2 text-sm font-medium text-slate-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 disabled:opacity-55 sm:px-3";

export function ViewerDock({
  mobile, visible, concealed, ready, saving, wallColor, timeOfDay, lampOn, toggle, fit, save, share,
}: ViewerDockProps) {
  return (
    <div
      role="group"
      aria-label="Viewer actions"
      className={cn(
        "fixed left-1/2 z-40 flex max-w-[calc(100vw-0.75rem)] -translate-x-1/2 select-none items-center gap-1 rounded-full border border-white/15 bg-[#0b1120]/90 p-1.5 text-white shadow-xl backdrop-blur-xl",
        mobile ? "top-[3.875rem]" : "bottom-5",
        concealed && "invisible",
      )}
    >
      {(!mobile || !visible) && (
        <button type="button" className={action} onClick={toggle}
          aria-label={visible ? "Hide viewer controls" : "Show viewer controls"}
          title={visible ? "Hide controls (H)" : "Show controls (H)"}>
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      )}
      {visible && (
        <>
          <button className={action} aria-label="Fit artwork" title="Fit artwork" onClick={fit}>
            <Scan className="size-[18px]" />
            {!mobile && "Fit"}
          </button>
          <button
            className={action}
            aria-label={saving ? "Rendering image" : "Save image"}
            title={ready ? "Save image" : "Preparing the image exporter"}
            disabled={saving || !ready}
            aria-busy={saving}
            onClick={save}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-[18px]" />}
            {!mobile && (saving ? "Rendering…" : "Save image")}
          </button>
          <Link href="/room-photo" aria-label="See it in your room" title="See it in your room" className={action}>
            <ImagePlus className="size-[18px]" />
            {!mobile && "Your room"}
          </Link>
          <ARButton variant="viewer" className="h-10 min-w-10 px-2" />
          <Popover>
            <PopoverTrigger className={action} title="More actions" aria-label="More actions">
              <Ellipsis className="size-[18px]" />
              {!mobile && "More"}
            </PopoverTrigger>
            <PopoverContent
              side={mobile ? "bottom" : "top"}
              sideOffset={12}
              collisionPadding={10}
              aria-label="Exports and viewer tips"
              className="z-[70] max-h-[var(--radix-popover-content-available-height)] w-[17rem] overflow-y-auto rounded-2xl border-white/15 bg-[#101929] p-3 text-slate-100"
            >
              {mobile && (
                <button className={action + " mb-2 w-full justify-start"} onClick={toggle}>
                  <EyeOff className="size-4" /> Hide viewer controls
                </button>
              )}
              <h2 className="px-2 pb-2 text-xs font-medium text-slate-400">Design files</h2>
              <div className="grid gap-1.5 [&>button]:min-h-11 [&>button]:justify-start [&>button]:rounded-lg [&>button]:bg-white/5 [&>button]:px-3 [&>button]:hover:bg-white/10">
                <StepDownloadButton isMobile={false} />
                <FusionPackageDownloadButton isMobile={false} />
                <BlenderDownloadButton isMobile={false} wallColor={wallColor} timeOfDay={timeOfDay} lampOn={lampOn} />
              </div>
              <DesignTutorial mobile={mobile} />
            </PopoverContent>
          </Popover>
          <ShareDesignButton isMobile={mobile} onClick={share} />
        </>
      )}
    </div>
  );
}
