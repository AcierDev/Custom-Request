import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseCards } from "./import-dunn-edwards.mjs";

const swatch = `<a href="https://www.dunnedwards.com/colors/browser/debn15/" class="color-code color-code-main"
  aria-label="color code" style="background-color: #856E6A"></a>
  <a data-key="DEBN15"><span class="sr-only">Add Rosy Taupe to favorites</span></a>`;

test("Dunn-Edwards pairs each visible chip with its own product code", () => {
  const [color] = parseCards(swatch);
  assert.deepEqual(color, {
    code: "DEBN15", name: "Rosy Taupe", hex: "#856e6a", brand: "Dunn-Edwards",
    retailer: "Dunn-Edwards", available: true,
  });
  assert.throws(() => parseCards(swatch.replace("debn15", "debn01")), /Mismatched/);
  assert.throws(() => parseCards(swatch + swatch.replace("#856E6A", "none")), /incomplete/);
  assert.throws(() => parseCards(""), /Missing/);
});

test("published general paint decks exclude specialty stain and flooring swatches", () => {
  const paints = JSON.parse(readFileSync(new URL("../../public/paints/dunn_edwards/colors.json", import.meta.url)));
  assert.equal(paints.length, 2167);
  assert.equal(new Set(paints.map(c => c.code)).size, paints.length);
  assert.ok(paints.every(p => p.available && !/^DE(SS|PF|FD|B\d)/.test(p.code)));
  for (const [code, hex] of [["DE5000", "#fee8f5"], ["DEBN77", "#656056"], ["DE1925", "#2e484f"]]) {
    assert.equal(paints.find(c => c.code === code)?.hex, hex);
  }
});
