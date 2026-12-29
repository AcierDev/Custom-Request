import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PAINT_CATALOGS, VERIFIED_PAINT_COLORS, ANY_PAINT_BRAND, LOWES_MATCHES, LOWES_WITH_FALLBACK, isLowesMatchColor, purchaseLabel } from "./paint.ts";
import { buildPaintList, paintListHtml, paintListText } from "./paintList.ts";

const catalog = PAINT_CATALOGS.flatMap(
  (key) => JSON.parse(readFileSync(new URL("../../public/paints/" + key + "/colors.json", import.meta.url))),
);
const options = { title: "Nevada", size: "Quart", sheen: "Satin" };
const color = (code) => catalog.find((c) => c.code === code);

test("paint lists preserve source colors, group repeated codes and leave saved data unchanged", () => {
  const palette = [
    { hex: "#FFFFFF", paintSourceHex: color("V138-4").hex, name: "Old match" },
    { hex: "#b46848" },
    { hex: "#7A8F97" },
  ];
  const original = structuredClone(palette);
  const list = buildPaintList(catalog, palette, LOWES_MATCHES, "independent");
  assert.deepEqual(list.map((group) => group.map((row) => row.position)), [[1, 3], [2]]);
  assert.deepEqual(list.map(([row]) => row.primary.paintColor.code), ["8004-38E", "HGSW6348"]);
  assert.ok(list.flat().every((r) => !r.checkSample && isLowesMatchColor(r.backup.paintColor)));
  assert.deepEqual(palette, original);
  const text = paintListText(list, options);
  assert.match(text, /Satin · Quart/);
  assert.equal(text.match(/8004-38E/g)?.length, 1);
  assert.doesNotMatch(text, /V138-4/);
  const group = structuredClone(list[0]);
  group[0].primary.distance = 1;
  group[1].primary.distance = 2.3;
  for (const output of [paintListText([group], options), paintListHtml([group], options)]) {
    assert.match(output, /97[.]7% match minimum/);
    assert.doesNotMatch(output, /ΔE/);
  }
});

test("different counter identifiers with identical RGB keep their original brand", () => {
  const palette = ["HGSW6348", "SW 6348"].map(color).map(c => ({ hex: c.hex, name: purchaseLabel(c) }));
  assert.equal(buildPaintList(catalog, palette, ANY_PAINT_BRAND, "independent").length, 2);
  assert.equal(buildPaintList(catalog, palette, LOWES_MATCHES, "independent").length, 1);
});

test("the Nevada dark brown calls for a sample, with any outside alternative kept off the purchase list", () => {
  const list = buildPaintList(catalog, [{ hex: "#2B1F16" }], LOWES_WITH_FALLBACK, "independent");
  const [[row]] = list;
  assert.equal(row.checkSample, true);
  assert.equal(row.outside, true);
  assert.equal(row.primary.paintColor.code, "HGSW6006");
  assert.ok(!isLowesMatchColor(row.backup.paintColor));
  const text = paintListText(list, options);
  assert.match(text, /92[.]4% match · Check sample/);
  assert.ok(!text.includes(row.backup.paintColor.code));
  assert.match(paintListHtml(list, options), /Outside Lowe’s.*Weathervane · 98[.]1% match/);
});

test("print labels paginate, repeat settings and escape titles and paint names", () => {
  const colors = catalog.filter(isLowesMatchColor).slice(0, 11);
  const list = buildPaintList(colors, colors, LOWES_MATCHES, "auto");
  list[0][0].primary.paintColor = { ...colors[0], name: "<b>swatch</b>" };
  const html = paintListHtml(list, { ...options, title: "<script>title & more</script>" });
  assert.doesNotMatch(html, /<script>|<b>swatch/);
  assert.match(html, /&lt;script&gt;title &amp; more/);
  assert.equal(html.match(/<section>/g)?.length, 3);
  assert.equal(html.match(/Satin · Quart/g)?.length, 3);
  assert.equal(html.match(/<li>/g)?.length, 11);
  assert.match(html, /3 \/ 3/);
});

test("Nevada matches include the orderable archive and keep the Lowe’s list separate", () => {
  const palette = [
    { hex: "#723b24" }, { hex: "#573020" },
    { hex: "#4f3426", paintSourceHex: "#41281b", name: "French Roast" },
    { hex: "#352d2b", paintSourceHex: "#2b1f16", name: "Bucktrout Brown" },
  ];
  const rank = (brand) => buildPaintList(catalog, palette, brand, "independent").flat();
  for (const brand of [ANY_PAINT_BRAND, VERIFIED_PAINT_COLORS]) {
    const matches = rank(brand);
    assert.deepEqual(matches.map(r => r.primary.paintColor.code), ["2011-6", "HGSW6048", "SW 2924", "SW 2927"]);
    assert.deepEqual(matches.slice(2).map(r => r.primary.distance.toFixed(1)), ["1.8", "1.9"]);
    assert.match(paintListText(buildPaintList(catalog, palette, brand, "independent"), options), /archive.*SW 2927.*Weathervane/);
  }
  const lowes = rank(LOWES_WITH_FALLBACK);
  assert.deepEqual(lowes.slice(2).map(r => r.backup.paintColor.code), ["SW 2924", "SW 2927"]);
  assert.ok(lowes.slice(2).every(r => r.outside && r.backup.distance < r.primary.distance));
  assert.ok(rank(LOWES_MATCHES).every(r => isLowesMatchColor(r.primary.paintColor) && isLowesMatchColor(r.backup.paintColor)));
});

test("optional recipes use the actual Valspar cans and improve on the displayed single paint", async () => {
  const { configuredPaintMixAnchors } = await import("./paint.ts");
  const { findCloserPaintMix } = await import("./paintMixOptimizer.ts");
  const { deltaE2000, hexToLab } = await import("./paintMixSimulator.ts");
  const anchors = configuredPaintMixAnchors(catalog);
  // Sapphire 4 has a numerical improvement that still displays as 98.8%.
  const targetHex = "#76C893";
  const single = color("460B-4");
  const primary = { paintColor: single, distance: deltaE2000(hexToLab(targetHex), hexToLab(single.hex)) };
  const candidates = [single, color("MQ4-46"), color("V071-5")];
  assert.equal(findCloserPaintMix(targetHex, primary, candidates, anchors), undefined);
  for (const [hex, code, adjustment] of [
    ["#34a0a4", "741", "7006-24"],
    ["#000000", "SW 2927", "8006-8G"],
  ]) {
    const paintColor = color(code);
    const target = hexToLab(hex);
    const primary = { paintColor, distance: deltaE2000(target, hexToLab(paintColor.hex)) };
    const recipe = findCloserPaintMix(hex, primary, [paintColor], anchors);
    assert.ok(recipe?.components.some(c => c.paintColor.code === adjustment));
    assert.ok(recipe.components.every(c => Number.isInteger(c.parts) && c.parts > 0));
    assert.equal(recipe.deltaE, deltaE2000(target, hexToLab(recipe.predictedHex)));
    assert.ok(recipe.deltaE < primary.distance);
    if (hex === "#000000") {
      // A much closer original paint was excluded from this candidate pool.
      assert.equal(findCloserPaintMix(hex, { ...primary, distance: 2 }, [paintColor], anchors), undefined);
    }
  }
});
