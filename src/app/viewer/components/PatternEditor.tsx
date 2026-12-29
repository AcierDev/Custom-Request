"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  PATTERN_BRUSH_SIZE_CONFIG,
  hoverStore,
  useCustomStore,
  type PatternBrushShape,
  type PatternEditingMode,
  type SquareDirection,
} from "@/store/customStore";
import { getColorEntries } from "@/components/preview/patternUtils";
import {
  ChevronDown,
  Eraser,
  RotateCcw,
  MousePointer,
  ArrowUp,
  ArrowRight,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  Rows3,
  Columns3,
  Square,
  Circle,
  EyeOff,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ItemDesigns } from "@/typings/types";
import { SQUARE_GAP_OPTIONS } from "@/lib/squareGap";
import { DEFAULT_BACKBOARD_PICKER_COLOR } from "@/lib/backboardColor";
import { AiPatternPrompt } from "./AiPatternPrompt";
import { PatternHistoryControls } from "./PatternHistoryControls";
import { WavePatternOption } from "./WavePatternOption";
import { PatternEditorSurface } from "./PatternEditorSurface";
import { ArtworkExtensionControls } from "@/components/preview/ArtworkExtensionControls";
import {
  ViewerControlTile,
  ViewerValueBadge,
} from "@/components/preview/ViewerControlSurface";

