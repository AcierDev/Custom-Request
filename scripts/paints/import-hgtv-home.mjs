// node scripts/paints/import-hgtv-home.mjs
//
// Sherwin-Williams' Lowe's feed determines matching eligibility. The broader
// HGTV feed supplies former names and numbers (also listed on the retailer's
// https://lowes.hgtvhomebysherwinwilliams.com/en/colors wall) and additional
// reference colors. Wall membership does not guarantee local product stock.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PRISM = "https://api.sherwin-williams.com/prism/v1/colors/";
const BRAND = "HGTV Home by Sherwin-Williams";
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "..", "..", "public", "paints", "hgtv_home", "colors.json");

// The current chip labels and Lowe's sample listings differ from Prism on
// these two previous names. Keep the published spelling, including "Opulant".
// https://www.hgtvhomebysherwinwilliams.com/en/colors/browse-colors/purple/grape-harvest-hgsw6285
// https://www.hgtvhomebysherwinwilliams.com/en/colors/browse-colors/purple/clematis-hgsw6831
const PREVIOUS_CHIP_NAMES = {
  HGSW2432: "Principal Grape",
  HGSW1422: "Opulant Purple",
};

function codeFor(number) {
  if (typeof number !== "string" || !/^\d{4}$/.test(number)) {
    throw new Error(`Invalid HGSW color number: ${number}`);
  }
  return `HGSW${number}`;
}

function indexFeed(rows, source) {
  if (!Array.isArray(rows)) throw new Error(`Invalid ${source} feed`);
  const colors = new Map();
  for (const row of rows) {
    if (row.brandKey !== "HGSW") continue; // Valspar has a separate importer.
    const code = codeFor(row.colorNumber);
    if (colors.has(code)) throw new Error(`${source}: duplicate ${code}`);
    const channels = [row.red, row.green, row.blue];
    if (
      typeof row.name !== "string" ||
      !row.name.trim() ||
      typeof row.hex !== "string" ||
      !/^#[a-f0-9]{6}$/i.test(row.hex) ||
      !channels.every((c) => Number.isInteger(c) && c >= 0 && c <= 255) ||
      channels.map((c) => c.toString(16).padStart(2, "0")).join("") !==
        row.hex.slice(1).toLowerCase()
    ) {
      throw new Error(`${source}: invalid color data for ${code}`);
    }
    if (
      source === "lowes" &&
      (typeof row.archived !== "boolean" ||
        !Number.isFinite(row.lrv) ||
        row.lrv < 0 ||
        row.lrv > 100)
    ) {
      throw new Error(`Invalid Lowe's availability or LRV for ${code}`);
    }
    colors.set(code, row);
  }
  if (!colors.size) throw new Error(`No HGSW colors in ${source} feed`);
  return colors;
}

export function normalizeHgtvHomeColors(lowesRows, hgtvRows) {
  const wall = indexFeed(lowesRows, "lowes");
  const catalog = indexFeed(hgtvRows, "hgtv");
  for (const [code, row] of wall) {
    const color = catalog.get(code);
    if (!color) throw new Error(`HGTV feed missing ${code}`);
    if (
      row.hex.toLowerCase() !== color.hex.toLowerCase() ||
      row.name.trim().toLowerCase() !== color.name.trim().toLowerCase()
    ) {
      throw new Error(`Lowe's and HGTV disagree on ${code}`);
    }
  }

  const numbers = new Set(catalog.keys());
  const names = new Set(
    [...catalog.values()].map((c) => c.name.trim().toLowerCase()),
  );
  const colors = [];
  for (const [code, row] of catalog) {
    const listing = wall.get(code);
    const color = {
      name: (listing ?? row).name.trim(),
      code,
      hex: row.hex.toLowerCase(),
      brand: BRAND,
      retailer: "Lowe's",
      available: listing?.archived === false && row.archived !== true,
    };
    if (listing) color.lrv = Math.round(listing.lrv * 10) / 10;

    // Keep old labels searchable without making them additional candidates
    // or letting a retired code override another color's current number.
    const legacy = row.legacyColor;
    if (legacy) {
      const oldCode = codeFor(legacy.colorNumber);
      if (oldCode !== code) {
        if (numbers.has(oldCode)) {
          throw new Error(`Previous code collision: ${oldCode}`);
        }
        numbers.add(oldCode);
        color.previousCode = oldCode;
      }
      const oldName =
        PREVIOUS_CHIP_NAMES[oldCode] ?? legacy.name?.trim().replace(/'S\b/g, "'s");
      if (oldName && oldName.toLowerCase() !== color.name.toLowerCase()) {
        if (names.has(oldName.toLowerCase())) {
          throw new Error(`Previous name collision: ${oldName}`);
        }
        names.add(oldName.toLowerCase());
        color.previousName = oldName;
      }
    }
    colors.push(color);
  }
  return colors.sort((a, b) => a.code.localeCompare(b.code));
}

async function fetchFeed(source) {
  const res = await fetch(PRISM + source, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Prism ${source} API ${res.status} ${res.statusText}`);
  return res.json();
}

async function main() {
  const [lowes, hgtv] = await Promise.all([fetchFeed("lowes"), fetchFeed("hgtv")]);
  const colors = normalizeHgtvHomeColors(lowes, hgtv);
  const active = colors.filter((c) => c.available).length;
  const previousCodes = colors.filter((c) => c.previousCode).length;

  // Prism has no pagination totals. Review reductions before replacing the
  // checked-in deck, including the 900 colors listed in the HGTV Home FAQ.
  if (active < 900 || colors.length < 930 || previousCodes < 855) {
    throw new Error(
      `Review reduced HGTV feed: ${active} active, ${colors.length} total, ` +
        `${previousCodes} former codes`,
    );
  }
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(colors, null, 2) + "\n");
  console.log(
    `Wrote ${active} Lowe's colors and ${colors.length - active} references ` +
      `with ${previousCodes} former codes -> ${OUT}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
