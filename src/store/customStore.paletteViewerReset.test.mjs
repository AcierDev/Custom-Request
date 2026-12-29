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
const PATH_ALIAS_PREFIX_LENGTH = 2;

const resolveProjectFile = (basePath) =>
  PROJECT_FILE_EXTENSIONS.map((suffix) => `${basePath}${suffix}`).find(
    (candidate) => existsSync(candidate),
  );

registerHooks({
  resolve(specifier, context, nextResolve) {
    let basePath;
    if (specifier.startsWith("@/")) {
      basePath = resolvePath(
        PROJECT_ROOT,
        "src",
        specifier.slice(PATH_ALIAS_PREFIX_LENGTH),
      );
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
const { ItemDesigns } = await import("../typings/types.ts");

const DEFAULT_WIDTH = 24;
const DEFAULT_HEIGHT = 12;
const DEFAULT_PANEL_COUNT = 1;
const DEFAULT_PANEL_SPACING_INCHES = 3;
const DEFAULT_SQUARE_GAP_INCHES = 0;
const DEFAULT_SCATTER_EASE = 50;
const DEFAULT_SCATTER_WIDTH = 10;
const DEFAULT_SCATTER_AMOUNT = 50;
const DEFAULT_PALETTE_BLEND = 25;
const DEFAULT_BRUSH_SIZE = 3;
const DIRTY_WIDTH = 40;
const DIRTY_HEIGHT = 20;
const DIRTY_PANEL_COUNT = 3;
const DIRTY_PANEL_SPACING_INCHES = 6;
const DIRTY_SQUARE_GAP_INCHES = 0.5;
const DIRTY_SCATTER_EASE = 10;
const DIRTY_SCATTER_WIDTH = 2;
const DIRTY_SCATTER_AMOUNT = 90;
const DIRTY_PALETTE_BLEND = 75;
const DIRTY_BRUSH_SQUARE_SIZE = 5;
const DIRTY_BRUSH_CIRCLE_SIZE = 7;
const DIRTY_RENDERED_COLOR_INDEX = 1;
const DRAWN_PATTERN_SIZE = 1;
const SAVED_PALETTE_ID = "saved-palette";
const PALETTE_VERSION_ID = "palette-version";
const VIEWER_VERSION_ID = "viewer-version";
const CREATED_AT = "2026-08-07T00:00:00.000Z";
const SAVED_COLOR = { id: "saved-color", hex: "#334455", name: "Slate" };
const VERSION_COLOR = {
  id: "version-color",
  hex: "#775544",
  name: "Clay",
};
const DIRTY_COLOR = "#123456";
const DIRTY_BACKBOARD_COLOR = "#654321";
const VIEWER_VERSION_BACKBOARD_COLOR = "#223344";
const SAVED_PIECE_SIZE = {
  squares: "120",
  gramsPerSquare: "2",
  gramsPerColor: "",
  paintMode: "perSquare",
};
const SAVED_PATTERN_OVERRIDE = { savedSquare: DIRTY_RENDERED_COLOR_INDEX };
const SAVED_DIRECTION_OVERRIDE = { savedSquare: "west" };
const SAVED_HIDDEN_OVERRIDE = { savedSquare: true };
const VIEWER_PATTERN_OVERRIDE = { viewerSquare: DIRTY_RENDERED_COLOR_INDEX };
const VIEWER_DIRECTION_OVERRIDE = { viewerSquare: "south" };
const VIEWER_HIDDEN_OVERRIDE = { viewerSquare: true };
const originalState = useCustomStore.getState();

const DEFAULT_VIEWER_STATE = {
  dimensions: { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
  colorPattern: "fade",
  orientation: "horizontal",
  isReversed: false,
  isRotated: false,
  style: "geometric",
  useMini: false,
  viewSettings: {
    showRuler: false,
    showWoodGrain: true,
    showColorInfo: false,
    showHanger: false,
    showSplitPanel: false,
    panelCount: DEFAULT_PANEL_COUNT,
    panelSpacingInches: DEFAULT_PANEL_SPACING_INCHES,
    panelRemainderMode: "triptych",
    squareGapInches: DEFAULT_SQUARE_GAP_INCHES,
    showFPS: false,
    showUIControls: true,
    showRoom: true,
    wallColor: "#b8b2a4",
    backboardColor: null,
    woodStyle: "plywood",
    metallic: false,
  },
  scatterEase: DEFAULT_SCATTER_EASE,
  scatterWidth: DEFAULT_SCATTER_WIDTH,
  scatterAmount: DEFAULT_SCATTER_AMOUNT,
  paletteBlend: DEFAULT_PALETTE_BLEND,
  drawnPatternGrid: null,
  drawnPatternGridSize: null,
  activeCustomMode: "palette",
  patternOverride: {},
  patternDirectionOverride: {},
  patternHiddenOverride: {},
  patternEditingMode: { tool: "none" },
  patternBrush: {
    shape: "single",
    sizes: {
      square: DEFAULT_BRUSH_SIZE,
      circle: DEFAULT_BRUSH_SIZE,
    },
  },
  isPatternEditorActive: false,
  isPatternColorReplaceActive: false,
  renderedPatternColorIndexes: {},
  patternUndoStack: [],
  patternRedoStack: [],
};

const createDirtyViewerState = () => ({
  dimensions: { width: DIRTY_WIDTH, height: DIRTY_HEIGHT },
  colorPattern: "scatter",
  orientation: "vertical",
  isReversed: true,
  isRotated: true,
  style: "tiled",
  useMini: true,
  viewSettings: {
    showRuler: true,
    showWoodGrain: false,
    showColorInfo: true,
    showHanger: true,
    showSplitPanel: true,
    panelCount: DIRTY_PANEL_COUNT,
    panelSpacingInches: DIRTY_PANEL_SPACING_INCHES,
    panelRemainderMode: "right-to-left",
    squareGapInches: DIRTY_SQUARE_GAP_INCHES,
    showFPS: true,
    showUIControls: false,
    showRoom: false,
    wallColor: DIRTY_COLOR,
    backboardColor: DIRTY_BACKBOARD_COLOR,
    woodStyle: "dirty-wood",
    metallic: true,
  },
  scatterEase: DIRTY_SCATTER_EASE,
  scatterWidth: DIRTY_SCATTER_WIDTH,
  scatterAmount: DIRTY_SCATTER_AMOUNT,
  paletteBlend: DIRTY_PALETTE_BLEND,
  drawnPatternGrid: [[{ color: DIRTY_COLOR }]],
  drawnPatternGridSize: {
    width: DRAWN_PATTERN_SIZE,
    height: DRAWN_PATTERN_SIZE,
  },
  activeCustomMode: "pattern",
  patternOverride: { square: DIRTY_RENDERED_COLOR_INDEX },
  patternDirectionOverride: { square: "east" },
  patternHiddenOverride: { square: true },
  patternEditingMode: { tool: "hide" },
  patternBrush: {
    shape: "row",
    sizes: {
      square: DIRTY_BRUSH_SQUARE_SIZE,
      circle: DIRTY_BRUSH_CIRCLE_SIZE,
    },
  },
  isPatternEditorActive: true,
  isPatternColorReplaceActive: true,
  renderedPatternColorIndexes: { square: DIRTY_RENDERED_COLOR_INDEX },
  patternUndoStack: [{ id: "undo" }],
  patternRedoStack: [{ id: "redo" }],
});

const createSavedPalettes = () => [
  {
    id: SAVED_PALETTE_ID,
    name: "Saved palette",
    createdAt: CREATED_AT,
    colors: [{ ...SAVED_COLOR }],
    pieceSize: { ...SAVED_PIECE_SIZE },
    patternOverride: { ...SAVED_PATTERN_OVERRIDE },
    patternDirectionOverride: { ...SAVED_DIRECTION_OVERRIDE },
    patternHiddenOverride: { ...SAVED_HIDDEN_OVERRIDE },
    currentVersionId: PALETTE_VERSION_ID,
    versions: [
      {
        id: PALETTE_VERSION_ID,
        createdAt: CREATED_AT,
        label: "v1",
        colors: [{ ...VERSION_COLOR }],
        viewerVersions: [
          {
            id: VIEWER_VERSION_ID,
            label: "View 1",
            createdAt: CREATED_AT,
            colors: [{ ...VERSION_COLOR }],
            colorPattern: "scatter",
            orientation: "vertical",
            isReversed: true,
            isRotated: true,
            scatterEase: DIRTY_SCATTER_EASE,
            scatterWidth: DIRTY_SCATTER_WIDTH,
            scatterAmount: DIRTY_SCATTER_AMOUNT,
            paletteBlend: DIRTY_PALETTE_BLEND,
            activeCustomMode: "pattern",
            drawnPatternGrid: [[{ color: DIRTY_COLOR }]],
            drawnPatternGridSize: {
              width: DRAWN_PATTERN_SIZE,
              height: DRAWN_PATTERN_SIZE,
            },
            patternOverride: { ...VIEWER_PATTERN_OVERRIDE },
            patternDirectionOverride: { ...VIEWER_DIRECTION_OVERRIDE },
            patternHiddenOverride: { ...VIEWER_HIDDEN_OVERRIDE },
            backboardColor: VIEWER_VERSION_BACKBOARD_COLOR,
          },
        ],
      },
    ],
  },
];

const selectViewerState = () => {
  const state = useCustomStore.getState();
  return {
    dimensions: state.dimensions,
    colorPattern: state.colorPattern,
    orientation: state.orientation,
    isReversed: state.isReversed,
    isRotated: state.isRotated,
    style: state.style,
    useMini: state.useMini,
    viewSettings: state.viewSettings,
    scatterEase: state.scatterEase,
    scatterWidth: state.scatterWidth,
    scatterAmount: state.scatterAmount,
    paletteBlend: state.paletteBlend,
    drawnPatternGrid: state.drawnPatternGrid,
    drawnPatternGridSize: state.drawnPatternGridSize,
    activeCustomMode: state.activeCustomMode,
    patternOverride: state.patternOverride,
    patternDirectionOverride: state.patternDirectionOverride,
    patternHiddenOverride: state.patternHiddenOverride,
    patternEditingMode: state.patternEditingMode,
    patternBrush: state.patternBrush,
    isPatternEditorActive: state.isPatternEditorActive,
    isPatternColorReplaceActive: state.isPatternColorReplaceActive,
    renderedPatternColorIndexes: state.renderedPatternColorIndexes,
    patternUndoStack: state.patternUndoStack,
    patternRedoStack: state.patternRedoStack,
  };
};

const assertViewerDefaults = (paletteOverrides = {}) => {
  assert.deepEqual(selectViewerState(), {
    ...DEFAULT_VIEWER_STATE,
    ...paletteOverrides,
  });
};

test.beforeEach(() => {
  useCustomStore.setState(
    {
      ...originalState,
      ...createDirtyViewerState(),
      savedPalettes: createSavedPalettes(),
    },
    true,
  );
});

test.after(() => {
  useCustomStore.setState(originalState, true);
});

test("starting a new palette clears every prior viewer setting", () => {
  useCustomStore.getState().resetPaletteEditor();

  assertViewerDefaults();
  assert.deepEqual(useCustomStore.getState().customPalette, []);
});

test("viewing another saved palette starts from viewer defaults", () => {
  useCustomStore.getState().applyPalette(SAVED_PALETTE_ID);

  assertViewerDefaults({
    patternOverride: SAVED_PATTERN_OVERRIDE,
    patternDirectionOverride: SAVED_DIRECTION_OVERRIDE,
    patternHiddenOverride: SAVED_HIDDEN_OVERRIDE,
  });
  assert.deepEqual(useCustomStore.getState().customPalette, [SAVED_COLOR]);
});

test("editing another saved palette starts from viewer defaults", () => {
  useCustomStore.getState().loadPaletteForEditing(SAVED_PALETTE_ID);

  assertViewerDefaults({
    patternOverride: SAVED_PATTERN_OVERRIDE,
    patternDirectionOverride: SAVED_DIRECTION_OVERRIDE,
    patternHiddenOverride: SAVED_HIDDEN_OVERRIDE,
  });
  assert.deepEqual(useCustomStore.getState().customPalette, [SAVED_COLOR]);
  assert.deepEqual(useCustomStore.getState().pieceSize, SAVED_PIECE_SIZE);
});

test("switching palette color versions starts from viewer defaults", () => {
  useCustomStore
    .getState()
    .applyPaletteVersion(SAVED_PALETTE_ID, PALETTE_VERSION_ID);

  assertViewerDefaults({
    patternOverride: SAVED_PATTERN_OVERRIDE,
    patternDirectionOverride: SAVED_DIRECTION_OVERRIDE,
    patternHiddenOverride: SAVED_HIDDEN_OVERRIDE,
  });
  assert.deepEqual(useCustomStore.getState().customPalette, [VERSION_COLOR]);
});

test("loading an official palette starts from viewer defaults", () => {
  useCustomStore.getState().loadOfficialPalette(ItemDesigns.Coastal);

  assertViewerDefaults();
  assert.ok(useCustomStore.getState().customPalette.length > 0);
});

test("switching directly to another built-in palette resets viewer settings", () => {
  useCustomStore.getState().setSelectedDesign(ItemDesigns.Tidal);

  assertViewerDefaults();
  assert.equal(useCustomStore.getState().selectedDesign, ItemDesigns.Tidal);
});

test("reselecting the active palette keeps its current viewer settings", () => {
  useCustomStore.getState().setSelectedDesign(ItemDesigns.Coastal);

  assert.deepEqual(selectViewerState(), createDirtyViewerState());
});

test("viewer remount preserves an explicit Room View selection", () => {
  useCustomStore.getState().setShowRoom(true);

  useCustomStore.getState().setInitialShowRoom(false);

  const state = useCustomStore.getState();
  assert.equal(state.hasUserSelectedRoomView, true);
  assert.equal(state.viewSettings.showRoom, true);
});

test("loading a saved viewer version restores its intentional settings", () => {
  useCustomStore.setState(DEFAULT_VIEWER_STATE);

  useCustomStore
    .getState()
    .applyViewerVersion(
      SAVED_PALETTE_ID,
      PALETTE_VERSION_ID,
      VIEWER_VERSION_ID,
    );

  const state = useCustomStore.getState();
  assert.equal(state.colorPattern, "scatter");
  assert.equal(state.orientation, "vertical");
  assert.equal(state.isReversed, true);
  assert.equal(state.isRotated, true);
  assert.equal(state.scatterEase, DIRTY_SCATTER_EASE);
  assert.equal(state.scatterWidth, DIRTY_SCATTER_WIDTH);
  assert.equal(state.scatterAmount, DIRTY_SCATTER_AMOUNT);
  assert.equal(state.paletteBlend, DIRTY_PALETTE_BLEND);
  assert.equal(state.activeCustomMode, "pattern");
  assert.deepEqual(state.drawnPatternGrid, [[{ color: DIRTY_COLOR }]]);
  assert.deepEqual(state.drawnPatternGridSize, {
    width: DRAWN_PATTERN_SIZE,
    height: DRAWN_PATTERN_SIZE,
  });
  assert.deepEqual(state.patternOverride, VIEWER_PATTERN_OVERRIDE);
  assert.deepEqual(
    state.patternDirectionOverride,
    VIEWER_DIRECTION_OVERRIDE,
  );
  assert.deepEqual(state.patternHiddenOverride, VIEWER_HIDDEN_OVERRIDE);
  assert.deepEqual(state.customPalette, [VERSION_COLOR]);
  assert.equal(
    state.viewSettings.backboardColor,
    VIEWER_VERSION_BACKBOARD_COLOR,
  );
});

test("starting custom editing selects the drawn pattern without altering either design", () => {
  const customPalette = [{ ...VERSION_COLOR }];
  const drawnPatternGrid = [[{ color: DIRTY_COLOR }]];
  useCustomStore.setState({
    selectedDesign: ItemDesigns.Custom,
    customPalette,
    drawnPatternGrid,
    drawnPatternGridSize: {
      width: DRAWN_PATTERN_SIZE,
      height: DRAWN_PATTERN_SIZE,
    },
    activeCustomMode: "palette",
  });

  const selectDrawnPatternForCustomEditing =
    useCustomStore.getState().selectDrawnPatternForCustomEditing;
  assert.equal(typeof selectDrawnPatternForCustomEditing, "function");

  selectDrawnPatternForCustomEditing();

  const state = useCustomStore.getState();
  assert.equal(state.activeCustomMode, "pattern");
  assert.deepEqual(state.customPalette, customPalette);
  assert.deepEqual(state.drawnPatternGrid, drawnPatternGrid);
});

test("previewing an official design preserves the custom draft in storage and on return", () => {
  const actions = useCustomStore.getState();
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "New draft" });
  actions.setPieceSize({ squares: "777" });
  const before = useCustomStore.getState();
  actions.previewOfficialPalette(ItemDesigns.Coastal);
  assert.equal(useCustomStore.getState().editingPaletteId, null);
  assert.equal(useCustomStore.getState().selectedDesign, ItemDesigns.Coastal);
  actions.setSelectedDesign(ItemDesigns.Tidal);
  let persisted;
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = { setItem(key, value) { persisted = JSON.parse(value); } };
    assert.equal(actions.saveToLocalStorage(), true);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
  assert.equal(persisted.editingPaletteId, SAVED_PALETTE_ID);
  assert.equal(persisted.selectedDesign, ItemDesigns.Custom);
  assert.deepEqual(persisted.customPalette, before.customPalette);
  assert.deepEqual(persisted.patternOverride, SAVED_PATTERN_OVERRIDE);
  actions.resumePaletteEditor();
  const after = useCustomStore.getState();
  assert.equal(after.editingPaletteId, SAVED_PALETTE_ID);
  assert.equal(after.selectedDesign, ItemDesigns.Custom);
  assert.equal(after.customPalette[0].name, "New draft");
  assert.deepEqual(after.pieceSize, before.pieceSize);
  assert.deepEqual(after.patternOverride, SAVED_PATTERN_OVERRIDE);
  assert.equal(after.paletteHistory, before.paletteHistory);
  actions.updateColor(0, { name: "Next edit" });
  actions.savePalette("Saved palette");
  assert.equal(useCustomStore.getState().savedPalettes.length, 1);
  assert.equal(useCustomStore.getState().savedPalettes[0].versions.at(-1).colors[0].name, "Next edit");
});

test("switching back to Custom in the viewer resumes the prior editor exactly once", () => {
  const actions = useCustomStore.getState();
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.previewOfficialPalette(ItemDesigns.Coastal);
  actions.setSelectedDesign(ItemDesigns.Custom);
  assert.equal(useCustomStore.getState().editingPaletteId, SAVED_PALETTE_ID);
  assert.deepEqual(useCustomStore.getState().patternOverride, SAVED_PATTERN_OVERRIDE);
  assert.equal(useCustomStore.getState().officialPreviewDraft, null);
  actions.setSelectedDesign(ItemDesigns.Tidal);
  actions.resumePaletteEditor();
  assert.equal(useCustomStore.getState().selectedDesign, ItemDesigns.Tidal);
});

test("imports are self-contained editable drafts, including a new undo baseline", async () => {
  const { parsePaletteImport } = await import("../lib/paletteImport.ts");
  const actions = useCustomStore.getState();
  actions.applyPalette(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "Prior work" });
  const source = {
    name: "Custom paint",
    colors: [
      { id: "base", hex: "#123", name: "Ink", paintSourceHex: "#213243", paintMatch: 96 },
      { id: "white", hex: "#FFF" },
      { id: "mix", hex: "#ABCDEF", mix: { fromId: "base", toId: "white", t: 0.5 } },
    ],
  };
  const imported = parsePaletteImport(source);
  actions.importPalette(imported.colors);
  const draft = useCustomStore.getState();
  assert.equal(draft.editingPaletteId, null);
  assert.equal(draft.selectedDesign, ItemDesigns.Custom);
  assert.equal(draft.currentColors[0].hex, "#112233");
  assert.equal(draft.customPalette[0].paintSourceHex, "#213243");
  assert.equal(draft.customPalette[0].paintMatch, 96);
  assert.notEqual(draft.customPalette[0].id, "base");
  assert.equal(draft.customPalette[2].mix.fromId, draft.customPalette[0].id);
  assert.equal(draft.customPalette[2].mix.toId, draft.customPalette[1].id);
  assert.deepEqual(draft.patternOverride, {});
  assert.equal(draft.undoPaletteAction(), false);
  draft.savePalette(imported.name);
  assert.equal(useCustomStore.getState().savedPalettes.length, 2);
  assert.deepEqual(useCustomStore.getState().savedPalettes[0].colors, [SAVED_COLOR]);
  assert.throws(() => parsePaletteImport([{ hex: "#fff" }, { hex: "bad" }]), /position 2/);
});

test("deleting an open palette detaches its draft, and stale saves are recoverable", () => {
  const actions = useCustomStore.getState();
  actions.applyPalette(SAVED_PALETTE_ID);
  actions.deletePalette(SAVED_PALETTE_ID);
  assert.equal(useCustomStore.getState().editingPaletteId, null);
  assert.deepEqual(useCustomStore.getState().customPalette, [SAVED_COLOR]);
  useCustomStore.setState({ editingPaletteId: SAVED_PALETTE_ID });
  actions.savePalette("Recovered draft");
  const after = useCustomStore.getState();
  assert.equal(after.savedPalettes.length, 1);
  assert.equal(after.savedPalettes[0].name, "Recovered draft");
  assert.equal(after.editingPaletteId, after.savedPalettes[0].id);
  assert.notEqual(after.editingPaletteId, SAVED_PALETTE_ID);
});

test("changing only paint amounts keeps the old estimate available in history and branches", () => {
  const actions = useCustomStore.getState();
  actions.applyPalette(SAVED_PALETTE_ID);
  actions.setPieceSize({ paintMode: "perColor", gramsPerColor: "125" });
  actions.savePalette("Saved palette");
  const [first, second] = useCustomStore.getState().savedPalettes[0].versions;
  assert.deepEqual(first.pieceSize, SAVED_PIECE_SIZE);
  assert.equal(second.pieceSize.gramsPerColor, "125");
  actions.applyPaletteVersion(SAVED_PALETTE_ID, first.id);
  assert.deepEqual(useCustomStore.getState().pieceSize, SAVED_PIECE_SIZE);
  actions.restorePaletteVersion(SAVED_PALETTE_ID, first.id);
  assert.deepEqual(useCustomStore.getState().savedPalettes[0].pieceSize, SAVED_PIECE_SIZE);
});

test("bulk paint additions switch the viewer to Custom and undo as one action", () => {
  const actions = useCustomStore.getState();
  actions.resetPaletteEditor();
  actions.setSelectedDesign(ItemDesigns.Tidal);
  actions.setCustomPalette([SAVED_COLOR, VERSION_COLOR]);
  assert.equal(useCustomStore.getState().selectedDesign, ItemDesigns.Custom);
  assert.equal(actions.undoPaletteAction(), true);
  assert.deepEqual(useCustomStore.getState().customPalette, []);
  assert.equal(actions.redoPaletteAction(), true);
  assert.deepEqual(useCustomStore.getState().customPalette, [SAVED_COLOR, VERSION_COLOR]);
});

test("cycling designs and restoring a preview view never exposes or replaces the draft", () => {
  const actions = useCustomStore.getState();
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "Private paint note" });
  const draft = useCustomStore.getState();
  actions.nextDesign();
  const preview = useCustomStore.getState();
  assert.notEqual(preview.selectedDesign, ItemDesigns.Custom);
  for (const shared of [actions.getShareableStateSnapshot(), actions.getShareableDesignData()]) {
    assert.equal(shared.selectedDesign, preview.selectedDesign);
    assert.deepEqual(shared.customPalette.map((c) => c.hex),
      Object.values(preview.currentColors).map((c) => c.hex));
    assert.doesNotMatch(JSON.stringify(shared), /Private paint note/);
  }
  const id = actions.saveViewerVersion(null, null);
  actions.applyViewerVersion(null, null, id);
  assert.equal(useCustomStore.getState().selectedDesign, preview.selectedDesign);
  actions.previousDesign();
  const restored = useCustomStore.getState();
  assert.equal(restored.selectedDesign, ItemDesigns.Custom);
  assert.equal(restored.editingPaletteId, SAVED_PALETTE_ID);
  assert.deepEqual(restored.customPalette, draft.customPalette);
  assert.equal(restored.paletteHistory, draft.paletteHistory);
});

