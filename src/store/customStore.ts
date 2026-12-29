import { create } from "zustand";
import { ItemDesigns, Dimensions, ItemSizes } from "@/typings/types";
import { sizeToDimensions } from "@/lib/utils";
import { calculatePrice, PriceBreakdown } from "@/lib/pricing";
import { blendHexColors } from "@/lib/colorUtils";
import { getNextColorRotationState } from "@/lib/colorRotation";
import {
  simulatePaintLikeMix,
  type HandMixSimulation,
} from "@/lib/paintMixSimulator";
import { type PaintMixRecipe } from "@/lib/paintMixOptimizer";
import { DEFAULT_PIECE_SIZE } from "@/lib/paletteDraft";
import { DESIGN_COLORS } from "@/typings/color-maps";
import { createStore } from "zustand/vanilla";
import { createWithEqualityFn } from "zustand/traditional";
import {
  generateShareableUrl,
  extractStateFromUrl,
  generateShortShareableUrl,
  extractStateFromShortUrl,
} from "@/lib/urlUtils";
import { subscribeWithSelector } from "zustand/middleware";
import { shallow } from "zustand/shallow";
import { DEFAULT_WOOD_STYLE_ID } from "@/components/preview/woodStyles";
import { DEFAULT_WALL_COLOR } from "@/components/preview/wallColors";
import { normalizeBackboardColor } from "@/lib/backboardColor";
import { nanoid } from "nanoid";
import {
  createAiArtworkPatternGrid,
  type AiPaletteResponse,
} from "@/lib/aiPalette";
import {
  PANEL_LAYOUT_CONFIG,
  normalizePanelCount,
  normalizePanelRemainderMode,
  normalizePanelSpacingInches,
  type PanelRemainderMode,
} from "@/lib/panelLayout";
import { SQUARE_GAP_CONFIG, normalizeSquareGapInches } from "@/lib/squareGap";
import {
  PALETTE_BLEND_CONFIG,
  normalizePaletteBlendPercent,
} from "@/lib/paletteBlend";
import { markPaletteOpened } from "@/lib/paletteRecency";
import { resolveHydratedRoomView } from "@/lib/roomViewDefault";
import { appPath } from "@/lib/appPaths";
import { isSandboxMode } from "@/lib/sandboxMode";
import { DATA_SYNC_ROUTE_SCOPE, getDataSyncRouteScope } from "@/lib/dataSyncRoute";
import { toast } from "@/lib/toast";

const DEFAULT_DEBOUNCE_DELAY_MS = 1_000;
const STORE_PERSISTENCE_DEBOUNCE_MS = 2_000;
const STORE_PERSISTENCE_INTERVAL_MS = 30_000;
const DEFAULT_SCATTER_EASE = 50;
const DEFAULT_SCATTER_WIDTH = 10;
const DEFAULT_SCATTER_AMOUNT = 50;
const DEFAULT_USE_MINI = false;
const DEFAULT_DESIGN_WIDTH = 24;
const DEFAULT_DESIGN_HEIGHT = 12;
const DEFAULT_DIMENSIONS: Dimensions = {
  width: DEFAULT_DESIGN_WIDTH,
  height: DEFAULT_DESIGN_HEIGHT,
};
const DEFAULT_COLOR_PATTERN = "fade" as const;
const DEFAULT_ORIENTATION = "horizontal" as const;
const DEFAULT_STYLE = "geometric" as const;
const MINI_PRESET_DIMENSIONS = sizeToDimensions(ItemSizes.Fourteen_By_Seven);
const DEFAULT_SHOW_RULER = false;
const DEFAULT_SHOW_HANGER = false;
const ARRAY_START_INDEX = 0;
const ARRAY_INDEX_OFFSET = 1;
const VIEWER_VERSION_LABEL_PREFIX = "View";
const OFFICIAL_VIEWER_COLOR_ID_PREFIX = "viewer-official";

const isMiniPresetDimensions = (dimensions: Dimensions): boolean =>
  dimensions.width === MINI_PRESET_DIMENSIONS.width &&
  dimensions.height === MINI_PRESET_DIMENSIONS.height;

// Add debounce utility function
const debounce = <Args extends unknown[]>(
  fn: (...args: Args) => void,
  ms = DEFAULT_DEBOUNCE_DELAY_MS,
) => {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), ms);
  };
};

export type ShippingSpeed = "standard" | "expedited" | "rushed";
export type ColorPattern =
  | "striped"
  | "gradient"
  | "checkerboard"
  | "random"
  | "fade"
  | "center-fade"
  | "scatter";

type Orientation = "horizontal" | "vertical";

export type ColorInfo = {
  hex: string;
  name: string;
};

export type ColorMap = Record<string, ColorInfo>;

export type CustomColor = {
  id: string;
  hex: string;
  name?: string;
  /** Extra proportion of squares for this color (e.g. 50 = +50%). Default 0. */
  extraPercent?: number;
  /** Legacy 0–100 display score retained for saved-palette compatibility. */
  paintMatch?: number;
  /** Actual perceptual ΔE2000 distance to the selected paint. */
  paintMatchDeltaE?: number;
  /**
   * Set by "Convert to paint": the original swatch this color was grounded
   * from. Lets "Convert back to hex" restore the pre-paint hex/name.
   */
  paintSourceHex?: string;
  paintSourceName?: string;
  /**
   * Set by "Convert to paint": the normal second-closest paint, or the
   * closest other-brand option when Lowe's scores poorly.
   */
  paintBackup?: string;
  paintBackupMatch?: number;
  paintBackupDeltaE?: number;
  /** True when the default Lowe's result differs enough to offer fallback. */
  paintLowesWarning?: boolean;
  /**
   * Set by "Convert to paint": a 2–3 paint mixing recipe (integer parts)
   * that lands closer to the original swatch than the single nearest
   * paint. Only stored when mixing genuinely beats buying one can.
   */
  paintMixRecipe?: PaintMixRecipe;
  /**
   * If present, this is a *mixed* color: a blend sitting `t` of the way
   * between two other ("primary") colors in the palette, referenced by
   * id. When a primary's hex changes, mixed colors re-derive from it.
   * Absent → the color is primary (entered/picked directly).
   */
  mix?: { fromId: string; toId: string; t: number };
  /**
   * Paint-like hand-mix prediction for mixed colors. Compares the intended
   * swatch with a Kubelka-Munk-style pigment mix of the two parent colors.
   */
  handMix?: HandMixSimulation;
};

// Add a new type for custom modes
export type CustomMode = "palette" | "pattern";

export type SquareDirection = "north" | "east" | "south" | "west";
export type PatternColorOverrides = Record<string, number>;
export type PatternDirectionOverrides = Record<string, SquareDirection>;
export type PatternHiddenOverrides = Record<string, boolean>;
export type RenderedPatternColorIndexes = Record<string, number>;
export type RenderedPatternDirections = Record<string, SquareDirection>;
export type ArtworkExtensionEdge = "top" | "right" | "bottom" | "left";
export type PatternBrushShape =
  "single" | "row" | "column" | "square" | "circle";
export type SizedPatternBrushShape = "square" | "circle";

export interface PatternBrushSettings {
  shape: PatternBrushShape;
  sizes: Record<SizedPatternBrushShape, number>;
}

export const PATTERN_BRUSH_SIZE_CONFIG = {
  min: 1,
  max: 31,
  step: 2,
  default: 3,
} as const;

export const ARTWORK_EXTENSION_CONFIG = {
  min: 1,
  max: 24,
  step: 1,
  default: 1,
  whiteHex: "#FFFFFF",
  whiteName: "White",
} as const;

export type PatternEditingMode =
  | { tool: "none" }
  | { tool: "color"; selectedColorIndex: number }
  | { tool: "direction"; selectedDirection: SquareDirection }
  | { tool: "hide" }
  | { tool: "eraser" };

export interface PatternEditHistoryEntry {
  id: string;
  label: string;
  createdAt: number;
  patternOverride: PatternColorOverrides;
  patternDirectionOverride: PatternDirectionOverrides;
  patternHiddenOverride: PatternHiddenOverrides;
  designSnapshot?: PatternEditorDesignSnapshot;
}

export interface PatternEditorDesignSnapshot {
  dimensions: Dimensions;
  useMini: boolean;
  selectedDesign: ItemDesigns;
  customPalette: CustomColor[];
  currentColors: ColorMap | null;
  selectedColors: string[];
  editingPaletteId: string | null;
  activeCustomMode: CustomMode;
  colorPattern: ColorPattern;
  paletteBlend: number;
  orientation: Orientation;
  isReversed: boolean;
  isRotated: boolean;
  drawnPatternGrid: PatternCell[][] | null;
  drawnPatternGridSize: { width: number; height: number } | null;
  patternEditingMode: PatternEditingMode;
  paletteHistory: CustomColor[][];
  paletteHistoryIndex: number;
  backboardColor: string | null;
}

// A single point-in-time snapshot of a design's colors. Versions are
// append-only: editing/saving or restoring a design adds a new version
// rather than mutating or removing existing ones, so design history is
// never lost.
export interface PaletteVersion {
  id: string;
  colors: CustomColor[];
  /** Legacy versions inherit their palette's saved paint estimate. */
  pieceSize?: PieceSize;
  createdAt: string;
  label?: string;
  // The version this one descends from. Lets history form a tree:
  // restoring an older version branches off it instead of overwriting.
  parentId?: string;
  // Set only on a branch root (a version created by restoring an older
  // one). Holds the label of the version it branched from, for display.
  branchedFrom?: string;
  // Viewer-only variants saved beneath this palette-editor version.
  // These never become palette-editor history entries.
  viewerVersions?: ViewerPaletteVersion[];
}

export interface ViewerPaletteVersion {
  id: string;
  label: string;
  createdAt: string;
  colors: CustomColor[];
  colorPattern: ColorPattern;
  orientation: "horizontal" | "vertical";
  isReversed: boolean;
  isRotated: boolean;
  scatterEase: number;
  scatterWidth: number;
  scatterAmount: number;
  paletteBlend: number;
  activeCustomMode: CustomMode;
  drawnPatternGrid: PatternCell[][] | null;
  drawnPatternGridSize: { width: number; height: number } | null;
  patternOverride: PatternColorOverrides;
  patternDirectionOverride: PatternDirectionOverrides;
  patternHiddenOverride: PatternHiddenOverrides;
  backboardColor: string | null;
}

// The finished piece's paint-estimate inputs, stored as the raw entered
// text (empty = unset) so loading a palette restores exactly what was
// typed and decimals survive editing. Parsed to numbers only for the
// estimate math. Lives on the palette so you don't re-enter it each time.
/** How the per-color paint mass is arrived at: derived from the square
 *  count (grams-per-square × squares ÷ colors) or entered directly as a
 *  total grams-per-color. */
export type PaintEstimateMode = "perSquare" | "perColor";

export interface PieceSize {
  /** Total squares in the finished piece. */
  squares: string;
  /** Grams of paint per square (used when mode is "perSquare"). */
  gramsPerSquare: string;
  /** Total grams of paint for one color (used when mode is "perColor"). */
  gramsPerColor: string;
  /** Which of the two inputs drives the estimate. */
  paintMode: PaintEstimateMode;
}

export { DEFAULT_PIECE_SIZE };

export interface SavedPalette {
  id: string;
  name: string;
  colors: CustomColor[];
  createdAt: string;
  updatedAt?: string;
  lastOpenedAt?: string;
  folderId?: string;
  isPublic?: boolean;
  // Full version history. Optional for backward-compat with palettes
  // saved before versioning existed; backfilled on load.
  versions?: PaletteVersion[];
  // The version the palette's current colors reflect — i.e. the tip of
  // the active branch. The next save descends from this version.
  currentVersionId?: string;
  // Piece-size / paint-per-square inputs for this palette's paint
  // estimate. Optional: palettes saved before this feature have none.
  pieceSize?: PieceSize;
  patternOverride?: PatternColorOverrides;
  patternDirectionOverride?: PatternDirectionOverrides;
  patternHiddenOverride?: PatternHiddenOverrides;
}

export type Folder = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
};

export type PatternType = "tiled" | "geometric";

export type StyleType = "geometric" | "tiled" | "striped";

// Add new types for hover state
export interface HoverInfo {
  /** Grid coordinates of the square (used for pattern editing & equality). */
  position: [number, number];
  /** Group-local 3D position of the square (the picked face plane), for
   *  anchoring overlays in space. Absent for legacy callers that only carry
   *  grid coords. The Z keeps the label pinned to the square's surface so it
   *  doesn't parallax-drift off the square at an orbit angle. */
  worldPosition?: [number, number, number];
  color: string;
  colorName?: string;
}

// Add PatternCell type definition here for the store
// This avoids needing to import it from the page component
export type PatternCell = {
  color: string | null;
  colorName?: string;
};

// Transient session state for the Photo tab's image color extractor. Kept
// in the store (not local component state) so a pasted/uploaded image and
// the colors derived from it survive tab switches and route changes within
// a session. Deliberately excluded from PersistentState — data URLs are
// large and only meaningful for the current session.
export interface ImageExtractorSession {
  image: string | null;
  // The image URL that `dominantColors` were extracted from, so returning
  // to the tab doesn't re-run extraction on an already-processed image.
  extractedFrom: string | null;
  dominantColors: string[];
  stripDesign?: ItemDesigns;
  pickedColors: string[];
  selectedAutoColors: string[];
}

interface CustomState {
  dimensions: Dimensions;
  selectedDesign: ItemDesigns;
  shippingSpeed: ShippingSpeed;
  pricing: PriceBreakdown;
  colorPattern: ColorPattern;
  orientation: Orientation;
  currentColors: ColorMap | null;
  customPalette: CustomColor[];
  // Piece-size / paint-per-square inputs for the palette open in the
  // editor. Saved onto the palette so it persists across sessions.
  pieceSize: PieceSize;
  selectedColors: string[];
  isRotated: boolean;
  style: StyleType;
  useMini: boolean;
  isReversed: boolean;
  savedPalettes: SavedPalette[];
  viewerVersions: ViewerPaletteVersion[];
  officialViewerVersions: Partial<Record<ItemDesigns, ViewerPaletteVersion[]>>;
  paletteFolders: Folder[];
  folders: Folder[];
  activeTab: "create" | "saved" | "official" | "extract";
  editingPaletteId: string | null;
  // Transient UI: which saved palette's version history is open (in a
  // dialog). Not persisted — purely view state.
  historyPaletteId: string | null;
  // See ImageExtractorSession — transient, not persisted.
  imageExtractor: ImageExtractorSession;
  viewSettings: {
    showRuler: boolean;
    showWoodGrain: boolean;
    showColorInfo: boolean;
    showHanger: boolean;
    showSplitPanel: boolean;
    panelCount: number;
    panelSpacingInches: number;
    panelRemainderMode: PanelRemainderMode;
    squareGapInches: number;
    showFPS: boolean;
    showUIControls: boolean;
    showRoom: boolean;
    wallColor: string;
    backboardColor: string | null;
    woodStyle: string;
    metallic: boolean;
  };
  hasUserSelectedRoomView: boolean;
  lastSaved: number;
  autoSaveEnabled: boolean;
  dataSyncVersion: number;
  scatterEase: number;
  scatterWidth: number;
  scatterAmount: number;
  paletteBlend: number;

  // State for directly drawn patterns
  drawnPatternGrid: PatternCell[][] | null;
  drawnPatternGridSize: { width: number; height: number } | null;

  // New property to track which custom mode is active
  activeCustomMode: CustomMode;

  // Pattern override functionality for individual square editing
  patternOverride: PatternColorOverrides;
  patternDirectionOverride: PatternDirectionOverrides;
  patternHiddenOverride: PatternHiddenOverrides;
  patternEditingMode: PatternEditingMode;
  patternBrush: PatternBrushSettings;
  isPatternEditorActive: boolean;
  isPatternColorReplaceActive: boolean;
  renderedPatternColorIndexes: RenderedPatternColorIndexes;
  renderedPatternDirections: RenderedPatternDirections;
  patternUndoStack: PatternEditHistoryEntry[];
  patternRedoStack: PatternEditHistoryEntry[];

  paletteHistory: Array<Array<CustomColor>>;
  paletteHistoryIndex: number;
  draftSet: DraftSetItem[];
}

type PaletteViewerState = Pick<
  CustomState,
  | "dimensions"
  | "colorPattern"
  | "orientation"
  | "isReversed"
  | "isRotated"
  | "style"
  | "useMini"
  | "viewSettings"
  | "scatterEase"
  | "scatterWidth"
  | "scatterAmount"
  | "paletteBlend"
  | "drawnPatternGrid"
  | "drawnPatternGridSize"
  | "activeCustomMode"
  | "patternOverride"
  | "patternDirectionOverride"
  | "patternHiddenOverride"
  | "patternEditingMode"
  | "patternBrush"
  | "isPatternEditorActive"
  | "isPatternColorReplaceActive"
  | "renderedPatternColorIndexes"
  | "renderedPatternDirections"
  | "patternUndoStack"
  | "patternRedoStack"
>;

const createDefaultViewSettings = (): CustomState["viewSettings"] => ({
  showRuler: DEFAULT_SHOW_RULER,
  showWoodGrain: true,
  showColorInfo: false,
  showHanger: DEFAULT_SHOW_HANGER,
  showSplitPanel: false,
  panelCount: PANEL_LAYOUT_CONFIG.singleCount,
  panelSpacingInches: PANEL_LAYOUT_CONFIG.defaultSpacingInches,
  panelRemainderMode: PANEL_LAYOUT_CONFIG.defaultRemainderMode,
  squareGapInches: SQUARE_GAP_CONFIG.defaultInches,
  showFPS: false,
  showUIControls: true,
  showRoom: true,
  wallColor: DEFAULT_WALL_COLOR,
  backboardColor: null,
  woodStyle: DEFAULT_WOOD_STYLE_ID,
  metallic: false,
});

const createDefaultViewerState = (): PaletteViewerState => ({
  dimensions: { ...DEFAULT_DIMENSIONS },
  colorPattern: DEFAULT_COLOR_PATTERN,
  orientation: DEFAULT_ORIENTATION,
  isReversed: false,
  isRotated: false,
  style: DEFAULT_STYLE,
  useMini: DEFAULT_USE_MINI,
  viewSettings: createDefaultViewSettings(),
  scatterEase: DEFAULT_SCATTER_EASE,
  scatterWidth: DEFAULT_SCATTER_WIDTH,
  scatterAmount: DEFAULT_SCATTER_AMOUNT,
  paletteBlend: PALETTE_BLEND_CONFIG.defaultPercent,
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
      square: PATTERN_BRUSH_SIZE_CONFIG.default,
      circle: PATTERN_BRUSH_SIZE_CONFIG.default,
    },
  },
  isPatternEditorActive: false,
  isPatternColorReplaceActive: false,
  renderedPatternColorIndexes: {},
  renderedPatternDirections: {},
  patternUndoStack: [],
  patternRedoStack: [],
});

// Previewing a built-in design temporarily changes the viewer. Keep the
// custom editor's immutable state separate so a preview cannot edit its
// saved design, and autosave never stores the preview over the draft.
type PreviewDraft = PaletteViewerState & Pick<CustomState,
  "customPalette" | "editingPaletteId" | "viewerVersions" | "hasUserSelectedRoomView"
>;

const viewerStateKeys = Object.keys(createDefaultViewerState()) as (keyof PaletteViewerState)[];

