import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, extname, resolve as resolvePath } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { transformSync } = require("next/dist/build/swc");
const TEST_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolvePath(TEST_DIRECTORY, "..", "..", "..", "..", "..");
const PROJECT_FILE_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  "/index.ts",
  "/index.tsx",
  "/index.js",
];
const TYPESCRIPT_EXTENSIONS = new Set([".ts", ".tsx"]);
const DO_NOTHING = () => {};

const resolveProjectFile = (basePath) =>
  PROJECT_FILE_EXTENSIONS.map((suffix) => `${basePath}${suffix}`).find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );

registerHooks({
  resolve(specifier, context, nextResolve) {
    let basePath;
    if (specifier.startsWith("@/")) {
      basePath = resolvePath(PROJECT_ROOT, "src", specifier.slice(2));
    } else if (
      specifier.startsWith(".") &&
      context.parentURL?.startsWith("file:")
    ) {
      basePath = resolvePath(dirname(fileURLToPath(context.parentURL)), specifier);
    }

    const projectFile = basePath ? resolveProjectFile(basePath) : undefined;
    return projectFile
      ? { url: pathToFileURL(projectFile).href, shortCircuit: true }
      : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const filename = url.startsWith("file:") ? fileURLToPath(url) : "";
    if (!TYPESCRIPT_EXTENSIONS.has(extname(filename))) {
      return nextLoad(url, context);
    }

    const result = transformSync(readFileSync(filename, "utf8"), {
      filename,
      jsc: {
        parser: { syntax: "typescript", tsx: filename.endsWith(".tsx") },
        transform: { react: { runtime: "automatic" } },
        target: "es2022",
      },
      module: { type: "es6" },
      sourceMaps: false,
    });
    return { format: "module", source: result.code, shortCircuit: true };
  },
});

const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
let searchModule = {};
try {
  searchModule = await import("./PaintColorSearch.tsx");
} catch (error) {
  if (error?.code !== "ERR_MODULE_NOT_FOUND") throw error;
}

const INDIGO_STREAMER = {
  name: "Indigo Streamer",
  code: "4010-4",
  hex: "#21394B",
  brand: "Valspar",
  retailer: "Lowe's",
};
const SEA_SALT = {
  name: "Sea Salt",
  code: "SW 6204",
  hex: "#CDD2CA",
  brand: "Sherwin-Williams",
  retailer: "Sherwin-Williams",
};

