import { IMPORT_LIMITS } from "../../lib/importDesign.ts";
import { parseSizeWh, PHYSICAL_SIZE_CONFIG } from "../../lib/sizeLabels.ts";

// Keep manual dimensions within the same single-panel range as imported art.
// Combined panels and existing saved layouts keep their original dimensions.
export function supportsCustomSize(width: number, height: number) {
  return [width, height].every((side) =>
    Number.isSafeInteger(side) &&
    side >= IMPORT_LIMITS.minSquares &&
    side <= IMPORT_LIMITS.maxSquares
  );
}

export function parseCustomSize(value: string, inches: boolean) {
  const raw = inches ? value.replace(/(\d)\s*["″](?=\s*(?:[x×X]|$))/g, "$1") : value;
  const parsed = parseSizeWh(raw);
  if (!parsed) return null;

  const scale = inches ? PHYSICAL_SIZE_CONFIG.inchesPerSquare : 1;
  const max = IMPORT_LIMITS.maxSquares * scale;
  if (parsed.w > max || parsed.h > max) return null;
  const w = Math.max(1, Math.round(parsed.w / scale));
  const h = Math.max(1, Math.round(parsed.h / scale));
  return supportsCustomSize(w, h) ? { w, h } : null;
}

export function customSizeHint(inches: boolean) {
  const max = IMPORT_LIMITS.maxSquares;
  return inches
    ? `Width × height, up to ${max * PHYSICAL_SIZE_CONFIG.inchesPerSquare} inches per side.`
    : `Width × height, ${IMPORT_LIMITS.minSquares}–${max} squares per side.`;
}
