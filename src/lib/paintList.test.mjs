import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ANY_PAINT_BRAND, LOWES_MATCHES, LOWES_WITH_FALLBACK, isLowesMatchColor, purchaseLabel } from "./paint.ts";
import { buildPaintList, paintListHtml, paintListText } from "./paintList.ts";

const catalog = ["sherwin", "valspar", "hgtv_home", "behr", "ppg", "benjamin_moore"].flatMap(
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
  assert.match(text, /Check sample/);
  assert.ok(!text.includes(row.backup.paintColor.code));
  assert.match(paintListHtml(list, options), /Outside Lowe’s/);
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
