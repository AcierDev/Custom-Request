import LZString from "lz-string";
import { PANEL_REMAINDER_MODES } from "./panelLayout.ts";
import { appUrl } from "./appPaths.ts";

const {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} = LZString;

const SHORT_PATTERN_COLOR_OVERRIDES_KEY = "po";
const SHORT_PATTERN_DIRECTION_OVERRIDES_KEY = "pdo";
const SHORT_PATTERN_HIDDEN_OVERRIDES_KEY = "pho";
const SHORT_USE_MINI_KEY = "m";
const SHORT_CUSTOM_MODE_KEY = "cm";
const SHORT_SCATTER_EASE_KEY = "se";
const SHORT_SCATTER_WIDTH_KEY = "sw";
const SHORT_SCATTER_AMOUNT_KEY = "sa";
const SHORT_PALETTE_BLEND_KEY = "pb";
const SHORT_DRAWN_PATTERN_GRID_KEY = "pg";
const SHORT_DRAWN_PATTERN_SIZE_KEY = "pgs";
const SHORT_PANEL_COUNT_KEY = "pc";
const SHORT_PANEL_SPACING_KEY = "psg";
const SHORT_PANEL_REMAINDER_MODE_KEY = "prm";
const SHORT_SQUARE_GAP_KEY = "sqg";
const SHORT_WALL_COLOR_KEY = "wc";
const SHORT_WOOD_GRAIN_KEY = "wg";
const SHORT_METALLIC_KEY = "mt";
const SHORT_BOOLEAN_FALSE = 0;
const SHORT_BOOLEAN_TRUE = 1;

/**
 * Compresses a JSON string to make it more URL-friendly
 * @param jsonString The JSON string to compress
 * @returns A compressed string safe for use in URLs
 */
export const compressJsonForUrl = (jsonString: string): string => {
  return compressToEncodedURIComponent(jsonString);
};

/**
 * Decompresses a string that was compressed with compressJsonForUrl
 * @param compressedString The compressed string
 * @returns The original JSON string
 */
export const decompressJsonFromUrl = (compressedString: string): string => {
  try {
    const decompressed = decompressFromEncodedURIComponent(compressedString);
    if (!decompressed) {
      throw new Error("Decompression failed");
    }
    return decompressed;
  } catch (error) {
    console.error("Failed to decompress string:", error);
    throw error;
  }
};

/**
 * Generates a shareable URL with compressed state data
 * @param stateData The state data to include in the URL
 * @returns A shareable URL
 */
export const generateShareableUrl = (stateData: object): string => {
  const jsonString = JSON.stringify(stateData);
  const compressed = compressJsonForUrl(jsonString);
  return appUrl(
    `/order?share=${compressed}`,
    typeof window !== "undefined" ? window.location.origin : undefined,
  );
};

/**
 * Extracts and parses state data from a compressed URL parameter
 * @param compressedData The compressed data from the URL
 * @returns The parsed state object
 */
export const extractStateFromUrl = <T>(compressedData: string): T => {
  try {
    const jsonString = decompressJsonFromUrl(compressedData);
    return JSON.parse(jsonString) as T;
  } catch (error) {
    console.error("Failed to extract state from URL:", error);
    throw error;
  }
};

/**
 * Generates a shorter shareable URL by using a more compact data structure
 * @param stateData The state data to include in the URL
 * @returns A shorter shareable URL
 */
