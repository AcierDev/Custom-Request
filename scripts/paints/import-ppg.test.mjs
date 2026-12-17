import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadPpgColors } from "./import-ppg.mjs";

function swatch(code, name, rgb, col = code.replace("PPG", "COL")) {
  return `<div class="color-swatch ind w-dyn-item"><a>
    <div fs-list-field="color">${name}</div>
    <div fs-list-field="col">${col}</div>
    <div fs-list-field="number"><p>(${code})</p></div>
    <div style="background-color: rgb(${rgb})"></div></a></div>`;
}

function page(i, body, count = 1) {
  return `<div class="color-swatch-small w-dyn-item"><a>Ignore thumbnail</a></div>
    <a href="?small_page=2" aria-label="Next Page"></a><div aria-label="Page 1 of 5"></div>
    <div>${body}</div>
    ${i === count ? "" : `<a href="?large_page=${i + 1}" aria-label="Next Page"></a>`}
    <div aria-label="Page ${i} of ${count}"></div>`;
}

const first = swatch("PPG0993-1", "Peregrine", "213, 216, 217");
const second = swatch("PPG14-25", "Fisherman&#x27;s Net", "211, 209, 190");

test("uses the numbered wall pagination, printed PPG codes and RGB channels", async () => {
  const pages = [page(1, first, 2), page(2, second, 2)];
  const requests = [];
  const colors = await loadPpgColors(async (url) => {
    requests.push(url);
    return pages.shift();
  });
  assert.deepEqual(requests, [
    "https://www.glidden.com/all-color",
    "https://www.glidden.com/all-color?large_page=2",
  ]);
  assert.deepEqual(colors, [
    { name: "Peregrine", code: "PPG0993-1", hex: "#d5d8d9", brand: "PPG", retailer: "The Home Depot", available: true },
    { name: "Fisherman's Net", code: "PPG14-25", hex: "#d3d1be", brand: "PPG", retailer: "The Home Depot", available: true },
  ]);
});

test("a legacy name with identical RGB cannot borrow another paint's code", async () => {
  const previous = [
    { name: "PEREGRINE", hex: "#d5d8d7", brand: "PPG" },
    { name: "Legacy name", hex: "#d5d8d9", brand: "PPG" },
    { name: "FALLINGWATER<sup>®</sup> RED", hex: "#824e4a", brand: "PPG" },
  ];
  const load = async () => page(1, first + swatch("PPG13-02", "Fallingwater\ufffd Red", "130,78,74"));
  const colors = await loadPpgColors(load, previous);
  assert.equal(colors.length, 3);
  assert.equal(colors[1].name, "Fallingwater Red");
  assert.deepEqual(colors[2], { ...previous[1], available: false });
  assert.deepEqual(await loadPpgColors(load, colors), colors);
});

test("rejects incomplete pagination, mismatched codes, duplicate numbers and bad RGB", async () => {
  await assert.rejects(loadPpgColors(async () => page(2, first, 2)), /Incomplete/);
  await assert.rejects(loadPpgColors(async () => page(1, first, 2).replace("large_page=2", "large_page=3")), /Missing next/);
  await assert.rejects(loadPpgColors(async () => page(1, first.replace("COL0993-1", "COL0993-2"))), /inconsistent/);
  await assert.rejects(loadPpgColors(async () => page(1, first + first)), /Duplicate/);
  await assert.rejects(loadPpgColors(async () => page(1, first.replace("213", "256"))), /Invalid/);
  await assert.rejects(loadPpgColors(async () => page(1, first.replace("213, 216, 217", "") + second)), /Invalid/);
});

test("the catalog has unique purchase codes with no references in its active set", async () => {
  const colors = JSON.parse(await readFile(new URL("../../public/paints/ppg/colors.json", import.meta.url), "utf8"));
  const active = colors.filter((paint) => paint.available);
  assert.ok(active.length >= 2108);
  assert.equal(new Set(active.map((paint) => paint.code)).size, active.length);
  for (const paint of colors) {
    assert.equal(paint.brand, "PPG");
    assert.match(paint.hex, /^#[0-9a-f]{6}$/);
    assert.ok(paint.name && !/[<>\ufffd]/.test(paint.name));
    if (paint.available) {
      assert.match(paint.code, /^PPG(?:\d{4}-\d|\d{2}-\d{2})$/);
      assert.equal(paint.retailer, "The Home Depot");
    } else {
      assert.equal(paint.code, undefined);
    }
  }
});
