import { useState, useCallback } from "react";
import { samePieceSize } from "@/lib/paletteDraft";
import { useCustomStore, type CustomColor, type SavedPalette, type PieceSize } from "@/store/customStore";
import { ItemDesigns } from "@/typings/types";
import { DESIGN_COLORS } from "@/typings/color-maps";

interface PaletteToLoad {
  name: string;
  type: "saved" | "official" | "import" | "version";
  id?: string; // For saved palettes
  design?: ItemDesigns; // For official palettes
}

type PaletteLoadColor = {
  hex: string;
  name?: string;
  paintSourceHex?: string;
  paintSourceName?: string;
  extraPercent?: number;
  mix?: CustomColor["mix"];
};

export function paletteColorsMatchForLoad(
  colors1: ReadonlyArray<PaletteLoadColor>,
  colors2: ReadonlyArray<PaletteLoadColor>
) {
  if (colors1.length !== colors2.length) return false;

  return colors1.every((color1, index) => {
    const color2 = colors2[index];
    const color1Hex = color1.paintSourceHex ?? color1.hex;
    const color2Hex = color2.paintSourceHex ?? color2.hex;
    const color1Name =
      color1.paintSourceHex === undefined
        ? color1.name
        : color1.paintSourceName;
    const color2Name =
      color2.paintSourceHex === undefined
        ? color2.name
        : color2.paintSourceName;

    return color1Hex.toLowerCase() === color2Hex.toLowerCase() &&
      (color1Name ?? "") === (color2Name ?? "") &&
      (color1.extraPercent ?? 0) === (color2.extraPercent ?? 0) &&
      color1.mix?.fromId === color2.mix?.fromId &&
      color1.mix?.toId === color2.mix?.toId &&
      color1.mix?.t === color2.mix?.t;
  });
}

type PaletteDraft = {
  customPalette: CustomColor[];
  editingPaletteId: string | null;
  savedPalettes: SavedPalette[];
  pieceSize: PieceSize;
};

// An open saved design has its own identity. Two copies can have identical
// swatches but different histories, paint amounts and artwork.
export function paletteLoadDecision(
  { customPalette, editingPaletteId, savedPalettes, pieceSize }: PaletteDraft,
  target: PaletteToLoad,
): "resume" | "confirm" | "load" {
  if (target.type === "saved" && target.id === editingPaletteId) return "resume";
  if (!customPalette.length) return "load";
  if (editingPaletteId) {
    const saved = savedPalettes.find((p) => p.id === editingPaletteId);
    return saved && samePieceSize(pieceSize, saved.pieceSize) &&
      paletteColorsMatchForLoad(customPalette, saved.colors)
      ? "load" : "confirm";
  }

  // A fresh official palette is recoverable. Clicking Customize again should
  // reopen its editor while preserving paint matches and estimate inputs.
  const matchesDesign = (design: ItemDesigns) =>
    design !== ItemDesigns.Custom &&
    paletteColorsMatchForLoad(customPalette, Object.values(DESIGN_COLORS[design]));
  if (target.type === "official" && target.design && matchesDesign(target.design)) {
    return "resume";
  }
  return samePieceSize(pieceSize) && Object.values(ItemDesigns).some(matchesDesign)
    ? "load" : "confirm";
}

export function usePaletteLoadConfirm() {
  const [pending, setPending] = useState<{
    palette: PaletteToLoad;
    action: () => void;
  } | null>(null);

  const requestPaletteLoad = useCallback((
    palette: PaletteToLoad,
    loadAction: () => void,
    resumeAction?: () => void,
  ) => {
    // Imports may be asynchronous. Protect the draft that is open now,
    // including any edits made while a shared palette was downloading.
    useCustomStore.getState().resumePaletteEditor();
    const state = useCustomStore.getState();
    switch (paletteLoadDecision(state, palette)) {
      case "resume":
        if (resumeAction) resumeAction();
        else state.setActiveTab("create");
        break;
      case "confirm":
        setPending({ palette, action: loadAction });
        break;
      case "load":
        loadAction();
    }
  }, []);

  return {
    isConfirmDialogOpen: pending !== null,
    paletteToLoad: pending?.palette ?? null,
    requestPaletteLoad,
    handleConfirm: () => {
      setPending(null);
      pending?.action();
    },
    handleCancel: () => setPending(null),
  };
}