test("a version graph always retains its active version and bypasses deleted parents", () => {
  const actions = useCustomStore.getState();
  const palette = () => useCustomStore.getState().savedPalettes[0];
  actions.deletePaletteVersion(SAVED_PALETTE_ID, PALETTE_VERSION_ID);
  assert.equal(palette().versions.length, 1);
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.savePalette("Current");
  actions.savePalette("Current");
  const [first, middle, current] = palette().versions;
  actions.deletePaletteVersion(SAVED_PALETTE_ID, current.id);
  assert.equal(palette().versions.length, 3);
  actions.deletePaletteVersion(SAVED_PALETTE_ID, middle.id);
  assert.equal(palette().currentVersionId, current.id);
  assert.equal(palette().versions[1].parentId, first.id);
  actions.restorePaletteVersion(SAVED_PALETTE_ID, first.id);
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  const branch = palette().versions.at(-1);
  assert.equal(branch.parentId, first.id);
  assert.equal(palette().currentVersionId, branch.id);
  assert.deepEqual(useCustomStore.getState().customPalette, first.colors);
  actions.savePalette("Branch");
  assert.equal(palette().versions.at(-1).parentId, branch.id);
});

const afterRestore = () => new Promise((resolve) => setImmediate(resolve));

function mockAccount(t, loadUserData, onRestored, autoSave = false) {
  const previous = globalThis.window;
  const writes = [];
  globalThis.window = {
    location: { pathname: "/palette", search: "" },
    innerWidth: 1280,
    __authContext: {
      user: { id: "test-user" },
      loadUserData,
      async saveUserData(data) { writes.push(data); return true; },
    },
  };
  useCustomStore.setState({ autoSaveEnabled: autoSave });
  const actions = useCustomStore.getState();
  let cleanup = actions.syncWithDatabase(autoSave, onRestored);
  t.after(() => {
    cleanup?.();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  return {
    actions, writes,
    openShared() {
      window.location.pathname = "/shared/test";
      cleanup?.();
      cleanup = undefined;
    },
    returnToStudio() {
      window.location.pathname = "/palette";
      cleanup = actions.syncWithDatabase(autoSave, onRestored);
    },
  };
}

test("an account with no previous workspace can save only after a confirmed empty restore", async (t) => {
  const pending = Promise.withResolvers();
  const { actions, writes } = mockAccount(t, () => pending.promise);
  assert.equal(await actions.saveToDatabase(), false);
  assert.equal(writes.length, 0);
  pending.resolve(null);
  await afterRestore();
  assert.equal(await actions.saveToDatabase(), true);
  assert.equal(writes.length, 1);
});

test("an incomplete account response never allows the empty workspace to overwrite saved data", async (t) => {
  const { actions, writes } = mockAccount(t, async () => undefined);
  await afterRestore();
  assert.equal(await actions.saveToDatabase(), false);
  assert.equal(writes.length, 0);
});

test("a late workspace response cannot replace a shared design or save over the editor", async (t) => {
  const pending = Promise.withResolvers();
  const notices = [];
  const { actions, writes, openShared } = mockAccount(t, () => pending.promise, (v) => notices.push(v));
  openShared();
  const previous = useCustomStore.getState();
  pending.resolve({ dimensions: { width: 96, height: 48 }, dataSyncVersion: 2 });
  await afterRestore();
  assert.equal(useCustomStore.getState(), previous);
  assert.equal(await actions.saveToDatabase(), false);
  assert.equal(actions.saveToLocalStorage(), false);
  assert.equal(writes.length, 0);
  assert.deepEqual(notices, []);
});

test("account restore preserves draft sets, repairs orphaned tips and resumes unsaved edits on return", async (t) => {
  const [legacy] = createSavedPalettes();
  legacy.currentVersionId = "deleted";
  const designData = useCustomStore.getState().getShareableStateSnapshot();
  const draftSet = [{ id: "item", label: "One", designData, createdAt: 1 }];
  let reads = 0;
  const { actions, writes, openShared, returnToStudio } = mockAccount(t, async () => {
    reads++;
    return { ...designData, savedPalettes: [legacy], draftSet, dataSyncVersion: 2 };
  });
  await afterRestore();
  const [palette] = useCustomStore.getState().savedPalettes;
  assert.equal(palette.versions.length, 2);
  assert.equal(palette.currentVersionId, palette.versions[1].id);
  assert.deepEqual(palette.versions[1].colors, legacy.colors);
  assert.deepEqual(palette.versions[0], legacy.versions[0]);
  assert.deepEqual(useCustomStore.getState().draftSet, draftSet);
  actions.loadPaletteForEditing(palette.id);
  actions.updateColor(0, { name: "Unsaved" });
  openShared();
  assert.equal(await actions.saveToDatabase(), false);
  returnToStudio();
  await afterRestore();
  assert.equal(reads, 1);
  assert.equal(useCustomStore.getState().customPalette[0].name, "Unsaved");
  assert.equal(await actions.saveToDatabase(), true);
  assert.equal(writes[0].customPalette[0].name, "Unsaved");
  assert.deepEqual(writes[0].draftSet, draftSet);
});

test("overlapping manual and automatic saves send ordered revisions with the newest edit last", async (t) => {
  const { actions, writes } = mockAccount(t, async () => null);
  await afterRestore();
  const pending = Promise.withResolvers();
  window.__authContext.saveUserData = async (snapshot) => {
    writes.push(snapshot);
    return writes.length === 1 ? pending.promise : true;
  };
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  const first = actions.saveToDatabase();
  await afterRestore();
  actions.updateColor(0, { name: "A later edit" });
  const second = actions.saveToDatabase();
  await afterRestore();
  assert.equal(writes.length, 1);
  pending.resolve(true);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].customPalette[0].name, SAVED_COLOR.name);
  assert.equal(writes[1].customPalette[0].name, "A later edit");
  assert.equal(writes[1].dataSyncVersion, writes[0].dataSyncVersion + 1);
});

