import assert from "node:assert/strict";
import test from "node:test";
import { normalizeValsparColors } from "./import-valspar.mjs";

const lowesChip = `<div class="grid--wall__item-color" data-color-name="Cottage Door"
  data-color-id="8004-38E" data-tags="cbg:2027_color_of_the_year, cbg:lowes"
  data-hex="#7A8F97" data-lrv="26.0"></div>`;
const dealerChip = lowesChip.replace("8004-38E", "V138-4")
  .replace("cbg:lowes", "cbg:independent-retailer")
  .replace("26.0", "25.875");
const stain = '<div class="grid--wall__item-color" data-color-name="Clear" data-tags="cbg:clear"></div>';
const wall = (...chips) =>
  `<span data-cbg-cmp-hook-wall="results-count">${chips.length}</span>${chips.join("")}`;

test("keeps both codes for identical shades and assigns the correct retailer", () => {
  const result = normalizeValsparColors(
    wall(lowesChip), wall(dealerChip, lowesChip, stain),
    [{ name: "Old", code: "8004-38E", hex: "#123456", available: false }],
  );
  const common = {
    brand: "Valspar", name: "Cottage Door", hex: "#7a8f97", available: true,
    collections: ["2027 Color of the Year"],
  };
  assert.deepEqual(result, [
    { ...common, code: "8004-38E", retailer: "Lowe's", lrv: 26 },
    { ...common, code: "V138-4", retailer: "Independent retailers", lrv: 25.875 },
  ]);
});

test("decodes names and keeps unlisted legacy paints for reference only", () => {
  const named = lowesChip.replace("Cottage Door", "O&#39;Brien &amp; Co.");
  const result = normalizeValsparColors(wall(named), wall(named, dealerChip), [
    { code: "CI93", name: "Jasper Stone", hex: "#123456", available: true },
  ]);
  assert.equal(result[0].name, "O'Brien & Co.");
  assert.equal(result.find((r) => r.code === "CI93").available, false);
});

test("fails closed for partial, malformed, duplicate or contradictory retail data", () => {
  const combined = wall(lowesChip, dealerChip);
  for (const invalid of [
    combined.replace(">2<", ">3<"),
    combined.replace("V138-4", "8004-38E"),
    combined.replace("Cottage Door", ""),
    combined.replace("cbg:independent-retailer", "cbg:unknown"),
    combined.replace("#7A8F97", "#nothex"),
    combined.replace("25.875", "101"),
    combined.replace("25.875", ""),
    combined.replace("#7A8F97", "#123456"),
    wall(dealerChip),
    wall(lowesChip),
  ]) {
    assert.throws(() => normalizeValsparColors(wall(lowesChip), invalid, []));
  }
  assert.throws(() => normalizeValsparColors(wall(dealerChip), combined, []));
});
