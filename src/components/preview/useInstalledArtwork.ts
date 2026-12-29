"use client";

import { useMemo } from "react";
import { getInstalledArtWidthSceneUnits } from "@/lib/panelLayout";
import { WEDGE_GEOMETRY_CONFIG } from "@/lib/wedgeGeometry";
import { useCustomStore } from "@/store/customStore";
import { ItemDesigns } from "@/typings/types";
import { calculateSquareLayout, isExactMiniSize } from "./patternUtils";

// Room photos, both cameras and the ruler need the footprint of the mounted
// piece. Grid dimensions alone omit mini sizing, panel spacing and rotation.
export function useInstalledArtwork() {
  const dimensions = useCustomStore((s) => s.dimensions);
  const vertical = useCustomStore((s) => s.orientation === "vertical");
  const useMini = useCustomStore((s) => s.useMini);
  const squareGapInches = useCustomStore((s) => s.viewSettings.squareGapInches);
  const panelCount = useCustomStore((s) =>
    s.viewSettings.showSplitPanel ? s.viewSettings.panelCount : 1,
  );
  const panelSpacingInches = useCustomStore((s) => s.viewSettings.panelSpacingInches);
  const drawnSize = useCustomStore((s) =>
    s.selectedDesign === ItemDesigns.Custom && s.activeCustomMode === "pattern" &&
    s.drawnPatternGrid ? s.drawnPatternGridSize : null,
  );
  const grid = drawnSize ?? dimensions;
  const isDrawn = Boolean(drawnSize);
  return useMemo(() => {
    const geometry = WEDGE_GEOMETRY_CONFIG;
    const layout = calculateSquareLayout(
      grid.width, grid.height, geometry.fullSquareSizeSceneUnits,
      useMini ? geometry.miniScale : geometry.normalizedEdge, useMini,
      isDrawn || isExactMiniSize(grid.width, grid.height), squareGapInches,
    );
    const installed = getInstalledArtWidthSceneUnits(
      layout.totalWidth, Math.min(panelCount, layout.adjustedModelWidth), panelSpacingInches,
    );
    return {
      isDrawn,
      width: vertical ? layout.totalHeight : installed,
      height: vertical ? installed : layout.totalHeight,
      grid: vertical ? { width: grid.height, height: grid.width } : grid,
    };
  }, [grid, isDrawn, panelCount, panelSpacingInches, squareGapInches, useMini, vertical]);
}