test("deleting the final palette succeeds at the current revision and preserves local work on conflict", async (t) => {
  const workspace = {
    ...useCustomStore.getState().getShareableStateSnapshot(),
    savedPalettes: createSavedPalettes(),
    dataSyncVersion: 4,
  };
  const { actions, writes } = mockAccount(t, async () => workspace);
  await afterRestore();
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "An unsaved edit" });
  actions.deletePalette(SAVED_PALETTE_ID);
  workspace.dataSyncVersion = 5;
  assert.equal(await actions.saveToDatabase(), false);
  assert.equal(writes.length, 0);
  assert.equal(useCustomStore.getState().customPalette[0].name, "An unsaved edit");
  workspace.dataSyncVersion = 4;
  assert.equal(await actions.saveToDatabase(), true);
  assert.deepEqual(writes[0].savedPalettes, []);
  assert.equal(writes[0].customPalette[0].name, "An unsaved edit");
});

test("legacy storage migration is optional and never runs during a shared or sandboxed visit", (t) => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });
  let reads = 0;
  globalThis.window = { location: { pathname: "/shared/example", search: "" } };
  globalThis.localStorage = {
    getItem() { reads++; throw new Error("Storage denied"); },
  };
  const actions = useCustomStore.getState();
  actions.init();
  window.location = { pathname: "/palette", search: "?sandbox=1" };
  actions.init();
  assert.equal(reads, 0);
  window.location.search = "";
  assert.doesNotThrow(() => actions.init());
  assert.equal(reads, 1);
  assert.equal(useCustomStore.getState(), actions);
});

