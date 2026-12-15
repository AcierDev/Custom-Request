// Rebuild with node scripts/paints/import-valspar.mjs.
// Valspar publishes different color numbers by retailer, sometimes for the
// exact same shade. Only codes on both Lowe's and US walls qualify at Lowe's.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LOWES_SOURCE = "https://lowes.valspar.com/en/colors";
const US_SOURCE = "https://www.valspar.com/en/colors/browse-colors";
const LOWES = "Lowe's";
const DEALERS = "Independent retailers";
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "..", "..", "public", "paints", "valspar", "colors.json");
const LEGACY = join(here, "valspar-discontinued.json");

function validateSwatch({ code, name, hex }) {
  if (!/^(?:\d{4}-\d{1,2}[A-Z]?|[A-Z]\d{3}(?:-\d)?|CI\d+)$/.test(code) ||
      !name?.trim() || !/^#[a-f0-9]{6}$/i.test(hex)) {
    throw new Error("Invalid Valspar swatch at code " + code);
  }
}

function parseWall(html) {
  const count = html.match(/data-cbg-cmp-hook-wall="results-count">\s*(\d+)\s*</)?.[1];
  const rows = html.match(/<div\b[^>]*\bgrid--wall__item-color\b[^>]*>/g) ?? [];
  if (!rows.length || rows.length !== Number(count)) {
    throw new Error("Incomplete Valspar wall, expected " + count + " rows, found " + rows.length);
  }

  const paints = new Map();
  for (const row of rows) {
    const data = Object.fromEntries(
      Array.from(row.matchAll(/\bdata-([\w-]+)="([^"]*)"/g), (m) => [m[1], m[2]]),
    );
    const tags = (data.tags ?? "").split(/,\s*/);
    const lowes = tags.includes("cbg:lowes");
    const dealer = tags.includes("cbg:independent-retailer");
    const code = data["color-id"]?.trim().toUpperCase();
    // The US wall also includes clear/transparent stains without paint codes.
    if (!lowes && !dealer && !code && !data.hex) continue;
    if (lowes === dealer) throw new Error("Unknown Valspar retailer for " + code);

    const name = data["color-name"]?.trim().replaceAll("&#39;", "'").replaceAll("&amp;", "&");
    const hex = data.hex?.toLowerCase();
    validateSwatch({ code, name, hex });
    const lrv = Number(data.lrv);
    if (!data.lrv?.trim() || !Number.isFinite(lrv) || lrv < 0 || lrv > 100) {
      throw new Error("Invalid Valspar LRV for " + code);
    }
    if (paints.has(code)) throw new Error("Duplicate Valspar code " + code);
    const collections = tags
      .filter((tag) => /^cbg:\d{4}_color_of_the_year$/.test(tag))
      .map((tag) => tag.slice(4, 8) + " Color of the Year");
    paints.set(code, {
      name, code, hex, brand: "Valspar", retailer: lowes ? LOWES : DEALERS,
      available: true, lrv, ...(collections.length ? { collections } : {}),
    });
  }
  return paints;
}

export function normalizeValsparColors(lowesHtml, usHtml, legacy) {
  const lowes = parseWall(lowesHtml);
  const us = parseWall(usHtml);
  const paints = new Map(lowes);
  for (const chip of us.values()) {
    if (chip.retailer === DEALERS) {
      if (paints.has(chip.code)) throw new Error("Conflicting Valspar code " + chip.code);
      paints.set(chip.code, chip);
    } else {
      const match = lowes.get(chip.code);
      if (match?.retailer !== LOWES || chip.hex !== match.hex || chip.name !== match.name) {
        throw new Error("Valspar walls disagree on " + chip.code);
      }
    }
  }
  if (!lowes.size || us.size !== paints.size || paints.size === lowes.size) {
    throw new Error("Incomplete Valspar retailer coverage");
  }

  // Keep unlisted CI and older codes for saved designs. A legacy file entry
  // alone never establishes that a store still has the tint formula.
  for (const { name, code, hex } of legacy) {
    validateSwatch({ name, code, hex });
    if (us.has(code)) continue;
    if (paints.has(code)) throw new Error("Duplicate legacy Valspar code " + code);
    paints.set(code, { name, code, hex, brand: "Valspar", retailer: LOWES, available: false });
  }
  return [...paints.values()].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
}

async function fetchWall(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(url + " returned " + res.status);
  return res.text();
}

async function main() {
  const [lowes, us, legacy] = await Promise.all([
    fetchWall(LOWES_SOURCE), fetchWall(US_SOURCE), readFile(LEGACY, "utf8"),
  ]);
  const colors = normalizeValsparColors(lowes, us, JSON.parse(legacy));
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(colors, null, 2) + "\n");
  console.log("Wrote Valspar colors:", {
    lowes: colors.filter((c) => c.available && c.retailer === LOWES).length,
    dealer: colors.filter((c) => c.available && c.retailer === DEALERS).length,
    legacy: colors.filter((c) => !c.available).length,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("import-valspar failed:", error.message);
    process.exitCode = 1;
  });
}