function capturePreviewDraft(state: CustomState): PreviewDraft {
  const viewer = Object.fromEntries(
    viewerStateKeys.map((key) => [key, state[key]]),
  ) as PaletteViewerState;
  return {
    ...viewer,
    customPalette: state.customPalette,
    editingPaletteId: state.editingPaletteId,
    viewerVersions: state.viewerVersions,
    hasUserSelectedRoomView: state.hasUserSelectedRoomView,
  };
}

function editorState(state: CustomStore): CustomStore {
  const draft = state.officialPreviewDraft;
  // A newly opened palette or newly loaded account always takes precedence.
  if (!draft || draft.customPalette !== state.customPalette ||
      state.editingPaletteId !== null || state.selectedDesign === ItemDesigns.Custom) {
    return state;
  }
  return {
    ...state,
    ...draft,
    selectedDesign: ItemDesigns.Custom,
    currentColors: createColorMap(draft.customPalette),
    editingPaletteId: state.savedPalettes.some((p) => p.id === draft.editingPaletteId)
      ? draft.editingPaletteId : null,
    pricing: calculatePrice(draft.dimensions, state.shippingSpeed),
    officialPreviewDraft: null,
  };
}

interface CustomStore extends CustomState {
  officialPreviewDraft: PreviewDraft | null;
  previewOfficialPalette: (design: ItemDesigns) => void;
  resumePaletteEditor: () => void;
  setDimensions: (dimensions: Dimensions) => void;
  setSelectedDesign: (design: ItemDesigns) => void;
  previousDesign: () => void;
  nextDesign: () => void;
  setShippingSpeed: (speed: ShippingSpeed) => void;
  setColorPattern: (pattern: ColorPattern) => void;
  setOrientation: (orientation: Orientation) => void;
  isReversed: boolean;
  setIsReversed: (value: boolean) => void;
  updateCurrentColors: (design: ItemDesigns) => void;
  addCustomColor: (hex: string, name?: string) => void;
  removeCustomColor: (index: number) => void;
  duplicateCustomColor: (index: number) => void;
  toggleColorSelection: (hex: string) => void;
  clearSelectedColors: () => void;
  addBlendedColors: (count: number) => void;
  moveColorLeft: (index: number) => void;
  moveColorRight: (index: number) => void;
  reorderPalette: (newOrder: CustomColor[]) => void;
  commitPaletteToHistory: () => void;
  setIsRotated: (value: boolean) => void;
  rotateColorsQuarterTurn: () => void;
  setStyle: (style: StyleType) => void;
  setUseMini: (value: boolean) => void;
  setShowRuler: (value: boolean) => void;
  setShowWoodGrain: (value: boolean) => void;
  setWoodStyle: (value: string) => void;
  setMetallic: (value: boolean) => void;
  setShowColorInfo: (value: boolean) => void;
  setShowHanger: (value: boolean) => void;
  setShowSplitPanel: (value: boolean) => void;
  setPanelCount: (value: number) => void;
  setPanelSpacingInches: (value: number) => void;
  setPanelRemainderMode: (value: PanelRemainderMode) => void;
  setSquareGapInches: (value: number) => void;
  setShowFPS: (value: boolean) => void;
  setShowUIControls: (value: boolean) => void;
  setInitialShowRoom: (value: boolean) => void;
  setShowRoom: (value: boolean) => void;
  setWallColor: (value: string) => void;
  setBackboardColor: (value: string | null) => void;
  savePalette: (name: string, folderId?: string) => void;
  updatePalette: (id: string, updates: Partial<SavedPalette>) => void;
  deletePalette: (id: string) => void;
  applyPalette: (paletteId: string) => void;
  applyPaletteVersion: (paletteId: string, versionId: string) => void;
  saveViewerVersion: (
    paletteId: string | null,
    paletteVersionId: string | null,
  ) => string | null;
  applyViewerVersion: (
    paletteId: string | null,
    paletteVersionId: string | null,
    viewerVersionId: string,
  ) => void;
  restorePaletteVersion: (paletteId: string, versionId: string) => void;
  renamePaletteVersion: (
    paletteId: string,
    versionId: string,
    label: string,
  ) => void;
  deletePaletteVersion: (paletteId: string, versionId: string) => void;
  setHistoryPaletteId: (id: string | null) => void;
  loadPaletteForEditing: (paletteId: string) => void;
  setEditingPaletteId: (id: string | null) => void;
  setActiveTab: (tab: "create" | "saved" | "official" | "extract") => void;
  // Set the extractor image; a new image clears everything derived from it.
  setImageExtractorImage: (image: string | null) => void;
  setImageExtractorResult: (
    extractedFrom: string,
    dominantColors: string[],
    stripDesign?: ItemDesigns,
  ) => void;
  setImageExtractorPickedColors: (colors: string[]) => void;
  setImageExtractorSelectedAutoColors: (colors: string[]) => void;
  updateColorName: (index: number, name: string) => void;
  updateColorHex: (index: number, hex: string) => void;
  /** Apply hex and/or name in one shot — a single undo step. */
  updateColor: (
    index: number,
    changes: { hex?: string; name?: string },
  ) => void;
  updateColorExtraPercent: (index: number, extraPercent: number) => void;
  setPieceSize: (updates: Partial<PieceSize>) => void;
  resetPaletteEditor: () => void;
  importPalette: (colors: CustomColor[], pieceSize?: PieceSize) => void;
  loadOfficialPalette: (design: ItemDesigns) => void;
  setCustomPalette: (palette: CustomColor[]) => void;
  applyAiPalette: (response: AiPaletteResponse) => void;
  generateShareableLink: () => string;
  generateShortShareableLink: () => string;
  getShareableStateSnapshot: () => ShareableState;
  getShareableDesignData: () => {
    dimensions: Dimensions;
    selectedDesign: ItemDesigns;
    colorPattern: ColorPattern;
    orientation: Orientation;
    isReversed: boolean;
    customPalette: Array<{ hex: string; name?: string; extraPercent?: number }>;
    isRotated: boolean;
    useMini: boolean;
    paletteBlend: number;
    panelCount: number;
    panelSpacingInches: number;
    panelRemainderMode: PanelRemainderMode;
    squareGapInches: number;
    backboardColor: string | null;
    wallColor: string;
    showWoodGrain: boolean;
    metallic: boolean;
  };
  createSharedDesign: (
    userId?: string,
    email?: string,
  ) => Promise<{
    success: boolean;
    shareId?: string;
    shareUrl?: string;
    error?: string;
  }>;
  createSharedDesignSet: (
    designs: Array<{ label?: string | null; designData: ShareableState }>,
    userId?: string,
    email?: string,
  ) => Promise<
    | { success: true; setId: string; setUrl: string }
    | { success: false; error: string }
  >;
  createSharedDesignSetFromPalettes: (
    paletteIds: string[],
    userId?: string,
    email?: string,
  ) => Promise<
    | { success: true; setId: string; setUrl: string }
    | { success: false; error: string }
  >;
  loadFromShareableData: (data: string) => boolean;
  loadFromDatabaseData: (designData: ShareableState) => boolean;
  saveToDatabase: (onlyIfDirty?: boolean) => Promise<boolean>;
  loadFromDatabase: (signal?: AbortSignal) => Promise<boolean>;
  syncWithDatabase: (autoSave?: boolean, onRestored?: (ready: boolean) => void) => (() => void) | void;
  setAutoSaveEnabled: (enabled: boolean) => void;
  saveToLocalStorage: () => boolean;
  createDraftOrder: () => Promise<{
    success: boolean;
    checkoutUrl?: string;
    error?: string;
    draftOrder?: any;
  }>;
  createPaletteFolder: (name: string) => string;
  updatePaletteFolder: (id: string, updates: Partial<Folder>) => void;
  deletePaletteFolder: (id: string) => void;
  movePaletteToFolder: (paletteId: string, folderId: string | null) => void;
  init: () => boolean;
  togglePalettePublic: (id: string) => void;
  setScatterEase: (value: number) => void;
  setScatterWidth: (value: number) => void;
  setScatterAmount: (value: number) => void;
  setPaletteBlend: (value: number) => void;

  // Custom viewer mode actions
  setActiveCustomMode: (mode: CustomMode) => void;
  selectDrawnPatternForCustomEditing: () => void;

  // Draft Set Actions
  addToDraftSet: (item: { label?: string; designData: ShareableState }) => void;
  removeFromDraftSet: (id: string) => void;
  clearDraftSet: () => void;
  updateDraftSetItemLabel: (id: string, label: string) => void;

  setPatternOverride: (overrides: PatternColorOverrides) => void;
  setPatternSquareColor: (key: string, colorIndex: number) => void;
  setPatternSquareDirection: (key: string, direction: SquareDirection) => void;
  setPatternSquareHidden: (key: string) => void;
  resetPatternSquare: (key: string) => void;
  applyPatternSquareEdit: (
    keys: readonly string[],
    edit: PatternEditingMode,
    historyLabel?: string,
  ) => void;
  setRenderedPatternColorIndexes: (
    indexes: RenderedPatternColorIndexes,
  ) => void;
  setRenderedPatternDirections: (
    directions: RenderedPatternDirections,
  ) => void;
  replaceRenderedPatternColors: (
    sourceColorIndexes: readonly number[],
    replacementColorIndex: number,
    historyLabel?: string,
  ) => number;
  clearPatternDirectionOverride: () => void;
  clearPatternHiddenOverride: () => void;
  clearPatternOverride: () => void;
  undoPatternEdit: () => boolean;
  redoPatternEdit: () => boolean;
  clearPatternEditHistory: () => void;
  setPatternEditingMode: (mode: PatternEditingMode) => void;
  setPatternBrushShape: (shape: PatternBrushShape) => void;
  setPatternBrushSize: (shape: SizedPatternBrushShape, size: number) => void;
  setIsPatternEditorActive: (active: boolean) => void;
  setIsPatternColorReplaceActive: (active: boolean) => void;
  extendArtworkWithWhite: (
    edge: ArtworkExtensionEdge,
    count?: number,
  ) => void;

  // Action for setting a directly drawn pattern
  setDrawnPattern: (
    grid: PatternCell[][],
    size: { width: number; height: number },
    keepCustomPalette?: boolean,
  ) => void;

  // Action for clearing a drawn pattern
  clearDrawnPattern: (keepCustomPalette?: boolean) => void;

  undoPaletteAction: () => boolean;
  redoPaletteAction: () => boolean;
}

interface HoverState {
  hoverInfo: HoverInfo | null;
  pinnedInfo: HoverInfo | null;
  setHoverInfo: (info: HoverInfo | null) => void;
  setPinnedInfo: (info: HoverInfo | null) => void;
}

// Create a separate vanilla store for hover state
export const hoverStore = createStore<HoverState>((set) => ({
  hoverInfo: null,
  pinnedInfo: null,
  setHoverInfo: (info) => set({ hoverInfo: info }),
  setPinnedInfo: (info) => set({ pinnedInfo: info }),
}));

// Restore a grounded color's pre-paint identity while removing every field
// derived from its old paint match. Mixed colors keep their mix link so a
// parent edit can rederive them before they are grounded again.
function restorePaintMetadata(color: CustomColor): CustomColor {
  const hasPaintMetadata =
    color.paintMatch !== undefined ||
    color.paintMatchDeltaE !== undefined ||
    color.paintSourceHex !== undefined ||
    color.paintSourceName !== undefined ||
    color.paintBackup !== undefined ||
    color.paintBackupMatch !== undefined ||
    color.paintBackupDeltaE !== undefined ||
    color.paintLowesWarning !== undefined ||
    color.paintMixRecipe !== undefined;
  if (!hasPaintMetadata) return color;

  const {
    name: _paintName,
    paintMatch: _droppedMatch,
    paintMatchDeltaE: _droppedMatchDeltaE,
    paintMixRecipe: _droppedRecipe,
    paintSourceHex: _droppedSourceHex,
    paintSourceName,
    paintBackup: _droppedBackup,
    paintBackupMatch: _droppedBackupMatch,
    paintBackupDeltaE: _droppedBackupDeltaE,
    paintLowesWarning: _droppedLowesWarning,
    ...rest
  } = color;
  void _paintName;
  void _droppedMatch;
  void _droppedMatchDeltaE;
  void _droppedRecipe;
  void _droppedSourceHex;
  void _droppedBackup;
  void _droppedBackupMatch;
  void _droppedBackupDeltaE;
  void _droppedLowesWarning;
  return {
    ...rest,
    ...(paintSourceName !== undefined ? { name: paintSourceName } : {}),
  };
}

// A manual hex edit also makes the color primary, so sever its mix link and
// hand-mix prediction after restoring the pre-paint identity.
function detachColorMetadata(color: CustomColor): CustomColor {
  const {
    mix: _droppedMix,
    handMix: _droppedHandMix,
    ...rest
  } = restorePaintMetadata(color);
  void _droppedMix;
  void _droppedHandMix;
  return rest;
}

// Helper function to create a ColorMap from CustomColor array
// Recompute every mixed color from its two primary parents' *current*
// hexes. Run after any edit that can change a parent so blends stay in
// sync. Repeated passes resolve chains (a mix whose parent is itself a
// mix); it always terminates since each pass can only fix-point. If a
// parent was deleted, that mix is left untouched (nothing to blend from).
const reblendMixedColors = (colors: CustomColor[]): CustomColor[] => {
  const byId = new Map(colors.map((c) => [c.id, c]));
  let next = colors;
  for (let pass = 0; pass < colors.length; pass++) {
    let changed = false;
    next = next.map((c) => {
      if (!c.mix) return c;
      const from = byId.get(c.mix.fromId);
      const to = byId.get(c.mix.toId);
      if (!from || !to) return c;
      const hex = blendHexColors(from.hex, to.hex, c.mix.t);
      const handMix = simulatePaintLikeMix(from.hex, to.hex, c.mix.t, hex);
      const handMixChanged =
        !c.handMix ||
        c.handMix.targetHex !== handMix.targetHex ||
        c.handMix.predictedHex !== handMix.predictedHex ||
        c.handMix.deltaE !== handMix.deltaE ||
        c.handMix.decision !== handMix.decision ||
        c.handMix.confidence !== handMix.confidence ||
        c.handMix.label !== handMix.label ||
        c.handMix.recipe !== handMix.recipe;
      if (hex === c.hex && !handMixChanged) return c;
      changed = true;
      const updated = { ...restorePaintMetadata(c), hex, handMix };
      byId.set(c.id, updated);
      return updated;
    });
    if (!changed) break;
  }
  return next;
};

const refreshHandMixMetadata = (colors: CustomColor[]): CustomColor[] => {
  const byId = new Map(colors.map((c) => [c.id, c]));
  return colors.map((c) => {
    if (!c.mix) return c;
    const from = byId.get(c.mix.fromId);
    const to = byId.get(c.mix.toId);
    if (!from || !to) return c;
    return {
      ...c,
      handMix: simulatePaintLikeMix(from.hex, to.hex, c.mix.t, c.hex),
    };
  });
};

const createColorMap = (colors: CustomColor[]): ColorMap => {
  return Object.fromEntries(
    colors.map((color, i) => [
      i.toString(),
      { hex: color.hex, name: `Color ${i + 1}` },
    ]),
  );
};

const normalizeSavedPaletteToCustomColors = (
  palette: SavedPalette,
): CustomColor[] => {
  // Fresh ids so a loaded palette can't collide with one already in the
  // editor — but remap mix parent references through the same map so
  // mixed colors stay linked to their (renamed) primaries.
  const idMap = new Map<string, string>();
  for (const c of palette.colors) {
    const old = (c as CustomColor).id;
    if (old) idMap.set(old, nanoid());
  }
  const normalized = palette.colors.map((c) => {
    const src = c as CustomColor;
    const mix =
      src.mix && idMap.has(src.mix.fromId) && idMap.has(src.mix.toId)
        ? {
            fromId: idMap.get(src.mix.fromId)!,
            toId: idMap.get(src.mix.toId)!,
            t: src.mix.t,
          }
        : undefined;
    return {
      id: (src.id && idMap.get(src.id)) || nanoid(),
      hex: c.hex,
      name: c.name ?? "",
      extraPercent:
        typeof src.extraPercent === "number" && !Number.isNaN(src.extraPercent)
          ? src.extraPercent
          : 0,
      ...(mix ? { mix } : {}),
    };
  });
  return refreshHandMixMetadata(normalized);
};

const buildShareableStateForPalette = (
  base: ShareableState,
  palette: SavedPalette,
  overrides?: Partial<ShareableState>,
): ShareableState => {
  const next: ShareableState = { ...base, ...(overrides ?? {}) };
  if (!overrides?.customPalette) {
    next.customPalette = normalizeSavedPaletteToCustomColors(palette);
  }
  if (!overrides || !("patternOverride" in overrides)) {
    next.patternOverride = { ...(palette.patternOverride ?? {}) };
  }
  if (!overrides || !("patternDirectionOverride" in overrides)) {
    next.patternDirectionOverride = {
      ...(palette.patternDirectionOverride ?? {}),
    };
  }
  if (!overrides || !("patternHiddenOverride" in overrides)) {
    next.patternHiddenOverride = {
      ...(palette.patternHiddenOverride ?? {}),
    };
  }
  return next;
};

// Define the shareable state interface - only include what's needed for sharing
export interface ShareableState {
  dimensions: Dimensions;
  selectedDesign: ItemDesigns;
  shippingSpeed: ShippingSpeed;
  colorPattern: ColorPattern;
  orientation: Orientation;
  isReversed: boolean;
  customPalette: CustomColor[];
  isRotated: boolean;
  style: StyleType;
  useMini: boolean;
  activeCustomMode: CustomMode;
  scatterEase?: number;
  scatterWidth?: number;
  scatterAmount?: number;
  paletteBlend?: number;
  drawnPatternGrid?: PatternCell[][] | null;
  drawnPatternGridSize?: { width: number; height: number } | null;
  patternOverride?: PatternColorOverrides;
  patternDirectionOverride?: PatternDirectionOverrides;
  patternHiddenOverride?: PatternHiddenOverrides;
  panelCount?: number;
  panelSpacingInches?: number;
  panelRemainderMode?: PanelRemainderMode;
  squareGapInches?: number;
  backboardColor?: string | null;
  wallColor?: string;
  showWoodGrain?: boolean;
  metallic?: boolean;
}

const resolveStoredPanelSettings = (
  settings:
    | {
        showSplitPanel?: boolean;
        panelCount?: number;
        panelSpacingInches?: number;
        panelRemainderMode?: PanelRemainderMode;
        squareGapInches?: number;
        backboardColor?: string | null;
      }
    | null
    | undefined,
) => {
  const isLegacySplit =
    settings?.showSplitPanel === true && settings.panelCount == null;
  const panelCount = normalizePanelCount(
    settings?.panelCount ??
      (isLegacySplit
        ? PANEL_LAYOUT_CONFIG.defaultCount
        : PANEL_LAYOUT_CONFIG.singleCount),
  );
  const panelSpacingInches = normalizePanelSpacingInches(
    settings?.panelSpacingInches ??
      (isLegacySplit
        ? PANEL_LAYOUT_CONFIG.legacySpacingInches
        : PANEL_LAYOUT_CONFIG.defaultSpacingInches),
  );

  return {
    showSplitPanel: panelCount > PANEL_LAYOUT_CONFIG.singleCount,
    panelCount,
    panelSpacingInches,
    panelRemainderMode: normalizePanelRemainderMode(
      settings?.panelRemainderMode,
    ),
    squareGapInches: normalizeSquareGapInches(
      settings?.squareGapInches ?? SQUARE_GAP_CONFIG.defaultInches,
    ),
    backboardColor: normalizeBackboardColor(settings?.backboardColor),
  };
};

