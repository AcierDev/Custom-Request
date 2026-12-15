import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  ANY_PAINT_BRAND, HGTV_HOME, LOWES_MATCHES, LOWES_WITH_FALLBACK, VERIFIED_PAINT_COLORS,
  configuredPaintMixAnchors, isLowesMatchColor, purchaseLabel,
} from "./paint.ts";
import {
  getGroundablePaintColors, getLowesFallbackPaintColors, selectPaintMatchResults,
  findClosestPaintMatches,
} from "./paintMatch.ts";
import { hexToLab } from "./paintMixSimulator.ts";
import { parsePaintCodes, previousPaintLabel, searchPaints } from "./paintSearch.ts";
import { createPaintLookup } from "./agentDesign/paintLookup.ts";

const paints = ["sherwin", "valspar", "hgtv_home", "behr", "benjamin_moore", "ppg"]
  .flatMap((dir) => JSON.parse(readFileSync(new URL("../../public/paints/" + dir + "/colors.json", import.meta.url))));
const wall = getGroundablePaintColors(paints, LOWES_MATCHES);
const search = (query, brand = ANY_PAINT_BRAND) => searchPaints(paints, brand, query);
const dealer = paints.find((c) => c.code === "V138-4");

test("Lowe’s catalog matches only current retail codes, including the recipe black", () => {
  assert.equal(wall.filter((c) => c.brand === "Valspar").length, 1596);
  assert.equal(wall.filter((c) => c.brand === HGTV_HOME).length, 900);
  assert.ok(wall.every(c => c.retailer === "Lowe's" && c.code && c.available));
  assert.equal(new Set(wall.map(c => c.code)).size, wall.length);
  for (const c of [dealer, {brand:"Valspar"}, {brand:"PPG", code:"X", retailer:"Lowe's"}]) {
    assert.equal(isLowesMatchColor(c), false);
  }
  for (const brand of [LOWES_MATCHES, LOWES_WITH_FALLBACK]) {
    const [black, white] = configuredPaintMixAnchors(paints, [], brand);
    assert.equal(black.code, "HGSW6258");
    assert.equal(white.hex, "#FFFFFF");
  }
});

test("all current Lowe’s and previous HGTV numbers paste as their active codes in order", () => {
  const old = wall.filter(c => c.previousCode);
  assert.equal(old.length, 855);
  const codes = [...wall.map(c => c.code), ...old.map(c => c.previousCode)].join(", ");
  assert.deepEqual(parsePaintCodes(codes, paints).map(r => r.color?.code),
    [...wall, ...old].map(c => c.code));
  const sample = parsePaintCodes("1. hgSw-2093; 2. sw 6348, 4010-4, V138-4, HGSW9179, CI93", paints);
  assert.deepEqual(sample.map(r => r.color?.code),
    ["HGSW6348", "SW 6348", "4010-4", "V138-4", undefined, undefined]);
  assert.deepEqual(parsePaintCodes("HGSW63480", paints), []);
});

test("search, code lookup and print labels distinguish current, former and reference colors", () => {
  const lookup = createPaintLookup();
  const [reynard] = search("HGSW 2093", LOWES_MATCHES);
  assert.equal(reynard.code, "HGSW6348");
  assert.equal(search("Terracotta Pot", HGTV_HOME)[0], reynard);
  assert.equal(previousPaintLabel(reynard, "Terracotta Pot"), "HGSW2093 · Terracotta Pot");
  assert.equal(lookup.lookup("hgSw-2093").code, reynard.code);
  assert.equal(lookup.lookup("V138-4", "valspar").hex, dealer.hex);
  for (const code of ["CI93", "HGSW9179"]) {
    assert.equal(search(code)[0].available, false);
    assert.match(purchaseLabel(search(code)[0]), /reference only/);
    assert.deepEqual(search(code, LOWES_MATCHES), []);
    assert.deepEqual(search(code, VERIFIED_PAINT_COLORS), []);
    assert.throws(() => lookup.lookup(code), /unknown/);
  }
  assert.equal(search("Cottage Door")[0].code, "8004-38E");
  assert.equal(search("V138-4", VERIFIED_PAINT_COLORS)[0], dealer);
  assert.match(purchaseLabel(dealer), /dealer/);
  assert.deepEqual(search("V138-4", LOWES_MATCHES), []);
  assert.equal(search("2027 Color of the Year", LOWES_MATCHES)[0].code, "8004-38E");
  assert.equal(search("sw6941")[0].code, "SW 6941");
});

test("saved HGSW labels survive identical-hex ties and fallback never replaces a better can", () => {
  const duplicate = paints.filter(c => ["SW 6348","HGSW6348"].includes(c.code));
  const matches = findClosestPaintMatches("#b46848", duplicate.map(paintColor => ({
    paintColor, lab: hexToLab(paintColor.hex),
  })), 2, "independent", "Sherwin-Williams — HGSW6348 — Reynard");
  assert.equal(matches[0].paintColor.code, "HGSW6348");
  const primary = { paintColor: wall[0], distance: 3 };
  const backup = { paintColor: wall[1], distance: 4 };
  assert.ok(getLowesFallbackPaintColors(paints).every(c => !isLowesMatchColor(c) && c.code && c.available));
  for (const alternatives of [[], [{paintColor:dealer, distance:3}], [{paintColor:dealer, distance:5}]]) {
    const result = selectPaintMatchResults([primary, backup], alternatives, LOWES_WITH_FALLBACK);
    assert.equal(result.backupMatch, backup);
    assert.equal(result.hasBetterAlternative, false);
  }
});
