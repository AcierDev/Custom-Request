import assert from "node:assert/strict";
import { test } from "node:test";
import { purchaseLabel } from "../../../../lib/paint.ts";
import { computePaintTotals, formatParts, needsRecipeRematch, swatchPaintLabel } from "./mixTotals.ts";
import { formatGrams, paintAmountForColorGrams, paintAmountForSquares, splitMixGrams } from "./paintEstimate.ts";

const tuxedo = { brand: "Valspar", code: "8006-8G", name: "Tuxedo", hex: "#22262b" };
const white = { brand: "Valspar", code: "7006-24", name: "Ultra White", hex: "#f8f8f3" };
const french = { brand: "HGTV Home by Sherwin-Williams", code: "HGSW6069", name: "French Roast", hex: "#4f3426" };
const bean = { brand: french.brand, code: "HGSW6006", name: "Black Bean", hex: "#403330" };
const weathervane = { brand: "Sherwin-Williams", code: "SW 2927", name: "Weathervane", hex: "#2c201a", archived: true };
function converted(paint, ...ingredients) {
  const totalParts = ingredients.reduce((sum, [, parts]) => sum + parts, 0);
  return {
    hex: paint.hex, name: purchaseLabel(paint), paintMatch: 96,
    paintMixRecipe: totalParts ? {
      totalParts, components: ingredients.map(([paintColor, parts]) => ({
        paintColor, parts, percent: Math.round(parts / totalParts * 100),
      })),
    } : undefined,
  };
}

test("Nevada mixes count the actual paints across swatches, even when a primary is unused", () => {
  const palette = [
    converted(french, [french, 7], [tuxedo, 2]),
    converted(bean, [french, 4], [tuxedo, 3]),
  ];
  const totals = computePaintTotals(palette);
  assert.equal(totals.size, 2);
  assert.equal(totals.get(purchaseLabel(french)), 7 / 9 + 4 / 7);
  assert.equal(totals.get(purchaseLabel(tuxedo)), 2 / 9 + 3 / 7);
  assert.equal(totals.has(swatchPaintLabel(palette[1], 1)), false);
  assert.equal(formatParts(totals.get(purchaseLabel(tuxedo))), "0.65 parts");
  assert.equal(formatParts(0), "0 parts");
  const batch = paintAmountForSquares(126, 2, 1);
  assert.equal(batch.grams, 63);
  const grams = computePaintTotals(palette, batch.grams);
  assert.equal(formatGrams(grams.get(purchaseLabel(french))).label, "85 g");
  assert.equal(formatGrams(grams.get(purchaseLabel(tuxedo))).label, "41 g");
  assert.equal([...grams.values()].reduce((sum, amount) => sum + amount), 126);
});

test("white, black, dark neutrals and same-RGB formulas all keep separate quantities", () => {
  const other = { ...french, brand: "Sherwin-Williams", code: "SW 6069" };
  const palette = [
    converted(white), converted(weathervane), converted(french), converted(other),
    converted(bean, [white, 1], [tuxedo, 1], [weathervane, 1]),
  ];
  const totals = computePaintTotals(palette);
  assert.equal(totals.size, 5);
  assert.equal(totals.get(purchaseLabel(white)), 1 + 1 / 3);
  assert.equal(totals.get(purchaseLabel(weathervane)), 1 + 1 / 3);
  assert.equal(totals.get(purchaseLabel(tuxedo)), 1 / 3);
  assert.equal(totals.get(purchaseLabel(french)), 1);
  assert.equal(totals.get(purchaseLabel(other)), 1);
  assert.equal(formatParts(1), "1 part");
  const measured = computePaintTotals(palette, 10);
  assert.equal(measured.get(purchaseLabel(white)), 13.34);
  assert.equal(measured.get(purchaseLabel(weathervane)), 13.33);
  assert.equal(measured.get(purchaseLabel(tuxedo)), 3.33);
});

test("a hand-blend preview never becomes a second paint recipe", () => {
  const handMix = { decision: "mix", recipe: "2 : 1" };
  const manual = { hex: french.hex, handMix };
  const totals = computePaintTotals([manual, { ...converted(french), handMix }]);
  assert.equal(totals.get(swatchPaintLabel(manual, 0)), 1);
  assert.equal(totals.get(purchaseLabel(french)), 1);
});

test("batch weights conserve grams for small, uneven and fractional recipes", () => {
  const batch = paintAmountForColorGrams(10);
  assert.deepEqual(splitMixGrams(batch.grams, [1, 3]), [2.5, 7.5]);
  assert.deepEqual(splitMixGrams(10, [1, 1, 1]), [3.34, 3.33, 3.33]);
  assert.deepEqual(splitMixGrams(63, [4, 3]), [36, 27]);
  assert.deepEqual(splitMixGrams(63, [7, 2]), [49, 14]);
  assert.equal(formatGrams(2.5).label, "2.5 g");
  assert.equal(formatGrams(0.001).label, "<0.01 g");
  assert.equal(paintAmountForColorGrams(Infinity), null);
  assert.equal(paintAmountForSquares(10, 2, Infinity), null);
});

test("every two- and three-paint ratio through ten parts preserves the measured batch", () => {
  for (let x = 1; x < 10; x++) {
    for (let y = 1; x + y <= 10; y++) {
      for (let z = 0; x + y + z <= 10; z++) {
        const parts = z ? [x, y, z] : [x, y];
        for (const mass of [0.1, 1.01, 9.99, 100 / 3, 125, 500]) {
          const grams = splitMixGrams(mass, parts);
          const measured = grams.reduce((sum, value) => sum + Math.round(value * 100), 0);
          assert.equal(measured, Math.round(mass * 100));
          assert.ok(grams.every((value) => value > 0));
        }
      }
    }
  }
});

test("one retired ingredient invalidates the entire saved batch without altering the original", () => {
  const slumber = { brand: "Valspar", code: "CI196", name: "Peaceful Slumber", hex: "#7c9dac" };
  for (const paint of [slumber, { ...slumber, available: true }, { ...french, available: false }]) {
    const palette = [converted(white), converted(bean, [tuxedo, 2], [paint, 1])];
    const before = structuredClone(palette);
    assert.equal(needsRecipeRematch(palette[1].paintMixRecipe), true);
    assert.equal(computePaintTotals(palette), null);
    assert.equal(computePaintTotals(palette, 50), null);
    assert.deepEqual(palette, before);
  }
});