interface PatternEditorProps {
  onExpandedChange?: (expanded: boolean) => void;
  className?: string;
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🧭 PATTERN EDITOR TOOLS                                              ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const DIRECTION_OPTIONS = [
  { direction: "north", label: "Up", Icon: ArrowUp },
  { direction: "east", label: "Right", Icon: ArrowRight },
  { direction: "south", label: "Down", Icon: ArrowDown },
  { direction: "west", label: "Left", Icon: ArrowLeft },
] as const satisfies ReadonlyArray<{
  direction: SquareDirection;
  label: string;
  Icon: typeof ArrowUp;
}>;

const BRUSH_OPTIONS = [
  { shape: "single", label: "Single square", Icon: MousePointer },
  { shape: "row", label: "Entire row", Icon: Rows3 },
  { shape: "column", label: "Entire column", Icon: Columns3 },
  { shape: "square", label: "Square area", Icon: Square },
  { shape: "circle", label: "Circle area", Icon: Circle },
] as const satisfies ReadonlyArray<{
  shape: PatternBrushShape;
  label: string;
  Icon: typeof MousePointer;
}>;
const HUMAN_INDEX_OFFSET = 1;
const EMPTY_SQUARE_COUNT = 0;
const SINGULAR_SQUARE_COUNT = 1;
const MINIMUM_REPLACE_COLOR_COUNT = 2;
const MISSING_PALETTE_INDEX = -1;
const PATTERN_EDITOR_CONTENT_ID = "viewer-pattern-editor-controls";
const EXTRA_OPTIONS_CONTENT_ID = "viewer-pattern-editor-extra-options";
const COMPACT_ACTION_BUTTON_CLASS = "h-7 px-2 text-xs";
const COMPACT_ACTION_ICON_CLASS = "mr-1 h-3 w-3";
const DIRECTION_HEADER_CLASS = "flex items-center justify-between gap-2";
const COLOR_CONTEXT_MENU_ID = "pattern-editor-color-context-menu";
const CONTEXT_MENU_WIDTH_PX = 160;
const CONTEXT_MENU_HEIGHT_PX = 40;
const CONTEXT_MENU_VIEWPORT_GAP_PX = 8;
const CONTEXT_MENU_ANCHOR_DIVISOR = 2;
const DEFAULT_PATTERN_EDITOR_COLLAPSED = true;
const EDITOR_SECTION_CLASS =
  "rounded-2xl border border-white/[0.07] bg-black/15 p-3 shadow-inner shadow-black/15";
const EDITOR_SECTION_LABEL_CLASS =
  "text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-slate-400";
const EDITOR_ICON_TILE_CLASS = "h-10 min-h-10 w-10 px-0";
const TOOL_INSTRUCTIONS: Record<PatternEditingMode["tool"], string> = {
  none: "Select a color, direction, or visibility tool to start editing",
  color: "Click or drag across squares to paint them",
  direction: "Click or drag across squares to turn them",
  hide: "Click or drag across squares to hide them",
  eraser: "Click or drag across squares to reset them",
};

const normalizePaletteHex = (hex: string): string => hex.trim().toLowerCase();

const formatSquareCount = (count: number): string =>
  `${count} square${count === SINGULAR_SQUARE_COUNT ? "" : "s"}`;

interface ColorContextMenuState {
  colorIndex: number;
  colorLabel: string;
  left: number;
  top: number;
}

export function PatternEditor({ className, onExpandedChange }: PatternEditorProps) {
  const selectedDesign = useCustomStore((s) => s.selectedDesign);
  const selectDrawnPatternForCustomEditing = useCustomStore(
    (s) => s.selectDrawnPatternForCustomEditing,
  );
  const customPalette = useCustomStore((s) => s.customPalette);
  const removeCustomColor = useCustomStore((s) => s.removeCustomColor);
  const patternOverride = useCustomStore((s) => s.patternOverride);
  const patternDirectionOverride = useCustomStore(
    (s) => s.patternDirectionOverride,
  );
  const patternHiddenOverride = useCustomStore((s) => s.patternHiddenOverride);
  const squareGapInches = useCustomStore((s) => s.viewSettings.squareGapInches);
  const setSquareGapInches = useCustomStore((s) => s.setSquareGapInches);
  const backboardColor = useCustomStore((s) => s.viewSettings.backboardColor);
  const setBackboardColor = useCustomStore((s) => s.setBackboardColor);
  const clearPatternDirectionOverride = useCustomStore(
    (s) => s.clearPatternDirectionOverride,
  );
  const clearPatternHiddenOverride = useCustomStore(
    (s) => s.clearPatternHiddenOverride,
  );
  const clearPatternOverride = useCustomStore((s) => s.clearPatternOverride);
  const patternEditingMode = useCustomStore((s) => s.patternEditingMode);
  const setPatternEditingMode = useCustomStore((s) => s.setPatternEditingMode);
  const patternBrush = useCustomStore((s) => s.patternBrush);
  const setPatternBrushShape = useCustomStore((s) => s.setPatternBrushShape);
  const setPatternBrushSize = useCustomStore((s) => s.setPatternBrushSize);
  const isPatternEditorActive = useCustomStore((s) => s.isPatternEditorActive);
  const setIsPatternEditorActive = useCustomStore(
    (s) => s.setIsPatternEditorActive,
  );
  const setIsPatternColorReplaceActive = useCustomStore(
    (s) => s.setIsPatternColorReplaceActive,
  );
  const renderedPatternColorIndexes = useCustomStore(
    (s) => s.renderedPatternColorIndexes,
  );
  const replaceRenderedPatternColors = useCustomStore(
    (s) => s.replaceRenderedPatternColors,
  );
  const pinnedColorInfo = useStore(hoverStore, (s) => s.pinnedInfo);
  const setPinnedColorInfo = useStore(hoverStore, (s) => s.setPinnedInfo);

  const [isCollapsed, setIsCollapsed] = useState(
    DEFAULT_PATTERN_EDITOR_COLLAPSED,
  );
  const [isExtraOptionsOpen, setIsExtraOptionsOpen] = useState(false);
  const [isReplaceMode, setIsReplaceMode] = useState(false);
  const [replaceSourceIndex, setReplaceSourceIndex] = useState<number | null>(
    null,
  );
  const [colorContextMenu, setColorContextMenu] =
    useState<ColorContextMenuState | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const contextMenuActionRef = useRef<HTMLButtonElement>(null);

  const colorEntries = useMemo(
    () => getColorEntries(selectedDesign, customPalette),
    [customPalette, selectedDesign],
  );
  const distinctColorCount = useMemo(
    () =>
      new Set(colorEntries.map(([, color]) => normalizePaletteHex(color.hex)))
        .size,
    [colorEntries],
  );

  const cancelReplaceMode = useCallback(() => {
    setIsReplaceMode(false);
    setReplaceSourceIndex(null);
    setPinnedColorInfo(null);
    setIsPatternEditorActive(false);
    setIsPatternColorReplaceActive(false);
    setPatternEditingMode({ tool: "none" });
  }, [
    setIsPatternEditorActive,
    setIsPatternColorReplaceActive,
    setPatternEditingMode,
    setPinnedColorInfo,
  ]);

  const openColorContextMenu = useCallback(
    (colorIndex: number, colorLabel: string, left: number, top: number) => {
      if (selectedDesign !== ItemDesigns.Custom) return;

      const maximumLeft = Math.max(
        CONTEXT_MENU_VIEWPORT_GAP_PX,
        window.innerWidth -
          CONTEXT_MENU_WIDTH_PX -
          CONTEXT_MENU_VIEWPORT_GAP_PX,
      );
      const maximumTop = Math.max(
        CONTEXT_MENU_VIEWPORT_GAP_PX,
        window.innerHeight -
          CONTEXT_MENU_HEIGHT_PX -
          CONTEXT_MENU_VIEWPORT_GAP_PX,
      );

      setColorContextMenu({
        colorIndex,
        colorLabel,
        left: Math.min(
          Math.max(left, CONTEXT_MENU_VIEWPORT_GAP_PX),
          maximumLeft,
        ),
        top: Math.min(Math.max(top, CONTEXT_MENU_VIEWPORT_GAP_PX), maximumTop),
      });
    },
    [selectedDesign],
  );

  useEffect(() => {
    if (!colorContextMenu) return;

    contextMenuActionRef.current?.focus();

    const closeContextMenu = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        contextMenuRef.current?.contains(event.target)
      ) {
        return;
      }
      setColorContextMenu(null);
    };
    const closeContextMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setColorContextMenu(null);
    };
    const closeContextMenuOnViewportChange = () => setColorContextMenu(null);