export const generateShortShareableUrl = (stateData: any): string => {
  // Create a minimal representation of the state
  const minimalState: Record<string, any> = {};

  // Convert dimensions to a more compact format [width, height]
  if (stateData.dimensions) {
    minimalState.d = [stateData.dimensions.width, stateData.dimensions.height];
  }

  // For enums, use numeric indices instead of strings
  if (stateData.selectedDesign !== undefined) {
    minimalState.sd = stateData.selectedDesign;
  }

  // Shipping speed can be 0, 1, 2 instead of strings
  if (stateData.shippingSpeed) {
    const speedMap: Record<string, number> = {
      standard: 0,
      expedited: 1,
      rushed: 2,
    };
    minimalState.ss = speedMap[stateData.shippingSpeed];
  }

  // Color pattern can be numeric
  if (stateData.colorPattern) {
    const patternMap: Record<string, number> = {
      striped: 0,
      gradient: 1,
      checkerboard: 2,
      random: 3,
      fade: 4,
      "center-fade": 5,
      scatter: 6,
    };
    minimalState.cp = patternMap[stateData.colorPattern];
  }

  // Orientation: 0 for horizontal, 1 for vertical
  if (stateData.orientation) {
    minimalState.o = stateData.orientation === "horizontal" ? 0 : 1;
  }

  // Boolean values
  if (stateData.isReversed !== undefined)
    minimalState.ir = stateData.isReversed ? 1 : 0;
  if (stateData.isRotated !== undefined)
    minimalState.rot = stateData.isRotated ? 1 : 0;

  // Pattern style: 0 for tiled, 1 for geometric
  if (stateData.patternStyle) {
    minimalState.ps = stateData.patternStyle === "tiled" ? 0 : 1;
  }

  // Style type
  if (stateData.style) {
    const styleMap: Record<string, number> = {
      geometric: 0,
      tiled: 1,
      striped: 2,
    };
    minimalState.st = styleMap[stateData.style];
  }

  // Optimize custom palette representation
  if (stateData.customPalette && stateData.customPalette.length > 0) {
    // Just store hex values without the # prefix to save space
    minimalState.pal = stateData.customPalette.map((color: any) => {
      const hex = color.hex.startsWith("#")
        ? color.hex.substring(1)
        : color.hex;
      const extraPercent = color.extraPercent ?? 0;
      return color.name || extraPercent !== 0
        ? [hex, color.name ?? "", extraPercent]
        : hex;
    });
  }

  if (typeof stateData.useMini === "boolean") {
    minimalState[SHORT_USE_MINI_KEY] = stateData.useMini
      ? SHORT_BOOLEAN_TRUE
      : SHORT_BOOLEAN_FALSE;
  }
  if (stateData.activeCustomMode) {
    minimalState[SHORT_CUSTOM_MODE_KEY] =
      stateData.activeCustomMode === "pattern"
        ? SHORT_BOOLEAN_TRUE
        : SHORT_BOOLEAN_FALSE;
  }
  if (typeof stateData.scatterEase === "number") {
    minimalState[SHORT_SCATTER_EASE_KEY] = stateData.scatterEase;
  }
  if (typeof stateData.scatterWidth === "number") {
    minimalState[SHORT_SCATTER_WIDTH_KEY] = stateData.scatterWidth;
  }
  if (typeof stateData.scatterAmount === "number") {
    minimalState[SHORT_SCATTER_AMOUNT_KEY] = stateData.scatterAmount;
  }
  if (typeof stateData.paletteBlend === "number") {
    minimalState[SHORT_PALETTE_BLEND_KEY] = stateData.paletteBlend;
  }
  if (typeof stateData.panelCount === "number") {
    minimalState[SHORT_PANEL_COUNT_KEY] = stateData.panelCount;
  }
  if (typeof stateData.panelSpacingInches === "number") {
    minimalState[SHORT_PANEL_SPACING_KEY] = stateData.panelSpacingInches;
  }
  if (typeof stateData.panelRemainderMode === "string") {
    minimalState[SHORT_PANEL_REMAINDER_MODE_KEY] =
      stateData.panelRemainderMode === PANEL_REMAINDER_MODES.rightToLeft
        ? SHORT_BOOLEAN_TRUE
        : SHORT_BOOLEAN_FALSE;
  }
  if (typeof stateData.squareGapInches === "number") {
    minimalState[SHORT_SQUARE_GAP_KEY] = stateData.squareGapInches;
  }
  if (typeof stateData.wallColor === "string") {
    minimalState[SHORT_WALL_COLOR_KEY] = stateData.wallColor;
  }
  if (typeof stateData.showWoodGrain === "boolean") {
    minimalState[SHORT_WOOD_GRAIN_KEY] = stateData.showWoodGrain
      ? SHORT_BOOLEAN_TRUE
      : SHORT_BOOLEAN_FALSE;
  }
  if (typeof stateData.metallic === "boolean") {
    minimalState[SHORT_METALLIC_KEY] = stateData.metallic
      ? SHORT_BOOLEAN_TRUE
      : SHORT_BOOLEAN_FALSE;
  }
  if (stateData.drawnPatternGrid && stateData.drawnPatternGridSize) {
    minimalState[SHORT_DRAWN_PATTERN_GRID_KEY] = stateData.drawnPatternGrid;
    minimalState[SHORT_DRAWN_PATTERN_SIZE_KEY] = [
      stateData.drawnPatternGridSize.width,
      stateData.drawnPatternGridSize.height,
    ];
  }

  if (Object.keys(stateData.patternOverride ?? {}).length) {
    minimalState[SHORT_PATTERN_COLOR_OVERRIDES_KEY] = stateData.patternOverride;
  }
  if (Object.keys(stateData.patternDirectionOverride ?? {}).length) {
    minimalState[SHORT_PATTERN_DIRECTION_OVERRIDES_KEY] =
      stateData.patternDirectionOverride;
  }
  if (Object.keys(stateData.patternHiddenOverride ?? {}).length) {
    minimalState[SHORT_PATTERN_HIDDEN_OVERRIDES_KEY] =
      stateData.patternHiddenOverride;
  }

  const jsonString = JSON.stringify(minimalState);
  const compressed = compressJsonForUrl(jsonString);
  return appUrl(
    `/order?s=${compressed}`,
    typeof window !== "undefined" ? window.location.origin : undefined,
  );
};

