import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  PAINT_CATALOGS, ANY_PAINT_BRAND, HGTV_HOME, LOWES_MATCHES, LOWES_WITH_FALLBACK, VERIFIED_PAINT_COLORS,
  configuredPaintMixAnchors, isLowesMatchColor, purchaseLabel, retailerFor, lowesLookupCode, verifyLowesChip,
  SHERWIN, isSherwinColor, sherwinReference,
} from "./paint.ts";
import {
  getGroundablePaintColors, getLowesFallbackPaintColors, selectPaintMatchResults,
  findClosestPaintMatches,
} from "./paintMatch.ts";
import { hexToLab } from "./paintMixSimulator.ts";
import {
  MAX_PAINT_RESULTS, paintSearchLabel, parsePaintCodes, parsePaintQuery, previousPaintLabel,
  paintDeskCandidates, pickerPaintSearch, rankPaintSearch, searchPaints,
} from "./paintSearch.ts";
import { PAINT_BRAND_KEYS, createPaintLookup } from "./agentDesign/paintLookup.ts";

const paints = PAINT_CATALOGS
  .flatMap((dir) => JSON.parse(readFileSync(new URL("../../public/paints/" + dir + "/colors.json", import.meta.url))));
const wall = getGroundablePaintColors(paints, LOWES_MATCHES);
const search = (query, brand = ANY_PAINT_BRAND) => searchPaints(paints, brand, query);
const dealer = paints.find((c) => c.code === "V138-4");

test("Sherwin leads name ties while manufacturer, exact code and pool choices stay authoritative", () => {
  assert.equal(search("Terra Brun")[0].code, "SW 6048");
  assert.equal(search("Weathervane")[0].code, "SW 2927");
  assert.equal(search("SW 2927 Weathervane")[0].code, "SW 2927");
  assert.equal(search("Black Bean")[0].code, "SW 6006");
  assert.equal(search("Behr Black Bean")[0].code, "790D-7");
  assert.equal(search("Valspar Weathervane")[0].code, "M360");
  assert.equal(search("HGSW6048")[0].brand, HGTV_HOME);
  assert.equal(search("HGTV Home Terra Brun")[0].code, "HGSW6048");
  assert.equal(search("M360")[0].brand, "Valspar");
  assert.deepEqual(search("HGSW6048", SHERWIN), []);
  assert.deepEqual(search("DE5000", SHERWIN), []);
  assert.equal(search("PPG 0993-1")[0].code, "PPG0993-1");
  assert.equal(search("BM 2011-10")[0].brand, "Benjamin Moore");
  assert.equal(search("Valspar 2011-10")[0].brand, "Valspar");
  assert.ok(paintSearchLabel(search("SW7105")[0]).includes("Also at Lowe’s"));
});

test("PRO+ custom references can be searched again without changing the source formula", () => {
  for (const code of ["SW 2927", "2167-20", "280D-4", "2011-6", "HGSW6048", "DE5000", "PPG0993-1"]) {
    const original = paints.find(c => c.code === code);
    assert.equal(search(sherwinReference(original))[0], original, code);
  }
  assert.deepEqual(search("Behr 280D-4 Pumpkin Pie"), []);
  const q = "Benjamin Moore 2167-20 Pumpkin Pie";
  assert.deepEqual(paintDeskCandidates(paints, q, rankPaintSearch(paints, LOWES_MATCHES, q).results)
    .map(paint => paint.code), ["2167-20"]);
});

test("desk guidance keeps unlisted Nevada formulas separate from similar Lowe’s search hits", () => {
  const desk = query => paintDeskCandidates(paints, query, rankPaintSearch(paints, LOWES_MATCHES, query).results)
    .map(c => c.code).sort();
  for (const [query, code] of [["SW 2927", "SW 2927"], ["SW2924", "SW 2924"],
    ["Caramel Sundae", "280D-4"], ["2167-20", "2167-20"], ["Woodsy Brown", "SW 2924"]]) {
    assert.deepEqual(desk(query), [code], query);
  }
  assert.deepEqual(desk("Weathervane"), ["M360", "SW 2927"]);
  assert.deepEqual(desk("Pumpkin Pie"), ["2167-20", "DE5228"]);
  for (const listed of ["SW 7105", "SW7722", "SW6636", "SW6048", "HGSW6048", "8002_12F", "2011-6", "SW292", "unknown"])
    assert.deepEqual(desk(listed), [], listed);
  const wrongTwin = [
    {name:"An unrelated tint", code:"HGSW2927", brand:HGTV_HOME, hex:"#ffffff", retailer:"Lowe's"},
    paints.find(c => c.code === "SW 2927"),
  ];
  assert.deepEqual(searchPaints(wrongTwin, LOWES_MATCHES, "SW2927"), []);
});