test("paint search finds a named color and marks the selected result", () => {
  const PaintColorSearch = searchModule.PaintColorSearch;
  assert.equal(typeof PaintColorSearch, "function");

  const markup = renderToStaticMarkup(
    React.createElement(PaintColorSearch, {
      colors: [SEA_SALT, INDIGO_STREAMER],
      loading: false,
      query: "indigo",
      brand: "Any",
      selectedHex: INDIGO_STREAMER.hex,
      onQueryChange: DO_NOTHING,
      onBrandChange: DO_NOTHING,
      onSelect: DO_NOTHING,
    }),
  );

  assert.match(markup, /placeholder="Name or code/);
  assert.match(markup, />Indigo Streamer</);
  assert.match(markup, />Valspar · 4010-4 · Lowe’s</);
  assert.match(markup, /aria-pressed="true"/);
  assert.doesNotMatch(markup, />Sea Salt</);
});

const renderSearch = (query, colors, selectedPaint) => renderToStaticMarkup(
  React.createElement(searchModule.PaintColorSearch, {
    colors,
    loading: false,
    query,
    selectedPaint,
    brand: "Any",
    onQueryChange: DO_NOTHING,
    onBrandChange: DO_NOTHING,
    onSelect: DO_NOTHING,
  }),
);

test("browse leads with Sherwin-Williams while retaining the Lowe’s shortcut", () => {
  const markup = renderSearch("", [SEA_SALT, INDIGO_STREAMER]);
  assert.match(markup, /Browse Sherwin-Williams.*Browse Lowe’s/);
});

test("a selected outside brand keeps its exact PRO+ request and offers a separate Sherwin alternative", () => {
  const outside = { brand: "Behr", code: "280D-4", hex: "#e0a777", name: "Caramel Sundae" };
  const ochre = { ...SEA_SALT, code: "SW 9011", name: "Sun Bleached Ochre", hex: "#e3ab7b" };
  const markup = renderSearch("280D-4", [outside, SEA_SALT, INDIGO_STREAMER, ochre], outside);
  assert.match(markup, /PRO\+ · Add a Custom Color/);
  assert.match(markup, /Copy paint code Behr 280D-4 Caramel Sundae/);
  assert.match(markup, /Confirm the paint line and base/);
  assert.match(markup, /Use Sherwin-Williams · SW 9011.*Sun Bleached Ochre.*% match.*Use Lowe’s/);
  assert.doesNotMatch(markup, /100% match/);
  assert.match(markup, /aria-pressed="true"/);
});

test("the same digital chip never silently changes HGTV Home into a native Sherwin paint", () => {
  const sw = { ...SEA_SALT, code: "SW 6048", name: "Terra Brun", hex: "#5a382d" };
  const hgtv = { ...sw, brand: "HGTV Home by Sherwin-Williams", code: "HGSW6048", retailer: "Lowe's" };
  const markup = renderSearch("HGSW6048", [sw, hgtv], hgtv);
  assert.match(markup, /Copy paint code HGTV Home HGSW6048 Terra Brun/);
  assert.match(markup, /Use Sherwin-Williams · SW 6048.*100% match/);
  assert.doesNotMatch(markup, /Use Lowe’s/);
});

test("native and archived colors keep the SW reference and mention product eligibility", () => {
  const archive = { ...SEA_SALT, name: "Weathervane", code: "SW 2927", hex: "#2c201a", archived: true };
  const markup = renderSearch("SW 2927", [archive, INDIGO_STREAMER], archive);
  assert.match(markup, /Copy paint code SW 2927/);
  assert.match(markup, /Archive color. Check the paint line and sheen/);
  assert.match(markup, /Use Lowe’s · 4010-4/);
  assert.doesNotMatch(markup, /Add a Custom Color|Use Sherwin-Williams|Orderable/);
  const reference = { ...INDIGO_STREAMER, available: false };
  const refMarkup = renderSearch("4010-4", [reference, SEA_SALT], reference);
  assert.match(refMarkup, /Reference only/);
  assert.doesNotMatch(refMarkup, /Copy paint code|Add a Custom Color/);
});

test("RGB chip, match percentage and nearest paint are shown together", () => {
  const markup = renderSearch("33, 57, 75", [SEA_SALT, INDIGO_STREAMER]);
  assert.match(markup, /100% match/);
  assert.doesNotMatch(markup, /ΔE/);
  assert.match(markup, /background-color:#21394B/);
  assert.ok(markup.indexOf(">Indigo Streamer<") < markup.indexOf(">Sea Salt<"));
  assert.doesNotMatch(markup, /Next paint results/);
});

test("the palette and room control only mount the current page of search hits", async () => {
  const { PaintSearchResults } = await import("@/components/preview/PaintColorPicker");
  const colors = Array.from({ length: 105 }, (_, i) => ({
    ...INDIGO_STREAMER, code: "Test-" + i, name: "Sample " + i,
  }));
  const roomMarkup = renderToStaticMarkup(React.createElement(PaintSearchResults, {
    colors, compact: true, brand: "Any", query: "Sample", onSelect: DO_NOTHING,
  }));
  for (const markup of [renderSearch("Sample", colors), roomMarkup]) {
    assert.equal((markup.match(/<li>/g) ?? []).length, 48);
    assert.match(markup, /1–48 of 105/);
    assert.match(markup, /aria-label="Next paint results"/);
    assert.doesNotMatch(markup, />Sample 48</);
  }
});