test("only dirty workspace generations trigger automatic saves, even across a gallery visit", async (t) => {
  const notices = [];
  const { actions, writes, openShared, returnToStudio } = mockAccount(t, async () => ({
    dimensions: { width: 12, height: 8 }, savedPalettes: createSavedPalettes(), dataSyncVersion: 9,
  }), (value) => notices.push(value));
  const expected = [];
  window.__authContext.saveUserData = async (snapshot, previous) => {
    expected.push(previous);
    writes.push(snapshot);
    return true;
  };
  await afterRestore();
  assert.deepEqual(notices, [true]);
  assert.equal(await actions.saveToDatabase(true), true);
  assert.equal(writes.length, 0);
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "Uncommitted" });
  openShared();
  returnToStudio();
  assert.deepEqual(notices, [true, true]);
  await Promise.all([actions.saveToDatabase(true), actions.saveToDatabase(true)]);
  assert.deepEqual(expected, [9]);
  assert.equal(writes[0].customPalette[0].name, "Uncommitted");
  assert.equal(writes[0].dataSyncVersion, 10);
  actions.setPieceSize({ squares: "45" });
  window.__authContext.saveUserData = async (_, previous) => {
    expected.push(previous);
    return "conflict";
  };
  assert.equal(await actions.saveToDatabase(true), false);
  assert.equal(await actions.saveToDatabase(true), false);
  assert.deepEqual(expected, [9, 10]);
  assert.equal(useCustomStore.getState().pieceSize.squares, "45");
  assert.equal(useCustomStore.getState().dataSyncVersion, 10);
});