    window.addEventListener("pointerdown", closeContextMenu);
    window.addEventListener("keydown", closeContextMenuOnEscape);
    window.addEventListener("resize", closeContextMenuOnViewportChange);
    window.addEventListener("scroll", closeContextMenuOnViewportChange, true);

    return () => {
      window.removeEventListener("pointerdown", closeContextMenu);
      window.removeEventListener("keydown", closeContextMenuOnEscape);
      window.removeEventListener("resize", closeContextMenuOnViewportChange);
      window.removeEventListener(
        "scroll",
        closeContextMenuOnViewportChange,
        true,
      );
    };
  }, [colorContextMenu]);

  const handleDeleteColor = useCallback(() => {
    if (!colorContextMenu) return;

    removeCustomColor(colorContextMenu.colorIndex);
    cancelReplaceMode();
    toast.success(`Deleted ${colorContextMenu.colorLabel}`);
    setColorContextMenu(null);
  }, [cancelReplaceMode, colorContextMenu, removeCustomColor]);

  useEffect(() => {
    if (isCollapsed && isPatternEditorActive) {
      setIsPatternEditorActive(false);
    }
  }, [isCollapsed, isPatternEditorActive, setIsPatternEditorActive]);

  useEffect(
    () => () => {
      setIsPatternColorReplaceActive(false);
      setPinnedColorInfo(null);
    },
    [setIsPatternColorReplaceActive, setPinnedColorInfo],
  );

  const handleCollapseToggle = useCallback(() => {
    const willCollapse = !isCollapsed;
    setIsCollapsed(willCollapse);
    onExpandedChange?.(!willCollapse);
    if (willCollapse) {
      cancelReplaceMode();
    }
  }, [cancelReplaceMode, isCollapsed, onExpandedChange]);

  // Memoized event handlers
  const handleClearAll = useCallback(() => {
    clearPatternOverride();
  }, [clearPatternOverride]);

  const handleResetDirections = useCallback(() => {
    clearPatternDirectionOverride();
  }, [clearPatternDirectionOverride]);

  const handleReplaceToggle = useCallback(() => {
    if (isReplaceMode) {
      cancelReplaceMode();
      return;
    }

    setIsReplaceMode(true);
    selectDrawnPatternForCustomEditing();
    setReplaceSourceIndex(null);
    setPinnedColorInfo(null);
    setIsPatternEditorActive(false);
    setIsPatternColorReplaceActive(true);
    setPatternEditingMode({ tool: "none" });
  }, [
    cancelReplaceMode,
    isReplaceMode,
    selectDrawnPatternForCustomEditing,
    setIsPatternEditorActive,
    setIsPatternColorReplaceActive,
    setPatternEditingMode,
    setPinnedColorInfo,
  ]);

  const handleColorSelect = useCallback(
    (index: number) => {
      if (isReplaceMode) {
        const selectedColor = colorEntries[index]?.[1];
        if (!selectedColor) return;

        if (replaceSourceIndex === null) {
          setReplaceSourceIndex(index);
          return;
        }

        const sourceColor = colorEntries[replaceSourceIndex]?.[1];
        if (!sourceColor) {
          setReplaceSourceIndex(index);
          return;
        }

        const sourceHex = normalizePaletteHex(sourceColor.hex);
        const replacementHex = normalizePaletteHex(selectedColor.hex);
        if (sourceHex === replacementHex) {
          toast.error("Choose a different replacement color.");
          return;
        }

        const sourceIndexes = colorEntries.reduce<number[]>(
          (indexes, [, color], colorIndex) => {
            if (normalizePaletteHex(color.hex) === sourceHex) {
              indexes.push(colorIndex);
            }
            return indexes;
          },
          [],
        );
        const sourceIndexSet = new Set(sourceIndexes);
        const matchingSquareCount = Object.values(
          renderedPatternColorIndexes,
        ).filter((colorIndex) => sourceIndexSet.has(colorIndex)).length;
        const sourceLabel =
          sourceColor.name ||
          `Color ${replaceSourceIndex + HUMAN_INDEX_OFFSET}`;
        const replacementLabel =
          selectedColor.name || `Color ${index + HUMAN_INDEX_OFFSET}`;
        const historyLabel =
          `Replaced ${sourceLabel} with ${replacementLabel} ` +
          `(${formatSquareCount(matchingSquareCount)})`;
        const replacedSquareCount = replaceRenderedPatternColors(
          sourceIndexes,
          index,
          historyLabel,
        );

        if (replacedSquareCount === EMPTY_SQUARE_COUNT) {
          toast.error(`No squares use ${sourceLabel}.`);
          setReplaceSourceIndex(null);
          return;
        }

        toast.success(
          `Replaced ${formatSquareCount(replacedSquareCount)} with ${replacementLabel}`,
        );
        cancelReplaceMode();
        return;
      }

      selectDrawnPatternForCustomEditing();
      setIsPatternEditorActive(true);
      setPatternEditingMode({
        tool: "color",
        selectedColorIndex: index,
      });
    },
    [
      colorEntries,
      cancelReplaceMode,
      isReplaceMode,
      renderedPatternColorIndexes,
      replaceRenderedPatternColors,
      replaceSourceIndex,
      selectDrawnPatternForCustomEditing,
      setPatternEditingMode,
      setIsPatternEditorActive,
    ],
  );

  useEffect(() => {
    if (!isReplaceMode || !pinnedColorInfo?.color) return;

    const pickedPaletteIndex = colorEntries.findIndex(
      ([, color]) =>
        normalizePaletteHex(color.hex) ===
        normalizePaletteHex(pinnedColorInfo.color),
    );
    setPinnedColorInfo(null);

    if (pickedPaletteIndex === MISSING_PALETTE_INDEX) {
      toast.error("That artwork color is not available in this palette.");
      return;
    }

    handleColorSelect(pickedPaletteIndex);
  }, [
    colorEntries,
    handleColorSelect,
    isReplaceMode,
    pinnedColorInfo,
    setPinnedColorInfo,
  ]);

  const handleDirectionSelect = useCallback(
    (direction: SquareDirection) => {
      cancelReplaceMode();
      selectDrawnPatternForCustomEditing();
      setIsPatternEditorActive(true);
      setPatternEditingMode({
        tool: "direction",
        selectedDirection: direction,
      });
    },
    [
      cancelReplaceMode,
      selectDrawnPatternForCustomEditing,
      setPatternEditingMode,
      setIsPatternEditorActive,
    ],
  );

  const handleEraserToggle = useCallback(() => {
    cancelReplaceMode();
    selectDrawnPatternForCustomEditing();
    setIsPatternEditorActive(true);
    setPatternEditingMode(
      patternEditingMode.tool === "eraser"
        ? { tool: "none" }
        : { tool: "eraser" },
    );
  }, [
    cancelReplaceMode,
    patternEditingMode,
    selectDrawnPatternForCustomEditing,
    setPatternEditingMode,
    setIsPatternEditorActive,
  ]);

  const handleHideToggle = useCallback(() => {
    cancelReplaceMode();
    selectDrawnPatternForCustomEditing();
    setIsPatternEditorActive(true);
    setPatternEditingMode(
      patternEditingMode.tool === "hide" ? { tool: "none" } : { tool: "hide" },
    );
  }, [
    cancelReplaceMode,
    patternEditingMode,
    selectDrawnPatternForCustomEditing,
    setPatternEditingMode,
    setIsPatternEditorActive,
  ]);

  const modifiedSquareCount = new Set([
    ...Object.keys(patternOverride),
    ...Object.keys(patternDirectionOverride),
    ...Object.keys(patternHiddenOverride),
  ]).size;

  const activeInstruction =
    TOOL_INSTRUCTIONS[patternEditingMode.tool] ?? TOOL_INSTRUCTIONS.none;
  const sizedBrushShape =
    patternBrush.shape === "square" || patternBrush.shape === "circle"
      ? patternBrush.shape
      : null;
  const activeBrushSize = sizedBrushShape
    ? patternBrush.sizes[sizedBrushShape]
    : PATTERN_BRUSH_SIZE_CONFIG.default;
  const replaceSourceLabel =
    replaceSourceIndex === null
      ? null
      : colorEntries[replaceSourceIndex]?.[1].name ||
        `Color ${replaceSourceIndex + HUMAN_INDEX_OFFSET}`;

  return (
    <PatternEditorSurface
      active={isPatternEditorActive}
      collapsed={isCollapsed}
      contentId={PATTERN_EDITOR_CONTENT_ID}
      onCollapseToggle={handleCollapseToggle}
      className={cn("transition-all duration-200", className)}
    >
      <div className="space-y-3 p-3">
            <AiPatternPrompt />

            {/* Enable/Disable Toggle */}
            <div className={cn(EDITOR_SECTION_CLASS, "flex items-center justify-between gap-3")}>
              <span className={EDITOR_SECTION_LABEL_CLASS}>
                Editor Status
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleClearAll}
                  disabled={!modifiedSquareCount}
                  className="h-9 rounded-xl px-2.5 text-[0.68rem] text-slate-500 hover:bg-white/[0.05] hover:text-slate-200"
                >
                  <RotateCcw className="mr-1 h-3 w-3" />
                  Reset All
                </Button>
                <ViewerControlTile
                  selected={isPatternEditorActive}
                  onClick={() => {
                    cancelReplaceMode();
                    if (isPatternEditorActive) {
                      setIsPatternEditorActive(false);
                      setPatternEditingMode({ tool: "none" });
                    } else {
                      selectDrawnPatternForCustomEditing();
                      setIsPatternEditorActive(true);
                    }
                  }}
                  className="h-9 min-h-9 px-3 text-[0.68rem]"
                >
                  {isPatternEditorActive ? "Active" : "Inactive"}
                </ViewerControlTile>
              </div>
            </div>

            {/* Area Brush */}
            <div
              className={cn(EDITOR_SECTION_CLASS, "space-y-3")}
              role="group"
              aria-label="Area brush"
            >
              <div className="flex items-center justify-between">
                <span className={EDITOR_SECTION_LABEL_CLASS}>Area brush</span>
                {sizedBrushShape && (
                  <ViewerValueBadge
                    label="Brush size"
                    value={
                      sizedBrushShape === "square"
                        ? `${activeBrushSize} × ${activeBrushSize}`
                        : `${activeBrushSize} squares`
                    }
                  />
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {BRUSH_OPTIONS.map(({ shape, label, Icon }) => {
                  const isSelected = patternBrush.shape === shape;
                  return (
                    <ViewerControlTile
                      key={shape}
                      selected={isSelected}
                      className="h-10 min-h-10 min-w-0 px-0"
                      onClick={() => setPatternBrushShape(shape)}
                      title={label}
                      aria-label={label}
                    >
                      <Icon className="h-4 w-4" />
                    </ViewerControlTile>
                  );
                })}
              </div>
              {sizedBrushShape && (
                <Slider
                  min={PATTERN_BRUSH_SIZE_CONFIG.min}
                  max={PATTERN_BRUSH_SIZE_CONFIG.max}
                  step={PATTERN_BRUSH_SIZE_CONFIG.step}
                  value={[activeBrushSize]}
                  onValueChange={([size]) =>
                    setPatternBrushSize(sizedBrushShape, size)
                  }
                  aria-label={
                    sizedBrushShape === "square"
                      ? "Square area size"
                      : "Circle area diameter"
                  }
                  trackClassName="h-1 bg-white/[0.08]"
                  rangeClassName="bg-white/80"
                  thumbClassName="border-white/70 bg-slate-950"
                />
              )}
            </div>

            {/* Color Palette */}
            <div className={cn(EDITOR_SECTION_CLASS, "space-y-3")}>
              <div className="flex items-center justify-between gap-2">
                <span className={EDITOR_SECTION_LABEL_CLASS}>
                  Colors
                </span>
                <Button
                  type="button"
                  variant={isReplaceMode ? "ghost" : "outline"}
                  size="sm"
                  className={cn(
                    "h-9 rounded-xl border px-2.5 text-[0.68rem]",
                    isReplaceMode
                      ? "border-rose-300/20 bg-rose-400/10 text-rose-200 hover:bg-rose-400/15"
                      : "border-white/[0.09] bg-white/[0.035] text-slate-400 hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white",
                  )}
                  disabled={distinctColorCount < MINIMUM_REPLACE_COLOR_COUNT}
                  onClick={handleReplaceToggle}
                >
                  <ArrowRightLeft className="mr-1 h-3.5 w-3.5" />
                  {isReplaceMode ? "Cancel" : "Replace"}
                </Button>
              </div>
              {colorEntries.length ? (
                <div className="flex flex-wrap gap-2">
                  {colorEntries.map(([key, colorInfo], index) => {
                    const isSelected =
                      !isReplaceMode &&
                      patternEditingMode.tool === "color" &&
                      patternEditingMode.selectedColorIndex === index;
                    const isReplaceSource =
                      isReplaceMode && replaceSourceIndex === index;
                    const colorLabel =
                      colorInfo.name || `Color ${index + HUMAN_INDEX_OFFSET}`;
                    const colorNumber = index + HUMAN_INDEX_OFFSET;
                    const numberedColorLabel = `${colorNumber} · ${colorLabel}`;
                    const hexColorLabel = `${numberedColorLabel} · ${colorInfo.hex.toUpperCase()}`;
                    const canDeleteColor =
                      selectedDesign === ItemDesigns.Custom;
                    const isContextMenuOpen =
                      colorContextMenu?.colorIndex === index;

                    return (
                      <button
                        type="button"
                        key={key}
                        className={cn(
                          "group relative h-9 w-9 rounded-xl border-2 outline-none transition-[border-color,box-shadow,transform] duration-200 hover:scale-105 hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-100/60",
                          isReplaceSource
                            ? "border-amber-300 ring-2 ring-amber-300/40 shadow-md"
                            : isSelected
                              ? "border-white ring-2 ring-white/20 shadow-md"
                              : "border-white/15 hover:border-white/35",
                        )}
                        style={{ backgroundColor: colorInfo.hex }}
                        onClick={() => handleColorSelect(index)}
                        onContextMenu={(event) => {
                          if (!canDeleteColor) return;
                          event.preventDefault();
                          openColorContextMenu(
                            index,
                            colorLabel,
                            event.clientX,
                            event.clientY,
                          );
                        }}
                        onKeyDown={(event) => {
                          const opensContextMenu =
                            event.key === "ContextMenu" ||
                            (event.shiftKey && event.key === "F10");
                          if (!canDeleteColor || !opensContextMenu) return;

                          event.preventDefault();
                          const bounds =
                            event.currentTarget.getBoundingClientRect();
                          openColorContextMenu(
                            index,
                            colorLabel,
                            bounds.left +
                              bounds.width / CONTEXT_MENU_ANCHOR_DIVISOR,
                            bounds.bottom,
                          );
                        }}
                        title={hexColorLabel}
                        aria-haspopup={canDeleteColor ? "menu" : undefined}
                        aria-controls={
                          isContextMenuOpen ? COLOR_CONTEXT_MENU_ID : undefined
                        }
                        aria-expanded={
                          canDeleteColor ? isContextMenuOpen : undefined
                        }
                        aria-label={
                          isReplaceMode
                            ? replaceSourceIndex === null
                              ? `Select color ${colorNumber}, ${colorLabel}, as the color to replace`
                              : `Replace with color ${colorNumber}, ${colorLabel}`
                            : `Color ${colorNumber}, ${colorLabel}`
                        }
                        aria-pressed={isSelected || isReplaceSource}
                      >
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950 px-2 py-1 text-[0.68rem] font-medium text-slate-100 opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                        >
                          {hexColorLabel}
                        </span>
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -right-1 -top-1 z-10 min-w-3.5 rounded-full bg-slate-950/90 px-1 text-center text-[0.55rem] font-bold leading-3.5 text-white shadow ring-1 ring-white/25"
                        >
                          {colorNumber}
                        </span>
                        {isReplaceSource && (
                          <span className="absolute inset-0 flex items-center justify-center text-[0.65rem] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                            1
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-gray-500">
                  No paint colors available
                </p>
              )}
              {colorContextMenu &&
                createPortal(
                  <div
                    ref={contextMenuRef}
                    id={COLOR_CONTEXT_MENU_ID}
                    role="menu"
                    aria-label={`Actions for ${colorContextMenu.colorLabel}`}
                    className="fixed z-50 min-w-40 rounded-xl border border-white/[0.12] bg-slate-950/95 p-1.5 text-slate-100 shadow-2xl backdrop-blur-xl"
                    style={{
                      left: colorContextMenu.left,
                      top: colorContextMenu.top,
                    }}
                  >
                    <button
                      ref={contextMenuActionRef}
                      type="button"
                      role="menuitem"
                      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-rose-300 outline-none hover:bg-rose-900/30 focus:bg-rose-900/30 focus:text-rose-200"
                      onClick={handleDeleteColor}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete color
                    </button>
                  </div>,
                  document.body,
                )}
              {isReplaceMode && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200/15 bg-amber-100/[0.07] px-3 py-2 text-[0.68rem] leading-4 text-amber-100"
                >
                  {replaceSourceLabel
                    ? `2. Select the replacement for ${replaceSourceLabel} on the artwork or palette`
                    : "1. Select the color to replace on the artwork or palette"}
                </div>
              )}
            </div>

            {/* Square Direction */}
            <div className={cn(EDITOR_SECTION_CLASS, "space-y-3")}>
              <div className={DIRECTION_HEADER_CLASS}>
                <span className={EDITOR_SECTION_LABEL_CLASS}>
                  Direction (raised edge)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(
                    COMPACT_ACTION_BUTTON_CLASS,
                    "rounded-lg text-slate-500 hover:bg-white/[0.05] hover:text-slate-200",
                  )}
                  disabled={!Object.keys(patternDirectionOverride).length}
                  onClick={handleResetDirections}
                  title="Reset every square's direction without changing colors"
                >
                  <RotateCcw className={COMPACT_ACTION_ICON_CLASS} />
                  Reset directions
                </Button>
              </div>
              <div
                role="radiogroup"
                aria-label="Raised edge direction"
                className="grid grid-cols-4 gap-1.5"
              >
                {DIRECTION_OPTIONS.map(({ direction, label, Icon }) => {
                  const isSelected =
                    patternEditingMode.tool === "direction" &&
                    patternEditingMode.selectedDirection === direction;

                  return (
                    <ViewerControlTile
                      key={direction}
                      role="radio"
                      aria-checked={isSelected}
                      selected={isSelected}
                      className={EDITOR_ICON_TILE_CLASS}
                      onClick={() => handleDirectionSelect(direction)}
                      title={`Raised edge ${label.toLowerCase()}`}
                      aria-label={`Set raised edge ${label.toLowerCase()}`}
                    >
                      <Icon className="h-4 w-4" />
                    </ViewerControlTile>
                  );
                })}
              </div>
            </div>

            {/* Square Visibility */}
            <div className={cn(EDITOR_SECTION_CLASS, "flex items-center justify-between gap-3")}>
              <div>
                <p className={EDITOR_SECTION_LABEL_CLASS}>
                  Hide squares
                </p>
                <p className="mt-1 text-[0.66rem] leading-4 text-slate-500">
                  Remove squares while keeping their spots editable
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(
                    COMPACT_ACTION_BUTTON_CLASS,
                    "rounded-lg text-slate-500 hover:bg-white/[0.05] hover:text-slate-200",
                  )}
                  disabled={!Object.keys(patternHiddenOverride).length}
                  onClick={clearPatternHiddenOverride}
                  title="Show every hidden square"
                >
                  <RotateCcw className={COMPACT_ACTION_ICON_CLASS} />
                  Show all
                </Button>
                <ViewerControlTile
                  selected={patternEditingMode.tool === "hide"}
                  className={EDITOR_ICON_TILE_CLASS}
                  onClick={handleHideToggle}
                  title="Hide selected squares"
                  aria-label="Hide selected area"
                >
                  <EyeOff className="h-4 w-4" />
                </ViewerControlTile>
              </div>
            </div>

            {/* Reset Tool */}
            <div className={cn(EDITOR_SECTION_CLASS, "flex items-center justify-between gap-3")}>
              <div>
                <p className={EDITOR_SECTION_LABEL_CLASS}>Reset area</p>
                <p className="mt-1 text-[0.66rem] leading-4 text-slate-500">
                  Restore its generated color, direction, and visibility
                </p>
              </div>
              <ViewerControlTile
                selected={patternEditingMode.tool === "eraser"}
                tone="danger"
                className={EDITOR_ICON_TILE_CLASS}
                onClick={handleEraserToggle}
                title="Reset squares to the generated pattern"
                aria-label="Reset selected area"
              >
                <Eraser className="h-4 w-4" />
              </ViewerControlTile>
            </div>

            <PatternHistoryControls />

            {/* Extra Options */}
            <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-black/15 shadow-inner shadow-black/15">
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm text-slate-200 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-100/60"
                onClick={() => setIsExtraOptionsOpen((isOpen) => !isOpen)}
                aria-expanded={isExtraOptionsOpen}
                aria-controls={EXTRA_OPTIONS_CONTENT_ID}
              >
                <span className="flex items-center gap-2 text-xs font-semibold">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-amber-100" />
                  Extra options
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-slate-400 transition-transform",
                    isExtraOptionsOpen && "rotate-180",
                  )}
                />
              </button>

              {isExtraOptionsOpen && (
                <div
                  id={EXTRA_OPTIONS_CONTENT_ID}
                  className="space-y-3 border-t border-white/[0.07] px-3 py-3"
                >
                  <ArtworkExtensionControls embedded />
                  <div className="h-px bg-white/10" />
                  <WavePatternOption />
                  <div className="h-px bg-white/10" />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-300">
                        Backboard color
                      </p>
                      <p className="mt-0.5 text-[0.7rem] text-slate-500">
                        Saved with this design
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-slate-400"
                        disabled={backboardColor === null}
                        onClick={() => setBackboardColor(null)}
                      >
                        Natural
                      </Button>
                      <label className="relative h-9 w-9 cursor-pointer overflow-hidden rounded-xl border border-white/20 outline-none focus-within:ring-2 focus-within:ring-amber-100/60">
                        <span className="sr-only">Choose backboard color</span>
                        <input
                          type="color"
                          value={
                            backboardColor ?? DEFAULT_BACKBOARD_PICKER_COLOR
                          }
                          onChange={(event) =>
                            setBackboardColor(event.target.value)
                          }
                          className="absolute -inset-2 h-12 w-12 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="h-px bg-white/10" />
                  <div>
                    <p className="text-xs font-medium text-slate-300">
                      Square gaps
                    </p>
                    <p className="mt-0.5 text-[0.7rem] text-slate-500">
                      Physical space between every square
                    </p>
                  </div>
                  <div
                    className="grid grid-cols-5 gap-1.5 rounded-2xl border border-white/[0.07] bg-black/20 p-1.5"
                    role="group"
                    aria-label="Square gap size"
                  >
                    {SQUARE_GAP_OPTIONS.map((option) => {
                      const isSelected = squareGapInches === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={cn(
                            "min-h-9 rounded-xl px-1.5 py-1.5 text-[0.68rem] font-medium outline-none transition-all focus-visible:ring-2 focus-visible:ring-amber-100/60",
                            isSelected
                              ? "bg-white text-slate-950 shadow-md"
                              : "text-slate-500 hover:bg-white/[0.05] hover:text-slate-200",
                          )}
                          onClick={() => setSquareGapInches(option.value)}
                          aria-label={option.accessibleLabel}
                          aria-pressed={isSelected}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Instructions */}
            {!isReplaceMode && (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-slate-400">
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden
                    className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-amber-100"
                  >
                    <MousePointer className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[0.69rem] font-medium leading-4 text-slate-300">
                    {isPatternEditorActive
                      ? activeInstruction
                      : "Select a tool to enable editing"}
                    </p>
                    <p className="mt-0.5 text-[0.63rem] leading-4 text-slate-600">
                      {isPatternEditorActive
                        ? "Click or drag on the artwork · H hides the interface"
                        : "Choosing any tool starts editing automatically"}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Stats */}
            {Boolean(modifiedSquareCount) && (
              <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-2 text-[0.68rem] text-emerald-200">
                <p className="font-medium">
                  {modifiedSquareCount} square
                  {modifiedSquareCount !== SINGULAR_SQUARE_COUNT
                    ? "s"
                    : ""}{" "}
                  modified
                </p>
              </div>
            )}
      </div>
    </PatternEditorSurface>
  );
}
