import type { CustomColor, PieceSize, SavedPalette } from "@/store/customStore";
import { GRAMS_PER_SQUARE } from "@/app/palette/components/PaletteManager/paintEstimate";

export const DEFAULT_PIECE_SIZE: PieceSize = {
  squares: "",
  gramsPerSquare: String(GRAMS_PER_SQUARE),
  gramsPerColor: "",
  paintMode: "perSquare",
};

// Older palettes can be missing individual estimate fields or the whole estimate.
export function samePieceSize(a?: PieceSize, b?: PieceSize) {
  const first = { ...DEFAULT_PIECE_SIZE, ...a };
  const second = { ...DEFAULT_PIECE_SIZE, ...b };
  return first.paintMode === second.paintMode &&
    first.squares === second.squares &&
    first.gramsPerColor === second.gramsPerColor &&
    first.gramsPerSquare === second.gramsPerSquare;
}

// Use the same comparison for Save Version, Reset, and navigating away.
// Loading a legacy color can assign a fresh ID without editing the color.
export function hasPaletteChanges(
  colors: CustomColor[],
  pieceSize: PieceSize,
  saved?: SavedPalette,
) {
  if (!colors.length) return false;
  if (!saved || !samePieceSize(pieceSize, saved.pieceSize)) return true;
  if (saved.colors.length !== colors.length) return true;
  return colors.some(({ id: _id, ...color }, index) => {
    const { id: _savedId, ...original } = saved.colors[index];
    return JSON.stringify(color) !== JSON.stringify(original);
  });
}
