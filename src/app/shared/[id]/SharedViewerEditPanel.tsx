"use client";

import {
  Blend,
  Image,
  PaintBucket,
  ScanLine,
  SlidersHorizontal,
  SunMedium,
} from "lucide-react";
import { SizeCard } from "@/components/cards/SizeCard";
import { Switch } from "@/components/ui/switch";
import { LightingControls } from "@/components/preview/LightingControls";
import { PaintColorPicker } from "@/components/preview/PaintColorPicker";
import { PatternControls } from "@/components/preview/PatternControls";
import type { TimeOfDay } from "@/components/preview/RotatableLighting";
import {
  ViewerControlHeader,
  ViewerControlSection,
  ViewerControlSurface,
} from "@/components/preview/ViewerControlSurface";
import { WallColorPicker } from "@/components/preview/WallColorPicker";

interface SharedViewerEditPanelProps {
  timeOfDay: TimeOfDay;
  onTimeOfDayChange: (value: TimeOfDay) => void;
  wallColor: string;
  onWallColorChange: (value: string) => void;
  showRoom: boolean;
  onShowRoomChange: (value: boolean) => void;
  compactHeader?: boolean;
}

export function SharedViewerEditPanel({
  timeOfDay,
  onTimeOfDayChange,
  wallColor,
  onWallColorChange,
  showRoom,
  onShowRoomChange,
  compactHeader = false,
}: SharedViewerEditPanelProps) {
  const previewWallColor = (color: string) => {
    if (!showRoom) onShowRoomChange(true);
    onWallColorChange(color);
  };

  return (
    <ViewerControlSurface
      ariaLabel="Edit view"
      compact={compactHeader}
      className={compactHeader ? "border-0 bg-transparent shadow-none" : undefined}
    >
      <div data-compact={String(compactHeader)}>
        {!compactHeader && (
          <ViewerControlHeader
            title="Edit view"
            description="Shape the artwork and the room around it"
            icon={SlidersHorizontal}
          />
        )}

        <ViewerControlSection
          title="Size"
          description="Preview the artwork at another scale"
          icon={ScanLine}
          compact={compactHeader}
        >
          <SizeCard compact bare labelMode="physical" />
        </ViewerControlSection>

        <ViewerControlSection
          title="Pattern"
          description="Arrange color flow and orientation"
          icon={Blend}
          compact={compactHeader}
          collapsible
        >
          <PatternControls embedded />
        </ViewerControlSection>

        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2">
          <label htmlFor="shared-room-view" className="flex min-h-9 flex-1 cursor-pointer items-center gap-2.5 text-sm font-medium text-white">
            <Image aria-hidden className="h-4 w-4 text-amber-100" />
            Room view
          </label>
          <Switch
            id="shared-room-view"
            aria-label="Room view"
            checked={showRoom}
            onCheckedChange={onShowRoomChange}
          />
        </div>

        <ViewerControlSection
          title="Lighting"
          description="Compare warm daylight and evening light"
          icon={SunMedium}
          compact={compactHeader}
        >
          <LightingControls
            embedded
            value={timeOfDay}
            onChange={onTimeOfDayChange}
          />
        </ViewerControlSection>

        <ViewerControlSection
          title="Wall color"
          description={showRoom ? "Try a tone or find a named paint" : "Picking a color turns on room view"}
          icon={PaintBucket}
          compact={compactHeader}
          collapsible
        >
          <WallColorPicker value={wallColor} onChange={previewWallColor} />
          <div className="my-3 h-px bg-white/[0.07]" />
          <PaintColorPicker value={wallColor} onChange={previewWallColor} />
        </ViewerControlSection>
      </div>
    </ViewerControlSurface>
  );
}