test("a failed account restore reports failure and keeps writes blocked", async (t) => {
  const notices = [];
  const { actions, writes } = mockAccount(t, async () => undefined, (ready) => notices.push(ready));
  await afterRestore();
  assert.deepEqual(notices, [false]);
  assert.equal(await actions.saveToDatabase(true), false);
  assert.deepEqual(writes, []);
});

test("restoring a library and opening a preview cannot trigger writes in an idle tab", async (t) => {
  let tick;
  t.mock.method(globalThis, "setInterval", (fn) => { tick = fn; });
  const { actions, writes } = mockAccount(t, async () => ({
    dimensions: { width: 12, height: 8 },
    selectedDesign: ItemDesigns.Custom, customPalette: [SAVED_COLOR],
    editingPaletteId: SAVED_PALETTE_ID, savedPalettes: createSavedPalettes(),
    dataSyncVersion: 3,
  }), undefined, true);
  await afterRestore();
  tick();
  actions.previewOfficialPalette(ItemDesigns.Tidal);
  actions.setIsReversed(true);
  tick();
  await afterRestore();
  actions.resumePaletteEditor();
  tick();
  await afterRestore();
  assert.equal(writes.length, 0);
});

test("a committed save during a shared visit is acknowledged on return, without touching the share", async (t) => {
  const { actions, openShared, returnToStudio } = mockAccount(t, async () => ({
    dimensions: { width: 12, height: 8 }, savedPalettes: createSavedPalettes(), dataSyncVersion: 7,
  }));
  await afterRestore();
  const pending = Promise.withResolvers();
  const attempts = [];
  window.__authContext.saveUserData = async (snapshot, previous) => {
    attempts.push([previous, snapshot.dataSyncVersion]);
    return pending.promise;
  };
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  const first = actions.saveToDatabase(true);
  await afterRestore();
  actions.updateColor(0, { name: "Uncommitted" });
  openShared();
  const prior = useCustomStore.getState();
  pending.resolve(true);
  await first;
  assert.equal(useCustomStore.getState(), prior);
  returnToStudio();
  assert.equal(await actions.saveToDatabase(true), true);
  assert.deepEqual(attempts, [[7, 8], [8, 9]]);
  assert.equal(useCustomStore.getState().customPalette[0].name, "Uncommitted");
});

