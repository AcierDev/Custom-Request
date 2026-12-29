import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { matchesSwatchStrip } from "../app/palette/components/ImageColorExtractor/recommendPhotoColors.ts";
import { recommendationSize } from "../app/palette/components/ImageColorExtractor/photoPicker.ts";
import {
  LOWES_MATCHES, PAINT_CATALOGS, SHERWIN, VERIFIED_PAINT_COLORS,
  isLowesMatchColor, isVerifiedPaint,
} from "./paint.ts";
import { compareOfficialPaints, comparisonCsv, comparisonGroups, customReference, needsSample } from "./officialComparison.ts";
import { buildPaintList } from "./paintList.ts";
import { DEFAULT_PAINT_MATCH_BRAND, LOWES_FALLBACK_MIN_DELTA_E } from "./paintMatch.ts";
import { deltaE2000, hexToLab } from "./paintMixSimulator.ts";

// Node needs the extension and an enum transform for the site's design names.
// Scope both to this one import so the paint modules run normally.
async function officialPalettes() {
  const maps = new URL("../typings/color-maps.ts", import.meta.url);
  const types = new URL("./types.ts", maps);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === maps.href && specifier === "./types") return next(types.href, context);
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url !== types.href) return next(url, context);
      const source = stripTypeScriptTypes(readFileSync(types, "utf8"), { mode: "transform" });
      return { source, format: "module", shortCircuit: true };
    },
  });
  try {
    const { DESIGN_COLORS } = await import(maps.href);
    const { ItemDesigns } = await import(types.href);
    return Object.values(ItemDesigns)
      .filter((name) => name !== ItemDesigns.Custom)
      .map((name) => [name, Object.values(DESIGN_COLORS[name])]);
  } finally {
    hook.deregister();
  }
}

test("all exported official PNG strips identify one ordered design, even with repeated colors", async () => {
  const palettes = await officialPalettes();
  for (const [design, colors] of palettes) {
    const { width } = recommendationSize({
      width: Math.ceil(2400 / colors.length) * colors.length, height: 640,
    });
    const row = [];
    for (let x = 0; x < width; x++) {
      const band = colors[Math.floor((x + 0.5) * colors.length / width)];
      const rgb = parseInt(band.hex.slice(1), 16);
      row.push(rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255);
    }
    const pixels = Uint8ClampedArray.from([...row, ...row]);
    const matched = palettes.filter(([, swatches]) => matchesSwatchStrip(pixels, width, swatches));
    assert.deepEqual(matched.map(([name]) => name), [design]);
    pixels[pixels.length - 1] = 0;
    assert.equal(matchesSwatchStrip(pixels, width, colors), false, design);
  }
});

