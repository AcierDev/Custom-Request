import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  PAINT_CATALOGS, VERIFIED_PAINT_COLORS, ANY_PAINT_BRAND, LOWES_MATCHES, LOWES_WITH_FALLBACK,
  SHERWIN, isLowesMatchColor, isSherwinColor, purchaseLabel, sherwinProductUrl,
} from "./paint.ts";
import {
  buildPaintList, officialPaintQuery, paintListHtml, paintListSubset, paintListText, readOfficialPaintLink,
} from "./paintList.ts";

const catalog = PAINT_CATALOGS.flatMap(
  (key) => JSON.parse(readFileSync(new URL("../../public/paints/" + key + "/colors.json", import.meta.url))),
);
const options = { title: "Nevada", size: "Quart", sheen: "Satin" };
const color = (code) => catalog.find((c) => c.code === code);

test("links distinguish SW, best matches, native, custom and legacy Lowe’s scopes without leaking other parameters", () => {
  const defaults = { title: "Nevada", size: "Gallon", sheen: "Satin", scope: "all", catalog: false };
  for (const list of ["sherwin", "native", "custom", "desk", "listed", "all", "catalog"]) {
    const settings = {
      ...defaults,
      scope: list === "sherwin" || list === "catalog" ? "all" : list,
      catalog: list === "catalog",
      ...(list === "sherwin" ? { sherwin: true } : {}),
    };
    const params = new URLSearchParams(officialPaintQuery({ ...settings, id: "private", draft: "unpublished" }));
    assert.equal(params.get("tab"), "official");
    assert.equal(params.get("list"), list);
    assert.deepEqual([...params.keys()].sort(), ["list", "paint", "sheen", "size", "tab"]);
    assert.deepEqual(readOfficialPaintLink(params, ["Nevada"]), settings);
    assert.deepEqual(readOfficialPaintLink(new URLSearchParams("paint=Nevada&list=" + list), ["Nevada"]), settings);
    params.set("size", "Sample (8 oz)");
    params.set("sheen", "Semi-Gloss");
    assert.deepEqual(readOfficialPaintLink(params, ["Nevada"]), { ...settings, size: "Sample (8 oz)", sheen: "Semi-Gloss" });
  }
  assert.deepEqual(readOfficialPaintLink(new URLSearchParams("paint=Nevada"), ["Nevada"]), { ...defaults, sherwin: true });
  for (const bad of ["paint=private", "paint=Nevada&list=xyz", "paint=Nevada&id=other",
    "paint=Nevada&sheen=unknown", "paint=Nevada&size=2"]) {
    assert.equal(readOfficialPaintLink(new URLSearchParams(bad), ["Nevada"]), undefined);
  }
});

const nevada = ["F6EEDD","EDD3B1","E2A573","D4743B","BA5D32","8D4628","723B24","573020","41281B","2B1F16"]
  .map(hex => ({hex: "#" + hex}));

test("paint links retain the SW color and product without forwarding store or account data", () => {
  for (const [name, slug] of [
    ["SW 2927", "all-surface-enamel-latex"],
    ["SW 6636", "duration-home-interior-acrylic-latex"],
    ["SW 7105", "superpaint-interior-acrylic-latex"],
  ]) {
    const link = new URL(sherwinProductUrl(color(name), true));
    assert.equal(link.origin, "https://www.sherwin-williams.com");
    assert.equal(link.pathname, "/homeowners/products/" + slug);
    assert.equal(link.search, "?colorPartNumber=" + name.replace(" ", "") + "&colorType=PALETTE");
    assert.equal(new URL(sherwinProductUrl(color(name), false)).searchParams.get("selectedColorNumber"), name.replace(" ", ""));
  }
  assert.equal(new URL(sherwinProductUrl(color("2011-6"), true)).search, "");
});

test("mixed line sheen advice follows the actual filtered satin gallons", () => {
  const list = buildPaintList(catalog, nevada, VERIFIED_PAINT_COLORS, "independent");
  const gallon = { ...options, size: "Gallon" };
  for (const render of [paintListText, paintListHtml]) {
    assert.match(render(list, gallon), /Compare dried samples/);
    assert.match(render(list, { ...gallon, scope: "native" }), /Compare dried samples/);
    assert.doesNotMatch(render(list.slice(-2), gallon), /Compare dried samples/);
    for (const changes of [{ sheen: "Flat" }, { size: "Quart" }, { scope: "custom" }, { scope: "desk" }, { scope: "listed" }]) {
      assert.doesNotMatch(render(list, { ...gallon, ...changes }), /Compare dried samples/);
    }
  }
});