function guestStorage(t, entries = {}) {
  const oldWindow = globalThis.window;
  const oldStorage = globalThis.localStorage;
  const writes = [];
  const notices = [];
  const locks = [];
  globalThis.window = {
    location: { pathname: "/palette", search: "" }, innerWidth: 1024,
    __authContext: { isGuest: true },
    navigator: { locks: { request: async (name, save) => { locks.push(name); return save(); } } },
  };
  globalThis.localStorage = {
    getItem: (key) => entries[key] ?? null,
    setItem(key, value) { writes.push(key); entries[key] = value; },
  };
  let stop;
  const start = () => {
    stop?.();
    stop = useCustomStore.getState().syncWithDatabase(false, (v) => notices.push(v));
  };
  t.after(() => {
    stop?.();
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  });
  start();
  return { entries, writes, notices, locks, start };
}

test("guest storage rechecks the original bytes under a lock and retains stale-tab edits", async (t) => {
  const key = "everwood_guest_data";
  const current = { dimensions: { width: 12, height: 9 }, savedPalettes: createSavedPalettes() };
  const { entries, writes, notices, locks } = guestStorage(t, { [key]: JSON.stringify(current) });
  const actions = useCustomStore.getState();
  assert.deepEqual(notices, [true]);
  assert.equal(await actions.saveToDatabase(true), true);
  assert.deepEqual(writes, []);
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  assert.equal(await actions.saveToDatabase(true), true);
  assert.equal(JSON.parse(entries[key]).dataSyncVersion, 1);
  const otherTab = JSON.stringify({ ...current, dataSyncVersion: 2 });
  entries[key] = otherTab;
  actions.updateColor(0, { name: "Keep this tab's changes" });
  assert.equal(await actions.saveToDatabase(true), false);
  assert.equal(await actions.saveToDatabase(true), false);
  assert.deepEqual(locks, [key, key]);
  assert.deepEqual(writes, [key]);
  assert.equal(entries[key], otherTab);
  assert.equal(useCustomStore.getState().customPalette[0].name, "Keep this tab's changes");
});

