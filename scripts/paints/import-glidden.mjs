// Run node scripts/paints/import-ppg.mjs first, then this file. Glidden's
// compact wall includes both the PPG wall and the additional Glidden range.
// Only the latter has Glidden-specific codes (e.g. "00NN 05/000").
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { fetchGliddenPage, gliddenHex, gliddenName, loadGliddenWall } from "./import-ppg.mjs";

const PPG = new URL("../../public/paints/ppg/colors.json", import.meta.url);
const OUT = new URL("../../public/paints/glidden/colors.json", import.meta.url);
const SWATCH = 'class="color-swatch-small w-dyn-item">';
const CODE = /^\d\d[A-Z]{2} \d\d\/\d{3}$/;
const key = ({ name, hex }) => name + "|" + hex;

export async function createGliddenCatalog(fetchPage, ppg) {
  const remaining = new Set(ppg.filter((p) => p.available).map(key));
  const wall = new Map();
  for (const card of await loadGliddenWall(fetchPage, SWATCH)) {
    const slug = card.match(/href="\/colors\/([a-z0-9-]+)"/)?.[1];
    if (!slug || wall.has(slug)) throw new Error("Missing or duplicate Glidden slug " + slug);
    const name = gliddenName(card.match(/class="color-rect-text"><div>([^<]*)<\/div>/)?.[1]);
    const hex = gliddenHex(card.match(/background-color:\s*rgb\(([^)]+)\)/)?.[1]);
    wall.set(slug, { name, hex });
  }
  // Duplicated PPG names/RGB pairs can have multiple printed numbers.
  const covered = new Set(remaining);
  for (const [slug, paint] of wall) {
    if (covered.has(key(paint))) {
      remaining.delete(key(paint));
      wall.delete(slug);
    }
  }
  if (remaining.size) throw new Error("Glidden wall does not match PPG. Refresh PPG first.");

  const codes = new Map();
  function record(slug, rawName, rgb, code) {
    const item = wall.get(slug);
    if (!item) return;
    if (!CODE.test(code) || item.name !== gliddenName(rawName) || item.hex !== gliddenHex(rgb) ||
        (item.code && item.code !== code) || (codes.has(code) && codes.get(code) !== slug)) {
      throw new Error("Missing, conflicting or duplicate Glidden data for " + slug);
    }
    codes.set(code, slug);
    item.code = code;
  }

  function addPage(slug, page) {
    const heading = page.match(/<h1[^>]*>([^<]+)<\/h1><div [^>]*><div [^>]*>([^<]*)<\/div>/);
    const rgb = page.match(/class="rgb-box" data-rgb="([^"]+)"/)?.[1];
    if (!heading || !rgb || !wall.has(slug)) throw new Error("Invalid Glidden product page " + slug);
    record(slug, heading[1], rgb, heading[2]);

    // Product pages print complete codes for related shades. Reuse these
    // only after cross-checking the swatch URL, name and RGB against the wall.
    for (const section of page.split('class="reference-color-item w-dyn-item">').slice(1)) {
      const card = section.split("</a>", 1)[0];
      const related = card.match(/href="\/colors\/([a-z0-9-]+)"/)?.[1];
      if (!wall.has(related)) continue;
      record(related, card.match(/class="ref-title">([^<]+)</)?.[1],
        card.match(/data-rgb="([^"]+)"/)?.[1], card.match(/class="ref-number">([^<]+)</)?.[1]);
    }
  }

  function* missing() {
    // Alphabetical order spreads lookups across color families so related
    // swatches can fill in most of the wall before their turn.
    for (const slug of [...wall.keys()].sort()) {
      if (!wall.get(slug).code) yield slug;
    }
  }

  function colors() {
    if (codes.size !== wall.size) throw new Error("Incomplete Glidden color lookup");
    // Glidden lists The Home Depot, Walmart and local dealers on
    // https://www.glidden.com/store-locator. This is a retailer, not stock.
    return [...wall.values()].map(({ name, code, hex }) => ({
      name, code, hex, brand: "Glidden", retailer: "The Home Depot", available: true,
    })).sort((a, b) => a.code.localeCompare(b.code, "en"));
  }
  return { missing, addPage, colors };
}

async function main() {
  const ppg = JSON.parse(await readFile(PPG, "utf8"));
  if (ppg.filter((p) => p.code && p.available).length < 2108) throw new Error("Refresh PPG first");
  const catalog = await createGliddenCatalog(fetchGliddenPage, ppg);
  for (const slug of catalog.missing()) {
    await sleep(250);
    catalog.addPage(slug, await fetchGliddenPage("https://www.glidden.com/colors/" + slug));
  }
  const colors = catalog.colors();
  if (colors.length < 1079) throw new Error("Glidden wall shrank, review before replacing catalog");
  await mkdir(new URL(".", OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(colors, null, 2) + "\n");
  console.log("Wrote Glidden colors:", colors.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("import-glidden failed:", error.message);
    process.exitCode = 1;
  });
}