test("comparison distinguishes native SW codes, custom references, Lowe’s coverage and sample checks", async () => {
  const catalog = PAINT_CATALOGS.flatMap((id) =>
    JSON.parse(readFileSync(new URL(`../../public/paints/${id}/colors.json`, import.meta.url), "utf8")),
  );
  const [, colors] = (await officialPalettes()).find(([design]) => design === "Nevada");
  const rows = [...compareOfficialPaints(catalog, [{ design: "Nevada", colors }])];
  const groups = comparisonGroups(rows, "nevAda");
  assert.equal(groups.all.length, 10);
  const positions = (matches) => matches.map(row => row.position).sort((a, b) => a - b);
  assert.deepEqual(positions(groups.sherwin), [6, 7, 8]);
  assert.deepEqual(positions(groups.custom), [3, 4, 6, 7]);
  assert.deepEqual(positions(groups.outsideLowes), [3, 4, 8, 9, 10]);
  assert.equal(groups.all[0].position, 7);
  assert.ok(groups.all.slice(1).every((row, i) => row.sherwin.distance <= groups.all[i].sherwin.distance));
  assert.deepEqual(groups.sample.map(row => row.position), [8]);
  assert.ok(groups.lowes.some(row => row.position === 10));
  for (const query of ["Nevada #1", "Nevada 1", "#1", "SW7105", "sw 7105", "#F6EEDD"]) {
    assert.deepEqual(comparisonGroups(rows, query).all.map(row => row.position), [1], query);
  }
  assert.deepEqual(positions(comparisonGroups(rows, "SW2927").outsideLowes), [10]);
  for (const query of ["SW 0008", "Cajun Red", "Valspar 8002-12F Red Maple", "8002_12F"]) {
    assert.deepEqual(positions(comparisonGroups(rows, query).custom), [6], query);
  }
  assert.equal(customReference(rows[2]), "Behr 280D-4 Caramel Sundae");
  assert.equal(customReference(rows[3]), "Benjamin Moore 2167-20 Pumpkin Pie");
  assert.equal(customReference(rows[5]), "Valspar 8002-12F Red Maple");
  assert.equal(customReference(rows[9]), "");
  // Terra Brun has equal published swatches for distinct SW and HGTV codes.
  assert.equal(rows[7].best.paintColor.code, "SW 6048");
  assert.equal(rows[7].lowes.paintColor.code, "HGSW6048");
  assert.equal(customReference({ ...rows[7], best: rows[7].lowes }), "");
  const csv = comparisonCsv(groups.outsideLowes);
  assert.equal(csv.split("\r\n").length, 7);
  assert.match(csv, /"Sherwin-Williams code".*"Best overall code".*"PRO\+ custom reference .*"Lowe’s code"/);
  assert.match(csv, /"SW 2927","Weathervane".*"Archive".*"Catalog code only · Confirm product and stock".*"Not listed","HGSW6006"/);
  assert.doesNotMatch(csv, /Ask desk/);
  assert.match(comparisonCsv(groups.custom), /"SW 0008","Cajun Red".*"Valspar 8002-12F Red Maple"/);
  assert.match(comparisonCsv(groups.all), /"SW 7105","Paperwhite".*"Sherwin-Williams".*"Lowe's".*"Listed","SW7105"/);
  // Catalog listings and online chip discrepancies are distinct.
  const alias = catalog.find(paint => paint.code === "SW 7520");
  const check = catalog.find(paint => paint.code === "HGSW2503");
  const samples = [alias, check].map((paintColor) => ({ ...rows[0], lowes: { paintColor, distance: 0 } }));
  assert.equal(comparisonGroups(samples, "Plantation Shutters").all.length, 1);
  assert.match(comparisonCsv(samples), /"SW7520","Plantation Shutters","Yes"/);
  assert.match(comparisonCsv(samples), /"HGSW2503","","Yes"/);
});

test("every official swatch gets the nearest SW, verified and Lowe's paints and correct sample flags", async (t) => {
  assert.equal(DEFAULT_PAINT_MATCH_BRAND, SHERWIN);
  const palettes = await officialPalettes();
  const catalog = PAINT_CATALOGS.flatMap((id) =>
    JSON.parse(readFileSync(new URL(`../../public/paints/${id}/colors.json`, import.meta.url), "utf8")),
  );
  const pools = [SHERWIN, VERIFIED_PAINT_COLORS, LOWES_MATCHES];
  const key = (color) => JSON.stringify([color.brand, color.code, color.hex]);
  const eligible = new Map(pools.map((pool) => [pool, new Set()]));
  const candidates = catalog.map((color) => {
    const verified = isVerifiedPaint(color);
    const lowes = isLowesMatchColor(color);
    const sherwin = verified && color.brand === "Sherwin-Williams" && /^SW\s*\d{4}$/.test(color.code);
    if (sherwin) eligible.get(SHERWIN).add(key(color));
    if (verified) eligible.get(VERIFIED_PAINT_COLORS).add(key(color));
    if (lowes) eligible.get(LOWES_MATCHES).add(key(color));
    return { color, verified, lowes, sherwin, lab: hexToLab(color.hex) };
  });

  // Exhaustive reference scan. No ranking, pruning, lightness filter or
  // fallback code from the matcher. Identical digital colors can tie.
  const cache = new Map();
  function nearest(hex) {
    if (cache.has(hex)) return cache.get(hex);
    const target = hexToLab(hex);
    const best = new Map();
    for (const { color, verified, lowes, sherwin, lab } of candidates) {
      if (!verified && !lowes) continue;
      const distance = deltaE2000(target, lab);
      for (const pool of pools) {
        if (!(pool === SHERWIN ? sherwin : pool === LOWES_MATCHES ? lowes : verified)) continue;
        if (!best.has(pool) || distance < best.get(pool).distance) best.set(pool, { color, distance });
      }
    }
    cache.set(hex, best);
    return best;
  }

  const report = Array.from(compareOfficialPaints(catalog,
    palettes.map(([design, colors]) => ({ design, colors }))));
  let swatches = 0;
  for (const [design, palette] of palettes) {
    assert.ok(palette.length > 0, design);
    swatches += palette.length;
    for (const pool of pools) {
      const rows = buildPaintList(catalog, palette, pool, "independent")
        .flat().sort((a, b) => a.position - b.position);
      assert.equal(rows.length, palette.length, design + " / " + pool);
      for (const [i, row] of rows.entries()) {
        const hex = palette[i].hex;
        const label = `${design} #${i + 1} ${hex} / ${pool}`;
        assert.equal(row.position, i + 1, label);
        assert.equal(row.sourceHex, hex, label);
        const comparison = report[swatches - palette.length + i];
        assert.equal(comparison.design, design);
        assert.equal(comparison.hex, hex);
        assert.equal(comparison.position, row.position);
        const match = pool === SHERWIN ? comparison.sherwin : pool === LOWES_MATCHES ? comparison.lowes : comparison.best;
        assert.deepEqual(match, row.primary);
        assert.equal(needsSample(match), row.checkSample);
        const { paintColor, distance } = row.primary;
        assert.ok(eligible.get(pool).has(key(paintColor)), label + " has an ineligible code");
        const expected = nearest(hex).get(pool);
        const actual = deltaE2000(hexToLab(hex), hexToLab(paintColor.hex));
        assert.ok(Math.abs(distance - actual) < 1e-8, label + " reports an incorrect distance");
        assert.ok(Math.abs(actual - expected.distance) < 1e-8,
          `${label} chose ${paintColor.code} over closer ${expected.color.code}`);
        assert.equal(row.checkSample, expected.distance >= LOWES_FALLBACK_MIN_DELTA_E, label);
      }
    }
  }
  assert.equal(report.length, swatches);
  const csv = comparisonCsv(report);
  assert.equal(csv.split("\r\n").length, swatches + 2);
  assert.match(csv, /"Nevada","10","#2B1F16".*"SW 2927","Weathervane"/i);
  assert.match(comparisonCsv([{...report[0], design: '=1,"swatch"'}]), /"'=1,""swatch"""/);
  assert.throws(() => [...compareOfficialPaints([], [])], /Incomplete catalog/);
  assert.throws(() => [...compareOfficialPaints(catalog.filter(c => c.brand !== SHERWIN), [])], /Incomplete catalog/);
  // A floor catches accidental omissions while allowing additions automatically.
  assert.ok(palettes.length >= 18 && swatches >= 215, "Official collection lost coverage");
  t.diagnostic(`${palettes.length} palettes, ${swatches} swatches, ${swatches * pools.length} paint selections`);
});