test("damaged guest storage is preserved, retry and sandbox callbacks report once", async (t) => {
  const legacy = JSON.stringify({ dimensions: { width: 10, height: 4 }, customPalette: [SAVED_COLOR] });
  const { entries, writes, notices, start } = guestStorage(t, {
    everwood_guest_data: "{", "everwood-custom-design": legacy,
  });
  const actions = useCustomStore.getState();
  assert.equal(await actions.saveToDatabase(), false);
  entries.everwood_guest_data = JSON.stringify({ dimensions: { width: 10, height: 4 }, savedPalettes: {} });
  start();
  assert.equal(actions.saveToLocalStorage(), false);
  assert.deepEqual(writes, []);
  delete entries.everwood_guest_data;
  start();
  assert.deepEqual(useCustomStore.getState().customPalette, [SAVED_COLOR]);
  window.location.search = "?sandbox=1";
  start();
  assert.deepEqual(notices, [false, false, true, true]);
  assert.equal(await actions.saveToDatabase(), true);
  assert.deepEqual(writes, []);
});

test("switching from guest to a new account never carries over the guest library or legacy data", async (t) => {
  const legacy = JSON.stringify({ dimensions: { width: 10, height: 4 }, customPalette: [SAVED_COLOR] });
  const { start, notices } = guestStorage(t, { "everwood-custom-design": legacy });
  const actions = useCustomStore.getState();
  actions.savePalette("Private guest palette");
  assert.equal(useCustomStore.getState().savedPalettes.length, 1);
  const accountWrites = [];
  window.__authContext = {
    user: { id: "new-owner" }, loadUserData: async () => null,
    saveUserData: async (data, previous) => { accountWrites.push({ data, previous }); return true; },
  };
  start();
  await afterRestore();
  assert.deepEqual(notices, [true, true]);
  assert.equal(actions.init(), false);
  assert.equal(await actions.saveToDatabase(), true);
  assert.deepEqual(accountWrites[0].data.savedPalettes, []);
  assert.deepEqual(accountWrites[0].data.customPalette, []);
  assert.equal(accountWrites[0].previous, 0);
  assert.equal(accountWrites[0].data.dataSyncVersion, 1);
});

