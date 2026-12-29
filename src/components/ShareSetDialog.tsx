"use client";

import { useMemo } from "react";
import { useCustomStore, type SavedPalette } from "@/store/customStore";
import { ShareLinkDialog } from "./ShareLinkControls";

type ShareSetDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  palettes: SavedPalette[];
  onShared?: (setUrl: string) => void;
};

export function ShareSetDialog({
  open,
  onOpenChange,
  palettes,
  onShared,
}: ShareSetDialogProps) {
  const createSet = useCustomStore((state) => state.createSharedDesignSetFromPalettes);
  const getSnapshot = useCustomStore((state) => state.getShareableStateSnapshot);
  const source = useMemo(() => {
    if (!open || !palettes.length) return null;
    // Version history isn't included in a shared palette.
    const selected = palettes.map((palette) => [
      palette.id, palette.name, palette.colors, palette.patternOverride,
      palette.patternDirectionOverride, palette.patternHiddenOverride,
    ]);
    return JSON.stringify([getSnapshot(), selected]);
  }, [open, palettes, getSnapshot]);

  const count = palettes.length;
  return (
    <ShareLinkDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Share palette set"
      description={count
        ? `Anyone with the link can preview your design with ${count === 1 ? "this palette" : `these ${count} palettes`}.`
        : "Select at least one palette to share."}
      source={source}
      onShared={onShared}
      createLink={async () => {
        // Use the same mix references, percentages and pattern overrides as the editor.
        const result = await createSet(palettes.map((palette) => palette.id));
        if (!result.success) throw new Error(result.error);
        return result.setUrl;
      }}
    />
  );
}