test("Nevada best colors export six native codes and four exact PRO+ references alongside the prior Lowe’s lists", () => {
  const list = buildPaintList(catalog, nevada, VERIFIED_PAINT_COLORS, "independent");
  const saved = structuredClone(list);
  const subset = scope => paintListSubset(list, scope).flat().map(r => [r.position, r.primary.paintColor.code]);
  assert.deepEqual(subset("native"), [[1,"SW 7105"],[2,"SW 7722"],[5,"SW 6636"],[8,"SW 6048"],[9,"SW 2924"],[10,"SW 2927"]]);
  assert.deepEqual(subset("custom"), [[3,"280D-4"],[4,"2167-20"],[6,"8002-12F"],[7,"2011-6"]]);
  assert.deepEqual(subset("listed"), [[1,"SW 7105"],[2,"SW 7722"],[5,"SW 6636"],[6,"8002-12F"],[7,"2011-6"],[8,"HGSW6048"]]);
  assert.deepEqual(subset("desk"), [[3,"280D-4"],[4,"2167-20"],[9,"SW 2924"],[10,"SW 2927"]]);
  const print = (scope, renderer) => renderer(list, { ...options, size: "Gallon", scope });
  for (const renderer of [paintListText, paintListHtml]) {
    const native = print("native", renderer);
    assert.match(native, /Sherwin-Williams/);
    assert.match(native, /SW 7105 Paperwhite.*#1 · 99[.]8% match.*SuperPaint Interior/);
    assert.match(native, /SW 6636 Husky Orange.*#5.*Duration Home/);
    assert.match(native, /SW 6048 Terra Brun.*#8/);
    assert.match(native, /SW 2924 Woodsy Brown.*#9.*All Surface Enamel Latex/);
    assert.match(native, /SW 2927 Weathervane.*#10 · 98[.]1% match.*All Surface Enamel Latex/);
    assert.doesNotMatch(native, /Lowe’s|HGSW|PRO\+ custom|Ask desk|Backup|\$/);
    const custom = print("custom", renderer);
    assert.match(custom, /Sherwin-Williams/);
    assert.match(custom, /PRO\+ custom requests/);
    assert.match(custom, /Behr 280D-4 Caramel Sundae.*#3/);
    assert.match(custom, /Benjamin Moore 2167-20 Pumpkin Pie.*#4/);
    assert.match(custom, /Valspar 8002-12F Red Maple.*#6/);
    assert.match(custom, /Valspar 2011-6 Cowboy Suede.*#7/);
    assert.match(custom, /Verify base and sample/);
    assert.doesNotMatch(custom, /Lowe’s|SW 2927|SuperPaint|Backup|\$/);
    const counter = print("desk", renderer);
    assert.match(counter, /paint desk/i);
    assert.match(counter, /Satin · Gallon/);
    assert.match(counter, /SW 2927.*#10 · 98[.]1% match/);
    assert.doesNotMatch(counter, /Paperwhite|Black Bean|HGSW|Backup/);
    const online = print("listed", renderer);
    assert.match(online, /SW7105/);
    assert.match(online, /HGSW6048/);
    assert.doesNotMatch(online, /292[47]|Pumpkin Pie|Caramel Sundae|Backup|Black Bean/);
  }
  assert.equal(list.length, 10);
  assert.deepEqual(list, saved);
  assert.equal((print("native", paintListHtml).match(/<li>/g) ?? []).length, 6);
  assert.equal((print("custom", paintListHtml).match(/<li>/g) ?? []).length, 4);
  assert.equal((print("desk", paintListHtml).match(/<li>/g) ?? []).length, 4);
  assert.equal((print("listed", paintListHtml).match(/<li>/g) ?? []).length, 6);
});

test("the SW-only catalog shows known product lines exclusively for one-gallon satin orders", () => {
  const list = buildPaintList(catalog, nevada, SHERWIN, "independent");
  assert.equal(list.length, 10);
  assert.ok(list.flat().every(row => isSherwinColor(row.primary.paintColor)));
  assert.equal(paintListSubset(list, "custom").length, 0);
  for (const render of [paintListText, paintListHtml]) {
    const output = render(list, { ...options, size: "Gallon", sherwin: true });
    assert.match(output, /Sherwin-Williams/);
    assert.match(output, /SW 0008 Cajun Red.*#6/);
    assert.match(output, /SW 2839 Roycroft Copper Red.*#7/);
    assert.doesNotMatch(output, /Lowe’s|PRO\+ custom|\$/);
    for (const other of [options, { ...options, size: "Gallon", sheen: "Flat" }]) {
      const different = render(list, other);
      assert.doesNotMatch(different, /SuperPaint|All Surface Enamel|Duration Home/);
      assert.match(different, /Check product line/);
    }
  }
});

test("Lowe’s counterparts require matching number, name, published color and availability, and never replace selected codes", () => {
  const sw = color("SW 6048");
  const hgtv = color("HGSW6048");
  const match = (catalog, palette = [{ hex: sw.hex }]) =>
    buildPaintList(catalog, palette, VERIFIED_PAINT_COLORS, "independent");
  for (const other of [[], ...[
    { ...hgtv, code: "HGSW0001" }, { ...hgtv, name: "Same number" },
    { ...hgtv, hex: "#5a382e" }, { ...hgtv, available: false }, { ...hgtv, archived: true },
    { ...hgtv, retailer: "Independent" }, { ...hgtv, brand: "Valspar" },
  ].map(paint => [paint])]) {
    const list = match([sw, ...other]);
    assert.equal(paintListSubset(list, "listed").length, 0);
    assert.equal(paintListSubset(list, "desk")[0][0].primary.paintColor.code, "SW 6048");
  }
  const selected = { hex: sw.hex, name: purchaseLabel(sw), paintMatch: 100 };
  const saved = match([sw, hgtv], [selected, { hex: sw.hex }]);
  assert.equal(paintListSubset(saved, "listed").length, 0);
  assert.deepEqual(paintListSubset(saved, "desk"), saved);
  const mixed = match([sw, hgtv], [{ hex: sw.hex }, { hex: hgtv.hex, name: purchaseLabel(hgtv), paintMatch: 100 }]);
  assert.equal(mixed.length, 2);
  const listed = paintListSubset(mixed, "listed");
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0].map(row => row.position), [1, 2]);
  assert.equal(mixed[0][0].primary.paintColor.code, "SW 6048");
});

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

test("a reopened Lowe’s conversion keeps its chosen paint and backup, even with new filter defaults", () => {
  const [[saved]] = buildPaintList(catalog, [{ hex: "#2B1F16" }], LOWES_WITH_FALLBACK, "independent");
  const swatch = {
    name: purchaseLabel(saved.primary.paintColor), hex: saved.primary.paintColor.hex.toUpperCase(),
    paintSourceHex: saved.sourceHex, paintMatch: 92, paintBackup: purchaseLabel(saved.backup.paintColor),
    paintLowesWarning: true,
  };
  const reopened = buildPaintList(catalog, [swatch], VERIFIED_PAINT_COLORS, "independent");
  assert.deepEqual(reopened, [[saved]]);
  const lowes = { ...options, catalog: true };
  assert.match(paintListText(reopened, lowes), /Lowe’s.*\n.*\n.*HGSW6006.*92[.]4% match · Check sample/);
  assert.match(paintListText(reopened, options), /HGTV Home HGSW6006 Black Bean.*PRO\+ custom/);
  assert.doesNotMatch(paintListText(reopened, options), /SW 2927/);
  assert.match(paintListHtml(reopened, lowes), /HGSW6006.*Outside Lowe’s.*SW 2927/);
});

test("partial conversions keep exact codes and only match the remaining colors through the current filter", () => {
  const chosen = color("SW 6348");
  const swatch = {
    hex: chosen.hex, name: purchaseLabel(chosen), paintSourceHex: chosen.hex, paintMatch: 100,
  };
  const list = buildPaintList(catalog, [swatch, { hex: chosen.hex }], LOWES_MATCHES, "lighter");
  assert.deepEqual(list.map(([row]) => row.primary.paintColor.code), ["SW 6348", "HGSW6348"]);
  assert.doesNotMatch(paintListText(list, options), /Nevada · Lowe’s/);
  // A removed, retired or reassigned formula must never silently become another purchase.
  for (const paints of [[], [{ ...chosen, available: false }], [{ ...chosen, hex: "#aaaaaa" }]]) {
    assert.deepEqual(buildPaintList([...paints, color("HGSW6348")], [swatch, { hex: chosen.hex }], LOWES_MATCHES, "independent"), []);
  }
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
  assert.match(paintListHtml(list, { ...options, catalog: true }), /Outside Lowe’s.*Weathervane · 98[.]1% match/);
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
    assert.deepEqual(matches.map(r => r.primary.paintColor.code), ["2011-6", "SW 6048", "SW 2924", "SW 2927"]);
    assert.deepEqual(matches.slice(2).map(r => r.primary.distance.toFixed(1)), ["1.8", "1.9"]);
    assert.match(paintListText(buildPaintList(catalog, palette, brand, "independent"), options), /SW 2927 Weathervane · Archive/);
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