test("official preview viewer saves survive the return to a custom draft and a reload", async (t) => {
  const { entries, start } = guestStorage(t, { everwood_guest_data: JSON.stringify({
    dimensions: { width: 24, height: 12 }, savedPalettes: createSavedPalettes(),
  }) });
  const actions = useCustomStore.getState();
  actions.loadPaletteForEditing(SAVED_PALETTE_ID);
  actions.updateColor(0, { name: "Private notes" });
  actions.previewOfficialPalette(ItemDesigns.Coastal);
  actions.setIsReversed(true);
  const id = actions.saveViewerVersion(null, null);
  assert.equal(await actions.saveToDatabase(true), true);
  const persisted = JSON.parse(entries.everwood_guest_data);
  assert.equal(persisted.officialViewerVersions[ItemDesigns.Coastal][0].id, id);
  assert.equal(persisted.customPalette[0].name, "Private notes");
  assert.equal(persisted.editingPaletteId, SAVED_PALETTE_ID);
  actions.resumePaletteEditor();
  start();
  actions.previewOfficialPalette(ItemDesigns.Tidal);
  assert.deepEqual(useCustomStore.getState().viewerVersions, []);
  actions.previewOfficialPalette(ItemDesigns.Coastal);
  assert.equal(useCustomStore.getState().viewerVersions[0].id, id);
  actions.applyViewerVersion(null, null, id);
  assert.equal(useCustomStore.getState().isReversed, true);
  actions.resumePaletteEditor();
  assert.equal(useCustomStore.getState().customPalette[0].name, "Private notes");
});