const resolveSharedArtworkSettings = (state: ShareableState) => {
  const defaults = createDefaultViewSettings();
  const panelCount = normalizePanelCount(
    state.panelCount ?? PANEL_LAYOUT_CONFIG.singleCount,
  );
  return {
    // Old links must never inherit the recipient's last material selection.
    showWoodGrain: typeof state.showWoodGrain === "boolean"
      ? state.showWoodGrain
      : defaults.showWoodGrain,
    metallic: typeof state.metallic === "boolean" ? state.metallic : defaults.metallic,
    showSplitPanel: panelCount > PANEL_LAYOUT_CONFIG.singleCount,
    panelCount,
    panelSpacingInches: normalizePanelSpacingInches(
      state.panelSpacingInches ?? PANEL_LAYOUT_CONFIG.defaultSpacingInches,
    ),
    panelRemainderMode: normalizePanelRemainderMode(
      state.panelRemainderMode,
    ),
    squareGapInches: normalizeSquareGapInches(
      state.squareGapInches ?? SQUARE_GAP_CONFIG.defaultInches,
    ),
    backboardColor: normalizeBackboardColor(state.backboardColor),
  };
};

function cloneSharedPatternGrid(
  grid: PatternCell[][] | null | undefined,
  size: { width: number; height: number } | null | undefined,
): {
  drawnPatternGrid: PatternCell[][] | null;
  drawnPatternGridSize: { width: number; height: number } | null;
} {
  if (!grid || !size) {
    return { drawnPatternGrid: null, drawnPatternGridSize: null };
  }

  return {
    drawnPatternGrid: grid.map((row) => row.map((cell) => ({ ...cell }))),
    drawnPatternGridSize: { ...size },
  };
}

const createViewerPaletteVersion = (
  state: CustomState,
  id: string,
  label: string,
): ViewerPaletteVersion => ({
  id,
  label,
  createdAt: new Date().toISOString(),
  colors:
    state.selectedDesign === ItemDesigns.Custom
      ? cloneCustomColors(state.customPalette)
      : Object.entries(DESIGN_COLORS[state.selectedDesign] ?? {}).map(
          ([colorKey, color]) => ({
            id: `${OFFICIAL_VIEWER_COLOR_ID_PREFIX}-${state.selectedDesign}-${colorKey}`,
            hex: color.hex,
            name: color.name,
          }),
        ),
  colorPattern: state.colorPattern,
  paletteBlend: state.paletteBlend,
  orientation: state.orientation,
  isReversed: state.isReversed,
  isRotated: state.isRotated,
  scatterEase: state.scatterEase,
  scatterWidth: state.scatterWidth,
  scatterAmount: state.scatterAmount,
  activeCustomMode: state.activeCustomMode,
  ...cloneSharedPatternGrid(state.drawnPatternGrid, state.drawnPatternGridSize),
  patternOverride: { ...state.patternOverride },
  patternDirectionOverride: { ...state.patternDirectionOverride },
  patternHiddenOverride: { ...state.patternHiddenOverride },
  backboardColor: state.viewSettings.backboardColor,
});

export type DraftSetItem = {
  id: string;
  label: string;
  designData: ShareableState;
  createdAt: number;
};