/**
 * Extracts and parses state data from a compressed short URL parameter
 * @param compressedData The compressed data from the URL
 * @returns The parsed state object with full property names
 */
export const extractStateFromShortUrl = <T>(compressedData: string): T => {
  try {
    const jsonString = decompressJsonFromUrl(compressedData);
    const minimalState = JSON.parse(jsonString);

    // Convert back to the full state object
    const fullState: Record<string, any> = {};

    // Convert dimensions back to object format
    if (minimalState.d) {
      fullState.dimensions = {
        width: minimalState.d[0],
        height: minimalState.d[1],
      };
    }

    // Convert design enum back
    if (minimalState.sd !== undefined) {
      fullState.selectedDesign = minimalState.sd;
    }

    // Convert shipping speed back to string
    if (minimalState.ss !== undefined) {
      const speedMap = ["standard", "expedited", "rushed"];
      fullState.shippingSpeed = speedMap[minimalState.ss];
    }

    // Convert color pattern back to string
    if (minimalState.cp !== undefined) {
      const patternMap = [
        "striped",
        "gradient",
        "checkerboard",
        "random",
        "fade",
        "center-fade",
        "scatter",
      ];
      fullState.colorPattern = patternMap[minimalState.cp];
    }

    // Convert orientation back to string
    if (minimalState.o !== undefined) {
      fullState.orientation = minimalState.o === 0 ? "horizontal" : "vertical";
    }

    // Convert boolean values
    if (minimalState.ir !== undefined)
      fullState.isReversed = minimalState.ir === 1;
    if (minimalState.rot !== undefined)
      fullState.isRotated = minimalState.rot === 1;

    // Convert pattern style back to string
    if (minimalState.ps !== undefined) {
      fullState.patternStyle = minimalState.ps === 0 ? "tiled" : "geometric";
    }

    // Convert style type back to string
    if (minimalState.st !== undefined) {
      const styleMap = ["geometric", "tiled", "striped"];
      fullState.style = styleMap[minimalState.st];
    }

    // Convert palette back to full format
    if (minimalState.pal) {
      fullState.customPalette = minimalState.pal.map((color: any) => {
        if (typeof color === "string") {
          return { hex: color.startsWith("#") ? color : `#${color}` };
        } else {
          // It's an array with [hex, name, extraPercent].
          return {
            hex: color[0].startsWith("#") ? color[0] : `#${color[0]}`,
            name: color[1],
            extraPercent: typeof color[2] === "number" ? color[2] : 0,
          };
        }
      });
    }

    if (minimalState[SHORT_USE_MINI_KEY] !== undefined) {
      fullState.useMini =
        minimalState[SHORT_USE_MINI_KEY] === SHORT_BOOLEAN_TRUE;
    }
    if (minimalState[SHORT_CUSTOM_MODE_KEY] !== undefined) {
      fullState.activeCustomMode =
        minimalState[SHORT_CUSTOM_MODE_KEY] === SHORT_BOOLEAN_TRUE
          ? "pattern"
          : "palette";
    }
    if (minimalState[SHORT_SCATTER_EASE_KEY] !== undefined) {
      fullState.scatterEase = minimalState[SHORT_SCATTER_EASE_KEY];
    }
    if (minimalState[SHORT_SCATTER_WIDTH_KEY] !== undefined) {
      fullState.scatterWidth = minimalState[SHORT_SCATTER_WIDTH_KEY];
    }
    if (minimalState[SHORT_SCATTER_AMOUNT_KEY] !== undefined) {
      fullState.scatterAmount = minimalState[SHORT_SCATTER_AMOUNT_KEY];
    }
    if (minimalState[SHORT_PALETTE_BLEND_KEY] !== undefined) {
      fullState.paletteBlend = minimalState[SHORT_PALETTE_BLEND_KEY];
    }
    if (minimalState[SHORT_PANEL_COUNT_KEY] !== undefined) {
      fullState.panelCount = minimalState[SHORT_PANEL_COUNT_KEY];
    }
    if (minimalState[SHORT_PANEL_SPACING_KEY] !== undefined) {
      fullState.panelSpacingInches = minimalState[SHORT_PANEL_SPACING_KEY];
    }
    if (minimalState[SHORT_PANEL_REMAINDER_MODE_KEY] !== undefined) {
      fullState.panelRemainderMode =
        minimalState[SHORT_PANEL_REMAINDER_MODE_KEY] === SHORT_BOOLEAN_TRUE
          ? PANEL_REMAINDER_MODES.rightToLeft
          : PANEL_REMAINDER_MODES.triptych;
    }
    if (minimalState[SHORT_SQUARE_GAP_KEY] !== undefined) {
      fullState.squareGapInches = minimalState[SHORT_SQUARE_GAP_KEY];
    }
    if (minimalState[SHORT_WALL_COLOR_KEY] !== undefined) {
      fullState.wallColor = minimalState[SHORT_WALL_COLOR_KEY];
    }
    if (minimalState[SHORT_WOOD_GRAIN_KEY] !== undefined) {
      fullState.showWoodGrain = minimalState[SHORT_WOOD_GRAIN_KEY] === SHORT_BOOLEAN_TRUE;
    }
    if (minimalState[SHORT_METALLIC_KEY] !== undefined) {
      fullState.metallic = minimalState[SHORT_METALLIC_KEY] === SHORT_BOOLEAN_TRUE;
    }
    if (
      minimalState[SHORT_DRAWN_PATTERN_GRID_KEY] &&
      minimalState[SHORT_DRAWN_PATTERN_SIZE_KEY]
    ) {
      fullState.drawnPatternGrid = minimalState[SHORT_DRAWN_PATTERN_GRID_KEY];
      fullState.drawnPatternGridSize = {
        width: minimalState[SHORT_DRAWN_PATTERN_SIZE_KEY][0],
        height: minimalState[SHORT_DRAWN_PATTERN_SIZE_KEY][1],
      };
    }

    if (minimalState[SHORT_PATTERN_COLOR_OVERRIDES_KEY]) {
      fullState.patternOverride =
        minimalState[SHORT_PATTERN_COLOR_OVERRIDES_KEY];
    }
    if (minimalState[SHORT_PATTERN_DIRECTION_OVERRIDES_KEY]) {
      fullState.patternDirectionOverride =
        minimalState[SHORT_PATTERN_DIRECTION_OVERRIDES_KEY];
    }
    if (minimalState[SHORT_PATTERN_HIDDEN_OVERRIDES_KEY]) {
      fullState.patternHiddenOverride =
        minimalState[SHORT_PATTERN_HIDDEN_OVERRIDES_KEY];
    }

    return fullState as T;
  } catch (error) {
    console.error("Failed to extract state from short URL:", error);
    throw error;
  }
};
