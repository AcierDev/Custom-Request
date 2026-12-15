import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { normalizeHgtvHomeColors } from "./import-hgtv-home.mjs";

const reynard = {
  brandKey: "HGSW",
  colorNumber: "6348",
  name: "Reynard",
  hex: "#b46848",
  red: 180,
  green: 104,
  blue: 72,
};
const wall = { ...reynard, archived: false, lrv: 20 };
const hgtv = {
  ...reynard,
  legacyColor: { name: "Terracotta Pot", colorNumber: "2093" },
};
const reference = {
  brandKey: "HGSW",
  colorNumber: "9179",
  name: "Anchors Aweigh",
  hex: "#2b3441",
  red: 43,
  green: 52,
  blue: 65,
  legacyColor: { name: "Anchors Aweigh", colorNumber: "9179" },
};

test("only current Lowe's wall codes are eligible, old labels point at the current row", () => {
  const colors = normalizeHgtvHomeColors(
    [{ brandKey: "" }, wall],
    [reference, hgtv],
  );
  assert.deepEqual(colors, [
    {
      name: "Reynard",
      code: "HGSW6348",
      hex: "#b46848",
      brand: "HGTV Home by Sherwin-Williams",
      retailer: "Lowe's",
      available: true,
      lrv: 20,
      previousCode: "HGSW2093",
      previousName: "Terracotta Pot",
    },
    {
      name: "Anchors Aweigh",
      code: "HGSW9179",
      hex: "#2b3441",
      brand: "HGTV Home by Sherwin-Williams",
      retailer: "Lowe's",
      available: false,
    },
  ]);
});

test("preserves leading zeros, casing from Lowe's and excludes archived rows", () => {
  const row = { ...wall, colorNumber: "0024", archived: true };
  const other = {
    ...hgtv,
    name: "REYNARD",
    colorNumber: "0024",
    legacyColor: { name: "Reynard", colorNumber: "0001" },
  };
  const [color] = normalizeHgtvHomeColors([row], [other]);
  assert.equal(color.code, "HGSW0024");
  assert.equal(color.name, "Reynard");
  assert.equal(color.previousCode, "HGSW0001");
  assert.equal(color.previousName, undefined);
  assert.equal(color.available, false);
});

test("refuses malformed data and conflicts between feeds", () => {
  for (const change of [
    { colorNumber: "12" },
    { red: 99 },
    { name: "" },
    { archived: undefined },
    { lrv: -1 },
    { hex: "b46848" },
  ]) {
    assert.throws(() => normalizeHgtvHomeColors([{ ...wall, ...change }], [hgtv]));
  }
  assert.throws(() => normalizeHgtvHomeColors([wall, wall], [hgtv]), /duplicate/);
  assert.throws(() => normalizeHgtvHomeColors([wall], [reference]), /missing/);
  assert.throws(
    () => normalizeHgtvHomeColors([wall], [{ ...hgtv, name: "Other" }]),
    /disagree/,
  );
});

test("an old code must never shadow another current or reference paint", () => {
  const conflicting = { ...reference, colorNumber: "2093" };
  assert.throws(
    () => normalizeHgtvHomeColors([wall], [hgtv, conflicting]),
    /collision/,
  );
});

test("the published HGTV deck keeps verified chip aliases separate from references", async () => {
  const path = new URL("../../public/paints/hgtv_home/colors.json", import.meta.url);
  const colors = JSON.parse(await readFile(path, "utf8"));
  const byCode = new Map(colors.map((c) => [c.code, c]));
  const former = colors.filter((c) => c.previousCode);
  assert.ok(colors.filter((c) => c.available).length >= 900);
  assert.ok(former.length >= 855);
  assert.equal(
    new Set([...byCode.keys(), ...former.map((c) => c.previousCode)]).size,
    colors.length + former.length,
  );
  assert.equal(byCode.get("HGSW6204").previousCode, "HGSW3287");
  assert.equal(byCode.get("HGSW6285").previousName, "Principal Grape");
  assert.equal(byCode.get("HGSW6831").previousName, "Opulant Purple");
  assert.equal(byCode.get("HGSW3244").hex, byCode.get("HGSW9130").hex);
  assert.equal(byCode.get("HGSW3244").available, false);
  assert.equal(byCode.get("HGSW9130").available, true);
});
