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
import {
  MAX_PAINT_RESULTS, parsePaintCodes, parsePaintQuery, previousPaintLabel,
  rankPaintSearch, searchPaints,
} from "./paintSearch.ts";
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

test("only complete hex and RGB inputs turn on color matching", () => {
  for (const input of ["#7a8f97", "7A8F97", " 122,143,151 ", "RGB(122, 143, 151)"]) {
    assert.equal(parsePaintQuery(input), "#7A8F97");
  }
  assert.equal(parsePaintQuery("#AbC"), "#AABBCC");
  assert.equal(parsePaintQuery("0, 255, 9"), "#00FF09");
  for (const input of [
    "", "M101", "CI93", "HGSW2093", "8004-38E", "ACE", "red", "#1234", "#12345678",
    "rgb(20,21,22", "255,256,2", "0,-1,0", "12,3.5,0", "1,2,3,4", "rgb(11,12,13) text",
  ]) {
    assert.equal(parsePaintQuery(input), undefined, input);
  }
  assert.equal(search("M101")[0].name, "Raspberry Truffle");
  assert.equal(search("HGSW2093")[0].code, "HGSW6348");
  assert.equal(search("").length, 0);
});

test("screen colors rank by ΔE with codes from the selected wall and stable retailer ties", () => {
  const { targetHex, results } = rankPaintSearch(paints, LOWES_MATCHES, "rgb(122,143,151)");
  assert.equal(targetHex, "#7A8F97");
  assert.equal(results.length, wall.length);
  assert.equal(results[0].paintColor.code, "8004-38E");
  assert.equal(results[0].distance, 0);
  assert.ok(results.every(({ paintColor, distance }, i) =>
    isLowesMatchColor(paintColor) && Number.isFinite(distance) &&
    (i === 0 || distance >= results[i - 1].distance)
  ));
  assert.deepEqual(search("7a8f97", LOWES_MATCHES), results.slice(0, MAX_PAINT_RESULTS).map(r => r.paintColor));
  const same = [dealer, results[0].paintColor, { ...dealer, available: false }];
  assert.deepEqual(searchPaints(same, ANY_PAINT_BRAND, "#7a8f97"), [same[1], same[0]]);
  assert.equal(search("#b46848")[0].code, "HGSW6348");
  assert.equal(search("#b46848", "Sherwin-Williams")[0].code, "SW 6348");
  assert.ok(paints.every(p => !Object.hasOwn(p, "distance")));
});

test("browsing exposes all pages while first-page lookup stays capped", () => {
  const { results } = rankPaintSearch(paints, LOWES_MATCHES, "");
  assert.equal(results.length, wall.length);
  assert.equal(new Set(results.map(r => r.paintColor.code)).size, wall.length);
  assert.equal(search("", LOWES_MATCHES).length, MAX_PAINT_RESULTS);
  const matching = rankPaintSearch(paints, LOWES_MATCHES, "blue").results;
  assert.ok(matching.length > MAX_PAINT_RESULTS);
  assert.ok(matching.every(({ paintColor }) => isLowesMatchColor(paintColor)));
});
