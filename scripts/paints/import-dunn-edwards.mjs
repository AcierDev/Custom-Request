// Public manufacturer paint cards. Use the live wall instead of the CAD
// download, which omits two New Neutrals identifiers and contains stains.
import {mkdir, writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";

const base = "https://www.dunnedwards.com/colors/";
const destination = new URL("../../public/paints/dunn_edwards/", import.meta.url);
const decks = {
  "perfect-palette": [
    "whites", "magentas-reds-pinks", "oranges-tans", "orange-yellows-yellows-green-yellows",
    "lime-greens-greens", "green-blues-blues", "blue-violets-red-violets-purples",
    "warm-neutrals", "cool-neutrals", "accents", "classics",
  ],
  "then-now-and-forever": ["historically-accurate", "trending-today"],
  "new-neutrals": [""],
  "high-hide-whites": [""],
};

function paint(code, name, hex) {
  if (!/^DE(?:\d{4}|[ACTW]\d{3}|(?:GR|BN|HW)\d{2})$/.test(code) ||
      !name?.trim() || /[<>]|&[#\w]+;/.test(name) || !/^#[\da-f]{6}$/i.test(hex)) {
    throw new Error("Check Dunn-Edwards swatch " + code);
  }
  return { name: name.trim(), code, hex: hex.toLowerCase(), brand: "Dunn-Edwards", retailer: "Dunn-Edwards", available: true };
}

export function parseCards(html) {
  const links = html.matchAll(/href="https:\/\/www\.dunnedwards\.com\/colors\/browser\/([a-z0-9]+)\/" class="color-code color-code-main"[^>]*background-color:\s*(#[\da-fA-F]{6})[^>]*>[\s\S]{0,480}?data-key="([^"]+)"><span class="sr-only">Add ([^<>]+?) to favorites/g);
  const rows = [];
  for (const [, slug, hex, code, text] of links) {
    if (slug !== code.toLowerCase()) throw new Error("Mismatched code " + code);
    const name = text.replaceAll("&amp;", "&").replace(/&#(?:039|39|x27);/gi, "'");
    rows.push(paint(code, name, hex));
  }
  if (!rows.length || rows.length !== (html.match(/class="color-code color-code-main"/g) ?? []).length) {
    throw new Error("Missing or incomplete Dunn-Edwards paint cards");
  }
  return rows;
}

export async function loadColors(read) {
  const colors = [];
  for (const [deck, sections] of Object.entries(decks)) {
    for (const section of sections) {
      const url = base + "collections/" + deck + "/" + (section ? section + "/" : "");
      colors.push(...parseCards(await read(url)));
    }
  }
  // Color of the Century has its own product page outside the standard decks.
  const html = await read(base + "browser/de1925/");
  const product = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))
    .map(([, body]) => JSON.parse(body)).find(item => item.productID === "DE1925");
  const hex = product?.additionalProperty.find(p => p.name === "Hex color code")?.value;
  colors.push(paint("DE1925", product?.name, "#" + hex));
  if (colors.length < 2167 || new Set(colors.map(c => c.code)).size !== colors.length) {
    throw new Error("Missing or duplicate codes. Review the wall before importing.");
  }
  return colors.sort((a, b) => a.code.localeCompare(b.code, "en"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paints = await loadColors(async url => {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(url + " returned " + response.status);
    return response.text();
  });
  await mkdir(destination, { recursive: true });
  await writeFile(new URL("colors.json", destination), JSON.stringify(paints, null, 2) + "\n");
  console.log("Wrote " + paints.length + " Dunn-Edwards codes");
}
