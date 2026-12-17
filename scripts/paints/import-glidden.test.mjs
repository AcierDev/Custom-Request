import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createGliddenCatalog } from "./import-glidden.mjs";

const ppg = [{ name: "Peregrine", code: "PPG0993-1", hex: "#d5d8d9", available: true }];
const onyx = ["onyx-black", "Onyx Black", "60,59,60", "00NN 05/000"];
const deep = ["deep-onyx", "Deep Onyx", "69,68,68", "00NN 07/000"];
function card([slug, name, rgb]) {
  return `<div class="color-swatch-small w-dyn-item"><a href="/colors/${slug}">
    <div style="background-color: rgb(${rgb})"></div>
    <div class="color-rect-text"><div>${name}</div></div></a></div>`;
}
const wall = async () => `<div>${card(onyx)}${card(deep)}${card(["peregrine", "Peregrine", "213,216,217"])}</div>
  <div aria-label="Page 1 of 1"></div>`;
function product([slug, name, rgb, code], related = []) {
  return `<div class="rgb-box" data-rgb="${rgb}"></div>
    <h1 class="heading-style-h2">${name}</h1><div class="flex-hoz"><div class="heading-style-h6">${code}</div></div>
    ${related.map(([link, title, value, number]) =>
      `<div class="reference-color-item w-dyn-item"><a href="/colors/${link}">
        <div data-rgb="${value}"><div class="ref-title">${title}</div>
        <div class="ref-number">${number}</div></div></a></div>`).join("")}
    <link rel="canonical" href="https://www.glidden.com/colors/${slug}">`;
}

test("subtracts PPG and checks related codes against the color wall before skipping a request", async () => {
  const catalog = await createGliddenCatalog(wall, ppg);
  assert.deepEqual([...catalog.missing()], ["deep-onyx", "onyx-black"]);
  catalog.addPage(deep[0], product(deep, [onyx]));
  assert.deepEqual([...catalog.missing()], []);
  assert.deepEqual(catalog.colors(), [
    { name: "Onyx Black", code: "00NN 05/000", hex: "#3c3b3c", brand: "Glidden", retailer: "The Home Depot", available: true },
    { name: "Deep Onyx", code: "00NN 07/000", hex: "#454444", brand: "Glidden", retailer: "The Home Depot", available: true },
  ]);
});

test("rejects incomplete or changed product pages, duplicate codes and missing PPG shades", async () => {
  const catalog = await createGliddenCatalog(wall, ppg);
  assert.throws(() => catalog.colors(), /Incomplete/);
  assert.throws(() => catalog.addPage(deep[0], ""), /Invalid/);
  assert.throws(() => catalog.addPage(deep[0], product(onyx)), /conflicting/);
  for (const bad of ["Wrong name", "60,59,61", "00NN 00/00", deep[3]]) {
    const card = product(deep, [onyx]).replace(onyx[bad.includes(",") ? 2 : bad.startsWith("00") ? 3 : 1], bad);
    assert.throws(() => catalog.addPage(deep[0], card), /conflicting/);
  }
  await assert.rejects(createGliddenCatalog(wall, [{ ...ppg[0], name: "Missing" }]), /Refresh PPG/);
});

test("the production Glidden catalog has unique printed codes and excludes the PPG wall", async () => {
  const catalog = async (brand) => JSON.parse(await readFile(
    new URL("../../public/paints/" + brand + "/colors.json", import.meta.url), "utf8"));
  const [paints, related] = await Promise.all([catalog("glidden"), catalog("ppg")]);
  const key = ({ name, hex }) => name.toLowerCase() + "|" + hex;
  const covered = new Set(related.filter((p) => p.available).map(key));
  assert.ok(paints.length >= 1079);
  assert.equal(new Set(paints.map((p) => p.code)).size, paints.length);
  for (const paint of paints) {
    assert.equal(paint.brand, "Glidden");
    assert.equal(paint.available, true);
    assert.equal(covered.has(key(paint)), false);
    assert.match(paint.code, /^\d\d[A-Z]{2} \d\d\/\d{3}$/);
    assert.match(paint.hex, /^#[0-9a-f]{6}$/);
  }
});
