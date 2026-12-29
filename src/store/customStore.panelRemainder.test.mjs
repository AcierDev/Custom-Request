import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, extname, resolve as resolvePath } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { transformSync } = require("next/dist/build/swc");
const TEST_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolvePath(TEST_DIRECTORY, "..", "..");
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

const resolveProjectFile = (basePath) =>
  PROJECT_FILE_EXTENSIONS.map((suffix) => `${basePath}${suffix}`).find(
    (candidate) => existsSync(candidate),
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
      basePath = resolvePath(
        dirname(fileURLToPath(context.parentURL)),
        specifier,
      );
    }

    const projectFile = basePath ? resolveProjectFile(basePath) : undefined;
    return projectFile
      ? {
          url: pathToFileURL(projectFile).href,
          shortCircuit: true,
        }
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
        parser: {
          syntax: "typescript",
          tsx: filename.endsWith(".tsx"),
        },
        target: "es2022",
      },
      module: { type: "es6" },
      sourceMaps: false,
    });
    return {
      format: "module",
      source: result.code,
      shortCircuit: true,
    };
  },
});

const { useCustomStore } = await import("./customStore.ts");
const TRIPTYCH_REMAINDER_MODE = "triptych";
const RIGHT_TO_LEFT_REMAINDER_MODE = "right-to-left";
const SELECTED_WALL_COLOR = "#5f6f80";
const originalState = useCustomStore.getState();

test.beforeEach(() => {
  useCustomStore.setState({
    viewSettings: {
      ...originalState.viewSettings,
      panelRemainderMode: TRIPTYCH_REMAINDER_MODE,
    },
  });
});

test.after(() => {
  useCustomStore.setState(originalState, true);
});

test("stores and shares the selected panel remainder mode", () => {
  const setPanelRemainderMode =
    useCustomStore.getState().setPanelRemainderMode;
  assert.equal(
    typeof setPanelRemainderMode,
    "function",
    "the viewer store must expose a panel remainder mode setter",
  );

  setPanelRemainderMode(RIGHT_TO_LEFT_REMAINDER_MODE);

  assert.equal(
    useCustomStore.getState().viewSettings.panelRemainderMode,
    RIGHT_TO_LEFT_REMAINDER_MODE,
  );
  assert.equal(
    useCustomStore.getState().getShareableStateSnapshot().panelRemainderMode,
    RIGHT_TO_LEFT_REMAINDER_MODE,
  );
});

test("captures the selected wall color in shared design snapshots", () => {
  useCustomStore.getState().setWallColor(SELECTED_WALL_COLOR);

  assert.equal(
    useCustomStore.getState().getShareableStateSnapshot().wallColor,
    SELECTED_WALL_COLOR,
  );
});

test("restores the selected wall color from a regular share link", () => {
  useCustomStore.getState().setWallColor(SELECTED_WALL_COLOR);
  const shareLink = useCustomStore.getState().generateShareableLink();
  useCustomStore.getState().setWallColor(originalState.viewSettings.wallColor);

  assert.equal(useCustomStore.getState().loadFromShareableData(shareLink), true);
  assert.equal(
    useCustomStore.getState().viewSettings.wallColor,
    SELECTED_WALL_COLOR,
  );
});

test("database shares and both URL formats reproduce the sender's finish", () => {
  const store = useCustomStore.getState();
  for (const showWoodGrain of [false, true]) {
    for (const metallic of [false, true]) {
      store.setShowWoodGrain(showWoodGrain);
      store.setMetallic(metallic);
      const snapshot = store.getShareableStateSnapshot();
      const longLink = store.generateShareableLink();
      const shortLink = store.generateShortShareableLink();
      assert.equal(snapshot.showWoodGrain, showWoodGrain);
      assert.equal(snapshot.metallic, metallic);
      for (const load of [
        () => store.loadFromDatabaseData(snapshot),
        () => store.loadFromShareableData(longLink),
        () => store.loadFromShareableData(shortLink),
      ]) {
        store.setShowWoodGrain(!showWoodGrain);
        store.setMetallic(!metallic);
        assert.equal(load(), true);
        const { viewSettings } = useCustomStore.getState();
        assert.equal(viewSettings.showWoodGrain, showWoodGrain);
        assert.equal(viewSettings.metallic, metallic);
      }
    }
  }
});

test("old shares get the original wood finish regardless of the preceding share", () => {
  const store = useCustomStore.getState();
  const legacy = store.getShareableStateSnapshot();
  delete legacy.showWoodGrain;
  delete legacy.metallic;
  store.setShowWoodGrain(false);
  store.setMetallic(true);
  assert.equal(store.loadFromDatabaseData(legacy), true);
  const { viewSettings } = useCustomStore.getState();
  assert.equal(viewSettings.showWoodGrain, true);
  assert.equal(viewSettings.metallic, false);
});

test("palette sets use the selected colors even when previewing an official design", async () => {
  const previous = useCustomStore.getState();
  let shared;
  try {
    useCustomStore.setState({
      selectedDesign: "Coastal",
      savedPalettes: [
        {
          id: "p1",
          name: "First",
          colors: [{ id: "a", hex: "#42312F", name: "Cocoa", extraPercent: 15 }],
          patternOverride: { "0,0": 0 },
        },
        {
          id: "p2",
          name: "Second",
          colors: [{ id: "b", hex: "#553029", name: "Clay", extraPercent: 10 }],
        },
      ],
      createSharedDesignSet: async (items) => {
        shared = items;
        return { success: true, setId: "local", setUrl: "https://example.test/" };
      },
    });
    await previous.createSharedDesignSetFromPalettes(["p2", "p1"]);
    assert.deepEqual(shared.map((item) => item.label), ["Second", "First"]);
    assert.equal(shared[0].designData.selectedDesign, "Custom");
    assert.equal(shared[0].designData.customPalette[0].hex, "#553029");
    assert.equal(shared[1].designData.customPalette[0].extraPercent, 15);
    assert.deepEqual(shared[1].designData.patternOverride, { "0,0": 0 });
    assert.equal(useCustomStore.getState().selectedDesign, "Coastal");
    const privateGrid = [[{ color: "#decade", colorName: "Private draft" }]];
    useCustomStore.setState({
      selectedDesign: "Custom",
      activeCustomMode: "pattern",
      drawnPatternGrid: privateGrid,
      drawnPatternGridSize: { width: 1, height: 1 },
    });
    await previous.createSharedDesignSetFromPalettes(["p1", "p2"]);
    for (const { designData } of shared) {
      assert.equal(designData.activeCustomMode, "palette");
      assert.equal(designData.drawnPatternGrid, null);
      assert.equal(designData.drawnPatternGridSize, null);
    }
    assert.equal(useCustomStore.getState().drawnPatternGrid, privateGrid);
  } finally {
    useCustomStore.setState(previous, true);
  }
});
