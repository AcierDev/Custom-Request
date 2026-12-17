// Rebuild the PPG paint wall with node scripts/paints/import-ppg.mjs.
// Glidden publishes paired COL and PPG numbers on its full-size swatches.
// Home Depot lists paint by the PPG number, e.g. https://www.homedepot.com/p/321520501
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const SOURCE = "https://www.glidden.com/all-color";
const OUT = new URL("../../public/paints/ppg/colors.json", import.meta.url);
const SWATCH = 'class="color-swatch ind w-dyn-item">';
const CODE = /^PPG(?:\d{4}-\d|\d{2}-\d{2})$/;

export function gliddenName(text) {
  // https://www.homedepot.com/p/339678364 prints the plain name of PPG13-02
  // where Glidden's wall displays a corrupted trademark symbol.
  const name = text?.trim().replaceAll(/&#(?:x27|39);/gi, "'").replaceAll("&amp;", "&");
  if (name === "Fallingwater\ufffd Red") return "Fallingwater Red";
  if (!name || /\ufffd|&[#\w]+;/.test(name)) throw new Error("Invalid Glidden name");
  return name;
}

export function gliddenHex(text) {
  const rgb = text?.match(/^(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})$/)?.slice(1).map(Number);
  if (!rgb || rgb.some((value) => value > 255)) throw new Error("Invalid Glidden RGB");
  return "#" + rgb.map((value) => value.toString(16).padStart(2, "0")).join("");
}

function parseSwatch(card) {
  const field = (id) => card.match(new RegExp('fs-list-field="' + id + '"[^>]*>([^<]+)</div>'))?.[1].trim();
  const code = card.match(/fs-list-field="number"[^>]*><p>\(([^<]+)\)<\/p>/)?.[1];
  if (!CODE.test(code) || field("col") !== "COL" + code.slice(3)) {
    throw new Error("Missing or inconsistent Glidden codes for " + code);
  }
  const name = gliddenName(field("color"));
  const hex = gliddenHex(card.match(/background-color:\s*rgb\(([^)]+)\)/)?.[1]);
  return { name, code, hex, brand: "PPG", retailer: "The Home Depot", available: true };
}

// Compact and numbered grids have independent pagination. Read only the
// requested grid and follow its own next-page link on every page.
export async function loadGliddenWall(fetchPage, swatchMarker) {
  const wall = [];
  let url = SOURCE;
  let pages;
  let pageSize;
  for (let page = 1; ; page++) {
    const html = await fetchPage(url);
    const [, ...cards] = html.split(swatchMarker);
    const footer = cards.at(-1)?.split("</a></div></div>")[1] ?? "";
    const count = footer.match(/aria-label="Page (\d+) of (\d+)"/);
    pages ??= Number(count?.[2]);
    pageSize ??= cards.length;
    if (!count || Number(count[1]) !== page || Number(count[2]) !== pages ||
        page > pages || !cards.length || cards.length > pageSize ||
        (page < pages && cards.length !== pageSize)) {
      throw new Error("Incomplete Glidden wall at page " + page);
    }
    for (const card of cards) wall.push(card.split("</a>", 1)[0]);
    if (page === pages) break;
    const next = footer.match(/href="(\?\w+_page=(\d+))" aria-label="Next Page"/);
    if (!next || Number(next[2]) !== page + 1) {
      throw new Error("Missing next Glidden page after " + page);
    }
    url = SOURCE + next[1];
  }

  return wall;
}

export async function loadPpgColors(fetchPage, previous = []) {
  const paints = new Map();
  for (const card of await loadGliddenWall(fetchPage, SWATCH)) {
    const paint = parseSwatch(card);
    if (paints.has(paint.code)) throw new Error("Duplicate PPG code " + paint.code);
    paints.set(paint.code, paint);
  }
  // The legacy catalog was name-only. Do not infer a code from RGB. Keep
  // unmatched names searchable as references and out of automatic matching.
  const normalize = (name) => name.replaceAll(/<\/?sup>|®/g, "").trim().toLowerCase();
  const active = [...paints.values()];
  const names = new Set(active.map((paint) => normalize(paint.name)));
  const legacy = previous.filter((paint) => !paint.code && !names.has(normalize(paint.name)))
    .map(({ name, hex }) => ({ name, hex, brand: "PPG", available: false }));
  return [...active, ...legacy];
}

export async function fetchGliddenPage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(url + " returned " + response.status);
  return response.text();
}

async function main() {
  const previous = JSON.parse(await readFile(OUT, "utf8"));
  const colors = await loadPpgColors(fetchGliddenPage, previous);
  const active = colors.filter((color) => color.available).length;
  if (active < 2108) throw new Error("PPG wall shrank, review before replacing catalog");
  await writeFile(OUT, JSON.stringify(colors, null, 2) + "\n");
  console.log("Wrote PPG colors:", { active, references: colors.length - active });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("import-ppg failed:", error.message);
    process.exitCode = 1;
  });
}