test("Lowe’s catalog matches only current retail codes, including both mixing paints", () => {
  assert.equal(wall.filter((c) => c.brand === "Valspar").length, 1596);
  assert.equal(wall.filter((c) => c.brand === HGTV_HOME).length, 900);
  const alsoAtLowes = wall.filter(c => c.brand === "Sherwin-Williams");
  assert.equal(alsoAtLowes.length, 636);
  assert.equal(wall.length, 3132);
  assert.ok(wall.every(c => retailerFor(c) === (isSherwinColor(c) ? SHERWIN : "Lowe's") && c.code && c.available));
  assert.ok(alsoAtLowes.every(c => !c.archived && c.retailer === "Sherwin-Williams"));
  assert.equal(new Set(wall.map(c => c.code)).size, wall.length);
  for (const c of [dealer, {brand:"Valspar"}, {brand:"PPG", code:"X", retailer:"Lowe's"}]) {
    assert.equal(isLowesMatchColor(c), false);
  }
  const anchors = configuredPaintMixAnchors(paints);
  assert.deepEqual(anchors.map(c => [c.brand, c.code, c.name, c.hex]), [
    ["Valspar", "8006-8G", "Tuxedo", "#22262b"],
    ["Valspar", "7006-24", "Ultra White", "#f8f8f3"],
  ]);
  assert.ok(anchors.every(c => wall.includes(c)));
});

