import { nanoid } from "nanoid";
import { z } from "zod";
import type { CustomColor, PieceSize } from "@/store/customStore";

const hex = z.string().trim().regex(/^#([a-f\d]{3}|[a-f\d]{6})$/i)
  .transform((value) => value.length === 4
    ? "#" + value.slice(1).replace(/./g, "$&$&")
    : value);
const percent = z.number().min(0).max(100);
const recipe = z.object({
  components: z.array(z.object({
    paintColor: z.object({
      brand: z.string(), name: z.string(), hex,
      code: z.string().optional(), retailer: z.string().optional(),
    }),
    parts: z.number().int().positive(),
    percent,
  })).min(2).max(3),
  totalParts: z.number().int().positive(),
  predictedHex: hex,
  deltaE: z.number().nonnegative(),
  matchPercent: percent,
  instructions: z.string(),
});
const importedColor = z.object({
  id: z.string().optional(),
  hex,
  name: z.string().nullish(),
  extraPercent: z.number().min(0).max(500).optional(),
  paintSourceHex: hex.optional(),
  paintSourceName: z.string().optional(),
  paintMatch: percent.optional(),
  paintMatchDeltaE: z.number().nonnegative().optional(),
  paintBackup: z.string().optional(),
  paintBackupMatch: percent.optional(),
  paintBackupDeltaE: z.number().nonnegative().optional(),
  paintLowesWarning: z.boolean().optional(),
  paintMixRecipe: recipe.optional(),
  mix: z.object({
    fromId: z.string(), toId: z.string(), t: z.number().min(0).max(1),
  }).optional(),
});
const paletteSchema = z.object({
  name: z.string().optional(),
  colors: z.array(importedColor).nonempty(),
  pieceSize: z.object({
    squares: z.string(),
    gramsPerSquare: z.string(),
    gramsPerColor: z.string(),
    paintMode: z.enum(["perSquare", "perColor"]),
  }).optional(),
});

export type ImportedPalette = {
  name: string;
  colors: CustomColor[];
  pieceSize?: PieceSize;
};

// Never install an untrusted palette object directly into the store. Preserve
// paint matches and remap linked swatches, but never adopt a saved design ID.
export function parsePaletteImport(value: unknown): ImportedPalette {
  const parsed = paletteSchema.safeParse(Array.isArray(value) ? { colors: value } : value);
  if (!parsed.success) {
    const index = parsed.error.issues[0]?.path[1];
    throw new Error(typeof index === "number"
      ? "Invalid color at position " + (index + 1) + ". Check its hex code and details."
      : "Choose a palette with at least one valid color.");
  }
  const { name, colors, pieceSize } = parsed.data;
  const newIds = colors.map(() => nanoid());
  const idMap = new Map(colors.map(({ id }, i) => [id, newIds[i]]));
  return {
    name: name?.trim() || "Imported palette",
    pieceSize,
    colors: colors.map(({ mix, ...color }, i) => {
      const fromId = mix && idMap.get(mix.fromId);
      const toId = mix && idMap.get(mix.toId);
      return {
        ...color, name: color.name ?? "", id: newIds[i],
        ...(mix && fromId && toId ? { mix: { fromId, toId, t: mix.t } } : {}),
      };
    }),
  };
}
