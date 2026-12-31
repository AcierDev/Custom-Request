import type { CustomColor } from "@/store/customStore";
import { isRetiredPaint, purchaseLabel } from "../../../../lib/paint.ts";
import { splitMixGrams } from "./paintEstimate.ts";

// Keep matching paint codes together even when they recur on several cards.
// A raw color or a hand-blend preview has no purchase code. Give it its own
// slot so an equal RGB cannot be mistaken for a purchased ingredient.
export function swatchPaintLabel(color: CustomColor, index: number): string {
  const matched = typeof color.paintMatch === "number" || typeof color.paintMatchDeltaE === "number";
  if (matched && color.name) return color.name;
  return `#${index + 1} · ${color.name || color.hex} (unmatched)`;
}

// Older palette files can predate the availability flag. Check the original
// manufacturer and code without rewriting the saved swatch or recipe.
export function needsRecipeRematch(recipe: CustomColor["paintMixRecipe"]): boolean {
  return recipe?.components.some(({ paintColor }) =>
    isRetiredPaint(paintColor)
  ) ?? false;
}

// One part is the amount needed for one finished swatch. A recipe replaces
// its single-paint alternative completely. The integer ratio is authoritative,
// since printed percentages can round to more or less than 100% in total.
export function computePaintTotals(palette: CustomColor[], gramsPerSwatch?: number): Map<string, number> | null {
  // Partial totals would understate even valid ingredients in the same mix.
  if (palette.some(color => needsRecipeRematch(color.paintMixRecipe))) return null;
  const totals = new Map<string, number>();
  const add = (label: string, parts: number) => {
    totals.set(label, (totals.get(label) ?? 0) + parts);
  };
  palette.forEach((color, index) => {
    const ingredients = color.paintMixRecipe?.components;
    const parts = ingredients?.reduce((sum, item) => sum + item.parts, 0);
    if (!ingredients || !parts) {
      add(swatchPaintLabel(color, index), gramsPerSwatch ?? 1);
      return;
    }
    const weights = gramsPerSwatch === undefined
      ? undefined : splitMixGrams(gramsPerSwatch, ingredients.map((item) => item.parts));
    ingredients.forEach((ingredient, ingredientIndex) => {
      add(purchaseLabel(ingredient.paintColor), weights?.[ingredientIndex] ?? ingredient.parts / parts);
    });
  });
  return totals;
}

export function formatParts(parts: number): string {
  const value = Number(parts.toFixed(2));
  return `${value} ${value === 1 ? "part" : "parts"}`;
}