test("Lowe’s includes confirmed regular SW numbers and preserves archived paint-desk targets", () => {
  for (const [code, name] of [
    ["SW7105", "Paperwhite"], ["SW7722", "Travertine"], ["SW6636", "Husky Orange"],
    ["SW2803", "Rookwood Terra Cotta"], ["HGSW6048", "Terra Brun"],
    ["8002-12F", "Red Maple"], ["2011-6", "Cowboy Suede"],
  ]) {
    const [c] = search(code, LOWES_MATCHES);
    assert.equal(c.name, name);
    assert.equal(lowesLookupCode(c), code);
    assert.equal(search(name, LOWES_MATCHES)[0].name, name);
  }
  for (const code of ["SW2927", "SW2924", "SW6363", "SW9512", "SW7119", "HGSW7105"]) {
    assert.deepEqual(search(code, LOWES_MATCHES), [], code);
  }
  assert.equal(search("SW 6048", LOWES_MATCHES)[0].code, "HGSW6048");
  assert.equal(search("8002_12F", LOWES_MATCHES)[0].name, "Red Maple");
  assert.equal(search("Plantation Shutters", LOWES_MATCHES)[0].code, "SW 7520");
  assert.ok(verifyLowesChip(search("HGSW2503", LOWES_MATCHES)[0]));
  assert.equal(verifyLowesChip(search("SW7105", LOWES_MATCHES)[0]), false);
  assert.deepEqual(parsePaintCodes("8002_12F, 2011_6", paints).map(r => r.color.code), ["8002-12F", "2011-6"]);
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
  assert.equal(search("#b46848")[0].code, "SW 6348");
  assert.equal(search("#b46848", LOWES_MATCHES)[0].code, "HGSW6348");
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

test("all catalog sources participate in code lookup, search and verified matching", () => {
  assert.deepEqual([...PAINT_CATALOGS].sort(), [...PAINT_BRAND_KEYS].sort());
  const lookup = createPaintLookup();
  const verified = getGroundablePaintColors(paints, VERIFIED_PAINT_COLORS);
  const archive = verified.filter(p => p.brand === "Sherwin-Williams" && p.archived);
  assert.equal(archive.length, 220);
  assert.equal(verified.length, 20280);
  assert.ok(archive.every(c => isSherwinColor(c) && !isLowesMatchColor(c) &&
    paintSearchLabel(c).includes("Archive · Check paint line")));
  for (const code of ["SW 2927", "SW 2924", "PPG0993-1", "00NN 05/000", "DE5000", "DEBN15", "HC-70", "PM-19"]) {
    const [match] = search(code, VERIFIED_PAINT_COLORS);
    assert.equal(match.code, code);
    assert.equal(lookup.lookup(code).hex, match.hex);
    assert.ok(!isLowesMatchColor(match));
  }
  assert.equal(search("COL0993-1")[0].code, "PPG0993-1");
  assert.equal(lookup.lookup("COL0993-1").code, "PPG0993-1");
  assert.equal(rankPaintSearch(paints, ANY_PAINT_BRAND, "#DE5000").targetHex, "#DE5000");
  assert.equal(search("DEA100")[0].name, "Putnam Plum");
  assert.deepEqual(parsePaintCodes("SW 2927, PPG0993-1, COL0993-1, 00NN 05/000, DEBN15", paints)
    .map(r => r.color?.code), ["SW 2927", "PPG0993-1", "PPG0993-1", "00NN 05/000", "DEBN15"]);
});

test("pasted lists keep every verified paint code and disambiguate the two shared numbers", () => {
  const all = getGroundablePaintColors(paints, VERIFIED_PAINT_COLORS);
  const entries = all.map(p => p.brand === "Benjamin Moore" ? "BM " + p.code : p.code);
  const parsed = parsePaintCodes(entries.join(", "), paints);
  assert.equal(parsed.length, all.length);
  for (let i = 0; i < all.length; i++) assert.equal(parsed[i].color, all[i], entries[i]);
  assert.deepEqual(parsePaintCodes("BM 2011-10, 2011-10, Behr M500-7, HC-70, 1232", paints)
    .map(hit => hit.color?.brand), ["Benjamin Moore", "Valspar", "Behr", "Benjamin Moore", "Benjamin Moore"]);
});

test("all PRO+ order references paste back as the exact manufacturer and code", () => {
  const all = getGroundablePaintColors(paints, VERIFIED_PAINT_COLORS);
  const parsed = parsePaintCodes(all.map(sherwinReference).join("\n"), paints);
  assert.equal(parsed.length, all.length);
  for (let i = 0; i < all.length; i++) assert.equal(parsed[i].color, all[i], sherwinReference(all[i]));
  for (const wrong of ["Valspar 280D-4", "Behr 280D-4 Pumpkin Pie", "HGTV Home SW 2927"]) {
    assert.deepEqual(parsePaintCodes(wrong, paints), [{ code: wrong, color: undefined }]);
  }
});

test("retired exact searches offer listed alternatives only in the picker", () => {
  for (const q of ["Peaceful Slumber", "CI196", "Valspar CI 196", "CI196 Peaceful Slumber"]) {
    const { reference, results, targetHex } = pickerPaintSearch(paints, LOWES_MATCHES, q);
    assert.equal(reference.code, "CI196");
    assert.equal(targetHex, "#7C9DAC");
    assert.equal(results[0].paintColor.code, "4007-6A");
    assert.ok(results.every(r => isLowesMatchColor(r.paintColor)));
    assert.deepEqual(search(q, LOWES_MATCHES), []);
  }
  for (const q of ["CI93", "HGSW9179"]) {
    assert.equal(pickerPaintSearch(paints, LOWES_MATCHES, q).reference.code, q);
  }
  for (const q of ["CI", "SW 2927", "HGSW2093", "Nostalgia", ""]) {
    assert.equal(pickerPaintSearch(paints, LOWES_MATCHES, q).reference, undefined);
  }
});

test("old saved metadata cannot resurrect a retired or dealer-only Lowe's code", () => {
  const native = paints.filter(p => ["Valspar", HGTV_HOME].includes(p.brand));
  for (const p of native) {
    const stale = { ...p, available: true, retailer: "Lowe's" };
    assert.equal(isLowesMatchColor(stale), p.available === true && p.retailer === "Lowe's", p.code);
    if (p.available === false) assert.equal(getGroundablePaintColors([stale], VERIFIED_PAINT_COLORS).length, 0);
  }
  assert.equal(isLowesMatchColor({brand:"Valspar",code:"CI99999"}), false);
  assert.equal(isLowesMatchColor({brand:"Valspar",code:"4007_6a"}), true);
});