// Define what we want to persist in the database
interface PersistentState extends ShareableState {
  savedPalettes: SavedPalette[];
  viewerVersions?: ViewerPaletteVersion[];
  officialViewerVersions?: CustomState["officialViewerVersions"];
  paletteFolders: Folder[];
  // The open editor's piece size, so an in-progress (unsaved) estimate
  // survives a refresh the same way the in-progress palette does.
  pieceSize?: PieceSize;
  useMini: boolean;
  viewSettings: {
    showRuler: boolean;
    showWoodGrain: boolean;
    showColorInfo: boolean;
    showHanger: boolean;
    showSplitPanel: boolean;
    panelCount: number;
    panelSpacingInches: number;
    panelRemainderMode: PanelRemainderMode;
    squareGapInches: number;
    showFPS: boolean;
    showUIControls: boolean;
    showRoom: boolean;
    wallColor: string;
    backboardColor: string | null;
    woodStyle: string;
    metallic: boolean;
  };
  dataSyncVersion?: number;
  draftSet?: DraftSetItem[];
  // Persisted so a refresh keeps an in-progress palette connected to
  // the saved palette it was opened from (Save Version, not Save New).
  editingPaletteId?: string | null;
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🌿 VERSION LABEL / BRANCH HELPERS                                     ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// Increment the trailing number of a version label, preserving its
// branch prefix: "v3" → "v4", "v2.1" → "v2.2". Custom-renamed labels
// with no trailing number fall back to a ".1" suffix.
const bumpVersionLabel = (label: string): string => {
  const m = label.match(/^(.*?)(\d+)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : `${label}.1`;
};

// Make a label unique within a design by bumping it until it's free.
const freeVersionLabel = (base: string, taken: Set<string>): string => {
  let candidate = base;
  while (taken.has(candidate)) candidate = bumpVersionLabel(candidate);
  return candidate;
};

// The version a palette's current colors reflect (the active branch
// tip). Falls back to the last version for pre-branching saved data.
const resolveCurrentVersion = (p: SavedPalette): PaletteVersion | undefined => {
  const versions = p.versions ?? [];
  if (versions.length === 0) return undefined;
  return (
    versions.find((v) => v.id === p.currentVersionId) ??
    versions[versions.length - 1]
  );
};

// Backfill version history for palettes saved before versioning existed.
// Purely additive: an existing palette's current colors become its
// "v1". Never mutates or drops a palette that already has history,
// so old saved designs always remain accessible.
const ensurePaletteVersions = (palettes: SavedPalette[] = []): SavedPalette[] =>
  palettes.map((p) => {
    if (p.versions && p.versions.length > 0) {
      // Existing history but no recorded tip (pre-branching data):
      // point the current version at the newest entry.
      if (!p.currentVersionId) {
        return {
          ...p,
          currentVersionId: p.versions[p.versions.length - 1].id,
        };
      }
      // Older clients allowed deletion of the active version. The palette
      // still holds its colors and estimate. Keep them accessible as a
      // distinct snapshot rather than relabeling an unrelated branch.
      if (!p.versions.some((v) => v.id === p.currentVersionId)) {
        const recovered: PaletteVersion = {
          id: nanoid(),
          label: freeVersionLabel("Recovered v1", new Set(p.versions.map((v) => v.label ?? ""))),
          colors: cloneCustomColors(p.colors),
          pieceSize: p.pieceSize,
          createdAt: p.updatedAt || p.createdAt || new Date().toISOString(),
        };
        return { ...p, versions: [...p.versions, recovered], currentVersionId: recovered.id };
      }
      return p;
    }
    const colors = (p.colors || []).map((c) => ({
      ...c,
      id: c.id || nanoid(),
    }));
    const versionId = nanoid();
    return {
      ...p,
      colors,
      currentVersionId: versionId,
      versions: [
        {
          id: versionId,
          colors,
          pieceSize: p.pieceSize,
          createdAt: p.createdAt || new Date().toISOString(),
          label: "v1",
        },
      ],
    };
  });

const syncPatternOverridesToActivePalette = (
  savedPalettes: SavedPalette[],
  editingPaletteId: string | null,
  patternOverride: PatternColorOverrides,
  patternDirectionOverride: PatternDirectionOverrides,
  patternHiddenOverride: PatternHiddenOverrides,
): SavedPalette[] => {
  if (!editingPaletteId) return savedPalettes;

  const updatedAt = new Date().toISOString();
  let didUpdate = false;
  const nextPalettes = savedPalettes.map((palette) => {
    if (palette.id !== editingPaletteId) return palette;
    didUpdate = true;
    return {
      ...palette,
      patternOverride: { ...patternOverride },
      patternDirectionOverride: { ...patternDirectionOverride },
      patternHiddenOverride: { ...patternHiddenOverride },
      updatedAt,
    };
  });
  return didUpdate ? nextPalettes : savedPalettes;
};

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ ↩️ PATTERN EDIT HISTORY                                              ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const PATTERN_EDIT_HISTORY_LIMIT = 50;
const EMPTY_PATTERN_CHANGE_COUNT = 0;
const SINGULAR_PATTERN_SQUARE_COUNT = 1;
export const AI_PATTERN_HISTORY_LABEL = "AI design change";

const cloneCustomColors = (colors: readonly CustomColor[]): CustomColor[] =>
  colors.map((color) => ({ ...color }));

const cloneColorMap = (colors: ColorMap | null): ColorMap | null =>
  colors
    ? Object.fromEntries(
        Object.entries(colors).map(([key, color]) => [key, { ...color }]),
      )
    : null;

const createPatternEditorDesignSnapshot = (
  state: CustomState,
): PatternEditorDesignSnapshot => {
  const drawnPattern = cloneSharedPatternGrid(
    state.drawnPatternGrid,
    state.drawnPatternGridSize,
  );
  return {
    dimensions: { ...state.dimensions },
    useMini: state.useMini,
    selectedDesign: state.selectedDesign,
    customPalette: cloneCustomColors(state.customPalette),
    currentColors: cloneColorMap(state.currentColors),
    selectedColors: [...state.selectedColors],
    editingPaletteId: state.editingPaletteId,
    activeCustomMode: state.activeCustomMode,
    colorPattern: state.colorPattern,
    paletteBlend: state.paletteBlend,
    orientation: state.orientation,
    isReversed: state.isReversed,
    isRotated: state.isRotated,
    ...drawnPattern,
    patternEditingMode: { ...state.patternEditingMode },
    paletteHistory: state.paletteHistory.map(cloneCustomColors),
    paletteHistoryIndex: state.paletteHistoryIndex,
    backboardColor: state.viewSettings.backboardColor,
  };
};

const clonePatternEditorDesignSnapshot = (
  snapshot: PatternEditorDesignSnapshot,
): PatternEditorDesignSnapshot => {
  const drawnPattern = cloneSharedPatternGrid(
    snapshot.drawnPatternGrid,
    snapshot.drawnPatternGridSize,
  );
  return {
    ...snapshot,
    dimensions: { ...snapshot.dimensions },
    customPalette: cloneCustomColors(snapshot.customPalette),
    currentColors: cloneColorMap(snapshot.currentColors),
    selectedColors: [...snapshot.selectedColors],
    ...drawnPattern,
    patternEditingMode: { ...snapshot.patternEditingMode },
    paletteHistory: snapshot.paletteHistory.map(cloneCustomColors),
  };
};

const omitSnapshotBackboardColor = (
  snapshot: PatternEditorDesignSnapshot,
): Omit<PatternEditorDesignSnapshot, "backboardColor"> => {
  const { backboardColor: _backboardColor, ...designState } = snapshot;
  return designState;
};

const normalizePatternColorHex = (hex: string): string =>
  hex.trim().toUpperCase();

const shiftPatternCoordinateRecord = <Value>(
  record: Record<string, Value>,
  offsetX: number,
  offsetY: number,
): Record<string, Value> =>
  Object.fromEntries(
    Object.entries(record).map(([key, value]) => {
      const [x, y] = key.split("-").map(Number);
      if (!Number.isInteger(x) || !Number.isInteger(y)) return [key, value];
      return [`${x + offsetX}-${y + offsetY}`, value];
    }),
  );

const getPatternRecordGridSize = (
  ...records: ReadonlyArray<Record<string, unknown>>
): Dimensions | null => {
  let maximumX = -ARRAY_INDEX_OFFSET;
  let maximumY = -ARRAY_INDEX_OFFSET;
  records.forEach((record) => {
    Object.keys(record).forEach((key) => {
      const [x, y] = key.split("-").map(Number);
      if (!Number.isInteger(x) || !Number.isInteger(y)) return;
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    });
  });
  return maximumX >= ARRAY_START_INDEX && maximumY >= ARRAY_START_INDEX
    ? {
        width: maximumX + ARRAY_INDEX_OFFSET,
        height: maximumY + ARRAY_INDEX_OFFSET,
      }
    : null;
};

const getOfficialPatternPalette = (design: ItemDesigns): CustomColor[] =>
  Object.entries(DESIGN_COLORS[design] ?? {}).map(([key, color]) => ({
    id: `${OFFICIAL_VIEWER_COLOR_ID_PREFIX}-${design}-${key}`,
    hex: color.hex,
    name: color.name,
  }));

// An official preview keeps the editor draft in memory, but a share or a
// draft set should only contain the colors visible in the selected design.
const visiblePalette = (state: CustomState) =>
  state.selectedDesign === ItemDesigns.Custom
    ? state.customPalette
    : getOfficialPatternPalette(state.selectedDesign);

const materializeGeneratedPatternGrid = (
  width: number,
  height: number,
  palette: readonly CustomColor[],
  renderedColorIndexes: RenderedPatternColorIndexes,
  colorOverrides: PatternColorOverrides,
): PatternCell[][] =>
  Array.from({ length: height }, (_, storedRowIndex) => {
    const visualY = height - storedRowIndex - ARRAY_INDEX_OFFSET;
    return Array.from({ length: width }, (_, x) => {
      const key = `${x}-${visualY}`;
      const colorIndex =
        renderedColorIndexes[key] ?? colorOverrides[key] ?? ARRAY_START_INDEX;
      const color = palette[colorIndex] ?? palette[ARRAY_START_INDEX];
      return {
        color: color?.hex ?? ARTWORK_EXTENSION_CONFIG.whiteHex,
        colorName: color?.name ?? ARTWORK_EXTENSION_CONFIG.whiteName,
      };
    });
  });

const addMissingDrawnPatternColors = (
  palette: readonly CustomColor[],
  grid: readonly PatternCell[][],
): CustomColor[] => {
  const nextPalette = cloneCustomColors(palette);
  const knownHexes = new Set(
    nextPalette.map((color) => normalizePatternColorHex(color.hex)),
  );
  grid.forEach((row) => {
    row.forEach((cell) => {
      if (!cell.color) return;
      const normalizedHex = normalizePatternColorHex(cell.color);
      if (knownHexes.has(normalizedHex)) return;
      knownHexes.add(normalizedHex);
      nextPalette.push({
        id: nanoid(),
        hex: normalizedHex,
        name: cell.colorName ?? "",
      });
    });
  });
  return nextPalette;
};

const getDrawnPatternPalette = (
  grid: PatternCell[][],
  fallbackPalette: readonly CustomColor[],
): CustomColor[] => {
  const fallbackByHex = new Map(
    fallbackPalette.map((color) => [
      normalizePatternColorHex(color.hex),
      color,
    ]),
  );
  const colorsByHex = new Map<string, CustomColor>();

  grid.forEach((row) => {
    row.forEach((cell) => {
      if (!cell.color) return;
      const normalizedHex = normalizePatternColorHex(cell.color);
      if (colorsByHex.has(normalizedHex)) return;
      const fallback = fallbackByHex.get(normalizedHex);
      colorsByHex.set(
        normalizedHex,
        fallback
          ? { ...fallback }
          : {
              id: nanoid(),
              hex: normalizedHex,
              name: cell.colorName ?? "",
            },
      );
    });
  });

  return Array.from(colorsByHex.values());
};

const formatPatternSquareCount = (count: number): string =>
  `${count} square${count === SINGULAR_PATTERN_SQUARE_COUNT ? "" : "s"}`;

const createPatternEditHistoryEntry = (
  state: Pick<
    CustomState,
    "patternOverride" | "patternDirectionOverride" | "patternHiddenOverride"
  >,
  label: string,
): PatternEditHistoryEntry => ({
  id: nanoid(),
  label,
  createdAt: Date.now(),
  patternOverride: { ...state.patternOverride },
  patternDirectionOverride: { ...state.patternDirectionOverride },
  patternHiddenOverride: { ...state.patternHiddenOverride },
});

const appendPatternHistoryEntry = (
  entries: readonly PatternEditHistoryEntry[],
  entry: PatternEditHistoryEntry,
): PatternEditHistoryEntry[] =>
  [...entries, entry].slice(-PATTERN_EDIT_HISTORY_LIMIT);

const buildArtworkExtensionState = (
  state: CustomState,
  edge: ArtworkExtensionEdge,
  requestedCount: number,
): Partial<CustomState> => {
  const hasDrawnPattern = Boolean(
    state.drawnPatternGrid && state.drawnPatternGridSize,
  );
  if (
    !hasDrawnPattern &&
    !Object.keys(state.renderedPatternColorIndexes).length
  ) {
    return state;
  }

  const finiteCount = Number.isFinite(requestedCount)
    ? requestedCount
    : ARTWORK_EXTENSION_CONFIG.default;
  const normalizedCount = Math.min(
    ARTWORK_EXTENSION_CONFIG.max,
    Math.max(ARTWORK_EXTENSION_CONFIG.min, Math.round(finiteCount)),
  );
  const createWhiteCell = (): PatternCell => ({
    color: ARTWORK_EXTENSION_CONFIG.whiteHex,
    colorName: ARTWORK_EXTENSION_CONFIG.whiteName,
  });
  const renderedGridSize = getPatternRecordGridSize(
    state.renderedPatternDirections,
    state.renderedPatternColorIndexes,
  );
  const sourceSize = hasDrawnPattern
    ? state.drawnPatternGridSize!
    : (renderedGridSize ?? state.dimensions);
  const sourcePalette = hasDrawnPattern
    ? addMissingDrawnPatternColors(
        state.customPalette,
        state.drawnPatternGrid!,
      )
    : state.selectedDesign === ItemDesigns.Custom
      ? cloneCustomColors(state.customPalette)
      : getOfficialPatternPalette(state.selectedDesign);
  const sourceGrid = hasDrawnPattern
    ? state.drawnPatternGrid!.map((row) =>
        row.map((cell) => ({ ...cell })),
      )
    : materializeGeneratedPatternGrid(
        sourceSize.width,
        sourceSize.height,
        sourcePalette,
        state.renderedPatternColorIndexes,
        state.patternOverride,
      );
  const createWhiteRow = () =>
    Array.from({ length: sourceSize.width }, createWhiteCell);
  const whiteRows = () =>
    Array.from({ length: normalizedCount }, createWhiteRow);
  const drawnPatternGrid: PatternCell[][] =
    edge === "left"
      ? sourceGrid.map((row) => [
          ...Array.from({ length: normalizedCount }, createWhiteCell),
          ...row,
        ])
      : edge === "right"
        ? sourceGrid.map((row) => [
            ...row,
            ...Array.from({ length: normalizedCount }, createWhiteCell),
          ])
        : edge === "top"
          ? [...whiteRows(), ...sourceGrid]
          : [...sourceGrid, ...whiteRows()];
  const addsColumns = edge === "left" || edge === "right";
  const patternOffsetX = edge === "left" ? normalizedCount : 0;
  const patternOffsetY = edge === "bottom" ? normalizedCount : 0;
  const dimensions: Dimensions = {
    width: sourceSize.width + (addsColumns ? normalizedCount : 0),
    height: sourceSize.height + (addsColumns ? 0 : normalizedCount),
  };
  const hasWhite = sourcePalette.some(
    (color) =>
      normalizePatternColorHex(color.hex) ===
      ARTWORK_EXTENSION_CONFIG.whiteHex,
  );
  const customPalette: CustomColor[] = hasWhite
    ? sourcePalette
    : [
        ...sourcePalette,
        {
          id: nanoid(),
          hex: ARTWORK_EXTENSION_CONFIG.whiteHex,
          name: ARTWORK_EXTENSION_CONFIG.whiteName,
        },
      ];
  const extensionUnit = addsColumns ? "column" : "row";
  const historyEntry: PatternEditHistoryEntry = {
    ...createPatternEditHistoryEntry(
      state,
      `Added ${normalizedCount} white ${extensionUnit}${
        normalizedCount === SINGULAR_PATTERN_SQUARE_COUNT ? "" : "s"
      } to ${edge}`,
    ),
    designSnapshot: createPatternEditorDesignSnapshot(state),
  };

  return {
    drawnPatternGrid,
    drawnPatternGridSize: dimensions,
    dimensions,
    pricing: calculatePrice(dimensions, state.shippingSpeed),
    customPalette,
    selectedDesign: ItemDesigns.Custom,
    editingPaletteId:
      state.selectedDesign === ItemDesigns.Custom
        ? state.editingPaletteId
        : null,
    selectedColors:
      state.selectedDesign === ItemDesigns.Custom ? state.selectedColors : [],
    activeCustomMode: "pattern",
    currentColors: null,
    patternOverride: shiftPatternCoordinateRecord(
      state.patternOverride,
      patternOffsetX,
      patternOffsetY,
    ),
    patternDirectionOverride: shiftPatternCoordinateRecord(
      Object.keys(state.renderedPatternDirections).length
        ? state.renderedPatternDirections
        : state.patternDirectionOverride,
      patternOffsetX,
      patternOffsetY,
    ),
    patternHiddenOverride: shiftPatternCoordinateRecord(
      state.patternHiddenOverride,
      patternOffsetX,
      patternOffsetY,
    ),
    patternUndoStack: appendPatternHistoryEntry(
      state.patternUndoStack,
      historyEntry,
    ),
    patternRedoStack: [],
    renderedPatternColorIndexes: {},
    renderedPatternDirections: {},
  };
};

const getDefaultPatternEditLabel = (
  edit: PatternEditingMode,
  changedSquareCount: number,
): string => {
  const squareCount = formatPatternSquareCount(changedSquareCount);
  if (edit.tool === "color") return `Painted ${squareCount}`;
  if (edit.tool === "direction") {
    return `Changed ${squareCount} to ${edit.selectedDirection}`;
  }
  if (edit.tool === "hide") return `Hid ${squareCount}`;
  if (edit.tool === "eraser") return `Reset ${squareCount}`;
  return "Edited pattern";
};

const countPatternColorOverrideChanges = (
  current: PatternColorOverrides,
  next: PatternColorOverrides,
): number => {
  const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
  return Array.from(keys).reduce(
    (count, key) =>
      count +
      (current[key] === next[key]
        ? EMPTY_PATTERN_CHANGE_COUNT
        : SINGULAR_PATTERN_SQUARE_COUNT),
    EMPTY_PATTERN_CHANGE_COUNT,
  );
};

const remapPatternColorOverrides = (
  overrides: PatternColorOverrides,
  currentPalette: readonly CustomColor[],
  nextPalette: readonly CustomColor[],
): PatternColorOverrides => {
  const nextIndexByColorId = new Map(
    nextPalette.map((color, index) => [color.id, index]),
  );
  const remappedOverrides: PatternColorOverrides = {};

  Object.entries(overrides).forEach(([key, currentColorIndex]) => {
    const currentColor = currentPalette[currentColorIndex];
    if (!currentColor) return;
    const nextColorIndex = nextIndexByColorId.get(currentColor.id);
    if (nextColorIndex === undefined) return;
    remappedOverrides[key] = nextColorIndex;
  });

  return remappedOverrides;
};

const remapPatternHistoryEntries = (
  entries: readonly PatternEditHistoryEntry[],
  currentPalette: readonly CustomColor[],
  nextPalette: readonly CustomColor[],
): PatternEditHistoryEntry[] =>
  entries.map((entry) => ({
    ...entry,
    patternOverride: remapPatternColorOverrides(
      entry.patternOverride,
      currentPalette,
      nextPalette,
    ),
  }));

const getPatternPaletteRemap = (
  state: Pick<
    CustomState,
    | "customPalette"
    | "patternOverride"
    | "patternDirectionOverride"
    | "patternHiddenOverride"
    | "patternUndoStack"
    | "patternRedoStack"
    | "savedPalettes"
    | "editingPaletteId"
  >,
  nextPalette: readonly CustomColor[],
) => {
  const patternOverride = remapPatternColorOverrides(
    state.patternOverride,
    state.customPalette,
    nextPalette,
  );

  return {
    patternOverride,
    patternUndoStack: remapPatternHistoryEntries(
      state.patternUndoStack,
      state.customPalette,
      nextPalette,
    ),
    patternRedoStack: remapPatternHistoryEntries(
      state.patternRedoStack,
      state.customPalette,
      nextPalette,
    ),
    savedPalettes: syncPatternOverridesToActivePalette(
      state.savedPalettes,
      state.editingPaletteId,
      patternOverride,
      state.patternDirectionOverride,
      state.patternHiddenOverride,
    ),
  };
};

// List of state properties that should trigger an auto-save when changed
const AUTO_SAVE_TRACKED_PROPERTIES: (keyof CustomState)[] = [
  "dimensions",
  "selectedDesign",
  "shippingSpeed",
  "colorPattern",
  "orientation",
  "isReversed",
  "customPalette",
  "pieceSize",
  "isRotated",
  "style",
  "savedPalettes",
  "viewerVersions",
  "officialViewerVersions",
  "editingPaletteId",
  "useMini",
  "paletteFolders",
  "viewSettings",
  "activeCustomMode",
  "draftSet",
  "scatterEase",
  "scatterWidth",
  "scatterAmount",
  "paletteBlend",
  "drawnPatternGrid",
  "drawnPatternGridSize",
  "patternOverride",
  "patternDirectionOverride",
  "patternHiddenOverride",
];

const isSharedVisit = () => typeof window !== "undefined" &&
  getDataSyncRouteScope(window.location?.pathname ?? null) === DATA_SYNC_ROUTE_SCOPE.shared;

// Keep persistence bookkeeping outside the snapshots shared with visitors.
// Capture the generation at the start of each write so editing while it
// is in flight never marks the later changes as already saved.
type WorkspaceSync = {
  key: string;
  controller: AbortController;
  ready: boolean;
  autoSave: boolean;
  revision: number;
  edits: number;
  saved: number;
  conflict: boolean;
  guestSource: string | null;
  pending: Promise<boolean>;
};
const GUEST_STORAGE_KEY = "everwood_guest_data";
let activeWorkspace: WorkspaceSync | undefined;
let suspendedWorkspace: WorkspaceSync | undefined;
let editorOwner: string | undefined;

function workspaceKey() {
  const auth = (window as any).__authContext;
  return auth?.user?.id ? "user:" + auth.user.id : auth?.isGuest ? "guest" : undefined;
}

function hasWorkspaceChange(state: CustomStore, previous: CustomStore): boolean {
  // Most viewer updates are transient. Avoid rebuilding a custom color map
  // and recalculating prices on every pointer or renderer update.
  if (!AUTO_SAVE_TRACKED_PROPERTIES.some((key) => state[key] !== previous[key])) return false;
  if (!state.officialPreviewDraft && !previous.officialPreviewDraft) return true;
  const next = editorState(state);
  const before = editorState(previous);
  return AUTO_SAVE_TRACKED_PROPERTIES.some((key) => next[key] !== before[key]);
}

function reportConflict(sync: WorkspaceSync): false {
  if (!sync.conflict && sync === activeWorkspace) {
    sync.conflict = true;
    toast.error("Another tab or device saved newer changes. Copy your edits before reloading.", {
      id: "workspace-save-conflict",
      duration: Infinity,
    });
  }
  return false;
}

function clearConflictNotice() {
  if (typeof requestAnimationFrame === "function") toast.dismiss("workspace-save-conflict");
}

function workspaceSnapshot(state: CustomStore): PersistentState & { dataSyncVersion: number } {
  const editor = editorState(state);
  return {
    dimensions: editor.dimensions,
    selectedDesign: editor.selectedDesign,
    shippingSpeed: editor.shippingSpeed,
    colorPattern: editor.colorPattern,
    orientation: editor.orientation,
    isReversed: editor.isReversed,
    customPalette: editor.customPalette,
    pieceSize: editor.pieceSize,
    isRotated: editor.isRotated,
    style: editor.style,
    savedPalettes: editor.savedPalettes,
    viewerVersions: editor.viewerVersions,
    officialViewerVersions: editor.officialViewerVersions,
    paletteFolders: editor.paletteFolders,
    useMini: editor.useMini,
    viewSettings: editor.viewSettings,
    activeCustomMode: editor.activeCustomMode,
    scatterEase: editor.scatterEase,
    scatterWidth: editor.scatterWidth,
    scatterAmount: editor.scatterAmount,
    paletteBlend: editor.paletteBlend,
    ...cloneSharedPatternGrid(
      editor.drawnPatternGrid,
      editor.drawnPatternGridSize,
    ),
    patternOverride: editor.patternOverride,
    patternDirectionOverride: editor.patternDirectionOverride,
    patternHiddenOverride: editor.patternHiddenOverride,
    draftSet: editor.draftSet,
    editingPaletteId: editor.editingPaletteId,
    dataSyncVersion: editor.dataSyncVersion + 1,
  };
}

// Read only known, persisted fields. A damaged snapshot must never enable
// autosave of an empty library or replace the store's action functions.
function restoreWorkspace(data: PersistentState, current: CustomStore) {
  const revision = data?.dataSyncVersion ?? 0;
  const validColors = (colors: CustomColor[]) => Array.isArray(colors) &&
    colors.every((color) => typeof color?.hex === "string");
  if (!(Number.isFinite(data?.dimensions?.width) && Number.isFinite(data.dimensions.height)) ||
      data.dimensions.width <= 0 || data.dimensions.height <= 0 ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      (data.customPalette !== undefined && !validColors(data.customPalette)) ||
      (data.savedPalettes !== undefined && (!Array.isArray(data.savedPalettes) ||
        data.savedPalettes.some((palette) => !palette || !validColors(palette.colors)))) ||
      (data.paletteFolders !== undefined && !Array.isArray(data.paletteFolders)) ||
      (data.draftSet !== undefined && !Array.isArray(data.draftSet)) ||
      (data.viewerVersions !== undefined && !Array.isArray(data.viewerVersions)) ||
      (data.officialViewerVersions !== undefined &&
        (!data.officialViewerVersions || typeof data.officialViewerVersions !== "object" ||
          Array.isArray(data.officialViewerVersions) ||
          Object.values(data.officialViewerVersions).some((versions) => !Array.isArray(versions))))) {
    throw new Error("Incomplete workspace");
  }

  const defaults = createDefaultViewerState();
  const settings = data.viewSettings;
  const selectedDesign = data.selectedDesign ?? ItemDesigns.Coastal;
  const savedPalettes = ensurePaletteVersions(data.savedPalettes ?? []);
  const customPalette = (data.customPalette ?? []).map((c) => ({ ...c, id: c.id || nanoid() }));
  const editingPaletteId = savedPalettes.some((p) => p.id === data.editingPaletteId)
    ? data.editingPaletteId ?? null : null;
  const shippingSpeed = data.shippingSpeed ?? "standard";
  const officialViewerVersions = { ...data.officialViewerVersions };
  if (selectedDesign !== ItemDesigns.Custom && data.viewerVersions?.length) {
    officialViewerVersions[selectedDesign] ??= data.viewerVersions;
  }
  return {
    ...defaults,
    dimensions: data.dimensions,
    selectedDesign,
    shippingSpeed,
    colorPattern: data.colorPattern ?? defaults.colorPattern,
    orientation: data.orientation ?? defaults.orientation,
    isReversed: data.isReversed ?? false,
    customPalette,
    pieceSize: { ...DEFAULT_PIECE_SIZE, ...data.pieceSize },
    isRotated: data.isRotated ?? false,
    style: data.style ?? defaults.style,
    activeCustomMode: data.activeCustomMode ?? defaults.activeCustomMode,
    scatterEase: data.scatterEase ?? DEFAULT_SCATTER_EASE,
    scatterWidth: data.scatterWidth ?? DEFAULT_SCATTER_WIDTH,
    scatterAmount: data.scatterAmount ?? DEFAULT_SCATTER_AMOUNT,
    paletteBlend: normalizePaletteBlendPercent(data.paletteBlend),
    ...cloneSharedPatternGrid(data.drawnPatternGrid, data.drawnPatternGridSize),
    patternOverride: { ...data.patternOverride },
    patternDirectionOverride: { ...data.patternDirectionOverride },
    patternHiddenOverride: { ...data.patternHiddenOverride },
    savedPalettes,
    editingPaletteId,
    officialPreviewDraft: null,
    officialViewerVersions,
    viewerVersions: officialViewerVersions[selectedDesign] ?? data.viewerVersions ?? [],
    draftSet: (data.draftSet ?? []).map((item) => ({
      ...item,
      designData: {
        ...item.designData,
        customPalette: (item.designData.customPalette ?? []).map((c) => ({ ...c, id: c.id || nanoid() })),
      },
    })),
    paletteFolders: data.paletteFolders ?? [],
    useMini: data.useMini ?? defaults.useMini,
    viewSettings: {
      ...defaults.viewSettings,
      ...settings,
      ...resolveStoredPanelSettings(settings),
      showRoom: resolveHydratedRoomView({
        persistedShowRoom: settings?.showRoom ?? defaults.viewSettings.showRoom,
        currentShowRoom: current.viewSettings.showRoom,
        hasUserSelectedRoomView: current.hasUserSelectedRoomView,
        viewportWidth: window.innerWidth,
        pathname: window.location.pathname,
      }),
    },
    currentColors: selectedDesign === ItemDesigns.Custom
      ? createColorMap(customPalette) : DESIGN_COLORS[selectedDesign],
    pricing: calculatePrice(data.dimensions, shippingSpeed),
    dataSyncVersion: revision,
    lastSaved: Date.now(),
  };
}

// Create the store with the subscribeWithSelector middleware
export const useCustomStore = create<CustomStore>()(
  subscribeWithSelector((set, get) => ({
    ...createDefaultViewerState(),
    selectedDesign: ItemDesigns.Coastal,
    shippingSpeed: "standard",
    pricing: {
      basePrice: 0,
      shipping: { base: 0, additionalHeight: 0, expedited: 0, total: 0 },
      tax: 0,
      total: 0,
      customFee: 0,
      debug: {
        dimensions: { height: 0, width: 0 },
        squares: { height: 0, width: 0, total: 0 },
      },
    },
    currentColors: null,
    customPalette: [],
    pieceSize: DEFAULT_PIECE_SIZE,
    selectedColors: [],
    savedPalettes: [],
    viewerVersions: [],
    officialViewerVersions: {},
    folders: [],
    paletteFolders: [],
    activeTab: "create",
    officialPreviewDraft: null,
    editingPaletteId: null,
    historyPaletteId: null,
    imageExtractor: {
      image: null,
      extractedFrom: null,
      dominantColors: [],
      pickedColors: [],
      selectedAutoColors: [],
    },
    hasUserSelectedRoomView: false,
    lastSaved: 0,
    autoSaveEnabled: true,
    dataSyncVersion: 0,
    paletteHistory: [],
    paletteHistoryIndex: -1,
    draftSet: [],
    // Older installations used an unscoped local key. Only a guest with
    // no modern workspace may adopt that data, never a signed-in account.
    init: () => {
      if (typeof window === "undefined" || isSharedVisit() || isSandboxMode() ||
          (window as any).__authContext?.user) return false;
      try {
        const legacy = localStorage.getItem("everwood-custom-design");
        if (legacy === null) return true;
        const data = JSON.parse(legacy);
        if (!data.paletteFolders?.length && data.folders) data.paletteFolders = data.folders;
        const restored = restoreWorkspace({ ...data, dataSyncVersion: 0 }, get());
        if (restored.selectedDesign === ItemDesigns.Custom && !restored.customPalette.length &&
            !restored.drawnPatternGrid) {
          restored.selectedDesign = ItemDesigns.Coastal;
          restored.currentColors = DESIGN_COLORS[ItemDesigns.Coastal];
        }
        set({
          ...restored,
          activeTab: restored.customPalette.length ? "create" :
            restored.savedPalettes.length ? "saved" : "official",
        });
        return true;
      } catch {
        return false;
      }
    },
    setDimensions: (dimensions) => {
      set((state) => ({
        dimensions,
        useMini: isMiniPresetDimensions(dimensions),
        pricing: calculatePrice(dimensions, state.shippingSpeed),
      }));
    },
    setUseMini: (value: boolean) => set({ useMini: value }),
    previewOfficialPalette: (design) => {
      const state = get();
      const hasDraft = state.customPalette.length ||
        (state.selectedDesign === ItemDesigns.Custom && state.drawnPatternGrid?.length);
      if (design !== ItemDesigns.Custom && hasDraft &&
          state.customPalette !== state.officialPreviewDraft?.customPalette) {
        set({ officialPreviewDraft: capturePreviewDraft(state) });
      }
      get().setSelectedDesign(design);
    },
    resumePaletteEditor: () => {
      const state = get();
      if (state.officialPreviewDraft) {
        set({ ...editorState(state), officialPreviewDraft: null });
      }
    },
    setSelectedDesign: (design: ItemDesigns) => {
      if (design === ItemDesigns.Custom && get().officialPreviewDraft) {
        get().resumePaletteEditor();
      }
      set((state) => {
        const isDifferentPalette = design !== state.selectedDesign;
        return {
          ...(isDifferentPalette ? createDefaultViewerState() : {}),
          selectedDesign: design,
          viewerVersions: isDifferentPalette
            ? state.officialViewerVersions[design] ?? [] : state.viewerVersions,
          editingPaletteId:
            design === ItemDesigns.Custom ? state.editingPaletteId : null,
          currentColors:
            design === ItemDesigns.Custom && state.customPalette.length > 0
              ? createColorMap(state.customPalette)
              : DESIGN_COLORS[design],
        };
      });
    },
    previousDesign: () => {
      const designKeys = Object.values(ItemDesigns);
      const currentDesign = get().selectedDesign;
      const currentIndex = designKeys.indexOf(currentDesign);
      const prevIndex =
        (currentIndex - 1 + designKeys.length) % designKeys.length;
      get().previewOfficialPalette(designKeys[prevIndex]);
    },
    nextDesign: () => {
      const designKeys = Object.values(ItemDesigns);
      const currentDesign = get().selectedDesign;
      const currentIndex = designKeys.indexOf(currentDesign);
      const nextIndex = (currentIndex + 1) % designKeys.length;
      get().previewOfficialPalette(designKeys[nextIndex]);
    },
    setShippingSpeed: (speed) =>
      set((state) => ({
        shippingSpeed: speed,
        pricing: calculatePrice(state.dimensions, speed),
      })),
    setColorPattern: (pattern) => set({ colorPattern: pattern }),
    setOrientation: (orientation) => set({ orientation }),
    setIsReversed: (value) => set({ isReversed: value }),
    updateCurrentColors: (design: ItemDesigns) => {
      set({ currentColors: DESIGN_COLORS[design] });
    },
    addCustomColor: (hex, name = "") =>
      set((state) => {
        const newPalette = [
          ...state.customPalette,
          { id: nanoid(), hex, name },
        ];

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          selectedDesign: ItemDesigns.Custom,
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    removeCustomColor: (index) =>
      set((state) => {
        if (index < 0 || index >= state.customPalette.length) return state;
        const removedColorId = state.customPalette[index].id;
        const newPalette = state.customPalette.filter((_, i) => i !== index);

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          selectedColors: state.selectedColors.filter(
            (id) => id !== removedColorId,
          ),
          currentColors:
            newPalette.length > 0
              ? createColorMap(newPalette)
              : DESIGN_COLORS[ItemDesigns.Custom],
          selectedDesign: ItemDesigns.Custom,
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    duplicateCustomColor: (index) =>
      set((state) => {
        // Bounds checking
        if (index < 0 || index >= state.customPalette.length) return state;

        const newPalette = [...state.customPalette];
        const newColor = { ...newPalette[index], id: nanoid() };
        newPalette.splice(index + 1, 0, newColor);

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          selectedDesign: ItemDesigns.Custom,
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    toggleColorSelection: (id) =>
      set((state) => {
        if (state.selectedColors.includes(id)) {
          return {
            selectedColors: state.selectedColors.filter((i) => i !== id),
          };
        } else if (state.selectedColors.length < 2) {
          return {
            selectedColors: [...state.selectedColors, id],
          };
        } else {
          console.log(
            "Already have 2 colors selected, replacing the first one",
          );
          return {
            selectedColors: [id, state.selectedColors[1]],
          };
        }
      }),
    clearSelectedColors: () =>
      set({
        selectedColors: [],
      }),
    addBlendedColors: (count) =>
      set((state) => {
        if (state.selectedColors.length !== 2) return state;

        const indices = state.selectedColors.map((id) =>
          state.customPalette.findIndex((color) => color.id === id),
        );

        const [startIndex, endIndex] = indices.sort((a, b) => a - b);

        const fromColor = state.customPalette[startIndex];
        const toColor = state.customPalette[endIndex];
        const color1 = fromColor.hex;
        const color2 = toColor.hex;

        const blendedColors: CustomColor[] = [];

        // Evenly spaced, symmetric steps between the two endpoints,
        // interpolated perceptually in OKLab. t = i/(count+1) keeps the
        // new colors strictly between color1 and color2 with equal gaps.
        // Each blend remembers its two parents + t so it stays in sync
        // when a parent's hex is later edited.
        for (let i = 1; i <= count; i++) {
          const t = i / (count + 1);
          const hex = blendHexColors(color1, color2, t);
          blendedColors.push({
            id: nanoid(),
            hex,
            mix: { fromId: fromColor.id, toId: toColor.id, t },
            handMix: simulatePaintLikeMix(color1, color2, t, hex),
          });
        }

        const newPalette = [...state.customPalette];
        newPalette.splice(startIndex + 1, 0, ...blendedColors);

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          selectedColors: [],
          currentColors: createColorMap(newPalette),
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    moveColorLeft: (index) =>
      set((state) => {
        if (index <= 0 || index >= state.customPalette.length) return state;

        const newPalette = [...state.customPalette];
        const temp = newPalette[index];
        newPalette[index] = newPalette[index - 1];
        newPalette[index - 1] = temp;

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    moveColorRight: (index) =>
      set((state) => {
        if (index < 0 || index >= state.customPalette.length - 1) return state;

        const newPalette = [...state.customPalette];
        const temp = newPalette[index];
        newPalette[index] = newPalette[index + 1];
        newPalette[index + 1] = temp;

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          ...getPatternPaletteRemap(state, newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    setScatterEase: (value) => set({ scatterEase: value }),
    setScatterWidth: (value) => set({ scatterWidth: value }),
    setScatterAmount: (value) => set({ scatterAmount: value }),
    setPaletteBlend: (value) =>
      set({ paletteBlend: normalizePaletteBlendPercent(value) }),
    reorderPalette: (newOrder) =>
      set((state) => {
        return {
          customPalette: newOrder,
          currentColors: createColorMap(newOrder),
          ...getPatternPaletteRemap(state, newOrder),
        };
      }),
    commitPaletteToHistory: () =>
      set((state) => {
        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push([...state.customPalette]);

        return {
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    setIsRotated: (value) => set({ isRotated: value }),
    rotateColorsQuarterTurn: () =>
      set((state) => getNextColorRotationState(state)),
    setStyle: (style) => set({ style }),
    setShowRuler: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showRuler: value },
      })),
    setShowWoodGrain: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showWoodGrain: value },
      })),
    setMetallic: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, metallic: value },
      })),
    setWoodStyle: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, woodStyle: value },
      })),
    setShowColorInfo: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showColorInfo: value },
      })),
    setShowHanger: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showHanger: value },
      })),
    setShowSplitPanel: (value) =>
      set((state) => ({
        viewSettings: {
          ...state.viewSettings,
          showSplitPanel: value,
          panelCount: value
            ? Math.max(
                PANEL_LAYOUT_CONFIG.defaultCount,
                normalizePanelCount(state.viewSettings.panelCount),
              )
            : PANEL_LAYOUT_CONFIG.singleCount,
        },
      })),
    setPanelCount: (value) =>
      set((state) => {
        const panelCount = normalizePanelCount(value);
        return {
          viewSettings: {
            ...state.viewSettings,
            showSplitPanel: panelCount > PANEL_LAYOUT_CONFIG.singleCount,
            panelCount,
          },
        };
      }),
    setPanelSpacingInches: (value) =>
      set((state) => ({
        viewSettings: {
          ...state.viewSettings,
          panelSpacingInches: normalizePanelSpacingInches(value),
        },
      })),
    setPanelRemainderMode: (value) =>
      set((state) => ({
        viewSettings: {
          ...state.viewSettings,
          panelRemainderMode: normalizePanelRemainderMode(value),
        },
      })),
    setSquareGapInches: (value) =>
      set((state) => ({
        viewSettings: {
          ...state.viewSettings,
          squareGapInches: normalizeSquareGapInches(value),
        },
      })),
    setShowFPS: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showFPS: value },
      })),
    setShowUIControls: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showUIControls: value },
      })),
    setInitialShowRoom: (value) =>
      set((state) =>
        state.hasUserSelectedRoomView || state.viewSettings.showRoom === value
          ? {}
          : {
              viewSettings: { ...state.viewSettings, showRoom: value },
            },
      ),
    setShowRoom: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, showRoom: value },
        hasUserSelectedRoomView: true,
      })),
    setWallColor: (value) =>
      set((state) => ({
        viewSettings: { ...state.viewSettings, wallColor: value },
      })),
    setBackboardColor: (value) =>
      set((state) => ({
        viewSettings: {
          ...state.viewSettings,
          backboardColor: normalizeBackboardColor(value),
        },
      })),
    savePalette: (name: string, folderId?: string) => {
      const { customPalette } = get();
      if (customPalette.length === 0) {
        return;
      }

      const now = new Date().toISOString();
      const colorsSnapshot = customPalette.map((c) => ({ ...c }));
      const pieceSizeSnapshot = { ...get().pieceSize };
      const patternOverrideSnapshot = { ...get().patternOverride };
      const patternDirectionOverrideSnapshot = {
        ...get().patternDirectionOverride,
      };
      const patternHiddenOverrideSnapshot = {
        ...get().patternHiddenOverride,
      };
      // A deleted or no-longer-synced palette cannot receive a version.
      // Keep its open colors recoverable as a fresh saved palette.
      const editingId = get().savedPalettes.find(
        (palette) => palette.id === get().editingPaletteId,
      )?.id;

      if (editingId) {
        // Saving an edited design appends a new version; the previous
        // versions are preserved so the full history is retained.
        set((state) => ({
          savedPalettes: state.savedPalettes.map((palette) => {
            if (palette.id !== editingId) return palette;
            const seededId = nanoid();
            const existingVersions =
              palette.versions && palette.versions.length > 0
                ? palette.versions
                : [
                    {
                      id: seededId,
                      colors: palette.colors,
                      pieceSize: palette.pieceSize,
                      createdAt: palette.createdAt,
                      label: "v1",
                    },
                  ];
            // The new version continues whatever branch is currently
            // active (the tip), incrementing its label: v3 → v4, or
            // v2.1 → v2.2 if the user is working on a restored branch.
            const tip =
              existingVersions.find((v) => v.id === palette.currentVersionId) ??
              existingVersions[existingVersions.length - 1];
            const takenLabels = new Set(
              existingVersions.map((v) => v.label ?? ""),
            );
            const newVersion: PaletteVersion = {
              id: nanoid(),
              colors: colorsSnapshot,
              pieceSize: pieceSizeSnapshot,
              createdAt: now,
              parentId: tip.id,
              label: freeVersionLabel(
                bumpVersionLabel(tip.label ?? "v1"),
                takenLabels,
              ),
            };
            return {
              ...palette,
              name,
              colors: colorsSnapshot,
              pieceSize: pieceSizeSnapshot,
              patternOverride: patternOverrideSnapshot,
              patternDirectionOverride: patternDirectionOverrideSnapshot,
              patternHiddenOverride: patternHiddenOverrideSnapshot,
              updatedAt: now,
              // Don't wipe an existing folder when saving without one.
              folderId: folderId ?? palette.folderId,
              // Preserve the previous estimate before replacing the palette's
              // top-level value, including for versions saved by older builds.
              versions: [
                ...existingVersions.map((version) => version.pieceSize ? version : {
                  ...version, pieceSize: palette.pieceSize ?? DEFAULT_PIECE_SIZE,
                }),
                newVersion,
              ],
              currentVersionId: newVersion.id,
            };
          }),
          // Keep the palette "open" so further edits keep stacking
          // versions onto the same design instead of forking a new one.
          editingPaletteId: editingId,
          lastSaved: Date.now(),
        }));
      } else {
        const firstVersionId = nanoid();
        const newPalette: SavedPalette = {
          id: Date.now().toString(),
          name,
          colors: colorsSnapshot,
          pieceSize: pieceSizeSnapshot,
          patternOverride: patternOverrideSnapshot,
          patternDirectionOverride: patternDirectionOverrideSnapshot,
          patternHiddenOverride: patternHiddenOverrideSnapshot,
          createdAt: now,
          folderId,
          currentVersionId: firstVersionId,
          versions: [
            {
              id: firstVersionId,
              colors: colorsSnapshot,
              pieceSize: pieceSizeSnapshot,
              createdAt: now,
              label: "v1",
            },
          ],
        };
        set((state) => ({
          savedPalettes: [...state.savedPalettes, newPalette],
          editingPaletteId: newPalette.id,
          lastSaved: Date.now(),
        }));
      }
    },
    updatePalette: (id, updates) =>
      set((state) => ({
        savedPalettes: state.savedPalettes.map((palette) =>
          palette.id === id
            ? {
                ...palette,
                ...updates,
                updatedAt: new Date().toISOString(),
              }
            : palette,
        ),
      })),
    deletePalette: (id) =>
      set((state) => ({
        editingPaletteId: state.editingPaletteId === id ? null : state.editingPaletteId,
        historyPaletteId: state.historyPaletteId === id ? null : state.historyPaletteId,
        savedPalettes: state.savedPalettes.filter(
          (palette) => palette.id !== id,
        ),
      })),
    applyPalette: (paletteId) => get().loadPaletteForEditing(paletteId),
    // Preview a specific version in the viewer without changing history.
    applyPaletteVersion: (paletteId, versionId) =>
      set((state) => {
        const palette = state.savedPalettes.find((p) => p.id === paletteId);
        const version = palette?.versions?.find((v) => v.id === versionId);
        if (!palette || !version) return state;
        const openedAt = new Date().toISOString();
        const colors = version.colors.map((color) => ({ ...color, id: color.id || nanoid() }));

        return {
          ...createDefaultViewerState(),
          officialPreviewDraft: null,
          customPalette: colors,
          selectedColors: [],
          pieceSize: { ...DEFAULT_PIECE_SIZE, ...(version.pieceSize ?? palette.pieceSize) },
          selectedDesign: ItemDesigns.Custom,
          currentColors: createColorMap(colors),
          savedPalettes: markPaletteOpened(
            state.savedPalettes,
            paletteId,
            openedAt,
          ),
          patternOverride: { ...(palette.patternOverride ?? {}) },
          patternDirectionOverride: {
            ...(palette.patternDirectionOverride ?? {}),
          },
          patternHiddenOverride: {
            ...(palette.patternHiddenOverride ?? {}),
          },
          patternUndoStack: [],
          patternRedoStack: [],
          editingPaletteId: paletteId,
          paletteHistory: [colors],
          paletteHistoryIndex: 0,
        };
      }),
    saveViewerVersion: (paletteId, paletteVersionId) => {
      const state = get();
      const palette = state.savedPalettes.find((p) => p.id === paletteId);
      const paletteVersion = palette?.versions?.find(
        (version) => version.id === paletteVersionId,
      );
      const viewerVersionId = nanoid();
      const viewerVersions =
        palette && paletteVersion
          ? (paletteVersion.viewerVersions ?? [])
          : state.viewerVersions;
      const label = `${VIEWER_VERSION_LABEL_PREFIX} ${
        viewerVersions.length + ARRAY_INDEX_OFFSET
      }`;
      const viewerVersion = createViewerPaletteVersion(
        state,
        viewerVersionId,
        label,
      );
      const updatedAt = new Date().toISOString();

      set((currentState) =>
        palette && paletteVersion
          ? {
              savedPalettes: currentState.savedPalettes.map((savedPalette) =>
                savedPalette.id === paletteId
                  ? {
                      ...savedPalette,
                      updatedAt,
                      versions: (savedPalette.versions ?? []).map((version) =>
                        version.id === paletteVersionId
                          ? {
                              ...version,
                              viewerVersions: [
                                ...(version.viewerVersions ?? []),
                                viewerVersion,
                              ],
                            }
                          : version,
                      ),
                    }
                  : savedPalette,
              ),
              lastSaved: Date.now(),
            }
          : {
              viewerVersions: [...currentState.viewerVersions, viewerVersion],
              ...(currentState.selectedDesign !== ItemDesigns.Custom && {
                officialViewerVersions: {
                  ...currentState.officialViewerVersions,
                  [currentState.selectedDesign]: [...currentState.viewerVersions, viewerVersion],
                },
              }),
              lastSaved: Date.now(),
            },
      );

      return viewerVersionId;
    },
    applyViewerVersion: (paletteId, paletteVersionId, viewerVersionId) =>
      set((state) => {
        const palette = state.savedPalettes.find((p) => p.id === paletteId);
        const paletteVersion = palette?.versions?.find(
          (version) => version.id === paletteVersionId,
        );
        const viewerVersion = (
          palette && paletteVersion
            ? (paletteVersion.viewerVersions ?? [])
            : state.viewerVersions
        ).find((version) => version.id === viewerVersionId);
        if (!viewerVersion) return state;

        const colors = cloneCustomColors(viewerVersion.colors);
        const keepPreview = !palette && state.selectedDesign !== ItemDesigns.Custom;
        const openedAt = new Date().toISOString();
        return {
          ...(!keepPreview && {
            customPalette: colors,
            selectedDesign: ItemDesigns.Custom,
            currentColors: createColorMap(colors),
            paletteHistory: [colors],
            paletteHistoryIndex: ARRAY_START_INDEX,
          }),
          colorPattern: viewerVersion.colorPattern,
          orientation: viewerVersion.orientation,
          isReversed: viewerVersion.isReversed,
          isRotated: viewerVersion.isRotated,
          scatterEase: viewerVersion.scatterEase,
          scatterWidth: viewerVersion.scatterWidth,
          scatterAmount: viewerVersion.scatterAmount,
          paletteBlend: normalizePaletteBlendPercent(
            viewerVersion.paletteBlend,
          ),
          activeCustomMode: viewerVersion.activeCustomMode,
          ...cloneSharedPatternGrid(
            viewerVersion.drawnPatternGrid,
            viewerVersion.drawnPatternGridSize,
          ),
          patternOverride: { ...viewerVersion.patternOverride },
          patternDirectionOverride: {
            ...viewerVersion.patternDirectionOverride,
          },
          patternHiddenOverride: { ...viewerVersion.patternHiddenOverride },
          viewSettings: {
            ...state.viewSettings,
            backboardColor: normalizeBackboardColor(
              viewerVersion.backboardColor,
            ),
          },
          patternUndoStack: [],
          patternRedoStack: [],
          editingPaletteId: palette ? palette.id : state.editingPaletteId,
          savedPalettes: palette
            ? markPaletteOpened(
                state.savedPalettes,
                palette.id,
                openedAt,
              )
            : state.savedPalettes,
        };
      }),
    // Restore an older version by branching off it. Append-only and
    // non-destructive: this creates a new version whose parent is the
    // restored one, starting a fresh branch (e.g. v2 → v2.1). The
    // original linear history is left untouched; further edits continue
    // the new branch (v2.1 → v2.2 …).
    restorePaletteVersion: (paletteId, versionId) =>
      set((state) => {
        const palette = state.savedPalettes.find((p) => p.id === paletteId);
        const source = palette?.versions?.find((v) => v.id === versionId);
        if (!palette || !source) return state;

        const colors = source.colors.map((c) => ({ ...c }));
        const versions = palette.versions ?? [];
        const sourceLabel = source.label || "v1";
        const takenLabels = new Set(versions.map((v) => v.label ?? ""));
        // First version of a new branch off the source: v2 → v2.1. If
        // that branch root already exists (restored more than once),
        // freeVersionLabel bumps it to the next free slot (v2.2, …).
        const branchLabel = freeVersionLabel(`${sourceLabel}.1`, takenLabels);
        const restored: PaletteVersion = {
          id: nanoid(),
          colors,
          pieceSize: source.pieceSize ?? palette.pieceSize,
          createdAt: new Date().toISOString(),
          parentId: source.id,
          branchedFrom: sourceLabel,
          label: branchLabel,
        };

        return {
          savedPalettes: state.savedPalettes.map((p) =>
            p.id === paletteId
              ? {
                  ...p,
                  colors,
                  pieceSize: restored.pieceSize,
                  updatedAt: new Date().toISOString(),
                  versions: [...versions, restored],
                  currentVersionId: restored.id,
                }
              : p,
          ),
          lastSaved: Date.now(),
        };
      }),
    renamePaletteVersion: (paletteId, versionId, label) =>
      set((state) => ({
        savedPalettes: state.savedPalettes.map((p) =>
          p.id === paletteId
            ? {
                ...p,
                versions: (p.versions ?? []).map((v) =>
                  v.id === versionId ? { ...v, label } : v,
                ),
              }
            : p,
        ),
        lastSaved: Date.now(),
      })),
    // Keep the active snapshot, and bypass a removed parent in the graph.
    deletePaletteVersion: (paletteId, versionId) =>
      set((state) => {
        const palette = state.savedPalettes.find((p) => p.id === paletteId);
        const versions = palette?.versions ?? [];
        const removed = versions.find((v) => v.id === versionId);
        if (!palette || !removed || versions.length <= 1 ||
            resolveCurrentVersion(palette)?.id === versionId) return state;
        const remaining = versions.filter((v) => v.id !== versionId).map((v) =>
          v.parentId === versionId ? { ...v, parentId: removed.parentId } : v,
        );
        return {
          savedPalettes: state.savedPalettes.map((p) =>
            p.id === paletteId ? { ...p, versions: remaining } : p,
          ),
          lastSaved: Date.now(),
        };
      }),
    loadPaletteForEditing: (paletteId) =>
      set((state) => {
        const palette = state.savedPalettes.find((p) => p.id === paletteId);
        if (!palette) return state;
        const openedAt = new Date().toISOString();

        // Ensure all colors have IDs
        const colorsWithIds = palette.colors.map((c) => ({
          ...c,
          id: c.id || nanoid(),
        }));

        // Initialize history with the loaded palette
        const newHistory = [[...colorsWithIds]];

        return {
          ...createDefaultViewerState(),
          officialPreviewDraft: null,
          customPalette: [...colorsWithIds],
          pieceSize: { ...DEFAULT_PIECE_SIZE, ...palette.pieceSize },
          selectedDesign: ItemDesigns.Custom,
          currentColors: createColorMap(colorsWithIds),
          selectedColors: [],
          editingPaletteId: paletteId,
          savedPalettes: markPaletteOpened(
            state.savedPalettes,
            paletteId,
            openedAt,
          ),
          patternOverride: { ...(palette.patternOverride ?? {}) },
          patternDirectionOverride: {
            ...(palette.patternDirectionOverride ?? {}),
          },
          patternHiddenOverride: {
            ...(palette.patternHiddenOverride ?? {}),
          },
          patternUndoStack: [],
          patternRedoStack: [],
          paletteHistory: newHistory,
          paletteHistoryIndex: 0,
        };
      }),
    setEditingPaletteId: (id) =>
      set((state) => ({
        editingPaletteId: id,
        savedPalettes: id
          ? markPaletteOpened(
              state.savedPalettes,
              id,
              new Date().toISOString(),
            )
          : state.savedPalettes,
      })),
    updateColorName: (index, name) =>
      set((state) => {
        if (index < 0 || index >= state.customPalette.length) return state;

        const newPalette = [...state.customPalette];
        newPalette[index] = { ...newPalette[index], name };

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    updateColorHex: (index, hex) =>
      set((state) => {
        if (
          index < 0 ||
          index >= state.customPalette.length ||
          !/^#[0-9A-Fa-f]{6}$/.test(hex)
        )
          return state;

        const newPalette = [...state.customPalette];
        // Manually setting a hex makes the color primary: the user has
        // taken it over, so sever its mix link and any stale paint-match
        // identity (otherwise the reblend below would overwrite it, or a
        // later re-ground/convert-to-hex would restore the old color).
        newPalette[index] = { ...detachColorMetadata(newPalette[index]), hex };

        // Re-derive every mixed color that descends from the changed
        // primary so the whole palette stays consistent in one edit.
        const reblended = reblendMixedColors(newPalette);

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(reblended);

        return {
          customPalette: reblended,
          currentColors: createColorMap(reblended),
          // selectedColors stores IDs, so no need to update it when hex changes
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    updateColor: (index, changes) =>
      set((state) => {
        if (index < 0 || index >= state.customPalette.length) return state;
        const { hex, name } = changes;
        if (hex !== undefined && !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
          return state;
        }

        const original = state.customPalette[index];
        const hexChanged = hex !== undefined && hex.toLowerCase() !== original.hex.toLowerCase();
        const sourceName = original.paintSourceHex !== undefined
          ? original.paintSourceName
          : original.name;
        const nameChanged = name !== undefined && name !== (sourceName ?? "");
        if (!hexChanged && !nameChanged) return state;

        const newPalette = [...state.customPalette];
        if (hexChanged) {
          // Manual hex makes the color primary — sever its mix link and
          // every stale paint-match field (match %, recipe, the original
          // source it was grounded from, backup) so the edit fully
          // detaches it from its prior grounding.
          newPalette[index] = {
            ...detachColorMetadata(newPalette[index]),
            hex,
          };
        }
        if (nameChanged) {
          // A matched swatch's displayed name is its purchase label.
          newPalette[index] = !hexChanged && original.paintSourceHex !== undefined
            ? { ...original, paintSourceName: name }
            : { ...newPalette[index], name };
        }

        // Both edits land in a single history entry → one undo step.
        const reblended = hexChanged ? reblendMixedColors(newPalette) : newPalette;
        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        // If history was never seeded, record the pre-edit palette as
        // the undo target — otherwise this single push lands at index 0
        // and undo (which needs index > 0) can't go back at all.
        if (newHistory.length === 0) newHistory.push(state.customPalette);
        newHistory.push(reblended);

        return {
          customPalette: reblended,
          currentColors: createColorMap(reblended),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    updateColorExtraPercent: (index, extraPercent) =>
      set((state) => {
        if (index < 0 || index >= state.customPalette.length) return state;
        const clamped = Math.max(
          0,
          Math.min(
            500,
            typeof extraPercent === "number" && !Number.isNaN(extraPercent)
              ? extraPercent
              : 0,
          ),
        );

        const newPalette = [...state.customPalette];
        newPalette[index] = { ...newPalette[index], extraPercent: clamped };

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        newHistory.push(newPalette);

        return {
          customPalette: newPalette,
          currentColors: createColorMap(newPalette),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    setActiveTab: (tab: "create" | "saved" | "official" | "extract") =>
      set({ activeTab: tab }),
    setImageExtractorImage: (image: string | null) =>
      // A new image invalidates everything derived from the previous one.
      set({
        imageExtractor: {
          image,
          extractedFrom: null,
          dominantColors: [],
          pickedColors: [],
          selectedAutoColors: [],
        },
      }),
    setImageExtractorResult: (
      extractedFrom: string,
      dominantColors: string[],
      stripDesign?: ItemDesigns,
    ) =>
      set((state) => ({
        imageExtractor: {
          ...state.imageExtractor,
          extractedFrom,
          dominantColors,
          stripDesign,
        },
      })),
    setImageExtractorPickedColors: (colors: string[]) =>
      set((state) => ({
        imageExtractor: { ...state.imageExtractor, pickedColors: colors },
      })),
    setImageExtractorSelectedAutoColors: (colors: string[]) =>
      set((state) => ({
        imageExtractor: {
          ...state.imageExtractor,
          selectedAutoColors: colors,
        },
      })),
    setHistoryPaletteId: (id: string | null) => set({ historyPaletteId: id }),
    setPieceSize: (updates) =>
      set((state) => ({
        pieceSize: { ...state.pieceSize, ...updates },
      })),
    resetPaletteEditor: () =>
      set({
        ...createDefaultViewerState(),
        officialPreviewDraft: null,
        viewerVersions: [],
        customPalette: [],
        pieceSize: DEFAULT_PIECE_SIZE,
        selectedColors: [],
        editingPaletteId: null,
        patternOverride: {},
        patternDirectionOverride: {},
        patternHiddenOverride: {},
        patternUndoStack: [],
        patternRedoStack: [],
        paletteHistory: [],
        paletteHistoryIndex: -1,
      }),
    importPalette: (colors, pieceSize) => {
      if (!colors.length) return;
      colors = refreshHandMixMetadata(colors);
      // Imports and built-ins are new drafts, never versions of the
      // previously open palette. Seed Undo only with the incoming colors.
      set({
        ...createDefaultViewerState(),
        officialPreviewDraft: null,
        viewerVersions: [],
        customPalette: colors,
        pieceSize: { ...DEFAULT_PIECE_SIZE, ...pieceSize },
        selectedDesign: ItemDesigns.Custom,
        currentColors: createColorMap(colors),
        selectedColors: [],
        editingPaletteId: null,
        historyPaletteId: null,
        activeTab: "create",
        paletteHistory: [colors],
        paletteHistoryIndex: 0,
      });
    },
    loadOfficialPalette: (design) => {
      get().importPalette(
        Object.values(DESIGN_COLORS[design]).map(({ hex, name }) => ({
          id: nanoid(), hex, name,
        })),
      );
    },
    setCustomPalette: (palette: CustomColor[]) =>
      set((state) => {
        const paletteWithIds = refreshHandMixMetadata(
          palette.map((c) => ({
            ...c,
            id: c.id || nanoid(),
          })),
        );

        const newHistory = state.paletteHistory.slice(
          0,
          state.paletteHistoryIndex + 1,
        );
        if (newHistory.length === 0) newHistory.push(state.customPalette);
        newHistory.push(paletteWithIds);

        return {
          selectedDesign: ItemDesigns.Custom,
          customPalette: paletteWithIds,
          currentColors: createColorMap(paletteWithIds),
          ...getPatternPaletteRemap(state, paletteWithIds),
          paletteHistory: newHistory,
          paletteHistoryIndex: newHistory.length - 1,
        };
      }),
    applyAiPalette: (response) => {
      if (response.operation === "ask_question") return;

      const stateBeforeAi = get();
      const historyEntry: PatternEditHistoryEntry = {
        ...createPatternEditHistoryEntry(
          stateBeforeAi,
          AI_PATTERN_HISTORY_LABEL,
        ),
        designSnapshot: createPatternEditorDesignSnapshot(stateBeforeAi),
      };
      const undoStackBeforeAi = stateBeforeAi.patternUndoStack;
      const squareEdits = response.squareEdits?.length
        ? response.squareEdits
        : response.squareEdit
          ? [response.squareEdit]
          : [];
      const resolvedSquareEdits = squareEdits.map((squareEdit) => {
        if (squareEdit.type === "reset") {
          return { squareEdit, targetKeys: [] as string[] };
        }
        const sourceColorIndexes = new Set(squareEdit.sourceColorIndexes);
        const renderedIndexes = stateBeforeAi.renderedPatternColorIndexes;
        const allKnownKeys = new Set([
          ...Object.keys(renderedIndexes),
          ...Object.keys(stateBeforeAi.patternOverride),
          ...Object.keys(stateBeforeAi.patternDirectionOverride),
          ...Object.keys(stateBeforeAi.patternHiddenOverride),
        ]);
        const targetKeys =
          sourceColorIndexes.size === EMPTY_PATTERN_CHANGE_COUNT
            ? Array.from(allKnownKeys)
            : Object.entries(renderedIndexes).flatMap(([key, colorIndex]) =>
                sourceColorIndexes.has(colorIndex) ? [key] : [],
              );
        return { squareEdit, targetKeys };
      });

      if (response.backboardColor) {
        get().setBackboardColor(response.backboardColor);
      }

      const currentDimensions = stateBeforeAi.dimensions;
      const dimensionsChanged =
        response.dimensions.width !== currentDimensions.width ||
        response.dimensions.height !== currentDimensions.height;
      if (dimensionsChanged) {
        get().setDimensions(response.dimensions);
      }

      const changesPalette =
        response.operation === "replace_colors" ||
        response.operation === "set_palette" ||
        response.operation === "set_blended_palette" ||
        response.operation === "set_artwork";
      if (changesPalette) {
        set((state) => {
          const officialPalette: CustomColor[] = Object.values(
            DESIGN_COLORS[state.selectedDesign] ?? {},
          ).map((color) => ({
            id: nanoid(),
            hex: color.hex,
            name: color.name,
          }));
          const basePalette =
            state.selectedDesign === ItemDesigns.Custom
              ? state.activeCustomMode === "pattern" && state.drawnPatternGrid
                ? getDrawnPatternPalette(
                    state.drawnPatternGrid,
                    state.customPalette,
                  )
                : state.customPalette
              : officialPalette;
          const isReplacement = response.operation === "replace_colors";
          const replacementByIndex = new Map(
            response.replacements.flatMap(({ sourceIndex, replacement }) =>
              Number.isInteger(sourceIndex) && sourceIndex !== undefined
                ? [[sourceIndex, replacement] as const]
                : [],
            ),
          );
          const hasIndexedReplacements = replacementByIndex.size > 0;
          const replacementByHex = new Map(
            response.replacements.map(({ sourceHex, replacement }) => [
              normalizePatternColorHex(sourceHex),
              replacement,
            ]),
          );
          const paletteWithoutMixMetadata: CustomColor[] = isReplacement
            ? reblendMixedColors(
                basePalette.map((previousColor, index) => {
                  const replacement =
                    replacementByIndex.get(index) ??
                    (!hasIndexedReplacements
                      ? replacementByHex.get(
                          normalizePatternColorHex(previousColor.hex),
                        )
                      : undefined);
                  if (!replacement) return { ...previousColor };

                  const hex = normalizePatternColorHex(replacement.hex);
                  const name =
                    replacement.name?.trim() || previousColor.name || "";
                  if (normalizePatternColorHex(previousColor.hex) === hex) {
                    return { ...previousColor, hex, name };
                  }
                  return response.adjustment &&
                    response.adjustment.sourceColorIndexes.length ===
                      ARRAY_START_INDEX
                    ? { ...previousColor, hex, name }
                    : {
                        ...detachColorMetadata(previousColor),
                        hex,
                        name,
                      };
                }),
              )
            : response.palette.map((color, index) => ({
                id: basePalette[index]?.id || nanoid(),
                hex: normalizePatternColorHex(color.hex),
                name: color.name?.trim() || "",
              }));
          const blendLastIndex =
            paletteWithoutMixMetadata.length - ARRAY_INDEX_OFFSET;
          const blendStart = paletteWithoutMixMetadata[ARRAY_START_INDEX];
          const blendEnd = paletteWithoutMixMetadata[blendLastIndex];
          const multiBlendColorsBetween = response.blend?.colorsBetweenStops;
          const multiBlendSegmentSize =
            typeof multiBlendColorsBetween === "number"
              ? multiBlendColorsBetween + ARRAY_INDEX_OFFSET
              : null;
          const hasMultiBlend =
            Boolean(response.blend?.stops?.length) &&
            multiBlendSegmentSize !== null;
          const paletteWithIds: CustomColor[] =
            response.operation === "set_blended_palette" &&
            response.blend &&
            blendStart &&
            blendEnd
              ? paletteWithoutMixMetadata.map((color, index) => {
                  if (hasMultiBlend && multiBlendSegmentSize) {
                    const segmentPosition = index % multiBlendSegmentSize;
                    if (segmentPosition === ARRAY_START_INDEX) {
                      return detachColorMetadata(color);
                    }
                    const segmentIndex = Math.floor(
                      index / multiBlendSegmentSize,
                    );
                    const segmentStart =
                      paletteWithoutMixMetadata[
                        segmentIndex * multiBlendSegmentSize
                      ];
                    const segmentEnd =
                      paletteWithoutMixMetadata[
                        (segmentIndex + ARRAY_INDEX_OFFSET) *
                          multiBlendSegmentSize
                      ];
                    if (!segmentStart || !segmentEnd) {
                      return detachColorMetadata(color);
                    }
                    const t = segmentPosition / multiBlendSegmentSize;
                    return {
                      ...detachColorMetadata(color),
                      mix: {
                        fromId: segmentStart.id,
                        toId: segmentEnd.id,
                        t,
                      },
                      handMix: simulatePaintLikeMix(
                        segmentStart.hex,
                        segmentEnd.hex,
                        t,
                        color.hex,
                      ),
                    };
                  }
                  if (index === ARRAY_START_INDEX || index === blendLastIndex) {
                    return detachColorMetadata(color);
                  }
                  const t = index / blendLastIndex;
                  return {
                    ...detachColorMetadata(color),
                    mix: {
                      fromId: blendStart.id,
                      toId: blendEnd.id,
                      t,
                    },
                    handMix: simulatePaintLikeMix(
                      blendStart.hex,
                      blendEnd.hex,
                      t,
                      color.hex,
                    ),
                  };
                })
              : paletteWithoutMixMetadata;
          const patternOverride = isReplacement
            ? { ...state.patternOverride }
            : {};
          const patternDirectionOverride = isReplacement
            ? { ...state.patternDirectionOverride }
            : {};
          const patternHiddenOverride = isReplacement
            ? { ...state.patternHiddenOverride }
            : {};
          const isArtwork = response.operation === "set_artwork";
          const drawnPatternGrid =
            isArtwork && response.artwork
              ? createAiArtworkPatternGrid(
                  response.artwork,
                  response.palette,
                  response.dimensions,
                )
              : isReplacement && state.drawnPatternGrid
              ? state.drawnPatternGrid.map((row) =>
                  row.map((cell) => {
                    if (!cell.color) return { ...cell };
                    const replacement = replacementByHex.get(
                      normalizePatternColorHex(cell.color),
                    );
                    return replacement
                      ? {
                          ...cell,
                          color: normalizePatternColorHex(replacement.hex),
                          colorName: replacement.name?.trim() || cell.colorName,
                        }
                      : { ...cell };
                  }),
                )
              : state.drawnPatternGrid;
          const historyBase =
            state.selectedDesign === ItemDesigns.Custom
              ? state.paletteHistory.slice(
                  ARRAY_START_INDEX,
                  state.paletteHistoryIndex + ARRAY_INDEX_OFFSET,
                )
              : basePalette.length
                ? [cloneCustomColors(basePalette)]
                : [];
          const paletteHistory = [...historyBase, paletteWithIds];
          const patternEditingMode: PatternEditingMode =
            state.patternEditingMode.tool === "color" &&
            state.patternEditingMode.selectedColorIndex >= paletteWithIds.length
              ? { tool: "none" }
              : state.patternEditingMode;

          return {
            customPalette: paletteWithIds,
            currentColors:
              isArtwork ||
              (isReplacement && state.activeCustomMode === "pattern")
                ? null
                : createColorMap(paletteWithIds),
            selectedDesign: ItemDesigns.Custom,
            activeCustomMode: isArtwork
              ? "pattern"
              : isReplacement
                ? state.activeCustomMode
                : "palette",
            colorPattern: response.pattern.colorPattern,
            orientation: response.pattern.orientation,
            isReversed: response.pattern.isReversed,
            isRotated: response.pattern.isRotated,
            selectedColors: [],
            editingPaletteId:
              state.selectedDesign === ItemDesigns.Custom
                ? state.editingPaletteId
                : null,
            drawnPatternGrid,
            drawnPatternGridSize: isArtwork
              ? { ...response.dimensions }
              : state.drawnPatternGridSize,
            patternOverride,
            patternDirectionOverride,
            patternHiddenOverride,
            patternEditingMode,
            paletteHistory,
            paletteHistoryIndex: paletteHistory.length - ARRAY_INDEX_OFFSET,
            savedPalettes: syncPatternOverridesToActivePalette(
              state.savedPalettes,
              state.selectedDesign === ItemDesigns.Custom
                ? state.editingPaletteId
                : null,
              patternOverride,
              patternDirectionOverride,
              patternHiddenOverride,
            ),
          };
        });
      }

      resolvedSquareEdits.forEach(({ squareEdit, targetKeys }) => {
        const state = get();
        if (squareEdit.type === "reset") {
          if (squareEdit.target === "colors") {
            state.setPatternOverride({});
          } else if (squareEdit.target === "directions") {
            state.clearPatternDirectionOverride();
          } else if (squareEdit.target === "visibility") {
            state.clearPatternHiddenOverride();
          } else {
            state.clearPatternOverride();
          }
          return;
        }
        if (squareEdit.type === "visibility" && !squareEdit.hidden) {
          state.clearPatternHiddenOverride();
          return;
        }
        if (!targetKeys.length) return;
        if (squareEdit.type === "color") {
          state.applyPatternSquareEdit(
            targetKeys,
            { tool: "color", selectedColorIndex: squareEdit.colorIndex },
            `Painted ${formatPatternSquareCount(targetKeys.length)}`,
          );
          return;
        }
        if (squareEdit.type === "direction") {
          state.applyPatternSquareEdit(
            targetKeys,
            {
              tool: "direction",
              selectedDirection: squareEdit.direction,
            },
            `Set ${formatPatternSquareCount(targetKeys.length)} face ${squareEdit.direction}`,
          );
          return;
        }
        state.applyPatternSquareEdit(
          targetKeys,
          { tool: "hide" },
          `Hid ${formatPatternSquareCount(targetKeys.length)}`,
        );
      });

      set({
        patternUndoStack: appendPatternHistoryEntry(
          undoStackBeforeAi,
          historyEntry,
        ),
        patternRedoStack: [],
      });
    },
    generateShareableLink: () => {
      return generateShareableUrl(get().getShareableStateSnapshot());
    },
    generateShortShareableLink: () => {
      return generateShortShareableUrl(get().getShareableStateSnapshot());
    },
    getShareableStateSnapshot: () => {
      const state = get();
      const sharedPatternGrid = cloneSharedPatternGrid(
        state.drawnPatternGrid,
        state.drawnPatternGridSize,
      );
      return {
        dimensions: state.dimensions,
        selectedDesign: state.selectedDesign,
        shippingSpeed: state.shippingSpeed,
        colorPattern: state.colorPattern,
        orientation: state.orientation,
        isReversed: state.isReversed,
        customPalette: visiblePalette(state),
        isRotated: state.isRotated,
        style: state.style,
        useMini: state.useMini,
        activeCustomMode: state.activeCustomMode,
        scatterEase: state.scatterEase,
        scatterWidth: state.scatterWidth,
        scatterAmount: state.scatterAmount,
        paletteBlend: state.paletteBlend,
        ...sharedPatternGrid,
        patternOverride: { ...state.patternOverride },
        patternDirectionOverride: { ...state.patternDirectionOverride },
        patternHiddenOverride: { ...state.patternHiddenOverride },
        panelCount: state.viewSettings.showSplitPanel
          ? normalizePanelCount(state.viewSettings.panelCount)
          : PANEL_LAYOUT_CONFIG.singleCount,
        panelSpacingInches: normalizePanelSpacingInches(
          state.viewSettings.panelSpacingInches,
        ),
        panelRemainderMode: normalizePanelRemainderMode(
          state.viewSettings.panelRemainderMode,
        ),
        squareGapInches: normalizeSquareGapInches(
          state.viewSettings.squareGapInches,
        ),
        backboardColor: state.viewSettings.backboardColor,
        wallColor: state.viewSettings.wallColor,
        showWoodGrain: state.viewSettings.showWoodGrain,
        metallic: state.viewSettings.metallic,
      };
    },
    getShareableDesignData: () => {
      const state = get();
      return {
        dimensions: state.dimensions,
        selectedDesign: state.selectedDesign,
        colorPattern: state.colorPattern,
        orientation: state.orientation,
        isReversed: state.isReversed,
        customPalette: visiblePalette(state).map((c) => ({
          hex: c.hex,
          name: c.name,
          ...(c.extraPercent != null && c.extraPercent !== 0
            ? { extraPercent: c.extraPercent }
            : {}),
        })),
        isRotated: state.isRotated,
        useMini: state.useMini,
        paletteBlend: state.paletteBlend,
        panelCount: state.viewSettings.showSplitPanel
          ? normalizePanelCount(state.viewSettings.panelCount)
          : PANEL_LAYOUT_CONFIG.singleCount,
        panelSpacingInches: normalizePanelSpacingInches(
          state.viewSettings.panelSpacingInches,
        ),
        panelRemainderMode: normalizePanelRemainderMode(
          state.viewSettings.panelRemainderMode,
        ),
        squareGapInches: normalizeSquareGapInches(
          state.viewSettings.squareGapInches,
        ),
        backboardColor: state.viewSettings.backboardColor,
        wallColor: state.viewSettings.wallColor,
        showWoodGrain: state.viewSettings.showWoodGrain,
        metallic: state.viewSettings.metallic,
      };
    },
    createSharedDesign: async (userId?: string, email?: string) => {
      const shareableState = get().getShareableStateSnapshot();

      try {
        const response = await fetch(appPath("/api/shared-designs"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            designData: shareableState,
            userId,
            email,
          }),
        });

        if (!response.ok) {
          throw new Error("Failed to create shared design");
        }

        const result = await response.json();
        return {
          success: true,
          shareId: result.shareId,
          shareUrl: result.shareUrl,
        };
      } catch (error) {
        console.error("Error creating shared design:", error);
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    createSharedDesignSet: async (designs, userId, email) => {
      if (!Array.isArray(designs) || designs.length === 0) {
        return { success: false, error: "Add at least one design to share." };
      }

      try {
        const response = await fetch(appPath("/api/shared-design-sets"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ designs, userId, email }),
        });

        if (!response.ok) {
          throw new Error("Failed to create shared design set");
        }

        const result: { setId: string; setUrl: string } = await response.json();
        return { success: true, setId: result.setId, setUrl: result.setUrl };
      } catch (error) {
        console.error("Error creating shared design set:", error);
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    },
    createSharedDesignSetFromPalettes: async (
      paletteIds: string[],
      userId?: string,
      email?: string,
    ) => {
      const state = get();
      const normalizedIds = paletteIds.filter(Boolean);

      if (normalizedIds.length === 0) {
        return { success: false, error: "Select at least one palette." };
      }

      const baseDesign = get().getShareableStateSnapshot();
      const palettes = normalizedIds
        .map((id) => state.savedPalettes.find((p) => p.id === id))
        .filter((p): p is SavedPalette => Boolean(p));

      if (palettes.length === 0) {
        return {
          success: false,
          error: "No matching palettes found. Please reselect and try again.",
        };
      }

      const designs = palettes.map((palette) => ({
        label: palette.name,
        // An official preview would otherwise override every selected palette.
        designData: buildShareableStateForPalette(baseDesign, palette, {
          selectedDesign: ItemDesigns.Custom,
          // Drawn cells contain absolute colors from a different draft.
          activeCustomMode: "palette",
          drawnPatternGrid: null,
          drawnPatternGridSize: null,
        }),
      }));

      return get().createSharedDesignSet(designs, userId, email);
    },
    loadFromShareableData: (data: string) => {
      try {
        let shareableState: ShareableState;

        if (data.includes("s=")) {
          const shortData = data.split("s=")[1];
          shareableState = extractStateFromShortUrl<ShareableState>(shortData);
        } else {
          const regularData = data.includes("share=")
            ? data.split("share=")[1]
            : data;
          shareableState = extractStateFromUrl<ShareableState>(regularData);
        }

        if (!shareableState.dimensions || !shareableState.selectedDesign) {
          return false;
        }

        // Ensure loaded palette has IDs and normalized extraPercent
        const loadedPalette = (shareableState.customPalette || []).map(
          (c: {
            id?: string;
            hex: string;
            name?: string;
            extraPercent?: number;
          }) => ({
            ...c,
            id: c.id || nanoid(),
            extraPercent:
              typeof c.extraPercent === "number" &&
              !Number.isNaN(c.extraPercent)
                ? c.extraPercent
                : 0,
          }),
        );
        const sharedPatternGrid = cloneSharedPatternGrid(
          shareableState.drawnPatternGrid,
          shareableState.drawnPatternGridSize,
        );
        const sharedSettings = resolveSharedArtworkSettings(shareableState);

        set((state) => ({
          dimensions: shareableState.dimensions,
          selectedDesign: shareableState.selectedDesign,
          shippingSpeed: shareableState.shippingSpeed,
          colorPattern: shareableState.colorPattern,
          orientation: shareableState.orientation,
          isReversed: shareableState.isReversed,
          customPalette: loadedPalette,
          isRotated: shareableState.isRotated,
          style: shareableState.style,
          useMini: shareableState.useMini ?? DEFAULT_USE_MINI,
          activeCustomMode: shareableState.activeCustomMode || "palette",
          scatterEase: shareableState.scatterEase ?? DEFAULT_SCATTER_EASE,
          scatterWidth: shareableState.scatterWidth ?? DEFAULT_SCATTER_WIDTH,
          scatterAmount: shareableState.scatterAmount ?? DEFAULT_SCATTER_AMOUNT,
          paletteBlend: normalizePaletteBlendPercent(
            shareableState.paletteBlend,
          ),
          ...sharedPatternGrid,
          patternOverride: { ...(shareableState.patternOverride ?? {}) },
          patternDirectionOverride: {
            ...(shareableState.patternDirectionOverride ?? {}),
          },
          patternHiddenOverride: {
            ...(shareableState.patternHiddenOverride ?? {}),
          },
          viewSettings: {
            ...state.viewSettings,
            ...sharedSettings,
            wallColor: shareableState.wallColor ?? DEFAULT_WALL_COLOR,
          },
          patternUndoStack: [],
          patternRedoStack: [],
          patternEditingMode: { tool: "none" },
          isPatternEditorActive: false,
          editingPaletteId: null,
          currentColors:
            shareableState.selectedDesign === ItemDesigns.Custom &&
            loadedPalette.length > 0
              ? createColorMap(loadedPalette)
              : DESIGN_COLORS[shareableState.selectedDesign as ItemDesigns] ||
                get().currentColors,
          pricing: calculatePrice(
            shareableState.dimensions,
            shareableState.shippingSpeed,
          ),
        }));

        return true;
      } catch (error) {
        console.error("Failed to load shared data:", error);
        return false;
      }
    },
    loadFromDatabaseData: (designData: ShareableState) => {
      try {
        if (!designData.dimensions || !designData.selectedDesign) {
          return false;
        }

        // Ensure loaded palette has IDs and normalized extraPercent
        const loadedPalette = (designData.customPalette || []).map(
          (c: {
            id?: string;
            hex: string;
            name?: string;
            extraPercent?: number;
          }) => ({
            ...c,
            id: c.id || nanoid(),
            extraPercent:
              typeof c.extraPercent === "number" &&
              !Number.isNaN(c.extraPercent)
                ? c.extraPercent
                : 0,
          }),
        );
        const sharedPatternGrid = cloneSharedPatternGrid(
          designData.drawnPatternGrid,
          designData.drawnPatternGridSize,
        );
        const sharedSettings = resolveSharedArtworkSettings(designData);

        set((state) => ({
          dimensions: designData.dimensions,
          selectedDesign: designData.selectedDesign,
          shippingSpeed: designData.shippingSpeed,
          colorPattern: designData.colorPattern,
          orientation: designData.orientation,
          isReversed: designData.isReversed,
          customPalette: loadedPalette,
          isRotated: designData.isRotated,
          style: designData.style,
          useMini: designData.useMini ?? DEFAULT_USE_MINI,
          activeCustomMode: designData.activeCustomMode || "palette",
          scatterEase: designData.scatterEase ?? DEFAULT_SCATTER_EASE,
          scatterWidth: designData.scatterWidth ?? DEFAULT_SCATTER_WIDTH,
          scatterAmount: designData.scatterAmount ?? DEFAULT_SCATTER_AMOUNT,
          paletteBlend: normalizePaletteBlendPercent(designData.paletteBlend),
          ...sharedPatternGrid,
          patternOverride: { ...(designData.patternOverride ?? {}) },
          patternDirectionOverride: {
            ...(designData.patternDirectionOverride ?? {}),
          },
          patternHiddenOverride: {
            ...(designData.patternHiddenOverride ?? {}),
          },
          viewSettings: {
            ...state.viewSettings,
            ...sharedSettings,
          },
          patternUndoStack: [],
          patternRedoStack: [],
          patternEditingMode: { tool: "none" },
          isPatternEditorActive: false,
          editingPaletteId: null,
          currentColors:
            designData.selectedDesign === ItemDesigns.Custom &&
            loadedPalette.length > 0
              ? createColorMap(loadedPalette)
              : DESIGN_COLORS[designData.selectedDesign as ItemDesigns] ||
                get().currentColors,
          pricing: calculatePrice(
            designData.dimensions,
            designData.shippingSpeed,
          ),
        }));

        return true;
      } catch (error) {
        console.error("Failed to load database data:", error);
        return false;
      }
    },
    syncWithDatabase: (autoSave = true, onRestored) => {
      if (typeof window === "undefined" || isSharedVisit()) return;
      if (isSandboxMode()) {
        onRestored?.(true);
        return;
      }
      const key = workspaceKey();
      if (!key) return;
      activeWorkspace?.controller.abort();
      const resumed = suspendedWorkspace?.key === key ? suspendedWorkspace : undefined;
      suspendedWorkspace = undefined;
      const sync: WorkspaceSync = resumed ?? {
        key, controller: new AbortController(), ready: false, autoSave,
        revision: 0, edits: 0, saved: 0, conflict: false,
        guestSource: null, pending: Promise.resolve(false),
      };
      sync.autoSave = autoSave;
      activeWorkspace = sync;
      if (editorOwner && editorOwner !== key) {
        set(useCustomStore.getInitialState(), true);
        clearConflictNotice();
      }
      editorOwner = key;
      const complete = (ready: boolean) => {
        if (sync !== activeWorkspace || sync.controller.signal.aborted ||
            workspaceKey() !== key || isSharedVisit()) return;
        sync.ready = ready;
        sync.revision = get().dataSyncVersion;
        onRestored?.(ready);
      };
      if (resumed) {
        // A pre-navigation request may have finished while the shared
        // artwork occupied the viewer. Keep its committed revision.
        set({ dataSyncVersion: sync.revision });
        complete(true);
      } else if (key === "guest") {
        let ready = false;
        try {
          sync.guestSource = localStorage.getItem(GUEST_STORAGE_KEY);
          if (sync.guestSource === null) {
            ready = get().init();
          } else {
            set(restoreWorkspace(JSON.parse(sync.guestSource), get()));
            ready = true;
          }
        } catch {
          // Keep damaged data in place. The restore UI offers a retry.
        }
        complete(ready);
      } else {
        void get().loadFromDatabase(sync.controller.signal).then(complete);
      }

      // Retry transient failures without periodically writing idle tabs.
      const interval = autoSave ? setInterval(() => {
        if (sync === activeWorkspace && sync.ready && !sync.conflict &&
            sync.edits !== sync.saved && get().autoSaveEnabled) {
          void get().saveToDatabase(true);
        }
      }, STORE_PERSISTENCE_INTERVAL_MS) : undefined;
      return () => {
        clearInterval(interval);
        if (activeWorkspace !== sync) return;
        activeWorkspace = undefined;
        if (isSharedVisit() && sync.ready) suspendedWorkspace = sync;
        else sync.controller.abort();
      };
    },
    saveToLocalStorage: () => {
      if (isSharedVisit()) return false;
      if (isSandboxMode()) return true;
      const sync = activeWorkspace;
      if (typeof window !== "undefined" && (!sync?.ready || sync.key !== "guest" ||
          workspaceKey() !== sync.key)) return false;
      try {
        const snapshot = workspaceSnapshot(get());
        const serialized = JSON.stringify(snapshot);
        // Compare the exact original bytes, including unversioned guest
        // snapshots and corrupt or removed data from another tab.
        if (sync && localStorage.getItem(GUEST_STORAGE_KEY) !== sync.guestSource) {
          return reportConflict(sync);
        }
        localStorage.setItem(GUEST_STORAGE_KEY, serialized);
        if (sync) {
          sync.guestSource = serialized;
          sync.saved = sync.edits;
          sync.revision = snapshot.dataSyncVersion;
          if (sync.conflict) clearConflictNotice();
          sync.conflict = false;
        }
        set({ lastSaved: Date.now(), dataSyncVersion: snapshot.dataSyncVersion });
        return true;
      } catch {
        return false;
      }
    },
    saveToDatabase: async (onlyIfDirty = false) => {
      if (typeof window === "undefined" || isSharedVisit()) return false;
      if (isSandboxMode()) return true;
      const sync = activeWorkspace;
      if (!sync?.ready || workspaceKey() !== sync.key) return false;
      const canSave = () => sync === activeWorkspace && !isSharedVisit() &&
        !isSandboxMode() && workspaceKey() === sync.key;
      const write = async (): Promise<boolean> => {
        if (!canSave()) return false;
        if (onlyIfDirty && sync.conflict) return false;
        if (onlyIfDirty && sync.edits === sync.saved) return true;
        try {
          if (sync.key === "guest") {
            const save = () => canSave() && get().saveToLocalStorage();
            // Hold the browser's same-origin lock across read/compare/write.
            // Older browsers still check for stale data immediately before saving.
            return window.navigator?.locks
              ? await window.navigator.locks.request(GUEST_STORAGE_KEY, save)
              : save();
          }
          const auth = (window as any).__authContext;
          const generation = sync.edits;
          const expected = sync.revision;
          const snapshot = workspaceSnapshot(get());
          // Double check a final deletion for clients with older endpoints.
          // The database also checks every write atomically against expected.
          if (!snapshot.savedPalettes.length && !snapshot.paletteFolders.length && get().lastSaved > 0) {
            const current = await auth.loadUserData();
            if (!canSave()) return false;
            if ((current?.dataSyncVersion ?? 0) !== expected) return reportConflict(sync);
          }
          const result = await auth.saveUserData(snapshot, expected);
          if (result === "conflict") return reportConflict(sync);
          if (result !== true) return false;
          sync.revision = snapshot.dataSyncVersion;
          sync.saved = generation;
          if (sync.conflict && activeWorkspace === sync) clearConflictNotice();
          sync.conflict = false;
          if (!canSave()) return false;
          set({ lastSaved: Date.now(), dataSyncVersion: sync.revision });
          return true;
        } catch (error) {
          console.error("Error saving data to database:", error);
          return false;
        }
      };
      // Manual and debounced writes share a per-workspace queue. Snapshot
      // only when each write begins so it sees the previous write's revision.
      sync.pending = sync.pending.then(write, write);
      return sync.pending;
    },
    loadFromDatabase: async (signal): Promise<boolean> => {
      try {
        if (typeof window === "undefined" || isSharedVisit() || signal?.aborted) return false;

        const authContext = (window as any).__authContext;
        if (!authContext || !authContext.user || !authContext.loadUserData) {
          console.error("Auth context not available for database load");
          return false;
        }

        let loadAttempts = 0;
        const maxAttempts = 3;
        let data = null;

        while (loadAttempts < maxAttempts && !data) {
          if (signal?.aborted || isSharedVisit()) return false;
          try {
            data = await authContext.loadUserData();
            break;
          } catch (loadError) {
            loadAttempts++;
            console.error(`Load attempt ${loadAttempts} failed:`, loadError);

            if (loadAttempts < maxAttempts) {
              await new Promise((resolve) =>
                setTimeout(resolve, 500 * Math.pow(2, loadAttempts - 1)),
              );
            }
          }
        }

        if (signal?.aborted || isSharedVisit() ||
            (window as any).__authContext?.user?.id !== authContext.user.id) return false;
        // The auth provider returns null only for a confirmed new account.
        // A failed request throws and must keep account writes paused.
        if (data === null && loadAttempts < maxAttempts) {
          set({ dataSyncVersion: 0 });
          return true;
        }
        if (!data) return false;
        set(restoreWorkspace(data, get()));
        return true;
      } catch (error) {
        console.error("Unexpected error loading from database:", error);
        return false;
      }
    },
    setAutoSaveEnabled: (enabled) => set({ autoSaveEnabled: enabled }),
    createDraftOrder: async () => {
      try {
        const state = get();

        const response = await fetch(appPath("/api/create-draft-order"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            dimensions: state.dimensions,
            selectedDesign: state.selectedDesign,
            shippingSpeed: state.shippingSpeed,
            colorPattern: state.colorPattern,
            orientation: state.orientation,
            customPalette: state.customPalette,
            pricing: state.pricing,
            isReversed: state.isReversed,
            style: state.style,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          return {
            success: false,
            error: data.error || "Failed to create order",
          };
        }

        return {
          success: true,
          checkoutUrl: data.checkoutUrl || null,
          draftOrder: data.draftOrder || null,
        };
      } catch (error) {
        console.error("Error creating order:", error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : "Failed to create order",
        };
      }
    },
    createPaletteFolder: (name: string) => {
      const id = Date.now().toString();
      const newFolder: Folder = {
        id,
        name,
        createdAt: new Date().toISOString(),
      };

      set((state) => ({
        paletteFolders: [...state.paletteFolders, newFolder],
        lastSaved: Date.now(),
      }));

      return id;
    },
    updatePaletteFolder: (id: string, updates: Partial<Folder>) => {
      set((state) => ({
        paletteFolders: state.paletteFolders.map((folder) =>
          folder.id === id
            ? {
                ...folder,
                ...updates,
                updatedAt: new Date().toISOString(),
              }
            : folder,
        ),
        lastSaved: Date.now(),
      }));
    },
    deletePaletteFolder: (id: string) => {
      set((state) => ({
        paletteFolders: state.paletteFolders.filter(
          (folder) => folder.id !== id,
        ),
        savedPalettes: state.savedPalettes.map((palette) =>
          palette.folderId === id
            ? { ...palette, folderId: undefined }
            : palette,
        ),
        lastSaved: Date.now(),
      }));
    },
    movePaletteToFolder: (paletteId: string, folderId: string | null) => {
      set((state) => ({
        savedPalettes: state.savedPalettes.map((palette) =>
          palette.id === paletteId
            ? { ...palette, folderId: folderId || undefined }
            : palette,
        ),
        lastSaved: Date.now(),
      }));
    },
    togglePalettePublic: (id: string) =>
      set((state) => ({
        savedPalettes: state.savedPalettes.map((palette) =>
          palette.id === id
            ? {
                ...palette,
                isPublic: !palette.isPublic,
                updatedAt: new Date().toISOString(),
              }
            : palette,
        ),
      })),
    setDrawnPattern: (
      grid: PatternCell[][],
      size: { width: number; height: number },
      _keepCustomPalette?: boolean,
    ) => {
      set({
        drawnPatternGrid: grid,
        drawnPatternGridSize: size,
        selectedDesign: ItemDesigns.Custom, // Ensure design type is Custom
        activeCustomMode: "pattern", // Set to pattern mode
        // Keep both custom palette and current colors - don't clear anything
        currentColors: null, // Clear currentColors as the pattern has embedded colors
        patternUndoStack: [],
        patternRedoStack: [],
      });
    },
    clearDrawnPattern: (_keepCustomPalette?: boolean) => {
      set((state) => ({
        drawnPatternGrid: null,
        drawnPatternGridSize: null,
        // If we still have a custom palette, stay in Custom mode but switch to palette mode
        selectedDesign:
          state.customPalette.length > 0
            ? ItemDesigns.Custom
            : ItemDesigns.Coastal,
        activeCustomMode: "palette",
        currentColors:
          state.customPalette.length > 0
            ? createColorMap(state.customPalette)
            : DESIGN_COLORS[ItemDesigns.Coastal],
        patternUndoStack: [],
        patternRedoStack: [],
      }));
    },
    undoPaletteAction: () => {
      const state = get();
      if (state.paletteHistoryIndex <= 0) return false;

      const newIndex = state.paletteHistoryIndex - 1;
      const previousPalette = state.paletteHistory[newIndex];

      set({
        customPalette: previousPalette,
        currentColors: createColorMap(previousPalette),
        ...getPatternPaletteRemap(state, previousPalette),
        paletteHistoryIndex: newIndex,
      });

      return true;
    },
    redoPaletteAction: () => {
      const state = get();
      if (state.paletteHistoryIndex >= state.paletteHistory.length - 1)
        return false;

      const newIndex = state.paletteHistoryIndex + 1;
      const nextPalette = state.paletteHistory[newIndex];

      set({
        customPalette: nextPalette,
        currentColors: createColorMap(nextPalette),
        ...getPatternPaletteRemap(state, nextPalette),
        paletteHistoryIndex: newIndex,
      });

      return true;
    },
    setActiveCustomMode: (mode: CustomMode) => set({ activeCustomMode: mode }),
    selectDrawnPatternForCustomEditing: () => {
      const state = get();
      if (
        state.selectedDesign === ItemDesigns.Custom &&
        state.activeCustomMode !== "pattern"
      ) {
        set({ activeCustomMode: "pattern" });
      }
    },

    // Draft Set Actions
    addToDraftSet: (item) =>
      set((state) => ({
        draftSet: [
          ...state.draftSet,
          {
            id: nanoid(),
            label: item.label || `Design ${state.draftSet.length + 1}`,
            designData: item.designData,
            createdAt: Date.now(),
          },
        ],
      })),
    removeFromDraftSet: (id) =>
      set((state) => ({
        draftSet: state.draftSet.filter((item) => item.id !== id),
      })),
    clearDraftSet: () => set({ draftSet: [] }),
    updateDraftSetItemLabel: (id, label) =>
      set((state) => ({
        draftSet: state.draftSet.map((item) =>
          item.id === id ? { ...item, label } : item,
        ),
      })),

    setPatternOverride: (overrides: PatternColorOverrides) =>
      set((state) => {
        const changedSquareCount = countPatternColorOverrideChanges(
          state.patternOverride,
          overrides,
        );
        if (changedSquareCount === EMPTY_PATTERN_CHANGE_COUNT) return state;

        const patternOverride = { ...overrides };
        const historyEntry = createPatternEditHistoryEntry(
          state,
          `Updated ${formatPatternSquareCount(changedSquareCount)}`,
        );
        return {
          patternOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            historyEntry,
          ),
          patternRedoStack: [],
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            state.editingPaletteId,
            patternOverride,
            state.patternDirectionOverride,
            state.patternHiddenOverride,
          ),
        };
      }),
    setPatternSquareColor: (key, colorIndex) =>
      get().applyPatternSquareEdit([key], {
        tool: "color",
        selectedColorIndex: colorIndex,
      }),
    setPatternSquareDirection: (key, direction) =>
      get().applyPatternSquareEdit([key], {
        tool: "direction",
        selectedDirection: direction,
      }),
    setPatternSquareHidden: (key) =>
      get().applyPatternSquareEdit([key], { tool: "hide" }),
    resetPatternSquare: (key) =>
      get().applyPatternSquareEdit([key], { tool: "eraser" }),
    applyPatternSquareEdit: (keys, edit, historyLabel) =>
      set((state) => {
        if (!keys.length || edit.tool === "none") return state;

        if (edit.tool === "color") {
          const changedKeys = keys.filter(
            (key) =>
              state.patternOverride[key] !== edit.selectedColorIndex ||
              state.patternHiddenOverride[key] === true,
          );
          if (!changedKeys.length) return state;

          const patternOverride = { ...state.patternOverride };
          const patternHiddenOverride = { ...state.patternHiddenOverride };
          changedKeys.forEach((key) => {
            patternOverride[key] = edit.selectedColorIndex;
            delete patternHiddenOverride[key];
          });
          const historyEntry = createPatternEditHistoryEntry(
            state,
            historyLabel ??
              getDefaultPatternEditLabel(edit, changedKeys.length),
          );
          return {
            patternOverride,
            patternHiddenOverride,
            patternUndoStack: appendPatternHistoryEntry(
              state.patternUndoStack,
              historyEntry,
            ),
            patternRedoStack: [],
            savedPalettes: syncPatternOverridesToActivePalette(
              state.savedPalettes,
              state.editingPaletteId,
              patternOverride,
              state.patternDirectionOverride,
              patternHiddenOverride,
            ),
          };
        }

        if (edit.tool === "direction") {
          const changedKeys = keys.filter(
            (key) =>
              state.patternDirectionOverride[key] !== edit.selectedDirection ||
              state.patternHiddenOverride[key] === true,
          );
          if (!changedKeys.length) return state;

          const patternDirectionOverride = {
            ...state.patternDirectionOverride,
          };
          const patternHiddenOverride = { ...state.patternHiddenOverride };
          changedKeys.forEach((key) => {
            patternDirectionOverride[key] = edit.selectedDirection;
            delete patternHiddenOverride[key];
          });
          const historyEntry = createPatternEditHistoryEntry(
            state,
            historyLabel ??
              getDefaultPatternEditLabel(edit, changedKeys.length),
          );
          return {
            patternDirectionOverride,
            patternHiddenOverride,
            patternUndoStack: appendPatternHistoryEntry(
              state.patternUndoStack,
              historyEntry,
            ),
            patternRedoStack: [],
            savedPalettes: syncPatternOverridesToActivePalette(
              state.savedPalettes,
              state.editingPaletteId,
              state.patternOverride,
              patternDirectionOverride,
              patternHiddenOverride,
            ),
          };
        }

        if (edit.tool === "hide") {
          const changedKeys = keys.filter(
            (key) => state.patternHiddenOverride[key] !== true,
          );
          if (!changedKeys.length) return state;

          const patternHiddenOverride = { ...state.patternHiddenOverride };
          changedKeys.forEach((key) => {
            patternHiddenOverride[key] = true;
          });
          const historyEntry = createPatternEditHistoryEntry(
            state,
            historyLabel ??
              getDefaultPatternEditLabel(edit, changedKeys.length),
          );
          return {
            patternHiddenOverride,
            patternUndoStack: appendPatternHistoryEntry(
              state.patternUndoStack,
              historyEntry,
            ),
            patternRedoStack: [],
            savedPalettes: syncPatternOverridesToActivePalette(
              state.savedPalettes,
              state.editingPaletteId,
              state.patternOverride,
              state.patternDirectionOverride,
              patternHiddenOverride,
            ),
          };
        }

        const changedKeys = keys.filter(
          (key) =>
            key in state.patternOverride ||
            key in state.patternDirectionOverride ||
            key in state.patternHiddenOverride,
        );
        if (!changedKeys.length) return state;

        const patternOverride = { ...state.patternOverride };
        const patternDirectionOverride = {
          ...state.patternDirectionOverride,
        };
        const patternHiddenOverride = { ...state.patternHiddenOverride };
        changedKeys.forEach((key) => {
          delete patternOverride[key];
          delete patternDirectionOverride[key];
          delete patternHiddenOverride[key];
        });
        const historyEntry = createPatternEditHistoryEntry(
          state,
          historyLabel ?? getDefaultPatternEditLabel(edit, changedKeys.length),
        );
        return {
          patternOverride,
          patternDirectionOverride,
          patternHiddenOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            historyEntry,
          ),
          patternRedoStack: [],
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            state.editingPaletteId,
            patternOverride,
            patternDirectionOverride,
            patternHiddenOverride,
          ),
        };
      }),
    setRenderedPatternColorIndexes: (indexes) =>
      set({ renderedPatternColorIndexes: indexes }),
    setRenderedPatternDirections: (directions) =>
      set({ renderedPatternDirections: directions }),
    replaceRenderedPatternColors: (
      sourceColorIndexes,
      replacementColorIndex,
      historyLabel,
    ) => {
      const sourceIndexes = new Set(sourceColorIndexes);
      if (
        sourceIndexes.size === EMPTY_PATTERN_CHANGE_COUNT ||
        sourceIndexes.has(replacementColorIndex)
      ) {
        return EMPTY_PATTERN_CHANGE_COUNT;
      }

      const matchingKeys = Object.entries(
        get().renderedPatternColorIndexes,
      ).flatMap(([key, colorIndex]) =>
        sourceIndexes.has(colorIndex) ? [key] : [],
      );
      if (!matchingKeys.length) return EMPTY_PATTERN_CHANGE_COUNT;

      get().applyPatternSquareEdit(
        matchingKeys,
        { tool: "color", selectedColorIndex: replacementColorIndex },
        historyLabel ??
          `Replaced ${formatPatternSquareCount(matchingKeys.length)}`,
      );
      return matchingKeys.length;
    },
    clearPatternDirectionOverride: () =>
      set((state) => {
        if (!Object.keys(state.patternDirectionOverride).length) return state;

        const patternDirectionOverride: PatternDirectionOverrides = {};
        const historyEntry = createPatternEditHistoryEntry(
          state,
          "Reset all square directions",
        );
        return {
          patternDirectionOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            historyEntry,
          ),
          patternRedoStack: [],
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            state.editingPaletteId,
            state.patternOverride,
            patternDirectionOverride,
            state.patternHiddenOverride,
          ),
        };
      }),
    clearPatternHiddenOverride: () =>
      set((state) => {
        if (!Object.keys(state.patternHiddenOverride).length) return state;

        const patternHiddenOverride: PatternHiddenOverrides = {};
        const historyEntry = createPatternEditHistoryEntry(
          state,
          "Restored all hidden squares",
        );
        return {
          patternHiddenOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            historyEntry,
          ),
          patternRedoStack: [],
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            state.editingPaletteId,
            state.patternOverride,
            state.patternDirectionOverride,
            patternHiddenOverride,
          ),
        };
      }),
    clearPatternOverride: () =>
      set((state) => {
        if (
          !Object.keys(state.patternOverride).length &&
          !Object.keys(state.patternDirectionOverride).length &&
          !Object.keys(state.patternHiddenOverride).length
        ) {
          return state;
        }
        const patternOverride: PatternColorOverrides = {};
        const patternDirectionOverride: PatternDirectionOverrides = {};
        const patternHiddenOverride: PatternHiddenOverrides = {};
        const historyEntry = createPatternEditHistoryEntry(
          state,
          "Reset all pattern edits",
        );
        return {
          patternOverride,
          patternDirectionOverride,
          patternHiddenOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            historyEntry,
          ),
          patternRedoStack: [],
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            state.editingPaletteId,
            patternOverride,
            patternDirectionOverride,
            patternHiddenOverride,
          ),
        };
      }),
    undoPatternEdit: () => {
      let didUndo = false;
      set((state) => {
        const historyEntry =
          state.patternUndoStack[
            state.patternUndoStack.length - SINGULAR_PATTERN_SQUARE_COUNT
          ];
        if (!historyEntry) return state;

        didUndo = true;
        const patternOverride = { ...historyEntry.patternOverride };
        const patternDirectionOverride = {
          ...historyEntry.patternDirectionOverride,
        };
        const patternHiddenOverride = {
          ...(historyEntry.patternHiddenOverride ?? {}),
        };
        const restoredDesign = historyEntry.designSnapshot
          ? clonePatternEditorDesignSnapshot(historyEntry.designSnapshot)
          : null;
        const restoredDesignState = restoredDesign
          ? omitSnapshotBackboardColor(restoredDesign)
          : null;
        const redoEntry: PatternEditHistoryEntry = {
          ...historyEntry,
          patternOverride: { ...state.patternOverride },
          patternDirectionOverride: { ...state.patternDirectionOverride },
          patternHiddenOverride: { ...state.patternHiddenOverride },
          designSnapshot: historyEntry.designSnapshot
            ? createPatternEditorDesignSnapshot(state)
            : undefined,
        };
        return {
          ...(restoredDesignState ?? {}),
          ...(restoredDesign
            ? {
                pricing: calculatePrice(
                  restoredDesign.dimensions,
                  state.shippingSpeed,
                ),
              }
            : {}),
          viewSettings: restoredDesign
            ? {
                ...state.viewSettings,
                backboardColor: restoredDesign.backboardColor,
              }
            : state.viewSettings,
          patternOverride,
          patternDirectionOverride,
          patternHiddenOverride,
          patternUndoStack: state.patternUndoStack.slice(
            EMPTY_PATTERN_CHANGE_COUNT,
            -SINGULAR_PATTERN_SQUARE_COUNT,
          ),
          patternRedoStack: appendPatternHistoryEntry(
            state.patternRedoStack,
            redoEntry,
          ),
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            restoredDesign
              ? restoredDesign.editingPaletteId
              : state.editingPaletteId,
            patternOverride,
            patternDirectionOverride,
            patternHiddenOverride,
          ),
        };
      });
      return didUndo;
    },
    redoPatternEdit: () => {
      let didRedo = false;
      set((state) => {
        const historyEntry =
          state.patternRedoStack[
            state.patternRedoStack.length - SINGULAR_PATTERN_SQUARE_COUNT
          ];
        if (!historyEntry) return state;

        didRedo = true;
        const patternOverride = { ...historyEntry.patternOverride };
        const patternDirectionOverride = {
          ...historyEntry.patternDirectionOverride,
        };
        const patternHiddenOverride = {
          ...(historyEntry.patternHiddenOverride ?? {}),
        };
        const restoredDesign = historyEntry.designSnapshot
          ? clonePatternEditorDesignSnapshot(historyEntry.designSnapshot)
          : null;
        const restoredDesignState = restoredDesign
          ? omitSnapshotBackboardColor(restoredDesign)
          : null;
        const undoEntry: PatternEditHistoryEntry = {
          ...historyEntry,
          patternOverride: { ...state.patternOverride },
          patternDirectionOverride: { ...state.patternDirectionOverride },
          patternHiddenOverride: { ...state.patternHiddenOverride },
          designSnapshot: historyEntry.designSnapshot
            ? createPatternEditorDesignSnapshot(state)
            : undefined,
        };
        return {
          ...(restoredDesignState ?? {}),
          ...(restoredDesign
            ? {
                pricing: calculatePrice(
                  restoredDesign.dimensions,
                  state.shippingSpeed,
                ),
              }
            : {}),
          viewSettings: restoredDesign
            ? {
                ...state.viewSettings,
                backboardColor: restoredDesign.backboardColor,
              }
            : state.viewSettings,
          patternOverride,
          patternDirectionOverride,
          patternHiddenOverride,
          patternUndoStack: appendPatternHistoryEntry(
            state.patternUndoStack,
            undoEntry,
          ),
          patternRedoStack: state.patternRedoStack.slice(
            EMPTY_PATTERN_CHANGE_COUNT,
            -SINGULAR_PATTERN_SQUARE_COUNT,
          ),
          savedPalettes: syncPatternOverridesToActivePalette(
            state.savedPalettes,
            restoredDesign
              ? restoredDesign.editingPaletteId
              : state.editingPaletteId,
            patternOverride,
            patternDirectionOverride,
            patternHiddenOverride,
          ),
        };
      });
      return didRedo;
    },
    clearPatternEditHistory: () =>
      set({ patternUndoStack: [], patternRedoStack: [] }),
    setPatternEditingMode: (mode: PatternEditingMode) =>
      set({ patternEditingMode: mode }),
    setPatternBrushShape: (shape: PatternBrushShape) =>
      set((state) => ({
        patternBrush: { ...state.patternBrush, shape },
      })),
    setPatternBrushSize: (shape, size) =>
      set((state) => {
        const { min, max, step } = PATTERN_BRUSH_SIZE_CONFIG;
        const clampedSize = Math.min(max, Math.max(min, size));
        const snappedSize = min + Math.round((clampedSize - min) / step) * step;
        return {
          patternBrush: {
            ...state.patternBrush,
            sizes: { ...state.patternBrush.sizes, [shape]: snappedSize },
          },
        };
      }),
    setIsPatternEditorActive: (active: boolean) =>
      set({ isPatternEditorActive: active }),
    setIsPatternColorReplaceActive: (active: boolean) =>
      set({ isPatternColorReplaceActive: active }),
    extendArtworkWithWhite: (
      edge,
      count = ARTWORK_EXTENSION_CONFIG.default,
    ) =>
      set((state) => buildArtworkExtensionState(state, edge, count)),
  })),
);

const debouncedSave = debounce((sync: WorkspaceSync) => {
  const state = useCustomStore.getState();
  if (activeWorkspace !== sync || !state.autoSaveEnabled || sync.conflict ||
      sync.edits === sync.saved) return;
  void state.saveToDatabase(true);
}, STORE_PERSISTENCE_DEBOUNCE_MS);

useCustomStore.subscribe((state, previous) => {
  const sync = activeWorkspace;
  if (!sync?.ready || isSharedVisit()) return;
  if (!hasWorkspaceChange(state, previous)) return;
  sync.edits++;
  if (sync.autoSave && state.autoSaveEnabled) debouncedSave(sync);
});

// For direct access to the hover store
export const useHoverStore = createWithEqualityFn<HoverState>(
  (set) => ({
    hoverInfo: null,
    pinnedInfo: null,
    setHoverInfo: (info) => set({ hoverInfo: info }),
    setPinnedInfo: (info) => set({ pinnedInfo: info }),
  }),
  shallow,
);
